(function (root) {
  const ns = (root.AISS = root.AISS || {});
  const { clamp, clamp01 } = root.AISS.formulas || require("./game-formulas.js");

  const BASE_PRICE = { 0: 1.5, 1: 5, 2: 15, 3: 0, 4: 0.5 };
  const REFERENCE_PARAMS_B = { 0: 30, 1: 130, 2: 2000, 3: 3, 4: 7 };
  const FEATURE_TRAINING_TYPE = { 0: "LLM", 1: "Vision", 3: "Speech" };
  const ENDGAME_IP = {
    LLM: { 3: 4.3e6, 4: 6.15e6, 0: 1.27e7, 1: 2.65e7, 2: 1.04e8 },
    Vision: { 3: 4.7e6, 4: 6.78e6, 0: 1.4e7, 1: 2.92e7, 2: 1.14e8 },
    Speech: { 3: 4.3e6, 4: 6.21e6, 0: 1.29e7, 1: 2.68e7, 2: 1.05e8 },
  };
  const MAX_FAIR_UPLIFT = 1.5;
  const UPLIFT_PER_COVERAGE = 0.2;
  const DAILY_ARRIVAL = 1 - Math.exp(-0.23104906018664842);
  const PRICE_CHURN = 0.04;

  function marketCoverage(ip, referenceIp) {
    if (!(ip > 0) || !(referenceIp > 100)) return 0;
    if (ip > referenceIp) return 1 + Math.log(ip / referenceIp);
    const progress = Math.max(0, Math.log(ip / 100) / Math.log(referenceIp / 100));
    return Math.pow(10, -7 * (1 - progress));
  }

  function referenceIp(planType, featureType, modelParamsB) {
    const table = ENDGAME_IP[FEATURE_TRAINING_TYPE[featureType] || "LLM"];
    const base = table[planType] ?? table[0];
    const refParams = REFERENCE_PARAMS_B[planType] ?? 30;
    return modelParamsB > refParams ? base * Math.pow(modelParamsB / refParams, 0.25) : base;
  }

  function modelIp(feature, records) {
    const record = (records || []).find((r) => String(r.RunId) === String(feature.assignedModelId));
    return record ? Math.max(0, record.IpGain || 0) : Math.max(0, feature.performanceScore || 0) * 10;
  }

  const hasModel = (f) => Boolean(f.assignedModelId) || (f.modelParamsB || 0) > 0;

  function demandWeight(service, featureType) {
    const slot = (service.featureSlots || []).find((s) => s.featureType === featureType);
    return slot && slot.marketDemandWeight > 0 ? slot.marketDemandWeight : 1;
  }

  function featureValue(service, plan, feature, records) {
    if ((plan.minimumModelParamsB || 0) > (feature.modelParamsB || 0)) return 0;
    const coverage = marketCoverage(modelIp(feature, records), referenceIp(plan.planType, feature.featureType, feature.modelParamsB || 0));
    return coverage * demandWeight(service, feature.featureType);
  }

  function combinedCoverage(values, overlap) {
    const sorted = values.filter((v) => v > 0).sort((a, b) => b - a);
    if (!sorted.length) return 0;
    return sorted.slice(1).reduce((t, v) => t + (1 - clamp01(overlap)) * v, sorted[0]);
  }

  function fairPrice(service, plan, records) {
    const base = BASE_PRICE[plan.planType] || 0;
    const values = (plan.features || []).filter((f) => f && f.isEnabled && hasModel(f)).map((f) => featureValue(service, plan, f, records));
    const combined = combinedCoverage(values, plan.featureOverlap ?? 0.65);
    return base * (1 + clamp(UPLIFT_PER_COVERAGE * combined, 0, MAX_FAIR_UPLIFT));
  }

  function demandFactor(priceRatio, elasticity) {
    const r = Math.max(0.001, priceRatio);
    return Math.min(1.25, Math.pow(1 / r, Math.max(0.1, elasticity)) / Math.max(1, r * 0.5));
  }

  function relativeRevenue(priceRatio, elasticity) {
    const subscribers = DAILY_ARRIVAL * demandFactor(priceRatio, elasticity) / (DAILY_ARRIVAL + PRICE_CHURN * clamp(priceRatio - 1, 0, 2));
    return priceRatio * subscribers;
  }

  function bestPriceRatio(elasticity) {
    let best = 1;
    for (let r = 0.3; r <= 4.0001; r += 0.05) if (relativeRevenue(r, elasticity) > relativeRevenue(best, elasticity) + 1e-12) best = Math.round(r * 100) / 100;
    return best;
  }

  ns.pricing = { fairPrice, marketCoverage, demandFactor, relativeRevenue, bestPriceRatio, BASE_PRICE };
  if (typeof module !== "undefined") module.exports = ns.pricing;
})(globalThis);
