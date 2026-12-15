(function (root) {
  const ns = (root.AISS = root.AISS || {});
  const { escapeHtml } = root.AISS.render;

  function syncSegments(form) {
    for (const select of form.querySelectorAll("select[data-seg]")) {
      let seg = select.previousElementSibling;
      if (!seg || !seg.classList.contains("seg")) {
        seg = document.createElement("div");
        seg.className = "seg";
        select.before(seg);
        seg.addEventListener("click", (e) => {
          const b = e.target.closest("button");
          if (!b || b.disabled) return;
          select.value = b.dataset.value;
          select.dispatchEvent(new Event("change", { bubbles: true }));
          syncSegments(form);
        });
      }
      seg.innerHTML = [...select.options].map((o) => `<button type="button" data-value="${escapeHtml(o.value)}"${o.disabled ? " disabled" : ""} class="${o.value === select.value ? "on" : ""}" title="${escapeHtml(o.textContent)}">${escapeHtml(o.dataset.short || o.textContent.replace(/ \(needs research\)$/, ""))}</button>`).join("");
    }
  }

  ns.segmented = { syncSegments };
})(globalThis);
