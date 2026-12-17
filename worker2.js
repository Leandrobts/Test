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
      const target = {
        i: i,
        pad: [i, i + 1, i + 2, i + 3, i + 4, i + 5, i + 6, i + 7, i + 8, i + 9]
      };
      registry.register(target, i);
    })();
  }
}

function churnHeap(iterations) {
  let sink = null;
  for (let i = 0; i < iterations; ++i) {
    sink = {
      i: i,
      a: [i, i + 1, i + 2, i + 3],
      s: "garbage-" + (i & 255)
    };
  }
  return sink;
}

onmessage = function (event) {
  const config = event.data || {};
  const rounds = config.rounds || 12;
  const churn = config.churn || 500000;
  const dropCount = config.dropCount || 128;

  postMessage({
    type: "status",
    message: "Iniciando " + rounds + " rodadas (churn=" + churn + ", drop=" + dropCount + ")..."
  });

  for (let round = 0; round < rounds && !reentered; ++round) {
    dropTargets(dropCount);
    churnHeap(churn);

    postMessage({ type: "status", message: "Rodada " + (round + 1) + ": iniciando importScripts..." });
    ++inSyncLoad;
    try {
      const url = "payload2.js?round=" + round + "&t=" + Date.now() + "&r=" + Math.random();
      importScripts(url);
    } catch (e) {
      postMessage({ type: "status", message: "Rodada " + (round + 1) + ": exceção em importScripts (" + e + ")" });
    } finally {
      --inSyncLoad;
    }
    postMessage({ type: "status", message: "Rodada " + (round + 1) + ": concluída." });
  }

  postMessage({ type: "done", reentered: reentered });
};
