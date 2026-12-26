# Mondklavier

Klavier lernen im Browser: MIDI, Bluetooth oder Mikrofon, Noten, fallende Tasten und Lernplan. Startstück ist die Mondscheinsonate.

- `index.html` ist die fertige App, sie wird über GitHub Pages ausgeliefert.
- „Heute üben“ stellt täglich einen Plan zusammen: Aufwärmen, schwerste Takte, Wiederholung, Zusammenhang (`quelle/src/trainer.js`).
- `coach.json` enthält Lektionen, die die App beim Start lädt.
- `quelle/` enthält den Quellcode. Bauen: `cd quelle && npm install && node build.mjs`, Ergebnis in `quelle/public/index.html`.

Notensatz: [Verovio](https://www.verovio.org) (LGPL-3.0). Noten: Craig Stuart Sapp und MuseTrainer. Fingersätze Mondscheinsonate 1. Satz: Winterberger 1908 über Mutopia (Satz von Stewart Holmes, CC BY-SA 2.5).
