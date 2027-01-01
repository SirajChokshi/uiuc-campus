// Cells prefetch the textures listed in `cells[i].tex`. An overlay's `swap: { "<i>": [j, ...] }` names what takes
// the place of texture i in those lists, so that textures the overlay retired are not loaded.

/** Applies a part's overlay, then its `swap` lists. Returns the number of materials changed. */
export async function swapped(P) {
  const n = await P.overlay();
  if (!n) return n;
  const over = await P.json('overlay.json'), dir = `../ultra/r-mat/${P.part}/`;
  for (const [name, O] of Object.entries(over.layers ?? {})) {
    if (!O.swap) continue;
    const L = (P.app?.layers ?? []).find((l) => l.name === name), was = L?.rmat;
    if (!was || (O.count != null && O.count !== was.count) || (O.texCount != null && O.texCount !== was.texCount)) continue;
    // Another overlay on the same layer may have added textures first.
    const first = L.textures.findIndex((t, i) => i >= was.texCount && t?.src?.startsWith(dir));
    const shift = first < 0 ? 0 : first - was.texCount, tex = (t) => (t >= was.texCount ? t + shift : t);
    for (const c of L.cells ?? []) if (Array.isArray(c.tex) && c.tex.some((t) => O.swap[t])) c.tex = [...new Set(c.tex.flatMap((t) => (O.swap[t] ? O.swap[t].map(tex) : [t])))];
  }
  return n;
}
