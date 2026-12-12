(function (root) {
  const ns = (root.AISS = root.AISS || {});
  const load = (key, file) => root.AISS[key] || (typeof require !== "undefined" && require(file));
  const formulas = load("formulas", "./game-formulas.js");
  const optimizer = load("optimizer", "./optimizer.js");
  const modelTypes = load("modelTypes", "./model-types.js");
  const sizing = load("modelSizing", "./model-sizing.js");
  const aiLab = load("aiLab", "./ai-lab.js");

  const fmt = (v, digits = 0) => Number(v).toLocaleString("en-US", { maximumFractionDigits: digits, minimumFractionDigits: digits });
  const pct = (v) => `${fmt(v * 100, 1)}%`;
  const GAME_HOURS_PER_SECOND = 120 / 3600;
  const OVERFIT_TARGET = 0.15;
  const LONG_RUN_SECONDS = 600;

  const domainLabel = (type) => modelTypes.DOMAIN_LABELS[modelTypes.get(type).domain];

  function lightest(request) {
    const parameters = aiLab.labValues(request.type, Object.fromEntries(aiLab.sliders(request.type).map((p) => [p.name, p.name === "Synapse Pruning" ? p.max : p.min])));
    return parameters;
  }

  function largestFittingSize(inventory, request, result) {
    const settings = result.nearest.settings;
    let lo = 0.03;
    let hi = Math.max(0.03, settings.shape.paramsB);
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      const shape = sizing.balancedArchitecture(request.type, mid);
      const p = optimizer.evaluate(inventory, request, { ...settings, shape, parameters: lightest(request) });
      if (p.HasEnoughVram) lo = mid; else hi = mid;
    }
    return lo;
  }

  function vramFinding(inventory, request, result) {
    const hw = result.hardware;
    const p = result.nearest.projection;
    const fits = largestFittingSize(inventory, request, result);
    const size = request.targetParamsB > 0 ? `A ${fmt(request.targetParamsB, 1)}B model` : "Even the smallest model";
    return {
      kind: "vram", severity: "blocker",
      message: `${size} needs at least ${fmt(p.RequiredVramGb, 1)} GB of VRAM, but the AI Lab only gets ${fmt(hw.vramGb, 1)} GB. ${fits > 0.05 ? `The largest size that fits today is about ${fmt(fits, 1)}B.` : "Add GPUs or free some from services and mining."}`,
    };
  }

  function failureFinding(result) {
    const p = result.nearest.projection;
    return {
      kind: "failure", severity: "blocker",
      message: `Every setting the AI Lab allows has at least ${pct(p.FailureChance)} failure chance, above your ${pct(result.maxFailure)} limit. Raise the limit under Advanced, or pick a smaller model.`,
    };
  }

  function extraSilverForOverfit(inventory, request, settings) {
    for (let extra = 8; extra <= 1 << 16; extra *= 2) {
      const data = { ...settings.data, silverMb: settings.data.silverMb + extra };
      if (optimizer.evaluate(inventory, request, { ...settings, data }).OverfitRisk <= OVERFIT_TARGET) return extra;
    }
    return null;
  }

  function overfitFinding(inventory, request, result) {
    const p = result.projection;
    if (p.OverfitRisk <= OVERFIT_TARGET) return null;
    const extra = extraSilverForOverfit(inventory, request, result.settings);
    const label = domainLabel(request.type);
    return {
      kind: "data", severity: "improve",
      message: extra
        ? `Overfit risk is ${pct(p.OverfitRisk)}. About ${fmt(extra)} MB more Silver ${label} data would bring it under 15%.`
        : `Overfit risk is ${pct(p.OverfitRisk)}: this size needs far more ${label} data than you have.`,
    };
  }

  function tierFinding(inventory, request, result) {
    const d = result.data;
    const unused = ["bronzeMb", "silverMb", "goldMb"].filter((t) => d.available && d.available[t] > 0 && d.tierPct[t] < 100);
    if (!unused.length) return null;
    const full = { ...d, ...Object.fromEntries(unused.map((t) => [t, d.available[t]])) };
    const gain = optimizer.evaluate(inventory, request, { ...result.settings, data: full }).TotalIpGain / (result.projection.TotalIpGain / formulas.PRECISION[result.precision].ip) - 1;
    if (!(gain > 0.01)) return null;
    const names = unused.map((t) => t.replace("Mb", "")).join(" and ");
    return { kind: "quality", severity: "improve", message: `You're using only part of your ${names} data. Setting those sliders to 100% in the AI Lab would add about ${pct(gain)} IP.` };
  }

  function refineFinding(inventory, request, result) {
    const d = result.data;
    const total = d.bronzeMb + d.silverMb + d.goldMb;
    if (d.bronzeMb <= 0 || formulas.averagePotency(d.bronzeMb, d.silverMb, d.goldMb) >= 300) return null;
    const refined = { ...d, bronzeMb: 0, silverMb: d.silverMb + d.bronzeMb };
    const base = optimizer.evaluate(inventory, request, result.settings).TotalIpGain;
    const gain = optimizer.evaluate(inventory, request, { ...result.settings, data: refined }).TotalIpGain / base - 1;
    if (!(gain > 0.01)) return null;
    return {
      kind: "quality", severity: "improve",
      message: `${fmt((d.bronzeMb / total) * 100)}% of this data is still Bronze. Refining ${fmt(d.bronzeMb, 1)} MB to Silver would raise IP by about ${pct(gain)}.`,
    };
  }

  function computeFinding(result) {
    const t = result.projection.EstimatedSeconds;
    if (t <= LONG_RUN_SECONDS) return null;
    return { kind: "compute", severity: "improve", message: `This run takes about ${fmt(t * GAME_HOURS_PER_SECOND, 1)} in-game hours. More GPUs for the AI Lab shorten it.` };
  }

  function spareGpuFinding(inventory) {
    const spare = inventory.spareGpus;
    if (!spare || spare.count === 0) return null;
    return {
      kind: "spare-gpus", severity: "improve",
      message: `${spare.count} GPU${spare.count === 1 ? " isn't" : "s aren't"} mounted in a rack (${fmt(spare.cu)} CU, ${fmt(spare.vramGb)} GB VRAM), so training can't use ${spare.count === 1 ? "it" : "them"}.`,
    };
  }

  function blockerFinding(inventory, request, result) {
    if (result.blocker === "no-data") {
      return { kind: "data", severity: "blocker", message: `No ${domainLabel(request.type)} data yet. Collect some before training this model type.` };
    }
    if (result.blocker === "vram") return vramFinding(inventory, request, result);
    if (result.blocker === "failure") return failureFinding(result);
    return null;
  }

  function diagnose(inventory, request, result) {
    if (result.locked) return [];
    if (!result.feasible) return [blockerFinding(inventory, request, result), spareGpuFinding(inventory)].filter(Boolean);
    return [overfitFinding(inventory, request, result), tierFinding(inventory, request, result), refineFinding(inventory, request, result), computeFinding(result), spareGpuFinding(inventory)].filter(Boolean);
  }

  ns.diagnosis = { diagnose };
  if (typeof module !== "undefined") module.exports = ns.diagnosis;
})(globalThis);
