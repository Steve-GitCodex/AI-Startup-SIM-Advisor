(function (root) {
  const ns = (root.AISS = root.AISS || {});
  const load = (key, file) => root.AISS[key] || (typeof require !== "undefined" && require(file));
  const formulas = load("formulas", "./game-formulas.js");
  const rf = load("resourceFactor", "./resource-factor.js");
  const sizing = load("modelSizing", "./model-sizing.js");
  const modelTypes = load("modelTypes", "./model-types.js");
  const { clamp, clamp01 } = formulas;

  const CATALOG = {
    Vision: [["Epochs", 1, 100, 100], ["Batch Size", 16, 1024, 256], ["Input Resolution", 128, 4096, 512]],
    Speech: [["Epochs", 1, 100, 50], ["Sample Window", 10, 1000, 250], ["Clarity Target", 0.1, 0.99, 0.8]],
    LLM: [["Context Length", 2048, 128000, 8192], ["Instruction Weight", 0.1, 2.5, 1], ["Reasoning Bias", 0, 100, 45]],
    ImageGen: [["Base Resolution", 256, 2048, 1024], ["Style Weight", 1, 30, 7], ["Artifact Reduction", 0, 100, 60]],
    Edge: [["Quantization", 2, 16, 8], ["Synapse Pruning", 0, 90, 30], ["Memory Budget", 0.5, 8, 2]],
    RL: [["Training Steps", 1, 5000, 100], ["Reward Scale", 0.5, 0.99, 0.99], ["Exploration Rate", 0, 100, 15]],
    Multimodal: [["Vision Encoder Dim", 512, 4096, 1024], ["Text Encoder Dim", 512, 4096, 2048], ["Cross-Alignment Focus", 0.1, 5, 1.5]],
  };
  const FIXED = { Epochs: 10, "Batch Size": 32, "Learning Rate": 0.001, Regularization: 0.15, "Validation Split": 0.1 };
  const FINE_STEP = { "Learning Rate": 0.0001, "Reward Scale": 0.01, "Clarity Target": 0.01, Regularization: 0.01, "Validation Split": 0.01 };
  const TENTH_STEP = new Set(["Style Weight", "Memory Budget", "Training Steps", "Instruction Weight", "Cross-Alignment Focus"]);
  const QUANTIZATION_LEVELS = [2, 4, 8, 16];
  const REFERENCE_SHARE = 0.75;
  const BISECT_ROUNDS = 22;
  const UNCAPPED = new Set(["Epochs", "Learning Rate", "Synapse Pruning"]);

  const stepOf = (name) => FINE_STEP[name] ?? (TENTH_STEP.has(name) ? 0.1 : 1);
  const roundAway = (x) => Math.sign(x) * Math.round(Math.abs(x));

  function sliders(type) {
    return (CATALOG[type] || []).map(([name, min, max, def]) => ({ name, min, max, def, step: stepOf(name) }));
  }

  function normalize(p, value) {
    if (!Number.isFinite(value)) return clamp(p.def, p.min, p.max);
    const v = clamp(value, p.min, p.max);
    if (p.name === "Quantization") return QUANTIZATION_LEVELS.reduce((best, q) => (Math.abs(q - v) < Math.abs(best - v) ? q : best));
    return clamp(+(roundAway(v / p.step) * p.step).toFixed(4), p.min, p.max);
  }

  const EPOCH_CHOICES = [5, 10, 15, 20, 30, 40, 50, 60, 75, 100];
  const FINE_RATIO = new Set(["Input Resolution", "Base Resolution"]);

  function searchValues(p, cap = p.max) {
    const hi = Math.max(p.min, Math.min(cap, p.max));
    let raw;
    if (p.name === "Epochs") raw = EPOCH_CHOICES;
    else if (p.min > 0 && hi / p.min >= 8) {
      const ratio = FINE_RATIO.has(p.name) ? Math.SQRT2 : 2;
      raw = [];
      for (let v = p.min; v < hi * 1.0001; v *= ratio) raw.push(v);
      raw.push(hi);
    } else raw = [0, 0.25, 0.5, 0.75, 1].map((t) => p.min + (hi - p.min) * t).concat(p.def);
    return [...new Set(raw.filter((v) => v <= hi).map((v) => normalize(p, v)))].sort((a, b) => a - b);
  }

  function searchGrid(type, maxima = {}) {
    let grid = [{}];
    for (const p of sliders(type)) {
      const values = searchValues(p, maxima[p.name]);
      grid = grid.flatMap((g) => values.map((v) => ({ ...g, [p.name]: v })));
    }
    return grid.map((g) => labValues(type, g));
  }

  function labValues(type, values = {}) {
    const out = { ...FIXED };
    for (const p of sliders(type)) out[p.name] = normalize(p, values[p.name] ?? p.def);
    return out;
  }

  function findMaximum(min, max, step, fits) {
    if (!fits(min)) return min;
    if (fits(max)) return max;
    let lo = 0;
    let hi = Math.floor((max - min) / step + 0.0001);
    while (lo < hi) {
      const mid = lo + Math.floor((hi - lo + 1) / 2);
      if (fits(min + mid * step)) lo = mid; else hi = mid - 1;
    }
    return clamp(min + lo * step, min, max);
  }

  function parameterMaximum(p, fits) {
    if (p.name !== "Quantization") return findMaximum(p.min, p.max, p.step, (v) => fits(normalize(p, v)));
    let best = p.min;
    for (const q of QUANTIZATION_LEVELS.filter((x) => x >= p.min && x <= p.max)) {
      if (!fits(q)) break;
      best = q;
    }
    return best;
  }

  function sliderLimits(type, hardwareVramGb, architectureVram = 1, researchVram = 1) {
    const defs = sliders(type);
    const domainType = modelTypes.get(type).trainingDomain;
    const vramMultiplier = formulas.tuningProfile(type).vramMultiplier;
    const values = {};
    const from = Object.fromEntries(defs.map((p) => [p.name, p.name === "Synapse Pruning" ? p.max : p.min]));
    Object.assign(values, from);
    const required = (depth, width) => {
      const p = formulas.projectRaw({
        bronzeMb: 1, silverMb: 0, goldMb: 0, epochs: 10, batchSize: values["Batch Size"] ?? 32, learningRate: 0.001,
        resourceFactor: rf.resourceFactor(type, values), modelParamsB: sizing.paramsB(type, depth, width), allocatedCu: 1,
        totalVramGb: hardwareVramGb, vramMultiplier, regularization: 0.15, validationSplit: 0.1, domainType, labSteps: true,
      });
      const shape = clamp((0.9 + 0.2 * clamp01(width / 100)) * architectureVram, 0.3, 2);
      return p.RequiredVramGb * shape * researchVram;
    };
    const fits = (depth, width) => required(depth, width) <= hardwareVramGb;
    const reference = { depth: 0, width: 0 };
    const setReference = (progress) => {
      const t = clamp01(progress);
      for (const p of defs) values[p.name] = normalize(p, from[p.name] + (p.def - from[p.name]) * t);
      reference.depth = t * 5;
      reference.width = t * 33;
    };
    const minimumRequiredVramGb = required(0, 0);
    setReference(1);
    const budget = REFERENCE_SHARE * hardwareVramGb;
    if (required(reference.depth, reference.width) > budget) {
      let lo = 0;
      let hi = 1;
      for (let i = 0; i < BISECT_ROUNDS; i++) {
        const mid = (lo + hi) / 2;
        setReference(mid);
        if (required(reference.depth, reference.width) <= budget) lo = mid; else hi = mid;
      }
      setReference(lo);
    }
    const referenceValues = { ...values };
    const depthMax = findMaximum(0, 100, 1, (d) => fits(d, reference.width));
    const widthMax = findMaximum(0, 100, 1, (w) => fits(reference.depth, w));
    const maxima = {};
    for (const p of defs) {
      if (UNCAPPED.has(p.name)) { maxima[p.name] = p.max; continue; }
      maxima[p.name] = parameterMaximum(p, (v) => {
        Object.assign(values, referenceValues, { [p.name]: v });
        return fits(reference.depth, reference.width);
      });
      Object.assign(values, referenceValues);
    }
    return { hardwareVramGb, minimumRequiredVramGb, referenceParameters: referenceValues, depthMax, widthMax, maxima, fitsAtAll: minimumRequiredVramGb <= hardwareVramGb };
  }

  ns.aiLab = { CATALOG, FIXED, sliders, normalize, labValues, searchValues, searchGrid, sliderLimits, findMaximum };
  if (typeof module !== "undefined") module.exports = ns.aiLab;
})(globalThis);
