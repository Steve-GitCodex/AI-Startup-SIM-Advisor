(function (root) {
  const ns = (root.AISS = root.AISS || {});

  const LINEAR_TERM_BY_TYPE = { LLM: 50000, SPEECH: 16000, AUDIO: 16000, MULTIMODAL: 80000 };
  const DEFAULT_CONTEXT_PERCENT = 50;
  const PERCENT_STEP = 0.5;
  const OVERSHOOT = 0.02;
  const IMBALANCE_WEIGHT = 0.001;

  const { clamp, clamp01 } = root.AISS.formulas || require("./game-formulas.js");
  const fraction = (percent) => clamp01(percent / 100);

  function roundHalfEven(x) {
    const r = Math.round(x);
    return Math.abs(x % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r;
  }

  const depthBlocks = (percent) => clamp(roundHalfEven((fraction(percent) * 184 + 8) * 0.25) * 4, 8, 192);

  function widthDimension(percent) {
    const exponent = 9 + (15 - 9) * fraction(percent);
    return clamp(roundHalfEven(2 ** exponent / 256) * 256, 512, 32768);
  }

  function paramsB(type, depthPercent, widthPercent, contextPercent = DEFAULT_CONTEXT_PERCENT) {
    const depth = depthBlocks(depthPercent);
    const width = widthDimension(widthPercent);
    const linear = width * (LINEAR_TERM_BY_TYPE[String(type).toUpperCase()] || 0);
    const contextFactor = fraction(contextPercent) * 0.45 + 0.8;
    const raw = ((depth * 12 * width * width + linear) / 1e9) * contextFactor;
    return Math.round(clamp(raw, 0.03, 2000) * 10) / 10;
  }

  function balancedArchitecture(type, targetParamsB, caps = {}) {
    const depthMax = caps.depthMax ?? 100;
    const widthMax = caps.widthMax ?? 100;
    const ceiling = targetParamsB * (1 + OVERSHOOT);
    let best = null;
    for (let depth = 0; depth <= depthMax; depth += PERCENT_STEP) {
      for (let width = 0; width <= widthMax; width += PERCENT_STEP) {
        const size = paramsB(type, depth, width);
        const fits = size >= targetParamsB && size <= ceiling;
        const cost = Math.abs(size - targetParamsB) / targetParamsB + IMBALANCE_WEIGHT * Math.abs(depth - width);
        const rank = [fits ? 0 : 1, cost];
        if (!best || isBefore(rank, best.rank)) best = { rank, depth, width, size };
      }
    }
    return {
      depthPercent: best.depth, widthPercent: best.width, paramsB: best.size,
      depthBlocks: depthBlocks(best.depth), widthDimension: widthDimension(best.width),
    };
  }

  const isBefore = (a, b) => {
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i];
    return false;
  };

  const largestParamsB = (type, caps = {}) => paramsB(type, caps.depthMax ?? 100, caps.widthMax ?? 100);

  ns.modelSizing = { depthBlocks, widthDimension, paramsB, balancedArchitecture, largestParamsB };
  if (typeof module !== "undefined") module.exports = ns.modelSizing;
})(globalThis);
