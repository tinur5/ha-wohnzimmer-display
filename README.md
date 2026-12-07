# Wohnzimmer-Display – Home-Assistant-App

Seit 1.15.0: 7-Tage-Kalender (Option `calendars`). Nur Titel und Zeiten gehen ans Display.

Touch-Display-Seite (Zeit, Wetter, Temperatur, Strom, Heizung, Lichter, Szenen, was die Küchen-Alexa gerade spielt) für ein Samsung-Signage-Display (Tizen).
Die App läuft auf Home Assistant; das Display öffnet nur `http://<HA-IP>:8099/`. Kein Token auf dem Display.

## Installation
1. Home Assistant → Einstellungen → Apps → App-Store → ⋮ → Repositories → diese Git-URL hinzufügen.
2. «Wohnzimmer-Display» installieren, starten, «Beim Start starten» aktivieren.
3. Im Display die Startseite auf `http://<HA-IP>:8099/` setzen.

Entitäten, Lichter und Szenen unter «Konfiguration» der App anpassen.

## Display einrichten (Samsung, eingebauter Webbrowser)
Der URL Launcher des Displays braucht signierte Web-Apps und ist deshalb nicht nutzbar. Stattdessen den eingebauten **Webbrowser** verwenden:
1. Quelle auf **Web Browser** stellen (Source-Taste bzw. Quellenliste; mit dem MDC-Werkzeug `input-browser`).
2. Im Webbrowser die Einstellungen öffnen: **Home Page → Custom** und `http://<HA-IP>:8099/` eintragen. **Refresh Interval** auf z. B. 5 min stellen, dann kehrt der Browser nach Inaktivität zur Startseite zurück.
3. Unter den erweiterten Einstellungen **„Hide Tabs and Toolbar“** aktivieren. Die Leiste erscheint trotzdem wieder, wenn man oben wischt.
4. Im Menü **Auto Source Switching** den Webbrowser als Primärquelle wählen, damit das Display nach dem Einschalten dort landet.

## Tageszeit-Modi
Die Seite wechselt ihre Inhalte nach der Uhrzeit (Ortszeit des Displays):

| Zeit | Modus | Inhalt |
|------|-------|--------|
| 04–10 Uhr | Morgen | grosse Wetterkarte (Eckdaten, Regenhinweis, Stundenvorschau), Schlaf und Body Battery (Garmin), Essen/Kochen |
| 10–20 Uhr | Tag | Fitness-Karte (Schritte, Intensitätsminuten, Body Battery), alle Stimmungen zum Kochen, Spielen, Hausaufgaben |
| 20–01 Uhr | Abend | Fitness-Rückblick, Stimmung «Fernsehen», TV-Steuerung |
| 01–04 Uhr | Nacht | Bildschirm schwarz; Antippen zeigt die Seite 30 Sekunden lang |

Musik (Küchen-Alexa) mit Lautstärke und «Alles stumm» sind in jedem Modus sichtbar. Die Stunden lassen sich unter «Konfiguration» ändern (`mode_morning_from`, `mode_day_from`, `mode_evening_from`, `mode_black_from`, `mode_black_to`). Pro Stimmung legt `modes` (`morgen`, `tag`, `abend`) fest, wann sie erscheint; ohne Angabe gilt eine sinnvolle Vorgabe nach Symbol.

Hinweis: Ein schwarzer Bildschirm schaltet die Hintergrundbeleuchtung eines LCD-Displays nicht aus. Dafür den Bildschirm per MDC-Werkzeug aus- und einschalten.

## Haus-Menü und Fernbedienung (1.14.0)

- Knopf **Haus** (unten rechts): Rolläden einzeln und «Alle Rolläden» (Auf/Stopp/Zu) sowie Narwal-Saugroboter (Los/Pause/Heim).
- Knopf **Fernbedienung**: erscheint nur, wenn die Option `remote_entity` gesetzt ist (z. B. `remote.samsung_tv`, aus der Samsung-Smart-TV-Integration). Der Server erlaubt nur die Tasten Pfeile, OK, Zurück, Start, Lauter/Leiser, Programm +/− und Aus.
