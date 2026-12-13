(function (root) {
  const ns = (root.AISS = root.AISS || {});
  const load = (key, file) => root.AISS[key] || (typeof require !== "undefined" && require(file));
  const formulas = load("formulas", "./game-formulas.js");
  const rf = load("resourceFactor", "./resource-factor.js");
  const architectures = load("architectures", "./architectures.js");
  const research = load("research", "./research.js");
  const edge = load("edge", "./edge.js");
  const modelTypes = load("modelTypes", "./model-types.js");

  const FULL = { quality: 1, stabilityBonus: 0, inferred: false };
  const TOLERANCE = 1e-4;
  const BISECT_ROUNDS = 40;

  const DEFAULT_BATCH_SIZE = 32;
  const VRAM_MATCH = 0.01;

  const belongsToRun = (game, p) =>
    game.Epochs === p.Epochs && game.BatchSize === (p["Batch Size"] ?? DEFAULT_BATCH_SIZE);

  function replayLastRun(inventory) {
    const run = inventory.lastRun || {};
    const game = run.projection;
    const p = run.parameters || {};
    if (!game || !modelTypes.TYPES[run.type] || !(game.VramPressure > 0) || !(game.TotalVolumeMb > 0)) return null;
    if (!belongsToRun(game, p)) return null;
    const totalVramGb = game.RequiredVramGb / game.VramPressure;
    const base = {
      ...formulas.tuningProfile(run.type), labSteps: true, domainType: modelTypes.get(run.type).trainingDomain,
      bronzeMb: game.BronzeMb, silverMb: game.SilverMb, goldMb: game.GoldMb,
      epochs: game.Epochs, batchSize: game.BatchSize, learningRate: game.LearningRateFactor,
      modelParamsB: game.ModelSizeB, allocatedCu: game.AllocatedCu, totalVramGb,
      resourceFactor: rf.resourceFactor(run.type, p), regularization: p.Regularization, validationSplit: p["Validation Split"],
    };
    const arch = architectures.withShape(architectures.byId(run.architecture) || architectures.NEUTRAL, architectures.shapeMultipliers(run.depth, run.width));
    const typeMods = research.modifiers(run.type, inventory.research, run.architecture);
    const mods = run.edge ? edge.combine(typeMods, edge.trainingModifiers(inventory.research)) : typeMods;
    const projectAt = (quality) => research.applyResearch(
      architectures.applyTo(formulas.projectRaw({ ...base, coolingQuality: quality }), arch, totalVramGb), mods, totalVramGb,
    );
    if (Math.abs(projectAt(1).RequiredVramGb - game.RequiredVramGb) > VRAM_MATCH * game.RequiredVramGb) return null;
    return { instabilityAt: (quality) => projectAt(quality).InstabilityRisk, target: game.InstabilityRisk };
  }

  function infer(inventory) {
    const replay = replayLastRun(inventory);
    if (!replay || replay.instabilityAt(1) >= replay.target - TOLERANCE) return FULL;
    if (replay.instabilityAt(0) < replay.target - TOLERANCE) return FULL;
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < BISECT_ROUNDS; i++) {
      const mid = (lo + hi) / 2;
      if (replay.instabilityAt(mid) > replay.target) lo = mid;
      else hi = mid;
    }
    return { quality: Math.round(((lo + hi) / 2) * 1000) / 1000, stabilityBonus: 0, inferred: true };
  }

  const withInferred = (inventory) => ({ ...inventory, cooling: infer(inventory) });

  ns.cooling = { infer, withInferred };
  if (typeof module !== "undefined") module.exports = ns.cooling;
})(globalThis);
