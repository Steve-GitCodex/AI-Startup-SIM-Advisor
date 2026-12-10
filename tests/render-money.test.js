const test = require("node:test");
const assert = require("node:assert");
const money = require("../money.js");
const { moneyHtml } = require("../render-money.js");

const save = {
  MiningCoinStates: [{ CoinId: "BTC", AllocatedComputeUnits: 500, HeldAmount: 0.01, AverageAcquisitionPrice: 60000 }],
  HomeMorningBrief: { MinedCoinValue: 1000 },
  FacilityLevel: 2, IntelligencePoints: 0,
  Services: [{ name: "<Svc>", stability: 1, requiredCu: 100, allocatedCu: 50, requiredVramGb: 10, allocatedVramGb: 10,
    plans: [{ planType: 1, isEnabled: true, subscribers: 5, pricePerDay: 5, dailyRevenue: 25, minimumModelParamsB: 130 }] }],
};

test("money tab tells you to switch coins, flags a starved service and escapes names", () => {
  const html = moneyHtml(money.analyze(save));
  assert.match(html, /Move all your mining compute to <b>RVN<\/b>/);
  assert.match(html, /\$639 more per day/);
  assert.match(html, /short <b>50 CU<\/b>/);
  assert.match(html, /&lt;Svc&gt;/);
  assert.match(html, /You get <b>13 requests a day<\/b>/);
});

test("money tab handles a save with no mining or services", () => {
  const html = moneyHtml(money.analyze({}));
  assert.match(html, /not mining right now/);
});
