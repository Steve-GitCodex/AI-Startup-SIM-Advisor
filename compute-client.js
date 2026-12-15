(function (root) {
  const ns = (root.AISS = root.AISS || {});

  function createComputeClient(worker) {
    const pending = new Map();
    const latest = {};
    let nextId = 1;
    worker.onmessage = ({ data }) => {
      const entry = pending.get(data.id);
      if (!entry) return;
      pending.delete(data.id);
      if (latest[entry.kind] !== data.id) return entry.resolve(null);
      if (data.ok) entry.resolve(data.value); else entry.reject(new Error(data.error));
    };
    return {
      run(kind, payload) {
        const id = nextId++;
        latest[kind] = id;
        return new Promise((resolve, reject) => {
          pending.set(id, { kind, resolve, reject });
          worker.postMessage({ id, kind, payload });
        });
      },
    };
  }

  ns.computeClient = { createComputeClient };
  if (typeof module !== "undefined") module.exports = ns.computeClient;
})(globalThis);
