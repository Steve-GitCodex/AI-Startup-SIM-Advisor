(function (root) {
  const ns = (root.AISS = root.AISS || {});
  const { clamp } = root.AISS.formulas || require("./game-formulas.js");
  const research = root.AISS.research || require("./research.js");

  const FIELDS = new Set(["Vision", "Speech", "LLM", "ImageGen", "RL"]);
  const UNLOCK = "METHOD_EDGE_HUMAN";
  const FLOOR = 0.1;
  const MAX_FAILURE_SHIFT = 0.5;
  const TRAINING_VRAM = 0.5;
  const CAPS = [["PAPER_EDGE_TERNARY_TRANSFORMER", 30], ["PAPER_EDGE_DISTILLATION", 10]];
  const BASE_CAP_B = 4;
  const IP_KEPT = [["PAPER_EDGE_AWQ", 0.95], ["PAPER_EDGE_NESTED_TRANSFORMER", 0.92]];
  const BASE_IP_KEPT = 0.85;

  const has = (ids, id) => (ids || []).includes(id);
  const firstMatch = (ids, table, fallback) => (table.find(([id]) => has(ids, id)) || [null, fallback])[1];

  const supports = (type) => FIELDS.has(type);
  const isUnlocked = (ids) => has(ids, UNLOCK);
  const canUse = (type, ids) => supports(type) && isUnlocked(ids);
  const paramCapB = (ids) => firstMatch(ids, CAPS, BASE_CAP_B);

  function trainingModifiers(ids) {
    const base = research.modifiers("Edge", ids, null);
    return {
      ip: Math.max(FLOOR, firstMatch(ids, IP_KEPT, BASE_IP_KEPT) * base.ip),
      time: Math.max(FLOOR, base.time),
      vram: Math.max(FLOOR, TRAINING_VRAM * base.vram),
      failure: clamp(base.failure, -MAX_FAILURE_SHIFT, MAX_FAILURE_SHIFT),
    };
  }

  function combine(typeMods, edgeMods) {
    return {
      ip: Math.max(FLOOR, typeMods.ip * edgeMods.ip),
      time: Math.max(FLOOR, typeMods.time * edgeMods.time),
      vram: Math.max(FLOOR, typeMods.vram * edgeMods.vram),
      failure: clamp(typeMods.failure + edgeMods.failure, -MAX_FAILURE_SHIFT, MAX_FAILURE_SHIFT),
    };
  }

  ns.edge = { supports, isUnlocked, canUse, paramCapB, trainingModifiers, combine };
  if (typeof module !== "undefined") module.exports = ns.edge;
})(globalThis);
