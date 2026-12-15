const test = require("node:test");
const assert = require("node:assert");
const optimizer = require("../optimizer.js");
const renderHome = require("../render-home.js");
const { loadInventory } = require("./helpers.js");

const view = async (request, patch = (r) => r) => {
  const inventory = await loadInventory();
  const result = patch(optimizer.recommend(inventory, request));
  return { inventory, request, result };
};

test("home shows the verdict, expected IP and the four sections", async () => {
  const v = await view({ type: "LLM" });
  const html = renderHome.homeHtml({ ...v, steps: [] });
  assert.match(html, /Ready to train/);
  assert.match(html, /\+[\d,]+<small>expected IP/);
  for (const s of ["What you have", "Next model", "Overfit", "Do next"]) assert.ok(html.includes(s), s);
});

test("a risky result turns amber and uses Fix it", async () => {
  const v = await view({ type: "LLM" }, (r) => ({ ...r, projection: { ...r.projection, OverfitRisk: 0.45 } }));
  const html = renderHome.homeHtml({ ...v, findings: [{ severity: "tip", message: "Use a smaller model" }], steps: [] });
  assert.match(html, /hero risk/);
  assert.match(html, /Fix it/);
  assert.match(html, /Use a smaller model/);
  assert.strictEqual(renderHome.statusOf(v.request, v.result).level, "bad");
});

test("infeasible result: blocker shown, Apply disabled, no throw", async () => {
  const v = await view({ type: "LLM", targetParamsB: 100000 });
  assert.strictEqual(v.result.feasible, false);
  const html = renderHome.homeHtml({ ...v, steps: [], apply: { available: true, calibrated: true } });
  assert.match(html, /Can't train this yet/);
  assert.match(html, /data-action="apply" disabled/);
  assert.strictEqual(renderHome.statusOf(v.request, v.result).level, "bad");
});

test("Apply is disabled until calibrated, and hidden outside the overlay", async () => {
  const v = await view({ type: "LLM" });
  assert.match(renderHome.homeHtml({ ...v, steps: [], apply: { available: true, calibrated: false } }), /data-action="apply" disabled/);
  assert.match(renderHome.homeHtml({ ...v, steps: [], apply: { available: true, calibrated: true } }), /data-action="apply">/);
  assert.ok(!renderHome.homeHtml({ ...v, steps: [] }).includes('data-action="apply"'));
});

test("save text is escaped", async () => {
  const v = await view({ type: "LLM" });
  const html = renderHome.homeHtml({ ...v, steps: [{ label: "<img src=x>", ipGain: 5, cost: 0 }] });
  assert.ok(!html.includes("<img src=x>"));
});

test("the edit preview shows the live verdict, IP, overfit and failure", async () => {
  const v = await view({ type: "LLM" });
  const html = renderHome.previewHtml(v.request, v.result);
  assert.match(html, /Ready to train/);
  assert.match(html, /expected IP/);
  assert.match(html, /Overfit/);
  assert.match(html, /Failure/);
});

test("the edit preview explains an infeasible model", async () => {
  const v = await view({ type: "LLM", targetParamsB: 100000 });
  assert.match(renderHome.previewHtml(v.request, v.result), /Can't train this yet/);
});

test("the architecture row spans the full width so long names don't run into Depth", async () => {
  const v = await view({ type: "Vision" });
  assert.match(renderHome.homeHtml({ ...v, steps: [] }), /<div class="row wide"><span class="k">Architecture<\/span>/);
});

test("after an Apply, a correction form lists each slider with its target", async () => {
  const v = await view({ type: "Vision" });
  const applied = { type: "Vision", targets: [{ name: "Epochs", value: 30, min: 1, max: 100 }] };
  const html = renderHome.homeHtml({ ...v, steps: [], apply: { available: true, calibrated: true, applied } });
  assert.match(html, /data-tune="Epochs" data-target="30" value="30"/);
  assert.match(html, /data-action="tune"/);
  assert.doesNotMatch(renderHome.homeHtml({ ...v, steps: [], apply: { available: true, calibrated: true } }), /data-action="tune"/);
});
