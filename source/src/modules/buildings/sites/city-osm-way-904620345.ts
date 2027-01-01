import { fittings as leanFittings, gable as leanGableWas, type Shop as LeanShop } from '../fittings.ts';
import { heightOn as leanHeight } from '../gable.ts';
import { MeshBuf as LeanBuf, at as leanAt, edgeAB as leanEdge, pt2 as leanPt, type Surf as LeanSurf } from '../mesh.ts';
import { type Wall as LeanWall } from '../model.ts';
import { type Dormer as LeanDormer, type Fit as LeanFit, type Gable as LeanGable, type Lights as LeanLights } from '../place.ts';
import { type Edge as LeanEdge } from '../poly.ts';
import type { MassSite, Site } from './_api.ts';
import * as D from './_city-0-kit.ts';

function build(k: MassSite) {
  const door = D.mainDoor(k);
  if (!door) return;
  if (!D.porch(k, door, { width: 3.8, depth: 1.9, height: 2.6, roof: 'hip', rise: 0.6, posts: 'square', rail: 'none' })) { D.stoop(k, door); D.hood(k, door, { kind: 'hip' }); }
  D.entrance(k, door, { kind: 'casing' });
}


const leanWas = new LeanBuf(256), leanNow = new LeanBuf(256);
const leanNone: LeanFit = { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] };
const leanCuts: number[] = [];

function leanSwap(k: MassSite, was: (s: LeanShop) => void, now: (b: LeanBuf) => void) {
  for (const b of [leanWas, leanNow]) { b.nv = b.ni = 0; b.cuts = null; b.coarse = k.m.coarse; }
  was({ m: leanWas, col: null, lod: k.lod, fine: k.fine, gr: k.gr, pane: () => {} });
  const n = leanWas.ni;
  if (!n) return;
  now(leanNow);
  if (leanNow.ni >= n) return;
  const m = k.m, f = m.f, g = leanWas.f, I = m.idx, J = leanWas.idx;
  const same = (a: number, b: number) => f[a * 10] === g[b * 10] && f[a * 10 + 1] === g[b * 10 + 1] && f[a * 10 + 2] === g[b * 10 + 2] && f[a * 10 + 9] === g[b * 10 + 9];
  for (let t = m.ni - n, stop = Math.max(0, m.ni - 9000); t >= stop; t -= 3) {
    if (!same(I[t], J[0])) continue;
    let i = 1;
    while (i < n && same(I[t + i], J[i])) i++;
    if (i < n) continue;
    const c = m.c, v = I[t] * 4;
    if (c[v] !== leanWas.c[J[0] * 4] || c[v + 3] !== leanWas.c[J[0] * 4 + 3]) continue;
    leanCuts.push(t, t + n);
    const v0 = m.nv, s = leanNow;
    m.room(v0 + s.nv, m.ni + s.ni);
    m.f.set(s.f.subarray(0, s.nv * 10), v0 * 10); m.c.set(s.c.subarray(0, s.nv * 4), v0 * 4);
    for (let j = 0; j < s.ni; j++) m.idx[m.ni + j] = s.idx[j] + v0;
    m.nv += s.nv; m.ni += s.ni;
    return;
  }
}

