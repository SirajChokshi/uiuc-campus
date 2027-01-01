import * as D from './_city-0-kit.ts';
import { SURF, at, edgeAB, type Edge, type MassSite, type Site } from './_api.ts';

const WOOD = { s: SURF.wood, c: 0x4e342c };
type V2 = [number, number];

function timber(k: MassSite, e: Edge, a: V2, b: V2, w = 0.16, o = 0.05) {
  const ds = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(ds, dy), ns = (-dy / l) * w / 2, ny = (ds / l) * w / 2;
  const q: V2[] = [[a[0] - ns, a[1] - ny], [b[0] - ns, b[1] - ny], [b[0] + ns, b[1] + ny], [a[0] + ns, a[1] + ny]];
  k.m.faceTo(q.map(([s, y]) => at(e, s, y, o)), e.nx, 0, e.nz);
  if (k.lod === 0) for (const [i, sg] of [[0, -1], [2, 1]] as const) {
    const A = q[i], B = q[i + 1];
    k.m.faceTo([at(e, A[0], A[1], 0), at(e, B[0], B[1], 0), at(e, B[0], B[1], o), at(e, A[0], A[1], o)], e.tx * ns * sg, ny * sg, e.tz * ns * sg);
  }
}
function mullions(k: MassSite, e: Edge, c: number, w: number, y0: number, y1: number, n: number) {
  for (let i = 1; i < n; i++) { const s = c - w / 2 + (w * i) / n; k.m.wall(e, s - 0.06, s + 0.06, y0, y1, 0, 0, 0.04); }
}

function draw(k: MassSite) {
  D.entrance(k, D.mainDoor(k), { kind: 'pointed', width: 0.16, color: { s: SURF.brick, c: 0x7a4436 } });
  if (k.mass.part !== 0 || k.lod === 2) return;
  const m = k.m, B = k.model.base, J = B + 2.9, T = B + 5.8;
  const S = edgeAB([1169.7, 466.5], [1169.7, 461.3]), N = edgeAB([1169.7, 457], [1169.7, 451.7]), C = edgeAB([1168, 461.3], [1168, 457]);
  m.paint(WOOD);
  for (const e of [S, N]) {
    m.ebox(e, -0.05, e.len + 0.05, J - 0.12, J + 0.18, -0.35, 0.08);
    m.ebox(e, 0, e.len, T - 0.12, T + 0.1, 0, 0.07);
    mullions(k, e, e.len / 2, 2.6, B + 3.85, B + 5.35, 4);
  }
  m.ebox(edgeAB([1168, 466.5], [1169.7, 466.5]), 0, 1.7, J - 0.12, J + 0.18, -0.1, 0.08);
  m.ebox(edgeAB([1169.7, 451.7], [1168, 451.7]), 0, 1.7, J - 0.12, J + 0.18, -0.1, 0.08);
  mullions(k, edgeAB([1169.4, 457], [1169.4, 451.7]), 2.65, 2.6, B + 1.0, B + 2.4, 4);

  const L = S.len, c = L / 2, l = c - 1.42, r = c + 1.42, y0 = B + 3.75, y1 = B + 5.45, R = 3.3;
  const top = (s: number) => T + R * (1 - Math.abs(s - c) / c) - 0.08;
  timber(k, S, [0, y0], [L, y0]);
  for (const s of [0.1, L - 0.1]) timber(k, S, [s, J], [s, T], 0.2);
  for (const s of [l, r]) timber(k, S, [s, J], [s, top(s)], 0.18, 0.055);
  for (const s of [c - 0.7, c, c + 0.7]) { timber(k, S, [s, J], [s, y0]); timber(k, S, [s, T], [s, top(s)]); }
  timber(k, S, [0.15, y0 + 0.1], [l, y1 - 0.1]); timber(k, S, [L - 0.15, y0 + 0.1], [r, y1 - 0.1]);
  const g = T + 1.5, hw = c * (1 - 1.5 / R);
  timber(k, S, [c - hw, g], [c + hw, g], 0.16, 0.06);
  for (const s of [0.65, L - 0.65]) timber(k, S, [s, T], [s, top(s)]);

  timber(k, C, [0, B + 3.95], [C.len, B + 3.95]); timber(k, C, [0, B + 5.5], [C.len, B + 5.5]);
  for (const s of [0.35, 3.95]) timber(k, C, [s, B + 3.6], [s, T], 0.16, 0.055);
  mullions(k, C, 2.15, 3.4, B + 4.05, B + 5.4, 6);

  const lo = B + 2.75, hi = B + 3.6, out = 1.5;
  m.paint(k.detail.style.roof).faceTo([at(C, 0, lo, out), at(C, C.len, lo, out), at(C, C.len, hi, 0), at(C, 0, hi, 0)], 1, 1, 0);
  m.paint(WOOD);
  m.ebox(C, 0, C.len, lo - 0.22, lo, out - 0.15, out + 0.03);
  m.faceTo([at(C, 0, lo - 0.15, 0), at(C, C.len, lo - 0.15, 0), at(C, C.len, lo - 0.15, out), at(C, 0, lo - 0.15, out)], 0, -1, 0);
  for (const [s, d] of [[0.02, -1], [C.len - 0.02, 1]] as const) m.faceTo([at(C, s, lo - 0.15, 0), at(C, s, lo - 0.15, out), at(C, s, lo, out), at(C, s, hi, 0)], 0, 0, -d);
}

export default { id: 'osm:way/406509752', keepCorrections: true, arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main' }); }, draw } satisfies Site;
