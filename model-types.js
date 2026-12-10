(function (root) {
  const ns = (root.AISS = root.AISS || {});

  const DATASET_DOMAINS = { 1: "vision", 2: "speech", 3: "text", 4: "imagegen", 5: "edge", 6: "behavior", 7: "multimodal" };
  const DOMAIN_LABELS = { vision: "Vision", speech: "Speech/Audio", text: "Text", imagegen: "Image generation", edge: "Edge", behavior: "Behavior", multimodal: "Multimodal" };

  const TYPES = {
    LLM: { label: "Large Language Model", domain: "text", trainingDomain: 1, transfers: {} },
    Vision: { label: "Computer Vision (CV)", domain: "vision", trainingDomain: 0, transfers: {} },
    Speech: { label: "Speech / Audio", domain: "speech", trainingDomain: 2, transfers: {} },
    ImageGen: { label: "Image Generation", domain: "imagegen", trainingDomain: 3, transfers: { vision: 0.6 } },
    Edge: { label: "Edge AI", domain: "edge", trainingDomain: 4, transfers: { vision: 1 } },
    RL: { label: "Reinforcement Learning", domain: "behavior", trainingDomain: 5, transfers: {} },
    Multimodal: { label: "Multimodal Engine", domain: "multimodal", trainingDomain: 6, transfers: {} },
  };

  const TIERS = ["bronzeMb", "silverMb", "goldMb"];

  function get(type) {
    const def = TYPES[type];
    if (!def) throw new Error(`unsupported type: ${type}`);
    return def;
  }

  function usableData(datasets, type) {
    const def = get(type);
    const sources = { [def.domain]: 1, ...def.transfers };
    const out = { bronzeMb: 0, silverMb: 0, goldMb: 0 };
    for (const [domain, efficiency] of Object.entries(sources)) {
      for (const tier of TIERS) out[tier] += ((datasets[domain] || {})[tier] || 0) * efficiency;
    }
    return out;
  }

  ns.modelTypes = { TYPES, DATASET_DOMAINS, DOMAIN_LABELS, get, usableData };
  if (typeof module !== "undefined") module.exports = ns.modelTypes;
})(globalThis);
