(function (root) {
  const ns = (root.AISS = root.AISS || {});

  const CATALOG = [
    ["PAPER_ALEXNET", "Vision", "AlexNet", 1, 1, 1],
    ["PAPER_VGG16", "Vision", "VGG-16", 1.6, 1.75, 1.55],
    ["PAPER_GOOGLENET", "Vision", "GoogLeNet", 1.45, 0.82, 0.78],
    ["PAPER_VISION_BASIC", "Vision", "ResNet", 2.15, 1.35, 1.25],
    ["PAPER_EFFICIENTNET", "Vision", "EfficientNet", 2.05, 0.92, 0.8],
    ["PAPER_VIT", "Vision", "Vision Transformer", 3.6, 1.8, 1.65],
    ["PAPER_SWIN_TRANSFORMER", "Vision", "Swin Transformer", 4.75, 1.35, 1.4],
    ["PAPER_DINOV3", "Vision", "DINOv3", 6, 2.1, 2],
    ["PAPER_VISION_MIXED_RESOLUTION", "Vision", "Vision Mixed Resolution", 4.2, 1.05, 1.02],
    ["PAPER_VISION_TOKEN_DICTIONARY", "Vision", "Vision Token Dictionary", 6, 1.42, 1.18],
    ["PAPER_SPEECH_BASIC", "Speech", "WaveNet", 1, 1, 1],
    ["PAPER_WAVERNN", "Speech", "WaveRNN", 1.35, 0.55, 0.65],
    ["PAPER_TACOTRON2", "Speech", "Tacotron 2", 1.9, 1.25, 1.15],
    ["PAPER_HIFIGAN", "Speech", "HiFi-GAN", 2.4, 0.35, 0.7],
    ["PAPER_CONFORMER", "Speech", "Conformer", 2.8, 1.1, 1.2],
    ["PAPER_WHISPER", "Speech", "Whisper", 4.5, 1.8, 1.65],
    ["PAPER_AUDIOLM", "Speech", "AudioLM", 5.5, 2.1, 1.9],
    ["PAPER_SPEECH_TIME_FREQUENCY_SSM", "Speech", "Speech Time-Frequency SSM", 2.55, 0.85, 0.85],
    ["PAPER_SPEECH_LATENT_RESTORATION", "Speech", "Speech Latent Restoration", 5.5, 1.35, 1.18],
    ["PAPER_TRANSFORMER", "LLM", "Transformer", 1, 1, 1],
    ["PAPER_BERT", "LLM", "BERT", 1.55, 1.25, 1.2],
    ["PAPER_GPT2", "LLM", "Multitask Decoder", 1.8, 1.4, 1.3],
    ["PAPER_T5", "LLM", "T5", 2.5, 1.55, 1.5],
    ["PAPER_GPT3", "LLM", "Few-Shot LM", 3.4, 2.2, 2],
    ["PAPER_LLAMA", "LLM", "LLaMA", 4.4, 1.35, 1.25],
    ["PAPER_MISTRAL7B", "LLM", "Mistral 7B", 5.2, 0.85, 0.95],
    ["PAPER_LANGUAGE_SPARSE_MOE", "LLM", "Language Sparse MoE", 4.85, 1.25, 1.24],
    ["PAPER_LANGUAGE_HYBRID_SSM", "LLM", "Language Hybrid SSM", 4.2, 0.96, 0.87],
    ["PAPER_LANGUAGE_RECURRENT_DEPTH", "LLM", "Language Recurrent Depth", 5.45, 1.52, 1.04],
    ["PAPER_DIFFUSION", "ImageGen", "Latent Diffusion", 1, 1, 1],
    ["PAPER_CASCADED_DIFFUSION", "ImageGen", "Cascaded Diffusion", 1.75, 1.55, 1.4],
    ["PAPER_PRIOR_DECODER_DIFFUSION", "ImageGen", "Prior–Decoder", 2.1, 1.7, 1.5],
    ["PAPER_DIT", "ImageGen", "Diffusion Transformer", 2.9, 1.8, 1.7],
    ["PAPER_CONSISTENCY_MODELS", "ImageGen", "Consistency Model", 3.5, 0.3, 0.85],
    ["PAPER_FLOW_MATCHING", "ImageGen", "Flow-Matching CNF", 4.1, 0.75, 1],
    ["PAPER_RECTIFIED_FLOW_TRANSFORMER", "ImageGen", "Rectified Flow Transformer", 5.4, 1.25, 1.5],
    ["PAPER_IMAGE_LINEAR_DIT", "ImageGen", "Image Linear DiT", 4.65, 0.85, 0.75],
    ["PAPER_IMAGE_LOOPED_MOE_DIT", "ImageGen", "Image Looped MoE DiT", 5.6, 1.41, 1.11],
    ["PAPER_SQUEEZENET", "Edge", "Squeeze CNN", 1, 0.85, 0.55],
    ["PAPER_MOBILENET", "Edge", "Depthwise Mobile CNN", 1.45, 0.7, 0.48],
    ["PAPER_MOBILENET_V2", "Edge", "Inverted Residual CNN", 2.1, 0.68, 0.45],
    ["PAPER_SHUFFLENET_V2", "Edge", "Channel Shuffle CNN", 2.4, 0.55, 0.4],
    ["PAPER_MNASNET", "Edge", "Platform-Aware NAS", 3.2, 0.72, 0.52],
    ["PAPER_ONCE_FOR_ALL", "Edge", "Adaptive Subnet", 4, 1.1, 0.7],
    ["PAPER_MOBILEVIT", "Edge", "Mobile Vision Transformer", 4.8, 1.25, 0.95],
    ["PAPER_REPVIT", "Edge", "Reparameterized Mobile CNN", 5.8, 0.65, 0.58],
    ["PAPER_EDGE_NESTED_TRANSFORMER", "Edge", "Edge Nested Transformer", 6, 0.84, 0.64],
    ["PAPER_EDGE_TERNARY_TRANSFORMER", "Edge", "Edge Ternary Transformer", 6, 0.7, 0.46],
    ["PAPER_REINFORCEMENT", "RL", "Deep Q Network", 1, 1, 1],
    ["PAPER_DOUBLE_DQN", "RL", "Double Value Network", 1.35, 1.1, 1.1],
    ["PAPER_DUELING_DQN", "RL", "Dueling Value Network", 1.55, 1.12, 1.1],
    ["PAPER_RAINBOW_DQN", "RL", "Integrated Distributional DQN", 2.3, 1.35, 1.3],
    ["PAPER_A3C", "RL", "Async Actor–Critic", 1.8, 0.75, 0.9],
    ["PAPER_PPO", "RL", "Proximal Policy Optimizer", 2.7, 0.9, 1],
    ["PAPER_SAC", "RL", "Maximum-Entropy Actor–Critic", 3.3, 0.85, 1.15],
    ["PAPER_MUZERO", "RL", "Learned Model Planner", 4.5, 1.15, 1.1],
    ["PAPER_AGENT57", "RL", "Adaptive Exploration Agent", 5, 2.1, 1.9],
    ["PAPER_DREAMERV3", "RL", "Imagination World Model", 6, 1.3, 1.5],
    ["PAPER_RL_TRANSFORMER_WORLD_POLICY", "RL", "RL Transformer World Policy", 6, 1.65, 1.43],
    ["PAPER_AGI_INTRO", "Multimodal", "Vision-Language Fusion", 1, 1, 1],
    ["PAPER_FLAMINGO", "Multimodal", "Gated Cross-Attention VLM", 1.25, 1.05, 1.1],
    ["PAPER_BLIP2", "Multimodal", "Querying Transformer Bridge", 1.6, 0.72, 0.65],
    ["PAPER_LLAVA", "Multimodal", "Visual Instruction Assistant", 1.85, 0.95, 0.95],
    ["PAPER_UNIFIED_IO2", "Multimodal", "Unified Token I/O Model", 2.9, 1.25, 1.25],
    ["PAPER_IMAGEBIND", "Multimodal", "Six-Sense Binding Model", 2.6, 1.05, 1.15],
    ["PAPER_PALME", "Multimodal", "Embodied Multimodal Transformer", 3.4, 1.35, 1.4],
    ["PAPER_OMNI_STREAMING", "Multimodal", "Streaming Omni Model", 5.5, 1.45, 1.55],
    ["PAPER_MULTIMODAL_MODALITY_EXPERTS", "Multimodal", "Multimodal Modality Experts", 5.75, 1.66, 1.52],
  ].map(([id, type, name, ip, time, vram]) => ({ id, type, name, ip, time, vram }));

  const NEUTRAL = { id: null, name: "None", ip: 1, time: 1, vram: 1 };
  const { clamp } = root.AISS.formulas || require("./game-formulas.js");
  const ARCHITECTURE_PRESSURE_RISK = 0.35;
  const shapeMultipliers = (depthPercent, widthPercent) => ({ time: 0.9 + 0.2 * clamp(depthPercent / 100, 0, 1), vram: 0.9 + 0.2 * clamp(widthPercent / 100, 0, 1) });
  const withShape = (arch, shape) => ({ ...arch, time: arch.time * shape.time, vram: arch.vram * shape.vram });
  const vramPenalty = (pressure) => 1.25 * Math.max(0, pressure - 0.88);

  const byId = (id) => CATALOG.find((a) => a.id === id) || null;
  const forType = (type) => CATALOG.filter((a) => a.type === type);
  const available = (type, unlockedIds) => forType(type).filter((a) => new Set(unlockedIds || []).has(a.id));

  const multipliers = (arch) => ({ ip: clamp(arch.ip, 0.5, 6), time: clamp(arch.time, 0.35, 2), vram: clamp(arch.vram, 0.3, 2) });

  function applyTo(projection, arch, totalVramGb) {
    const { ip, time, vram } = multipliers(arch);
    const requiredVramGb = projection.RequiredVramGb * vram;
    const pressure = totalVramGb > 0 ? Math.min(1, requiredVramGb / totalVramGb) : 1;
    return {
      ...projection,
      TotalIpGain: projection.TotalIpGain * ip,
      BaseIpGain: projection.BaseIpGain * ip,
      QualityMultiplier: Math.min(2, projection.QualityMultiplier * ip),
      FinalLossEstimate: projection.FinalLossEstimate / Math.sqrt(ip),
      EstimatedSeconds: projection.EstimatedSeconds * time,
      RequiredVramGb: requiredVramGb,
      VramPressure: pressure,
      HasEnoughVram: totalVramGb >= requiredVramGb,
      FailureChance: clamp(projection.FailureChance + ARCHITECTURE_PRESSURE_RISK * Math.max(0, pressure - projection.VramPressure), 0, 1),
    };
  }

  ns.architectures = { CATALOG, NEUTRAL, byId, forType, available, applyTo, multipliers, vramPenalty, shapeMultipliers, withShape };
  if (typeof module !== "undefined") module.exports = ns.architectures;
})(globalThis);
