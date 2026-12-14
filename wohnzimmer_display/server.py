#!/usr/bin/env python3
"""Wohnzimmer-Display: liefert die Webseite aus und vermittelt zu Home Assistant.

Das Display bekommt KEIN Token. Dieser Server meldet sich selbst bei Home Assistant an
(Supervisor-Token) und leitet nur das weiter, was die Seite braucht:
  - Zustaende der konfigurierten Entitaeten lesen
  - Wettervorschau lesen
  - den Musik-Player (z. B. Alexa in der Kueche) anzeigen und Zurueck / Pause / Weiter / Leiser / Lauter
  - die konfigurierten Szenen und Skripte (z. B. Saugroboter) starten
  - die konfigurierten Lichter ausschalten
  - Kinder-allein-Modus ein/aus und die Anruf-Schalter setzen (Hilfsschalter)
  - die naechsten Busabfahrten der eingestellten Verbindung lesen
  - Wasserverbrauch heute und die Energie-Uebersicht (Strom woher / wohin) lesen
  - die evcc-Lademodi (Aus / Smart / Sofort) der festgelegten Geraete umstellen
  - Fitnesswerte (Garmin) und die Stunden der Tageszeit-Modi lesen bzw. an die Seite geben
Alles andere wird abgelehnt. Nur Python-Standardbibliothek, keine Pakete noetig.
"""
import asyncio
import base64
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

# Fehlt die Option (App-Update ohne neue Einstellung), gilt die Kueche; ein leerer Wert schaltet die Musik aus.
MUSIC_ENTITY = OPT["music_entity"] if "music_entity" in OPT else "media_player.kuche"
MUSIC_ENTITY = MUSIC_ENTITY or ""

# Kinder-allein-Modus (Hilfsschalter in Home Assistant); fehlt die Option, gelten diese Namen
KIDS_MODE = OPT["kids_mode_entity"] if "kids_mode_entity" in OPT else "input_boolean.kinder_allein"
KIDS_BTN = OPT["kids_button_entity"] if "kids_button_entity" in OPT else "input_boolean.kinder_rufknopf"
KIDS_MODE, KIDS_BTN = KIDS_MODE or "", KIDS_BTN or ""
# Anruf-Schalter: Mama (Standardseite) und beide nacheinander (Kinder-allein-Seite); leer = aus
MOM_BTN = (OPT["mom_button_entity"] if "mom_button_entity" in OPT else "input_boolean.mama_rufknopf") or ""
BOTH_BTN = (OPT["kids_call_entity"] if "kids_call_entity" in OPT else "input_boolean.kinder_notruf") or ""
CALL_BTNS = {e for e in (KIDS_BTN, MOM_BTN, BOTH_BTN) if e}

# Wasserverbrauch heute (Partei und ganzes Haus); fehlt die Option, gelten diese Namen
WATER = OPT.get("water_entity") or "sensor.wohnung_wasser_heute"
WATER_HOUSE = OPT.get("water_house_entity") or "sensor.haus_wasser_heute"

# Tageszeit-Modi (volle Stunden, Ortszeit des Displays); fehlen die Optionen, gelten diese Werte:
#   04-10 Morgen (Wetter), 10-20 Tag (Kochen), 20-01 Abend (Fernsehen), 01-04 schwarz
def _hour(key, default):
    v = OPT.get(key)
    return v if isinstance(v, int) and not isinstance(v, bool) and 0 <= v <= 23 else default


# Busabfahrten (Integration "Swiss public transport"): ID des Eintrags; leer = aus. Stunden: von (inkl.) bis (exkl.)
BUS = {"entry": OPT.get("bus_entry") or "", "from": _hour("bus_from", 6), "to": _hour("bus_to", 8)}

