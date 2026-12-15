importScripts(
  "model-types.js", "game-formulas.js", "architectures.js", "resource-factor.js", "model-sizing.js", "research.js", "edge.js",
  "ai-lab.js", "lab-inputs.js", "cooling.js", "optimizer.js", "diagnosis.js", "data-quality.js", "action-costs.js", "next-steps.js", "compute.js",
);

self.onmessage = ({ data }) => {
  try {
    self.postMessage({ id: data.id, ok: true, value: self.AISS.compute[data.kind](data.payload) });
  } catch (err) {
    self.postMessage({ id: data.id, ok: false, error: String((err && err.message) || err) });
  }
};
