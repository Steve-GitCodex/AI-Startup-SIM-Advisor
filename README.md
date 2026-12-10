# Training Advisor (AI Startup Simulator)

Double-click **Open Advisor.cmd**. It copies your most recently saved slot (`save_0.dat`, `save_1.dat`, …) (read-only) into `save-data.js` and opens `index.html`.
Pick a model type and target size; the page recommends epochs, batch size, learning rate and the main slider, and lists what's holding you back.
"Change save…" loads any other `.dat` save manually. Nothing is ever written to the game's Saves folder.
Formulas are ported from the game's own code and checked against it (`node --test tests/*.test.js`).
Logic files (`game-formulas.js`, `optimizer.js`, `diagnosis.js`, …) have no UI code so they can be ported into an in-game mod.
