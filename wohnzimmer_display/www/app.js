// Wohnzimmer-Display. Bewusst ES5 (alter Tizen-Browser, Chromium ~56).
(function () {
  "use strict";
  var cfg = window.KIOSK_CONFIG;
  var S = {};                 // Zustaende: entity_id -> {state, attributes}
  var ws = null, retry = 0, msgId = 1, pending = {};
  var idSub = 0, idFc = 0, pingTimer = null, pongTimer = null;
  var forecast = [], hourly = [], connected = false, idFh = 0;
  var mode = "tag";           // Tageszeit-Modus: morgen | tag | abend
  var activeScene = null, activeAt = 0, activeKey = null;
  var undimUntil = 0, toastTimer = null;

  function $(id) { return document.getElementById(id); }
  function setText(el, t) { if (el._t !== t) { el._t = t; el.textContent = t; } }
  function setHtml(el, h) { if (el._h !== h) { el._h = h; el.innerHTML = h; } }
  function num(x) { var n = parseFloat(x); return isNaN(n) ? null : n; }
  function fmt(n, d) { return n.toFixed(d).replace(".", ","); }

  // ---------- Symbole (einfache Linien-SVGs) ----------
  function svg(inner) {
    return '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3" ' +
      'stroke-linecap="round" stroke-linejoin="round">' + inner + '</svg>';
  }
  var CLOUD = '<path d="M20 46a10 10 0 0 1 0-20 14 14 0 0 1 27 3 9 9 0 0 1-2 17z"/>';
  var ICON = {
    tv: svg('<rect x="8" y="12" width="48" height="32" rx="4"/><path d="M24 54h16M32 44v10"/>'),
    essen: svg('<circle cx="34" cy="32" r="15"/><circle cx="34" cy="32" r="8"/><path d="M8 12v14M13 12v14M18 12v14M8 26h10M13 26v28"/><path d="M58 14c-5 5-6 13-5 22h5zM58 36v18"/>'),
    kochen: svg('<path d="M12 30h40v14a8 8 0 0 1-8 8H20a8 8 0 0 1-8-8z"/><path d="M6 30h52M22 22c0-4 4-5 4-10M34 22c0-4 4-5 4-10M46 22c0-4 4-5 4-10"/>'),
    spielen: svg('<rect x="10" y="10" width="44" height="44" rx="9"/><circle cx="23" cy="23" r="2.5"/><circle cx="41" cy="23" r="2.5"/><circle cx="32" cy="32" r="2.5"/><circle cx="23" cy="41" r="2.5"/><circle cx="41" cy="41" r="2.5"/>'),
    hausaufgaben: svg('<path d="M10 54l4-14L42 12l10 10-28 28z"/><path d="M36 18l10 10M10 54l10-4"/>'),
    sauger: svg('<circle cx="32" cy="32" r="22"/><circle cx="32" cy="26" r="6"/><path d="M14 44h36"/>'),
    wischen: svg('<path d="M46 8L32 34"/><path d="M20 34h24l4 14H16z"/><path d="M22 48v6M32 48v8M42 48v6"/>'),
    bulb: svg('<path d="M32 8a16 16 0 0 0-9 29c2 2 3 4 3 7h12c0-3 1-5 3-7A16 16 0 0 0 32 8z"/><path d="M26 52h12M28 58h8"/>'),
    check: svg('<circle cx="32" cy="32" r="24"/><path d="M20 33l8 8 16-17"/>'),
    sunny: svg('<circle cx="32" cy="32" r="10"/><path d="M32 8v6M32 50v6M8 32h6M50 32h6M15 15l4 4M45 45l4 4M49 15l-4 4M19 45l-4 4"/>'),
    night: svg('<path d="M46 40A18 18 0 0 1 26 12a20 20 0 1 0 20 28z"/>'),
    cloudy: svg(CLOUD),
    partly: svg('<circle cx="24" cy="22" r="7"/><path d="M24 8v3M10 22h3M13 11l2 2M35 11l-2 2"/><path d="M26 52a9 9 0 0 1 0-18 12 12 0 0 1 23 3 8 8 0 0 1-2 15z"/>'),
    rain: svg(CLOUD + '<path d="M22 52l-3 6M33 52l-3 6M44 52l-3 6"/>'),
    snow: svg(CLOUD + '<path d="M22 54h.1M33 54h.1M44 54h.1M27 59h.1M38 59h.1"/>'),
    fog: svg('<path d="M10 22h44M14 32h36M10 42h44M18 52h28"/>'),
    storm: svg(CLOUD + '<path d="M34 46l-6 9h8l-4 9"/>'),
    wash: svg('<rect x="12" y="6" width="40" height="52" rx="5"/><circle cx="32" cy="36" r="13"/><path d="M24 36c3-4 5 4 8 0s5 4 8 0M20 14h4M30 14h14"/>'),
    mute: svg('<path d="M10 26h10l14-12v36L20 38H10z"/><path d="M42 26l12 12M54 26L42 38"/>'),
    prev: svg('<path d="M16 14v36M50 14L24 32l26 18z"/>'),
    next: svg('<path d="M48 14v36M14 14l26 18-26 18z"/>'),
    play: svg('<path d="M20 12l32 20-32 20z"/>'),
    pause: svg('<path d="M22 14v36M42 14v36"/>'),
    music: svg('<path d="M24 46V14l26-6v32"/><circle cx="17" cy="46" r="7"/><circle cx="43" cy="40" r="7"/>'),
    sound: svg('<path d="M10 26h10l14-12v36L20 38H10z"/><path d="M42 24a12 12 0 0 1 0 16M48 18a20 20 0 0 1 0 28"/>')
  };
  var COND = {
    "sunny": ["Sonnig", "sunny"], "clear-night": ["Klar", "night"],
    "partlycloudy": ["Teils bewölkt", "partly"], "cloudy": ["Bewölkt", "cloudy"],
    "rainy": ["Regen", "rain"], "pouring": ["Starkregen", "rain"],
    "snowy": ["Schnee", "snow"], "snowy-rainy": ["Schneeregen", "snow"],
    "fog": ["Nebel", "fog"], "hail": ["Hagel", "snow"],
    "lightning": ["Gewitter", "storm"], "lightning-rainy": ["Gewitter", "storm"],
    "windy": ["Windig", "cloudy"], "windy-variant": ["Windig", "cloudy"],
    "exceptional": ["Unwetter", "storm"]
  };
  function condInfo(c) { return COND[c] || ["", "cloudy"]; }

  // ---------- Verbindung ----------
  function wsUrl() { return (location.protocol === "https:" ? "wss://" : "ws://") + location.host + "/ws"; }
  function send(o) { if (ws && ws.readyState === 1) { ws.send(JSON.stringify(o)); } }

  function allEntities() {
    var l = [cfg.temp.entity, cfg.power.entity, cfg.heat.entity, cfg.weather], i, j;
    for (i = 0; i < cfg.lights.length; i++) {
      for (j = 0; j < cfg.lights[i].entities.length; j++) { l.push(cfg.lights[i].entities[j]); }
    }
    for (i = 0; i < cfg.laundry.length; i++) {
      l.push(cfg.laundry[i].state_entity, cfg.laundry[i].phase_entity, cfg.laundry[i].time_entity);
    }
    l.push(cfg.tv.entity);
    for (i = 0; cfg.shutters && i < cfg.shutters.length; i++) { l.push(cfg.shutters[i].entity); }
    if (cfg.vac) { l.push(cfg.vac.entity, cfg.vac.battery); }
    if (cfg.remote) { l.push(cfg.remote); }
    if (cfg.tv.xbox) { l.push(cfg.tv.xbox); }
    for (i = 0; i < cfg.mute.length; i++) { l.push(cfg.mute[i]); }
    if (cfg.music && cfg.music.entity) { l.push(cfg.music.entity); }
    if (cfg.kids && cfg.kids.mode) { l.push(cfg.kids.mode); }
    if (cfg.kids && cfg.kids.button) { l.push(cfg.kids.button); }
    if (cfg.kids && cfg.kids.mom) { l.push(cfg.kids.mom); }
    if (cfg.kids && cfg.kids.both) { l.push(cfg.kids.both); }
    if (cfg.water) { l.push(cfg.water.entity, cfg.water.house); }
    if (cfg.energy) {
      l = l.concat(cfg.energy.pv, cfg.energy.battery, cfg.energy.soc, cfg.energy.pv_today, [cfg.energy.grid]);
      for (i = 0; i < cfg.energy.users.length; i++) { l.push(cfg.energy.users[i].entity); }
    }
    if (cfg.fit) { for (i in cfg.fit) { if (cfg.fit.hasOwnProperty(i)) { l.push(cfg.fit[i]); } } }
    if (cfg.charge) {
      for (i = 0; i < cfg.charge.length; i++) {
        l.push(cfg.charge[i].mode, cfg.charge[i].power, cfg.charge[i].charging);
        if (cfg.charge[i].connected) { l.push(cfg.charge[i].connected); }
      }
    }
    return l;
  }

  function stopPing() {
    if (pingTimer) { clearInterval(pingTimer); pingTimer = null; }
    if (pongTimer) { clearTimeout(pongTimer); pongTimer = null; }
  }
  function startPing() {
    stopPing();
    pingTimer = setInterval(function () {
      send({ id: msgId++, type: "ping" });
      pongTimer = setTimeout(function () { try { ws.close(); } catch (e) {} }, 10000);
    }, 30000);
  }

  function setConnected(ok, msg) {
    connected = ok;
    document.body.className = (document.body.className.replace(/\boffline\b/g, "").replace(/\s+$/, "")) + (ok ? "" : " offline");
    setText($("banner"), msg || "");
  }

  function handleEntities(ev) {
    var id, d, cur, k, p;
    if (ev.a) {
      for (id in ev.a) { if (ev.a.hasOwnProperty(id)) { S[id] = { state: ev.a[id].s, attributes: ev.a[id].a || {} }; } }
    }
    if (ev.c) {
      for (id in ev.c) {
        if (!ev.c.hasOwnProperty(id)) { continue; }
        d = ev.c[id];
        cur = S[id] || { state: "", attributes: {} };
        if (d["+"]) {
          p = d["+"];
          if (p.s !== undefined) { cur.state = p.s; }
          if (p.a) { for (k in p.a) { if (p.a.hasOwnProperty(k)) { cur.attributes[k] = p.a[k]; } } }
        }
        if (d["-"] && d["-"].a) { for (k = 0; k < d["-"].a.length; k++) { delete cur.attributes[d["-"].a[k]]; } }
        S[id] = cur;
      }
    }
    if (ev.r) { for (k = 0; k < ev.r.length; k++) { delete S[ev.r[k]]; } }
    renderAll();
  }

  function onMessage(ev) {
    var m;
    try { m = JSON.parse(ev.data); } catch (e) { return; }
    if (m.type === "auth_required") {
      send({ type: "auth", access_token: cfg.token });
    } else if (m.type === "auth_ok") {
      retry = 0;
      setConnected(true, "");
      idSub = msgId++;
      send({ id: idSub, type: "subscribe_entities", entity_ids: allEntities() });
      idFc = msgId++;
      send({ id: idFc, type: "weather/subscribe_forecast", forecast_type: "daily", entity_id: cfg.weather });
      idFh = msgId++;
      send({ id: idFh, type: "weather/subscribe_forecast", forecast_type: "hourly", entity_id: cfg.weather });
      startPing();
      loadCalendars();
      busLoading = false; busAt = 0; busFails = 0; renderBus();
    } else if (m.type === "auth_invalid") {
      setConnected(false, "Verbindung wird aufgebaut …");
    } else if (m.type === "pong") {
      if (pongTimer) { clearTimeout(pongTimer); pongTimer = null; }
    } else if (m.type === "result") {
      if (pending[m.id]) { var cb = pending[m.id]; delete pending[m.id]; cb(m.success, m.result); }
    } else if (m.type === "event") {
      if (m.id === idSub) { handleEntities(m.event); }
      else if (m.id === idFc && m.event) { forecast = m.event.forecast || []; renderWeather(); }
      else if (m.id === idFh && m.event) { hourly = m.event.forecast || []; renderWeather(); }
    }
  }

  function connect() {
    try { ws = new WebSocket(wsUrl()); } catch (e) { scheduleRetry(); return; }
    ws.onmessage = onMessage;
    ws.onclose = function () {
      stopPing();
      setConnected(false, "Einen Moment bitte – Verbindung wird hergestellt …");
      scheduleRetry();
    };
    ws.onerror = function () { try { ws.close(); } catch (e) {} };
  }
  function scheduleRetry() { retry++; setTimeout(connect, Math.min(30000, 2000 * retry)); }

  function callService(domain, service, entities, cb, data) {
    var id = msgId++, msg = { id: id, type: "call_service", domain: domain, service: service, target: { entity_id: entities } };
    pending[id] = cb || function () {};
    if (data) { msg.service_data = data; }
    send(msg);
    setTimeout(function () { if (pending[id]) { var f = pending[id]; delete pending[id]; f(false); } }, 8000);
  }

  // ---------- Anzeige ----------
  function band(w, limits, words) {
    var i;
    for (i = 0; i < limits.length; i++) { if (w < limits[i]) { return i; } }
    return limits.length;
  }
  function power(w) {
    if (w === null) { return "-"; }
    if (w >= 1000) { return fmt(w / 1000, 1) + " kW"; }
    return Math.round(w) + " W";
  }

  function renderTemp() {
    var st = S[cfg.temp.entity], cur = st ? num(st.attributes.current_temperature) : null,
        tgt = st ? num(st.attributes.temperature) : null;
    setText($("tempVal"), cur === null ? "-" : fmt(cur, 1) + "°");
    if (tempPending !== null) { return; }
    setText($("tempSub"), tgt !== null ? "Wunsch " + fmt(tgt, tgt % 1 === 0 ? 0 : 1) + "°" : (cfg.temp.sub || ""));
  }

  var tempPending = null, tempTimer = null;
  function tempStep(dir) {
    var st = S[cfg.temp.entity];
    if (!st) { return; }
    var a = st.attributes, step = num(a.target_temp_step) || 0.5,
        lo = Math.max(num(a.min_temp) || 5, 5), hi = Math.min(num(a.max_temp) || 30, 30),
        base = tempPending !== null ? tempPending : num(a.temperature);
    if (base === null) { return; }
    var n = Math.round((base + dir * step) / step) * step;
    n = Math.max(lo, Math.min(hi, n));
    tempPending = n;
    setText($("tempSub"), "Wunsch " + fmt(n, n % 1 === 0 ? 0 : 1) + "°");
    if (tempTimer) { clearTimeout(tempTimer); }
    tempTimer = setTimeout(function () {
      var v = tempPending; tempTimer = null;
      callService("climate", "set_temperature", [cfg.temp.entity], function (ok) {
        tempPending = null;
        if (ok === false) { toast("Temperatur konnte nicht gesetzt werden", true); renderTemp(); }
        else { toast("Wunschtemperatur " + fmt(v, v % 1 === 0 ? 0 : 1) + "°"); }
      }, { temperature: v });
    }, 700);
  }

  function renderPower() {
    var st = S[cfg.power.entity], w = st ? num(st.state) : null;
    setText($("powVal"), power(w));
    var b = w === null ? 1 : band(w, [300, 1200]);
    setText($("powSub"), ["Wenig Strom", "Normal", "Viel Strom"][b]);
    $("powDot").className = "dot " + ["low", "mid", "high"][b];
  }

  // Wasser: Tagesverbrauch der eigenen Partei gross, darunter das ganze Haus (keine Live-Messung vorhanden)
  function litres(id) {
    var st = S[id], v = st ? num(st.state) : null, u = st ? st.attributes.unit_of_measurement : "";
    if (v === null) { return null; }
    return u === "L" ? v : v * 1000;
  }
  function vol(l) { return l >= 1000 ? fmt(l / 1000, 2) + " m³" : Math.round(l) + " L"; }
  function renderWater() {
    if (mode === "morgen" && cfg.fit) { renderBattery(); return; }
    setText($("watLab"), "Wasser heute");
    if (!cfg.water) { return; }
    var mine = litres(cfg.water.entity), house = litres(cfg.water.house);
    setText($("watVal"), mine === null ? "-" : vol(mine));
    setText($("watSub"), house === null ? "" : "Haus: " + vol(house));
  }

  function renderHeat() {
    if (mode === "morgen" && cfg.fit) { renderSleep(); return; }
    setText($("heatLab"), "Heizung");
    var st = S[cfg.heat.entity], w = st ? num(st.state) : null;
    setText($("heatVal"), power(w));
    var b = w === null ? 0 : band(w, [50, 500, 1500]);
    setText($("heatSub"), ["Heizung ruht", "Heizt leicht", "Heizt", "Heizt stark"][b]);
    $("heatDot").className = "dot " + ["low", "low", "mid", "high"][b];
  }

  var DAYS = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
  function range(f) {
    var hi = f ? num(f.temperature) : null, lo = f ? num(f.templow) : null;
    if (hi === null) { return "-"; }
    return (lo === null ? "bis " : Math.round(lo) + "° – ") + Math.round(hi) + "°";
  }
  // Erster Regen/Schnee in den naechsten 12 Stunden
  function rainLine() {
    var i, f, c, n = Math.min(hourly.length, 12), wet;
    if (!hourly.length) { return ""; }
    for (i = 0; i < n; i++) {
      f = hourly[i]; c = f.condition || "";
      if ((num(f.precipitation) || 0) >= 0.1 || /rainy|pouring|snowy|lightning|hail/.test(c)) {
        wet = /snow|hail/.test(c) ? "Schnee" : "Regen";
        return i === 0 ? "Jetzt " + wet : wet + " ab " + new Date(f.datetime).getHours() + " Uhr";
      }
    }
    return "Kein Regen in den nächsten 12 Stunden";
  }
  function renderWeather() {
    var st = S[cfg.weather];
    if (!st) { return; }
    var ci = condInfo(st.state), t = num(st.attributes.temperature), a = st.attributes;
    setHtml($("wicon"), ICON[ci[1]]);
    setText($("wtemp"), t === null ? "-" : Math.round(t) + "°");
    setText($("wcond"), ci[0]);
    var h = "", i, f, d, c, hi, lo, wind = num(a.wind_speed), det;
    for (i = 0; i < forecast.length && i < 4; i++) {
      f = forecast[i];
      d = i === 0 ? "Heute" : DAYS[new Date(f.datetime).getDay()];
      c = condInfo(f.condition);
      hi = num(f.temperature); lo = num(f.templow);
      h += '<div class="fcd"><div class="d">' + d + '</div><div class="i">' + ICON[c[1] === "night" ? "sunny" : c[1]] + '</div>' +
        '<div class="t">' + (hi === null ? "-" : Math.round(hi) + "°") + (lo === null ? "" : ' <span>' + Math.round(lo) + "°</span>") + '</div></div>';
    }
    setHtml($("fc"), h);
    // kleine Wetterzeile unter dem Datum (Tag und Abend)
    setHtml($("wmini"), '<span class="mi">' + ICON[ci[1]] + '</span>' + (t === null ? "-" : Math.round(t) + "°") + " " + ci[0] +
      (forecast[0] ? " · Heute " + range(forecast[0]) : ""));
    // grosse Wetterkarte (Morgen): Eckdaten, Regenhinweis, Stundenvorschau
    det = "Heute " + range(forecast[0]) + (forecast[1] ? " · Morgen " + range(forecast[1]) : "") +
      (wind === null ? "" : " · Wind " + Math.round(wind) + " km/h");
    setText($("wdet"), forecast.length ? det : "");
    setText($("wrain"), rainLine());
    h = "";
    for (i = 0; i < 6 && i * 2 < hourly.length; i++) {
      f = hourly[i * 2]; c = condInfo(f.condition); hi = num(f.temperature); lo = num(f.precipitation);
      h += '<div class="whd"><div class="d">' + (i === 0 ? "Jetzt" : new Date(f.datetime).getHours() + " Uhr") + '</div><div class="i">' +
        ICON[c[1]] + '</div><div class="t">' + (hi === null ? "-" : Math.round(hi) + "°") + '</div><div class="p">' +
        (lo !== null && lo >= 0.1 ? fmt(lo, 1) + " mm" : "") + '</div></div>';
    }
    setHtml($("wh"), h);
  }

  var lightsOn = [];
  function renderLights() {
    var i, j, on, h = "", key = "";
    lightsOn = [];
    for (i = 0; i < cfg.lights.length; i++) {
      on = false;
      for (j = 0; j < cfg.lights[i].entities.length; j++) {
        if (S[cfg.lights[i].entities[j]] && S[cfg.lights[i].entities[j]].state === "on") { on = true; }
      }
      if (on) { lightsOn.push(i); key += i + ","; }
    }
    if (lightsOn.length === 0) {
      h = '<div class="none">' + ICON.check + 'Alle Lichter sind aus</div>';
      setText($("ltitle"), "Lichter");
      setText($("lhint"), "");
    } else {
      for (i = 0; i < lightsOn.length; i++) {
        h += '<button class="chip" data-i="' + lightsOn[i] + '">' + ICON.bulb + '<span>' + cfg.lights[lightsOn[i]].label +
          '</span><span class="off">Aus</span></button>';
      }
      setText($("ltitle"), lightsOn.length === 1 ? "Ein Licht ist an" : lightsOn.length + " Lichter sind an");
      setText($("lhint"), "Antippen = ausschalten");
    }
    setHtml($("chips"), h);
    // Stimmung nicht mehr hervorheben, sobald sich die Lichter von Hand geaendert haben
    if (activeScene !== null) {
      if (Date.now() - activeAt < 6000) { activeKey = key; }
      else if (key !== activeKey) { activeScene = null; renderScenes(); }
    }
  }

  // Welche Stimmungen zu welcher Tageszeit erscheinen (Option "modes" je Szene, sonst diese Vorgabe nach Symbol)
  var SCENE_MODES = { tv: ["tag", "abend"], essen: ["morgen", "tag"], kochen: ["morgen", "tag"], spielen: ["tag"], hausaufgaben: ["tag"] };
  function sceneShown(sc) {
    var ms = sc.modes && sc.modes.length ? sc.modes : SCENE_MODES[sc.icon];
    return !ms || ms.indexOf(mode) !== -1;
  }
  function renderScenes() {
    var i, s, h = "", n = 0, all = true;
    for (i = 0; i < cfg.scenes.length; i++) { if (sceneShown(cfg.scenes[i])) { n++; } }
    if (n === 0) { all = false; n = cfg.scenes.length; }   // nichts passend: lieber alles zeigen
    $("scenes").className = n <= 2 ? "few" : (n >= 6 ? "many" : "");
    for (i = 0; i < cfg.scenes.length; i++) {
      s = cfg.scenes[i];
      if (all && !sceneShown(s)) { continue; }
      h += '<button class="scene' + (activeScene === i ? " on" : "") + '" data-i="' + i + '">' + ICON[s.icon] +
        '<span class="n">' + s.label + '</span><span class="d">' + (s.desc || "") + '</span><span class="c">' +
        (activeScene === i ? (s.entity.indexOf("script.") === 0 ? "Gestartet" : "Eingestellt") : "") + '</span></button>';
    }
    setHtml($("scenes"), h);
  }

  // ---------- Kalender: heute und die naechsten 6 Tage ----------
  var calData = {};   // entity_id -> Termine, oder null = nicht erreichbar
  function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function loadCalendars() {
    var i, list = cfg.calendars || [];
    for (i = 0; i < list.length; i++) { loadCalendar(list[i].entity); }
    if (cfg.work && cfg.work.entity) { loadCalendar(cfg.work.entity); }
  }
  function loadCalendar(ent) {
    var id = msgId++;
    pending[id] = function (ok, result) {
      var r = ok && result && result.response ? result.response[ent] : null;
      calData[ent] = r ? r.events : null;
      renderCalendar();
    };
    send({ id: id, type: "call_service", domain: "calendar", service: "get_events", target: { entity_id: [ent] }, return_response: true });
  }
  // "2026-12-09" (ganztaegig) als Ortszeit lesen, sonst Datum mit Uhrzeit
  function calDate(s) {
    var m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s);
    return m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date(s);
  }
  function calDays() {
    var now = new Date(), days = [], list = cfg.calendars || [], d, from, to, i, c, k, ev, st, en, allDay, items;
    for (d = 0; d < 7; d++) {
      from = new Date(now.getFullYear(), now.getMonth(), now.getDate() + d);
      to = new Date(now.getFullYear(), now.getMonth(), now.getDate() + d + 1);
      items = [];
      for (c = 0; c < list.length; c++) {
        ev = calData[list[c].entity] || [];
        for (i = 0; i < ev.length; i++) {
          st = calDate(ev[i].start); en = calDate(ev[i].end); allDay = String(ev[i].start).length === 10;
          if (st >= to || en <= from || (!allDay && en <= now)) { continue; }
          k = allDay || st < from ? "" : pad(st.getHours()) + ":" + pad(st.getMinutes());
          items.push({ time: k, title: ev[i].summary || "Termin", who: c, name: list[c].name });
        }
      }
      items.sort(function (a, b) { return a.time < b.time ? -1 : (a.time > b.time ? 1 : 0); });
      days.push({ label: d === 0 ? "Heute" : DAYS[from.getDay()] + " " + from.getDate() + ".", items: items });
    }
    return days;
  }
  // ---------- Arbeit: wann besetzt, wann frei, wann ist Schluss ----------
  function hm(t) { var d = new Date(t); return pad(d.getHours()) + ":" + pad(d.getMinutes()); }
  // Besetzte Bloecke eines Tages (ueberlappende zusammengefasst); "Frei" und "anderer Ort" zaehlen nicht
  function workBlocks(offset) {
    var now = new Date(), from = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset).getTime(),
        to = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset + 1).getTime(),
        ev = calData[cfg.work.entity] || [], raw = [], out = [], i, s, e, t, last;
    for (i = 0; i < ev.length; i++) {
      t = String(ev[i].summary || "");
      if (/^(frei|free|an einem anderen ort|working elsewhere)/i.test(t)) { continue; }
      s = calDate(ev[i].start).getTime(); e = calDate(ev[i].end).getTime();
      if (s >= to || e <= from) { continue; }
      raw.push({ s: Math.max(s, from), e: Math.min(e, to), allDay: s <= from && e >= to,
        away: /abwesend|out of office|away/i.test(t), maybe: /vorbehalt|tentative/i.test(t) });
    }
    raw.sort(function (a, b) { return a.s - b.s; });
    for (i = 0; i < raw.length; i++) {
      last = out[out.length - 1];
      if (last && raw[i].s <= last.e) {
        last.e = Math.max(last.e, raw[i].e);
        last.away = last.away || raw[i].away; last.maybe = last.maybe && raw[i].maybe; last.allDay = last.allDay || raw[i].allDay;
      } else { out.push(raw[i]); }
    }
    return out;
  }
  function freeText(b, start) {
    var i, t = start, parts = [];
    for (i = 0; i < b.length; i++) {
      if (b[i].s - t >= 15 * 60000) { parts.push(hm(t) + "–" + hm(b[i].s)); }
      t = Math.max(t, b[i].e);
    }
    if (b.length) { parts.push("ab " + hm(t)); }
    return parts.join(", ");
  }
  function dayStart(offset) {   // freie Zeiten ab 08:00, heute ab jetzt
    var now = new Date(), t = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, 8).getTime();
    return offset === 0 ? Math.max(t, now.getTime()) : t;
  }
  function workSummary(offset) {
    var b = workBlocks(offset), n = esc(cfg.work.name);
    if (!b.length) { return ""; }
    if (b.length === 1 && b[0].allDay) { return n + " Arbeit: " + (b[0].away ? "abwesend" : "besetzt") + " den ganzen Tag"; }
    if (b.length === 1 && b[0].away) { return n + " Arbeit: abwesend " + hm(b[0].s) + "–" + hm(b[0].e); }
    return n + " Arbeit: letzter Termin bis " + hm(b[b.length - 1].e) + " · frei " + freeText(b, dayStart(offset));
  }
  function renderWork() {
    var el = $("work"), now = new Date(), t = now.getTime(), wd = now.getDay(), b, i, cur = null, next = null,
        lo, hi, head, cls, bar = "", foot, name;
    if (!cfg.work || !cfg.work.entity) { el.style.display = "none"; return; }
    name = esc(cfg.work.name);
    if (calData[cfg.work.entity] === undefined || calData[cfg.work.entity] === null) { el.style.display = "none"; return; }
    b = workBlocks(0);
    if (!b.length && (wd === 0 || wd === 6)) { el.style.display = "none"; return; }
    el.style.display = "";
    for (i = 0; i < b.length; i++) {
      if (b[i].s <= t && b[i].e > t) { cur = b[i]; }
      else if (b[i].s > t && !next) { next = b[i]; }
    }
    if (cur) {
      cls = cur.maybe ? "maybe" : "busy";
      head = name + (cur.away ? " ist abwesend bis " : (cur.maybe ? " ist vielleicht besetzt bis " : " ist besetzt bis ")) + hm(cur.e);
    } else {
      cls = "free";
      head = name + " ist frei" + (next ? " bis " + hm(next.s) : "");
    }
    lo = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 7).getTime();
    hi = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 18).getTime();
    if (b.length) { hi = Math.max(hi, b[b.length - 1].e); }
    function seg(s, e, c) {
      var a = Math.max(s, lo), z = Math.min(e, hi);
      return z > a ? '<i class="' + c + '" style="left:' + ((a - lo) / (hi - lo) * 100) + '%;width:' + ((z - a) / (hi - lo) * 100) + '%"></i>' : "";
    }
    for (i = 0; i < b.length; i++) { bar += seg(b[i].s, b[i].e, b[i].maybe ? "maybe" : "busy"); }
    bar += seg(lo, t, "past");
    foot = b.length ? "<b>Letzter Termin bis " + hm(b[b.length - 1].e) + "</b> · Frei " + freeText(b, dayStart(0)) : "Heute keine Termine mehr";
    setHtml(el, '<div class="whead"><span class="wdot ' + cls + '"></span>' + head + '</div><div class="wbar">' + bar +
      '</div><div class="wfoot">' + foot + '</div>');
  }

  function calItem(x) {
    return '<span class="ci who' + (x.who % 2) + '">' + (x.time ? "<b>" + x.time + "</b> " : "") + esc(x.title) + '</span>';
  }
  function calLegend() {
    var i, list = cfg.calendars || [], h = "";
    for (i = 0; i < list.length; i++) {
      h += '<span class="ci who' + (i % 2) + '">' + esc(list[i].name) + (calData[list[i].entity] === null ? " (noch nicht verbunden)" : "") + '</span>';
    }
    return h;
  }
  function calRows(days, max) {
    var d, i, h = "", it, t;
    for (d = 0; d < days.length; d++) {
      it = days[d].items; t = "";
      for (i = 0; i < it.length && i < max; i++) { t += calItem(it[i]); }
      h += '<div class="cday' + (d === 0 ? " today" : "") + '"><div class="cdl">' + days[d].label + '</div><div class="cdi">' +
        (t || '<span class="cnone">–</span>') + (max > 2 && cfg.work && cfg.work.entity && workSummary(d) ? '<div class="cwork">' + workSummary(d) + '</div>' : "") +
        '</div>' + (it.length > max ? '<div class="cmore">+' + (it.length - max) + '</div>' : "") + '</div>';
    }
    return h;
  }
  function renderCalendar() {
    if (!cfg.calendars || !cfg.calendars.length) { $("cal").style.display = "none"; return; }
    renderWork();
    setHtml($("calrows"), calRows(calDays(), 2));
    if (panelType === "calendar") { renderCalPanel(); }
  }
  function renderCalPanel() {
    setHtml($("psum"), calLegend());
    setHtml($("pcols"), calRows(calDays(), 6));
  }
  $("cal").addEventListener("click", function () { openPanel("calendar"); });

  // ---------- Bus: naechste Abfahrten, nur im eingestellten Zeitfenster ----------
  var busData = null, busAt = 0, busLoading = false, busOk = 0, busFails = 0;   // busData: Verbindungen; busOk: Zeit der letzten guten Antwort
  function busActive() {
    var b = cfg.bus, h = new Date().getHours();
    if (!b || !b.enabled || b.from === b.to) { return false; }
    return b.from < b.to ? (h >= b.from && h < b.to) : (h >= b.from || h < b.to);
  }
  function loadBus() {
    if (!connected || busLoading || !busActive()) { return; }
    var id = msgId++;
    busLoading = true; busAt = Date.now();
    pending[id] = function (ok, result) {
      var r = ok && result && result.response ? result.response.connections : null;
      busLoading = false;
      if (r) { busData = r; busOk = Date.now(); busFails = 0; }
      else { busFails++; busAt = Date.now() - 45000; }   // alte Daten behalten, in 15 s nochmals versuchen
      renderBus();
    };
    send({ id: id, type: "call_service", domain: "swiss_public_transport", service: "fetch_connections", return_response: true });
    setTimeout(function () { if (pending[id]) { var f = pending[id]; delete pending[id]; f(false); } }, 25000);
  }
  function renderBus() {
    var on = busActive(), i, x, t, late, mins, n = 0, h = "", head = "Bus";
    document.body.classList.toggle("bus", on);
    if (!on) { busData = null; busAt = 0; busOk = 0; busFails = 0; return; }
    if (busOk && Date.now() - busOk > 10 * 60000) { busData = null; }   // zu alt: nicht mehr zeigen
    if (Date.now() - busAt >= 60000) { loadBus(); }
    for (i = 0; busData && i < busData.length && n < 3; i++) {
      x = busData[i];
      late = num(x.delay) || 0;
      t = new Date(x.departure);
      mins = Math.floor((t.getTime() + late * 60000 - Date.now()) / 60000);
      if (mins < 0) { continue; }   // schon abgefahren
      if (n === 0) { head = x.start + " → " + x.destination; }
      n++;
      h += '<div class="brow"><span class="bt">' + pad(t.getHours()) + ":" + pad(t.getMinutes()) + '</span><span class="bd">' +
        (late > 0 ? "+" + late : "") + '</span><span class="bl">' + esc(x.line || "Bus") + '</span><span class="bi">' +
        (x.transfers > 0 ? x.transfers + "× umsteigen" : "") + '</span><span class="bm">' +
        (mins === 0 ? "jetzt" : "in " + mins + " Min") + '</span></div>';
    }
    if (n < 2 && busData && Date.now() - busAt >= 15000) { loadBus(); }   // Liste fast leer: frisch laden
    if (!n) { h = '<div class="brow">' + (busData ? "Keine Abfahrt gefunden" : (busFails >= 3 ? "Fahrplan nicht erreichbar" : "Fahrplan wird geladen …")) + '</div>'; }
    setText($("bushead"), head);
    setHtml($("busrows"), h);
  }

  // ---------- Fitness (Garmin): Schlaf und Body Battery am Morgen, Bewegung tagsueber und abends ----------
  function fv(k) { var st = cfg.fit ? S[cfg.fit[k]] : null; return st ? num(st.state) : null; }
  function tsd(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, "’"); }   // 10890 -> 10'890
  function lvl(v, good, ok) { return v === null ? "mid" : (v >= good ? "low" : (v >= ok ? "mid" : "high")); }   // low = gruen
  function renderSleep() {
    var v = fv("sleep"), m = fv("sleep_min");
    setText($("heatLab"), "Schlaf");
    setText($("heatVal"), v === null ? "-" : String(Math.round(v)));
    setText($("heatSub"), m === null ? "" : dur(m));
    $("heatDot").className = "dot " + lvl(v, 80, 60);
  }
  function renderBattery() {
    var v = fv("battery"), r = fv("rest_hr");
    setText($("watLab"), "Body Battery");
    setText($("watVal"), v === null ? "-" : Math.round(v) + " %");
    setText($("watSub"), r === null ? "" : "Ruhepuls " + Math.round(r));
  }
  function frow(label, pct, val, cls) {
    return '<div class="frow"><div class="fl">' + label + '</div><div class="fb"><div class="ff ' + cls + '" style="width:' +
      Math.max(0, Math.min(100, Math.round(pct))) + '%"></div></div><div class="fv">' + val + '</div></div>';
  }
  function renderFit() {
    if (!cfg.fit) { return; }
    var s = fv("steps"), g = fv("goal"), y = fv("yesterday"), w = fv("intensity"), bat = fv("battery"), r = fv("rest_hr"),
        sl = fv("sleep"), tg = S[cfg.fit.intensity] ? num(S[cfg.fit.intensity].attributes.target) : null,
        msg, rest, h = "", foot = [], hr = new Date().getHours();
    if (s === null || g === null || g <= 0) {
      setText($("fitmsg"), "Die Garmin-Daten werden geladen …");
    } else {
      rest = Math.round(g - s);
      if (rest <= 0) { msg = "Tagesziel geschafft – stark, weiter so!"; }
      else if (y !== null && y > 0 && s > y) { msg = "Schon mehr Schritte als gestern – noch " + tsd(rest) + " bis zum Tagesziel."; }
      else if (hr >= 20) { msg = "Noch " + tsd(rest) + " Schritte bis zum Tagesziel – morgen ein neuer Anlauf?"; }
      else if (hr >= 17) { msg = "Noch " + tsd(rest) + " Schritte bis zum Tagesziel – ein Abendspaziergang zu zweit?"; }
      else { msg = "Noch " + tsd(rest) + " Schritte bis zum Tagesziel – eine kleine Runde an der frischen Luft?"; }
      setText($("fitmsg"), msg);
      h += frow("Schritte heute", s / g * 100, tsd(s) + " / " + tsd(g), rest <= 0 ? "done" : "steps");
    }
    if (w !== null && tg !== null && tg > 0) {
      h += frow("Intensität Woche", w / tg * 100, Math.round(w) + " / " + Math.round(tg) + " Min", w >= tg ? "done" : "act");
    }
    if (bat !== null) { h += frow("Body Battery", bat, Math.round(bat) + " %", "bat"); }
    setHtml($("fitbars"), h);
    if (y !== null) { foot.push("Gestern " + tsd(y) + " Schritte"); }
    if (sl !== null) { foot.push("Schlaf " + Math.round(sl)); }
    if (r !== null) { foot.push("Ruhepuls " + Math.round(r)); }
    setText($("fitfoot"), foot.join(" · "));
  }

  // ---------- Waesche ----------
  function norm(s) { return String(s || "").toLowerCase().replace(/[^a-z]/g, ""); }
  var PHASE = { wash: "Waschen", prewash: "Vorwäsche", rinse: "Spülen", spin: "Schleudern", drain: "Abpumpen",
    dry: "Trocknen", cooling: "Abkühlen", anticrease: "Knitterschutz", steam: "Dampf", softening: "Weichspülen",
    fill: "Wasser füllt ein", heating: "Aufheizen", cooldown: "Abkühlen", rinsehold: "Spülstopp" };
  function dur(min) {
    var h = Math.floor(min / 60), m = Math.round(min % 60);
    if (m === 60) { h++; m = 0; }
    if (h === 0) { return m + " Min"; }
    return h + " Std" + (m ? " " + m + " Min" : "");
  }
  function renderLaundry() {
    var i, l, st, ph, tm, s, min, run, done, endD, cls, main, sub, h = "";
    for (i = 0; i < cfg.laundry.length; i++) {
      l = cfg.laundry[i];
      st = S[l.state_entity]; ph = S[l.phase_entity]; tm = S[l.time_entity];
      s = st ? norm(st.state) : "";
      min = tm ? num(tm.state) : null;
      run = s === "running" || s === "delayedstart" || s === "paused";
      done = s === "endofcycle";
      if (run) {
        cls = " run";
        if (s === "paused") { main = "Pausiert"; }
        else { main = (ph && PHASE[norm(ph.state)]) || "Läuft"; }
        if (min !== null && min > 0) {
          endD = new Date(Date.now() + min * 60000);
          sub = "fertig " + pad(endD.getHours()) + ":" + pad(endD.getMinutes()) + " · noch " + dur(min);
        } else { sub = "Zeit wird berechnet"; }
      } else if (done) {
        cls = " done"; main = "Fertig"; sub = "Wäsche kann raus";
      } else {
        cls = " idle"; main = st ? "Bereit" : "-"; sub = "Läuft gerade nicht";
      }
      h += '<div class="card st' + cls + '"><div class="sic">' + ICON.wash + '</div><div class="stx"><div class="sl">' +
        l.label + '</div><div class="sm">' + main + '</div><div class="ss">' + sub + '</div></div></div>';
    }
    setHtml($("laundry"), h);
  }

  // ---------- Fernseher / Xbox ----------
  function srcName(src) {
    var i, ss = cfg.tv.sources || [];
    for (i = 0; i < ss.length; i++) { if (ss[i].source === src) { return ss[i].name; } }
    return String(src || "").replace(/^hdmi(\d)$/i, "HDMI $1").replace(/^digital_tv$/i, "TV-Programm");
  }
  function renderTv() {
    var tv = S[cfg.tv.entity], xb = cfg.tv.xbox ? S[cfg.tv.xbox] : null, on, title, main, sub = "", cls = " idle", lab = "Fernseher";
    var xbOn = xb && xb.state !== "off" && xb.state !== "unavailable" && xb.state !== "unknown";
    on = tv && tv.state !== "off" && tv.state !== "unavailable" && tv.state !== "unknown";
    if (xbOn) {
      title = xb.attributes.media_title || xb.attributes.app_name || "";
      lab = "Xbox"; main = title || "Ist an"; sub = on ? "auf dem Fernseher" : ""; cls = " run";
    } else if (on) {
      title = tv.attributes.media_title || tv.attributes.app_name || "";
      main = title || "Ist an"; sub = srcName(tv.attributes.source); cls = " run";
      var vl = num(tv.attributes.volume_level);
      if (vl !== null) { sub += " · Ton " + Math.round(vl * 100); }
    } else { main = "Aus"; sub = ""; }
    $("tvrow").className = "mrow" + cls;
    setText($("tvlab"), lab); setText($("tvmain"), main); setText($("tvsub"), sub);
    setHtml($("tvic"), ICON.tv);
  }

  function tvCall(service, okMsg) {
    callService("media_player", service, [cfg.tv.entity], function (ok) {
      if (!ok) { toast("Das hat leider nicht geklappt", true); }
      else if (okMsg) { toast(okMsg); }
    });
  }
  $("tempDown").addEventListener("click", function () { tempStep(-1); });
  $("tempUp").addEventListener("click", function () { tempStep(1); });
  $("tvup").addEventListener("click", function () { tvCall("volume_up"); });
  $("tvdown").addEventListener("click", function () { tvCall("volume_down"); });
  $("tvoff").addEventListener("click", function () { tvCall("turn_off", "Der Fernseher wird ausgeschaltet"); });

  // ---------- Musik (Alexa in der Kueche): erscheint nur bei laufender oder pausierter Wiedergabe ----------
  var musicPlaying = false;
  function musicSt() { return cfg.music && cfg.music.entity ? S[cfg.music.entity] : null; }
  function renderMusic() {
    var el = $("musicrow"), st = musicSt(), a, title, artist, paused, cls, avail, vol, tr;
    if (!cfg.music || !cfg.music.entity) { if (el.className !== "mrow hidden") { el.className = "mrow hidden"; } return; }
    avail = !!st && st.state !== "unavailable" && st.state !== "unknown";
    paused = !!st && st.state === "paused";
    musicPlaying = !!st && st.state === "playing";
    tr = musicPlaying || paused;
    cls = "mrow" + (avail ? " run" : " idle");
    if (el.className !== cls) { el.className = cls; }
    setHtml($("musicic"), ICON.music);
    setHtml($("mprev"), ICON.prev);
    setHtml($("mnext"), ICON.next);
    setHtml($("mplay"), paused ? ICON.play : ICON.pause);
    $("mprev").style.display = $("mnext").style.display = $("mplay").style.display = tr ? "" : "none";
    a = avail ? st.attributes : {};
    vol = num(a.volume_level);
    if (tr) {
      title = a.media_title || a.app_name || "Musik";
      artist = a.media_artist || "";
      setText($("musicmain"), "Küche · " + title + (paused ? " (pausiert)" : ""));
      setText($("musicsub"), artist + (vol !== null ? (artist ? " · " : "") + "Ton " + Math.round(vol * 100) : ""));
    } else {
      setText($("musicmain"), "Küche · " + (avail ? "Keine Musik" : "Nicht erreichbar"));
      setText($("musicsub"), vol !== null ? "Ton " + Math.round(vol * 100) : "");
    }
  }
  function musicCall(service, okMsg) {
    callService("media_player", service, [cfg.music.entity], function (ok) {
      if (!ok) { toast("Das hat leider nicht geklappt", true); }
      else if (okMsg) { toast(okMsg); }
    });
  }
  $("mprev").addEventListener("click", function () { musicCall("media_previous_track"); });
  $("mnext").addEventListener("click", function () { musicCall("media_next_track"); });
  $("mplay").addEventListener("click", function () { musicCall(musicPlaying ? "media_pause" : "media_play"); });
  $("mup").addEventListener("click", function () { musicCall("volume_up"); });
  $("mdown").addEventListener("click", function () { musicCall("volume_down"); });

  // ---------- Anrufe und Kinder allein ----------
  // Home Assistant erfaehrt nicht, wann aufgelegt wird: Antippen gibt den Knopf sofort frei, sonst die Automation nach kurzer Zeit.
  var kidsOn = false;
  function kidsEnt(k) { return cfg.kids && cfg.kids[k] ? S[cfg.kids[k]] : null; }
  function isOn(k) { var e = kidsEnt(k); return !!e && e.state === "on"; }
  function callButton(id, key, name) {
    var el = $(id), on = isOn(key), busy = isOn("button") || isOn("mom") || isOn("both");
    el.style.display = kidsEnt(key) ? "" : "none";
    el.className = "tool call" + (on ? " calling" : (busy ? " wait" : ""));
    setText(el, on ? name + ": aufgelegt?" : name + " anrufen");
  }
  function renderKids() {
    var m = kidsEnt("mode"), on = !!m && m.state === "on", key = kidsEnt("both") ? "both" : "button", sent = isOn(key), cls;
    kidsOn = on;
    cls = on ? "" : "hidden";
    if ($("kids").className !== cls) { $("kids").className = cls; }
    $("kidsOn").style.display = m ? "" : "none";
    callButton("callPapa", "button", "Papa");
    callButton("callMama", "mom", "Mama");
    if (!on) { return; }
    $("kidsBtn").className = sent ? "sent" : "";
    $("kidsDone").style.display = sent ? "" : "none";
    setText($("kidsBtnT"), sent ? "Wir rufen an" : "Papa & Mama rufen");
    setText($("kidsTitle"), sent ? "Alles gut!" : "Brauchst du Hilfe?");
    setText($("kidsMsg"), sent ? "Zuerst Papa, dann Mama. Wenn jemand dran ist, tipp unten." : "Drück auf den roten Knopf.");
  }
  function setCall(key, on, fail) {
    callService("input_boolean", on ? "turn_on" : "turn_off", [cfg.kids[key]], function (ok) { if (!ok) { fail(); } });
  }
  function failToast() { toast("Das hat leider nicht geklappt", true); }
  function toggleCall(key) {
    if (isOn(key)) { setCall(key, false, failToast); return; }
    if (isOn("button") || isOn("mom") || isOn("both")) { return; }   // Alexa kann nur einen Anruf gleichzeitig
    setCall(key, true, failToast);
  }
  $("kidsOn").addEventListener("click", function () {
    callService("input_boolean", "turn_on", [cfg.kids.mode], function (ok) { if (!ok) { failToast(); } });
  });
  $("callPapa").addEventListener("click", function () { toggleCall("button"); });
  $("callMama").addEventListener("click", function () { toggleCall("mom"); });
  $("kidsBtn").addEventListener("click", function () {
    var key = kidsEnt("both") ? "both" : "button";
    if (isOn(key)) { return; }
    setCall(key, true, function () { setText($("kidsMsg"), "Das hat nicht geklappt. Ruf bitte laut nach Papa oder Mama."); });
  });
  $("kidsDone").addEventListener("click", function () { setCall(kidsEnt("both") ? "both" : "button", false, failToast); });
  $("kidsExit").addEventListener("click", function () {
    callService("input_boolean", "turn_off", [cfg.kids.mode], function (ok) { if (!ok) { failToast(); } });
  });

  // ---------- Alles stumm ----------
  var muteTargets = [], muted = false;
  function renderMute() {
    var i, st, n = 0, m = 0;
    muteTargets = [];
    var list = cfg.mute.slice();
    if (cfg.music && cfg.music.entity && list.indexOf(cfg.music.entity) === -1) { list.push(cfg.music.entity); }
    for (i = 0; i < list.length; i++) {
      st = S[list[i]];
      if (!st || st.state === "unavailable" || st.state === "unknown" || st.state === "off") { continue; }
      muteTargets.push(list[i]); n++;
      if (st.attributes.is_volume_muted === true) { m++; }
    }
    muted = n > 0 && m === n;
    $("mute").className = muted ? "on" : "";
    setHtml($("muteic"), muted ? ICON.mute : ICON.sound);
    setText($("mutemain"), muted ? "Stumm" : "Alles stumm");
    setText($("mutesub"), muted ? "Antippen = Ton an" : "Antippen = Ton aus");
  }

  // ---------- Menues: Strom (woher / wohin) und Laden (evcc) ----------
  var panelType = null, panelTimer = null;
  function sumW(ids) {
    var i, v, t = 0;
    for (i = 0; i < ids.length; i++) { v = S[ids[i]] ? num(S[ids[i]].state) : null; if (v !== null) { t += v; } }
    return t;
  }
  function erow(label, w, max, cls) {
    var pct = max > 0 ? Math.max(0, Math.min(100, Math.round(w / max * 100))) : 0;
    return '<div class="erow"><div class="el">' + label + '</div><div class="eb"><div class="ef ' + cls + '" style="width:' + pct +
      '%"></div></div><div class="ev">' + power(w) + '</div></div>';
  }
  function renderEnergy() {
    var e = cfg.energy, pv = sumW(e.pv), bat = sumW(e.battery), grid = S[e.grid] ? (num(S[e.grid].state) || 0) : 0,
        i, u, uw, used = 0, rows = [], max, src = "", dst = "", share, soc = 0, ns = 0, today = sumKwh(e.pv_today);
    var batOut = Math.max(bat, 0), batIn = Math.max(-bat, 0), gridIn = Math.max(grid, 0), gridOut = Math.max(-grid, 0);
    for (i = 0; i < e.users.length; i++) {
      u = e.users[i]; uw = S[u.entity] ? (num(S[u.entity].state) || 0) : 0; used += uw; rows.push([u.label, uw]);
    }
    for (i = 0; i < e.soc.length; i++) { if (S[e.soc[i]] && num(S[e.soc[i]].state) !== null) { soc += num(S[e.soc[i]].state); ns++; } }
    max = Math.max(pv, batOut, gridIn, batIn, gridOut, used, 100);
    for (i = 0; i < rows.length; i++) { max = Math.max(max, rows[i][1]); }
    src += erow("Sonne", pv, max, "sun") + erow("Batterie", batOut, max, "bat") + erow("Netz", gridIn, max, "grid");
    for (i = 0; i < rows.length; i++) { dst += erow(rows[i][0], rows[i][1], max, "use"); }
    if (batIn > 20) { dst += erow("Batterie lädt", batIn, max, "bat"); }
    if (gridOut > 20) { dst += erow("Ins Netz", gridOut, max, "grid"); }
    share = used > 0 ? Math.min(100, Math.round(pv / used * 100)) : 0;
    setText($("psum"), "Das Haus braucht gerade " + power(used) + ". " +
      (pv < 30 ? "Die Sonne liefert kaum etwas." : "Die Sonne liefert davon " + share + " %."));
    setHtml($("pcols"), '<div class="pcol"><div class="pct">Woher kommt der Strom?</div>' + src +
      '</div><div class="pcol"><div class="pct">Wohin geht er?</div>' + dst + '</div>');
    setText($("pfoot"), "Heute von der Sonne: " + fmt(today, 1) + " kWh" + (ns ? " · Batterie " + Math.round(soc / ns) + " %" : ""));
  }
  function sumKwh(ids) { return sumW(ids); }

  var MODE_LABEL = { off: "Aus", smart: "Smart", now: "Sofort" };
  var MODE_ORDER = ["off", "smart", "now"];
  function chargeStatus(c) {
    var ch = S[c.charging], pw = S[c.power], con = c.connected ? S[c.connected] : null, kw = pw ? num(pw.state) : null;
    if (ch && ch.state === "on") { return [true, "Lädt mit " + power(kw === null ? null : kw * 1000)]; }
    if (con) { return [false, con.state === "on" ? "Auto angeschlossen" : "Kein Auto angeschlossen"]; }
    return [false, "Läuft gerade nicht"];
  }
  function renderCharge() {
    var i, j, c, m, st, cur, h = "", b;
    for (i = 0; i < cfg.charge.length; i++) {
      c = cfg.charge[i]; m = S[c.mode]; cur = m ? m.state : ""; st = chargeStatus(c);
      b = "";
      for (j = 0; j < MODE_ORDER.length; j++) {
        b += '<button class="cb' + (cur === MODE_ORDER[j] ? " sel" : "") + '" data-i="' + i + '" data-m="' + MODE_ORDER[j] + '">' +
          MODE_LABEL[MODE_ORDER[j]] + '</button>';
      }
      h += '<div class="card crow' + (st[0] ? " on" : "") + '"><div class="cl"><div class="cn">' + c.label + '</div><div class="cs">' +
        (m && m.state !== "unavailable" ? st[1] : "Nicht erreichbar") + '</div></div><div class="cbtns">' + b + '</div></div>';
    }
    setHtml($("pcols"), h);
  }
  var RKEYS = [["KEY_POWER","Aus"],["KEY_UP","▲"],["KEY_HOME","Start"],["KEY_VOLUP","Lauter"],
    ["KEY_LEFT","◀"],["KEY_ENTER","OK"],["KEY_RIGHT","▶"],["KEY_VOLDOWN","Leiser"],
    ["KEY_RETURN","Zurück"],["KEY_DOWN","▼"],["KEY_CHUP","Prog +"],["KEY_CHDOWN","Prog −"]];
  var VAC_LABEL = { docked: "Zuhause", cleaning: "Putzt gerade", paused: "Pausiert", returning: "Fährt zurück", idle: "Bereit", error: "Problem" };
  function btn(label, attr, cls) { return '<button type="button" class="cb ' + (cls || "") + '" ' + attr + '>' + label + '</button>'; }
  function renderHouse() {
    var h = '<div class="pct">Storen</div>', i, x, st, v, b, vs, pos, word, moving;
    h += '<div class="crow">' + '<div class="cl"><div class="cn">Alle Storen</div></div><div class="cbtns">' +
      btn("Auf", 'data-a="cover.open_cover" data-e="all"') + btn("Zu", 'data-a="cover.close_cover" data-e="all"') + '</div></div>';
    for (i = 0; i < cfg.shutters.length; i++) {
      x = cfg.shutters[i]; st = S[x.entity];
      pos = st ? num(st.attributes.current_position) : null;   // 0 = zu, 100 = ganz offen
      word = st ? ({ open: "Offen", closed: "Zu", opening: "Fährt auf", closing: "Fährt zu" }[st.state] || "Nicht erreichbar") : "-";
      moving = st && (st.state === "opening" || st.state === "closing");
      h += '<div class="crow' + (st && st.state !== "closed" ? " on" : "") + '">' +
        '<div class="win' + (moving ? " moving" : "") + '"><i style="height:' + (pos === null ? 0 : 100 - Math.max(0, Math.min(100, pos))) + '%"></i></div>' +
        '<div class="cl"><div class="cn">' + x.label + '</div><div class="cs">' + word + (pos === null ? "" : " · " + Math.round(pos) + " % offen") +
        '</div></div><div class="cbtns">' +
        btn("Auf", 'data-a="cover.open_cover" data-e="' + i + '"') + btn("Stopp", 'data-a="cover.stop_cover" data-e="' + i + '"') +
        btn("Zu", 'data-a="cover.close_cover" data-e="' + i + '"') + '</div></div>';
    }
    v = S[cfg.vac.entity]; b = S[cfg.vac.battery]; vs = v ? v.state : "";
    h += '<div class="pct">' + cfg.vac.label + '</div><div class="crow' + (vs === "cleaning" ? " on" : "") + '"><div class="cl"><div class="cn">' + cfg.vac.label + '</div><div class="cs">' +
      (VAC_LABEL[vs] || vs || "-") + (b && num(b.state) !== null ? " · " + Math.round(num(b.state)) + " %" : "") + '</div></div><div class="cbtns">' +
      btn("Los", 'data-a="vacuum.start" data-e="v"') + btn("Pause", 'data-a="vacuum.pause" data-e="v"') + btn("Heim", 'data-a="vacuum.return_to_base" data-e="v"') + '</div></div>';
    setHtml($("pcols"), h);
  }
  function renderRemote() {
    var h = '<div id="rgrid">', i;
    for (i = 0; i < RKEYS.length; i++) { h += btn(RKEYS[i][1], 'data-k="' + RKEYS[i][0] + '"', "rk"); }
    setHtml($("pcols"), h + '</div>');
  }
  function renderPanel() {
    if (panelType === "house") { renderHouse(); }
    else if (panelType === "remote") { renderRemote(); }
    else if (panelType === "energy") { renderEnergy(); }
    else if (panelType === "charge") { renderCharge(); }
    else if (panelType === "calendar") { renderCalPanel(); }
  }
  function armPanel() {
    if (panelTimer) { clearTimeout(panelTimer); }
    panelTimer = setTimeout(closePanel, 5 * 60 * 1000);
  }
  function markTab(t) {
    var l = $("tabs").getElementsByTagName("button"), i, d;
    for (i = 0; i < l.length; i++) {
      d = l[i].getAttribute("data-t");
      if (d !== null) { l[i].className = "tab" + (d === (t || "") ? " sel" : ""); }
    }
  }
  function openPanel(t) {
    markTab(t);
    panelType = t;
    $("panel").className = "";
    setText($("ptitle"), { energy: "Strom im Haus", house: "Storen und Saugroboter", remote: "Fernbedienung Fernseher", calendar: "Die nächsten 7 Tage" }[t] || "Laden");
    $("pbody").className = t;
    setText($("psum"), ""); setText($("pfoot"), "");
    if (t === "charge") { setText($("psum"), "Wie soll geladen werden?"); setText($("pfoot"), "Smart: evcc wählt selbst, wann geladen wird. Sofort: lädt gleich los. Aus: nicht laden."); }
    renderPanel(); armPanel();
  }
  function closePanel() {
    panelType = null;
    markTab("");
    $("panel").className = "hidden";
    if (panelTimer) { clearTimeout(panelTimer); panelTimer = null; }
  }
  if (!cfg.remote) { $("remoteOpen").style.display = "none"; }
  $("tabs").addEventListener("click", function (e) {
    var t = e.target.getAttribute("data-t");
    if (t === null) { return; }
    if (t) { openPanel(t); } else { closePanel(); }
  });
  $("pcols").addEventListener("click", function (e) {
    var el = e.target, a, k, t, ents, i;
    while (el && el !== $("pcols") && !(el.getAttribute && (el.getAttribute("data-a") || el.getAttribute("data-k")))) { el = el.parentNode; }
    if (!el || el === $("pcols")) { return; }
    k = el.getAttribute("data-k");
    if (k && panelType === "remote") {
      callService("remote", "send_command", [cfg.remote], function (ok) { if (!ok) { toast("Das hat leider nicht geklappt", true); } }, { command: k });
      return;
    }
    a = el.getAttribute("data-a"); t = el.getAttribute("data-e");
    if (!a || panelType !== "house") { return; }
    if (t === "all") { ents = []; for (i = 0; i < cfg.shutters.length; i++) { ents.push(cfg.shutters[i].entity); } }
    else if (t === "v") { ents = [cfg.vac.entity]; }
    else { ents = [cfg.shutters[parseInt(t, 10)].entity]; }
    callService(a.split(".")[0], a.split(".")[1], ents, function (ok) { toast(ok ? "Erledigt" : "Das hat leider nicht geklappt", !ok); });
  });
  $("pcols").addEventListener("click", function (e) {
    var el = e.target, i, m, c, prev;
    while (el && el !== $("pcols") && !(el.getAttribute && el.getAttribute("data-m"))) { el = el.parentNode; }
    if (!el || el === $("pcols") || panelType !== "charge") { return; }
    i = parseInt(el.getAttribute("data-i"), 10); m = el.getAttribute("data-m"); c = cfg.charge[i];
    prev = S[c.mode] ? S[c.mode].state : "";
    if (S[c.mode]) { S[c.mode].state = m; renderCharge(); }
    callService("select", "select_option", [c.mode], function (ok) {
      if (ok) { toast(c.label + ": " + MODE_LABEL[m]); }
      else { if (S[c.mode]) { S[c.mode].state = prev; } renderCharge(); toast("Das hat leider nicht geklappt", true); }
    }, { option: m });
  });
  document.addEventListener("click", function () { if (panelType) { armPanel(); } }, true);

  function renderAll() { renderTemp(); renderPower(); renderHeat(); renderWater(); renderWeather(); renderFit(); renderLights(); renderLaundry(); renderTv(); renderMusic(); renderKids(); renderMute(); renderPanel(); }

  // ---------- Bedienung ----------
  function toast(msg, err) {
    if (!err) { return; }   // Erfolg sieht man an der Anzeige selbst
    var el = $("toast");
    el.textContent = msg;
    el.className = "show" + (err ? " err" : "");
    if (toastTimer) { clearTimeout(toastTimer); }
    toastTimer = setTimeout(function () { el.className = ""; }, 3500);
  }
  function findData(el) {
    while (el && el !== document.body) { if (el.getAttribute && el.getAttribute("data-i") !== null) { return el; } el = el.parentNode; }
    return null;
  }

  $("scenes").addEventListener("click", function (e) {
    var b = findData(e.target);
    if (!b) { return; }
    var i = parseInt(b.getAttribute("data-i"), 10), s = cfg.scenes[i], prev = activeScene;
    activeScene = i; activeAt = Date.now(); activeKey = null;
    renderScenes();
    if (s.entity.indexOf("script.") === 0) { setTimeout(function () { if (activeScene === i) { activeScene = null; renderScenes(); } }, 5000); }
    var dom = s.entity.split(".")[0];
    callService(dom, "turn_on", [s.entity], function (ok) {
      if (ok) { toast(s.label + " ist eingestellt"); }
      else { activeScene = prev; renderScenes(); toast("Das hat leider nicht geklappt", true); }
    });
  });

  $("chips").addEventListener("click", function (e) {
    var b = findData(e.target);
    if (!b) { return; }
    var g = cfg.lights[parseInt(b.getAttribute("data-i"), 10)];
    callService("homeassistant", "turn_off", g.entities, function (ok) {
      if (ok) { toast(g.label + " ist aus"); } else { toast("Das hat leider nicht geklappt", true); }
    });
  });

  $("mute").addEventListener("click", function () {
    if (muteTargets.length === 0) { toast("Gerade ist nichts an, das stumm geschaltet werden kann"); return; }
    var want = !muted;
    callService("media_player", "volume_mute", muteTargets, function (ok) {
      if (ok) { toast(want ? "Alles ist stumm" : "Der Ton ist wieder an"); }
      else { toast("Das hat leider nicht geklappt", true); }
    }, { is_volume_muted: want });
  });

  // Beim Antippen eines gedimmten Bildschirms wird er fuer 30 s wieder hell
  document.addEventListener("click", function () { undimUntil = Date.now() + 30000; tick(); }, true);

  // ---------- Uhr, Begruessung, Nachtabsenkung, Einbrennschutz ----------
  function pad(n) { return n < 10 ? "0" + n : "" + n; }
  var WD = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];
  var MO = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];

  // Tageszeit-Modus: Morgen (Wetter) / Tag (Kochen) / Abend (Fernsehen); dazwischen schwarz (Nacht)
  function calcMode(h) {
    var m = cfg.modes || {}, mf = m.morning_from === undefined ? 4 : m.morning_from,
        df = m.day_from === undefined ? 10 : m.day_from, ef = m.evening_from === undefined ? 20 : m.evening_from;
    if (h >= ef || h < mf) { return "abend"; }
    return h >= df ? "tag" : "morgen";
  }
  function isBlack(h) {
    var m = cfg.modes || {}, f = m.black_from === undefined ? 1 : m.black_from, t = m.black_to === undefined ? 4 : m.black_to;
    if (f === t) { return false; }
    return f > t ? (h >= f || h < t) : (h >= f && h < t);
  }

  function tick() {
    var d = new Date(), h = d.getHours(), nm = calcMode(h);
    setText($("clock"), pad(h) + ":" + pad(d.getMinutes()));
    setText($("date"), WD[d.getDay()] + ", " + d.getDate() + ". " + MO[d.getMonth()]);
    setText($("greeting"), h < 11 ? "Guten Morgen" : (h < 17 ? "Guten Tag" : "Guten Abend"));
    var cls = document.body.className.replace(/\b(dim|dark|mode-\w+)\b/g, "").replace(/\s+/g, " ").replace(/^\s|\s$/g, "");
    cls += " mode-" + nm;
    if (Date.now() > undimUntil) {
      if (isBlack(h)) { cls += " dark"; }
      else if (cfg.night && cfg.night.enabled) {
        var f = cfg.night.from, t = cfg.night.to;
        if (f > t ? (h >= f || h < t) : (h >= f && h < t)) { cls += " dim"; }
      }
    }
    if (document.body.className !== cls) { document.body.className = cls; }
    if (nm !== mode) { mode = nm; renderScenes(); renderAll(); }
  }

  function pixelShift() {
    var s = $("shift");
    s.style.left = (Math.floor(Math.random() * 9) - 4) + "px";
    s.style.top = (Math.floor(Math.random() * 9) - 4) + "px";
  }

  // Kiosk: kein Kontextmenue, kein Zoomen per Geste
  document.addEventListener("contextmenu", function (e) { e.preventDefault(); });
  document.addEventListener("gesturestart", function (e) { e.preventDefault(); });

  // ---------- Selbst-Aktualisierung: laedt neu, sobald die App eine neue Version ausliefert ----------
  var myVersion = null;
  function checkVersion() {
    var x = new XMLHttpRequest();
    x.open("GET", "version?_=" + Date.now(), true);
    x.timeout = 8000;
    x.onload = function () {
      if (x.status !== 200) { return; }
      var v = x.responseText.replace(/\s+/g, "");
      if (myVersion === null) { myVersion = v; }
      else if (v && v !== myVersion) { location.reload(); }
    };
    x.send();
  }

  // ---------- Start ----------
  renderScenes();
  renderLights();
  renderLaundry();
  renderTv();
  renderMusic();
  renderKids();
  renderMute();
  renderFit();
  renderCalendar();
  tick();
  setInterval(function () { tick(); renderLaundry(); renderBus(); }, 10000);
  setInterval(function () { if (connected) { loadCalendars(); } }, 5 * 60 * 1000);
  setInterval(renderCalendar, 60000);
  setInterval(pixelShift, 5 * 60 * 1000);
  setInterval(function () { var d = new Date(); if (d.getHours() === 4 && d.getMinutes() === 0) { location.reload(); } }, 60000);
  setConnected(false, "Einen Moment bitte – Verbindung wird hergestellt …");
  connect();
  checkVersion();
  setInterval(checkVersion, 60000);
})();
