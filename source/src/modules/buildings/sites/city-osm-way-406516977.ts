import { fittings as leanFittings, type Shop as LeanShop } from '../fittings.ts';
import { MeshBuf as LeanBuf, at as leanAt, edgeAB as leanEdge, pt2 as leanPt, type Surf as LeanSurf } from '../mesh.ts';
import { type Wall as LeanWall } from '../model.ts';
import { type Dormer as LeanDormer, type Fit as LeanFit, type Lights as LeanLights } from '../place.ts';
import { type Edge as LeanEdge } from '../poly.ts';
import { FIN } from '../realism/roofwork-kit.ts';
import { SURF, at, edgeAB, pt2, type Edge, type MassSite, type P3, type Site } from './_api.ts';

const WOOD = { s: SURF.wood, c: 0x5a3b33 };
const CREAM = { s: SURF.stucco, c: 0xe6dcc2 };
type V2 = [number, number];

const poly = (k: MassSite, e: Edge, p: V2[], o: number) => k.m.faceTo(p.map(([s, y]) => at(e, s, y, o)), e.nx, 0, e.nz);

function timber(k: MassSite, e: Edge, a: V2, b: V2, w: number, o = 0.06) {
  const ds = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(ds, dy), ns = (-dy / l) * w / 2, ny = (ds / l) * w / 2;
  const q: V2[] = [[a[0] - ns, a[1] - ny], [b[0] - ns, b[1] - ny], [b[0] + ns, b[1] + ny], [a[0] + ns, a[1] + ny]];
  poly(k, e, q, o);
  if (k.lod === 0) for (const [i, sg] of [[0, -1], [2, 1]] as const) {
    const A = q[i], B = q[i + 1];
    k.m.faceTo([at(e, A[0], A[1], 0), at(e, B[0], B[1], 0), at(e, B[0], B[1], o), at(e, A[0], A[1], o)], e.tx * ns * sg, ny * sg, e.tz * ns * sg);
  }
}

function shield(k: MassSite, e: Edge, s: number, y: number, r: number, o: number) {
  const p: V2[] = k.lod ? [[0.8, 1], [0.8, -0.5], [0, -1.3], [-0.8, -0.5], [-0.8, 1]] : [[0, 1.35], [0.35, 0.95], [0.8, 0.8], [0.8, -0.5], [0, -1.3], [-0.8, -0.5], [-0.8, 0.8], [-0.35, 0.95]];
  poly(k, e, p.map(([u, v]): V2 => [s + u * r, y + v * r]), o);
}

