(function (root) {
  const ns = (root.AISS = root.AISS || {});
  const POLL_MS = 3000;

  const served = () => typeof location !== "undefined" && location.protocol.startsWith("http");

  async function listSlots() {
    const res = await fetch("/api/slots", { cache: "no-store" });
    if (!res.ok) throw new Error(`slot list failed: ${res.status}`);
    return (await res.json()).sort((a, b) => a.slot - b.slot);
  }

  async function loadSlot(slot) {
    const res = await fetch(`/api/save/${slot}`, { cache: "no-store" });
    if (!res.ok) throw new Error(`slot ${slot} failed: ${res.status}`);
    return new Uint8Array(await res.arrayBuffer());
  }

  function pickSlot(slots, remembered) {
    if (slots.some((s) => s.slot === remembered)) return remembered;
    const newest = slots.reduce((a, b) => (b.modified > a.modified ? b : a), slots[0]);
    return newest ? newest.slot : null;
  }

  function slotLabel(slot, save) {
    const company = save && save.CompanyName ? ` · ${save.CompanyName}` : "";
    const day = save && Number.isFinite(save.CurrentDay) ? ` · Day ${save.CurrentDay}` : "";
    return `Slot ${slot.slot + 1}${company}${day}`;
  }

  function changedSlots(previous, next) {
    const before = new Map((previous || []).map((s) => [s.slot, s.modified]));
    return next.filter((s) => before.get(s.slot) !== s.modified).map((s) => s.slot);
  }

  function watch(onTick) {
    let last = null;
    const tick = async () => {
      try {
        const slots = await listSlots();
        const changed = changedSlots(last, slots);
        last = slots;
        if (changed.length) await onTick(slots, changed);
      } catch {
        /* server restarting or game mid-write; next tick retries */
      }
      setTimeout(tick, POLL_MS);
    };
    tick();
  }

  ns.saveSource = { served, listSlots, loadSlot, pickSlot, slotLabel, changedSlots, watch };
  if (typeof module !== "undefined") module.exports = ns.saveSource;
})(globalThis);
