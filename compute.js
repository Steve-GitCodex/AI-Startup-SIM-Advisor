(function (root) {
  const ns = (root.AISS = root.AISS || {});
  const optimizer = root.AISS.optimizer || require("./optimizer.js");
  const diagnosis = root.AISS.diagnosis || require("./diagnosis.js");
  const nextSteps = root.AISS.nextSteps || require("./next-steps.js");

  function view({ inventory, request }) {
    const result = optimizer.recommend(inventory, request);
    return { result, findings: diagnosis.diagnose(inventory, request, result) };
  }

  function steps({ inventory, request, result }) {
    return nextSteps.suggest(inventory, request, result);
  }

  ns.compute = { view, steps };
  if (typeof module !== "undefined") module.exports = ns.compute;
})(globalThis);
