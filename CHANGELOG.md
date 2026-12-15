# Changelog

Versions follow semver: **major** for a new UI or a change in how you use the advisor, **minor** for new advice or support for a new game version, **patch** for fixes. Each entry names the game version the formulas were checked against.

To release: bump `version.js` and `overlay/package.json` (a test fails if they differ), add an entry here, commit, then `git tag vX.Y.Z`.

## 2.0.0 (2026-12-15): checked against game 2.1.0

Known limitation: Apply lands Epochs-type sliders exactly but can be a step or two off on wide sliders (Input Resolution, Context Length) and is not yet checked in game for every model type.


- Dark one-screen overlay: what you have, next model, overfit/failure/time bars, Do next / Fix it. Footer replaces the 8 tabs.
- Cash-aware Do next: free changes first, then architecture research ranked by IP per dollar (prices from the game's research catalog).
- One-line strip window (Ctrl+Shift+S) and a status dot on the bubble.
- Apply aims a quarter step past each value so both rounding and truncation land on it.
- Apply's quarter-step aim now uses each slider's own step (0.1 for Instruction Weight, 0.01 for Reward Scale and Clarity Target); it was a flat 0.25, which pushed fine sliders far off.
- Button-to-track gap nudged 1.5px inward after an in-game check (Batch Size landed 34 for 32, Input Resolution 1455 for 1448).
- Calibration is three clicks (first slider's − and +, last slider's −) and covers every model type; track ends and rows are derived from the buttons. Older calibrations are discarded; calibrate once more.
- Long architecture names get their own row in the settings grid instead of running into Depth.
- Apply switches to the game more reliably: it retries the focus switch (restoring a minimized game window), and if the game loses focus between sliders it brings it back instead of stopping.
- Your cursor is put back where it was after Apply, whether the run finishes or stops (unless you grabbed the mouse).
- Apply now actually clicks: the input helper sent mouse presses with the wrong record size, so Windows dropped every one while the cursor still moved. Presses also wait a little longer so the game sees them.
- A small nudge of the mouse no longer cancels Apply; only a real move (over ~40px) does, and moving after the last click no longer reports a failure.
- Overlay status line (game running + shortcuts) now lives in the footer above the tabs instead of an injected bar that covered them.
- Model settings buttons update in place, so clicks are no longer lost while the plan recalculates.
- Calibrate + Apply to AI Lab: clicks the model type's three sliders; the rest is read off the settings grid.
- Reads 2.1.0 saves: uses the new per-coin `Running` flag for mining.
- Advisor version shown in the title bar and About.
- Plans are worked out in a background worker, so clicking settings never freezes the page; the edit screen shows the live result while you change it.

## 1.0.0 (`c1ce044`, 2026-12-15): checked against game 2.0.91

Everything before versioning: save reader, verified training formulas, optimizer and diagnosis, all model types, architecture and precision choice, edge models, research bonuses, Money and Services tabs with pricing, the local server with playthrough picker, and the overlay (bubble, settings, start with Windows, Esc to hide).
