(function (root) {
  const ns = (root.AISS = root.AISS || {});
  const formulas = root.AISS.formulas || (typeof require !== "undefined" && require("./game-formulas.js"));
  const rf = root.AISS.resourceFactor || (typeof require !== "undefined" && require("./resource-factor.js"));
  const architectures = root.AISS.architectures || require("./architectures.js");
  const { vramPenalty } = architectures;
  const research = root.AISS.research || require("./research.js");
  const modelTypes = root.AISS.modelTypes || (typeof require !== "undefined" && require("./model-types.js"));

  const SCALED_FIELDS = ["RequiredVramGb", "EstimatedSeconds", "TotalIpGain", "QualityMultiplier", "FinalLossEstimate"];
  const NEUTRAL = { type: null, optimizerEfficiency: 1, optimizerStability: 1, ratios: {}, source: "none" };
  const finite = (v) => Number.isFinite(v) && v > 0;

  function gpusUsed(allocatedCu, inventory) {
    const gpus = inventory.gpus || [];
    const cuPerGpu = gpus.length ? inventory.installed.cu / gpus.length : allocatedCu;
    return Math.max(1, Math.min(gpus.length || 1, Math.round(allocatedCu / Math.max(0.001, cuPerGpu))));
  }

  function lastRunInput(lastRun, inventory) {
    const p = lastRun.projection;
    return {
      ...formulas.tuningProfile(lastRun.type),
      bronzeMb: p.BronzeMb, silverMb: p.SilverMb, goldMb: p.GoldMb, epochs: p.Epochs, batchSize: p.BatchSize,
      learningRate: p.LearningRateFactor, modelParamsB: p.ModelSizeB, allocatedCu: p.AllocatedCu,
      gpuCount: gpusUsed(p.AllocatedCu, inventory), interconnectEfficiency: research.multiGpuEfficiency(inventory.research),
      totalVramGb: p.VramPressure > 0 ? p.RequiredVramGb / p.VramPressure : inventory.totalVramGb,
      resourceFactor: rf.resourceFactor(lastRun.type, lastRun.parameters),
      domainType: (modelTypes.TYPES[lastRun.type] || modelTypes.TYPES.LLM).trainingDomain,
      regularization: lastRun.parameters.Regularization ?? 0.15,
      validationSplit: lastRun.parameters["Validation Split"] ?? 0.1,
    };
  }

  function fromLastRun(lastRun, inventory) {
    if (!lastRun || !lastRun.projection || !finite(lastRun.projection.TotalIpGain)) return NEUTRAL;
    const game = lastRun.projection;
    const input = lastRunInput(lastRun, inventory);
    const core = formulas.projectRaw(input);
    const optimizerEfficiency = finite(core.ExtractionFactor) ? game.ExtractionFactor / core.ExtractionFactor : 1;
    const optimizerStability = finite(game.InstabilityRisk) && finite(core.InstabilityRisk) ? core.InstabilityRisk / game.InstabilityRisk : 1;
    const tuned = formulas.projectRaw({ ...input, optimizerEfficiency: input.optimizerEfficiency * optimizerEfficiency, optimizerStability: input.optimizerStability * optimizerStability });
    const ratios = {};
    for (const f of SCALED_FIELDS) ratios[f] = finite(tuned[f]) && finite(game[f]) ? game[f] / tuned[f] : 1;
    ratios.TotalIpGain /= (formulas.PRECISION[lastRun.precision] || formulas.PRECISION.Float16).ip;
    const arch = architectures.multipliers(architectures.byId(lastRun.architecture) || architectures.NEUTRAL);
    ratios.TotalIpGain /= arch.ip;
    ratios.QualityMultiplier /= arch.ip;
    ratios.FinalLossEstimate *= Math.sqrt(arch.ip);
    ratios.EstimatedSeconds /= arch.time;
    ratios.RequiredVramGb /= arch.vram;
    const mods = research.modifiers(lastRun.type, inventory.research, lastRun.architecture);
    ratios.TotalIpGain /= mods.ip;
    ratios.QualityMultiplier /= mods.ip;
    ratios.FinalLossEstimate *= Math.sqrt(mods.ip);
    ratios.EstimatedSeconds /= mods.time;
    ratios.RequiredVramGb /= mods.vram;
    return { type: lastRun.type, optimizerEfficiency, optimizerStability, ratios, source: "last-run" };
  }


  function apply(projection, calibration, type, totalVramGb) {
    if (calibration.type !== type) return { ...projection, calibrated: false };
    const out = { ...projection, calibrated: true };
    for (const [f, r] of Object.entries(calibration.ratios)) out[f] = projection[f] * r;
    out.VramPressure = totalVramGb > 0 ? Math.min(1, out.RequiredVramGb / totalVramGb) : 1;
    out.HasEnoughVram = totalVramGb >= out.RequiredVramGb;
    out.FailureChance = Math.min(1, Math.max(0, projection.FailureChance - vramPenalty(projection.VramPressure) + vramPenalty(out.VramPressure) + (calibration.failureDelta || 0)));
    return out;
  }

  function fromForecast(type, raw, game) {
    const ratio = (g, r) => (finite(g) && finite(r) ? g / r : 1);
    const vramRatio = ratio(game.vramGb, raw.RequiredVramGb);
    const pressure = Math.min(1, raw.VramPressure * vramRatio);
    const expectedFailure = raw.FailureChance - vramPenalty(raw.VramPressure) + vramPenalty(pressure);
    return {
      type, optimizerEfficiency: 1, optimizerStability: 1, source: "game-forecast",
      ratios: {
        RequiredVramGb: vramRatio,
        EstimatedSeconds: ratio(game.seconds, raw.EstimatedSeconds),
        TotalIpGain: ratio(game.ip, raw.TotalIpGain),
      },
      failureDelta: Number.isFinite(game.failure) ? game.failure - expectedFailure : 0,
    };
  }

  function forType(inventory, type) {
    const manual = inventory.forecastCalibration && inventory.forecastCalibration[type];
    return manual || fromLastRun(inventory.lastRun, inventory);
  }

  ns.calibration = { fromLastRun, fromForecast, forType, apply, gpusUsed, NEUTRAL };
  if (typeof module !== "undefined") module.exports = ns.calibration;
})(globalThis);
