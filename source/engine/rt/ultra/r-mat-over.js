





const PIECE = ['off', 'len', 'raw', 'z', 'tris', 'verts', 'clusters', 'insts', 'objects', 'iobjects'];
const SLOTS = ['color', 'normal', 'orm', 'emissive'];

export function applyOverlay(app, over, dir) {
  let changed = 0;
  for (const name of over.baked ?? []) if ((app.layers ?? []).some((l) => l.name === name)) changed++;
  for (const [name, O] of Object.entries(over.layers ?? {})) {
    const L = (app.layers ?? []).find((l) => l.name === name);
    if (!L) continue;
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
    if (L.over) Object.assign(L, L.over);
  }
  return changed;
}
