(function (root) {
  const ns = (root.AISS = root.AISS || {});
  const aiLab = root.AISS.aiLab || require("./ai-lab.js");
  const formulas = root.AISS.formulas || require("./game-formulas.js");

  const TIERS = [["Bronze", "bronzeMb"], ["Silver", "silverMb"], ["Gold", "goldMb"]];
  const clampTo = (value, min, max) => Math.min(max, Math.max(min, value));

  function target(name, value, min, max, cap = max) {
    return { name, value: clampTo(value, min, Math.max(min, Math.min(max, cap))), min, max };
  }

  function ranges(type) {
    return new Map(aiLab.sliders(type).map((s) => [s.name, { min: s.min, max: s.max }]));
  }

  function sanitize(type, list) {
    const known = ranges(type);
    return (Array.isArray(list) ? list : [])
      .filter((t) => t && known.has(t.name) && typeof t.value === "number" && Number.isFinite(t.value))
      .map((t) => ({ ...target(t.name, t.value, known.get(t.name).min, known.get(t.name).max) }));
  }

  function targets(result, type) {
    if (!result || !result.feasible) return [];
    const maxima = (result.limits && result.limits.maxima) || {};
    const params = result.settings.parameters;
    return aiLab.sliders(type).map((s) => target(s.name, params[s.name], s.min, s.max, maxima[s.name] ?? s.max));
  }

  function pointFor(calibration, t) {
    if (![t.value, t.min, t.max, calibration.left, calibration.right, calibration.y].every(Number.isFinite)) return null;
    const share = t.max > t.min ? clampTo((t.value - t.min) / (t.max - t.min), 0, 1) : 0;
    return { x: Math.round(calibration.left + share * (calibration.right - calibration.left)), y: Math.round(calibration.y) };
  }

  function manualChecklist(result) {
    if (!result || !result.feasible) return [];
    const precision = formulas.PRECISION[result.precision];
    const shape = result.architecture;
    const tierPct = (result.data && result.data.tierPct) || {};
    const pctText = (v) => `${Math.round(v * 10) / 10}%`;
    return [
      `Depth: ${pctText(shape.depthPercent)}`,
      `Width: ${pctText(shape.widthPercent)}`,
      ...TIERS.map(([name, key]) => `${name} data: ${pctText(tierPct[key] || 0)}`),
      `Architecture: ${result.settings.architecture.name || "None"}`,
      `Dataset: ${(result.data && result.data.profileId) || "None"}`,
      `Deployment: ${precision ? precision.label : result.precision}`,
      ...(result.edge ? ["Edge model: on"] : []),
    ];
  }

  ns.applyTargets = { targets, sanitize, pointFor, manualChecklist };
  if (typeof module !== "undefined") module.exports = ns.applyTargets;
})(globalThis);
