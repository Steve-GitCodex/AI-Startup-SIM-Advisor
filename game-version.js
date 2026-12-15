(function (root) {
  const ns = (root.AISS = root.AISS || {});

  const VERIFIED = { version: "2.0.91", build: "2.0.91/e7227e6a5a53431d8efdeabcaceaa2ed" };

  function check(save) {
    const build = (save && save.SaveBuildId) || "";
    const version = build.split("/")[0] || null;
    if (!build) return { status: "unknown", version, verified: VERIFIED.version };
    if (build === VERIFIED.build) return { status: "verified", version, verified: VERIFIED.version };
    return { status: version === VERIFIED.version ? "rebuilt" : "different", version, verified: VERIFIED.version };
  }

  function warningHtml(result) {
    if (result.status === "verified") return "";
    const what = result.status === "unknown"
      ? "This save doesn't say which game version wrote it"
      : result.status === "rebuilt"
        ? `Your game is a different ${result.version} build than the one the advisor was checked against`
        : `Your game is version ${result.version}, but the advisor was checked against ${result.verified}`;
    return `<div class="verdict warn version-warning"><b>${what}.</b> The game may have changed its formulas, so forecasts and advice could be wrong until the advisor is re-checked.</div>`;
  }

  ns.gameVersion = { check, warningHtml, VERIFIED };
  if (typeof module !== "undefined") module.exports = ns.gameVersion;
})(globalThis);
