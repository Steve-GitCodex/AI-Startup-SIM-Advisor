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

  const IDLE_CYCLE_RESEARCH = "TECH_SCHEDULING_IDLE_CYCLES";

  function coinState(c) {
    const def = COINS[c.CoinId];
    const held = c.HeldAmount || 0;
    return {
      id: c.CoinId, ...def, cu: Math.max(0, c.AllocatedComputeUnits || 0),
      share: c.AllocatedShare >= 0 ? Math.min(1, c.AllocatedShare) : null,
      held, avgPrice: c.AverageAcquisitionPrice || 0,
      heldValue: held * (c.AverageAcquisitionPrice || def.basePrice), sellAt: def.basePrice * SELL_TARGET,
    };
  }

  function mining(save) {
    const states = (save.MiningCoinStates || []).filter((c) => COINS[c.CoinId]).map(coinState);
    const selectedId = COINS[save.MiningCoinId] ? save.MiningCoinId : BEST_COIN;
    const selected = states.find((c) => c.id === selectedId) || coinState({ CoinId: selectedId });
    const best = { id: BEST_COIN, ...COINS[BEST_COIN] };
    const gainIfBest = selected.cu > 0 ? best.multiplier / selected.multiplier - 1 : 0;
    const yesterday = (save.HomeMorningBrief && save.HomeMorningBrief.MinedCoinValue) || 0;
    const holdings = states.filter((c) => c.held > 0 || c.id === selectedId);
    return {
      active: selected.cu > 0, cu: selected.cu, share: selected.share, selected, best, gainIfBest,
      coins: holdings, yesterday, today: save.DailyMinedCoinValue || 0,
      projectedDaily: yesterday * (1 + gainIfBest),
      heldValue: holdings.reduce((t, c) => t + c.heldValue, 0),
      yields: Boolean(save.MiningYieldsCompute),
      canYield: (save.UnlockedResearchIds || []).includes(IDLE_CYCLE_RESEARCH),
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
