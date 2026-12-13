(function (root) {
  const ns = (root.AISS = root.AISS || {});
  const load = (key, file) => root.AISS[key] || (typeof require !== "undefined" && require(file));
  const formulas = load("formulas", "./game-formulas.js");
  const rf = load("resourceFactor", "./resource-factor.js");
  const sizing = load("modelSizing", "./model-sizing.js");
  const researchEffects = load("research", "./research.js");
  const modelTypes = load("modelTypes", "./model-types.js");
  const architectures = load("architectures", "./architectures.js");
  const aiLab = load("aiLab", "./ai-lab.js");
  const labInputs = load("labInputs", "./lab-inputs.js");
  const edgeOption = load("edge", "./edge.js");

  const DEFAULT_MAX_FAILURE = 0.05;
  const PRECISION_ORDER = ["Float16", "EightBit", "FourBit"];
  const AUTO_SIZES = [0.3, 1, 3, 7, 13, 30, 70, 130, 300, 700, 2000];

  function precisionOptions(inventory, paramsB, baseIpGain, trainingVramGb) {
    return PRECISION_ORDER.map((precision) => {
      const serving = formulas.deploymentResources(paramsB, precision);
      const leftGb = inventory.totalVramGb - serving.vramGb;
      return { precision, ...serving, ipGain: baseIpGain * formulas.PRECISION[precision].ip, leftGb, fits: leftGb >= 0, keepsTraining: leftGb >= trainingVramGb };
    });
  }

  const NOT_DEPLOYED = "IpOnly";

  function choosePrecision(requested) {
    if (formulas.PRECISION[requested]) return requested;
    return requested === NOT_DEPLOYED ? "Float16" : "FourBit";
  }

  function withPrecision(p, precision) {
    const ip = formulas.PRECISION[precision].ip;
    return { ...p, BaseIpGain: p.BaseIpGain * ip, TotalIpGain: p.TotalIpGain * ip };
  }

  function architectureOptions(inventory, request) {
    const forced = architectures.byId(request.architectureId);
    if (forced && forced.type === request.type) return [forced];
    return architectures.available(request.type, inventory.research);
  }

  function trainingModifiers(inventory, request, architectureId) {
    const typeMods = researchEffects.modifiers(request.type, inventory.research, architectureId);
    return request.edge ? edgeOption.combine(typeMods, edgeOption.trainingModifiers(inventory.research)) : typeMods;
  }

  function limitsFor(inventory, request, architecture) {
    const hardwareVram = Math.floor(inventory.installed ? inventory.installed.vramGb : inventory.totalVramGb);
    const researchVram = trainingModifiers(inventory, request, architecture.id).vram;
    return aiLab.sliderLimits(request.type, hardwareVram, architectures.multipliers(architecture).vram, researchVram);
  }

  function evaluate(inventory, request, settings) {
    const hw = settings.hardware || labInputs.trainingHardware(inventory, request);
    const data = settings.data || labInputs.trainingData(inventory, request.type);
    const p = settings.parameters;
    const shape = settings.shape;
    const input = {
      ...formulas.tuningProfile(request.type), labSteps: true, domainType: modelTypes.get(request.type).trainingDomain,
      bronzeMb: data.bronzeMb, silverMb: data.silverMb, goldMb: data.goldMb,
      epochs: p.Epochs, batchSize: p["Batch Size"], learningRate: p["Learning Rate"],
      regularization: p.Regularization, validationSplit: p["Validation Split"],
      resourceFactor: rf.resourceFactor(request.type, p), modelParamsB: shape.paramsB,
      allocatedCu: hw.cu, totalVramGb: hw.vramGb, gpuCount: hw.gpuCount,
      interconnectEfficiency: researchEffects.multiGpuEfficiency(inventory.research),
      coolingQuality: inventory.cooling.quality, stabilityBonus: inventory.cooling.stabilityBonus,
    };
    const arch = architectures.withShape(settings.architecture, architectures.shapeMultipliers(shape.depthPercent, shape.widthPercent));
    const designed = architectures.applyTo(formulas.project(input), arch, hw.vramGb);
    return researchEffects.applyResearch(designed, trainingModifiers(inventory, request, settings.architecture.id), hw.vramGb);
  }

  const score = (p) => p.TotalIpGain * p.QualityMultiplier;
  const NEAR_TIE = 0.02;
  function better(a, b) {
    const sa = score(a.deployed || a.projection);
    const sb = score(b.deployed || b.projection);
    if (Math.abs(sa - sb) > NEAR_TIE * Math.max(sa, sb)) return sb - sa;
    return a.projection.EstimatedSeconds - b.projection.EstimatedSeconds || a.projection.RequiredVramGb - b.projection.RequiredVramGb;
  }

  function bestPerArchitecture(sorted, inventory, request) {
    const seen = new Map();
    for (const c of sorted) if (!seen.has(c.settings.architecture.id)) seen.set(c.settings.architecture.id, priced(c, inventory, request));
    return [...seen.values()];
  }

  function bestPerDataset(sorted, inventory, request) {
    const seen = new Map();
    for (const c of sorted) if (!seen.has(c.settings.data.profileId)) seen.set(c.settings.data.profileId, priced(c, inventory, request));
    return [...seen.values()];
  }
  const keyOf = (c) => `${c.settings.architecture.id}:${c.settings.shape.paramsB}`;

  function shapesFor(request, limits, maxParamsB) {
    const caps = { depthMax: limits.depthMax, widthMax: limits.widthMax };
    if (request.targetParamsB > 0) return [sizing.balancedArchitecture(request.type, Math.min(request.targetParamsB, maxParamsB), caps)];
    const largest = Math.min(sizing.largestParamsB(request.type, caps), maxParamsB);
    return AUTO_SIZES.filter((s) => s < largest).concat(largest).map((s) => sizing.balancedArchitecture(request.type, s, caps));
  }

  function search(inventory, request, architecture, hardware, data) {
    const limits = limitsFor(inventory, request, architecture);
    const grid = aiLab.searchGrid(request.type, limits.maxima);
    const maxParamsB = request.edge ? edgeOption.paramCapB(inventory.research) : Infinity;
    const out = [];
    for (const shape of shapesFor(request, limits, maxParamsB)) {
      for (const parameters of grid) {
        const settings = { architecture, shape, parameters, hardware, data };
        out.push({ settings, limits, projection: evaluate(inventory, request, settings) });
      }
    }
    return out;
  }

  const REFINE_POINTS = 4;
  const REFINE_ROUNDS = 2;

  function refinedSizes(best, coarse) {
    const below = coarse.filter((c) => c < best).pop() ?? best / 3;
    const above = coarse.find((c) => c > best);
    const out = [];
    for (const [lo, hi] of [[below, best], [best, above]]) {
      if (!(hi > lo)) continue;
      for (let i = 1; i <= REFINE_POINTS; i++) out.push(Math.round(lo * (hi / lo) ** (i / (REFINE_POINTS + 1)) * 10) / 10);
    }
    return [...new Set(out)].filter((s) => s !== best);
  }

  function refineAroundBest(inventory, request, options, hardware, choices, best, tried) {
    const coarse = [...new Set(tried.concat(best))].sort((a, b) => a - b);
    return refinedSizes(best, coarse).filter((size) => !tried.includes(size)).flatMap((size) => choices.flatMap((d) => options.flatMap((a) => search(inventory, { ...request, targetParamsB: size }, a, hardware, d))));
  }

  const feasibleUnder = (maxFailure) => (c) => c.projection.HasEnoughVram && c.projection.HasEnoughData && c.projection.FailureChance <= maxFailure;

  function blockerOf(candidates, maxFailure, data) {
    if (data.bronzeMb + data.silverMb + data.goldMb <= 0.001) return "no-data";
    if (!candidates.some((c) => c.projection.HasEnoughVram)) return "vram";
    return "failure";
  }

  function bestPerShape(sorted, best) {
    const seen = new Set([keyOf(best)]);
    const out = [];
    for (const c of sorted) {
      if (seen.has(keyOf(c))) continue;
      seen.add(keyOf(c));
      out.push(c);
    }
    return out;
  }

  function priced(c, inventory, request) {
    const p = c.projection;
    const options = precisionOptions(inventory, c.settings.shape.paramsB, p.TotalIpGain, p.RequiredVramGb);
    const precision = choosePrecision(request.precision);
    return { ...c, precision, precisionOptions: options, projection: withPrecision(p, precision), serving: formulas.deploymentResources(c.settings.shape.paramsB, precision) };
  }

  function recommend(inventory, request) {
    modelTypes.get(request.type);
    const maxFailure = request.maxFailure ?? DEFAULT_MAX_FAILURE;
    const options = architectureOptions(inventory, request);
    const hardware = labInputs.trainingHardware(inventory, request);
    const data = labInputs.trainingData(inventory, request.type);
    const base = {
      type: request.type, edge: Boolean(request.edge), hardware, data, maxFailure, locked: options.length === 0, alternatives: [],
      precisionAuto: !formulas.PRECISION[request.precision], notDeployed: request.precision === NOT_DEPLOYED, architectureAuto: !architectures.byId(request.architectureId), sizeAuto: !(request.targetParamsB > 0),
    };
    if (base.edge && !edgeOption.canUse(request.type, inventory.research)) return { ...base, feasible: false, blocker: "edge-locked" };
    if (base.locked) return { ...base, feasible: false, blocker: "locked" };
    const choices = labInputs.trainingDataChoices(inventory, request.type);
    const evaluated = choices.flatMap((d) => options.flatMap((a) => search(inventory, request, a, hardware, d)));
    const feasible = (list) => list.filter(feasibleUnder(maxFailure)).map((c) => ({ ...c, deployed: priced(c, inventory, request).projection }));
    let ok = feasible(evaluated).sort(better);
    for (let round = 0; ok.length && base.sizeAuto && round < REFINE_ROUNDS; round++) {
      const tried = [...new Set(evaluated.concat(ok).map((c) => c.settings.shape.paramsB))];
      const finer = refineAroundBest(inventory, request, options, hardware, choices, ok[0].settings.shape.paramsB, tried);
      evaluated.push(...finer);
      ok = ok.concat(feasible(finer)).sort(better);
    }
    if (ok.length === 0) {
      const nearest = evaluated.reduce((a, b) => (b.projection.RequiredVramGb < a.projection.RequiredVramGb ? b : a));
      return { ...base, feasible: false, blocker: blockerOf(evaluated, maxFailure, data), nearest, limits: nearest.limits };
    }
    const best = priced(ok[0], inventory, request);
    return {
      ...base, ...best, feasible: true, data: best.settings.data, architectureChoice: best.settings.architecture, architecture: best.settings.shape,
      alternatives: bestPerShape(ok, ok[0]).slice(0, 3).map((c) => priced(c, inventory, request)),
      byArchitecture: bestPerArchitecture(ok, inventory, request),
      byDataset: bestPerDataset(ok, inventory, request),
    };
  }

  ns.optimizer = { recommend, evaluate, score, limitsFor, DEFAULT_MAX_FAILURE };
  if (typeof module !== "undefined") module.exports = ns.optimizer;
})(globalThis);
