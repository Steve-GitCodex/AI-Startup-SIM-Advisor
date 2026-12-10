const test = require("node:test");
const assert = require("node:assert");
const pricing = require("../pricing.js");
const { near } = require("./helpers.js");

test("market coverage follows the game's curve", () => {
  near(pricing.marketCoverage(1e6, 1e6), 1, 1e-9);
  near(pricing.marketCoverage(Math.E * 1e6, 1e6), 2, 1e-9);
  near(pricing.marketCoverage(1e4, 1e6), Math.pow(10, -7 * 0.5), 1e-12);
  assert.strictEqual(pricing.marketCoverage(50, 1e6), 1e-7);
  assert.strictEqual(pricing.marketCoverage(0, 1e6), 0);
});

test("demand factor rewards pricing under fair and punishes far above it", () => {
  near(pricing.demandFactor(1, 1.1), 1, 1e-9);
  near(pricing.demandFactor(0.5, 1.35), 1.25, 1e-9);
  near(pricing.demandFactor(4, 0.65), Math.pow(4, -0.65) / 2, 1e-9);
});

test("best price ratio depends on elasticity", () => {
  near(pricing.bestPriceRatio(1.35), 0.85, 0.051);
  near(pricing.bestPriceRatio(0.85), 1, 0.051);
  near(pricing.bestPriceRatio(0.65), 2, 0.051);
});

const service = {
  featureSlots: [{ featureType: 0, marketDemandWeight: 1 }, { featureType: 1, marketDemandWeight: 0.45 }],
};
const planWith = (models) => ({
  planType: 0, featureOverlap: 0.65, minimumModelParamsB: 30, priceElasticity: 1.1,
  features: models.map(([featureType, modelParamsB, id]) => ({ featureType, isEnabled: true, modelParamsB, assignedModelId: id })),
});

test("a normal mid-game model leaves the fair price at the plan's base price", () => {
  const records = [{ RunId: 1, IpGain: 2000 }];
  near(pricing.fairPrice(service, planWith([[0, 33, "1"]]), records), 1.5, 1e-3);
});

test("an endgame-level model raises the fair price, capped at 2.5x base", () => {
  const huge = [{ RunId: 1, IpGain: 1e11 }, { RunId: 2, IpGain: 1e11 }];
  near(pricing.fairPrice(service, planWith([[0, 30, "1"], [1, 30, "2"]]), huge), 1.5 * 2.5, 1e-9);
});

test("models below the plan's minimum size don't count", () => {
  const huge = [{ RunId: 1, IpGain: 1e9 }];
  near(pricing.fairPrice(service, planWith([[0, 7, "1"]]), huge), 1.5, 1e-9);
});
