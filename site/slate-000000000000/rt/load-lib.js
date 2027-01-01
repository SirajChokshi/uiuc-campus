// Textures named by their path in the asset library: `"lib": [key, offset]`. The offset counts stored bytes from
// the start of that file's range in the manifest's packs.index; the bytes are read as stored.

export const LIB = '/world/resources/';
export const libOf = (t) => (Array.isArray(t?.lib) && typeof t.lib[0] === 'string' && t.lib[0] ? t.lib : null);

/** A lookup over a manifest's packs: key -> [address, offset, length] or null. */
export const places = (packs, base) => (key) => {
  const e = packs && Object.hasOwn(packs.index, key) ? packs.index[key] : null;
  return e ? [new URL(packs.slots?.[e[0]] ?? packs.names[e[0]], base).href, e[1], e[2]] : null;
};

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
  const inner = l[1] ?? 0, len = t.len > 0 ? t.len : p[2] - inner;
  return inner >= 0 && len > 0 && inner + len <= p[2] ? [p[0], p[1] + inner, len] : null;
}
