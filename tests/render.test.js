const test = require("node:test");
const assert = require("node:assert");
const render = require("../render.js");
const panels = require("../render-panels.js");
const optimizer = require("../optimizer.js");
const { loadInventory, withVram } = require("./helpers.js");

test("time reads like the game's clock", () => {
  assert.strictEqual(render.gameClock(672.12), "22:24:14");
  assert.strictEqual(render.gameClock(20), "40:00");
  assert.strictEqual(render.gameClock(0.5), "1:00");
});

test("settings list the AI Lab's sliders with the game's units", async () => {
  const inv = await loadInventory();
  const result = optimizer.recommend(inv, { type: "Vision", targetParamsB: 5, precision: "FourBit" });
  const rows = render.labSettings("Vision", result);
  assert.deepStrictEqual(rows.map((r) => r.label).slice(0, 6), ["Architecture", "Depth", "Width", "Epochs", "Batch Size", "Input Resolution"]);
  assert.match(rows[1].value, /^\d+ blocks$/);
  assert.match(rows[2].value, /^[\d,]+ dims$/);
  assert.match(rows.find((r) => r.label === "Input Resolution").value, /^\d+px \(sq\)$/);
  assert.strictEqual(rows.find((r) => r.label === "Deployment").value, "4-bit / Low VRAM");
  assert.ok(!rows.some((r) => r.label === "Learning Rate"));
});

test("forecast uses the game's Live Forecast rows", async () => {
  const inv = await loadInventory();
  const result = optimizer.recommend(inv, { type: "Vision", targetParamsB: 5 });
  const rows = render.forecast(result);
  assert.deepStrictEqual(rows.map((r) => r.label), ["Model scale", "Required VRAM", "Estimated time", "Expected IP", "Convergence", "Overfit risk", "Failure risk"]);
  assert.match(rows[3].value, /^\+[\d,]+ IP$/);
  assert.match(rows[0].value, /^[\d.]+B$/);
});

test("precision tab marks options that don't fit", async () => {
  const inv = withVram(await loadInventory(), 80);
  const result = optimizer.recommend(inv, { type: "LLM", targetParamsB: 30, precision: "Auto" });
  const html = panels.precisionHtml(result);
  assert.match(html, /short [\d.]+ GB/);
  assert.match(html, /most IP per GB of serving VRAM/);
});

test("data tab shows the lab's dataset, its sliders and every kind of data", async () => {
  const inv = await loadInventory();
  const result = optimizer.recommend(inv, { type: "LLM", targetParamsB: 5 });
  const html = panels.dataHtml(inv, "LLM", result);
  assert.match(html, new RegExp(inv.lastRun.dataset.replace(".", "\\.")));
  assert.match(html, /selected in your AI Lab/);
  assert.match(html, /How data grades work/);
  assert.match(panels.tierBar({ bronzeMb: 1, silverMb: 1, goldMb: 2 }, 4), /width:50\.00%/);
});

test("plan view puts the verdict first and includes next steps", async () => {
  const inv = await loadInventory();
  const request = { type: "LLM", targetParamsB: 8 };
  const html = render.planHtml(request, optimizer.recommend(inv, request), inv, []);
  assert.match(html, /^<div class="verdict good"><b>Ready to train: Large Language Model, [\d.]+B\.<\/b>/);
  assert.match(html, /Next steps/);
});

test("a blocked plan shows no settings to copy", async () => {
  const inv = await loadInventory();
  const request = { type: "LLM", targetParamsB: 500 };
  const html = render.planHtml(request, optimizer.recommend(inv, request), inv, []);
  assert.match(html, /^<div class="verdict bad">/);
  assert.doesNotMatch(html, /Set in the AI Lab/);
});

test("clarity target reads with two decimals like the game's slider", async () => {
  const inv = await loadInventory();
  const result = optimizer.recommend(inv, { type: "Speech", targetParamsB: 1 });
  const clarity = render.labSettings("Speech", result).find((r) => r.label === "Clarity Target").value;
  assert.match(clarity, /^0\.\d\d$/);
});
