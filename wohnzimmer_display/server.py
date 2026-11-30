#!/usr/bin/env python3
"""Wohnzimmer-Display: liefert die Webseite aus und vermittelt zu Home Assistant.

Das Display bekommt KEIN Token. Dieser Server meldet sich selbst bei Home Assistant an
(Supervisor-Token) und leitet nur das weiter, was die Seite braucht:
  - Zustaende der konfigurierten Entitaeten lesen
  - Wettervorschau lesen
  - die konfigurierten Szenen starten
  - die konfigurierten Lichter ausschalten
Alles andere wird abgelehnt. Nur Python-Standardbibliothek, keine Pakete noetig.
"""
import asyncio
import base64
import io
import zipfile
import hashlib
import json
import mimetypes
import os
import sys
from urllib.parse import urlsplit

OPTIONS_PATH = os.environ.get("OPTIONS_PATH", "/data/options.json")
WWW = os.environ.get("WWW", "/www")
UPSTREAM = os.environ.get("HA_WS", "ws://supervisor/core/websocket")
TOKEN = os.environ.get("SUPERVISOR_TOKEN", "")
PORT = int(os.environ.get("PORT", "8099"))
GUID = b"258EAFA5-E914-47DA-95CA-C5AB0DC85B11"


def log(*a):
    print(*a, flush=True)


# ---------------------------------------------------------------- Konfiguration
with open(OPTIONS_PATH, encoding="utf-8") as f:
    OPT = json.load(f)

CFG = {
    "url": "",            # leer = gleicher Server wie die Seite
    "token": "proxy",     # Platzhalter, wird nicht benutzt
    "night": {"enabled": OPT["night_enabled"], "from": OPT["night_from"], "to": OPT["night_to"]},
    "temp": {"entity": OPT["temp_entity"], "sub": OPT.get("temp_sub", "")},
    "weather": OPT["weather"],
    "power": {"entity": OPT["power_entity"]},
    "heat": {"entity": OPT["heat_entity"]},
    "lights": OPT["lights"],
    "scenes": OPT["scenes"],
    "laundry": OPT["laundry"],
    "tv": {"entity": OPT["tv_entity"], "sources": OPT["tv_sources"], "xbox": OPT.get("xbox_entity") or ""},
    "mute": OPT["mute_players"],
}
LIGHTS = {e for g in OPT["lights"] for e in g["entities"]}
SCENES = {s["entity"] for s in OPT["scenes"]}
MUTE = set(OPT["mute_players"])
LAUNDRY = {e for l in OPT["laundry"] for e in (l["state_entity"], l["phase_entity"], l["time_entity"])}
MEDIA = {OPT["tv_entity"]} | ({OPT["xbox_entity"]} if OPT.get("xbox_entity") else set())
READ = {OPT["temp_entity"], OPT["power_entity"], OPT["heat_entity"], OPT["weather"]} | LIGHTS | LAUNDRY | MEDIA | MUTE


def entity_list(target):
    """Entity-IDs aus einem Ziel (Text oder Liste) als Liste, sonst None."""
    if isinstance(target, str):
        return [target]
    if isinstance(target, list) and target and all(isinstance(x, str) for x in target):
        return target
    return None


def filter_message(m):
    """Gibt die (neu aufgebaute) erlaubte Nachricht zurueck oder None."""
    if not isinstance(m, dict) or not isinstance(m.get("id"), int):
        return None
    t, i = m.get("type"), m["id"]
    if t == "ping":
        return {"id": i, "type": "ping"}
    if t == "subscribe_entities":
        ids = [e for e in (m.get("entity_ids") or []) if e in READ]
        return {"id": i, "type": t, "entity_ids": ids} if ids else None
    if t == "weather/subscribe_forecast":
        if m.get("entity_id") == OPT["weather"] and m.get("forecast_type") in ("daily", "hourly", "twice_daily"):
            return {"id": i, "type": t, "entity_id": m["entity_id"], "forecast_type": m["forecast_type"]}
        return None
    if t == "call_service":
        ents = entity_list((m.get("target") or {}).get("entity_id"))
        if not ents:
            return None
        dom, srv = m.get("domain"), m.get("service")
        if dom == "scene" and srv == "turn_on" and all(e in SCENES for e in ents):
            return {"id": i, "type": t, "domain": dom, "service": srv, "target": {"entity_id": ents}}
        if dom == "media_player" and srv == "volume_mute" and all(e in MUTE for e in ents):
            d = m.get("service_data")
            if isinstance(d, dict) and set(d) == {"is_volume_muted"} and isinstance(d["is_volume_muted"], bool):
                return {"id": i, "type": t, "domain": dom, "service": srv, "service_data": d,
                        "target": {"entity_id": ents}}
            return None
        if dom == "homeassistant" and srv == "turn_off" and all(e in LIGHTS for e in ents):
            return {"id": i, "type": t, "domain": dom, "service": srv, "target": {"entity_id": ents}}
    return None


