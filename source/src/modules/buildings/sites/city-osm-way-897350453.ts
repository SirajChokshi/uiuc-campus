import { at, edgeAB, pt2, SURF, type Edge, type MassSite, type P3, type Site, type Wall } from './_api.ts';
import * as K from './_city-0-kit.ts';


const WHITE = { s: SURF.plain, c: 0xeeece6 };
const STONE = { s: SURF.concrete, c: 0x6a5650 };
const CONC = { s: SURF.concrete, c: 0xa39d92 };
const LAND = 0.9, TREAD = 0.3, SIDEWALK = 8.8;
type Dormer = NonNullable<Wall['fit']>['dormers'][number];
const taken = new WeakMap<Wall, Dormer>();

function group(k: MassSite, e: Edge, a: number, bw: number, n: number, w: number, y0: number, y1: number, o: number) {
  const m = k.m.paint(WHITE), gap = bw - w, s0 = a + gap / 2, s1 = a + n * bw - gap / 2, t = 0.1, d = o + 0.05;
  const bar = (u: number, v: number, lo: number, hi: number) => (k.lod ? m.wall(e, u, v, lo, hi, 0, 0, d) : m.ebox(e, u, v, lo, hi, o, d));
  bar(s0 - t, s1 + t, y1, y1 + t + 0.03);
  bar(s0 - t - 0.05, s1 + t + 0.05, y0 - 0.1, y0);
  bar(s0 - t, s0, y0, y1); bar(s1, s1 + t, y0, y1);
  for (let i = 1; i < n; i++) bar(a + i * bw - gap / 2 - 0.01, a + i * bw + gap / 2 + 0.01, y0, y1);
}

function dormer(k: MassSite, w: Wall, D: Dormer) {
  const m = k.m, e = edgeAB(pt2(w.e, 0, -D.inset), pt2(w.e, w.e.len, -D.inset));
  const { s0, s1, y, head } = D, c = (s0 + s1) / 2, T = D.back - D.inset;
  const P = (s: number, h: number, o = 0) => at(e, s, h, o);
  m.paint(D.surf).wall(e, s0, s1, y - 0.6, head, 0, 0);
  for (const [s, sg] of [[s0, -1], [s1, 1]]) m.faceTo([P(s, y - 0.6), P(s, y - 0.6, -T), P(s, head, -T), P(s, head)], e.tx * sg, 0, e.tz * sg);
  const ov = k.col ? 0 : 0.6, top = head + 0.22, pk = top + 0.7, back = -1.3;
  const A = P(s0 - ov, top, ov), B = P(s1 + ov, top, ov), Q0 = P(c - 0.6, pk, back), Q1 = P(c + 0.6, pk, back);
  m.paint(k.detail.style.roof);
  m.faceTo([A, B, Q1, Q0], e.nx * 0.4, 1, e.nz * 0.4);
  m.faceTo([A, Q0, P(c - 0.6, pk, -T), P(s0 - ov, top, -T)], -e.tx * 0.4, 1, -e.tz * 0.4);
  m.faceTo([B, Q1, P(c + 0.6, pk, -T), P(s1 + ov, top, -T)], e.tx * 0.4, 1, e.tz * 0.4);
  m.faceTo([Q0, Q1, P(c + 0.6, pk, -T), P(c - 0.6, pk, -T)], 0, 1, 0);
  if (k.col) return;
  m.paint(WHITE);
  if (k.lod === 2) m.wall(e, s0 - ov, s1 + ov, head, top, 0, 0, ov);
  else m.ebox(e, s0 - ov, s1 + ov, head, top, -T, ov, 2);
  const L = D.lights;
  if (L?.id) {
    const bw = L.win.w + 0.12, a = c - (bw * L.n) / 2, y0 = L.y + L.win.sill, y1 = y0 + L.win.h;
    const lo = Math.max(L.y, y0 - 0.05), hi = Math.min(L.y + L.win.floorH, y1 + 0.05);
    m.paint(D.surf, L.id, bw).wall(e, a, a + bw * L.n, lo, hi, 0, lo - L.y, 0.02);
    if (k.lod < 2) group(k, e, a, bw, L.n, L.win.w, y0, y1, 0.02);
  }
}

