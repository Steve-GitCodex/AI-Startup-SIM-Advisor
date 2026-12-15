(function (root) {
  const ns = (root.AISS = root.AISS || {});
  const MAGIC = [65, 73, 83, 65, 86, 69, 50, 0];
  const TAG_LEN = 32;
  const IV = "99-P3rs1st3nc3-X";
  const SAVE_KEY_PHRASE = "AIStartupSimulator::Persistence::SaveKey::v1";
  const AUTH_KEY_PHRASE = "AIStartupSimulator::Persistence::AuthKey::v1";
  const { DATASET_DOMAINS } = root.AISS.modelTypes || require("./model-types.js");
  const DOMAIN_BY_PREFIX = { vision: 1, audio: 2, text: 3 };
  const PRECISION_BY_MODE = ["FourBit", "EightBit", "Float16"];
  const TIER_BY_STAGE = ["bronzeMb", "silverMb", "goldMb"];

  class SaveError extends Error {
    constructor(code, message) {
      super(message);
      this.name = "SaveError";
      this.code = code;
    }
  }

  const utf8 = (s) => new TextEncoder().encode(s);
  const sha256 = async (s) => new Uint8Array(await crypto.subtle.digest("SHA-256", utf8(s)));

  async function decryptSave(bytes) {
    if (bytes.length < MAGIC.length + TAG_LEN + 16 || MAGIC.some((b, i) => bytes[i] !== b)) {
      throw new SaveError("bad-magic", "Not an AI Startup Simulator save, or the save format changed.");
    }
    const tag = bytes.slice(MAGIC.length, MAGIC.length + TAG_LEN);
    const ciphertext = bytes.slice(MAGIC.length + TAG_LEN);
    const authKey = await crypto.subtle.importKey("raw", await sha256(AUTH_KEY_PHRASE), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    if (!(await crypto.subtle.verify("HMAC", authKey, tag, ciphertext))) {
      throw new SaveError("bad-tag", "Save failed its integrity check (being written, corrupted, or a new game version).");
    }
    const aesKey = await crypto.subtle.importKey("raw", await sha256(SAVE_KEY_PHRASE), "AES-CBC", false, ["decrypt"]);
    const plain = await crypto.subtle.decrypt({ name: "AES-CBC", iv: utf8(IV) }, aesKey, ciphertext);
    try {
      return JSON.parse(new TextDecoder().decode(plain));
    } catch {
      throw new SaveError("bad-json", "Save decrypted but its contents could not be read.");
    }
  }

  function extractGpus(save) {
    const loose = (save.HardwareLayout && save.HardwareLayout.LooseGpus) || [];
    return loose
      .filter((g) => g.BoardState && g.BoardState.GpuPrefabId)
      .map((g) => ({ name: g.BoardState.DisplayName, cu: g.BoardState.ComputeUnits || 0, vramGb: g.BoardState.VramGb || 0, installed: Boolean(g.CarrierBoardSlotPath) }));
  }

  const sum = (gpus, field) => gpus.reduce((s, g) => s + g[field], 0);

  function extractPacks(save) {
    return (save.DatasetPacks || []).map((pack) => ({
      profileId: pack.ProfileId || "",
      domain: DATASET_DOMAINS[pack.LegacyDomain ?? DOMAIN_BY_PREFIX[String(pack.ProfileId || "").split(".")[0]]],
      tier: TIER_BY_STAGE[pack.Stage],
      mb: pack.AmountMb || 0,
    })).filter((p) => p.domain && p.tier);
  }

  function extractDatasets(packs) {
    const datasets = {};
    for (const domain of Object.values(DATASET_DOMAINS)) datasets[domain] = { bronzeMb: 0, silverMb: 0, goldMb: 0 };
    for (const p of packs) datasets[p.domain][p.tier] += p.mb;
    return datasets;
  }

  function extractLastRun(save) {
    const lab = save.AiLab || {};
    const names = lab.ParameterNames || [];
    const values = lab.ParameterValues || [];
    const parameters = Object.fromEntries(names.map((n, i) => [n, values[i]]));
    const pct = (v) => (Number.isFinite(v) ? v : 100);
    return {
      type: lab.Type, edge: Boolean(lab.Edge), precision: PRECISION_BY_MODE[lab.Quantization] || "FourBit", architecture: lab.Architecture || null,
      scale: lab.Scale, depth: lab.Depth, width: lab.Width, parameters, projection: lab.Projection || null,
      dataset: lab.Dataset || null, tierPct: { bronzeMb: pct(lab.Bronze), silverMb: pct(lab.Silver), goldMb: pct(lab.Gold) }, cuPct: pct(lab.Cu),
    };
  }

  function extractInventory(save) {
    const all = extractGpus(save);
    const gpus = all.filter((g) => g.installed);
    const spares = all.filter((g) => !g.installed);
    const services = save.Services || [];
    const packs = extractPacks(save);
    const installed = { cu: sum(gpus, "cu"), vramGb: sum(gpus, "vramGb") };
    const reserved = { cu: services.reduce((t, x) => t + (x.reservedCu || 0), 0), vramGb: services.reduce((t, x) => t + (x.reservedVramGb || 0), 0) };
    return {
      gpus,
      installed,
      reserved,
      totalCu: Math.max(0, installed.cu - reserved.cu),
      totalVramGb: Math.max(0, installed.vramGb - reserved.vramGb),
      maxSingleVramGb: gpus.reduce((m, g) => Math.max(m, g.vramGb), 0),
      spareGpus: { count: spares.length, cu: sum(spares, "cu"), vramGb: sum(spares, "vramGb") },
      datasets: extractDatasets(packs),
      packs,
      research: save.UnlockedResearchIds || [],
      cash: Math.max(0, save.WalletBalance || 0),
      facilityLevel: save.FacilityLevel || 1,
      cooling: { quality: 1, stabilityBonus: 0 },
      lastRun: extractLastRun(save),
      mining: extractMining(save),
    };
  }

  function extractMining(save) {
    const state = (save.MiningCoinStates || []).find((c) => c.CoinId === save.MiningCoinId);
    const cu = state ? Math.max(0, state.AllocatedComputeUnits || 0) : 0;
    const earning = (save.DailyMinedCoinValue || 0) > 0 || ((save.HomeMorningBrief || {}).MinedCoinValue || 0) > 0;
    const running = state && typeof state.Running === "boolean" ? state.Running : earning;
    return { coinId: save.MiningCoinId || null, cu, active: cu > 0 && running, yields: Boolean(save.MiningYieldsCompute) };
  }

  ns.saveReader = { decryptSave, extractInventory, SaveError };
  if (typeof module !== "undefined") module.exports = ns.saveReader;
})(globalThis);
