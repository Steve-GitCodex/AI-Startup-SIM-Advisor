const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const store = require("../overlay/calibration-store.js");

const RECT = [0, 0, 2560, 1440];
const SLIDERS = { Depth: { left: 900, right: 1500, y: 400 } };

test("a recorded calibration is found again for the same type and window", () => {
  const s = store.record({}, "Speech", RECT, SLIDERS);
  assert.deepStrictEqual(store.lookup(s, "Speech", RECT), SLIDERS);
  assert.strictEqual(store.isStale(s, "Speech", RECT), false);
});

test("a moved game window makes the calibration stale", () => {
  const s = store.record({}, "Speech", RECT, SLIDERS);
  const moved = [10, 0, 2570, 1440];
  assert.strictEqual(store.isStale(s, "Speech", moved), true);
  assert.strictEqual(store.lookup(s, "Speech", moved), null);
});

test("1px of jitter is not stale", () => {
  const s = store.record({}, "Speech", RECT, SLIDERS);
  assert.strictEqual(store.isStale(s, "Speech", [1, 0, 2561, 1441]), false);
});

test("another model type has no calibration", () => {
  const s = store.record({}, "Speech", RECT, SLIDERS);
  assert.strictEqual(store.isStale(s, "LLM", RECT), true);
});

test("save then load round-trips, and a missing file loads empty", () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "cal-")), "calibration.json");
  assert.deepStrictEqual(store.load(file), {});
  store.save(file, store.record({}, "Speech", RECT, SLIDERS));
  assert.deepStrictEqual(store.lookup(store.load(file), "Speech", RECT), SLIDERS);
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

test("calibrations made the old way (clicking the track ends) count as stale", () => {
  const old = { Speech: { rect: [...RECT], sliders: SLIDERS } };
  assert.strictEqual(store.isStale(old, "Speech", RECT), true);
  assert.strictEqual(store.lookup(old, "Speech", RECT), null);
});
