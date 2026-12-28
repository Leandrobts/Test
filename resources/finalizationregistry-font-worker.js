let registryCallbacks = 0;
const registry = new FinalizationRegistry(function () {
    registryCallbacks++;
});

function dropTargets(count) {
    for (let i = 0; i < count; ++i) {
        (function () {
            const target = { i: i, pad: [i, i, i, i, i, i, i, i] };
            registry.register(target, i);
        })();
    }
}

function churnHeap(iterations) {
    let sink = null;
    for (let i = 0; i < iterations; ++i)
        sink = { i: i, a: [i, i + 1, i + 2], s: "garbage" };
    return sink;
}

onmessage = async function (event) {
    const config = event.data || {};
    const rounds = config.rounds || 6;
    const source = config.source || 'local("Helvetica")';

    if (typeof FontFace === "undefined") {
        postMessage({ type: "done", supported: false, callbacks: 0 });
        return;
    }

    try {
        for (let round = 0; round < rounds; ++round) {
            dropTargets(64);
            churnHeap(200000);
            const face = new FontFace("TestFace" + round, source);
            await face.load();
        }
        postMessage({ type: "done", supported: true, callbacks: registryCallbacks });
    } catch (e) {
        postMessage({ type: "error", message: String(e) });
    }
};
