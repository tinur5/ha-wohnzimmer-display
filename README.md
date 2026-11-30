# Wohnzimmer-Display – Home-Assistant-App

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
