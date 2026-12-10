(function (root) {
  const ns = (root.AISS = root.AISS || {});
  const { clamp01 } = root.AISS.formulas || require("./game-formulas.js");
  const pricing = root.AISS.pricing || require("./pricing.js");

  const COINS = {
    RVN: { name: "Ravencoin", multiplier: 1.18, basePrice: 0.032, swing: 0.075, vramGb: 4 },
    ETC: { name: "Ethereum Classic", multiplier: 1.05, basePrice: 26, swing: 0.045, vramGb: 6 },
    ERG: { name: "Ergo", multiplier: 0.82, basePrice: 1.75, swing: 0.06, vramGb: 4 },
    BTC: { name: "Bitcoin", multiplier: 0.72, basePrice: 62000, swing: 0.025, vramGb: 0 },
  };
  const SELL_TARGET = 1.5;
  const BEST_COIN = "RVN";

  const PLANS = {
    3: { name: "Free", order: 0 },
    4: { name: "Basic", order: 1 },
    0: { name: "Standard", order: 2 },
    1: { name: "Pro", order: 3 },
    2: { name: "Enterprise", order: 4 },
  };
  const QUALITY_CHURN_PER_DAY = 0.08;
  const MAX_REQUESTS = 40;

  function requestReward(sizeMb) {
    const s = Math.max(0.01, sizeMb);
    const early = (1.5 * Math.sqrt(Math.min(s, 10)) + 2) * 0.5 * (1 - clamp01((s - 10) / 90));
    const small = early + 1.5 * Math.sqrt(s) + 2;
    const large = 4 + 0.8 * Math.pow(s, 0.85);
    return Math.max(small, large);
  }

  function requestQuota(facilityLevel, ip, unlockedMethods = 1) {
    const base = facilityLevel >= 1 ? facilityLevel + 11 : 12;
    const fromIp = Math.floor(Math.sqrt(Math.max(0, ip) / 100));
    const fromMethods = unlockedMethods >= 1 ? unlockedMethods - 1 : 0;
    return Math.min(MAX_REQUESTS, Math.max(1, base + fromIp + fromMethods));
  }

  function mining(save) {
    const coins = (save.MiningCoinStates || []).filter((c) => COINS[c.CoinId]).map((c) => {
      const def = COINS[c.CoinId];
      return {
        id: c.CoinId, ...def, cu: c.AllocatedComputeUnits || 0, held: c.HeldAmount || 0,
        avgPrice: c.AverageAcquisitionPrice || 0,
        heldValue: (c.HeldAmount || 0) * (c.AverageAcquisitionPrice || def.basePrice),
        sellAt: def.basePrice * SELL_TARGET,
      };
    });
    const cu = coins.reduce((t, c) => t + c.cu, 0);
    const currentMultiplier = cu > 0 ? coins.reduce((t, c) => t + c.cu * c.multiplier, 0) / cu : 0;
    const best = { id: BEST_COIN, ...COINS[BEST_COIN] };
    const gainIfBest = cu > 0 ? best.multiplier / currentMultiplier - 1 : 0;
    const yesterday = (save.HomeMorningBrief && save.HomeMorningBrief.MinedCoinValue) || 0;
    return {
      active: cu > 0, cu, coins, best, currentMultiplier, gainIfBest, yesterday,
      projectedDaily: yesterday * (1 + gainIfBest),
      heldValue: coins.reduce((t, c) => t + c.heldValue, 0),
    };
  }

  const fulfilled = (got, need) => (need > 0.01 ? got / need : 1);

  function planAdvice(s, p, records) {
    const fair = pricing.fairPrice(s, p, records);
    if (!(fair > 0)) return { fair: 0, bestPrice: 0, gain: 0 };
    const elasticity = p.priceElasticity || 1;
    const bestPrice = fair * pricing.bestPriceRatio(elasticity);
    const now = pricing.relativeRevenue((p.pricePerDay || 0) / fair, elasticity);
    const best = pricing.relativeRevenue(bestPrice / fair, elasticity);
    return { fair, bestPrice, gain: now > 0 ? best / now - 1 : 0 };
  }

  function service(s, records) {
    const compute = fulfilled(s.allocatedCu || 0, s.requiredCu || 0);
    const vram = fulfilled(s.allocatedVramGb || 0, s.requiredVramGb || 0);
    const quality = Math.min(clamp01(s.stability ?? 1), clamp01(Math.min(compute, vram)));
    const plans = (s.plans || []).filter((p) => p.isEnabled && PLANS[p.planType]).map((p) => ({
      ...PLANS[p.planType], subscribers: p.subscribers || 0, price: p.pricePerDay || 0,
      dailyRevenue: p.dailyRevenue || 0, minParamsB: p.minimumModelParamsB || 0, ...planAdvice(s, p, records),
    })).sort((a, b) => a.order - b.order);
    return {
      name: s.name || "AI service", model: s.assignedModelName || "", quality, compute, vram,
      stability: s.stability ?? 1, extraChurnPerDay: QUALITY_CHURN_PER_DAY * (1 - quality),
      missingCu: Math.max(0, (s.requiredCu || 0) - (s.allocatedCu || 0)),
      missingVramGb: Math.max(0, (s.requiredVramGb || 0) - (s.allocatedVramGb || 0)),
      plans, subscribers: plans.reduce((t, p) => t + p.subscribers, 0),
      dailyRevenue: plans.reduce((t, p) => t + p.dailyRevenue, 0),
    };
  }

  function requests(save) {
    const quota = requestQuota(save.FacilityLevel || 0, save.IntelligencePoints || 0);
    return {
      quota, maxed: quota >= MAX_REQUESTS, receivedToday: save.DailyRequestsReceived || 0,
      revenueToday: save.DailyRequestRevenue || 0, examples: [50, 100, 500].map((mb) => ({ mb, cash: requestReward(mb) })),
    };
  }

  function analyze(save) {
    return { mining: mining(save), services: (save.Services || []).map((s) => service(s, save.ModelRecords)), requests: requests(save), wallet: save.WalletBalance || 0 };
  }

  ns.money = { analyze, requestReward, requestQuota, COINS, SELL_TARGET };
  if (typeof module !== "undefined") module.exports = ns.money;
})(globalThis);
