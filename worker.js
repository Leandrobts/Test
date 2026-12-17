let inSyncLoad = 0;
let reentered = false;
const hasFinalizationRegistry = typeof FinalizationRegistry !== "undefined";

const registry = hasFinalizationRegistry
  ? new FinalizationRegistry(function () {
      if (inSyncLoad > 0) {
        reentered = true;
      }
    })
  : null;

function dropTargets(count) {
  if (!registry) return;
  for (let i = 0; i < count; ++i) {
    (function () {
      const target = { i: i, pad: [i, i, i, i, i, i, i, i] };
      registry.register(target, i);
    })();
  }
}

function churnHeap(iterations) {
  let sink = null;
  for (let i = 0; i < iterations; ++i) {
    sink = { i: i, a: [i, i + 1, i + 2], s: "garbage" };
  }
  return sink;
}

onmessage = function (event) {
  const config = event.data || {};
  const rounds = config.rounds || 6;
  const churn = config.churn || 200000;

  postMessage({ type: "status", message: "Iniciando " + rounds + " rodadas..." });

  for (let round = 0; round < rounds && !reentered; ++round) {
    dropTargets(64);
    churnHeap(churn);

    postMessage({ type: "status", message: "Rodada " + (round + 1) + ": iniciando importScripts..." });
    ++inSyncLoad;
    try {
      importScripts("payload.js?round=" + round + "&t=" + Date.now());
    } catch (e) {
      postMessage({ type: "status", message: "Rodada " + (round + 1) + ": exceção em importScripts (" + e + ")" });
    } finally {
      --inSyncLoad;
    }
    postMessage({ type: "status", message: "Rodada " + (round + 1) + ": concluída." });
  }

  postMessage({ type: "done", reentered: reentered });
};