postMessage({ type: "boot" });
try {
  importScripts("reentrancy-core.js");
  postMessage({ type: "core-ok" });
} catch (e) {
  postMessage({ type: "core-fail", message: String(e), name: e && e.name });
}
