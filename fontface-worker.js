var callbacks = 0;
var registry = (typeof FinalizationRegistry !== "undefined")
  ? new FinalizationRegistry(function () { callbacks++; })
  : null;

function registerTargets(n) {
  for (var i = 0; i < n; i++) {
    (function () {
      var t = { i: i, pad: [i, i, i, i, i, i, i, i] };
      registry.register(t, i);
    })();
  }
}

function churnHeap(n) {
  var sink = null;
  for (var i = 0; i < n; i++) sink = { i: i, a: [i, i + 1, i + 2], s: "garbage" };
  return sink;
}

self.onmessage = function (e) {
  var cfg = e.data || {};
  var rounds = cfg.rounds || 6;
  var source = cfg.fontSrc || 'local("Helvetica")';

  if (typeof FontFace === "undefined" || !registry) {
    postMessage({
      type: "unsupported",
      fontFace: typeof FontFace !== "undefined",
      finReg: !!registry
    });
    return;
  }

  var started = Date.now();
  var k = 0;

  (function step() {
    if (k >= rounds) {
      postMessage({ type: "done", rounds: rounds, callbacks: callbacks, ms: Date.now() - started });
      return;
    }

    registerTargets(64);
    churnHeap(200000);

    var face;
    try {
      face = new FontFace("TestFace" + k, source);
    } catch (err) {
      postMessage({ type: "error", message: String(err) });
      return;
    }

    face.load().then(function () {
      k++;
      step();
    }, function (err) {
      postMessage({ type: "error", message: String(err) });
    });
  })();
};
