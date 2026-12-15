(function (root) {
  const ns = (root.AISS = root.AISS || {});
  const optimizer = root.AISS.optimizer || require("./optimizer.js");
  const architectures = root.AISS.architectures || require("./architectures.js");
  const actionCosts = root.AISS.actionCosts || require("./action-costs.js");

  const MAX_STEPS = 3;
  const OVERFIT_RISKY = 0.3;

  const ipOf = (result) => (result && result.feasible ? result.projection.TotalIpGain : 0);
  const isRisky = (result) => !result.feasible || result.projection.OverfitRisk >= OVERFIT_RISKY;

  function freeCandidates(request) {
    const out = [];
    if (request.targetParamsB > 0) out.push({ kind: "free", label: "Let the advisor pick the size (Auto)", request: { ...request, targetParamsB: undefined } });
    if (request.architectureId && request.architectureId !== "Auto") out.push({ kind: "free", label: "Let the advisor pick the architecture (Auto)", request: { ...request, architectureId: undefined } });
    return out;
  }

  function researchCandidates(inventory, request) {
    const owned = new Set(inventory.research);
    return architectures.forType(request.type)
      .filter((a) => !owned.has(a.id))
      .map((a) => ({ arch: a, info: actionCosts.research(a.id) }))
      .filter(({ info }) => info && info.level <= inventory.facilityLevel && (!info.requires || owned.has(info.requires)))
      .map(({ arch, info }) => ({
        kind: "research", id: arch.id, label: `Research ${arch.name}${info.tasks ? ` (then ${info.tasks} tasks)` : ""}`,
        inventory: { ...inventory, research: [...inventory.research, arch.id] }, request: { ...request, architectureId: arch.id },
      }));
  }

  function suggest(inventory, request, result) {
    const baseIp = ipOf(result);
    const scored = [...freeCandidates(request), ...researchCandidates(inventory, request)]
      .map((c) => ({ c, cost: actionCosts.costOf(c) }))
      .filter(({ cost }) => cost !== null && cost <= inventory.cash)
      .map(({ c, cost }) => {
        const ipGain = ipOf(optimizer.recommend(c.inventory || inventory, c.request)) - baseIp;
        return { kind: c.kind, id: c.id, label: c.label, ipGain, cost, perDollar: cost > 0 ? ipGain / cost : Infinity };
      })
      .filter((s) => s.ipGain > 0);
    const free = scored.filter((s) => s.cost === 0).sort((a, b) => b.ipGain - a.ipGain);
    const paid = scored.filter((s) => s.cost > 0).sort((a, b) => b.perDollar - a.perDollar);
    return [...free, ...paid].slice(0, MAX_STEPS);
  }

  ns.nextSteps = { suggest, isRisky, OVERFIT_RISKY };
  if (typeof module !== "undefined") module.exports = ns.nextSteps;
})(globalThis);
