# Process puzzles: a P&ID design game

A chemical engineering puzzle game for students and professional engineers. Each level gives you a client brief. You draw the P&ID with ISA-style symbols, size each piece of equipment, then run a live simulation that shows whether your design works. Designs are scored on safety (40%), performance (35%) and lifetime cost (25%), followed by a debrief on how an experienced engineer would solve it.

## Levels

1. **Fill the tank.** Fill an atmospheric water tank to 3.0 m and hold it there while demand changes. Centrifugal pump, control valve, level controller, high-high trip and relief valve.
2. **Keep users supplied.** Duty and standby pumps with check valves, a flow meter and a level-to-flow cascade. The duty pump trips mid-run and the supply sump drops.
3. **Unload the oil tanker.** Heavy fuel oil at 1500 cSt. Choose between a gear pump and a centrifugal pump, protect the line with a relief valve, and stop the pump before the tank overflows. Someone closes the tank inlet valve during the transfer.
4. **Heat the water.** Steam shell-and-tube heater with a temperature control valve, steam trap, shell relief valve and a high-high temperature trip. Flow and inlet temperature change during the run.

Every level has two modes:

- **Student mode:** hints, tuning presets and auto-sized relief valves.
- **Pro mode:** no hints, free PI tuning, manual relief valve sizing, and an instrument or process fault during the run.

Units are metric by default, with a US toggle.

## Open design board

Pick "Open design board" from the level list for a free-form process simulator. Place feeds, pumps, compressors, valves, heaters, heat exchangers, stirred tank and tubular reactors, flash drums, distillation columns and a thermal oxidiser, then wire them together. The board solves the steady-state mass and energy balance, including recycles, as you build.

- **Chemistry:** 16 chemicals (water, hydrogen, nitrogen, oxygen, methane, CO2, methanol, ethanol, acetic acid, ethyl acetate, propylene oxide, propylene glycol, dipropylene glycol, benzene, toluene, biphenyl) with Antoine vapour pressures, heats of formation and heat capacities. Five reactions with real kinetics: propylene oxide hydration and its over-reaction to DPG, esterification, toluene hydrodealkylation and biphenyl formation.
- **Units:** isothermal or adiabatic reactors (including multiple steady states), Rachford–Rice flash, Fenske–Underwood–Gilliland shortcut distillation, multi-stage compressors with intercooling, and heat exchangers checked slice by slice for temperature crosses.
- **Economics:** installed capital (Towler and Sinnott correlations, escalated), raw materials, utilities, waste treatment, cash flow and 10-year NPV.
- **Safety review:** relief valves, runaway potential if cooling fails, boiling in liquid reactors, pump cavitation, liquid in compressors, flammable mixtures, toxic vents, hot hydrogen and recycle build-up.
- **Missions:** glycol solution, pure propylene glycol, and benzene from toluene. Each has a reference design and is scored on safety, economics and yield.

Thermodynamics are ideal (Raoult and Henry's laws), so the board warns when a real mixture would form an azeotrope.

## How it works

- `src/core.js` holds the shared physics and cost helpers: pump curves, valve Kv, relief capacity, PI control, scoring, and cost correlations (Towler and Sinnott 2010, escalated to 2025 with CEPCI about 812).
- `src/engine.js` and `src/l1-def.js` define Level 1. `src/l2.js`, `src/l3.js` and `src/l4.js` define Levels 2 to 4, each with its own simulation, equipment and debrief.
- `src/ui-kit.js` and `src/ui.js` hold the P&ID editor and game interface. `src/index.html` is the page template.
- `src/chem.js` (chemicals and reactions), `src/flow.js` (unit operations, solver, costing and safety), `src/missions.js` and `src/board.js` make up the design board.
- `python3 build.py` combines them into `index.html`, a single self-contained page.
- `node tests/engine-scenarios.js` and `node tests/l2-scenarios.js` (and l3, l4) run good and bad designs through each level and print their scores. `node tests/missions.js` solves and scores the design board reference designs.

Open `index.html` in a browser to play.
