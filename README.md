# Training Advisor (AI Startup Simulator)

Double-click **Open Advisor.cmd** (or the desktop shortcut). It starts a small local server (`advisor-server.ps1`, only reachable from this PC at `http://localhost:47615/`) and opens the advisor in your browser.

- **Playthrough** picks a save slot; each slot shows its company name and day. The choice is remembered.
- The page checks the Saves folder every 3 seconds and refreshes by itself when you save in game. Your form choices are kept.
- "Open file…" loads any `.dat` save by hand (that view doesn't auto-update).
- Saves are only read, never written. The server stops on its own after 20 minutes with no page open.

Formulas are ported from the game's own code and checked against it (`node --test tests/*.test.js`).
Logic files (`game-formulas.js`, `optimizer.js`, `diagnosis.js`, …) have no UI code so they can be ported into an in-game mod.

## Overlay window

`Open Overlay.cmd` (or the "AI Startup Advisor Overlay" desktop shortcut) opens the advisor in a small window that stays on top of the game. Run the game in **borderless/windowed** mode; exclusive fullscreen hides every overlay.

- **Ctrl+Shift+A** show / hide
- **Ctrl+Shift+O** see-through: solid → 95% → 85%
- **Ctrl+Shift+C** click-through on/off (clicks pass to the game)

A small round **AI** bubble floats on screen: click it to open/close the advisor, drag it anywhere, right-click it for "Settings…", "Start with Windows" and "Quit". When started with Windows it stays invisible until the game launches.

**Settings…** (bubble right-click, or the Overlay menu) controls: start with Windows, what happens when the game starts (bubble / bubble + advisor / nothing) and closes (hide / keep), bubble size, advisor see-through level, and the hint bar. Changes apply immediately and are saved in `%APPDATA%\aiss-advisor-overlay\settings.json`.

The overlay notices when the game starts or quits: it pops up when you launch the game and hides when you close it. A hint bar at the bottom shows the two main shortcuts and whether the game is running.

All three are also in the window's **Overlay** menu, with the shortcuts listed next to them.

First-time setup: `cd overlay && npm install && npm approve-scripts electron && npm rebuild electron`.
