var callbacks = 0;
var reentries = 0;
var syncDepth = 0;   // > 0 somente enquanto a operação síncrona bloqueia a pilha
var sample = null;

var registry = (typeof FinalizationRegistry !== "undefined")
  ? new FinalizationRegistry(function () {
      callbacks++;
      if (syncDepth > 0) {
        reentries++;
        if (!sample) sample = String(new Error().stack).split("\n").slice(0, 6).join(" | ");
      }
    })
  : null;

function registerTargets(n) {
  for (var i = 0; i < n; i++) {
    (function (k) {
      var t = { i: k, pad: [k, k, k, k, k, k, k, k] };
      registry.register(t, k);
    })(i);
  }
}

function churnHeap(n) {
  var s = null;
  for (var i = 0; i < n; i++) s = { i: i, a: [i, i + 1, i + 2], s: "garbage" };
  return s;
}

// ~16 MB de memória externa por rodada, para empurrar o limiar de GC
function pressure() {
  var a = new Float64Array(2 * 1024 * 1024);
  a[0] = 1;
  return a[0];
}

onmessage = function (e) {
  var cfg = e.data || {};
  var rounds = cfg.rounds || 6;
  var op = cfg.op;
  var started = Date.now();

  if (!registry) {
    postMessage({ type: "error", message: "FinalizationRegistry indisponível: teste inconclusivo" });
    return;
  }
  if (op !== "importScripts" && op !== "xhr") {
    postMessage({ type: "error", message: "operação desconhecida: " + op });
    return;
  }

  try {
    for (var r = 0; r < rounds; r++) {
      postMessage({ type: "round", r: r });
      registerTargets(64);
      churnHeap(200000);
      pressure();

      // query string diferente por rodada: evita cache do navegador
      var url = "big.js?op=" + op + "&round=" + r;

      syncDepth++;
      try {
        if (op === "importScripts") {
          importScripts(url);
        } else {
          var x = new XMLHttpRequest();
          x.open("GET", url, false); // síncrono: bloqueia a pilha do worker
          x.send(null);
          if (x.status >= 400) throw new Error("HTTP " + x.status);
        }
      } finally {
        syncDepth--;
      }
    }
    postMessage({
      type: "done",
      callbacks: callbacks,
      reentries: reentries,
      sample: sample,
      ms: Date.now() - started
    });
  } catch (err) {
    postMessage({ type: "error", message: (err && err.name ? err.name + ": " : "") + String(err) });
  }
};
