(function (root) {
  const ns = (root.AISS = root.AISS || {});
  const load = (key, file) => root.AISS[key] || (typeof require !== "undefined" && require(file));
  const formulas = load("formulas", "./game-formulas.js");
  const rf = load("resourceFactor", "./resource-factor.js");
  const optimizer = load("optimizer", "./optimizer.js");
  const modelTypes = load("modelTypes", "./model-types.js");

  const fmt = (v, digits = 0) => Number(v).toLocaleString("en-US", { maximumFractionDigits: digits, minimumFractionDigits: digits });
  const pct = (v) => `${fmt(v * 100, 1)}%`;
  const minutes = (s) => (s >= 90 ? `${fmt(s / 60, 1)} min` : `${fmt(s)} s`);

  function lightestSettings(inventory, request) {
    const parameters = rf.parameterOptions(request.type, {})[0];
    return { epochs: 1, batchSize: 8, learningRate: 0.001, parameters };
  }

  function largestFittingSize(inventory, request) {
    let lo = 0.03;
    let hi = request.targetParamsB;
    for (let i = 0; i < 30; i++) {
      const mid = (lo + hi) / 2;
      const p = optimizer.evaluate(inventory, { ...request, targetParamsB: mid }, lightestSettings(inventory, request));
      if (p.HasEnoughVram) lo = mid; else hi = mid;
    }
    return lo;
  }

  function vramFinding(inventory, request) {
    const p = optimizer.evaluate(inventory, request, lightestSettings(inventory, request));
    if (p.HasEnoughVram) return null;
    const short = p.RequiredVramGb - inventory.totalVramGb;
    const fits = largestFittingSize(inventory, request);
    return {
      kind: "vram", severity: "blocker", amount: short,
      message: `A ${fmt(request.targetParamsB, 1)}B model needs at least ${fmt(p.RequiredVramGb)} GB VRAM; you have ${fmt(inventory.totalVramGb)} GB free (services hold ${fmt(inventory.reserved ? inventory.reserved.vramGb : 0)} GB). Add ~${fmt(Math.ceil(short))} GB of GPUs, or the largest size that fits today is ~${fmt(fits, 1)}B.`,
    };
  }

  function extraSilverForOverfit(inventory, request, settings) {
    const base = settings.data;
    for (let extra = 8; extra <= 1 << 16; extra *= 2) {
      const data = { ...base, silverMb: base.silverMb + extra };
      if (optimizer.evaluate(inventory, request, { ...settings, data }).OverfitRisk <= 0.15) return extra;
    }
    return null;
  }

  function dataFindings(inventory, request, result) {
    const data = optimizer.dataFor(inventory, request.type);
    const label = modelTypes.DOMAIN_LABELS[modelTypes.get(request.type).domain];
    const total = data.bronzeMb + data.silverMb + data.goldMb;
    if (total <= 0.001) {
      return [{ kind: "data", severity: "blocker", amount: 0, message: `No ${label} data yet. Complete ${label} jobs by hand to collect training data.` }];
    }
    const out = [];
    const p = result.projection;
    if (p.OverfitRisk > 0.15) {
      const extra = extraSilverForOverfit(inventory, request, result.settings);
      out.push({
        kind: "data", severity: "improve", amount: extra ?? 0,
        message: extra
          ? `Overfit risk is ${pct(p.OverfitRisk)}. About ${fmt(extra)} MB more Silver ${label} data would bring it under 15% and unlock more epochs.`
          : `Overfit risk is ${pct(p.OverfitRisk)}: this size needs far more ${label} data than you have.`,
      });
    }
    const potency = formulas.averagePotency(data.bronzeMb, data.silverMb, data.goldMb);
    if (potency < 300 && data.bronzeMb > 0) {
      const refined = { ...data, bronzeMb: 0, silverMb: data.silverMb + data.bronzeMb };
      const gain = optimizer.evaluate(inventory, request, { ...result.settings, data: refined }).TotalIpGain / p.TotalIpGain - 1;
      out.push({
        kind: "quality", severity: "improve", amount: gain,
        message: `${fmt(data.bronzeMb / total * 100)}% of your ${label} data is still Bronze. Refining ${fmt(data.bronzeMb, 1)} MB Bronze to Silver would raise IP by ~${pct(gain)}.`,
      });
    }
    return out;
  }

  function computeFinding(inventory, result) {
    const t = result.projection.EstimatedSeconds;
    if (t <= 600) return null;
    return {
      kind: "compute", severity: "improve", amount: inventory.totalCu,
      message: `This run takes ~${minutes(t)}. Doubling compute (+${fmt(inventory.totalCu)} CU) roughly halves it.`,
    };
  }

  function stabilityFinding(inventory, request, result) {
    const p = result.projection;
    if (result.feasible && p.InstabilityRisk <= 0.1) return null;
    const cooled = { ...inventory, cooling: { ...inventory.cooling, quality: inventory.cooling.quality + 0.5 } };
    const better = optimizer.recommend(cooled, request).projection;
    return {
      kind: "cooling", severity: result.feasible ? "improve" : "blocker", amount: 0.5,
      message: `${result.feasible ? "Instability is" : "Even the safest setup has"} ${pct(p.FailureChance)} failure chance. Better cooling (+0.5 quality) would allow a higher safe learning rate and cut it to ~${pct(better.FailureChance)}.`,
    };
  }

  function spareGpuFinding(inventory) {
    const spare = inventory.spareGpus;
    if (!spare || spare.count === 0) return null;
    return {
      kind: "spare-gpus", severity: "improve", amount: spare.cu,
      message: `You own ${spare.count} GPUs (${fmt(spare.cu)} CU, ${fmt(spare.vramGb)} GB VRAM) that aren't installed in a rack, so training can't use them. Mount them in rack carriers to add that capacity.`,
    };
  }

  function miningFinding(inventory) {
    const m = inventory.mining;
    if (!m || !m.active || m.yieldsToTraining) return null;
    return {
      kind: "mining", severity: "improve", amount: 0,
      message: "Mining is running and holding on to its compute. The game only gives training the CU that mining and services leave free, so the real training time can be much longer than shown here. Pause mining (or let it yield compute) while you train.",
    };
  }

  function diagnose(inventory, request, result) {
    return [miningFinding(inventory), spareGpuFinding(inventory), ...bottlenecks(inventory, request, result)].filter(Boolean);
  }

  function bottlenecks(inventory, request, result) {
    const data = dataFindings(inventory, request, result);
    if (data.some((f) => f.severity === "blocker")) return data;
    const vram = vramFinding(inventory, request);
    if (vram) return [vram, ...data];
    return [stabilityFinding(inventory, request, result), ...data, computeFinding(inventory, result)].filter(Boolean);
  }

  ns.diagnosis = { diagnose };
  if (typeof module !== "undefined") module.exports = ns.diagnosis;
})(globalThis);
