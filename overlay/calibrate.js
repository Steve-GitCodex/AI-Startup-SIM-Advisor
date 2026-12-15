const promptBox = document.getElementById("prompt");
const marks = document.getElementById("marks");

const escapeText = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

window.calibrateApi.onShow((view) => {
  promptBox.hidden = !view.prompt;
  if (view.prompt) promptBox.innerHTML = `${view.prompt}<small>${escapeText(view.hint || "")}</small>`;
  marks.innerHTML = (view.marks || [])
    .map((m) => `<div class="mark" style="left:${m.x}px;top:${m.y}px"><span>${escapeText(m.label)}</span></div>`)
    .join("");
});
