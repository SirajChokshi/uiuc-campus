// What the engine holds of its scenery, for checks. `app.loader.probe()` returns it, or null where the renderer keeps
// no records (hiding off). Nothing is built until it is asked for.
//
//   P.cells            [{ i, layer, cell }] in the loader's numbering; `layer` indexes app.layers, `cell` is its entry
//   P.bases            [first material, first model] of each layer
//   P.live(i)          whether cell i is wholly resident
//   P.wanted(i)        whether the loader wants cell i from where it stands
//   P.eye, P.lod       the camera, and the scale on level distances
//   P.pieces(i)        resident pieces of cell i: { nc, cf, cu, info, offC, ni, f, u, offI, keys }
//     Clusters, 16 words each: cf 0-3 centre and radius, 8-9 band, 10-11 the point distance is taken from; cu 7 material.
//     (info[k] & 3) === 3 casts shadows only; offC[k] is set while hidden.
//     Instances, 16 words each: f 3, 7, 11 position, f 14-15 band, u 12 model; offI[k] is set while hidden.
//     keys: Map key -> { c: [from, n, ...], i: [from, n, ...] }
//   P.levels(model)    resident levels of a model: [{ near, far }]

/** L: { live, handles, bases, inside(i, x, z), eye() } of rt/load.js. */
export function openProbe(app, L) {
  const R = app.renderer, H = R?.hide;
  if (!H?.piece || !H.levels) return null;
  const cells = [];
  (app.layers ?? []).forEach((Y, layer) => { for (const cell of Y.cells ?? []) if (cell.len > 0) cells.push({ i: cells.length, layer, cell }); });
  if (cells.length !== L.live.length) return null;
  const view = (p) => {
    let offC = p.isC;
    // Moved clusters are drawn from a copy.
    for (const [key, e] of p.keys) if (e.lift && !H.isHidden(key)) {
      if (offC === p.isC) offC = offC.slice();
      for (let k = 0; k < e.c.length; k += 2) offC.fill(0, e.c[k], e.c[k] + e.c[k + 1]);
    }
    return { nc: p.nc, cf: p.cf, cu: p.rec, info: p.info, offC, ni: p.ni, f: p.of, u: p.iu, offI: p.isI, keys: p.keys };
  };
  return {
    cells, bases: L.bases,
    live: (i) => L.live[i] === 1 && L.handles[i]?.length > 0,
    wanted: (i) => { const e = L.eye(); return L.inside(i, e[0], e[2]); },
    get eye() { return app.frame.eye; },
    get lod() { return R.shade?.engine?.tune?.lod ?? 1; },
    pieces(i) { return (L.handles[i] ?? []).map((h) => H.piece(h)).filter(Boolean).map(view); },
    levels: (m) => (H.levels(m) ?? []).filter((l) => l.nC > 0).map((l) => ({ near: l.near, far: l.far })),
  };
}
