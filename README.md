# Process puzzles: a P&ID design game

A chemical engineering puzzle game for students and professional engineers. Each level gives you a client brief. You draw the P&ID with ISA-style symbols, size each piece of equipment, then run a live simulation that shows whether your design works. Designs are scored on safety (40%), performance (35%) and lifetime cost (25%), followed by a debrief on how an experienced engineer would solve it.

## Level 1: Fill the tank

Fill an atmospheric water tank to 3.0 m within 60 minutes and hold it at 3.0 m ±0.15 m while demand changes. You choose and connect a centrifugal pump, a control valve, a level controller with alarm, a high-high level trip and a relief valve.

- **Student mode:** hints, tuning presets and an auto-sized relief valve.
- **Pro mode:** no hints, free PI tuning and controller action, manual relief valve sizing, minimum flow recirculation, and a transmitter failure during the run.
- **Units:** metric by default, with a US toggle.

## How it works

- `src/engine.js` holds the simulation and scoring: pump curves, valve Kv, pipe friction, NPSH, PI control, relief valve capacity, tank mass balance, and cost correlations (Towler and Sinnott 2010, escalated to 2025 with CEPCI about 812).
- `src/index.html` holds the P&ID editor and game interface.
- `python3 build.py` combines them into `index.html`, a single self-contained page.
- `node tests/engine-scenarios.js` runs a set of designs through the engine and prints their scores.

Open `index.html` in a browser to play.