# Rolllaeden, Saugroboter und TV-Fernbedienung (Menue "Haus"); die Fernbedienung (remote.*) erscheint erst,
# wenn die Samsung-Integration eingerichtet und "remote_entity" eingetragen ist.
SHUTTERS = [
    {"label": "Bad", "entity": "cover.storen_bad"},
    {"label": "Schlafzimmer", "entity": "cover.storen_schlafzimmer"},
    {"label": "Büro", "entity": "cover.storen_buero"},
    {"label": "Gang unten", "entity": "cover.storen_gang_unten"},
    {"label": "Gang oben", "entity": "cover.storen_gang_oben"},
    {"label": "Waschküche", "entity": "cover.storen_waschkueche"},
]
VAC = {"entity": "vacuum.saugroboter", "battery": "sensor.saugroboter_batterie",
       "label": "Saugroboter"}
REMOTE = OPT.get("remote_entity") or ""
REMOTE_KEYS = {"KEY_UP", "KEY_DOWN", "KEY_LEFT", "KEY_RIGHT", "KEY_ENTER", "KEY_RETURN", "KEY_HOME", "KEY_MENU",
               "KEY_VOLUP", "KEY_VOLDOWN", "KEY_MUTE", "KEY_POWER", "KEY_CHUP", "KEY_CHDOWN", "KEY_PLAY",
               "KEY_PAUSE", "KEY_SOURCE"}

MODES = {
    "morning_from": _hour("mode_morning_from", 4),
    "day_from": _hour("mode_day_from", 10),
    "evening_from": _hour("mode_evening_from", 20),
    "black_from": _hour("mode_black_from", 1),
    "black_to": _hour("mode_black_to", 4),
}

# Fitness (Garmin-Integration): nur lesen, zur Motivation am Display
FIT = {
    "steps": "sensor.garmin_connect_schritte",
    "goal": "sensor.garmin_connect_tagliches_schrittziel",
    "yesterday": "sensor.garmin_connect_schritte_gestern",
    "intensity": "sensor.garmin_connect_intensive_minuten_pro_woche",
    "battery": "sensor.garmin_connect_body_battery",
    "sleep": "sensor.garmin_connect_schlafwert",
    "sleep_min": "sensor.garmin_connect_schlafdauer",
    "rest_hr": "sensor.garmin_connect_ruhepuls",
}

# Energie-Uebersicht: nur lesen
ENERGY = {
    "pv": ["sensor.master_wechselrichter_pv_power_total", "sensor.wechselrichter_slave_pv_power_total"],
    "battery": ["sensor.master_wechselrichter_battery_power", "sensor.wechselrichter_slave_battery_power"],
    "soc": ["sensor.master_wechselrichter_battery_state_of_charge", "sensor.wechselrichter_slave_battery_state_of_charge"],
    "grid": "sensor.gesamt_leistung",
    "pv_today": ["sensor.master_wechselrichter_today_s_pv_generation", "sensor.wechselrichter_slave_today_s_pv_generation"],
    "users": [
        {"label": "Wohnung 1", "entity": "sensor.wohnung_1_leistung"},
        {"label": "Wohnung 2", "entity": "sensor.wohnung_2_leistung"},
        {"label": "Allgemein", "entity": "sensor.allgemein_leistung"},
        {"label": "Heizung & Boiler", "entity": "sensor.waerme_leistung"},
    ],
}

# evcc-Lademodi: Auswahlfeld, Status und Leistung (kW); nur die hier genannten Wallboxen sind umstellbar
CHARGE = [
    {"label": "Wallbox", "mode": "select.evcc_wallbox_mode", "power": "sensor.evcc_wallbox_charge_power",
     "charging": "binary_sensor.evcc_wallbox_charging", "connected": "binary_sensor.evcc_wallbox_connected"},
]
CHARGE_MODES = {"off", "smart", "now"}   # nur diese Modi darf die Seite setzen

# Kalender (7-Tage-Ansicht): nur lesen; an die Seite gehen nur Titel, Beginn und Ende
CALENDARS = [c for c in OPT.get("calendars", [
    {"entity": "calendar.person_1", "name": "Person 1"},
    {"entity": "calendar.person_2", "name": "Person 2"},
]) if c.get("entity")]
# Arbeitskalender (nur frei / besetzt); ein leerer Wert schaltet die Anzeige aus
WORK = {"entity": OPT.get("work_calendar", "calendar.arbeit") or "", "name": OPT.get("work_name") or "Person 1"}
CALENDAR_IDS = {c["entity"] for c in CALENDARS} | ({WORK["entity"]} if WORK["entity"] else set())

