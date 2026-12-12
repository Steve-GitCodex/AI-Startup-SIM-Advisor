(function (root) {
  const ns = (root.AISS = root.AISS || {});

  const CONFIG = {
    bronzePotency: 100, silverPotency: 300, goldPotency: 800, dataScaleDivisorGb: 8, baseTimeFactor: 515,
    baseLearningRate: 0.001, batchReference: 32, minModelParamsB: 0.03, maxModelParamsB: 2000,
    minLearningRate: 1e-5, maxLearningRate: 0.1, modelVramGbPerB: 1.32, optimizerVramGbPerB: 0.18, safetyBufferGb: 0.75,
  };
  const DOMAIN_TYPES = { Vision: 0, LLM: 1, Speech: 2, ImageGeneration: 3, EdgeAI: 4, ReinforcementLearning: 5, Multimodal: 6 };
  const FOUNDATION_DOMAIN_MULTIPLIER = [1.05, 1.0, 1.02, 1.08, 0.92, 0.95, 1.1];
  const MB_PER_GB = 1024;
  const LAB_STEP_EFFECTS = [
    { ip: 0.35, time: 0.23, vram: 0.18 }, { ip: 0.29, time: 0.19, vram: 0.12 }, { ip: 0.22, time: 0.14, vram: 0.09 },
    { ip: 0.37, time: 0.22, vram: 0.21 }, { ip: 0, time: -0.09, vram: -0.18 }, { ip: 0.24, time: 0.03, vram: 0.12 },
    { ip: 0.45, time: 0.38, vram: 0.41 },
  ];
  const NO_STEPS = { ip: 0, time: 0, vram: 0 };

  const ASSUMPTIONS = [
    "Forecasts use the game's own training formula, including the AI Lab's built-in per-type bonuses, each model type's optimizer profile, architecture and research multipliers, and multi-GPU speed from your NVLink research. They match the game's Live Forecast for the same settings.",
    "Only the sliders the AI Lab offers are searched, within their real ranges and the caps the game puts on them for your GPU VRAM. Learning rate, regularization and validation split are fixed by the game.",
    "Training hardware is the AI Lab's Available Compute and VRAM times its compute slider. The advisor estimates Available Compute as your GPUs minus services and mining; type the AI Lab's own numbers under Advanced for exact results.",
    "Data comes from the dataset selected in the AI Lab, scaled by its Bronze, Silver and Gold sliders.",
    "Mining advice reads the coin, CU and Yield switch set in your mining app.",
  ];

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const clamp01 = (v) => clamp(v, 0, 1);
  const smoothstep01 = (t) => t * t * (3 - 2 * t);

  function averagePotency(bronzeMb, silverMb, goldMb) {
    const total = bronzeMb + silverMb + goldMb;
    if (total <= 0) return 0;
    return (bronzeMb * CONFIG.bronzePotency + silverMb * CONFIG.silverPotency + goldMb * CONFIG.goldPotency) / total;
  }

  function stabilityFactor(coolingQuality, stabilityBonus) {
    return clamp(0.25 * (coolingQuality - 1) + (stabilityBonus + 1), 0.35, 1.75);
  }

  function bestLearningRate(batchSize, avgPotency, coolingQuality = 1, stabilityBonus = 0) {
    const batchAccel = Math.sqrt(Math.max(1, batchSize) / CONFIG.batchReference);
    const quality = clamp01((avgPotency - CONFIG.bronzePotency) / (CONFIG.goldPotency - CONFIG.bronzePotency));
    const lr = CONFIG.baseLearningRate * batchAccel * stabilityFactor(coolingQuality, stabilityBonus) * (0.85 + 0.3 * quality);
    return Math.max(1e-6, lr);
  }

  function inverseLogLerp(min, max, value) {
    if (!(min > 0 && min < max)) return 0;
    const lo = Math.log10(min);
    const hi = Math.log10(max);
    if (lo === hi) return 0;
    return clamp01((Math.log10(clamp(value, min, max)) - lo) / (hi - lo));
  }

  function epochIpScale(datasetGb) {
    const t = clamp01(Math.log(Math.max(0.001, datasetGb)) / Math.log(50));
    return 0.674 + 0.215 * clamp01(smoothstep01(t));
  }

  function effectiveCompute(totalCu, gpuCount, interconnect) {
    const cu = Math.max(0, totalCu);
    if (!(cu > 0 && gpuCount > 0)) return 0;
    const link = gpuCount <= 1 ? 1 : clamp(interconnect, 0.8, 0.95);
    return Math.pow(gpuCount, -0.18) * cu * link;
  }

  function preview(plan, hw) {
    const params = clamp(plan.modelParamsB, CONFIG.minModelParamsB, CONFIG.maxModelParamsB);
    const bronze = Math.max(0, plan.bronzeGb);
    const silver = Math.max(0, plan.silverGb);
    const gold = Math.max(0, plan.goldGb);
    const totalGb = bronze + silver + gold;
    const potency = averagePotency(bronze, silver, gold);
    const batch = Math.max(1, plan.batchSize);
    const epochs = clamp(plan.epochs, 0.01, 100);
    const regularization = clamp01(plan.regularization);
    const validation = clamp01(plan.validationSplit);
    const lr = clamp(plan.learningRate, CONFIG.minLearningRate, CONFIG.maxLearningRate);
    const costMultiplier = Math.max(0.1, plan.domainCostMultiplier);
    const vramMultiplier = Math.max(0.1, plan.domainVramMultiplier);

    const dataEffect = Math.log2(totalGb / Math.max(0.001, CONFIG.dataScaleDivisorGb) + 1);
    const modelPotential = Math.sqrt(params / 7);
    const batchAccel = Math.sqrt(batch / Math.max(0.001, CONFIG.batchReference));
    const stability = stabilityFactor(hw.coolingQuality, hw.stabilityBonus);
    const best = bestLearningRate(batch, potency, hw.coolingQuality, hw.stabilityBonus);
    const lrDistance = Math.abs(Math.log10(lr / best));
    const lrEfficiency = clamp(1.15 - 0.35 * lrDistance, 0.2, 1.25);
    const lrRisk = clamp01(0.4 * inverseLogLerp(CONFIG.baseLearningRate, CONFIG.maxLearningRate, lr) + 0.28 * lrDistance - 0.22 * (stability - 1));
    const convergenceRate = clamp(0.38 + 0.34 * lrEfficiency - 0.18 * lrRisk, 0.05, 1.2);
    const gbFloor = Math.max(0.001, totalGb);
    const epochConvergence = 1 - Math.exp(-epochs * convergenceRate * 0.27 * Math.pow(gbFloor, 0.3));

    const potencyRatio = Math.max(1, potency / CONFIG.bronzePotency);
    const validationFactor = clamp01((validation - 0.02) / 0.16);
    const overfit = clamp01(
      (modelPotential * epochs) / (155.7 * Math.pow(gbFloor, 0.214) * potencyRatio) * (1 - 0.7 * regularization) * (0.8 * validationFactor + 0.2),
    );
    const generalization = clamp(1 - 0.45 * overfit + 0.08 * regularization, 0.25, 1.1);
    const steps = plan.stepEffects || NO_STEPS;
    const ipGain = (1 + steps.ip) * potency * dataEffect * modelPotential * epochConvergence * lrEfficiency * generalization * costMultiplier * 100 * epochIpScale(gbFloor);

    const compute = effectiveCompute(hw.totalCu, hw.gpuCount, hw.interconnect);
    const timeSec = totalGb > 0 && compute > 0
      ? (1 + steps.time) * (epochs * totalGb * params * costMultiplier * CONFIG.baseTimeFactor) / (Math.max(0.1, batchAccel) * compute)
      : 0;
    const vramRequired = (1 + steps.vram) * ((1 - 0.4 * regularization) * params * CONFIG.optimizerVramGbPerB
      + params * CONFIG.modelVramGbPerB
      + modelPotential * (batch / CONFIG.batchReference) * vramMultiplier
      + 0.65 * Math.sqrt(params) * Math.max(0, vramMultiplier - 1)
      + CONFIG.safetyBufferGb);

    return { totalGb, potency, lrRisk, overfit, generalization, ipGain, timeSec, vramRequired, lrEfficiency, epochConvergence, vramAvailable: Math.max(0, hw.totalVram) };
  }

  function foundationIp(totalMb, potency, modelParamsB, domainType) {
    if (totalMb <= 0.001 || potency <= 0 || modelParamsB <= 0) return 0;
    const data = 0.72 + 0.28 * clamp01((totalMb / MB_PER_GB) * 0.5);
    const quality = 0.85 + 0.27 * clamp01((potency - 100) / 700);
    const size = 0.9 + 0.28 * clamp01((modelParamsB - 0.5) / 6.5);
    return 50 * data * quality * size * (FOUNDATION_DOMAIN_MULTIPLIER[domainType] ?? 1);
  }

  function projectRaw(input) {
    const totalMb = Math.max(0, input.bronzeMb + input.silverMb + input.goldMb);
    const rf = clamp(input.resourceFactor ?? 1, 0.25, 16);
    const plan = {
      modelParamsB: input.modelParamsB, bronzeGb: input.bronzeMb / MB_PER_GB, silverGb: input.silverMb / MB_PER_GB, goldGb: input.goldMb / MB_PER_GB,
      batchSize: input.batchSize, epochs: input.epochs, learningRate: input.learningRate,
      regularization: input.regularization ?? 0.15, validationSplit: input.validationSplit ?? 0.1,
      domainCostMultiplier: clamp(Math.sqrt(rf) * (input.timeMultiplier ?? 1), 0.2, 8),
      domainVramMultiplier: clamp(rf * (input.vramMultiplier ?? 1), 0.2, 8),
      stepEffects: input.labSteps ? LAB_STEP_EFFECTS[input.domainType ?? DOMAIN_TYPES.LLM] : NO_STEPS,
    };
    const hw = {
      totalCu: input.allocatedCu, gpuCount: Math.max(0, input.gpuCount ?? 1), totalVram: input.totalVramGb,
      interconnect: input.interconnectEfficiency ?? 0, coolingQuality: input.coolingQuality ?? 1, stabilityBonus: input.stabilityBonus ?? 0,
    };
    const r = preview(plan, hw);
    const optimizerEfficiency = clamp(input.optimizerEfficiency ?? 1, 0.5, 1.5);
    const optimizerStability = clamp(input.optimizerStability ?? 1, 0.5, 1.8);
    const instability = clamp01(r.lrRisk / optimizerStability);
    const vramPressure = r.vramAvailable > 0 ? clamp01(r.vramRequired / r.vramAvailable) : 1;
    const finalLoss = totalMb > 0.001
      ? clamp((1 / Math.sqrt(Math.max(1, r.ipGain / 2500 + r.potency * 0.35))) * (1 + 0.28 * instability + 0.18 * r.overfit), 0.025, 1)
      : 1;
    const failure = clamp01(0.72 * r.lrRisk + 0.12 * r.overfit + 1.25 * Math.max(0, vramPressure - 0.88));
    const domainType = input.domainType ?? DOMAIN_TYPES.LLM;
    return {
      TotalVolumeMb: totalMb, BronzeMb: input.bronzeMb, SilverMb: input.silverMb, GoldMb: input.goldMb,
      AveragePotency: r.potency, Epochs: Math.max(1, Math.round(input.epochs)), BatchSize: Math.max(1, input.batchSize),
      LearningRateFactor: input.learningRate, ExtractionFactor: r.lrEfficiency * optimizerEfficiency,
      ModelSizeB: clamp(input.modelParamsB, CONFIG.minModelParamsB, CONFIG.maxModelParamsB), AllocatedCu: Math.max(0, input.allocatedCu),
      RequiredVramGb: r.vramRequired, EstimatedSeconds: r.timeSec, BaseIpGain: r.ipGain / r.generalization,
      TotalIpGain: r.ipGain + foundationIp(totalMb, r.potency, input.modelParamsB, domainType),
      ConvergenceSpeed: r.epochConvergence, InstabilityRisk: instability, StabilityMargin: clamp01(1 - instability),
      OverfitRisk: r.overfit, VramPressure: vramPressure, FinalLossEstimate: finalLoss, FailureChance: failure,
      QualityMultiplier: r.generalization, HasEnoughData: totalMb > 0.001, HasEnoughCu: input.allocatedCu > 0.001,
      HasEnoughVram: r.vramAvailable >= r.vramRequired,
    };
  }

  function project(input) {
    const p = projectRaw(input);
    p.bestLearningRate = bestLearningRate(input.batchSize, p.AveragePotency, input.coolingQuality ?? 1, input.stabilityBonus ?? 0);
    p.resourceFactor = clamp(input.resourceFactor ?? 1, 0.25, 16);
    return p;
  }

  const DEFAULT_TUNING = { optimizerEfficiency: 1.06, optimizerStability: 1.06, timeMultiplier: 0.92, vramMultiplier: 0.72 };
  const TUNING_PROFILES = {
    Speech: { optimizerEfficiency: 0.98, optimizerStability: 1.08, timeMultiplier: 1, vramMultiplier: 0.78 },
    ImageGen: { optimizerEfficiency: 1.08, optimizerStability: 1.04, timeMultiplier: 1.15, vramMultiplier: 0.72 },
    Edge: { optimizerEfficiency: 0.88, optimizerStability: 1.05, timeMultiplier: 1.12, vramMultiplier: 0.58 },
    RL: { optimizerEfficiency: 0.96, optimizerStability: 1.15, timeMultiplier: 1.08, vramMultiplier: 1 },
  };
  const tuningProfile = (type) => TUNING_PROFILES[type] || DEFAULT_TUNING;

  const PRECISION = {
    FourBit: { label: "4-bit / Low VRAM", ip: 0.7, servingVram: 1 },
    EightBit: { label: "8-bit / Balanced", ip: 0.88, servingVram: 2 },
    Float16: { label: "FP16 / High fidelity", ip: 1, servingVram: 4 },
  };

  function deploymentResources(modelParamsB, precision) {
    const ratio = clamp(modelParamsB, 0.03, 2000) / 70;
    return { cu: Math.pow(ratio, 0.9) * 75, vramGb: Math.max(0.4, ratio * 48 * PRECISION[precision].servingVram) };
  }

  ns.formulas = { tuningProfile, project, projectRaw, bestLearningRate, averagePotency, foundationIp, deploymentResources, clamp, clamp01, PRECISION, DOMAIN_TYPES, ASSUMPTIONS, CONFIG };
  if (typeof module !== "undefined") module.exports = ns.formulas;
})(globalThis);
