(function (root) {
  const ns = (root.AISS = root.AISS || {});
  const MAGIC = [65, 73, 83, 65, 86, 69, 50, 0];
  const TAG_LEN = 32;
  const IV = "99-P3rs1st3nc3-X";
  const SAVE_KEY_PHRASE = "AIStartupSimulator::Persistence::SaveKey::v1";
  const AUTH_KEY_PHRASE = "AIStartupSimulator::Persistence::AuthKey::v1";
  const DOMAIN_BY_PREFIX = { vision: "vision", audio: "speech", text: "text" };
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
      .map((g) => g.BoardState || {})
      .filter((b) => b.GpuPrefabId)
      .map((b) => ({ name: b.DisplayName, cu: b.ComputeUnits || 0, vramGb: b.VramGb || 0 }));
  }

  function extractDatasets(save) {
    const datasets = {};
    for (const domain of Object.values(DOMAIN_BY_PREFIX)) datasets[domain] = { bronzeMb: 0, silverMb: 0, goldMb: 0 };
    for (const pack of save.DatasetPacks || []) {
      const domain = DOMAIN_BY_PREFIX[String(pack.ProfileId || "").split(".")[0]];
      const tier = TIER_BY_STAGE[pack.Stage];
      if (domain && tier) datasets[domain][tier] += pack.AmountMb || 0;
    }
    return datasets;
  }

  function extractLastRun(save) {
    const lab = save.AiLab || {};
    const names = lab.ParameterNames || [];
    const values = lab.ParameterValues || [];
    const parameters = Object.fromEntries(names.map((n, i) => [n, values[i]]));
    return { type: lab.Type, scale: lab.Scale, depth: lab.Depth, width: lab.Width, parameters, projection: lab.Projection || null };
  }

  function extractInventory(save) {
    const gpus = extractGpus(save);
    return {
      gpus,
      totalCu: gpus.reduce((s, g) => s + g.cu, 0),
      totalVramGb: gpus.reduce((s, g) => s + g.vramGb, 0),
      maxSingleVramGb: gpus.reduce((m, g) => Math.max(m, g.vramGb), 0),
      datasets: extractDatasets(save),
      research: save.UnlockedResearchIds || [],
      cooling: { quality: 1, stabilityBonus: 0 },
      lastRun: extractLastRun(save),
    };
  }

  ns.saveReader = { decryptSave, extractInventory, SaveError };
  if (typeof module !== "undefined") module.exports = ns.saveReader;
})(globalThis);
