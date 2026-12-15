(function (root) {
  const ns = (root.AISS = root.AISS || {});
  const aiLab = root.AISS.aiLab || require("./ai-lab.js");
  const formulas = root.AISS.formulas || require("./game-formulas.js");

  const TIERS = [["Bronze", "bronzeMb"], ["Silver", "silverMb"], ["Gold", "goldMb"]];
  const clampTo = (value, min, max) => Math.min(max, Math.max(min, value));

  function target({ name, min, max, step }, value, cap = max) {
    return { name, value: clampTo(value, min, Math.max(min, Math.min(max, cap))), min, max, step };
  }

  function ranges(type) {
    return new Map(aiLab.sliders(type).map((s) => [s.name, s]));
  }

  function sanitize(type, list) {
    const known = ranges(type);
    return (Array.isArray(list) ? list : [])
      .filter((t) => t && known.has(t.name) && typeof t.value === "number" && Number.isFinite(t.value))
      .map((t) => target(known.get(t.name), t.value));
  }

  function targets(result, type) {
    if (!result || !result.feasible) return [];
    const maxima = (result.limits && result.limits.maxima) || {};
    const params = result.settings.parameters;
    return aiLab.sliders(type).map((s) => target(s, params[s.name], maxima[s.name] ?? s.max));
  }

  const STEP_MARGIN = 0.25;
  const shareOf = (value, min, max) => (max > min ? (value - min) / (max - min) : 0);

  function pointFor(calibration, t) {
    if (![t.value, t.min, t.max, calibration.left, calibration.right, calibration.y].every(Number.isFinite)) return null;
    const aim = t.value >= t.max ? t.max : t.value + STEP_MARGIN * (t.step > 0 ? t.step : 1);
    const share = clampTo(shareOf(aim, t.min, t.max), 0, 1);
    return { x: Math.round(calibration.left + share * (calibration.right - calibration.left)), y: Math.round(calibration.y) };
  }

  const BUTTON_GAP_LEFT = 21.5 / 1077.5;
  const BUTTON_GAP_RIGHT = 17 / 1077.5;

  function rowsFromButtons(minusFirst, plusFirst, minusLast, count) {
    const span = plusFirst.x - minusFirst.x;
    const left = minusFirst.x + BUTTON_GAP_LEFT * span;
    const right = plusFirst.x - BUTTON_GAP_RIGHT * span;
    const firstY = (minusFirst.y + plusFirst.y) / 2;
    const gap = count > 1 ? (minusLast.y - firstY) / (count - 1) : 0;
    return Array.from({ length: count }, (_, i) => ({ left, right, y: Math.round(firstY + gap * i) }));
  }

  ns.applyTargets = { targets, sanitize, pointFor, rowsFromButtons };
  if (typeof module !== "undefined") module.exports = ns.applyTargets;
})(globalThis);
