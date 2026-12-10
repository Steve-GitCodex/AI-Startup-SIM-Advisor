const test = require("node:test");
const assert = require("node:assert");
const render = require("../render.js");
const optimizer = require("../optimizer.js");
const { loadInventory } = require("./helpers.js");

test("time reads like the game's clock", () => {
  assert.strictEqual(render.gameClock(2490), "41:30");
  assert.strictEqual(render.gameClock(59.6), "1:00");
  assert.strictEqual(render.gameClock(3725), "1:02:05");
});

test("settings are listed in the AI Lab's order with the game's units and no slider percentages", async () => {
  const inv = await loadInventory();
  const result = optimizer.recommend(inv, { type: "Vision", targetParamsB: 30, precision: "FourBit" });
  const rows = render.labSettings("Vision", result);
  assert.deepStrictEqual(rows.map((r) => r.label).slice(0, 5), ["Architecture depth", "Representation width", "Deployment precision", "Epochs", "Batch Size"]);
  assert.match(rows[0].value, /^\d+ blocks$/);
  assert.match(rows[1].value, /^[\d,]+ dimensions$/);
  assert.strictEqual(rows[2].value, "4-bit / Low VRAM");
  assert.match(rows.find((r) => r.label === "Input Resolution").value, /^\d+px \(sq\)$/);
  for (const r of rows) assert.doesNotMatch(r.value, /%$/, r.label);
});

test("forecast uses the game's Live Forecast rows", async () => {
  const inv = await loadInventory();
  const result = optimizer.recommend(inv, { type: "Vision", targetParamsB: 30 });
  const rows = render.forecast(result, inv);
  assert.deepStrictEqual(rows.map((r) => r.label), ["Model scale", "Required VRAM", "Estimated time", "Expected IP", "Convergence", "Overfit risk", "Failure risk"]);
  assert.match(rows[3].value, /^\+[\d,]+ IP$/);
  assert.match(rows[0].value, /^[\d.]+B$/);
});
