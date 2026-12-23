(function () {
  var syncDepth = 0;   // > 0 só enquanto uma operação síncrona bloqueia a pilha
  var callbacks = 0;   // total de callbacks do FinalizationRegistry
  var reentries = 0;   // callbacks com operação síncrona suspensa
  var sample = null;   // primeira stack capturada numa reentrância

  if (typeof FinalizationRegistry === "undefined") {
    self.onmessage = function () {
      postMessage({ type: "error", message: "FinalizationRegistry indisponível: teste inconclusivo" });
    };
    return;
  }

  var registry = new FinalizationRegistry(function () {
    callbacks++;
    if (syncDepth > 0) {
      reentries++;
      if (!sample) sample = String(new Error().stack).split("\n").slice(0, 5).join(" | ");
    }
  });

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

  function slowUrl(variant, delay, round) {
    return "/resources/slow-script.pl?delay=" + delay + "&variant=" + variant + "&round=" + round;
  }

  var VARIANTS = {
    importScripts: {
      sync: true,
      run: function (delay, round) {
        importScripts(slowUrl("importScripts", delay, round));
      }
    },
    syncXHR: {
      sync: true,
      run: function (delay, round) {
        var x = new XMLHttpRequest();
        x.open("GET", slowUrl("xhr", delay, round), false);
        x.send(null);
        if (x.status >= 400) throw new Error("HTTP " + x.status);
      }
    },
    fontFace: {
      sync: false, // assíncrono: controle, não bloqueia a pilha
      run: function (delay, round, cfg) {
        var face = new FontFace("TestFace" + round, cfg.fontSrc);
        return face.load();
      }
    }
  };

  self.onmessage = function (e) {
    var cfg = e.data || {};
    var v = VARIANTS[cfg.variant];
    var rounds = cfg.rounds || 6;
    var delay = cfg.delay || 800;
    var started = Date.now();

    if (!v) {
      postMessage({ type: "error", variant: cfg.variant, message: "variante desconhecida" });
      return;
    }

    function report() {
      postMessage({
        type: "done",
        variant: cfg.variant,
        sync: v.sync,
        callbacks: callbacks,
        reentries: reentries,
        sample: sample,
        ms: Date.now() - started
      });
    }

    function fail(err) {
      postMessage({
        type: "error",
        variant: cfg.variant,
        message: (err && err.name ? err.name + ": " : "") + String(err)
      });
    }

    if (v.sync) {
      try {
        for (var r = 0; r < rounds; r++) {
          registerTargets(64);
          churnHeap(200000);
          syncDepth++;
          try {
            v.run(delay, r, cfg);
          } finally {
            syncDepth--;
          }
        }
        report();
      } catch (err) {
        fail(err);
      }
      return;
    }

    var k = 0;
    (function step() {
      if (k >= rounds) { report(); return; }
      registerTargets(64);
      churnHeap(200000);
      var p;
      try {
        p = Promise.resolve(v.run(delay, k, cfg));
      } catch (err) {
        fail(err);
        return;
      }
      p.then(function () { k++; step(); }, fail);
    })();
  };
})();
