# Aufbau und Sicherheit

```
Display (Browser) ──HTTP/WebSocket──> App (server.py, Port 8099) ──Supervisor-Token──> Home Assistant
```

- `wohnzimmer_display/server.py`: nur Python-Standardbibliothek. Liefert die Seite und filtert jede Anfrage über eine Positivliste (Entitäten und Dienste).
- `wohnzimmer_display/www/`: HTML, CSS und JavaScript (ES5 für ältere Tizen-Browser).
- Kalender: nur Titel, Beginn und Ende gehen ans Display.

**Port 8099 hat keine Anmeldung.** Jeder im selben Netz kann die Seite öffnen, Kalendertitel sehen und die freigegebenen Aktionen auslösen (auch Anrufe und Storen). Nur in einem vertrauenswürdigen Netz betreiben und den Port nie ins Internet weiterleiten.