def calc_version():
    """Kurzer Fingerabdruck aller Seitendateien und der Einstellungen: aendert sich bei jedem Update."""
    h = hashlib.sha1(json.dumps(CFG, sort_keys=True).encode("utf-8"))
    for root, _, files in sorted(os.walk(WWW)):
        for n in sorted(files):
            with open(os.path.join(root, n), "rb") as f:
                h.update(n.encode() + f.read())
    return h.hexdigest()[:12]


VERSION = calc_version()


# ---------------------------------------------------------------- Samsung-URL-Launcher: kleine Tizen-Web-App
# Der URL Launcher nimmt keine normale Webseite, sondern eine "Web-App" (sssp_config.xml + .wgt).
# Die App besteht nur aus einer Weiterleitung auf diese Seite. Sie wird passend zur Adresse gebaut, unter der
# das Display den Server erreicht.
WGT_CONFIG = """<?xml version="1.0" encoding="UTF-8"?>
<widget xmlns="http://www.w3.org/ns/widgets" xmlns:tizen="http://tizen.org/ns/widgets" id="http://example.com/HomeKiosk" version="1.0.0" viewmodes="maximized">
  <tizen:application id="HomeKiosk1.HomeKiosk" package="HomeKiosk1" required_version="2.3"/>
  <content src="index.html"/>
  <feature name="http://tizen.org/feature/screen.size.all"/>
  <icon src="icon.png"/>
  <access origin="*" subdomains="true"/>
  <tizen:allow-navigation>*</tizen:allow-navigation>
  <name>HomeKiosk</name>
  <tizen:profile name="tv-samsung"/>
  <tizen:setting screen-orientation="landscape" context-menu="disable" background-support="disable" encryption="disable" install-location="auto"/>
</widget>
"""
WGT_INDEX = """<!DOCTYPE html><html><head><meta charset="utf-8"><title>Zuhause</title>
<style>html,body{margin:0;height:100%;background:#1E1A1B;color:#C6A27E;font-family:Arial,sans-serif;font-size:4vh;text-align:center}
body{padding-top:44vh}</style></head><body>Einen Moment bitte …
<script>location.replace("__URL__");</script></body></html>
"""


def build_wgt(base_url):
    """Gibt die .wgt-Datei (zip) fuer die angegebene Basisadresse zurueck. Immer gleich fuer gleiche Adresse."""
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_STORED) as z:
        page = WGT_INDEX.replace("__URL__", base_url).encode("utf-8")
        page += b"<!--" + b" " * max(0, 700 - len(page) - 7) + b"-->"   # feste Laenge -> feste Paketgroesse
        files = [("config.xml", WGT_CONFIG.encode("utf-8")), ("index.html", page)]
        try:
            with open(os.path.join(WWW, "icon.png"), "rb") as f:
                files.append(("icon.png", f.read()))
        except OSError:
            pass
        for name, data in files:
            zi = zipfile.ZipInfo(name, date_time=(2026, 1, 1, 0, 0, 0))
            zi.compress_type = zipfile.ZIP_STORED
            zi.external_attr = 0o644 << 16
            z.writestr(zi, data)
    return buf.getvalue()


def base_url_from(hdr):
    host = hdr.get("host", "").strip() or "homeassistant.local:%d" % PORT
    return "http://" + host + "/"


