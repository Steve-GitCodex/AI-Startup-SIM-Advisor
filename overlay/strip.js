const strip = document.getElementById("strip");
const DRAG_THRESHOLD_PX = 4;

const text = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const LEVELS = new Set(["good", "warn", "bad", "idle"]);

window.stripApi.onStatus((s) => {
  const level = LEVELS.has(s.level) ? s.level : "idle";
  if (!s.type) {
    strip.innerHTML = `<div class="logo">AI</div><span class="${level}">●</span><span class="k">${text(s.message || "No model planned")}</span>`;
    return;
  }
  strip.innerHTML = `<div class="logo">AI</div><span class="${level}">●</span><span>${text(s.type)} ${text(s.size)}</span>
    <span class="num ${level}">${text(s.ip)}</span><span class="k">overfit</span><span class="num ${level}">${text(s.overfit)}</span>
    <span class="k time">⏱ <span class="num">${text(s.time)}</span></span>`;
});

let start = null;
strip.addEventListener("mousedown", (e) => {
  start = { x: e.screenX, y: e.screenY, moved: false };
  window.stripApi.dragStart(e.clientX, e.clientY);
});
window.addEventListener("mousemove", (e) => {
  if (!start) return;
  if (Math.abs(e.screenX - start.x) + Math.abs(e.screenY - start.y) > DRAG_THRESHOLD_PX) start.moved = true;
  window.stripApi.move(e.screenX, e.screenY);
});
window.addEventListener("mouseup", () => {
  if (start && !start.moved) window.stripApi.open();
  window.stripApi.dragEnd();
  start = null;
});
