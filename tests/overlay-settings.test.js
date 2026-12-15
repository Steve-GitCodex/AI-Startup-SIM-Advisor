const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createSettings, sanitize, DEFAULTS } = require("../overlay/settings-store.js");

test("sanitize drops unknown keys and invalid values", () => {
  const out = sanitize({ bubbleSize: 999, opacity: 0.85, onGameStart: "explode", extra: 1 });
  assert.deepStrictEqual(out, { ...DEFAULTS, opacity: 0.85 });
});

test("settings persist across instances and survive a corrupt file", () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "aiss-")), "settings.json");
  assert.deepStrictEqual(createSettings(file).get(), DEFAULTS);
  createSettings(file).update({ bubbleSize: 60, showHint: false });
  assert.strictEqual(createSettings(file).get().bubbleSize, 60);
  assert.strictEqual(createSettings(file).get().showHint, false);
  fs.writeFileSync(file, "{not json");
  assert.deepStrictEqual(createSettings(file).get(), DEFAULTS);
});

test("the strip starts hidden and Apply clicks by default", () => {
  assert.strictEqual(DEFAULTS.showStrip, false);
  assert.strictEqual(DEFAULTS.applyMode, "click");
  assert.strictEqual(sanitize({ showStrip: true, applyMode: "drag" }).showStrip, true);
  assert.strictEqual(sanitize({ applyMode: "teleport" }).applyMode, "click");
});
