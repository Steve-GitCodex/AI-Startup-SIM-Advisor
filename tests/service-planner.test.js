const test = require("node:test");
const assert = require("node:assert");
const planner = require("../service-planner.js");

const model = (id, paramsB, extra = {}) => ({
  RunId: id, ModelName: `M${id}`, ModelType: "Vision", ArchitectureId: "PAPER_ALEXNET", ModelParamsB: paramsB, IpGain: 100,
  DeploymentQuantization: 0, DeploymentComputeUnits: Math.pow(paramsB / 70, 0.9) * 75, DeploymentVramGb: (paramsB / 70) * 48, ...extra,
});
const save = (records, research = ["PAPER_ALEXNET"]) => ({ ModelRecords: records, UnlockedResearchIds: research, Services: [] });
const setupOf = (s, cu = 40, vramGb = 32) => planner.readSetup(s, { cu, vramGb });

test("sharing serves every chosen plan with one model sized for the biggest plan", () => {
  const view = planner.planServices(setupOf(save([])), { plans: [3, 4], share: true, reservePct: 50 });
  assert.strictEqual(view.rows.length, 1);
  assert.strictEqual(view.rows[0].paramsB, 7);
  assert.deepStrictEqual(view.rows[0].plans.map((p) => p.name), ["Free", "Basic"]);
});

test("without sharing each plan gets its own model", () => {
  const view = planner.planServices(setupOf(save([])), { plans: [3, 4], share: false, reservePct: 50 });
  assert.deepStrictEqual(view.rows.map((r) => r.paramsB), [3, 7]);
});

test("new models start at 4-bit and upgrade only while the training reserve still fits", () => {
  const view = planner.planServices(setupOf(save([])), { plans: [4], share: true, reservePct: 50 });
  assert.strictEqual(view.rows[0].precision, "EightBit");
  assert.ok(view.used.vramGb <= 16);
});

test("reuses the cheapest vault model that is big enough", () => {
  const view = planner.planServices(setupOf(save([model(1, 3.9), model(2, 8), model(3, 13)])), { plans: [4], share: true, reservePct: 50 });
  assert.strictEqual(view.rows[0].model.name, "M2");
  assert.strictEqual(view.rows[0].action, "deploy");
});

test("plans too big for the hardware are flagged with the shortfall", () => {
  const view = planner.planServices(setupOf(save([])), { plans: [0], share: true, reservePct: 50 });
  assert.strictEqual(view.rows[0].fits, false);
  assert.ok(view.rows[0].short.cu > 0);
});

test("models trained before a better architecture was unlocked are marked for retraining", () => {
  const view = planner.planServices(setupOf(save([model(1, 8)], ["PAPER_ALEXNET", "PAPER_EFFICIENTNET"])), { plans: [4], share: true, reservePct: 50 });
  assert.ok(view.rows[0].outdated);
  assert.ok(view.rows[0].outdated.ipGain > 1);
});

test("models already live keep their place before new ones, and nothing is upgraded while a plan is left out", () => {
  const live = { ...save([model(1, 300)]), Services: [{ reservedCu: 280, reservedVramGb: 206, plans: [{ planType: 2, isEnabled: true, features: [{ isEnabled: true, assignedModelId: "1" }] }], featureSlots: [{ featureType: 1, isConfigured: true, isEnabled: true }, { featureType: 0, isConfigured: true, isEnabled: true }] }] };
  const view = planner.planServices(setupOf(live, 700, 420), { plans: [2], share: true, reservePct: 50 });
  const vision = view.rows.find((r) => r.type === "Vision");
  const llm = view.rows.find((r) => r.type === "LLM");
  assert.strictEqual(vision.fits, true);
  assert.strictEqual(llm.fits, false);
  assert.strictEqual(llm.precision, "FourBit");
});
