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
      const signature = [...select.options].map((o) => `${o.value}|${o.disabled}|${o.textContent}`).join("\n");
      if (seg.dataset.signature !== signature) {
        seg.dataset.signature = signature;
        seg.innerHTML = [...select.options].map((o) => `<button type="button" data-value="${escapeHtml(o.value)}"${o.disabled ? " disabled" : ""} title="${escapeHtml(o.textContent)}">${escapeHtml(o.dataset.short || o.textContent.replace(/ \(needs research\)$/, ""))}</button>`).join("");
      }
      for (const b of seg.children) b.classList.toggle("on", b.dataset.value === select.value);
    }
  }

  ns.segmented = { syncSegments };
})(globalThis);
