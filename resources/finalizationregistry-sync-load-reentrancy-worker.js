let inSyncLoad = 0;
let reentered = false;
let callbacks = 0;

const registry = new FinalizationRegistry(function () {
    callbacks++;
    if (inSyncLoad > 0)
        reentered = true;
});

function dropTargets(count)
{
    for (let i = 0; i < count; ++i) {
        (function () {
            const target = { i: i, pad: [i, i, i, i, i, i, i, i] };
            registry.register(target, i);
        })();
    }
}

function churnHeap(iterations)
{
    let sink = null;
    for (let i = 0; i < iterations; ++i)
        sink = { i: i, a: [i, i + 1, i + 2], s: "garbage" };
    return sink;
}

onmessage = function (event) {
    const config = event.data || {};
    const rounds = config.rounds || 6;
    const url = config.url;
    let roundsRun = 0;
    let loadErrors = 0;

    for (let round = 0; round < rounds && !reentered; ++round) {
        dropTargets(64);
        churnHeap(200000);
        ++inSyncLoad;
        try {
            importScripts(url + "?round=" + round + "&t=" + Date.now());
        } catch (e) {
            ++loadErrors;
        } finally {
            --inSyncLoad;
        }
        ++roundsRun;
    }

    const callbacksBeforeIdle = callbacks;

    // Janela ociosa, sem chamada síncrona: mede se o FinalizationRegistry entrega callbacks neste worker.
    setTimeout(function () {
        postMessage({
            type: "done",
            reentered: reentered,
            roundsRun: roundsRun,
            loadErrors: loadErrors,
            callbacksBeforeIdle: callbacksBeforeIdle,
            callbacks: callbacks
        });
    }, 3000);
};
