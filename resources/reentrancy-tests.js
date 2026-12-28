(function () {
  // Mesmo arquivo serve de página (window existe) e de worker (window não existe).
  if (typeof window === "undefined") {
    runWorker();
  } else {
    runPage();
  }

  // ---------------- WORKER ----------------
  function runWorker() {
    var syncDepth = 0;   // > 0 somente enquanto uma operação síncrona bloqueia a pilha
    var callbacks = 0;   // total de callbacks do FinalizationRegistry
    var reentries = 0;   // callbacks disparados com operação síncrona suspensa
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
        if (!sample) {
          sample = String(new Error().stack).split("\n").slice(0, 5).join(" | ");
        }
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
          x.open("GET", slowUrl("xhr", delay, round), false); // síncrono: bloqueia a pilha
          x.send(null);
          if (x.status >= 400) throw new Error("HTTP " + x.status);
        }
      },
      fontFace: {
        sync: false, // FontFace.load é assíncrono: serve só de controle, não bloqueia a pilha
        run: function (delay, round, cfg) {
          var face = new FontFace("TestFace" + round, cfg.fontSrc);
          return face.load();
        }
      },
      module: {
        sync: false, // import() dentro de worker clássico: usa o loader de módulos, mas não é
                     // garantido que seja o mesmo pump de módulos de worker do commit
        run: function (delay, round) {
          return import(slowUrl("module", delay, round));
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
        postMessage({ type: "error", variant: cfg.variant, message: String(err) });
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
      } else {
        (async function () {
          try {
            for (var r = 0; r < rounds; r++) {
              registerTargets(64);
              churnHeap(200000);
              await v.run(delay, r, cfg); // syncDepth fica 0: callbacks aqui não contam como reentrância
            }
            report();
          } catch (err) {
            fail(err);
          }
        })();
      }
    };
  }

  // ---------------- PÁGINA ----------------
  function runPage() {
    var logEl = document.getElementById("log");
    var WATCHDOG_MS = 40000;

    function log(s) { logEl.textContent += s + "\n"; }
    function num(id) { return Number(document.getElementById(id).value); }

    function runVariant(name) {
      return new Promise(function (resolve) {
        if (typeof Worker === "undefined") {
          resolve({ variant: name, verdict: "INCONCLUSIVO", detail: "Worker indisponível" });
          return;
        }

        var w = new Worker("reentrancy-tests.js");
        var finished = false;

        function finish(res) {
          if (finished) return;
          finished = true;
          clearTimeout(watchdog);
          try { w.terminate(); } catch (e) {}
          resolve(res);
        }

        var watchdog = setTimeout(function () {
          finish({ variant: name, verdict: "TIMEOUT", detail: "worker não respondeu em " + WATCHDOG_MS + " ms" });
        }, WATCHDOG_MS);

        w.onmessage = function (ev) {
          var d = ev.data;
          if (d.type === "error") {
            finish({ variant: name, verdict: "ERRO", detail: d.message });
            return;
          }
          var verdict;
          if (!d.sync) {
            verdict = "CONTROLE async (callbacks=" + d.callbacks + ", não bloqueia a pilha)";
          } else if (d.reentries > 0) {
            verdict = "REENTRÂNCIA OBSERVADA (" + d.reentries + " callbacks durante operação síncrona)";
          } else {
            verdict = "sem reentrância observada (callbacks=" + d.callbacks + ")";
          }
          finish({ variant: name, verdict: verdict, detail: d.sample ? "stack: " + d.sample : "", ms: d.ms });
        };

        w.onerror = function (ev) {
          finish({ variant: name, verdict: "ERRO", detail: ev.message || "erro no worker" });
        };

        w.postMessage({
          variant: name,
          rounds: num("rounds"),
          delay: num("delay"),
          fontSrc: document.getElementById("fontSrc").value
        });
      });
    }

    function show(r) {
      log("[" + r.variant + "] " + r.verdict + (r.ms ? " (" + r.ms + " ms)" : ""));
      if (r.detail) log("    " + r.detail);
    }

    function setBusy(busy) {
      var buttons = document.querySelectorAll("button");
      for (var i = 0; i < buttons.length; i++) buttons[i].disabled = busy;
    }

    log("UA: " + navigator.userAgent);
    log("Use um build vulnerável e um corrigido para comparar. Sem GC forçado, 'sem reentrância' é fraco.\n");

    var buttons = document.querySelectorAll("button[data-variant]");
    for (var i = 0; i < buttons.length; i++) {
      (function (btn) {
        btn.onclick = async function () {
          setBusy(true);
          show(await runVariant(btn.getAttribute("data-variant")));
          setBusy(false);
        };
      })(buttons[i]);
    }

    document.getElementById("all").onclick = async function () {
      setBusy(true);
      var names = ["importScripts", "syncXHR", "fontFace", "module"];
      for (var j = 0; j < names.length; j++) {
        show(await runVariant(names[j]));
      }
      setBusy(false);
    };
  }
})();
