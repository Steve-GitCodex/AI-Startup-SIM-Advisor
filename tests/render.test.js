const test = require("node:test");
const assert = require("node:assert");
const render = require("../render.js");
const panels = require("../render-panels.js");
const optimizer = require("../optimizer.js");
const { loadInventory } = require("./helpers.js");

test("time reads like the game's clock", () => {
  assert.strictEqual(render.gameClock(672.12), "22:24:14");
  assert.strictEqual(render.gameClock(20), "40:00");
  assert.strictEqual(render.gameClock(0.5), "1:00");
});

test("settings are listed in the AI Lab's order with the game's units and no slider percentages", async () => {
  const inv = await loadInventory();
  const result = optimizer.recommend(inv, { type: "Vision", targetParamsB: 30, precision: "FourBit" });
  const rows = render.labSettings("Vision", result);
  assert.deepStrictEqual(rows.map((r) => r.label).slice(0, 6), ["Model architecture", "Architecture depth", "Representation width", "Deployment precision", "Epochs", "Batch Size"]);
  assert.match(rows[1].value, /^\d+ blocks$/);
  assert.match(rows[2].value, /^[\d,]+ dimensions$/);
  assert.strictEqual(rows[3].value, "4-bit / Low VRAM");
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

test("result explains deployment precision and marks which options fit", async () => {
  const inv = await loadInventory();
  const result = optimizer.recommend({ ...inv, totalVramGb: 80 }, { type: "LLM", targetParamsB: 30, precision: "Auto" });
  const html = panels.precisionHtml(result, { ...inv, totalVramGb: 80 });
  assert.match(html, /needs [\d.]+ GB more/);
  assert.match(html, /Picked <b>/);
});
test("auto precision keeps enough VRAM free to train again while the model serves", async () => {
  const inv = { ...(await loadInventory()), totalVramGb: 80 };
  const result = optimizer.recommend(inv, { type: "LLM", targetParamsB: 7, precision: "Auto" });
  const chosen = result.precisionOptions.find((o) => o.precision === result.precision);
  const higher = result.precisionOptions.slice(0, result.precisionOptions.indexOf(chosen));
  assert.ok(chosen.keepsTraining || !result.precisionOptions.some((o) => o.keepsTraining));
  assert.ok(higher.every((o) => !o.keepsTraining));
  const forced = optimizer.recommend(inv, { type: "LLM", targetParamsB: 7, precision: "Float16" });
  assert.strictEqual(forced.precision, "Float16");
});
test("data tab shows the quality mix for the chosen model and every kind of data", async () => {
  const inv = await loadInventory();
  const html = panels.dataHtml(inv, "ImageGen");
  assert.match(html, /counts 60%/);
  assert.match(html, /What Bronze, Silver and Gold mean/);
  assert.match(html, /class="tier goldMb"/);
  assert.match(panels.tierBar({ bronzeMb: 1, silverMb: 1, goldMb: 2 }, 4), /width:50\.00%/);
});

test("plan view puts the verdict first and includes next steps", async () => {
  const inv = await loadInventory();
  const request = { type: "LLM", targetParamsB: 8 };
  const html = render.planHtml(request, optimizer.recommend(inv, request), inv, []);
  assert.match(html, /^<div class="verdict good"><b>Ready to train an? 8B Large Language Model/);
  assert.match(html, /What to do next/);
});