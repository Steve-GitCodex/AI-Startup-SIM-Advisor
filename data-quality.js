(function (root) {
  const ns = (root.AISS = root.AISS || {});
  const load = (key, file) => root.AISS[key] || (typeof require !== "undefined" && require(file));
  const formulas = load("formulas", "./game-formulas.js");
  const modelTypes = load("modelTypes", "./model-types.js");

  const TIERS = ["bronzeMb", "silverMb", "goldMb"];
  const EMPTY = { bronzeMb: 0, silverMb: 0, goldMb: 0 };
  const sumTiers = (d) => d.bronzeMb + d.silverMb + d.goldMb;
  const strength = (d) => formulas.averagePotency(d.bronzeMb, d.silverMb, d.goldMb);

  function describe(domain, d) {
    const totalMb = sumTiers(d);
    const shares = Object.fromEntries(TIERS.map((t) => [t, totalMb > 0 ? d[t] / totalMb : 0]));
    const refined = { bronzeMb: 0, silverMb: d.silverMb + d.bronzeMb, goldMb: d.goldMb };
    return { domain, label: modelTypes.DOMAIN_LABELS[domain], tiers: { ...d }, totalMb, shares, strength: strength(d), strengthIfRefined: strength(refined) };
  }

  const summary = (datasets) => Object.entries(datasets).filter(([, d]) => sumTiers(d) > 0.001).map(([domain, d]) => describe(domain, d));

  function byProfile(packs) {
    const groups = new Map();
    for (const p of packs || []) {
      const g = groups.get(p.profileId) || { domain: p.domain, tiers: { ...EMPTY } };
      g.tiers[p.tier] += p.mb;
      groups.set(p.profileId, g);
    }
    return [...groups].filter(([, g]) => sumTiers(g.tiers) > 0.001)
      .map(([profileId, g]) => ({ ...describe(g.domain, g.tiers), profileId }));
  }

  function forModel(datasets, type) {
    const def = modelTypes.get(type);
    const sources = Object.entries({ [def.domain]: 1, ...def.transfers }).map(([domain, efficiency]) => ({
      ...describe(domain, datasets[domain] || EMPTY), efficiency,
    }));
    const usable = modelTypes.usableData(datasets, type);
    return { sources, usable, usableMb: sumTiers(usable), strength: strength(usable) };
  }

  function rating(value) {
    if (value <= 0) return "No data";
    if (value >= 600) return "Excellent";
    if (value >= 400) return "Good";
    if (value >= 200) return "Fair";
    return "Poor";
  }

  ns.dataQuality = { summary, byProfile, forModel, rating, MAX_STRENGTH: 800 };
  if (typeof module !== "undefined") module.exports = ns.dataQuality;
})(globalThis);
