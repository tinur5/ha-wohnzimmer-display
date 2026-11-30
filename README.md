# Wohnzimmer-Display – Home-Assistant-App

Touch-Display-Seite (Zeit, Wetter, Temperatur, Strom, Heizung, Lichter, Szenen) für ein Samsung-Signage-Display (Tizen).
Die App läuft auf Home Assistant; das Display öffnet nur `http://<HA-IP>:8099/`. Kein Token auf dem Display.

## Installation
1. Home Assistant → Einstellungen → Apps → App-Store → ⋮ → Repositories → diese Git-URL hinzufügen.
2. «Wohnzimmer-Display» installieren, starten, «Beim Start starten» aktivieren.
3. Im Display die Startseite auf `http://<HA-IP>:8099/` setzen.

Entitäten, Lichter und Szenen unter «Konfiguration» der App anpassen.
