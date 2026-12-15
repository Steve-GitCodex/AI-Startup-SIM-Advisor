(function (root) {
  const { saveReader, saveSource, cooling, formulas, modelTypes, architectures, render, renderPanels, money, renderMoney, servicePlanner, renderServices, gameVersion, renderHome, segmented, uiOverlay } = root.AISS;
  const SERVICES_KEY = "aiss-advisor-services";
  const VIEWS = ["home", "edit", "details", "money", "services"];
  let activeView = "home";
  let lastView = null;
  let stepsCache = { key: null, steps: null };
  const worker = typeof Worker === "function" && location.protocol.startsWith("http") ? new Worker("compute-worker.js") : null;
  const client = worker && root.AISS.computeClient.createComputeClient(worker);
  const compute = (kind, payload) => (client ? client.run(kind, payload) : new Promise((resolve) => setTimeout(() => resolve(root.AISS.compute[kind](payload)), 0)));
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
    inventory = cooling.withInferred(saveReader.extractInventory(save));
    moneyView = money.analyze(save);
    serviceSetup = servicePlanner.readSetup(save, inventory.installed);
    serviceOptions = savedServiceOptions() || servicePlanner.defaultOptions(serviceSetup);
    $("save-status").textContent = label;
    $("version-warning").innerHTML = gameVersion.warningHtml(gameVersion.check(save));
    if (isNewPlaythrough) preselectFromLastRun(); else fillArchitectures();
    $("main").hidden = false;
    $("footer").hidden = false;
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
    renderView();
  }

  function showError(err) {
    const reason = err && err.name === "SaveError" ? err.message : "Unexpected error reading the save.";
    $("save-status").innerHTML = `<span class="bad">Couldn't read save: ${render.escapeHtml(reason)}</span>`;
  }

  function preselectFromLastRun() {
    const last = inventory.lastRun || {};
    const form = $("request");
    if (modelTypes.TYPES[last.type]) form.elements.type.value = last.type;
    form.elements.edge.checked = Boolean(last.edge);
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

  function showHardwareEstimate(hw) {
    if (!hw) return;
    const fields = $("request").elements;
    fields.cuPct.placeholder = `From your save: ${render.fmt(hw.cuPct)}`;
    fields.availableCu.placeholder = `Estimated: ${render.fmt(hw.estimate.cu)}`;
    fields.availableVramGb.placeholder = `Estimated: ${render.fmt(hw.estimate.vramGb)}`;
  }

  function runRecommendation() {
    const form = new FormData($("request"));
    const request = {
      type: form.get("type"), edge: form.get("edge") === "on", precision: form.get("precision"), architectureId: form.get("architecture"),
      targetParamsB: Number(form.get("size")) > 0 ? Number(form.get("size")) : null, maxFailure: (Number(form.get("maxFailure")) || 5) / 100,
      cuPct: Number(form.get("cuPct")) || null, availableCu: Number(form.get("availableCu")) || null, availableVramGb: Number(form.get("availableVramGb")) || null,
    };
    segmented.syncSegments($("request"));
    document.body.classList.add("updating");
    const snapshot = inventory;
    compute("view", { inventory: snapshot, request }).then((out) => {
      if (!out || snapshot !== inventory) return;
      document.body.classList.remove("updating");
      const { result, findings } = out;
      showHardwareEstimate(result.hardware);
      lastView = { request, result, findings };
      uiOverlay.publish(request, result);
      scheduleSteps();
      uiOverlay.refreshCalibration(request.type).then(renderView, renderView);
      renderView();
    }, (err) => {
      document.body.classList.remove("updating");
      $("save-status").textContent = `Couldn't work out a plan: ${err.message}`;
    });
  }

  function scheduleSteps() {
    const { request, result } = lastView;
    const key = JSON.stringify([currentSlot, inventory.cash, inventory.facilityLevel, inventory.research.length, request]);
    if (stepsCache.key === key) return;
    stepsCache = { key, steps: null };
    compute("steps", { inventory, request, result }).then((steps) => {
      if (steps === null || stepsCache.key !== key) return;
      stepsCache.steps = steps;
      renderView();
    }, () => { if (stepsCache.key === key) { stepsCache.steps = []; renderView(); } });
  }

  const aboutHtml = () => `<div class="panel-box"><h3>How the numbers are made</h3><p class="k">Advisor v${root.AISS.ADVISOR_VERSION} · checked against game ${root.AISS.gameVersion.VERIFIED.version}</p><ul>${formulas.ASSUMPTIONS.map((a) => `<li>${render.escapeHtml(a)}</li>`).join("")}</ul></div>`;

  function viewHtml(name, { request, result, findings }) {
    if (name === "details") {
      return [renderPanels.dataHtml(inventory, request.type, result), renderPanels.architectureHtml(request.type, result, inventory),
        renderPanels.precisionHtml(result), renderPanels.hardwareHtml(inventory, result), aboutHtml()].map((h) => `<div class="panel-box">${h}</div>`).join("");
    }
    if (name === "money") return renderMoney.moneyHtml(moneyView);
    if (name === "services") return renderServices.servicesHtml(serviceSetup && servicePlanner.planServices(serviceSetup, serviceOptions));
    return renderHome.homeHtml({ inventory, request, result, findings, steps: stepsCache.steps, apply: uiOverlay.view() });
  }

  function renderView() {
    for (const v of VIEWS) $(`view-${v}`).hidden = v !== activeView;
    for (const b of document.querySelectorAll("#footer button")) b.classList.toggle("active", b.dataset.view === activeView);
    if (!lastView) return;
    if (activeView === "edit") $("edit-preview").innerHTML = renderHome.previewHtml(lastView.request, lastView.result);
    else $(`view-${activeView}`).innerHTML = viewHtml(activeView, lastView);
  }

  function showView(name) {
    if (!VIEWS.includes(name)) return;
    activeView = name;
    renderView();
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
    $("advisor-version").textContent = `v${root.AISS.ADVISOR_VERSION}`;
    $("request").elements.type.innerHTML = Object.entries(modelTypes.TYPES)
      .map(([id, def]) => `<option value="${id}">${render.escapeHtml(def.label)}</option>`).join("");
    document.addEventListener("click", (e) => {
      const nav = e.target.closest("[data-view]");
      if (nav) return showView(nav.dataset.view);
      const action = e.target.closest("[data-action]");
      if (action && lastView && !action.disabled && !document.body.classList.contains("updating")) uiOverlay.run(action.dataset.action, lastView.request.type, lastView.result, renderView);
    });
    $("view-services").addEventListener("change", (e) => { if (e.target.form && e.target.form.id === "svc-form") readServiceForm(e.target.form); });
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