function front(k: MassSite) {
  const m = k.m, e = edgeAB([1506.6, 239.3], [1506.6, 245.8]), B = k.model.base, T = k.mass.y1, R = k.detail.roof.top - T, c = 3.25;
  const half = (h: number) => c * (1 - h / R);
  if (k.lod < 2) {
    m.paint(WOOD);
    const rail = 1.6, post = 1.55, w = 0.26;
    m.ebox(e, -0.05, 6.55, T - 0.32, T + 0.12, 0, 0.1);
    timber(k, e, [c, T], [c, T + R - 0.1], w, 0.07);
    timber(k, e, [c - half(rail), T + rail], [c + half(rail), T + rail], w, 0.065);
    for (const g of [-1, 1]) {
      timber(k, e, [c + g * post, T], [c + g * post, T + rail], w);
      timber(k, e, [c + g * 0.18, T + 0.1], [c + g * (post - 0.15), T + rail - 0.05], 0.22, 0.055);
      shield(k, e, c + g * 0.6, T + rail + 0.55, 0.25, 0.04);
    }
    const a = 1.95, b = 6.05, mid = (a + b) / 2, hw = (b - a) / 2, top = T - 0.3, spring = B + 2.95, crown = top - 0.08, rise = crown - spring;
    const rad = (hw * hw + rise * rise) / (2 * rise), Y = (s: number) => crown - rad + Math.sqrt(rad * rad - (s - mid) ** 2);
    const n = k.lod ? 4 : 14;
    for (let i = 0; i < n; i++) {
      const s0 = a + ((b - a) * i) / n, s1 = a + ((b - a) * (i + 1)) / n;
      m.paint(CREAM); poly(k, e, [[s0, Y(s0)], [s1, Y(s1)], [s1, top + 0.05], [s0, top + 0.05]], 0.05);
      m.paint(WOOD); poly(k, e, [[s0, Y(s0) - 0.14], [s1, Y(s1) - 0.14], [s1, Y(s1) + 0.02], [s0, Y(s0) + 0.02]], 0.07);
    }
    const sill = B + 1.15, tr = B + 2.7, bar = (s0: number, s1: number, y0: number, y1: number, o = 0.06) => (k.lod ? m.wall(e, s0, s1, y0, y1, 0, 0, o) : m.relief(e, s0, s1, y0, y1, o));
    m.paint(WOOD);
    bar(a - 0.1, a + 0.04, sill, spring + 0.02); bar(b - 0.04, b + 0.1, sill, spring + 0.02);
    bar(a - 0.1, b + 0.1, sill - 0.14, sill + 0.04, 0.12); bar(a, b, tr - 0.07, tr + 0.07);
    const l = a + 1.0, r = b - 1.0;
    for (const s of [l, r]) bar(s - 0.08, s + 0.08, sill, Y(s));
    if (k.lod === 0) {
      for (let i = 1; i < 8; i++) { const s = a + ((b - a) * i) / 8; if (Math.abs(s - l) > 0.1 && Math.abs(s - r) > 0.1) bar(s - 0.025, s + 0.025, tr, Y(s), 0.04); }
      bar(a, b, tr + 0.3, tr + 0.35, 0.04);
      for (const s of [a + 0.5, b - 0.5]) bar(s - 0.025, s + 0.025, sill, tr, 0.04);
      bar(a, l, B + 1.95, B + 2.0, 0.04); bar(r, b, B + 1.95, B + 2.0, 0.04);
    }
  }
  const roof = k.detail.style.roof, tag = k.fine ? FIN.slope : 0, o = 0.3;
  const full: V2[] = [[2.3, (R * (c - 2.3)) / c + 0.02], [2.95, 0.44], [3.45, 0.1], [3.95, -0.1]];
  const prof: V2[] = k.lod === 0 ? full : k.lod === 1 ? [full[0], [3.15, 0.3], full[3]] : [[2.6, (R * (c - 2.6)) / c + 0.02], full[3]];
  for (const [g, back] of [[-1, -6.4], [1, -19.6]] as const) for (let i = 0; i < prof.length - 1; i++) {
    const [u0, v0] = prof[i], [u1, v1] = prof[i + 1], P = (u: number, v: number, q: number): P3 => at(e, c + g * u, T + v, q);
    m.paint(roof, tag).faceTo([P(u0, v0, o), P(u1, v1, o), P(u1, v1, back), P(u0, v0, back)], 0, 1, 0);
    m.paint(WOOD);
    if (k.lod < 2) poly(k, e, [[c + g * u0, T + v0 - 0.24], [c + g * u1, T + v1 - 0.24], [c + g * u1, T + v1], [c + g * u0, T + v0]], o);
    if (k.lod < 2) m.faceTo([P(u0, v0 - 0.24, o), P(u1, v1 - 0.24, o), P(u1, v1 - 0.24, back), P(u0, v0 - 0.24, back)], 0, -1, 0);
  }
  const d = k.doors.find((o) => o.main);
  if (d && k.lod < 2) {
    const f = m.f, col = m.c, top = d.ground + d.rise + 0.05;
    for (let i = m.nv - 1; i >= 0 && i > m.nv - 4000; i--) {
      const x = f[i * 10], y = f[i * 10 + 1], z = f[i * 10 + 2], j = i * 4;
      if (col[j + 3] !== SURF.dressed || col[j] !== 0xb3 || col[j + 1] !== 0xab) continue;
      if (x > 1506.62 || x < 1502 || y > top || Math.abs(z - (239.3 + d.s)) > 1.2) continue;
      col[j] = 0x9a; col[j + 1] = 0x4e; col[j + 2] = 0x3c; col[j + 3] = SURF.brick;
    }
  }
}

