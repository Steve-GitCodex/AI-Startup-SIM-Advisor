(function (root) {
  const ns = (root.AISS = root.AISS || {});

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const clamp01 = (v) => clamp(v, 0, 1);
  const inverseLerp = (a, b, v) => (a === b ? 0 : clamp01((v - a) / (b - a)));
  const param = (p, key, fallback) => (p && Number.isFinite(p[key]) ? p[key] : fallback);

  const SEARCH_GRID = {
    LLM: { name: "Context Length", values: [4096, 8192, 16384, 32768, 65536, 128000] },
    Vision: { name: "Input Resolution", values: [256, 384, 512, 768, 1024, 1448] },
    Speech: { name: "Sample Window", values: [125, 250, 500, 750, 1000] },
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
  };

  function resourceFactor(type, parameters) {
    const f = FORMULAS[type];
    return f ? f(parameters) : 1;
  }

  function parameterOptions(type, baseParameters) {
    const grid = SEARCH_GRID[type];
    if (!grid) return [{ ...baseParameters }];
    return grid.values.map((v) => ({ ...baseParameters, [grid.name]: v }));
  }

  ns.resourceFactor = { resourceFactor, parameterOptions, SEARCH_GRID };
  if (typeof module !== "undefined") module.exports = ns.resourceFactor;
})(globalThis);
