(function () {
  var logEl = document.getElementById("log");
  var KEY = "reent-last";
  var WATCHDOG_MS = 90000;

  function log(s) { logEl.textContent += s + "\n"; }
  function num(id) { return Number(document.getElementById(id).value); }

  var prev = localStorage.getItem(KEY);
  log("UA: " + navigator.userAgent);
  if (prev) {
    log("Último marcador da execução anterior: " + prev);
    log("(se a página recarregou sozinha, esse marcador mostra onde parou)");
  }
  localStorage.removeItem(KEY);
  log("");

  function setBusy(busy) {
    var bs = document.querySelectorAll("button");
    for (var i = 0; i < bs.length; i++) bs[i].disabled = busy;
  }

  function run(op) {
    setBusy(true);
    var w;
    try {
      w = new Worker("reent-worker.js");
    } catch (e) {
      log("new Worker lançou: " + e);
      setBusy(false);
      return;
    }

    var done = false;
    var wd;

    function finish(txt) {
      if (done) return;
      done = true;
      clearTimeout(wd);
      try { w.terminate(); } catch (e) {}
      log(txt);
      setBusy(false);
    }

    wd = setTimeout(function () {
      finish("[" + op + "] TIMEOUT em " + WATCHDOG_MS + " ms. Último marcador: " + localStorage.getItem(KEY));
    }, WATCHDOG_MS);

    w.onmessage = function (ev) {
      var d = ev.data;
      if (d.type === "round") {
        localStorage.setItem(KEY, op + " rodada " + d.r + " iniciada");
        log("  [" + op + "] rodada " + d.r + " iniciada");
        return;
      }
      if (d.type === "error") {
        finish("[" + op + "] ERRO no worker: " + d.message);
        return;
      }
      if (d.type === "done") {
        localStorage.setItem(KEY, op + " concluído");
        var v = d.reentries > 0
          ? "REENTRÂNCIA OBSERVADA: " + d.reentries + " callbacks do FinalizationRegistry rodaram com a pilha bloqueada"
          : "sem callback durante a operação síncrona (callbacks=" + d.callbacks + "): inconclusivo sem GC";
        finish("[" + op + "] " + v + " (" + d.ms + " ms)");
        if (d.sample) log("    stack: " + d.sample);
      }
    };

    w.onerror = function (ev) {
      finish("[" + op + "] ERRO de carregamento: message=[" + ev.message + "] file=[" + ev.filename + "] linha=" + ev.lineno);
    };

    w.postMessage({ op: op, rounds: num("rounds") });
  }

  var buttons = document.querySelectorAll("button[data-op]");
  for (var i = 0; i < buttons.length; i++) {
    btnBind(buttons[i]);
  }
  function btnBind(btn) {
    var op = btn.getAttribute("data-op");
    btn.onclick = function () { run(op); };
  }
})();
