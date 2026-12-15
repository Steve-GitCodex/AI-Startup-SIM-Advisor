# Training Advisor (AI Startup Simulator)

Double-click **Open Advisor.cmd** (or the desktop shortcut). It starts a small local server (`advisor-server.ps1`, only reachable from this PC at `http://localhost:47615/`) and opens the advisor in your browser.

- **Playthrough** picks a save slot; each slot shows its company name and day. The choice is remembered.
- The page checks the Saves folder every 3 seconds and refreshes by itself when you save in game. Your form choices are kept.
- "Open file…" loads any `.dat` save by hand (that view doesn't auto-update).
- Saves are only read, never written. The server stops on its own after 20 minutes with no page open.

Formulas are ported from the game's own code and checked against it (`node --test tests/*.test.js`).
Logic files (`game-formulas.js`, `optimizer.js`, `diagnosis.js`, …) have no UI code so they can be ported into an in-game mod.

## Screens

- **Home**: what you have (CU, VRAM, data, architectures, cash), the next model's AI Lab settings, overfit / failure / time bars, and **Do next**. When the model would overfit, the card turns amber and the list becomes **Fix it**.
- **Do next** only lists moves you can afford today: free changes first (Auto size, Auto architecture), then architecture research ranked by IP per dollar. Research prices, levels and prerequisites come from the game's catalog (`action-costs.js`, read from the 2.1.0 `resources.assets`).
- Tap the **model chip** (✎) to change type, size, architecture, precision or Edge. **Details**, **Money** and **Services** are in the footer.

## Overlay window

`Open Overlay.cmd` (or the "AI Startup Advisor Overlay" desktop shortcut) opens the advisor in a small window that stays on top of the game. Run the game in **borderless/windowed** mode; exclusive fullscreen hides every overlay.

- **Ctrl+Shift+A** show / hide
- **Ctrl+Shift+O** see-through: solid → 95% → 85%
- **Ctrl+Shift+C** click-through on/off (clicks pass to the game)
- **Ctrl+Shift+S** show / hide the one-line strip (also in the bubble's right-click menu)

The **strip** is a small bar you can drag anywhere and leave pinned: status dot, model, expected IP, overfit and time. Click it to open the advisor. The bubble also gets a dot: green = ready, amber = close to a limit, red = would overfit or can't train.

### Apply to AI Lab

The overlay can set the AI Lab sliders for you (Windows, game in borderless/windowed mode):

1. Open the AI Lab in game, then press **Calibrate** on Home. For each of the model type's three sliders (for example Epochs, Sample Window, Clarity Target), drag it fully left and right-click its knob, then drag it fully right and right-click its knob. Those two spots are where the game's minimum and maximum values sit, and every target is placed between them by its share of the range. This is saved per model type and game window position. Moving or resizing the game window asks for a new calibration.
2. Blue lines show where Apply will click. Check that they sit on the right spots.
3. Press **Apply to AI Lab**. The overlay hides, clicks those three sliders, then comes back. Depth, width and the Bronze/Silver/Gold data sliders are shown in the settings grid; set those yourself. Moving the mouse well away (more than ~40px) stops it; a small nudge is ignored.
4. Set the rest from the settings grid (depth, width, data, architecture, precision, Edge), check the sliders, and press Train yourself.

If a single click doesn't move the game's sliders, set `"applyMode": "drag"` in `%APPDATA%\aiss-advisor-overlay\settings.json`. Calibration is stored in `calibration.json` next to it.

A small round **AI** bubble floats on screen: click it to open/close the advisor, drag it anywhere, right-click it for "Settings…", "Start with Windows" and "Quit". When started with Windows it stays invisible until the game launches.

**Settings…** (bubble right-click, or the Overlay menu) controls: start with Windows, what happens when the game starts (bubble / bubble + advisor / nothing) and closes (hide / keep), bubble size, advisor see-through level, and the hint bar. Changes apply immediately and are saved in `%APPDATA%\aiss-advisor-overlay\settings.json`.

The overlay notices when the game starts or quits: it pops up when you launch the game and hides when you close it. A hint bar at the bottom shows the two main shortcuts and whether the game is running.

All three are also in the window's **Overlay** menu, with the shortcuts listed next to them.

First-time setup: `cd overlay && npm install && npm approve-scripts electron && npm rebuild electron`.
