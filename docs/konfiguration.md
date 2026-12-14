# Konfiguration

## Optionen der App (Reiter «Konfiguration»)
| Option | Bedeutung |
|---|---|
| `temp_entity`, `temp_sub` | Thermostat und Beschriftung |
| `weather` | Wetter-Entität |
| `power_entity`, `heat_entity` | Strom- und Heizleistung |
| `water_entity`, `water_house_entity` | Wasserverbrauch heute |
| `lights` | Lichtgruppen (`label`, `entities`) |
| `scenes` | Szenen oder Skripte (`entity`, `label`, `icon`, `desc`, `modes`) |
| `laundry` | Waschmaschine/Trockner |
| `tv_entity`, `tv_sources`, `xbox_entity`, `remote_entity` | Fernseher; der Tab «TV» erscheint nur mit `remote_entity` |
| `music_entity`, `mute_players` | Musik und «Alles stumm» |
| `kids_mode_entity` | Schalter «Kinder allein» |
| `kids_button_entity`, `mom_button_entity`, `kids_call_entity` | Anruf-Schalter Papa, Mama, beide nacheinander |
| `calendars`, `work_calendar`, `work_name` | Kalender (7 Tage) und frei/besetzt |
| `bus_entry`, `bus_from`, `bus_to` | Busabfahrten: ID des Eintrags der Integration «Swiss public transport» (leer = aus) und Stunden von/bis, Vorgabe 6–8 |
| `night_*`, `mode_*` | Nachtabsenkung und Tageszeit-Modi |

## Eigene Hausdaten (`haus_json`)
Storen, Saugroboter, Garmin, Energie-Übersicht und Wallbox stehen als Beispielwerte in `server.py`. Eigene Werte gehören als JSON-Text in die Option `haus_json`. Jeder vorhandene Schlüssel ersetzt den Beispielblock vollständig; die Felder entsprechen `server.py`.

```json
{
  "shutters": [{"label": "Bad", "entity": "cover.storen_bad"}],
  "vac": {"entity": "vacuum.saugroboter", "battery": "sensor.saugroboter_batterie", "label": "Saugroboter"},
  "fit": {"steps": "sensor.garmin_connect_schritte", "goal": "...", "yesterday": "...", "intensity": "...", "battery": "...", "sleep": "...", "sleep_min": "...", "rest_hr": "..."},
  "energy": {"pv": ["sensor.pv"], "battery": ["sensor.akku_leistung"], "soc": ["sensor.akku_stand"], "grid": "sensor.netz", "pv_today": ["sensor.pv_heute"], "users": [{"label": "Wohnung 1", "entity": "sensor.wohnung_1_leistung"}]},
  "charge": [{"label": "Wallbox", "mode": "select.evcc_wallbox_mode", "power": "...", "charging": "...", "connected": "..."}]
}
```

Die Beschriftungen «Papa» und «Mama» stehen in `www/app.js` und `www/index.html`.

## Tageszeit-Modi
| Zeit | Inhalt |
|---|---|
| 04–10 | Wetter, Schlaf und Body Battery |
| 10–20 | Fitness, alle Stimmungen |
| 20–01 | Fitness-Rückblick, Fernsehen |
| 01–04 | schwarz, Antippen weckt für 30 s |

Ein schwarzes Bild schaltet die LCD-Hintergrundbeleuchtung nicht aus.
