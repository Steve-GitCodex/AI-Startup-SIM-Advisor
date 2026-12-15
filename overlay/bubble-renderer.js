const DRAG_THRESHOLD = 4;
const bubble = document.getElementById("bubble");
let start = null;
let dragged = false;

bubble.addEventListener("pointerdown", (e) => {
  if (e.button !== 0) return;
  start = { x: e.screenX, y: e.screenY };
  dragged = false;
  bubble.setPointerCapture(e.pointerId);
  window.bubbleApi.dragStart(e.clientX, e.clientY);
});

bubble.addEventListener("pointermove", (e) => {
  if (!start) return;
  const dx = e.screenX - start.x;
  const dy = e.screenY - start.y;
  if (!dragged && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
  dragged = true;
  window.bubbleApi.dragMove(e.screenX, e.screenY);
});

bubble.addEventListener("pointerup", (e) => {
  if (start && !dragged) window.bubbleApi.toggle();
  if (dragged) { window.bubbleApi.dragMove(e.screenX, e.screenY); window.bubbleApi.dragEnded(); }
  start = null;
});

bubble.addEventListener("contextmenu", (e) => {
  e.preventDefault();
  window.bubbleApi.menu();
});

window.bubbleApi.onPanelState((open) => bubble.classList.toggle("open", open));

const dot = document.getElementById("dot");
window.bubbleApi.onStatus((level) => { dot.className = ["good", "warn", "bad"].includes(level) ? level : ""; });
