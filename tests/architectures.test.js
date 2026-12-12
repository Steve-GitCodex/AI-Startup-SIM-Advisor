const test = require("node:test");
const assert = require("node:assert");
const arch = require("../architectures.js");
const optimizer = require("../optimizer.js");
const render = require("../render.js");
const { near, loadInventory } = require("./helpers.js");

test("catalog carries the game's multipliers and readable names", () => {
  const vit = arch.byId("PAPER_VIT");
  assert.deepStrictEqual([vit.type, vit.name, vit.ip, vit.time, vit.vram], ["Vision", "Vision Transformer", 3.6, 1.8, 1.65]);
  assert.strictEqual(arch.byId("PAPER_SWIN_TRANSFORMER").name, "Swin Transformer");
  assert.strictEqual(arch.forType("LLM").length, 10);
  assert.strictEqual(arch.forType("Edge").length, 0);
  assert.deepStrictEqual([arch.byId("PAPER_MOBILENET").type, arch.byId("PAPER_REPVIT").ip], ["Vision", 3.3]);
});

test("only researched architectures are available", () => {
  const unlocked = ["PAPER_ALEXNET", "PAPER_VIT", "PAPER_MOBILENET"];
  assert.deepStrictEqual(arch.available("Vision", unlocked).map((a) => a.id), ["PAPER_ALEXNET", "PAPER_MOBILENET", "PAPER_VIT"]);
  assert.deepStrictEqual(arch.available("RL", unlocked), []);
});

test("modifiers match the emulated game code, including clamps and the quality cap", () => {
  const p = { TotalIpGain: 100, BaseIpGain: 80, QualityMultiplier: 0.97, FinalLossEstimate: 0.08, EstimatedSeconds: 60, RequiredVramGb: 50, VramPressure: 0.5, FailureChance: 0.02 };
  const out = arch.applyTo(p, { ip: 8, time: 0.2, vram: 3 }, 100);
  near(out.TotalIpGain, 600, 1e-9);
  near(out.BaseIpGain, 480, 1e-9);
  assert.strictEqual(out.QualityMultiplier, 2);
  near(out.FinalLossEstimate, 0.08 / Math.sqrt(6), 1e-9);
  near(out.EstimatedSeconds, 21, 1e-9);
  near(out.RequiredVramGb, 100, 1e-9);
  near(out.VramPressure, 1, 1e-9);
});

test("auto architecture picks the best unlocked one; a forced choice is respected", async () => {
  const inv = { ...(await loadInventory()), research: ["PAPER_ALEXNET", "PAPER_VIT", "PAPER_GOOGLENET"] };
  const auto = optimizer.recommend(inv, { type: "Vision", targetParamsB: 5 });
  assert.strictEqual(auto.architectureChoice.id, "PAPER_VIT");
  const forced = optimizer.recommend(inv, { type: "Vision", targetParamsB: 5, architectureId: "PAPER_GOOGLENET" });
  assert.strictEqual(forced.architectureChoice.id, "PAPER_GOOGLENET");
  assert.ok(auto.projection.TotalIpGain > forced.projection.TotalIpGain);
  assert.strictEqual(render.labSettings("Vision", auto)[0].label, "Architecture");
  assert.strictEqual(render.labSettings("Vision", auto)[0].value, "Vision Transformer");
});

test("a type with no researched architecture is reported as locked", async () => {
  const inv = { ...(await loadInventory()), research: ["PAPER_ALEXNET"] };
  const result = optimizer.recommend(inv, { type: "RL", targetParamsB: 5 });
  assert.strictEqual(result.feasible, false);
  assert.strictEqual(result.locked, true);
});

test("the architecture tab compares every researched architecture with its own best settings", async () => {
  const { loadInventory } = require("./helpers.js");
  const optimizer = require("../optimizer.js");
  const panels = require("../render-panels.js");
  const inv = await loadInventory();
  const result = optimizer.recommend(inv, { type: "Vision" });
  const ids = result.byArchitecture.map((c) => c.settings.architecture.id);
  assert.strictEqual(new Set(ids).size, ids.length);
  assert.strictEqual(ids[0], result.architectureChoice.id);
  assert.match(panels.architectureHtml("Vision", result, inv), /Newer isn't always better/);
});

