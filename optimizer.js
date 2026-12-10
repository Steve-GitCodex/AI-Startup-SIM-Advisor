(function (root) {
  const ns = (root.AISS = root.AISS || {});
  const load = (key, file) => root.AISS[key] || (typeof require !== "undefined" && require(file));
  const formulas = load("formulas", "./game-formulas.js");
  const rf = load("resourceFactor", "./resource-factor.js");
  const calibration = load("calibration", "./calibration.js");
  const sizing = load("modelSizing", "./model-sizing.js");
  const modelTypes = load("modelTypes", "./model-types.js");

  const EPOCHS = [1, 2, 3, 5, 8, 10, 15, 20, 30, 50, 75, 100];
  const BATCHES = [8, 16, 32, 64, 128, 256, 512, 1024];
  const INTERCONNECT = 0.9;
  const DEFAULT_MAX_FAILURE = 0.05;
  const PRECISION_ORDER = ["Float16", "EightBit", "FourBit"];

  function precisionOptions(inventory, request, baseIpGain) {
    return PRECISION_ORDER.map((precision) => {
      const serving = formulas.deploymentResources(request.targetParamsB, precision);
      return { precision, ...serving, ipGain: baseIpGain * formulas.PRECISION[precision].ip, fits: serving.vramGb <= inventory.totalVramGb };
    });
  }

  function precisionOf(request, inventory) {
    if (formulas.PRECISION[request.precision]) return request.precision;
    return PRECISION_ORDER.find((p) => formulas.deploymentResources(request.targetParamsB, p).vramGb <= inventory.totalVramGb) || "FourBit";
  }

  const dataFor = (inventory, type) => modelTypes.usableData(inventory.datasets, type);

  function baseParameters(inventory, type) {
    return inventory.lastRun && inventory.lastRun.type === type ? { ...inventory.lastRun.parameters } : {};
  }

  function evaluate(inventory, request, settings, cal) {
    const data = settings.data || dataFor(inventory, request.type);
    const tuning = cal || calibration.fromLastRun(inventory.lastRun, inventory);
    const research = tuning.type === request.type ? tuning : calibration.NEUTRAL;
    const input = {
      ...data, epochs: settings.epochs, batchSize: settings.batchSize, learningRate: settings.learningRate,
      modelParamsB: request.targetParamsB, allocatedCu: inventory.totalCu, totalVramGb: inventory.totalVramGb,
      gpuCount: Math.max(1, inventory.gpus.length), interconnectEfficiency: INTERCONNECT,
      resourceFactor: rf.resourceFactor(request.type, settings.parameters), domainType: modelTypes.get(request.type).trainingDomain,
      coolingQuality: inventory.cooling.quality, stabilityBonus: inventory.cooling.stabilityBonus,
      optimizerEfficiency: research.optimizerEfficiency, optimizerStability: research.optimizerStability,
      regularization: settings.parameters.Regularization ?? 0.15, validationSplit: settings.parameters["Validation Split"] ?? 0.1,
    };
    const projection = calibration.apply(formulas.project(input), tuning, request.type, inventory.totalVramGb);
    const ip = formulas.PRECISION[precisionOf(request, inventory)].ip;
    return { ...projection, BaseIpGain: projection.BaseIpGain * ip, TotalIpGain: projection.TotalIpGain * ip, input };
  }

  const score = (p) => p.TotalIpGain * p.QualityMultiplier;
  const better = (a, b) => score(a.projection) - score(b.projection) || b.projection.EstimatedSeconds - a.projection.EstimatedSeconds;

  function candidates(inventory, request) {
    const data = dataFor(inventory, request.type);
    const potency = formulas.averagePotency(data.bronzeMb, data.silverMb, data.goldMb);
    const out = [];
    for (const parameters of rf.parameterOptions(request.type, baseParameters(inventory, request.type))) {
      for (const batchSize of BATCHES) {
        const learningRate = formulas.bestLearningRate(batchSize, potency, inventory.cooling.quality, inventory.cooling.stabilityBonus);
        for (const epochs of EPOCHS) out.push({ epochs, batchSize, learningRate, parameters, data });
      }
    }
    return out;
  }

  function recommend(inventory, rawRequest) {
    const request = { ...rawRequest, precision: precisionOf(rawRequest, inventory) };
    const maxFailure = request.maxFailure ?? DEFAULT_MAX_FAILURE;
    const cal = calibration.fromLastRun(inventory.lastRun, inventory);
    const evaluated = candidates(inventory, request).map((settings) => ({ settings, projection: evaluate(inventory, request, settings, cal) }));
    const ok = evaluated.filter((c) => c.projection.HasEnoughVram && c.projection.HasEnoughData && c.projection.FailureChance <= maxFailure);
    const design = {
      architecture: sizing.balancedArchitecture(request.type, request.targetParamsB),
      precision: request.precision,
      precisionAuto: !formulas.PRECISION[rawRequest.precision],
      serving: formulas.deploymentResources(request.targetParamsB, request.precision),
    };
    if (ok.length === 0) {
      const fallback = evaluated.reduce((a, b) => (b.projection.FailureChance + b.projection.VramPressure < a.projection.FailureChance + a.projection.VramPressure ? b : a));
      const options = precisionOptions(inventory, request, fallback.projection.TotalIpGain / formulas.PRECISION[request.precision].ip);
      return { feasible: false, settings: fallback.settings, projection: fallback.projection, alternatives: [], precisionOptions: options, ...design };
    }
    ok.sort((a, b) => better(b, a));
    const options = precisionOptions(inventory, request, ok[0].projection.TotalIpGain / formulas.PRECISION[request.precision].ip);
    return { feasible: true, settings: ok[0].settings, projection: ok[0].projection, alternatives: ok.slice(1, 4), precisionOptions: options, ...design };
  }

  ns.optimizer = { recommend, evaluate, score, dataFor };
  if (typeof module !== "undefined") module.exports = ns.optimizer;
})(globalThis);
