(function (root) {
  const ns = (root.AISS = root.AISS || {});
  const load = (key, file) => root.AISS[key] || (typeof require !== "undefined" && require(file));
  const formulas = load("formulas", "./game-formulas.js");
  const rf = load("resourceFactor", "./resource-factor.js");
  const calibration = load("calibration", "./calibration.js");
  const sizing = load("modelSizing", "./model-sizing.js");
  const modelTypes = load("modelTypes", "./model-types.js");
  const architectures = load("architectures", "./architectures.js");

  const EPOCHS = [1, 2, 3, 5, 8, 10, 15, 20, 30, 50, 75, 100];
  const BATCHES = [8, 16, 32, 64, 128, 256, 512, 1024];
  const INTERCONNECT = 0.9;
  const DEFAULT_MAX_FAILURE = 0.05;
  const PRECISION_ORDER = ["Float16", "EightBit", "FourBit"];

  function precisionOptions(inventory, request, baseIpGain, trainingVramGb) {
    return PRECISION_ORDER.map((precision) => {
      const serving = formulas.deploymentResources(request.targetParamsB, precision);
      const leftGb = inventory.totalVramGb - serving.vramGb;
      return { precision, ...serving, ipGain: baseIpGain * formulas.PRECISION[precision].ip, leftGb, fits: leftGb >= 0, keepsTraining: leftGb >= trainingVramGb };
    });
  }

  function bestPrecision(options) {
    return (options.find((o) => o.keepsTraining) || options.find((o) => o.fits) || options[options.length - 1]).precision;
  }

  function withPrecision(projection, from, to) {
    const r = formulas.PRECISION[to].ip / formulas.PRECISION[from].ip;
    return { ...projection, BaseIpGain: projection.BaseIpGain * r, TotalIpGain: projection.TotalIpGain * r };
  }

  function finish(result, inventory, request, rawRequest) {
    const base = result.projection.TotalIpGain / formulas.PRECISION[request.precision].ip;
    const options = precisionOptions(inventory, request, base, result.projection.RequiredVramGb);
    const precision = formulas.PRECISION[rawRequest.precision] ? request.precision : bestPrecision(options);
    const swap = (c) => ({ ...c, projection: withPrecision(c.projection, request.precision, precision) });
    return {
      ...result, precision, precisionOptions: options,
      projection: withPrecision(result.projection, request.precision, precision),
      alternatives: result.alternatives.map(swap),
      serving: formulas.deploymentResources(request.targetParamsB, precision),
    };
  }

  function precisionOf(request, inventory) {
    if (formulas.PRECISION[request.precision]) return request.precision;
    return PRECISION_ORDER.find((p) => formulas.deploymentResources(request.targetParamsB, p).vramGb <= inventory.totalVramGb) || "FourBit";
  }

  const dataFor = (inventory, type) => modelTypes.usableData(inventory.datasets, type);

  function architectureOptions(inventory, request) {
    const forced = architectures.byId(request.architectureId);
    if (forced && forced.type === request.type) return [forced];
    return architectures.available(request.type, inventory.research);
  }

  const defaultArchitecture = (inventory, request) => architectureOptions(inventory, request)[0] || architectures.NEUTRAL;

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
    const shaped = architectures.applyTo(formulas.project(input), settings.architecture || defaultArchitecture(inventory, request), inventory.totalVramGb);
    const projection = calibration.apply(shaped, tuning, request.type, inventory.totalVramGb);
    const ip = formulas.PRECISION[precisionOf(request, inventory)].ip;
    return { ...projection, BaseIpGain: projection.BaseIpGain * ip, TotalIpGain: projection.TotalIpGain * ip, input };
  }

  const score = (p) => p.TotalIpGain * p.QualityMultiplier;
  const better = (a, b) => score(a.projection) - score(b.projection) || b.projection.EstimatedSeconds - a.projection.EstimatedSeconds;

  function candidates(inventory, request, architecture) {
    const data = dataFor(inventory, request.type);
    const potency = formulas.averagePotency(data.bronzeMb, data.silverMb, data.goldMb);
    const out = [];
    for (const parameters of rf.parameterOptions(request.type, baseParameters(inventory, request.type))) {
      for (const batchSize of BATCHES) {
        const learningRate = formulas.bestLearningRate(batchSize, potency, inventory.cooling.quality, inventory.cooling.stabilityBonus);
        for (const epochs of EPOCHS) out.push({ epochs, batchSize, learningRate, parameters, data, architecture });
      }
    }
    return out;
  }

  function recommend(inventory, rawRequest) {
    const request = { ...rawRequest, precision: precisionOf(rawRequest, inventory) };
    const maxFailure = request.maxFailure ?? DEFAULT_MAX_FAILURE;
    const cal = calibration.fromLastRun(inventory.lastRun, inventory);
    const options = architectureOptions(inventory, request);
    const locked = options.length === 0;
    const evaluated = (locked ? [architectures.NEUTRAL] : options).flatMap((a) => candidates(inventory, request, a)).map((settings) => ({ settings, projection: evaluate(inventory, request, settings, cal) }));
    const ok = evaluated.filter((c) => c.projection.HasEnoughVram && c.projection.HasEnoughData && c.projection.FailureChance <= maxFailure);
    const design = {
      architecture: sizing.balancedArchitecture(request.type, request.targetParamsB),
      precision: request.precision,
      precisionAuto: !formulas.PRECISION[rawRequest.precision],
      architectureAuto: !architectures.byId(rawRequest.architectureId),
      locked,
      serving: formulas.deploymentResources(request.targetParamsB, request.precision),
    };
    if (ok.length === 0 || locked) {
      const fallback = evaluated.reduce((a, b) => (b.projection.FailureChance + b.projection.VramPressure < a.projection.FailureChance + a.projection.VramPressure ? b : a));
      return finish({ feasible: false, settings: fallback.settings, projection: fallback.projection, architectureChoice: fallback.settings.architecture, alternatives: [], ...design }, inventory, request, rawRequest);
    }
    ok.sort((a, b) => better(b, a));
    return finish({ feasible: true, settings: ok[0].settings, projection: ok[0].projection, architectureChoice: ok[0].settings.architecture, alternatives: ok.slice(1, 4), ...design }, inventory, request, rawRequest);
  }

  ns.optimizer = { recommend, evaluate, score, dataFor };
  if (typeof module !== "undefined") module.exports = ns.optimizer;
})(globalThis);