# ---------------------------------------------------------------- WebSocket (RFC 6455, minimal)
def unmask(data, mask):
    if not data:
        return data
    m = (mask * (len(data) // 4 + 1))[: len(data)]
    return (int.from_bytes(data, "big") ^ int.from_bytes(m, "big")).to_bytes(len(data), "big")


class WS:
    def __init__(self, reader, writer, client):
        self.r, self.w, self.client = reader, writer, client
        self.closed = False
        self.lock = asyncio.Lock()

    async def _frame(self, op, payload):
        hdr = bytearray([0x80 | op])
        n = len(payload)
        mask_bit = 0x80 if self.client else 0
        if n < 126:
            hdr.append(mask_bit | n)
        elif n < 65536:
            hdr.append(mask_bit | 126)
            hdr += n.to_bytes(2, "big")
        else:
            hdr.append(mask_bit | 127)
            hdr += n.to_bytes(8, "big")
        if self.client:
            mask = os.urandom(4)
            hdr += mask
            payload = unmask(payload, mask)
        async with self.lock:
            self.w.write(bytes(hdr) + payload)
            await self.w.drain()

    async def send(self, text):
        await self._frame(0x1, text.encode("utf-8"))

    async def close(self):
        if not self.closed:
            self.closed = True
            try:
                await self._frame(0x8, b"")
            except Exception:
                pass
            try:
                self.w.close()
            except Exception:
                pass

    async def recv(self):
        """Naechste Textnachricht als str, None bei Ende."""
        buf, first = b"", None
        while True:
            try:
                h = await self.r.readexactly(2)
                op, ln = h[0] & 0x0F, h[1] & 0x7F
                fin = h[0] & 0x80
                if ln == 126:
                    ln = int.from_bytes(await self.r.readexactly(2), "big")
                elif ln == 127:
                    ln = int.from_bytes(await self.r.readexactly(8), "big")
                if ln > 8 * 1024 * 1024:
                    return None
                mask = await self.r.readexactly(4) if h[1] & 0x80 else None
                data = await self.r.readexactly(ln)
            except (asyncio.IncompleteReadError, ConnectionError, OSError):
                return None
            if mask:
                data = unmask(data, mask)
            if op == 0x8:
                await self.close()
                return None
            if op == 0x9:
                await self._frame(0xA, data)
                continue
            if op == 0xA:
                continue
            if op in (0x1, 0x2):
                first, buf = op, data
            elif op == 0x0:
                buf += data
            if fin:
                return buf.decode("utf-8", "replace") if first == 0x1 else None


async def ws_connect(url):
    u = urlsplit(url)
    port = u.port or 80
    r, w = await asyncio.open_connection(u.hostname, port)
    key = base64.b64encode(os.urandom(16)).decode()
    w.write(
        (f"GET {u.path or '/'} HTTP/1.1\r\nHost: {u.hostname}:{port}\r\nUpgrade: websocket\r\n"
         f"Connection: Upgrade\r\nSec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n").encode()
    )
    await w.drain()
    head = await r.readuntil(b"\r\n\r\n")
    if b" 101 " not in head.split(b"\r\n")[0] + b" ":
        raise ConnectionError("Upgrade abgelehnt")
    return WS(r, w, client=True)


# ---------------------------------------------------------------- Vermittlung Browser <-> Home Assistant
async def proxy(browser):
    await browser.send(json.dumps({"type": "auth_required"}))
    first = await asyncio.wait_for(browser.recv(), 10)
    try:
        if json.loads(first or "{}").get("type") != "auth":
            return
    except ValueError:
        return
    try:
        up = await ws_connect(UPSTREAM)
        await up.recv()  # auth_required
        await up.send(json.dumps({"type": "auth", "access_token": TOKEN}))
        res = json.loads(await asyncio.wait_for(up.recv(), 10) or "{}")
        if res.get("type") != "auth_ok":
            raise ConnectionError("Anmeldung bei Home Assistant fehlgeschlagen")
    except Exception as e:
        log("Upstream-Fehler:", e)
        await browser.send(json.dumps({"type": "auth_invalid", "message": "upstream"}))
        return
    await browser.send(json.dumps({"type": "auth_ok", "ha_version": "proxy"}))

    async def down():
        while True:
            msg = await up.recv()
            if msg is None:
                break
            await browser.send(msg)
        await browser.close()

    task = asyncio.ensure_future(down())
    try:
        while True:
            raw = await browser.recv()
            if raw is None:
                break
            try:
                m = json.loads(raw)
            except ValueError:
                continue
            ok = filter_message(m)
            if ok is None:
                mid = m.get("id") if isinstance(m, dict) else None
                log("abgelehnt:", str(raw)[:200])
                if isinstance(mid, int):
                    await browser.send(json.dumps({"id": mid, "type": "result", "success": False,
                                                   "error": {"code": "unauthorized", "message": "nicht erlaubt"}}))
                continue
            await up.send(json.dumps(ok))
    finally:
        task.cancel()
        await up.close()


# ---------------------------------------------------------------- HTTP
async def respond(w, status, body, ctype="text/plain; charset=utf-8", extra=""):
    head = (f"HTTP/1.1 {status}\r\nContent-Type: {ctype}\r\nContent-Length: {len(body)}\r\n"
            f"Cache-Control: no-cache\r\nConnection: close\r\n{extra}\r\n")
    w.write(head.encode() + body)
    await w.drain()


async def handle(reader, writer):
    ws = None
    try:
        head = await asyncio.wait_for(reader.readuntil(b"\r\n\r\n"), 15)
        lines = head.decode("latin-1").split("\r\n")
        parts = lines[0].split(" ")
        if len(parts) < 2 or parts[0] != "GET":
            return await respond(writer, "405 Method Not Allowed", b"nur GET")
        path = urlsplit(parts[1]).path
        peer = writer.get_extra_info("peername")
        if path.lower().startswith("/app") or path.lower().endswith((".xml", ".wgt")):
            log("Display-Abruf:", path, "von", peer[0] if peer else "?")
            lp = path.lower()
            # Das Display haengt an die eingegebene Adresse teils selbst "sssp_config.xml" bzw. den Paketnamen an.
            if lp.startswith("/app") or lp in ("/sssp_config.xml", "/homekiosk.wgt"):
                path = "/app/HomeKiosk.wgt" if lp.endswith(".wgt") else "/app/sssp_config.xml"
        hdr = {}
        for ln in lines[1:]:
            if ":" in ln:
                k, v = ln.split(":", 1)
                hdr[k.strip().lower()] = v.strip()

        if path == "/ws" and hdr.get("upgrade", "").lower() == "websocket":
            acc = base64.b64encode(hashlib.sha1(hdr["sec-websocket-key"].encode() + GUID).digest()).decode()
            writer.write(("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\n"
                          f"Connection: Upgrade\r\nSec-WebSocket-Accept: {acc}\r\n\r\n").encode())
            await writer.drain()
            ws = WS(reader, writer, client=False)
            return await proxy(ws)

        if path in ("/app", "/app/", "/app/sssp_config.xml", "/sssp_config.xml"):
            size = len(build_wgt(base_url_from(hdr)))
            body = ('<?xml version="1.0" encoding="UTF-8"?>\n<widget>\n  <ver>1.0.0</ver>\n  <size>%d</size>\n'
                    '  <widgetname>HomeKiosk</widgetname>\n</widget>\n' % size).encode("utf-8")
            return await respond(writer, "200 OK", body, "text/xml")

        if path in ("/app/HomeKiosk.wgt", "/HomeKiosk.wgt"):
            return await respond(writer, "200 OK", build_wgt(base_url_from(hdr)), "application/octet-stream")

        if path == "/version":
            return await respond(writer, "200 OK", VERSION.encode(), "text/plain")

        if path == "/config.js":
            body = ("window.KIOSK_CONFIG = " + json.dumps(CFG, ensure_ascii=False) + ";").encode("utf-8")
            return await respond(writer, "200 OK", body, "application/javascript; charset=utf-8")

        rel = "index.html" if path in ("/", "") else path.lstrip("/")
        full = os.path.realpath(os.path.join(WWW, rel))
        if not full.startswith(os.path.realpath(WWW) + os.sep) or not os.path.isfile(full):
            return await respond(writer, "404 Not Found", b"nicht gefunden")
        ctype = mimetypes.guess_type(full)[0] or "application/octet-stream"
        if ctype.startswith("text/") or ctype in ("application/javascript",):
            ctype += "; charset=utf-8"
        with open(full, "rb") as f:
            await respond(writer, "200 OK", f.read(), ctype)
    except (asyncio.TimeoutError, asyncio.IncompleteReadError, ConnectionError, asyncio.LimitOverrunError):
        pass
    except Exception as e:  # nie den Server beenden
        log("Fehler:", repr(e))
    finally:
        try:
            if ws:
                await ws.close()
            writer.close()
        except Exception:
            pass


async def main():
    server = await asyncio.start_server(handle, "0.0.0.0", PORT)
    log(f"Display-Server laeuft auf Port {PORT}, Upstream {UPSTREAM}")
    async with server:
        await server.serve_forever()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        sys.exit(0)
