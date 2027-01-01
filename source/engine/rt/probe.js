







export function openProbe(app, L) {
  const R = app.renderer, H = R?.hide;
  if (!H?.piece || !H.levels) return null;
  const cells = [];
  (app.layers ?? []).forEach((Y, layer) => { for (const cell of Y.cells ?? []) if (cell.len > 0) cells.push({ i: cells.length, layer, cell }); });
  if (cells.length !== L.live.length) return null;
  const view = (p) => {
    let offC = p.isC;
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
