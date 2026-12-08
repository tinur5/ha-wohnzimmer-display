# Installation

## Voraussetzungen
- Home Assistant mit Apps (OS oder Supervised)
- Für Anrufe: [Alexa Media Player](https://github.com/alandtse/alexa_media_player) und eingerichtete Alexa-Anrufe/Kontakte

## App installieren
1. Einstellungen → Apps → App-Store → ⋮ → Repositories → `https://github.com/tinur5/ha-wohnzimmer-display`
2. «Wohnzimmer-Display» installieren, «Beim Start starten» aktivieren, starten.
3. Seite öffnen: `http://<HA-IP>:8099/`

## Samsung-Display (eingebauter Webbrowser)
Der URL Launcher braucht signierte Web-Apps, deshalb den Webbrowser verwenden.
1. Quelle auf **Web Browser** stellen.
2. **Home Page → Custom** → `http://<HA-IP>:8099/`, **Refresh Interval** z. B. 5 min.
3. **Hide Tabs and Toolbar** aktivieren.
4. **Auto Source Switching**: Webbrowser als Primärquelle.

Nach einem App-Update lädt sich die Seite innerhalb einer Minute selbst neu.
