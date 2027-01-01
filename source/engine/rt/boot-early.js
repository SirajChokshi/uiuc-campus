
const held = (globalThis.__slateEarly ??= new Map());
const asked = (globalThis.__slateAsked ??= new Set());

function early(url, init) {
  let p = held.get(url);
  if (!p) {
    p = fetch(url, init).then(async (r) => ({ status: r.status, headers: [...r.headers], body: await r.arrayBuffer() }));
    p.catch(() => {});
    held.set(url, p);
  }
  return p;
}

export const headOf = (n) => (n > 0 ? { headers: { range: `bytes=0-${n - 1}` } } : undefined);

export function taken(url, init, get = fetch) {
  const k = String(url), p = held.get(k);
  asked.add(k);
  if (!p) return get(url, init);
  held.delete(k);
  return p.then(({ body, status, headers }) => new Response(body.byteLength ? body : null, { status, headers }), () => get(url, init));
}

export function warm(base) {
  base = new URL(base, location.href).href;
  if (!base.endsWith('/')) base += '/';
  if (asked.has(base + 'world.json')) return;
  early(base + 'world.json').then(({ body }) => {
    const w = JSON.parse(new TextDecoder().decode(body));
    if (!w.boot || asked.has(base + w.boot)) return;
    early(base + w.boot);
    early(base + 'boot/files.bin', headOf(w.bootHead));
  }).catch(() => {});
}
