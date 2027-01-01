import { at, edgeAB, pt2, SURF, shade, type Edge, type MassSite, type P3, type Site } from './_api.ts';
import * as D from './_city-0-kit.ts';

const WHITE = { s: SURF.plain, c: 0xf1efe9 };
const GLASS = { s: SURF.glass, c: 0x3a444c };
const DARK = { s: SURF.plain, c: 0x34383a };
const CONC = { s: SURF.concrete, c: 0xa8a398 };
const IRON = { s: SURF.metal, c: 0x262626 };
const SILL = { s: SURF.dressed, c: 0xd3c4a2 };
const FRONT = edgeAB([801, 603], [801, 591.6]), BACK = edgeAB([792, 591.6], [792, 603]);
const GABLES: [Edge, number][] = [[FRONT, 3.0], [FRONT, 7.8], [BACK, 4.2], [BACK, 9.0]];
const HW = 1.5, CHEEK = 0.7, RISE = 1.75, DEEP = 3.2;

const flat = (k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => k.m.wall(e, s0, s1, y0, y1, s0, y0, o);
function bar(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, d: number) {
  if (k.lod) flat(k, e, s0, s1, y0, y1, d); else k.m.relief(e, s0, s1, y0, y1, d);
}
function solid(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, open = 1) {
  const [x, z] = pt2(e, (s0 + s1) / 2, (o0 + o1) / 2);
  k.m.box(x, y0, z, s1 - s0, y1 - y0, o1 - o0, e.tx, e.tz, open);
}
const pane = (k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o = 0.03) =>
  k.pane(e, s0, s1, y0, y1, o, { ...k.model.detail![0].style.win, frame: WHITE.c, room: 1 }, 1, WHITE);

function frame(k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, n: number, sill = true) {
  if (k.lod === 2) return;
  const t = 0.09;
  k.m.paint(WHITE);
  if (!k.lod) {
    bar(k, e, a - t, a, y0, y1, 0.06); bar(k, e, b, b + t, y0, y1, 0.06);
    bar(k, e, a - t, b + t, y1, y1 + t, 0.06); bar(k, e, a - t, b + t, y0 - t, y0, 0.06);
  }
  for (let i = 1; i < n; i++) { const s = a + ((b - a) * i) / n; bar(k, e, s - 0.05, s + 0.05, y0, y1, 0.05); }
  if (sill) { k.m.paint(SILL); bar(k, e, a - 0.15, b + 0.15, y0 - 0.2, y0 - t, 0.12); }
}

function gable(k: MassSite, e: Edge, c: number) {
  const m = k.m, st = k.detail.style, y = k.mass.y1, s = y + CHEEK, top = s + RISE, a = c - HW, b = c + HW;
  m.paint(st.wall).faceTo([at(e, a, y - 0.1, 0.005), at(e, b, y - 0.1, 0.005), at(e, b, s, 0.005), at(e, c, top, 0.005), at(e, a, s, 0.005)], e.nx, 0, e.nz);
  for (const sg of [-1, 1]) {
    const x = c + sg * HW;
    m.paint(st.wall).faceTo([at(e, x, y - 0.1, 0), at(e, x, y - 0.1, -1.4), at(e, x, s, -1.4), at(e, x, s, 0)], e.tx * sg, 0, e.tz * sg);
    const o = c + sg * (HW + 0.2), lo = s - 0.16, hi = top + 0.08;
    const q: P3[] = [at(e, o, lo, 0.18), at(e, c, hi, 0.18), at(e, c, hi, -DEEP), at(e, o, lo, -DEEP)];
    m.paint(st.roof).faceTo(q, e.tx * sg, 1, e.tz * sg);
    if (k.lod === 2) continue;
    m.paint(WHITE).faceTo([at(e, o, lo - 0.16, 0.18), at(e, c, hi - 0.16, 0.18), at(e, c, hi, 0.18), at(e, o, lo, 0.18)], e.nx, 0, e.nz);
    if (!k.lod) {
      m.faceTo(q.map((p): P3 => [p[0], p[1] - 0.16, p[2]]), 0, -1, 0);
      m.faceTo([at(e, o, lo - 0.16, 0.18), at(e, o, lo - 0.16, -1.4), at(e, o, lo, -1.4), at(e, o, lo, 0.18)], e.tx * sg, 0, e.tz * sg);
    }
  }
  if (k.lod === 2) return;
  const w0 = c - 0.95, w1 = c + 0.95, y0 = y - 0.6, y1 = s - 0.05;
  pane(k, e, w0, w1, y0, y1);
  if (k.lod) { m.paint(WHITE); flat(k, e, w0 - 0.09, w1 + 0.09, y0 - 0.09, y1 + 0.09, 0.02); }
  else { m.paint(WHITE); for (const f of [1 / 3, 2 / 3]) flat(k, e, w0, w1, y0 + (y1 - y0) * f - 0.02, y0 + (y1 - y0) * f + 0.02, 0.04); }
  frame(k, e, w0, w1, y0, y1, 3);
}

function seg(c: number, hw: number, y: number, rise: number, n: number, g = 0): [number, number][] {
  const R = (hw * hw + rise * rise) / (2 * rise), A = Math.asin(hw / R), cy = y + rise - R;
  return Array.from({ length: n + 1 }, (_, i) => { const t = A - (2 * A * i) / n; return [c + (R + g) * Math.sin(t), cy + (R + g) * Math.cos(t)]; });
}
function ring(k: MassSite, e: Edge, I: [number, number][], O: [number, number][], o0: number, o1: number, sides: boolean) {
  const m = k.m, P = (q: [number, number], o: number) => at(e, q[0], q[1], o);
  for (let i = 0; i + 1 < I.length; i++) {
    m.faceTo([P(I[i], o1), P(I[i + 1], o1), P(O[i + 1], o1), P(O[i], o1)], e.nx, 0, e.nz);
    if (!sides) continue;
    const u = I[i][1] - I[i + 1][1], v = I[i][0] - I[i + 1][0];
    m.faceTo([P(I[i], o0), P(I[i + 1], o0), P(I[i + 1], o1), P(I[i], o1)], -e.tx * u, -v, -e.tz * u);
    m.faceTo([P(O[i], o0), P(O[i + 1], o0), P(O[i + 1], o1), P(O[i], o1)], e.tx * u, v, e.tz * u);
  }
}

function sunroom(k: MassSite, e: Edge, c: number, hw: number) {
  const m = k.m, b = k.model.base, y0 = b + 0.55, ys = b + 2.6, rise = 0.4, n = k.lod ? 4 : 8, t = 0.12;
  if (k.lod === 2) { pane(k, e, c - hw, c + hw, y0, ys + 0.2, 0.05); return; }
  const I = seg(c, hw, ys, rise, n), O = seg(c, hw, ys, rise, n, t);
  pane(k, e, c - hw, c + hw, y0, ys);
  m.paint(GLASS).faceTo(I.map(([s, y]) => at(e, s, y, 0.03)), e.nx, 0, e.nz);
  m.paint(WHITE);
  ring(k, e, I, O, 0, 0.08, !k.lod);
  bar(k, e, c - hw - t, c - hw, y0, ys + 0.02, 0.08); bar(k, e, c + hw, c + hw + t, y0, ys + 0.02, 0.08);
  bar(k, e, c - hw, c + hw, y0 - t, y0, 0.08);
  bar(k, e, c - 0.05, c + 0.05, y0, ys + rise, 0.06);
  bar(k, e, c - hw, c + hw, ys - 0.05, ys + 0.05, 0.06);
  bar(k, e, c - hw, c + hw, (y0 + ys) / 2 - 0.05, (y0 + ys) / 2 + 0.05, 0.06);
  if (!k.lod) {
    const st = k.detail.style.wall;
    m.paint({ s: st.s, c: shade(st.c, 0.9) });
    ring(k, e, O, seg(c, hw, ys, rise, n, t + 0.22), 0, 0.04, true);
    m.paint(SILL); bar(k, e, c - hw - 0.2, c + hw + 0.2, y0 - 0.25, y0 - t, 0.14);
  }
}

function entry(k: MassSite) {
  const d = k.doors.find((o) => o.main);
  if (!d) return;
  const m = k.m, e = d.wall.e, g = d.ground, y = g + d.rise, c = d.s, L = 1.2, T = 0.32, n = 3, r = d.rise / n;
  const a = c - 1.15, b = c + 1.15, out = L + (n - 1) * T;
  m.paint(CONC);
  if (k.col) {
    m.ebox(e, a, b, g - 1, y, 0, L, 1);
    m.faceTo([at(e, a, y, L), at(e, b, y, L), at(e, b, g, out + T), at(e, a, g, out + T)], 0, 1, 0);
    for (const s of [a, b - 0.1]) m.ebox(e, s, s + 0.1, y, y + 0.9, 0, L, 1);
    return;
  }
  solid(k, e, a, b, g - 1, y, 0, L);
  pave(k, e, c - 0.7, c + 0.7, out, 6.8);
  if (k.lod === 2) return;
  if (k.lod) m.faceTo([at(e, a, y, L), at(e, b, y, L), at(e, b, g, out), at(e, a, g, out)], 0, 1, 0);
  else {
    for (let i = 1; i < n; i++) m.ebox(e, a, b, g - 1, y - i * r, L + (i - 1) * T, L + i * T, 1);
    m.paint(IRON);
    for (const s of [a + 0.08, b - 0.08]) {
      const p0 = at(e, s, y + 0.9, 0.3), p1 = at(e, s, y + 0.9, L - 0.05), p2 = at(e, s, g + r + 0.9, out - 0.1);
      m.beam(p0, p1, 0.04); m.beam(p1, p2, 0.04); m.beam(p2, [p2[0], g + r, p2[2]], 0.04);
      for (let i = 0; i < 6; i++) { const p = at(e, s, y + 0.9, 0.35 + i * 0.16); m.beam(p, [p[0], y, p[2]], 0.025); }
    }
  }
  const st = k.detail.style.wall, hw = 0.8, t = 0.28, dep = 0.3, ys = y + d.h + 0.15, k8 = k.lod ? 4 : 8;
  m.paint({ s: st.s, c: shade(st.c, 0.97) });
  const I = seg(c, hw, ys, 0.3, k8), O = seg(c, hw, ys, 0.3, k8, t);
  for (const [i, o] of [[0, 0], [k8, k8]]) {
    const q = (u: [number, number], d: number) => at(e, u[0], u[1], d), lo = (u: [number, number], d: number) => at(e, u[0], y, d);
    m.faceTo([lo(I[i], dep), lo(O[o], dep), q(O[o], dep), q(I[i], dep)], e.nx, 0, e.nz);
    const sg = i ? -1 : 1;
    m.faceTo([lo(I[i], 0), lo(I[i], dep), q(I[i], dep), q(I[i], 0)], e.tx * sg, 0, e.tz * sg);
    m.faceTo([lo(O[o], 0), lo(O[o], dep), q(O[o], dep), q(O[o], 0)], -e.tx * sg, 0, -e.tz * sg);
  }
  ring(k, e, I, O, 0, dep, true);
  m.paint(WHITE);
  bar(k, e, c - 0.62, c - 0.5, y, y + d.h, 0.05); bar(k, e, c + 0.5, c + 0.62, y, y + d.h, 0.05);
  bar(k, e, c - 0.62, c + 0.62, y + d.h, y + d.h + 0.12, 0.05);
  if (!k.lod) { m.paint(IRON); bar(k, e, c - 0.1, c + 0.1, ys + 0.68, ys + 0.92, 0.16); }
}

function pave(k: MassSite, e: Edge, s0: number, s1: number, o0: number, o1: number) {
  if (k.lod === 2) return;
  const n = Math.max(1, Math.ceil((o1 - o0) / (k.lod ? 4 : 1.5)));
  const P = (s: number, o: number): P3 => { const [x, z] = pt2(e, s, o); return [x, k.groundY(x, z) + 0.05, z]; };
  k.m.paint(CONC);
  for (let i = 0; i < n; i++) { const u = o0 + ((o1 - o0) * i) / n, v = o0 + ((o1 - o0) * (i + 1)) / n; k.m.faceTo([P(s0, u), P(s1, u), P(s1, v), P(s0, v)], 0, 1, 0); }
}

function build(k: MassSite) {
  const p = k.mass.part, m = k.m, b = k.model.base;
  if (p === 0) entry(k);
  if (k.col) return;
  if (p === 0) {
    for (const [e, c] of GABLES) gable(k, e, c);
    m.paint(k.detail.style.wall).box(796.7, b + 7.5, 599.3, 1.0, 2.1, 1.3, 1, 0, 1);
    if (k.lod === 2) return;
    m.paint(SILL).box(796.7, b + 9.6, 599.3, 1.15, 0.15, 1.45, 1, 0, 0);
    for (const o of D.windows(k, D.wallsFacing(k, 'E'))) frame(k, o.wall.e, o.s0, o.s1, o.y0, o.y1, o.width > 1 ? 3 : 1, false);
    const S = edgeAB([792, 603], [801, 603]), y = k.mass.y1;
    pane(k, S, 6.7, 7.7, y - 0.6, y + 0.6);
    if (k.lod) { m.paint(WHITE); flat(k, S, 6.61, 7.79, y - 0.69, y + 0.69, 0.02); }
    frame(k, S, 6.7, 7.7, y - 0.6, y + 0.6, 2);
    if (!k.lod) {
      m.paint(DARK);
      for (const s of [0.9, 4.7, 10.4]) flat(k, FRONT, s - 0.35, s + 0.35, b + 0.12, b + 0.4, 0.02);
    }
  }
  if (p === 2) {
    const S = edgeAB([794, 605.8], [800.2, 605.8]);
    sunroom(k, S, 1.75, 0.9); sunroom(k, S, 4.45, 0.9);
    sunroom(k, edgeAB([800.2, 605.8], [800.2, 603]), 1.4, 0.85);
    sunroom(k, edgeAB([794, 603], [794, 605.8]), 1.4, 0.85);
  }
  if (p === 1 && k.doors[0]) pave(k, k.doors[0].wall.e, 0.3, 6.0, 0, 7.4);
  if (p === 1 && k.lod < 2) for (const d of k.doors) {
    const e = d.wall.e, y = d.ground + d.rise + d.h, a = d.s - d.w / 2, b = d.s + d.w / 2;
    m.paint(WHITE); bar(k, e, a - 0.05, b + 0.05, y, y + 0.5, 0.03);
    m.paint(DARK);
    for (let i = 0; i < 5; i++) flat(k, e, a + (i * d.w) / 5 + 0.05, a + ((i + 1) * d.w) / 5 - 0.05, y + 0.1, y + 0.42, 0.05);
  }
}

export default {
  id: 'osm:way/406509774',
  keepCorrections: true,
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'main', noSign: true, noSteps: true, noLamp: true, bands: true, cornice: true });
    const i = model.masses.findIndex((q) => q.part === 0), R = model.detail?.[i]?.roof;
    if (!R) return;
    R.eaves = R.eaves.flatMap((v) => {
      const [A, B, C, E] = v.q;
      if (v.rake || Math.abs(A[0] - B[0]) > 0.2) return [v];
      const cuts = GABLES.filter(([e]) => Math.abs(e.a[0] - A[0]) < 0.4).map(([e, c]) => pt2(e, c, 0)[1]);
      const dir = Math.sign(B[2] - A[2]);
      const L = (p: P3, q: P3, z: number): P3 => { const f = (z - p[2]) / (q[2] - p[2]); return [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f, z]; };
      const zs = [A[2], ...cuts.sort((x, y) => (x - y) * dir).flatMap((z) => [z - dir * HW, z + dir * HW]), B[2]];
      const res = [];
      for (let j = 0; j < zs.length; j += 2) res.push({ ...v, q: [L(A, B, zs[j]), L(A, B, zs[j + 1]), L(E, C, zs[j + 1]), L(E, C, zs[j])] });
      return res;
    });
  },
  draw: build,
  collide: build,
} satisfies Site;
