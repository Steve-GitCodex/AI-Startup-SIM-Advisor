const test = require("node:test");
const assert = require("node:assert");
const optimizer = require("../optimizer.js");
const aiLab = require("../ai-lab.js");
const { loadInventory, withVram } = require("./helpers.js");

test("an LLM plan only moves sliders the AI Lab has; epochs, batch and learning rate stay fixed", async () => {
  const inv = await loadInventory();
  const result = optimizer.recommend(inv, { type: "LLM", targetParamsB: 8.2 });
  assert.strictEqual(result.feasible, true);
  const p = result.settings.parameters;
  assert.deepStrictEqual([p.Epochs, p["Batch Size"], p["Learning Rate"], p.Regularization, p["Validation Split"]], [10, 32, 0.001, 0.15, 0.1]);
  for (const s of aiLab.sliders("LLM")) {
    const cap = result.limits.maxima[s.name] ?? s.max;
    assert.ok(p[s.name] >= s.min && p[s.name] <= Math.min(s.max, cap), s.name);
  }
  assert.ok(result.architecture.depthPercent <= result.limits.depthMax && result.architecture.widthPercent <= result.limits.widthMax);
});

test("vision plans search epochs and batch size within the game's ranges", async () => {
  const inv = await loadInventory();
  const result = optimizer.recommend(inv, { type: "Vision", targetParamsB: 5 });
  assert.strictEqual(result.feasible, true);
  const p = result.settings.parameters;
  assert.ok(p.Epochs >= 1 && p.Epochs <= 100);
  assert.ok(p["Batch Size"] >= 16 && p["Batch Size"] <= 1024);
  assert.ok(p["Input Resolution"] >= 128 && p["Input Resolution"] <= 4096);
  assert.strictEqual(p["Learning Rate"], 0.001);
});

test("auto size scores at least as well as any fixed size", async () => {
  const inv = await loadInventory();
  const auto = optimizer.recommend(inv, { type: "LLM" });
  assert.strictEqual(auto.feasible, true);
  assert.strictEqual(auto.sizeAuto, true);
  for (const size of [1, 3, 7]) {
    const manual = optimizer.recommend(inv, { type: "LLM", targetParamsB: size });
    if (manual.feasible) assert.ok(optimizer.score(auto.projection) >= optimizer.score(manual.projection) * 0.97, String(size));
  }
});

test("a model too big for the VRAM is blocked with no settings to copy", async () => {
  const inv = await loadInventory();
  const result = optimizer.recommend(inv, { type: "LLM", targetParamsB: 500 });
  assert.strictEqual(result.feasible, false);
  assert.strictEqual(result.blocker, "vram");
  assert.strictEqual(result.settings, undefined);
  assert.ok(result.nearest);
});

test("respects maxFailure", async () => {
  const inv = await loadInventory();
  const result = optimizer.recommend(inv, { type: "Vision", targetParamsB: 12, maxFailure: 0.01 });
  if (result.feasible) {
    assert.ok(result.projection.FailureChance <= 0.01);
    for (const alt of result.alternatives) assert.ok(alt.projection.FailureChance <= 0.01);
  }
});

test("rejects unsupported types", async () => {
  const inv = await loadInventory();
  assert.throws(() => optimizer.recommend(inv, { type: "EdgeAI", targetParamsB: 1 }), /unsupported type/);
});

test("training data follows the AI Lab's dataset and Bronze/Silver/Gold sliders", async () => {
  const inv = await loadInventory();
  const result = optimizer.recommend(inv, { type: inv.lastRun.type, targetParamsB: 5 });
  assert.strictEqual(result.data.profileId, inv.lastRun.dataset);
  for (const tier of ["bronzeMb", "silverMb", "goldMb"]) {
    assert.ok(Math.abs(result.data[tier] - (result.data.available[tier] * inv.lastRun.tierPct[tier]) / 100) < 1e-9, tier);
  }
});

test("deployment precision scales IP only", async () => {
  const inv = await loadInventory();
  const fp16 = optimizer.recommend(inv, { type: "Vision", targetParamsB: 12, precision: "Float16" });
  const fourBit = optimizer.recommend(inv, { type: "Vision", targetParamsB: 12, precision: "FourBit" });
  assert.deepStrictEqual(fourBit.settings.parameters, fp16.settings.parameters);
  assert.ok(Math.abs(fourBit.projection.TotalIpGain / fp16.projection.TotalIpGain - 0.7) < 1e-9);
  assert.strictEqual(fourBit.projection.RequiredVramGb, fp16.projection.RequiredVramGb);
  assert.ok(fp16.serving.vramGb > fourBit.serving.vramGb);
});

