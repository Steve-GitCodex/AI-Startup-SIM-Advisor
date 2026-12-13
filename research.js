(function (root) {
  const ns = (root.AISS = root.AISS || {});
  const { clamp } = root.AISS.formulas || require("./game-formulas.js");

  const architectures = root.AISS.architectures || require("./architectures.js");
  const NONE = { ip: 1, time: 1, vram: 1, failure: 0 };

  const EFFECTS = [
    ["PAPER_DINO", "Vision", null, 1.05, 1, 1],
    ["METHOD_SPEECH_WAVENET_DILATION", "Speech", "PAPER_SPEECH_BASIC", 1.04, 1, 1],
    ["METHOD_SPEECH_CONFORMER_SUBSAMPLING", "Speech", "PAPER_CONFORMER", 1, 0.95, 1],
    ["METHOD_SPEECH_SSM_BAND_SPLIT", "Speech", "PAPER_SPEECH_TIME_FREQUENCY_SSM", 1, 1, 0.95],
    ["METHOD_SPEECH_CODEC_RESIDUAL_RECONSTRUCTION", "Speech", "PAPER_SPEECH_LATENT_RESTORATION", 1.04, 1, 1],
    ["PAPER_SOUNDSTREAM", "Speech", null, 1.1, 0.92, 0.85],
    ["METHOD_LANGUAGE_DYNAMIC_MASKING", "LLM", "PAPER_BERT", 1.04, 1, 1],
    ["METHOD_LANGUAGE_SPAN_RECONSTRUCTION", "LLM", "PAPER_T5", 1, 1, 0.94],
    ["METHOD_LANGUAGE_EXPERT_LOAD_BALANCING", "LLM", "PAPER_LANGUAGE_SPARSE_MOE", 1, 0.95, 1],
    ["METHOD_LANGUAGE_STATE_SCAN_OPTIMIZATION", "LLM", "PAPER_LANGUAGE_HYBRID_SSM", 1, 1, 0.95],
    ["METHOD_LANGUAGE_TRUNCATED_BACKPROPAGATION", "LLM", "PAPER_LANGUAGE_RECURRENT_DEPTH", 1, 1, 0.94],
    ["METHOD_LANGUAGE_TOKENIZATION", "LLM", null, 1, 0.96, 1],
    ["PAPER_SEQ2SEQ", "LLM", null, 1.06, 1, 1],
    ["PAPER_TRANSFORMER", "LLM", null, 1.1, 1, 1],
    ["METHOD_EDGE_PRUNING", "Edge", null, 1, 0.95, 0.9],
    ["METHOD_EDGE_LOW_PRECISION", "Edge", null, 1, 0.92, 0.88],
    ["METHOD_EDGE_SPARSE_ENCODING", "Edge", null, 1, 1, 0.9],
    ["METHOD_EDGE_INTEGER_CALIBRATION", "Edge", null, 1.05, 0.95, 1],
    ["PAPER_QUANTIZATION", "Edge", null, 1, 0.9, 0.75],
    ["PAPER_EDGE_QAT", "Edge", null, 1.12, 1.08, 1],
    ["METHOD_RL_REWARD_MODEL", "RL", null, 1.05, 1, 1],
    ["METHOD_RL_REPLAY_BUFFER", "RL", null, 1, 0.9, 1],
    ["METHOD_RL_TEMPORAL_DIFFERENCE", "RL", null, 1.06, 1, 1],
    ["METHOD_RL_POLICY_GRADIENT", "RL", null, 1.06, 1, 1],
    ["METHOD_MULTIMODAL_UNIFIED_TOKENS", "Multimodal", null, 1.06, 1, 1],
  ].map(([id, type, architecture, ip, time, vram]) => ({ id, type, architecture, ip, time, vram, failure: 0 }));

  function modifiers(type, unlockedIds, architectureId) {
    const unlocked = new Set(unlockedIds || []);
    return EFFECTS
      .filter((e) => unlocked.has(e.id) && e.type === type && (!e.architecture || e.architecture === architectureId))
      .reduce((m, e) => ({ ip: m.ip * e.ip, time: m.time * e.time, vram: m.vram * e.vram, failure: m.failure + e.failure }), NONE);
  }

  const NVLINK_TIERS = ["TECH_NVLINK_BASIC", "TECH_NVLINK_PRO", "TECH_NVLINK_INFINIBAND"];
  const MULTI_GPU_EFFICIENCY = [0.8, 0.85, 0.9, 0.95];

  function multiGpuEfficiency(unlockedIds) {
    const unlocked = new Set((unlockedIds || []).map((id) => String(id).toUpperCase()));
    const tier = NVLINK_TIERS.reduce((best, id, i) => (unlocked.has(id) ? i + 1 : best), 0);
    return MULTI_GPU_EFFICIENCY[tier];
  }

  function applyResearch(projection, mods, totalVramGb) {
    const shaped = architectures.scale(projection, mods, totalVramGb);
    return {
      ...shaped,
      QualityMultiplier: clamp(shaped.QualityMultiplier, 0.1, 2),
      FinalLossEstimate: clamp(shaped.FinalLossEstimate, 0.001, 1),
      InstabilityRisk: clamp(projection.InstabilityRisk + mods.failure, 0, 1),
      StabilityMargin: clamp(projection.StabilityMargin - mods.failure, 0, 1),
      FailureChance: clamp(shaped.FailureChance + mods.failure, 0, 1),
    };
  }

  ns.research = { EFFECTS, NONE, modifiers, multiGpuEfficiency, applyResearch };
  if (typeof module !== "undefined") module.exports = ns.research;
})(globalThis);
