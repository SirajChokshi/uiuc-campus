// Finds the fence panels near a cluster of ground without visiting the empty squares of the panel grid.
//
// A far road cluster is kilometres wide and holds a few triangles. Looking up every 16 m square under it cost
// thousands of lookups. Here a wide cluster visits only the squares that hold panels. The panels come in the same order.

const CELL = 16;
const cellOf = (i, j) => (i + 4096) * 8192 + j + 4096;
const spans = new WeakMap();

/** The occupied squares of `grid`, in the order the full walk meets them. */
function occupied(grid) {
  let s = spans.get(grid);
  if (s) return s;
  const list = [];
  let i0 = Infinity, i1 = -Infinity, j0 = Infinity, j1 = -Infinity;
  for (const [k, l] of grid) {
    const i = Math.floor(k / 8192) - 4096, j = k - (i + 4096) * 8192 - 4096;
    list.push([i, j, l]);
    if (i < i0) i0 = i; if (i > i1) i1 = i; if (j < j0) j0 = j; if (j > j1) j1 = j;
  }
  list.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  spans.set(grid, (s = { list, i0, i1, j0, j1, seen: new Set() }));
  return s;
}

/** Panels of `grid` whose box meets the square around x, z of half width r. */
export function nearPanels(grid, x, z, r) {
  const near = [];
  const s = occupied(grid);
  const a = Math.max(s.i0, Math.floor((x - r) / CELL)), b = Math.min(s.i1, Math.floor((x + r) / CELL));
  const c = Math.max(s.j0, Math.floor((z - r) / CELL)), d = Math.min(s.j1, Math.floor((z + r) / CELL));
  if (!(a <= b && c <= d)) return near;
  const seen = s.seen;
  const take = (l) => {
    for (const P of l) if (P.x1 >= x - r && P.x0 <= x + r && P.z1 >= z - r && P.z0 <= z + r && !seen.has(P)) { seen.add(P); near.push(P); }
  };
  if ((b - a + 1) * (d - c + 1) <= s.list.length) {
    for (let i = a; i <= b; i++) for (let j = c; j <= d; j++) { const l = grid.get(cellOf(i, j)); if (l) take(l); }
  } else {
    let lo = 0, hi = s.list.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (s.list[m][0] < a) lo = m + 1; else hi = m; }
    for (let k = lo; k < s.list.length && s.list[k][0] <= b; k++) { const q = s.list[k]; if (q[1] >= c && q[1] <= d) take(q[2]); }
  }
  seen.clear();
  return near;
}

/** Whether a triangle of the cluster has a fence material. */
export function hasFence(ok, U, I, f, n, base) {
  for (let t = f; t < f + n; t += 3) if (ok[U[(base + I[t]) * 8 + 7] & 0xffff]) return true;
  return false;
}

/** The layout packed ahead for `p`, for a copy of `p` with the same vertices whose indices were regrouped. */
export function regroupedPack(p) {
  const g = p.geopack;
  if (!g) return null;
  const out = { ...g };
  if (g.ahead) {
    // The records kept ahead no longer match, and the welds still do.
    const a = g.ahead, from = 4 + a[0] * 5, b = new Uint32Array(4 + a.length - from);
    b[1] = a[1];
    b.set(a.subarray(from), 4);
    out.ahead = b;
    out.was = g.was ?? a;
    out.wasI = g.wasI ?? new Uint32Array(p.buf, p.index.off, p.index.count);
  }
  return out;
}
