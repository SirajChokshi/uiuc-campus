// Textures named by their path in the asset library: `"lib": [key, offset]`. The offset counts stored bytes from
// the start of that file's range in the manifest's packs.index; the bytes are read as stored.

import { awayGet, awayUrl, awayValid, fault } from './ship-read.js';

export const LIB = '/world/resources/';
export const libOf = (t) => (Array.isArray(t?.lib) && typeof t.lib[0] === 'string' && t.lib[0] ? t.lib : null);

/** A lookup over a manifest's packs: key -> [address, offset, length] or null. A pack kept away adds a fourth
 *  entry, [its name there, loopback address?], and keeps its address on the site. */
export const places = (packs, base) => {
  const away = packs?.away !== undefined;
  if (away && !awayValid(packs)) throw fault('broken away packs');
  return (key) => {
    const e = packs && Object.hasOwn(packs.index, key) ? packs.index[key] : null;
    if (!e) return null;
    const at = [new URL(packs.slots?.[e[0]] ?? packs.names[e[0]], base).href, e[1], e[2]];
    if (away && packs.away[e[0]]) at.push(typeof packs.awayAt === 'string' ? [packs.away[e[0]], packs.awayAt] : [packs.away[e[0]]]);
    return at;
  };
};

const away = new Map(), taken = new WeakSet();
let over = null;
/** Sends this thread's reads of the away packs in `table` where they are kept, whichever reader asks. */
function takeAway(table, G = globalThis) {
  if (taken.has(table)) return;
  taken.add(table);
  for (const k in table) {
    const p = table[k];
    if (p[3]) away.set(p[0], awayUrl(p[3][0], p[3][1], p[0]));
  }
  if (away.size && G.fetch !== over) {
    const inner = G.fetch;
    G.fetch = over = awayGet((u, o) => inner.call(G, u, o), (u) => away.get(u));
  }
}

export async function manifest(base) {
  try {
    const r = await fetch(new URL('manifest.json', base), { cache: 'no-cache' });
    return r.ok ? (await r.json()).packs ?? null : null;
  } catch { return null; }
}

/** Resolves every library key the layers name. `find` comes from the host; without it the manifest is fetched. */
export async function resolveLib(app) {
  const keys = new Set();
  for (const L of app.layers ?? []) for (const t of L.textures ?? []) { const l = libOf(t); if (l) keys.add(l[0]); }
  if (!keys.size) return null;
  // Shipped scenery checks every range now, so that a missing one stops the start.
  const S = globalThis.__shipped;
  if (S) { for (const L of app.layers) for (const t of L.textures ?? []) { const l = libOf(t); if (l) S.lib(l[0], l[1] ?? 0, t.len); } return {}; }
  let find = app.lib;
  if (!find) {
    if (!app.base) return null;
    const base = new URL(app.world?.lib ?? LIB, app.base).href, packs = await manifest(base);
    if (!packs) return null;
    find = places(packs, base);
  }
  const at = {};
  let lost = 0;
  for (const k of keys) { const p = find(k); if (p) at[k] = p; else lost++; }
  if (lost) console.warn(`load: ${lost} library files are not in the manifest`);
  return at;
}

/** [address, offset, length] of a texture's range, or null. */
export function locate(table, t) {
  const l = libOf(t);
  if (l && globalThis.__shipped) return globalThis.__shipped.lib(l[0], l[1] ?? 0, t.len);
  const p = l && table?.[l[0]];
  if (!p) return null;
  if (p[3]) takeAway(table);
  const inner = l[1] ?? 0, len = t.len > 0 ? t.len : p[2] - inner;
  return inner >= 0 && len > 0 && inner + len <= p[2] ? [p[0], p[1] + inner, len] : null;
}