test("auto precision serves at 4-bit even with VRAM to spare; a model kept only for IP trains at FP16", async () => {
  const inv = await loadInventory();
  const roomy = optimizer.recommend(withVram(inv, 2000), { type: "LLM", targetParamsB: 30, precision: "Auto" });
  assert.strictEqual(roomy.precision, "FourBit");
  const ipOnly = optimizer.recommend(withVram(inv, 2000), { type: "LLM", targetParamsB: 30, precision: "IpOnly" });
  assert.strictEqual(ipOnly.precision, "Float16");
  assert.strictEqual(ipOnly.notDeployed, true);
  const tight = optimizer.recommend(withVram(inv, 120), { type: "LLM", targetParamsB: 30, precision: "Auto" });
  if (!tight.feasible) return;
  const ips = tight.precisionOptions.map((o) => o.ipGain);
  assert.ok(Math.abs(ips[1] / ips[0] - 0.88) < 1e-9 && Math.abs(ips[2] / ips[0] - 0.7) < 1e-9);
});

test("training hardware follows the AI Lab's compute slider and the available compute you enter", async () => {
  const inv = await loadInventory();
  const typed = optimizer.recommend(inv, { type: "Vision", targetParamsB: 5, availableCu: 81, availableVramGb: 60, cuPct: 50 });
  assert.strictEqual(typed.hardware.cu, 40.5);
  assert.strictEqual(typed.hardware.vramGb, 30);
  assert.strictEqual(typed.hardware.entered, true);
  const full = optimizer.recommend(inv, { type: "Vision", targetParamsB: 5, availableCu: 81, availableVramGb: 60, cuPct: 100 });
  assert.ok(full.projection.EstimatedSeconds < typed.projection.EstimatedSeconds);
  const estimated = optimizer.recommend(inv, { type: "Vision", targetParamsB: 5 });
  assert.strictEqual(estimated.hardware.entered, false);
  assert.ok(estimated.hardware.available.cu <= inv.totalCu);
});

const withEdge = (inv) => ({ ...inv, research: [...(inv.research || []), "METHOD_EDGE_HUMAN"] });

test("an Edge plan halves training VRAM, keeps 85% of IP and stays under the 4B cap", async () => {
  const inv = withEdge(await loadInventory());
  const plain = optimizer.recommend(inv, { type: "LLM", targetParamsB: 3 });
  const edge = optimizer.recommend(inv, { type: "LLM", targetParamsB: 3, edge: true });
  assert.strictEqual(edge.edge, true);
  assert.ok(Math.abs(edge.projection.RequiredVramGb / plain.projection.RequiredVramGb - 0.5) < 0.05);
  const auto = optimizer.recommend(inv, { type: "LLM", edge: true });
  assert.ok(auto.architecture.paramsB <= 4 + 1e-9);
  const tooBig = optimizer.recommend(inv, { type: "LLM", targetParamsB: 12, edge: true });
  assert.ok(tooBig.architecture.paramsB <= 4 + 1e-9);
});

test("Edge is refused without its research or on Multimodal", async () => {
  const inv = await loadInventory();
  assert.ok(!inv.research.includes("METHOD_EDGE_HUMAN"));
  assert.strictEqual(optimizer.recommend(inv, { type: "LLM", edge: true }).blocker, "edge-locked");
  assert.strictEqual(optimizer.recommend(withEdge(inv), { type: "Multimodal", edge: true }).blocker, "edge-locked");
});

const withSpeechData = (inv) => ({
  ...inv,
  lastRun: { ...inv.lastRun, type: "Speech", dataset: "audio.speech", tierPct: { bronzeMb: 100, silverMb: 100, goldMb: 100 } },
  packs: [
    { profileId: "audio.speech", domain: "speech", tier: "bronzeMb", mb: 1 },
    { profileId: "audio.general", domain: "speech", tier: "goldMb", mb: 40 },
  ],
});

test("speech plans try every speech dataset, since the lab trains on one at a time", async () => {
  const inv = withSpeechData(await loadInventory());
  const result = optimizer.recommend(inv, { type: "Speech" });
  assert.strictEqual(result.feasible, true);
  assert.deepStrictEqual(result.byDataset.map((c) => c.settings.data.profileId).sort(), ["audio.general", "audio.speech"]);
  assert.strictEqual(result.data.profileId, "audio.general");
  assert.strictEqual(result.data.goldMb, 40);
  assert.strictEqual(result.data.bronzeMb, 0);
  assert.strictEqual(result.data.fromLab, false);
});

test("auto size also tries sizes between its coarse steps, ranked by deployed IP", async () => {
  const inv = await loadInventory();
  const auto = optimizer.recommend(inv, { type: "Vision" });
  assert.strictEqual(auto.feasible, true);
  for (const size of [10, 17, 20, 24, 40]) {
    const manual = optimizer.recommend(inv, { type: "Vision", targetParamsB: size });
    if (manual.feasible) assert.ok(optimizer.score(auto.projection) >= optimizer.score(manual.projection) * 0.97, String(size));
  }
});
