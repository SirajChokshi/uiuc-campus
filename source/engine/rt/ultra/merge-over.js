
export function restore(app) {
  const cut = app.world?.ultra?.cut;
  if (!cut || !app.get || app.get.restores) return;
  const get = app.get;
  app.get = async (p, init) => {
    const r = await get(p, init), c = typeof p === 'string' && cut[p];
    if (!c || init) return r;
    const src = new Uint8Array(await r.arrayBuffer()), out = new Uint8Array(c.n * c.per), at = [];
    for (let i = 0, o = 0; i < c.n; i++) if (!c.gone.includes(i)) { at[i] = o; o += c.per; }
    for (let i = 0; i < c.n; i++) { const o = at[i] ?? at[c.fill]; out.set(src.subarray(o, o + c.per), i * c.per); }
    return new Response(out);
  };
  app.get.restores = true;
}

export function settle(app) {
  const base = app.base && new URL('.', app.base).href;
  for (const L of app.layers ?? []) {
    if (!L.rmat) continue;
    const rel = (e) => { if (base && typeof e?.src === 'string' && e.src.startsWith(base)) e.src = '../' + e.src.slice(base.length); };
    (L.textures ?? []).forEach(rel);
    (L.cells ?? []).forEach(rel);
    for (const m of L.models ?? []) (m.levels ?? []).forEach(rel);
    if (L.over) Object.assign(L, L.over);
  }
}

let spare = null;
export async function prepare(list) {
  if (list.includes('r-refl')) spare = (await import('./r-refl.js').catch(() => null))?.spare ?? null;
}
export const link = (w) => (spare ? spare(w) : w);
