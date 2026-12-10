const form = document.getElementById("settings");
const NUMERIC = new Set(["bubbleSize", "opacity"]);

function fill(values) {
  for (const el of form.elements) {
    if (!el.name || !(el.name in values)) continue;
    if (el.type === "checkbox") el.checked = Boolean(values[el.name]);
    else if (el.type === "radio") el.checked = String(values[el.name]) === el.value;
  }
}

form.addEventListener("change", async (e) => {
  const el = e.target;
  const value = el.type === "checkbox" ? el.checked : NUMERIC.has(el.name) ? Number(el.value) : el.value;
  fill(await window.settingsApi.set({ [el.name]: value }));
});

window.settingsApi.get().then(fill);
