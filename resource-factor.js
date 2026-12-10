(function (root) {
  const ns = (root.AISS = root.AISS || {});

  const { clamp, clamp01 } = root.AISS.formulas || require("./game-formulas.js");
  const inverseLerp = (a, b, v) => (a === b ? 0 : clamp01((v - a) / (b - a)));
  const param = (p, key, fallback) => (p && Number.isFinite(p[key]) ? p[key] : fallback);

  const SEARCH_GRID = {
    LLM: { name: "Context Length", values: [4096, 8192, 16384, 32768, 65536, 128000] },
    Vision: { name: "Input Resolution", values: [256, 384, 512, 768, 1024, 1448] },
    Speech: { name: "Sample Window", values: [125, 250, 500, 750, 1000] },
    ImageGen: { name: "Base Resolution", values: [256, 512, 768, 1024, 1536, 2048] },
    Edge: { name: "Quantization", values: [2, 4, 8, 16] },
    RL: { name: "Training Steps", values: [25, 50, 100, 250, 500, 1000, 2500, 5000] },
    Multimodal: { name: ["Vision Encoder Dim", "Text Encoder Dim"], values: [512, 1024, 2048, 4096] },
  };

  const FORMULAS = {
    LLM: (p) => clamp(
      Math.max(param(p, "Context Length", 8192) / 8192, 0.35)
        * (0.9 + 0.22 * inverseLerp(0.1, 2.5, param(p, "Instruction Weight", 2.5)))
        * (0.9 + 0.22 * clamp01(param(p, "Reasoning Bias", 45) / 100)),
      0.25, 8),
    Vision: (p) => clamp(Math.pow(param(p, "Input Resolution", 512) / 512, 2), 0.2, 8),
    Speech: (p) => clamp(
      Math.max(param(p, "Sample Window", 250) / 250, 0.35) * (0.9 + 0.2 * inverseLerp(0.1, 0.99, param(p, "Clarity Target", 0.8))),
      0.25, 5),
    ImageGen: (p) => clamp(
      Math.pow(param(p, "Base Resolution", 1024) / 1024, 2)
        * (0.9 + 0.22 * inverseLerp(1, 30, param(p, "Style Weight", 7)))
        * (0.9 + 0.18 * clamp01(param(p, "Artifact Reduction", 60) / 100)),
      0.25, 8),
    Edge: (p) => clamp(
      Math.max(param(p, "Quantization", 8) / 8, 0.25)
        * (1.08 - 0.36 * clamp01(param(p, "Synapse Pruning", 30) / 90))
        * (0.82 + 0.36 * inverseLerp(0.5, 8, param(p, "Memory Budget", 2))),
      0.2, 4),
    RL: (p) => clamp(
      Math.sqrt(Math.max(0.01, param(p, "Training Steps", 100) / 100))
        * (0.9 + 0.2 * inverseLerp(0.5, 0.99, param(p, "Reward Scale", 0.99)))
        * (0.9 + 0.2 * clamp01(param(p, "Exploration Rate", 15) / 100)),
      0.2, 8),
    Multimodal: (p) => clamp(
      (0.65 + 1.35 * clamp01((inverseLerp(512, 4096, param(p, "Vision Encoder Dim", 1024)) + inverseLerp(512, 4096, param(p, "Text Encoder Dim", 2048))) * 0.5))
        * (0.9 + 0.22 * inverseLerp(0.1, 5, param(p, "Cross-Alignment Focus", 1.5))),
      0.25, 5),
  };
  function resourceFactor(type, parameters) {
    const f = FORMULAS[type];
    return f ? f(parameters) : 1;
  }

  function parameterOptions(type, baseParameters) {
    const grid = SEARCH_GRID[type];
    if (!grid) return [{ ...baseParameters }];
    const names = [].concat(grid.name);
    return grid.values.map((v) => ({ ...baseParameters, ...Object.fromEntries(names.map((n) => [n, v])) }));
  }

  ns.resourceFactor = { resourceFactor, parameterOptions, SEARCH_GRID };
  if (typeof module !== "undefined") module.exports = ns.resourceFactor;
})(globalThis);
