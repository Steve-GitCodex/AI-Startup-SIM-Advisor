(function (root) {
  const ns = (root.AISS = root.AISS || {});
  const load = (key, file) => root.AISS[key] || (typeof require !== "undefined" && require(file));
  const modelTypes = load("modelTypes", "./model-types.js");

  const TIERS = ["bronzeMb", "silverMb", "goldMb"];
  const FULL = { bronzeMb: 100, silverMb: 100, goldMb: 100 };

  function transferEfficiency(type, domain) {
    const def = modelTypes.get(type);
    return domain === def.domain ? 1 : def.transfers[domain] || 0;
  }

  function profiles(inventory, type) {
    const byId = new Map();
    for (const pack of inventory.packs || []) {
      const eff = transferEfficiency(type, pack.domain);
      if (eff <= 0 || pack.mb <= 0) continue;
      const entry = byId.get(pack.profileId) || { profileId: pack.profileId, domain: pack.domain, bronzeMb: 0, silverMb: 0, goldMb: 0 };
      entry[pack.tier] += pack.mb * eff;
      byId.set(pack.profileId, entry);
    }
    return [...byId.values()].sort((a, b) => total(b) - total(a));
  }

  const total = (d) => d.bronzeMb + d.silverMb + d.goldMb;

  function dataFrom(chosen, run, type, options) {
    const tierPct = run.type === type && run.tierPct ? run.tierPct : FULL;
    const out = { profileId: chosen ? chosen.profileId : null, fromLab: Boolean(chosen && chosen.profileId === run.dataset), labProfileId: run.dataset || null, tierPct, available: chosen, options };
    for (const tier of TIERS) out[tier] = chosen ? (chosen[tier] * tierPct[tier]) / 100 : 0;
    return out;
  }

  function trainingData(inventory, type) {
    const options = profiles(inventory, type);
    const run = inventory.lastRun || {};
    const chosen = options.find((p) => p.profileId === run.dataset) || options[0] || null;
    return dataFrom(chosen, run, type, options);
  }

  function trainingDataChoices(inventory, type) {
    const options = profiles(inventory, type);
    const run = inventory.lastRun || {};
    return options.length ? options.map((p) => dataFrom(p, run, type, options)) : [dataFrom(null, run, type, options)];
  }

  const MINING_VRAM_GB = { RVN: 4, ETC: 6, ERG: 4, BTC: 0 };
  const positive = (v) => (Number(v) > 0 ? Number(v) : null);

  function estimatedAvailable(inventory) {
    const m = inventory.mining && inventory.mining.active && !inventory.mining.yields ? inventory.mining : null;
    return {
      cu: Math.max(0, inventory.totalCu - (m ? m.cu : 0)),
      vramGb: Math.max(0, inventory.totalVramGb - (m ? MINING_VRAM_GB[m.coinId] || 0 : 0)),
    };
  }

  function trainingHardware(inventory, request = {}) {
    const gpus = inventory.gpus || [];
    const estimate = estimatedAvailable(inventory);
    const available = { cu: positive(request.availableCu) ?? estimate.cu, vramGb: positive(request.availableVramGb) ?? estimate.vramGb };
    const fromLab = (inventory.lastRun && inventory.lastRun.cuPct) || 100;
    const cuPct = Math.min(100, Math.max(1, positive(request.cuPct) ?? fromLab));
    const share = cuPct / 100;
    return {
      cu: available.cu * share, vramGb: available.vramGb * share,
      gpuCount: Math.max(1, Math.round(gpus.length * share)),
      cuPct, available, estimate, entered: positive(request.availableCu) !== null || positive(request.availableVramGb) !== null,
    };
  }

  ns.labInputs = { trainingData, trainingDataChoices, trainingHardware, transferEfficiency, TIERS };
  if (typeof module !== "undefined") module.exports = ns.labInputs;
})(globalThis);
