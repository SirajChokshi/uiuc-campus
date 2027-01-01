// Where ranges lie in a build whose scenery was laid out again (tools/cutover/boot/layout.mjs and lay.mjs).
// Layer descriptions keep their baked offsets, which fingerprints and decoders read; only the bytes move.

/**
 * T: { file, at: { file: [off, len, to, ...] }, lib: { key: to }, bootParts?: [[file, start], ...] }.
 * With parts, `to` counts through all of them as if they were one file.
 */
export function layoutOf(T, base) {
  if (!T) return null;
  const root = decodeURI(new URL(base).pathname), url = new URL(T.file, base).href, maps = new Map();
  const parts = (T.bootParts ?? [[T.file, 0]]).map(([f, start]) => [new URL(f, base).href, start]);
  const rel = (u) => { const p = decodeURI(new URL(u).pathname); return p.startsWith(root) ? p.slice(root.length) : p; };
  const map = (name) => {
    let m = maps.get(name);
    if (m === undefined) {
      const a = T.at[name];
      m = a ? new Map() : null;
      if (a) for (let i = 0; i < a.length; i += 3) m.set(`${a[i]}:${a[i + 1]}`, a[i + 2]);
      maps.set(name, m);
    }
    return m;
  };
  const names = new Map();
  return {
    url,
    /** The file and offset behind `to`. */
    place(to) {
      let i = parts.length - 1;
      while (i > 0 && parts[i][1] > to) i--;
      return { url: parts[i][0], off: to - parts[i][1] };
    },
    /** New offset of a range, or undefined. */
    find(u, off, len) {
      let m = names.get(u);
      if (m === undefined) names.set(u, (m = map(rel(u))));
      return m?.get(`${off}:${len}`);
    },
    /** The same for a texture entry, which may be named by its library key. */
    tex(e) { return Array.isArray(e?.lib) && (e.src === undefined || e.src[0] === '/') ? T.lib[`lib:${e.lib[0]}:${e.lib[1] ?? 0}:${e.len ?? -1}`] : undefined; },
  };
}

/** Points the coordinator's records at the new places. `was` keeps the old one. */
export function relocate(T, base, H, layers) {
  const Y = layoutOf(T, base);
  const move = (r, to = Y.find(H.files[r.f], r.off, r.len)) => {
    if (to === undefined || r.was) return;
    const q = Y.place(to);
    r.was = { f: r.f, off: r.off, len: r.len }; r.f = H.file(q.url); r.off = q.off;
  };
  for (const c of H.cells) move(c);
  for (const m of H.models) for (const l of m.levels) move(l);
  const M = H.matTex();
  let row = 0, ci = 0;
  const tex = (g, e) => { const t = H.texs[g]; if (t && !t.was && e) { const to = Y.tex(e); if (to !== undefined) move(t, to); } };
  for (const L of layers) {
    (L.materials ?? []).forEach((m, i) => ['color', 'normal', 'orm', 'emissive'].forEach((k, s) => { const l = m.tex?.[k]; if (l >= 0) tex(M[(row + i) * 4 + s], L.textures?.[l]); }));
    row += L.materials?.length ?? 0;
    for (const c of L.cells ?? []) if (c.len > 0) {
      const C = H.cells[ci++], list = (c.tex ?? []).filter((l) => L.textures?.[l] !== undefined);
      if (C && list.length === C.list.length) list.forEach((l, i) => tex(C.list[i], L.textures[l]));
    }
  }
  for (const t of H.texs) if (!t.was) move(t);
}

/** Resolves ranges for the worker that fetches ahead. Without a table the keyer `K` has already placed them. */
export function resolver(K, base, T) {
  const Y = layoutOf(T, base);
  const to = (url, off, len, e) => {
    const o = Y ? (e && Y.tex(e)) ?? Y.find(url, off, len) : undefined;
    return o === undefined ? { url, off, len } : { ...Y.place(o), len };
  };
  return {
    low: (r) => ({ ...Y.place(r[0]), len: r[1] }),
    piece: (p) => to(p.url, p.off, p.len),
    tex(L, e) { const q = K.of(L, e); return to(q.url, q.off, e.len, e); },
    /** Whether a texture named only by its library key has a copy here. */
    has: (e) => !!Y && Y.tex(e) !== undefined,
  };
}