function dormers(k: MassSite) {
  if (k.lod === 2) return;
  const m = k.m, roof = k.detail.style.roof;
  for (const w of k.detail.walls) for (const D of w.fit?.dormers ?? []) {
    if (D.kind !== 'gabled') continue;
    const e = edgeAB(pt2(w.e, 0, -D.inset), pt2(w.e, w.e.len, -D.inset)), c = (D.s0 + D.s1) / 2, hw = (D.s1 - D.s0) / 2, back = -(D.back - D.inset);
    m.paint(CREAM); poly(k, e, [[D.s0 + 0.08, D.head + 0.06], [D.s1 - 0.08, D.head + 0.06], [c, D.head + D.rise - 0.06]], 0.015);
    if (k.lod === 0) { m.paint(WOOD); shield(k, e, c, D.head + D.rise * 0.38, Math.min(0.16, D.rise * 0.2), 0.03); }
    const prof: V2[] = k.lod ? [[0, D.rise + 0.2], [hw * 0.9, D.rise * 0.15 + 0.12], [hw + 0.5, 0.04]] : [[0, D.rise + 0.2], [hw * 0.75, D.rise * 0.3 + 0.14], [hw + 0.15, 0.1], [hw + 0.5, 0.04]];
    const o = 0.35;
    for (const g of [-1, 1]) for (let i = 0; i < prof.length - 1; i++) {
      const [u0, v0] = prof[i], [u1, v1] = prof[i + 1], P = (u: number, v: number, q: number): P3 => at(e, c + g * u, D.head + v, q);
      m.paint(roof).faceTo([P(u0, v0, o), P(u1, v1, o), P(u1, v1, back), P(u0, v0, back)], 0, 1, 0);
      if (k.lod && i) continue;
      m.paint(WOOD);
      poly(k, e, [[c + g * u0, D.head + v0 - 0.16], [c + g * u1, D.head + v1 - 0.16], [c + g * u1, D.head + v1], [c + g * u0, D.head + v0]], o);
      if (k.lod === 0) m.faceTo([P(u0, v0 - 0.16, o), P(u1, v1 - 0.16, o), P(u1, v1 - 0.16, i ? back : 0), P(u0, v0 - 0.16, i ? back : 0)], 0, -1, 0);
    }
  }
}

function draw(k: MassSite) {
  if (k.mass.part === 0) front(k);
  dormers(k);
  if (k.mass.part === 2 && k.lod < 2) {
    const e = edgeAB([1517.5, 232.4], [1513.3, 236.7]), c = e.len / 2, y = k.model.base + 2.0;
    k.m.paint(WOOD).ebox(e, c - 1.35, c + 1.35, y - 0.12, y + 1.02, 0, 0.08);
    k.m.paint({ s: SURF.plain, c: 0xf2eee4 }).wall(e, c - 1.22, c + 1.22, y, y + 0.9, 0, 0, 0.09);
    if (k.lod === 0) k.signs.push({ text: 'CU Potters', p: at(e, c, y + 0.45, 0.1), nx: e.nx, nz: e.nz, w: 2.4, h: 0.8, fg: 0x4a3028, bg: 0xf2eee4, serif: true, lit: false });
  }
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
  if (!leanCuts.length) return;
  const order = Array.from({ length: leanCuts.length / 2 }, (_, i) => i * 2).sort((a, b) => leanCuts[a] - leanCuts[b]);
  const m = k.m;
  let from = leanCuts[order[0]], to = from;
  for (const i of order) {
    m.idx.copyWithin(to, from, leanCuts[i]); to += leanCuts[i] - from; from = leanCuts[i + 1];
  }
  m.idx.copyWithin(to, from, m.ni); m.ni = to + m.ni - from;
}

export default { id: 'osm:way/406516977', keepCorrections: true, draw: (k) => { lean(k); draw(k); } } satisfies Site;
