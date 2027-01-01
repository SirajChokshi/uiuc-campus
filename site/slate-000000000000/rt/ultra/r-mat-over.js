// Applies an overlay to the loaded layer descriptions before the loader reads them, so that materials and
// textures of layers other teams bake can change without rewriting those layers.
//
// overlay.json: { layers: { "<layer>": {
//   count, texCount,                                               // sizes of the layer it was made for
//   textures: { "<i>": { src, off, len, w, h, kind, format? } },   // i >= texCount adds a texture
//   materials: { "<i>": { ...fields } },                           // fields replace; i >= count adds
//   cells: { "<i>": { src, off, len, raw, z, tris, verts, clusters, insts } },
//   levels: { "<model>.<level>": { ... } },
// } } }
// `src` is relative to the overlay's folder. Only one overlay per layer may add materials.

const PIECE = ['off', 'len', 'raw', 'z', 'tris', 'verts', 'clusters', 'insts', 'objects', 'iobjects'];
const SLOTS = ['color', 'normal', 'orm', 'emissive'];

/** dir: folder of the overlay relative to the data root, ending in '/'. Returns the number of materials changed. */
export function applyOverlay(app, over, dir) {
  let changed = 0;
  // Changes the baker already wrote into these layers.
  for (const name of over.baked ?? []) if ((app.layers ?? []).some((l) => l.name === name)) changed++;
  for (const [name, O] of Object.entries(over.layers ?? {})) {
    const L = (app.layers ?? []).find((l) => l.name === name);
    if (!L) continue;
    // Relative to the layer, so that plans made offline for the overlaid layer carry the same fingerprint.
    const at = (src) => '../' + dir + src;
    const was = (L.rmat ??= { count: L.materials.length, texCount: L.textures.length });
    if ((O.count != null && O.count !== was.count) || (O.texCount != null && O.texCount !== was.texCount)) {
      console.warn(`r-mat: overlay in ${dir} was made for another ${name}; skipped`);
      continue;
    }
    const shift = L.textures.length - was.texCount, tex = (t) => (t >= was.texCount ? t + shift : t);
    for (const [k, t] of Object.entries(O.textures ?? {})) { const was = L.textures[tex(+k)]; L.textures[tex(+k)] = { ...(was?.where && { where: was.where }), ...t, src: t.lib && !t.src ? undefined : at(t.src) }; }
    for (const [k, m] of Object.entries(O.materials ?? {})) {
      const now = { ...L.materials[+k], ...m };
      if (m.tex) { now.tex = {}; for (const s of SLOTS) if (m.tex[s] != null && m.tex[s] >= 0) now.tex[s] = tex(m.tex[s]); }
      L.materials[+k] = now;
      changed++;
    }
    const piece = (p, e) => { if (!p) return; for (const k of PIECE) if (e[k] !== undefined) p[k] = e[k]; p.src = at(e.src); if (L.codec || p.codec || e.codec) p.codec = e.codec ?? null; };
    for (const [k, e] of Object.entries(O.cells ?? {})) piece(L.cells[+k], e);
    for (const [k, e] of Object.entries(O.levels ?? {})) { const [a, b] = k.split('.').map(Number); piece(L.models[a]?.levels[b], e); }
    // Surveys bake/merge-over.mjs made of the overlaid layer.
    if (L.over) Object.assign(L, L.over);
  }
  return changed;
}
