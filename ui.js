(function (root) {
  const { saveReader, optimizer, diagnosis, formulas, modelTypes, architectures, render } = root.AISS;
  const $ = (id) => document.getElementById(id);
  const base64ToBytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  let inventory = null;

  function show(id, html) {
    $(id).hidden = false;
    $(id).innerHTML = html;
  }

  async function loadBytes(bytes, label) {
    try {
      inventory = saveReader.extractInventory(await saveReader.decryptSave(bytes));
      $("save-status").textContent = label;
      show("inventory", render.inventoryHtml(inventory));
      preselectFromLastRun();
      $("request").hidden = false;
      $("assumptions").hidden = false;
      runRecommendation();
    } catch (err) {
      const reason = err.name === "SaveError" ? err.message : "Unexpected error reading the save.";
      $("save-status").innerHTML = `<span class="bad">Couldn't read save: ${render.escapeHtml(reason)}</span> Close the game's save screen and relaunch, or use “Change save…”.`;
    }
  }

  function preselectFromLastRun() {
    const last = inventory.lastRun || {};
    const form = $("request");
    if (modelTypes.TYPES[last.type]) form.elements.type.value = last.type;
    fillArchitectures();
  }

  function fillArchitectures() {
    const form = $("request");
    const unlocked = new Set((inventory && inventory.research) || []);
    const previous = form.elements.architecture.value;
    const options = architectures.forType(form.elements.type.value).map((a) =>
      `<option value="${a.id}"${unlocked.has(a.id) ? "" : " disabled"}>${render.escapeHtml(a.name)}${unlocked.has(a.id) ? "" : " (needs research)"}</option>`);
    form.elements.architecture.innerHTML = `<option value="Auto">Auto (best researched)</option>${options.join("")}`;
    form.elements.architecture.value = [...form.elements.architecture.options].some((o) => o.value === previous && !o.disabled) ? previous : "Auto";
  }

  function runRecommendation() {
    const form = new FormData($("request"));
    inventory.cooling.quality = Number(form.get("cooling")) || 1;
    const request = {
      type: form.get("type"), precision: form.get("precision"), architectureId: form.get("architecture"),
      targetParamsB: Math.max(0.1, Number(form.get("size")) || 1), maxFailure: (Number(form.get("maxFailure")) || 5) / 100,
    };
    const result = optimizer.recommend(inventory, request);
    show("result", render.resultHtml(request, result, inventory));
    show("findings", render.findingsHtml(diagnosis.diagnose(inventory, request, result)));
  }

  function init() {
    $("request").elements.type.innerHTML = Object.entries(modelTypes.TYPES)
      .map(([id, def]) => `<option value="${id}">${render.escapeHtml(def.label)}</option>`).join("");
    $("assumptions").querySelector("ul").innerHTML = formulas.ASSUMPTIONS.concat([
      "Cooling isn't read from the save yet; set it in the form (1 = normal).",
      "Image Generation can use your Vision data at 60%; Edge AI can use all of it.",
    ]).map((a) => `<li>${render.escapeHtml(a)}</li>`).join("");
    $("request").addEventListener("submit", (e) => { e.preventDefault(); runRecommendation(); });
    $("request").addEventListener("change", (e) => {
      if (e.target.name === "type") fillArchitectures();
      if (inventory) runRecommendation();
    });
    $("save-picker").addEventListener("change", async (e) => {
      const file = e.target.files[0];
      if (file) await loadBytes(new Uint8Array(await file.arrayBuffer()), `${file.name} · picked manually`);
    });
    const snap = root.AISS_SAVE;
    if (snap && snap.base64) {
      const when = new Date(snap.modified).toLocaleString();
      loadBytes(base64ToBytes(snap.base64), `${snap.path.split(/[\\/]/).pop()} · saved ${when}`);
    } else {
      $("save-status").textContent = "No save loaded. Open this page with “Open Advisor.cmd”, or use “Change save…” and pick your save_N.dat.";
    }
  }

  init();
})(globalThis);
