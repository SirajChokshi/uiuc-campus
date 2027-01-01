const G = globalThis, inner = G.fetch, waiting = new Map();
let port = null, id = 0;

G.addEventListener('message', (e) => {
  if (!e.data?.bootPort) return;
  e.stopImmediatePropagation();
  port = e.data.bootPort;
  port.onmessage = ({ data }) => { const done = waiting.get(data.id); waiting.delete(data.id); done?.(data.b ?? null); };
});

G.fetch = function (input, init) {
  if (!port || !(typeof input === 'string' || input instanceof URL)) return inner.call(G, input, init);
  const keys = init ? Object.keys(init) : [], h = init?.headers;
  const range = keys.length === 1 && h && Object.keys(h).length === 1 ? /^bytes=(\d+)-(\d+)$/.exec(h.range ?? h.Range ?? '') : null;
  if (keys.length && !range) return inner.call(G, input, init);
  const ask = { id: ++id, url: new URL(String(input), location.href).href };
  if (range) { ask.lo = +range[1]; ask.hi = +range[2] + 1; }
  return new Promise((ok) => { waiting.set(ask.id, ok); port.postMessage(ask); }).then((b) => (b
    ? new Response(b, { status: range ? 206 : 200, headers: { 'content-type': ask.url.endsWith('.json') ? 'application/json' : 'application/octet-stream' } })
    : inner.call(G, input, init)));
};
