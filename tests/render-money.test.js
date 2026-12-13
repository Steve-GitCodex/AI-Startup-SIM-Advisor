const test = require("node:test");
const assert = require("node:assert");
const money = require("../money.js");
const { moneyHtml } = require("../render-money.js");

const save = {
  MiningCoinId: "BTC",
  MiningCoinStates: [{ CoinId: "BTC", AllocatedComputeUnits: 500, AllocatedShare: 0.5, HeldAmount: 0.01, AverageAcquisitionPrice: 60000 }],
  HomeMorningBrief: { MinedCoinValue: 1000 },
  FacilityLevel: 2, IntelligencePoints: 0,
  Services: [{ name: "<Svc>", stability: 1, requiredCu: 100, allocatedCu: 50, requiredVramGb: 10, allocatedVramGb: 10,
    plans: [{ planType: 1, isEnabled: true, subscribers: 5, pricePerDay: 5, dailyRevenue: 25, minimumModelParamsB: 130 }] }],
};

test("money tab tells you to switch coins, flags a starved service and escapes names", () => {
  const html = moneyHtml(money.analyze(save));
  assert.match(html, /set to <b>BTC<\/b> with <b>500 CU<\/b> \(50% on the slider\)/);
  assert.match(html, /Switch it to <b>RVN<\/b>/);
  assert.match(html, /\$639 more per day/);
  assert.match(html, /short <b>50 CU<\/b>/);
  assert.match(html, /&lt;Svc&gt;/);
  assert.match(html, /You get <b>17 requests a day<\/b>/);
});

test("money tab handles a save with no mining or services", () => {
  const html = moneyHtml(money.analyze({}));
  assert.match(html, /with 0 CU, so it isn't earning/);
});
