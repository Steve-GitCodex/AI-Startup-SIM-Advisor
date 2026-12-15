const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const store = require("../overlay/calibration-store.js");

const RECT = [0, 0, 2560, 1440];
const ROWS = [{ left: 285, right: 1325, y: 641 }, { left: 285, right: 1325, y: 724 }, { left: 285, right: 1325, y: 807 }];

test("one calibration covers every model type, mapping its three sliders to the three rows", () => {
  const s = store.record({}, RECT, ROWS);
  assert.deepStrictEqual(store.lookup(s, "Speech", RECT), { Epochs: ROWS[0], "Sample Window": ROWS[1], "Clarity Target": ROWS[2] });
  assert.deepStrictEqual(Object.keys(store.lookup(s, "Vision", RECT)), ["Epochs", "Batch Size", "Input Resolution"]);
  assert.strictEqual(store.isStale(s, "LLM", RECT), false);
});

test("a moved game window makes the calibration stale", () => {
  const s = store.record({}, RECT, ROWS);
  const moved = [10, 0, 2570, 1440];
  assert.strictEqual(store.isStale(s, "Speech", moved), true);
  assert.strictEqual(store.lookup(s, "Speech", moved), null);
});

test("1px of jitter is not stale", () => {
  assert.strictEqual(store.isStale(store.record({}, RECT, ROWS), "Speech", [1, 0, 2561, 1441]), false);
});

test("save then load round-trips, and a missing file loads empty", () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "cal-")), "calibration.json");
  assert.deepStrictEqual(store.load(file), {});
  store.save(file, store.record({}, RECT, ROWS));
  assert.deepStrictEqual(store.lookup(store.load(file), "Speech", RECT)["Clarity Target"], ROWS[2]);
});

test("older per-type calibrations count as stale", () => {
  const old = { Speech: { method: "value-ends", rect: [...RECT], sliders: { Epochs: ROWS[0] } } };
  assert.strictEqual(store.isStale(old, "Speech", RECT), true);
});

test("validateLast wants the last row's − below the first and in the same column", () => {
  assert.strictEqual(store.validateLast({ x: 265, y: 641 }, { x: 266, y: 807 }, RECT), null);
  assert.strictEqual(store.validateLast({ x: 265, y: 641 }, { x: 265, y: 645 }, RECT), "not-below");
  assert.strictEqual(store.validateLast({ x: 265, y: 641 }, { x: 400, y: 807 }, RECT), "not-aligned");
  assert.strictEqual(store.validateLast({ x: 265, y: 641 }, { x: 265, y: 5000 }, RECT), "outside-game");
});

test("validateEnds accepts a level left-to-right click pair inside the game window", () => {
  assert.strictEqual(store.validateEnds({ x: 900, y: 400 }, { x: 1500, y: 404 }, RECT), null);
});

test("validateEnds rejects reversed, too short, slanted or outside clicks", () => {
  assert.strictEqual(store.validateEnds({ x: 1500, y: 400 }, { x: 900, y: 400 }, RECT), "reversed");
  assert.strictEqual(store.validateEnds({ x: 900, y: 400 }, { x: 910, y: 400 }, RECT), "too-short");
  assert.strictEqual(store.validateEnds({ x: 900, y: 400 }, { x: 1500, y: 480 }, RECT), "not-level");
  assert.strictEqual(store.validateEnds({ x: 900, y: 400 }, { x: 3000, y: 400 }, RECT), "outside-game");
  assert.strictEqual(store.validateEnds({ x: NaN, y: 400 }, { x: 1500, y: 400 }, RECT), "outside-game");
});