function steps(k: MassSite) {
  const o = k.doors.find((d) => d.main);
  if (!o) return;
  const m = k.m, e = o.wall.e, g = o.ground, y = g + o.rise, l = o.s - 0.8, r = o.s + 0.8;
  const n = Math.max(2, Math.round(o.rise / 0.17)), rise = o.rise / n, out = LAND + (n - 1) * TREAD;
  const ramp: P3[] = [at(e, l, y, LAND), at(e, r, y, LAND), at(e, r, g, out + TREAD), at(e, l, g, out + TREAD)];
  if (k.lod === 2 && !k.col) return;
  m.paint(CONC).ebox(e, l, r, g - 1, y, 0, LAND, 1);
  if (k.col) { m.faceTo(ramp, 0, 1, 0); return; }
  for (let i = 1; i < n; i++) m.ebox(e, l, r, g - 1, y - i * rise, LAND + (i - 1) * TREAD, LAND + i * TREAD, 1);
  const G = (s: number, d: number): P3 => { const [x, z] = pt2(e, s, d); return [x, k.groundY(x, z) + 0.06, z]; };
  const seg = k.lod ? 1 : 5;
  for (let i = 0; i < seg; i++) {
    const u = out - 0.1 + ((SIDEWALK - out + 0.1) * i) / seg, v = out - 0.1 + ((SIDEWALK - out + 0.1) * (i + 1)) / seg;
    m.faceTo([G(o.s - 0.6, u), G(o.s + 0.6, u), G(o.s + 0.6, v), G(o.s - 0.6, v)], 0, 1, 0);
  }
  m.paint(WHITE);
  const d0 = o.s - o.w / 2, d1 = o.s + o.w / 2, dh = y + o.h;
  m.relief(e, d0 - 0.12, d1 + 0.12, dh, dh + 0.14, 0.05);
  if (!k.lod) { m.relief(e, d0 - 0.12, d0, y, dh, 0.05); m.relief(e, d1, d1 + 0.12, y, dh, 0.05); }
  const t = k.top;
  for (const s of [0.3, e.len - 0.3]) {
    m.paint(k.detail.style.wall).ebox(e, s - 0.33, s + 0.33, t - 0.3, t + 0.25, -0.6, 0.03, 3);
    m.paint(STONE).ebox(e, s - 0.37, s + 0.37, t + 0.25, t + 0.33, -0.64, 0.07);
  }
}

const OV = 0.8, DROP = 0.25;
const ring = (e: Edge, y: number): P3[] => [at(e, 0, y, 0), at(e, e.len, y, 0), at(e, e.len + OV, y - DROP, OV), at(e, -OV, y - DROP, OV)];

function closeEaves(d: MassSite['detail']) {
  d.roof.eaves = d.walls.map((w) => ({ q: ring(w.e, d.roof.eave), rake: false }));
}

function eaves(k: MassSite) {
  if (k.col || k.mass.part !== 0) return;
  const m = k.m, y = k.mass.y1, o = OV + 0.2, hi = y - DROP, lo = hi - 0.27;
  for (const w of k.detail.walls) {
    const e = w.e, L = e.len, P = (s: number, h: number, d: number) => at(e, s, h, d);
    if (k.lod === 2) m.paint(k.detail.style.roof).faceTo([P(0, y, 0), P(L, y, 0), P(L + o, hi, o), P(-o, hi, o)], e.nx * 0.35, 1, e.nz * 0.35);
    else m.paint(k.detail.style.roof).faceTo([P(-OV, hi + 0.01, OV - 0.02), P(L + OV, hi + 0.01, OV - 0.02), P(L + o, hi, o), P(-o, hi, o)], 0, 1, 0);
    m.paint(WHITE).wall(e, -o, L + o, lo, hi, 0, 0, o);
    if (k.lod < 2) m.faceTo([P(-OV + 0.05, lo, OV - 0.05), P(L + OV - 0.05, lo, OV - 0.05), P(L + o, lo, o), P(-o, lo, o)], 0, -1, 0);
  }
}