# Eigene Hausdaten (Option "haus_json"): ersetzt die Beispielwerte oben
HAUS = json.loads(OPT.get("haus_json") or "{}")
SHUTTERS = HAUS.get("shutters", SHUTTERS)
VAC = HAUS.get("vac", VAC)
FIT = HAUS.get("fit", FIT)
ENERGY = HAUS.get("energy", ENERGY)
CHARGE = HAUS.get("charge", CHARGE)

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
    "music": {"entity": MUSIC_ENTITY},
    "bus": {"enabled": bool(BUS["entry"]), "from": BUS["from"], "to": BUS["to"]},
    "kids": {"mode": KIDS_MODE, "button": KIDS_BTN, "mom": MOM_BTN, "both": BOTH_BTN},
    "water": {"entity": WATER, "house": WATER_HOUSE},
    "energy": ENERGY,
    "charge": CHARGE,
    "modes": MODES,
    "fit": FIT,
    "shutters": SHUTTERS,
    "vac": VAC,
    "remote": REMOTE,
    "calendars": CALENDARS,
    "work": WORK,
}
LIGHTS = {e for g in OPT["lights"] for e in g["entities"]}
SCENES = {s["entity"] for s in OPT["scenes"]}
MUSIC = {MUSIC_ENTITY} if MUSIC_ENTITY else set()
KIDS = {e for e in (KIDS_MODE,) if e} | CALL_BTNS
MUTE = set(OPT["mute_players"]) | MUSIC   # "Alles stumm" gilt auch fuer die Musik
LAUNDRY = {e for l in OPT["laundry"] for e in (l["state_entity"], l["phase_entity"], l["time_entity"])}
MEDIA = {OPT["tv_entity"]} | ({OPT["xbox_entity"]} if OPT.get("xbox_entity") else set())
CHARGE_SELECT = {c["mode"] for c in CHARGE}
ENERGY_READ = set(ENERGY["pv"] + ENERGY["battery"] + ENERGY["soc"] + ENERGY["pv_today"] + [ENERGY["grid"]]) | \
    {u["entity"] for u in ENERGY["users"]}
