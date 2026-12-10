# Training Advisor (AI Startup Simulator)

Double-click **Open Advisor.cmd** (or the desktop shortcut). It starts a small local server (`advisor-server.ps1`, only reachable from this PC at `http://localhost:47615/`) and opens the advisor in your browser.

- **Playthrough** picks a save slot; each slot shows its company name and day. The choice is remembered.
- The page checks the Saves folder every 3 seconds and refreshes by itself when you save in game. Your form choices are kept.
- "Open file…" loads any `.dat` save by hand (that view doesn't auto-update).
- Saves are only read, never written. The server stops on its own after 20 minutes with no page open.

Formulas are ported from the game's own code and checked against it (`node --test tests/*.test.js`).
Logic files (`game-formulas.js`, `optimizer.js`, `diagnosis.js`, …) have no UI code so they can be ported into an in-game mod.
