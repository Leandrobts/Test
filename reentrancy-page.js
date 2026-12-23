(function () {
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

      var w;
      try {
        w = new Worker("reentrancy-worker.js");
      } catch (e) {
        resolve({ variant: name, verdict: "ERRO", detail: "new Worker lançou: " + e });
        return;
      }

      var finished = false;
      var watchdog;

      function finish(res) {
        if (finished) return;
        finished = true;
        clearTimeout(watchdog);
        try { w.terminate(); } catch (e) {}
        resolve(res);
      }

      watchdog = setTimeout(function () {
        finish({ variant: name, verdict: "TIMEOUT", detail: "worker não respondeu em " + WATCHDOG_MS + " ms" });
      }, WATCHDOG_MS);

      w.onmessage = function (ev) {
        var d = ev.data;
        if (d.type === "boot")    { log("  [worker] boot"); return; }
        if (d.type === "core-ok") { log("  [worker] core carregado"); return; }
        if (d.type === "core-fail") {
          finish({ variant: name, verdict: "ERRO", detail: "core não carregou: " + d.message + " (" + d.name + ")" });
          return;
        }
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
        finish({
          variant: name,
          verdict: "ERRO",
          detail: "message=[" + ev.message + "] file=[" + ev.filename + "] linha=" + ev.lineno
        });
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
      btn.onclick = function () {
        setBusy(true);
        runVariant(btn.getAttribute("data-variant")).then(function (r) {
          show(r);
          setBusy(false);
        });
      };
    })(buttons[i]);
  }

  document.getElementById("all").onclick = function () {
    setBusy(true);
    var names = ["importScripts", "syncXHR", "fontFace"];
    var chain = Promise.resolve();
    names.forEach(function (n) {
      chain = chain.then(function () { return runVariant(n).then(show); });
    });
    chain.then(function () { setBusy(false); });
  };
})();