function leanCell(b: LeanBuf, e: LeanEdge, L: LeanLights, surf: LeanSurf, a: number, z: number, lo: number, hi: number, o: number, u = 0) {
  if (z - a > 1e-3 && hi - lo > 1e-3) b.paint(surf, L.id, L.bw).wall(e, a, z, lo, hi, a - L.a + u, lo - L.y, o);
}
function leanGable(G: LeanGable): boolean {
  const L = G.lights, g = G.end;
  if (!L?.id || L.fill || G.timber !== undefined) return false;
  const lo = L.y + L.win.sill - 0.1, hi = lo + L.win.h + 0.2, p = Math.max(0, (L.bw - L.win.w) / 2 - 0.1), a = L.a + p, z = L.a + L.n * L.bw - p;
  return lo >= g.base - 0.05 && a >= g.s0 && z <= g.s1 && leanHeight(g, a) >= hi && leanHeight(g, z) >= hi;
}
function leanGableCell(b: LeanBuf, G: LeanGable, surf: LeanSurf, o: number) {
  const L = G.lights!, lo = L.y + L.win.sill - 0.1, p = Math.max(0, (L.bw - L.win.w) / 2 - 0.1);
  leanCell(b, G.end.e, L, surf, L.a + p, L.a + L.n * L.bw - p, lo, lo + L.win.h + 0.2, o);
}
function leanDormer(k: MassSite, b: LeanBuf, w: LeanWall, D: LeanDormer) {
  const { s0, s1, inset, y, head, rise, slope } = D, e = leanEdge(leanPt(w.e, 0, -inset), leanPt(w.e, w.e.len, -inset));
  const T = D.back - inset, W = s1 - s0, c = (s0 + s1) / 2, roof = k.detail.style.roof, ov = Math.min(0.2, W * 0.08), rear = head + slope * T, mid = k.lod === 1;
  const P = (s: number, h: number, o = 0) => leanAt(e, s, h, o);
  const L = D.lights?.id ? D.lights : undefined;
  const end = L ? L.a + L.n * L.bw : 0, lid = L ? L.y + L.win.floorH : 0;
  if (L && L.a <= s0 + 0.01 && end >= s1 - 0.01 && L.y <= y + 0.01 && lid >= head - 0.01) leanCell(b, e, L, D.surf, s0, s1, y, head, 0);
  else {
    b.paint(D.surf).wall(e, s0, s1, y, head, s0, 0);
    if (L) leanCell(b, e, L, D.surf, Math.max(s0, L.a), Math.min(s1, end), Math.max(y, L.y), Math.min(head, lid), 0.02);
  }
  b.paint(D.surf);
  for (const [s, g] of [[s0, -1], [s1, 1]] as const) b.faceTo([P(s, y), P(s, rear, -T), P(s, head)], e.tx * g, 0, e.tz * g);
  if (D.kind === 'gabled') {
    b.faceTo([P(s0, head), P(s1, head), P(c, head + rise)], e.nx, 0, e.nz);
    const x = mid ? ov : 0, up = mid ? 0.06 : 0, drop = (rise / (W / 2)) * x, f = x * 1.3;
    b.paint(roof);
    for (const s of [s0 - x, s1 + x]) b.faceTo([P(s, head - drop + up, f), P(c, head + rise + up, f), P(c, head + rise + up, -T), P(s, head - drop + up, -T)], 0, 1, 0);
    if (mid) {
      b.paint(w.style.trim);
      for (const s of [s0 - x, s1 + x]) b.faceTo([P(s, head - drop - 0.06, f), P(c, head + rise - 0.06, f), P(c, head + rise + 0.08, f), P(s, head - drop + 0.08, f)], e.nx, 0, e.nz);
    }
  } else {
    const lo = head - slope * ov, th = 0.14;
    b.paint(roof).faceTo([P(s0 - ov, lo + th, ov), P(s1 + ov, lo + th, ov), P(s1 + ov, rear + th, -T), P(s0 - ov, rear + th, -T)], 0, 1, 0);
    if (mid) b.paint(w.style.trim).wall(e, s0 - ov, s1 + ov, lo, lo + th, 0, 0, ov);
  }
}
function lean(k: MassSite) {
  if (k.lod === 0 || k.col) return;
  const d = k.detail, q = k.mass, foot = q.grounded ? Math.min(q.y0, q.foot) - 1.5 : q.y0;
  leanCuts.length = 0;
  for (const w of d.walls) {
    if (!w.fit || w.arc) continue;
    const swap = (one: Partial<LeanFit>, now: (b: LeanBuf) => void) => leanSwap(k, (s) => leanFittings(s, q, d, w, { ...leanNone, ...one }, foot), now);
    for (const D of w.fit.dormers) if (D.inset > 0 && D.timber === undefined && (D.kind === 'gabled' || D.kind === 'shed' || D.kind === 'flat')) swap({ dormers: [D] }, (b) => leanDormer(k, b, w, D));
  }
  const go = k.lod > 1 ? 0.08 : 0.03;
  if (!d.style.feat.has('timber')) for (const G of d.gables ?? []) if (leanGable(G)) {
    const surf = G.surf ?? (k.lod > 1 ? d.style.wall : d.style.top?.wall ?? d.style.wall);
    leanSwap(k, (s) => leanGableWas(s, G, surf, go, G.under), (b) => leanGableCell(b, G, surf, go));
  }
  if (!leanCuts.length) return;
  const order = Array.from({ length: leanCuts.length / 2 }, (_, i) => i * 2).sort((a, b) => leanCuts[a] - leanCuts[b]);
  const m = k.m;
  let from = leanCuts[order[0]], to = from;
  for (const i of order) {
    m.idx.copyWithin(to, from, leanCuts[i]); to += leanCuts[i] - from; from = leanCuts[i + 1];
  }
  m.idx.copyWithin(to, from, m.ni); m.ni = to + m.ni - from;
}

export default {
  id: 'osm:way/904620345',
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main' }); },
  draw: (k) => { lean(k); build(k); },
  collide: build,
} satisfies Site;
