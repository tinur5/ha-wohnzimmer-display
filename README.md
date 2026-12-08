# Wohnzimmer-Display – Home-Assistant-App

Touch-Oberfläche für ein Küchen-/Wohnzimmer-Display (entwickelt für Samsung Signage QB13R-T, Tizen): Uhr, Wetter, Strom, Heizung, Wasser, Lichter, Szenen, Kalender, Storen, Saugroboter, Wallbox, Musik und Anrufknöpfe über Alexa.
Die App läuft auf Home Assistant, das Display öffnet nur eine Webseite. Auf dem Display liegt kein Token.

![Startseite](docs/start.png)

(Bildschirmfotos mit Testwerten.)

## Dokumentation
- [Installation und Display einrichten](docs/installation.md)
- [Konfiguration und eigene Anpassungen](docs/konfiguration.md)
- [Bedienung](docs/bedienung.md)
- [Anrufe über Alexa und «Kinder allein»](docs/anrufe.md)
- [Aufbau und Sicherheit](docs/architektur.md)
- [Änderungen](CHANGELOG.md)

## Wichtig vor dem Nachbauen
Die App ist für ein bestimmtes Haus entstanden. Vorgabewerte und einige fest eingetragene Entitäten (Storen, Saugroboter, Energie, Wallbox, Fitness) stehen in `config.yaml` und `server.py` und müssen angepasst werden, siehe [Konfiguration](docs/konfiguration.md).

## Lizenz
[MIT](LICENSE) – ohne Gewähr. Die Anruffunktion ist **kein Notrufsystem**.
