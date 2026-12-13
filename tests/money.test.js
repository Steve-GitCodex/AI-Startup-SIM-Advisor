const test = require("node:test");
const assert = require("node:assert");
const money = require("../money.js");
const { near } = require("./helpers.js");

const coin = (CoinId, AllocatedComputeUnits, HeldAmount, AverageAcquisitionPrice) => ({ CoinId, AllocatedComputeUnits, HeldAmount, AverageAcquisitionPrice });

const save = {
  MiningCoinStates: [coin("BTC", 600, 0.04, 61000), coin("ETC", 600, 100, 25), coin("RVN", 600, 100000, 0.03), coin("ERG", 600, 1000, 1.7)],
  HomeMorningBrief: { MinedCoinValue: 1880 },
  FacilityLevel: 21,
  IntelligencePoints: 7571,
  DailyRequestsReceived: 4,
  DailyRequestRevenue: 14.6,
  Services: [{
    name: "AI Service Platform", stability: 1, requiredCu: 500, allocatedCu: 400, requiredVramGb: 300, allocatedVramGb: 300,
    plans: [
      { planType: 3, isEnabled: true, subscribers: 89, pricePerDay: 0, dailyRevenue: 0, minimumModelParamsB: 0 },
      { planType: 2, isEnabled: true, subscribers: 3, pricePerDay: 15, dailyRevenue: 45, minimumModelParamsB: 300, priceElasticity: 0.65 },
      { planType: 4, isEnabled: true, subscribers: 164, pricePerDay: 1, dailyRevenue: 164, minimumModelParamsB: 7 },
    ],
  }],
};

test("request reward matches the game for a 47.8 MB job", () => {
  near(money.requestReward(47.8), 25.41, 0.01);
  assert.ok(money.requestReward(500) > 150);
});

test("daily request quota caps at 50", () => {
  assert.strictEqual(money.requestQuota(21, 7571), 44);
  assert.strictEqual(money.requestQuota(40, 7571), 50);
  assert.strictEqual(money.requestQuota(1, 0), 16);
  assert.strictEqual(money.requestQuota(3, 400), 20);
});

test("mining reads the coin and CU set in the mining app", () => {
  const m = money.analyze({ ...save, MiningCoinId: "ETC" }).mining;
  assert.strictEqual(m.selected.id, "ETC");
  assert.strictEqual(m.cu, 600);
  near(m.gainIfBest, 1.18 / 1.05 - 1, 1e-9);
  near(m.projectedDaily, 1880 * (1 + m.gainIfBest), 1e-6);
  const rvn = m.coins.find((c) => c.id === "RVN");
  near(rvn.heldValue, 3000, 1e-6);
  near(rvn.sellAt, 0.032 * 1.5, 1e-9);
});

test("mining on the best coin needs no switch", () => {
  const m = money.analyze({ ...save, MiningCoinId: "RVN" }).mining;
  assert.strictEqual(m.gainIfBest, 0);
});

test("mining with nothing allocated reports idle", () => {
  const m = money.analyze({ MiningCoinStates: [] }).mining;
  assert.strictEqual(m.active, false);
  assert.strictEqual(m.gainIfBest, 0);
});

test("the yield switch is only offered after Idle Cycle Scheduling", () => {
  assert.strictEqual(money.analyze(save).mining.canYield, false);
  assert.strictEqual(money.analyze({ ...save, UnlockedResearchIds: ["TECH_SCHEDULING_IDLE_CYCLES"] }).mining.canYield, true);
});

test("service quality is the weakest of stability, compute and VRAM", () => {
  const s = money.analyze(save).services[0];
  near(s.quality, 0.8, 1e-9);
  near(s.extraChurnPerDay, 0.08 * 0.2, 1e-9);
  assert.deepStrictEqual(s.plans.map((p) => p.name), ["Free", "Basic", "Enterprise"]);
  const enterprise = s.plans.find((p) => p.name === "Enterprise");
  near(enterprise.fair, 15, 1e-9);
  near(enterprise.bestPrice, 30, 0.01);
  assert.ok(enterprise.gain > 0.05);
  near(s.dailyRevenue, 209, 1e-9);
});

test("requests summary uses facility level and IP", () => {
  const r = money.analyze(save).requests;
  assert.strictEqual(r.quota, 44);
  assert.strictEqual(r.maxed, false);
  assert.strictEqual(r.receivedToday, 4);
});