CHARGE_READ = {e for c in CHARGE for e in (c["mode"], c["power"], c["charging"], c["connected"]) if e}
FIT_READ = set(FIT.values())
HOUSE_READ = {x["entity"] for x in SHUTTERS} | {VAC["entity"], VAC["battery"]} | ({REMOTE} if REMOTE else set())
READ = HOUSE_READ | {OPT["temp_entity"], OPT["power_entity"], OPT["heat_entity"], OPT["weather"], WATER, WATER_HOUSE} | LIGHTS | LAUNDRY | \
    MEDIA | MUTE | MUSIC | KIDS | ENERGY_READ | CHARGE_READ | FIT_READ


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
        if m.get("domain") == "swiss_public_transport" and m.get("service") == "fetch_connections" and BUS["entry"]:
            # Verbindung und Anzahl legt der Server fest, die Seite kann nichts anderes abfragen
            return {"id": i, "type": t, "domain": m["domain"], "service": m["service"],
                    "service_data": {"config_entry_id": BUS["entry"], "limit": 6}, "return_response": True}
        ents = entity_list((m.get("target") or {}).get("entity_id"))
        if not ents:
            return None
        dom, srv = m.get("domain"), m.get("service")
        if dom == "calendar" and srv == "get_events" and len(ents) == 1 and ents[0] in CALENDAR_IDS:
            # Zeitraum legt der Server fest: ab jetzt 7 Tage
            return {"id": i, "type": t, "domain": dom, "service": srv, "service_data": {"duration": {"days": 7}},
                    "target": {"entity_id": ents}, "return_response": True}
        if dom in ("scene", "script") and srv == "turn_on" and all(e in SCENES and e.startswith(dom + ".") for e in ents):
            return {"id": i, "type": t, "domain": dom, "service": srv, "target": {"entity_id": ents}}
        if dom == "select" and srv == "select_option" and len(ents) == 1 and ents[0] in CHARGE_SELECT:
            d = m.get("service_data")
            if isinstance(d, dict) and set(d) == {"option"} and d["option"] in CHARGE_MODES:
                return {"id": i, "type": t, "domain": dom, "service": srv, "service_data": {"option": d["option"]},
                        "target": {"entity_id": ents}}
            return None
        if dom == "media_player" and srv in ("turn_off", "volume_up", "volume_down") and \
                all(e == OPT["tv_entity"] for e in ents):
            return {"id": i, "type": t, "domain": dom, "service": srv, "target": {"entity_id": ents}}
        if dom == "input_boolean" and srv in ("turn_on", "turn_off") and len(ents) == 1 and ents[0] in CALL_BTNS:
            return {"id": i, "type": t, "domain": dom, "service": srv, "target": {"entity_id": ents}}
        if dom == "input_boolean" and KIDS_MODE and srv in ("turn_on", "turn_off") and ents == [KIDS_MODE]:
            return {"id": i, "type": t, "domain": dom, "service": srv, "target": {"entity_id": ents}}
        if dom == "media_player" and MUSIC_ENTITY and \
                srv in ("media_play", "media_pause", "media_next_track", "media_previous_track", "volume_up", "volume_down") \
                and all(e == MUSIC_ENTITY for e in ents):
            return {"id": i, "type": t, "domain": dom, "service": srv, "target": {"entity_id": ents}}
        if dom == "media_player" and srv == "volume_mute" and all(e in MUTE for e in ents):
            d = m.get("service_data")
            if isinstance(d, dict) and set(d) == {"is_volume_muted"} and isinstance(d["is_volume_muted"], bool):
                return {"id": i, "type": t, "domain": dom, "service": srv, "service_data": d,
                        "target": {"entity_id": ents}}
            return None
        if dom == "climate" and srv == "set_temperature" and ents == [OPT["temp_entity"]]:
            d = m.get("service_data")
            if isinstance(d, dict) and set(d) == {"temperature"} and not isinstance(d["temperature"], bool) \
                    and isinstance(d["temperature"], (int, float)) and 5 <= d["temperature"] <= 30:
                return {"id": i, "type": t, "domain": dom, "service": srv,
                        "service_data": {"temperature": float(d["temperature"])}, "target": {"entity_id": ents}}
            return None
        if dom == "cover" and srv in ("open_cover", "close_cover", "stop_cover") and \
                all(e in {x["entity"] for x in SHUTTERS} for e in ents):
            return {"id": i, "type": t, "domain": dom, "service": srv, "target": {"entity_id": ents}}
        if dom == "vacuum" and srv in ("start", "pause", "return_to_base") and ents == [VAC["entity"]]:
            return {"id": i, "type": t, "domain": dom, "service": srv, "target": {"entity_id": ents}}
        if dom == "remote" and srv == "send_command" and REMOTE and ents == [REMOTE]:
            d = m.get("service_data")
            if isinstance(d, dict) and set(d) == {"command"} and d["command"] in REMOTE_KEYS:
                return {"id": i, "type": t, "domain": dom, "service": srv, "service_data": {"command": d["command"]},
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


def strip_events(msg):
    """Kalender-Antwort kuerzen: Beschreibung, Ort usw. (z. B. Besprechungs-Passcodes) bleiben im Haus-Server."""
    try:
        m = json.loads(msg)
        resp = (m.get("result") or {}).get("response") or {}
        for cal in resp.values():
            cal["events"] = [{k: e.get(k) for k in ("summary", "start", "end")} for e in cal.get("events", [])]
        return json.dumps(m, ensure_ascii=False)
    except (ValueError, AttributeError, TypeError):
        return None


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

    calendar_ids = set()   # Anfrage-Nummern, deren Antwort gekuerzt werden muss

    async def down():
        while True:
            msg = await up.recv()
            if msg is None:
                break
            if calendar_ids:
                try:
                    mid = json.loads(msg).get("id")
                except (ValueError, AttributeError):
                    mid = None
                if mid in calendar_ids:
                    calendar_ids.discard(mid)
                    msg = strip_events(msg)
                    if msg is None:
                        continue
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
            if ok.get("domain") == "calendar":
                calendar_ids.add(ok["id"])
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
