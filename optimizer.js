(function (root) {
  const ns = (root.AISS = root.AISS || {});
  const load = (key, file) => root.AISS[key] || (typeof require !== "undefined" && require(file));
  const formulas = load("formulas", "./game-formulas.js");
  const rf = load("resourceFactor", "./resource-factor.js");
  const calibration = load("calibration", "./calibration.js");
  const sizing = load("modelSizing", "./model-sizing.js");

  const DOMAIN_BY_TYPE = { Vision: "vision", Speech: "speech", LLM: "text" };
  const EPOCHS = [1, 2, 3, 5, 8, 10, 15, 20, 30, 50, 75, 100];
  const BATCHES = [8, 16, 32, 64, 128, 256, 512, 1024];
  const INTERCONNECT = 0.9;
  const DEFAULT_MAX_FAILURE = 0.05;
  const DEFAULT_PRECISION = "Float16";

  const precisionOf = (request) => (formulas.PRECISION[request.precision] ? request.precision : DEFAULT_PRECISION);

  function dataFor(inventory, type) {
    const domain = DOMAIN_BY_TYPE[type];
    if (!domain) throw new Error(`unsupported type: ${type}`);
    return inventory.datasets[domain] || { bronzeMb: 0, silverMb: 0, goldMb: 0 };
  }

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
      resourceFactor: rf.resourceFactor(request.type, settings.parameters), domainType: formulas.DOMAIN_TYPES[request.type],
      coolingQuality: inventory.cooling.quality, stabilityBonus: inventory.cooling.stabilityBonus,
      optimizerEfficiency: research.optimizerEfficiency, optimizerStability: research.optimizerStability,
      regularization: settings.parameters.Regularization ?? 0.15, validationSplit: settings.parameters["Validation Split"] ?? 0.1,
    };
    const projection = calibration.apply(formulas.project(input), tuning, request.type, inventory.totalVramGb);
    const ip = formulas.PRECISION[precisionOf(request)].ip;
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

  function recommend(inventory, request) {
    const maxFailure = request.maxFailure ?? DEFAULT_MAX_FAILURE;
    const cal = calibration.fromLastRun(inventory.lastRun, inventory);
    const evaluated = candidates(inventory, request).map((settings) => ({ settings, projection: evaluate(inventory, request, settings, cal) }));
    const ok = evaluated.filter((c) => c.projection.HasEnoughVram && c.projection.HasEnoughData && c.projection.FailureChance <= maxFailure);
    const design = {
      architecture: sizing.balancedArchitecture(request.type, request.targetParamsB),
      precision: precisionOf(request),
      serving: formulas.deploymentResources(request.targetParamsB, precisionOf(request)),
    };
    if (ok.length === 0) {
      const fallback = evaluated.reduce((a, b) => (b.projection.FailureChance + b.projection.VramPressure < a.projection.FailureChance + a.projection.VramPressure ? b : a));
      return { feasible: false, settings: fallback.settings, projection: fallback.projection, alternatives: [], ...design };
    }
    ok.sort((a, b) => better(b, a));
    return { feasible: true, settings: ok[0].settings, projection: ok[0].projection, alternatives: ok.slice(1, 4), ...design };
  }

  ns.optimizer = { recommend, evaluate, score, DOMAIN_BY_TYPE };
  if (typeof module !== "undefined") module.exports = ns.optimizer;
})(globalThis);