function balcony(k: MassSite) {
  if (k.col || k.mass.part !== 0 || k.lod === 2) return;
  const w = k.detail.walls.find((q) => q.e.nx > 0.9);
  if (!w) return;
  const m = k.m.paint(WHITE), e = w.e, c = e.len / 2, a = c - 1.0, b = c + 1.0, d = 0.75, y = k.model.base + 4.25, h = 0.9;
  m.ebox(e, a - 0.05, b + 0.05, y - 0.16, y, 0, d + 0.05);
  const P = (s: number, v: number, o: number) => at(e, s, y + v, o);
  if (k.lod) {
    for (const v of [0.1, h]) {
      m.wall(e, a, b, y + v - 0.04, y + v + 0.04, 0, 0, d);
      for (const [s, sg] of [[a, -1], [b, 1]]) m.faceTo([P(s, v - 0.04, 0), P(s, v - 0.04, d), P(s, v + 0.04, d), P(s, v + 0.04, 0)], e.tx * sg, 0, e.tz * sg);
    }
    for (const s of [a, c, b]) m.wall(e, s - 0.05, s + 0.05, y, y + h, 0, 0, d);
    for (const [u, v] of [[a, c], [c, b]]) for (const [p, q] of [[u, v], [v, u]]) m.faceTo([P(p - 0.04, 0.1, d), P(p + 0.04, 0.1, d), P(q + 0.04, h, d), P(q - 0.04, h, d)], e.nx, 0, e.nz);
    return;
  }
  const t = 0.06;
  for (const v of [0.1, h]) {
    m.beam(P(a, v, d), P(b, v, d), t);
    for (const s of [a, b]) m.beam(P(s, v, 0), P(s, v, d), t);
  }
  for (const s of [a, c, b]) m.beam(P(s, 0, d), P(s, h, d), 0.08);
  for (const [u, v] of [[a, c], [c, b]]) { m.beam(P(u, 0.1, d), P(v, h, d), 0.04); m.beam(P(u, h, d), P(v, 0.1, d), 0.04); }
  for (const s of [a, b]) { m.beam(P(s, 0.1, 0), P(s, h, d), 0.04); m.beam(P(s, h, 0), P(s, 0.1, d), 0.04); }
  for (const s of [a + 0.2, b - 0.2]) m.beam(P(s, -0.5, 0), P(s, -0.14, d - 0.1), 0.08);
}

function build(k: MassSite) {
  steps(k);
  eaves(k);
  balcony(k);
  for (const w of k.detail.walls) {
    const D = taken.get(w);
    if (D) dormer(k, w, D);
    if (k.col || k.lod === 2) continue;
    for (const p of w.fit?.panels ?? []) {
      if (!p.win) continue;
      const y0 = p.base + p.win.sill, y1 = y0 + p.win.h;
      group(k, w.e, p.a, p.bw, p.n, p.win.w, y0, y1, 0);
      if (p.n === 1) { const c = p.a + p.bw / 2, h = p.win.w / 2; k.m.paint(WHITE).wall(w.e, c - h, c + h, y1 - 0.5, y1 - 0.42, 0, 0, 0.03); }
    }
  }
}

export default {
  id: 'osm:way/897350453',
  keepCorrections: true,
  arrange(city, model, reg) {
    K.prepare(city, model, reg, { doors: 'none', noLamp: 'all' });
    closeEaves(model.detail![0]);
    const o = model.doors?.find((d) => d.main);
    if (o) model.terraces = [{ at: pt2(o.wall.e, o.s, 1), tx: o.wall.e.tx, tz: o.wall.e.tz, hw: 2, hd: 1 }];
    for (const w of model.detail![0].walls) if (w.fit?.dormers.length) { taken.set(w, w.fit.dormers[0]); w.fit.dormers = []; }
  },
  draw: build,
  collide: build,
} satisfies Site;
