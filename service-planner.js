(function (root) {
  const ns = (root.AISS = root.AISS || {});
  const formulas = root.AISS.formulas || require("./game-formulas.js");
  const architectures = root.AISS.architectures || require("./architectures.js");

  const PLANS = [
    { type: 3, name: "Free", minParamsB: 0 },
    { type: 4, name: "Basic", minParamsB: 7 },
    { type: 0, name: "Standard", minParamsB: 30 },
    { type: 1, name: "Pro", minParamsB: 130 },
    { type: 2, name: "Enterprise", minParamsB: 300 },
  ];
  const FREE_MODEL_PARAMS_B = 3;
  const FEATURE_MODEL_TYPE = { 0: "LLM", 1: "Vision", 3: "Speech" };
  const SERVABLE_TYPES = new Set(Object.values(FEATURE_MODEL_TYPE));
  const PRECISION_BY_MODE = ["FourBit", "EightBit", "Float16"];
  const UPGRADES = ["FourBit", "EightBit", "Float16"];
  const ACTION_ORDER = { live: 0, deploy: 1, train: 2 };
  const DEFAULT_OPTIONS = { plans: [3, 4], share: true, reservePct: 50 };

  const planByType = (type) => PLANS.find((p) => p.type === type);

  function readVault(save) {
    return (save.ModelRecords || [])
      .filter((r) => !r.IsDevelopmentComparisonModel && !r.Diverged && SERVABLE_TYPES.has(r.ModelType))
      .map((r) => ({
        id: String(r.RunId), name: r.ModelName, type: r.ModelType, architecture: r.ArchitectureId, paramsB: r.ModelParamsB,
        ip: r.IpGain, precision: PRECISION_BY_MODE[r.DeploymentQuantization] || "FourBit",
        cu: r.DeploymentComputeUnits, vramGb: r.DeploymentVramGb,
      }));
  }

  function readLive(save) {
    const live = new Set();
    let cu = 0;
    let vramGb = 0;
    for (const s of save.Services || []) {
      cu += s.reservedCu || 0;
      vramGb += s.reservedVramGb || 0;
      for (const p of s.plans || []) {
        if (!p.isEnabled) continue;
        for (const f of p.features || []) if (f.isEnabled && f.assignedModelId) live.add(String(f.assignedModelId));
      }
    }
    return { modelIds: live, cu, vramGb };
  }

  function readTypes(save, vault) {
    const fromSlots = (save.Services || []).flatMap((s) => s.featureSlots || [])
      .filter((f) => f.isConfigured && f.isEnabled && FEATURE_MODEL_TYPE[f.featureType])
      .map((f) => FEATURE_MODEL_TYPE[f.featureType]);
    const types = fromSlots.length ? fromSlots : vault.map((m) => m.type);
    const unique = [...new Set(types)];
    return unique.length ? unique : ["Vision"];
  }

  function readSetup(save, installed) {
    const vault = readVault(save);
    return {
      hardware: { cu: installed.cu, vramGb: installed.vramGb },
      vault,
      live: readLive(save),
      types: readTypes(save, vault),
      research: save.UnlockedResearchIds || [],
      enabledPlans: (save.Services || []).flatMap((s) => s.plans || []).filter((p) => p.isEnabled).map((p) => p.planType),
    };
  }

  function bestArchitecture(type, research) {
    return architectures.available(type, research)
      .reduce((best, a) => (!best || architectures.multipliers(a).ip > architectures.multipliers(best).ip ? a : best), null);
  }

  function outdatedBy(model, best) {
    if (!best) return null;
    const current = architectures.multipliers(architectures.byId(model.architecture) || architectures.NEUTRAL).ip;
    const better = architectures.multipliers(best).ip;
    return better > current * 1.001 ? { architecture: best, ipGain: better / current } : null;
  }

  function groupsFor(plans, share) {
    const chosen = PLANS.filter((p) => plans.includes(p.type));
    if (share && chosen.length) return [{ plans: chosen, needParamsB: Math.max(...chosen.map((p) => p.minParamsB)) }];
    return chosen.map((p) => ({ plans: [p], needParamsB: p.minParamsB }));
  }

  function pickExisting(vault, type, needParamsB, taken) {
    return vault
      .filter((m) => m.type === type && m.paramsB >= needParamsB && !taken.has(m.id))
      .sort((a, b) => a.cu - b.cu || b.ip - a.ip)[0] || null;
  }

  function rowsFor(setup, type, options) {
    const best = bestArchitecture(type, setup.research);
    const taken = new Set();
    return groupsFor(options.plans, options.share).map((group) => {
      const model = pickExisting(setup.vault, type, group.needParamsB, taken);
      if (model) {
        taken.add(model.id);
        const action = setup.live.modelIds.has(model.id) ? "live" : "deploy";
        return { type, plans: group.plans, action, model, paramsB: model.paramsB, precision: model.precision, cu: model.cu, vramGb: model.vramGb, outdated: outdatedBy(model, best) };
      }
      const paramsB = Math.max(group.needParamsB, FREE_MODEL_PARAMS_B);
      const serving = formulas.deploymentResources(paramsB, "FourBit");
      return { type, plans: group.plans, action: "train", model: null, paramsB, precision: "FourBit", ...serving, architecture: best, outdated: null };
    });
  }

  function fitWithinBudget(rows, budget) {
    const used = { cu: 0, vramGb: 0 };
    const ordered = [...rows].sort((a, b) => ACTION_ORDER[a.action] - ACTION_ORDER[b.action] || a.cu - b.cu);
    for (const row of ordered) {
      row.fits = used.cu + row.cu <= budget.cu && used.vramGb + row.vramGb <= budget.vramGb;
      if (row.fits) { used.cu += row.cu; used.vramGb += row.vramGb; }
      else row.short = { cu: Math.max(0, used.cu + row.cu - budget.cu), vramGb: Math.max(0, used.vramGb + row.vramGb - budget.vramGb) };
    }
    return used;
  }

  function upgradePrecision(rows, used, budget) {
    const trainable = rows.filter((r) => r.action === "train" && r.fits).sort((a, b) => a.vramGb - b.vramGb);
    for (const step of UPGRADES.slice(1)) {
      for (const row of trainable) {
        const next = formulas.deploymentResources(row.paramsB, step);
        if (used.vramGb - row.vramGb + next.vramGb > budget.vramGb) continue;
        used.vramGb += next.vramGb - row.vramGb;
        Object.assign(row, { precision: step, vramGb: next.vramGb });
      }
    }
  }

  function planServices(setup, rawOptions) {
    const options = { ...DEFAULT_OPTIONS, ...rawOptions };
    const keep = 1 - Math.min(90, Math.max(0, options.reservePct)) / 100;
    const budget = { cu: setup.hardware.cu * keep, vramGb: setup.hardware.vramGb * keep };
    const rows = setup.types.flatMap((type) => rowsFor(setup, type, options));
    const used = fitWithinBudget(rows, budget);
    if (rows.every((r) => r.fits)) upgradePrecision(rows, used, budget);
    return {
      options, budget, rows,
      used,
      leftForTraining: { cu: setup.hardware.cu - used.cu, vramGb: setup.hardware.vramGb - used.vramGb },
      current: { cu: setup.live.cu, vramGb: setup.live.vramGb },
      hardware: setup.hardware,
    };
  }

  function defaultOptions(setup) {
    const plans = [...new Set(setup.enabledPlans)];
    return { ...DEFAULT_OPTIONS, plans: plans.length ? plans : DEFAULT_OPTIONS.plans };
  }

  ns.servicePlanner = { PLANS, planByType, readSetup, planServices, defaultOptions };
  if (typeof module !== "undefined") module.exports = ns.servicePlanner;
})(globalThis);
