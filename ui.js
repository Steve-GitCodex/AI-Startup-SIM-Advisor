(function (root) {
  const { saveReader, saveSource, optimizer, diagnosis, formulas, modelTypes, architectures, render, renderPanels, money, renderMoney, servicePlanner, renderServices, calibration } = root.AISS;
  const FORECAST_KEY = "aiss-advisor-forecast-calibration";
  const SERVICES_KEY = "aiss-advisor-services";
  const TAB_KEY = "aiss-advisor-tab";
  const EXTRA_NOTES = [
    "Cooling isn't read from the save yet; set it under Advanced (1 = normal).",
    "Image Generation can use your Vision data at 60%; Edge AI can use all of it.",
  ];
  let activeTab = location.hash.slice(1) || localStorage.getItem(TAB_KEY) || "plan";
  let lastView = null;
  const $ = (id) => document.getElementById(id);
  const SLOT_KEY = "aiss-advisor-slot";
  const decoded = new Map();
  let inventory = null;
  let moneyView = null;
  let serviceSetup = null;
  let serviceOptions = null;
  let currentSlot = null;
  let manualFile = false;

  function showSave(save, label, isNewPlaythrough) {
    inventory = saveReader.extractInventory(save);
    moneyView = money.analyze(save);
    inventory.forecastCalibration = storedForecasts();
    serviceSetup = servicePlanner.readSetup(save, inventory.installed);
    serviceOptions = savedServiceOptions() || servicePlanner.defaultOptions(serviceSetup);
    $("save-status").textContent = label;
    if (isNewPlaythrough) preselectFromLastRun(); else fillArchitectures();
    $("request").hidden = false;
    $("main").hidden = false;
    runRecommendation();
  }

  function storedForecasts() {
    try { return JSON.parse(localStorage.getItem(FORECAST_KEY)) || {}; } catch { return {}; }
  }

  function parseClock(text) {
    const parts = String(text || "").trim().split(":").map(Number);
    if (!parts.length || parts.some((n) => !Number.isFinite(n))) return NaN;
    return parts.reduce((t, n) => t * 60 + n, 0) / render.GAME_SECONDS_PER_SECOND;
  }

  function saveForecast(form) {
    const { request, result } = lastView;
    const raw = optimizer.evaluate(inventory, { ...request, precision: result.precision }, result.settings, calibration.NEUTRAL);
    const game = {
      vramGb: Number(form.elements.vram.value), seconds: parseClock(form.elements.time.value), ip: Number(form.elements.ip.value),
      failure: form.elements.failure.value === "" ? NaN : Number(form.elements.failure.value) / 100,
    };
    const all = storedForecasts();
    all[request.type] = calibration.fromForecast(request.type, raw, game);
    localStorage.setItem(FORECAST_KEY, JSON.stringify(all));
    inventory.forecastCalibration = all;
    runRecommendation();
  }

  function resetForecast() {
    const all = storedForecasts();
    delete all[lastView.request.type];
    localStorage.setItem(FORECAST_KEY, JSON.stringify(all));
    inventory.forecastCalibration = all;
    runRecommendation();
  }

  function savedServiceOptions() {
    try { return JSON.parse(localStorage.getItem(SERVICES_KEY)); } catch { return null; }
  }

  function readServiceForm(form) {
    serviceOptions = {
      plans: [...form.querySelectorAll('input[name="plan"]:checked')].map((i) => Number(i.value)),
      share: form.elements.share.checked,
      reservePct: Number(form.elements.reserve.value) || 0,
    };
    localStorage.setItem(SERVICES_KEY, JSON.stringify(serviceOptions));
    renderTab();
  }

  function showError(err) {
    const reason = err && err.name === "SaveError" ? err.message : "Unexpected error reading the save.";
    $("save-status").innerHTML = `<span class="bad">Couldn't read save: ${render.escapeHtml(reason)}</span>`;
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
    lastView = { request, result, findings: diagnosis.diagnose(inventory, request, result) };
    $("summary").innerHTML = renderPanels.summaryHtml(inventory, request.type);
    renderTab();
  }

  function tabHtml(tab, { request, result, findings }) {
    if (tab === "data") return renderPanels.dataHtml(inventory, request.type);
    if (tab === "architecture") return renderPanels.architectureHtml(request.type, result, inventory);
    if (tab === "precision") return renderPanels.precisionHtml(result, inventory);
    if (tab === "hardware") return renderPanels.hardwareHtml(inventory);
    if (tab === "money") return renderMoney.moneyHtml(moneyView);
    if (tab === "services") return renderServices.servicesHtml(serviceSetup && servicePlanner.planServices(serviceSetup, serviceOptions));
    if (tab === "about") return `<div class="panel-box"><h3>How the numbers are made</h3><ul>${formulas.ASSUMPTIONS.concat(EXTRA_NOTES).map((a) => `<li>${render.escapeHtml(a)}</li>`).join("")}</ul></div>`;
    return render.planHtml(request, result, inventory, findings);
  }

  function renderTab() {
    for (const b of document.querySelectorAll(".tabs button")) b.classList.toggle("active", b.dataset.tab === activeTab);
    if (lastView) $("panel").innerHTML = tabHtml(activeTab, lastView);
  }

  async function refreshSlots(slots, changed) {
    for (const slot of changed) {
      try {
        decoded.set(slot, await saveReader.decryptSave(await saveSource.loadSlot(slot)));
      } catch {
        decoded.delete(slot);
      }
    }
    const remembered = Number(localStorage.getItem(SLOT_KEY));
    const selected = saveSource.pickSlot(slots, Number.isFinite(remembered) && localStorage.getItem(SLOT_KEY) !== null ? remembered : undefined);
    $("slot").innerHTML = slots.map((s) => `<option value="${s.slot}">${render.escapeHtml(saveSource.slotLabel(s, decoded.get(s.slot)))}</option>`).join("");
    $("slot").value = String(selected);
    $("slot-label").hidden = slots.length === 0;
    if (!manualFile && (selected !== currentSlot || changed.includes(selected))) showSlot(slots.find((s) => s.slot === selected), selected !== currentSlot);
  }

  function showSlot(slot, isNewPlaythrough) {
    const save = decoded.get(slot.slot);
    if (!save) return showError(null);
    currentSlot = slot.slot;
    const when = new Date(slot.modified).toLocaleTimeString();
    showSave(save, `${saveSource.slotLabel(slot, save)} · saved ${when} · updates automatically when you save in game`, isNewPlaythrough);
  }

  function initSlots() {
    let latest = [];
    $("slot").addEventListener("change", () => {
      localStorage.setItem(SLOT_KEY, $("slot").value);
      manualFile = false;
      refreshSlots(latest, []);
    });
    saveSource.watch(async (slots, changed) => {
      latest = slots;
      await refreshSlots(slots, changed);
    });
  }

  function init() {
    $("request").elements.type.innerHTML = Object.entries(modelTypes.TYPES)
      .map(([id, def]) => `<option value="${id}">${render.escapeHtml(def.label)}</option>`).join("");
    for (const b of document.querySelectorAll(".tabs button")) {
      b.addEventListener("click", () => {
        activeTab = b.dataset.tab;
        localStorage.setItem(TAB_KEY, activeTab);
        renderTab();
      });
    }
    $("panel").addEventListener("submit", (e) => { if (e.target.id === "forecast-form") { e.preventDefault(); saveForecast(e.target); } });
    $("panel").addEventListener("click", (e) => { if (e.target.dataset.action === "reset-forecast") resetForecast(); });
    $("panel").addEventListener("change", (e) => { if (e.target.form && e.target.form.id === "svc-form") readServiceForm(e.target.form); });
    $("request").addEventListener("submit", (e) => { e.preventDefault(); runRecommendation(); });
    let typing = null;
    $("request").addEventListener("input", (e) => {
      if (e.target.tagName !== "INPUT" || !inventory) return;
      clearTimeout(typing);
      typing = setTimeout(runRecommendation, 250);
    });
    $("request").addEventListener("change", (e) => {
      if (e.target.name === "type") fillArchitectures();
      if (inventory) runRecommendation();
    });
    $("save-picker").addEventListener("change", async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        manualFile = true;
        currentSlot = null;
        showSave(await saveReader.decryptSave(new Uint8Array(await file.arrayBuffer())), `${file.name} · opened manually (won't auto-update)`, true);
      } catch (err) { showError(err); }
    });
    if (saveSource.served()) initSlots();
    else $("save-status").textContent = "Open the advisor with the desktop shortcut to see your playthroughs, or use “Open file…”.";
  }

  init();
})(globalThis);
