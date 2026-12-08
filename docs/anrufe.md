# Anrufe über Alexa und «Kinder allein»

## Grenzen (bitte lesen)
- Home Assistant erfährt bei Alexa-Anrufen **nicht**, ob geläutet, abgenommen oder aufgelegt wird.
- Gleichzeitig zwei Personen anrufen geht mit einem Echo nicht.
- Ersatz: Freigabe durch Antippen oder nach Zeitablauf. Bei «Kinder allein» muss jemand **«Jemand ist dran»** antippen, sonst wird nach 28 s (etwa 4-mal Läuten) aufgelegt und Mama angerufen, auch wenn Papa bereits abgenommen hat.
- Kein Notrufsystem. Vorher in Ruhe testen.

## Einrichtung
1. Drei Umschalter-Helfer anlegen: `input_boolean.kinder_rufknopf`, `input_boolean.mama_rufknopf`, `input_boolean.kinder_notruf` (dazu `input_boolean.kinder_allein`).
2. In der Alexa-App Kontakte so benennen, dass «ruf Papa an» und «ruf Mama an» funktionieren.
3. Die Automation unten anlegen und `media_player.kuche` anpassen. `script.alexa_ansage` ist ein eigenes Ansage-Skript (Felder `message`, `target`); ersatzweise die Ansage über `notify.alexa_media_*` machen.

## Automation
```yaml
alias: Anrufe vom Küchendisplay
mode: restart
triggers:
- trigger: state
  entity_id: input_boolean.kinder_rufknopf
  from: 'off'
  to: 'on'
  id: papa
- trigger: state
  entity_id: input_boolean.mama_rufknopf
  from: 'off'
  to: 'on'
  id: mama
- trigger: state
  entity_id: input_boolean.kinder_notruf
  from: 'off'
  to: 'on'
  id: beide
- trigger: homeassistant
  event: start
  id: start
actions:
- if:
  - condition: trigger
    id: start
  then:
  - action: input_boolean.turn_off
    target:
      entity_id:
      - input_boolean.kinder_rufknopf
      - input_boolean.mama_rufknopf
      - input_boolean.kinder_notruf
  - stop: Knöpfe freigegeben
- variables:
    aktiv: '{{ trigger.entity_id }}'
    name: '{{ ''Mama'' if trigger.id == ''mama'' else ''Papa'' }}'
- action: input_boolean.turn_off
  target:
    entity_id: '{{ [''input_boolean.kinder_rufknopf'', ''input_boolean.mama_rufknopf'',
      ''input_boolean.kinder_notruf''] | reject(''eq'', aktiv) | list }}'
- action: script.alexa_ansage
  continue_on_error: true
  data:
    message: Ich rufe jetzt {{ name }} an.
    target: media_player.kuche
- delay:
    seconds: 6
- action: media_player.play_media
  continue_on_error: true
  target:
    entity_id: media_player.kuche
  data:
    media_content_type: custom
    media_content_id: ruf {{ name }} an
- if:
  - condition: trigger
    id: beide
  then:
  - wait_template: '{{ is_state(''input_boolean.kinder_notruf'', ''off'') }}'
    timeout:
      seconds: 28
  - if:
    - condition: state
      entity_id: input_boolean.kinder_notruf
      state: 'on'
    then:
    - action: media_player.play_media
      continue_on_error: true
      target:
        entity_id: media_player.kuche
      data:
        media_content_type: custom
        media_content_id: auflegen
    - delay:
        seconds: 4
    - action: script.alexa_ansage
      continue_on_error: true
      data:
        message: Ich rufe jetzt Mama an.
        target: media_player.kuche
    - delay:
        seconds: 6
    - action: media_player.play_media
      continue_on_error: true
      target:
        entity_id: media_player.kuche
      data:
        media_content_type: custom
        media_content_id: ruf Mama an
- wait_template: '{{ is_state(aktiv, ''off'') }}'
  timeout:
    seconds: 45
- action: input_boolean.turn_off
  target:
    entity_id: '{{ aktiv }}'
```
