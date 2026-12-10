(function (root) {
  const ns = (root.AISS = root.AISS || {});
  const formulas = root.AISS.formulas || (typeof require !== "undefined" && require("./game-formulas.js"));
  const rf = root.AISS.resourceFactor || (typeof require !== "undefined" && require("./resource-factor.js"));
  const modelTypes = root.AISS.modelTypes || (typeof require !== "undefined" && require("./model-types.js"));

  const SCALED_FIELDS = ["RequiredVramGb", "EstimatedSeconds", "TotalIpGain", "QualityMultiplier", "FinalLossEstimate"];
  const NEUTRAL = { type: null, optimizerEfficiency: 1, optimizerStability: 1, ratios: {}, source: "none" };
  const finite = (v) => Number.isFinite(v) && v > 0;

  function lastRunInput(lastRun, inventory) {
    const p = lastRun.projection;
    return {
      bronzeMb: p.BronzeMb, silverMb: p.SilverMb, goldMb: p.GoldMb, epochs: p.Epochs, batchSize: p.BatchSize,
      learningRate: p.LearningRateFactor, modelParamsB: p.ModelSizeB, allocatedCu: p.AllocatedCu,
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
    const tuned = formulas.projectRaw({ ...input, optimizerEfficiency, optimizerStability });
    const ratios = {};
    for (const f of SCALED_FIELDS) ratios[f] = finite(tuned[f]) && finite(game[f]) ? game[f] / tuned[f] : 1;
    ratios.TotalIpGain /= (formulas.PRECISION[lastRun.precision] || formulas.PRECISION.Float16).ip;
    return { type: lastRun.type, optimizerEfficiency, optimizerStability, ratios, source: "last-run" };
  }

  const vramPenalty = (pressure) => 1.25 * Math.max(0, pressure - 0.88);

  function apply(projection, calibration, type, totalVramGb) {
    if (calibration.type !== type) return { ...projection, calibrated: false };
    const out = { ...projection, calibrated: true };
    for (const [f, r] of Object.entries(calibration.ratios)) out[f] = projection[f] * r;
    out.VramPressure = totalVramGb > 0 ? Math.min(1, out.RequiredVramGb / totalVramGb) : 1;
    out.HasEnoughVram = totalVramGb >= out.RequiredVramGb;
    out.FailureChance = Math.min(1, Math.max(0, projection.FailureChance - vramPenalty(projection.VramPressure) + vramPenalty(out.VramPressure)));
    return out;
  }

  ns.calibration = { fromLastRun, apply, NEUTRAL };
  if (typeof module !== "undefined") module.exports = ns.calibration;
})(globalThis);
