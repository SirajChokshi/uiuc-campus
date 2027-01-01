import { SURF, at, edgeAB, pt2, shade, type Door, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type Wall } from './_api.ts';
import * as K from './_city-0-kit.ts';

const plain = (c: number, s: number = SURF.plain): Surf => ({ s, c });
const flat = (m: MeshBuf, e: Edge, s0: number, s1: number, y: number, o0: number, o1: number, up: number) =>
  m.faceTo([at(e, s0, y, o0), at(e, s1, y, o0), at(e, s1, y, o1), at(e, s0, y, o1)], 0, up, 0);
const cheek = (m: MeshBuf, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, dir: number) =>
  m.faceTo([at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], e.tx * dir, 0, e.tz * dir);
const front = (m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => m.wall(e, s0, s1, y0, y1, s0, y0, o);
const back = (m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) =>
  m.faceTo([at(e, s0, y0, o), at(e, s1, y0, o), at(e, s1, y1, o), at(e, s0, y1, o)], -e.nx, 0, -e.nz);
const slat = (m: MeshBuf, e: Edge, s: number, w: number, y0: number, y1: number, o0: number, o1: number) => {
  front(m, e, s - w / 2, s + w / 2, y0, y1, o1); cheek(m, e, s - w / 2, y0, y1, o0, o1, -1); cheek(m, e, s + w / 2, y0, y1, o0, o1, 1);
};
function lights(w: Wall, doors: Door[]) {
  const out: { c: number; hw: number; y0: number; y1: number }[] = [];
  for (const p of w.fit?.panels ?? []) {
    if (!p.win || !p.id || Math.abs(p.depth) > 0.01) continue;
    for (let r = 0; r < p.rows; r++) for (let i = 0; i < p.n; i++) {
      const c = p.a + (i + 0.5) * p.bw, hw = Math.min(p.win.w, p.bw) / 2, y0 = p.base + r * p.win.floorH + p.win.sill, y1 = y0 + p.win.h;
      if (doors.some((o) => o.wall === w && Math.abs(o.s - c) < o.w / 2 + hw + 0.3 && y0 < o.ground + o.rise + o.h + 0.5)) continue;
      out.push({ c, hw, y0, y1 });
    }
  }
  return out;
}

const A0 = 1.0, A1 = 34.6, UNITS = 6, G = 3.3, J = 0.3, D = 1.95, SPANS = 5, CLOSED = 3;
const WOOD = plain(0x8f7a60, SURF.wood), RAIL = plain(0xa08a6e, SURF.wood), RIM = plain(0x86715a, SURF.wood), UNDER = plain(0x6e5b46, SURF.wood), JOIST = plain(0xb39a7a, SURF.wood);
const WHITE = plain(0xf0efea), SOFFIT = plain(0xfffdf8), SEAM = plain(0xc9c6be), VENT = plain(0x9c998f), CEIL = plain(0xbdb8ae, SURF.concrete), PAVE = plain(0xa39d92, SURF.concrete), JOINT = plain(0x77736b), STEEL = plain(0x3b3a38, SURF.metal), LAMP = plain(0xffd9a0, SURF.lamp);

const along = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;
const outOf = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.nx + (z - e.a[1]) * e.nz;
const blockOf = (w: Wall) => w.style.ground?.wall ?? w.style.wall;

function rail(k: MassSite, e: Edge, s0: number, s1: number, y: number, o: number) {
  const m = k.m, L = s1 - s0;
  m.paint(RAIL);
  if (k.lod === 2) { front(m, e, s0, s1, y + 0.88, y + 1.05, o); front(m, e, s0, s1, y + 0.1, y + 0.22, o); return; }
  m.ebox(e, s0, s1, y + 0.98, y + 1.05, o - 0.08, o + 0.08);
  if (k.lod === 1) {
    front(m, e, s0, s1, y + 0.1, y + 0.18, o);
    const n = Math.round(L / 0.4);
    for (let i = 0; i <= n; i++) { const s = s0 + (L * i) / n; front(m, e, s - 0.045, s + 0.045, y + 0.18, y + 0.98, o); }
    return;
  }
  m.ebox(e, s0, s1, y + 0.88, y + 0.98, o - 0.03, o + 0.03, 2);
  m.ebox(e, s0, s1, y + 0.1, y + 0.2, o - 0.03, o + 0.03);
  const bays = UNITS * 3, per = Math.max(2, Math.round(L / bays / (k.fine ? 0.16 : 0.3)));
  for (let b = 0; b <= bays; b++) {
    const s = Math.min(s1 - 0.06, Math.max(s0 + 0.06, s0 + (L * b) / bays));
    m.paint(WOOD).ebox(e, s - 0.06, s + 0.06, y - J + 0.04, y + 0.98, o - 0.06, o + 0.06, 3);
    if (b === bays) break;
    m.paint(RAIL);
    for (let i = 1; i < per; i++) slat(m, e, s0 + (L * (b + i / per)) / bays, 0.05, y + 0.2, y + 0.88, o - 0.025, o + 0.025);
  }
}

function balcony(k: MassSite, w: Wall) {
  const m = k.m, e = w.e, lo = k.model.base + G, y = lo + J + 0.04, st = w.style, R = D - 0.07;
  m.paint(WOOD); flat(m, e, A0, A1, y, 0, D, 1);
  m.paint(RIM); front(m, e, A0, A1, lo, y, D);
  cheek(m, e, A0, lo, y, 0, D, -1); cheek(m, e, A1, lo, y, 0, D, 1);
  m.paint(UNDER); flat(m, e, A0, A1, k.lod ? lo : lo + J, 0, D, -1);
  if (k.lod === 0) {
    m.paint(RIM);
    back(m, e, A0, A1, lo, lo + J, R);
    flat(m, e, A0, A1, lo, R, D, -1);
    cheek(m, e, A0 + 0.1, lo, lo + J, 0, R, 1); cheek(m, e, A1 - 0.1, lo, lo + J, 0, R, -1);
    flat(m, e, A0, A0 + 0.1, lo, 0, R, -1); flat(m, e, A1 - 0.1, A1, lo, 0, R, -1);
    m.paint(WOOD); front(m, e, A0 + 0.1, A1 - 0.1, lo + 0.02, lo + J, 0.06);
    const n = Math.round((A1 - A0) / (k.fine ? 0.45 : 0.9)), pitch = (A1 - A0) / n;
    for (let i = 1; i < n; i++) {
      const s = A0 + i * pitch, t = 0.035;
      m.paint(i % 3 ? JOIST : RAIL);
      cheek(m, e, s - t, lo + 0.02, lo + J, 0.06, R, -1); cheek(m, e, s + t, lo + 0.02, lo + J, 0.06, R, 1);
      flat(m, e, s - t, s + t, lo + 0.02, 0.06, R, -1);
    }
    m.paint(WOOD);
    for (const o of [0.7, 1.3]) {
      front(m, e, A0 + 0.1, A1 - 0.1, lo + 0.05, lo + J, o); back(m, e, A0 + 0.1, A1 - 0.1, lo + 0.05, lo + J, o - 0.05);
      flat(m, e, A0 + 0.1, A1 - 0.1, lo + 0.05, o - 0.05, o, -1);
    }
    m.paint(RAIL).ebox(e, A0 - 0.03, A1 + 0.03, y - 0.05, y + 0.005, D - 0.02, D + 0.03);
  }
  rail(k, e, A0, A1, y, D - 0.1);
  for (let i = 0; i <= UNITS; i++) {
    const s = A0 + 0.07 + ((A1 - A0 - 0.14) * i) / UNITS, top = y + 1.6, out = D - 0.18;
    m.paint(st.wall).ebox(e, s - 0.07, s + 0.07, y, top, 0, out, 1);
    if (k.lod === 0) {
      m.paint(WHITE).ebox(e, s - 0.09, s + 0.09, top, top + 0.05, 0, out + 0.02);
      m.ebox(e, s - 0.085, s + 0.085, y, top, out - 0.08, out + 0.01, 3);
    }
  }
}

function bays(k: MassSite, w: Wall) {
  const p = w.fit?.portals?.[0], h = p && k.detail.hollows?.find((q) => q.top === p.top);
  if (!p || !h) return null;
  const e = w.e, sw = (p.s1 - p.s0) / SPANS;
  let deep = 0;
  for (const r of h.roof) for (const [x, z] of r) deep = Math.max(deep, -outOf(e, x, z));
  const G0 = (s: number, o: number) => { const [x, z] = pt2(e, s, o); return Math.max(h.ground(x, z), k.groundY(x, z)); };
  return { e, p, h, sw, deep, G0, at: (i: number) => p.s0 + i * sw };
}
type Bays = NonNullable<ReturnType<typeof bays>>;

function solids(b: Bays) {
  const out: [number, number, number, number, number, number][] = [], top = b.h.top;
  for (let i = 1; i < SPANS; i++) {
    const s = b.at(i);
    out.push([s - 0.32, s + 0.32, b.G0(s, -0.3) - 0.5, top, -0.8, 0.02]);
    out.push([s - 0.25, s + 0.25, b.G0(s, -5) - 0.5, top, -5.6, -5.1]);
  }
  const a = b.at(CLOSED) + 0.3, c = b.at(CLOSED + 1) - 0.3, g = b.G0((a + c) / 2, 0.6);
  out.push([a, c - 1.6, g - 0.5, g + 1.4, 0.9, 1.15], [a, a + 0.25, g - 0.5, g + 1.4, -0.2, 0.9]);
  return out;
}

function drop(k: MassSite, e: Edge, s: number, foot: number) {
  const m = k.m, lo = k.model.base + G;
  m.paint(WHITE);
  if (k.lod === 1) { front(m, e, s - 0.06, s + 0.06, foot + 0.2, lo - 0.5, 0.14); return; }
  const run: P3[] = [at(e, s, lo + 0.15, 1.0), at(e, s, lo - 0.1, 1.0), at(e, s, lo - 0.55, 0.1), at(e, s, foot + 0.4, 0.1), at(e, s, foot + 0.16, 0.45)];
  for (let i = 0; i < run.length - 1; i++) m.beam(run[i], run[i + 1], 0.11);
}

function spout(k: MassSite, e: Edge, s: number, v: { y: number; d: number }, kick: number) {
  const m = k.m, o = 0.12, out = v.d + 0.06, [x, z] = pt2(e, s, 0.3), foot = k.groundY(x, z), lo = k.model.base + G;
  m.paint(WHITE);
  if (k.lod === 1) { front(m, e, s - 0.06, s + 0.06, foot, v.y - 0.8, o + 0.05); return; }
  const run: P3[] = [at(e, s, v.y + 0.1, out), at(e, s, v.y - 0.08, out), at(e, s, v.y - 0.08 - (out - o) * 0.8, o), at(e, s, lo + 0.15, o), at(e, s + kick, lo - 0.1, o), at(e, s + kick, foot + 0.4, o), at(e, s + kick, foot + 0.15, 0.5)];
  for (let i = 0; i < run.length - 1; i++) m.beam(run[i], run[i + 1], 0.11);
}

function driveEdge(e: Edge, s: number) {
  const z = pt2(e, s, 0)[1], x = 599.7 + ((Math.min(-546.8, z) + 579.1) / 32.3) * 1.7 + 3.3;
  return outOf(e, x, z);
}

function apron(k: MassSite, b: Bays) {
  const m = k.m, e = b.e, s0 = -2.2, s1 = e.len - 0.2, cols = k.lod === 2 ? 2 : k.lod ? 4 : 10;
  const P = (s: number, o: number, up: number): P3 => { const [x, z] = pt2(e, s, o); return [x, b.G0(s, o) + up, z]; };
  const inner = (s: number) => Math.min(b.p.s1, Math.max(b.p.s0, s));
  const rows = (s: number): [number, number, number][] => {
    const d = driveEdge(e, s), end = s < s0 + 0.01;
    if (k.lod === 2) return [[s, 0, 0.12], [s, d + 0.1, 0.2], [s, d + 1.1, 0.02]];
    const hi = end ? 0.0 : 0.2, mid = end ? 0.0 : 0.12;
    return [[inner(s), -b.deep, 0.1], [inner(s), -b.deep / 2, 0.1], [inner(s), 0, 0.1], [s, 0.8, mid], [s, d - 0.45, hi], [s, d + 0.08, hi], [s, d + 1.1, 0.02]];
  };
  m.paint(PAVE);
  const col = (i: number) => (i === 0 ? s0 : -0.6 + ((s1 + 0.6) * (i - 1)) / (cols - 1));
  for (let i = 0; i < cols; i++) {
    const A = rows(col(i)), B = rows(col(i + 1));
    for (let j = 0; j < A.length - 1; j++) {
      m.faceTo([P(...A[j]), P(...B[j]), P(...B[j + 1]), P(...A[j + 1])], 0, 1, 0);
      if (k.lod === 0 && !k.col && j >= 2) for (const [R, q, on] of [[A, -1, i === 0], [B, 1, i === cols - 1]] as const) if (on) {
        const [u, o, y] = R[j], [u2, o2, y2] = R[j + 1];
        m.faceTo([P(u, o, y), P(u2, o2, y2), P(u2, o2, -0.3), P(u, o, -0.3)], e.tx * q, 0, e.tz * q);
      }
    }
  }
  if (k.lod > 0 || k.col) return;
  m.paint(JOINT);
  const line = (a: [number, number], c: [number, number], ds: number, dO: number, ya = 0.1, yc = ya) => m.faceTo([P(a[0] - ds, a[1] - dO, ya + 0.01), P(a[0] + ds, a[1] + dO, ya + 0.01), P(c[0] + ds, c[1] + dO, yc + 0.01), P(c[0] - ds, c[1] - dO, yc + 0.01)], 0, 1, 0);
  for (let i = 0; i <= SPANS * 2; i++) {
    const s = b.p.s0 + (i * b.sw) / 2;
    line([s, -b.deep], [s, -b.deep / 2], 0.015, 0); line([s, -b.deep / 2], [s, 0], 0.015, 0); line([s, 0.8], [s, driveEdge(e, s) - 0.45], 0.015, 0, 0.12, 0.2);
  }
  for (let i = 0; i < SPANS; i++) for (const o of [-b.deep / 2, -0.4]) line([b.at(i), o], [b.at(i + 1), o], 0, 0.015);
}

function carport(k: MassSite, w: Wall) {
  const b = bays(k, w);
  if (!b) return;
  const m = k.m, { e, p, h, sw, deep } = b, g = blockOf(w), lo = k.model.base + G, top = h.top;
  apron(k, b);
  m.paint(g).ebox(e, p.s0, p.s1, top - 0.03, lo, -0.8, 0.03, 2);
  const S = solids(b);
  S.forEach(([s0, s1, y0, y1, o0, o1], i) => {
    const low = i >= (SPANS - 1) * 2;
    if (k.lod > 0 && !low && o0 < -2) return;
    if (k.lod === 2 && low) return;
    m.paint(g).ebox(e, s0, s1, y0, y1, o0, o1, low ? 1 : 3);
    if (low && k.lod === 0) m.paint(plain(shade(g.c, 1.08), SURF.concrete)).ebox(e, s0 - 0.02, s1 + 0.02, y1, y1 + 0.06, o0 - 0.02, o1 + 0.02, 1);
  });
  if (k.lod === 2) return;
  const lit = { s: g.s, c: shade(g.c, 1.12) }, fl = b.G0((p.s0 + p.s1) / 2, -2);
  m.paint(lit);
  for (const l of h.sides) m.wall(l.e, l.s0, l.s1, fl - 0.5, top, l.s0, 0, 0.02);
  m.paint(CEIL); under(m, e, [at(e, p.s0, top - 0.02, -deep), at(e, p.s1, top - 0.02, -deep), at(e, p.s1, top - 0.02, -0.8), at(e, p.s0, top - 0.02, -0.8)], 0.7);
  for (const i of [2, 3]) drop(k, e, b.at(i), b.G0(b.at(i), 0.3) + 0.1);
  for (let i = 0; i < SPANS; i++) {
    const s = b.at(i), c = s + sw / 2;
    if (i > 0 && !k.lod) m.paint(CEIL).ebox(e, s - 0.22, s + 0.22, top - 0.32, top, -deep, -0.8, 2);
    m.paint(LAMP);
    if (k.lod) { flat(m, e, c - 0.6, c + 0.6, top - 0.06, -3.1, -2.9, -1); continue; }
    m.ebox(e, c - 0.6, c + 0.6, top - 0.12, top - 0.06, -3.08, -2.92, 2);
    m.paint(STEEL).ebox(e, c - 0.64, c + 0.64, top - 0.06, top - 0.02, -3.11, -2.89, 2);
    const d = s + 1.5, y = b.G0(d, -deep + 0.5) + 0.08, o = -deep + 0.02;
    m.paint(plain(0x6b5a4a)).relief(e, d - 0.58, d + 0.58, y, y + 2.2, o + 0.05, true);
    m.paint(plain(0x1f6a86, SURF.metal)); front(m, e, d - 0.48, d + 0.48, y, y + 2.1, o + 0.06);
    m.paint(plain(0xc8c8c4, SURF.metal)); front(m, e, d + 0.32, d + 0.4, y + 0.98, y + 1.06, o + 0.07);
    m.paint(LAMP); front(m, e, d + 0.8, d + 1.0, y + 1.85, y + 2.1, o + 0.03);
    if (i !== CLOSED) for (const q of [-1, 1]) {
      const u = c + (q * sw) / 4, yy = b.G0(u, -deep + 1.2) + 0.1;
      m.paint(plain(0x9a968c, SURF.concrete)).ebox(e, u - 0.8, u + 0.8, yy - 0.05, yy + 0.12, -deep + 1.1, -deep + 1.28, 1);
    }
  }
  if (k.lod > 0) return;
  m.paint(CEIL).ebox(e, p.s0, p.s1, top - 0.32, top, -5.55, -5.15, 2);
  for (let i = 0; i < 3; i++) {
    const u = b.at(CLOSED) + 1.6 + i * 1.5, y = b.G0(u, -0.6) + 0.1;
    m.paint(plain(i === 1 ? 0x2c4a3a : 0x2e3032)).ebox(e, u - 0.65, u + 0.65, y, y + 1.3, -1.3, -0.2, 1);
    m.paint(plain(0x1e2022)).ebox(e, u - 0.68, u + 0.68, y + 1.3, y + 1.38, -1.33, -0.17, 1);
  }
}

function board(k: MassSite, d: Door) {
  const w = d.wall.e, c = pt2(w, d.s + 2.6, 1.7), a = 0.6, tx = w.tx * Math.cos(a) - w.nx * Math.sin(a), tz = w.tz * Math.cos(a) - w.nz * Math.sin(a);
  return { e: edgeAB([c[0] - tx * 0.6, c[1] - tz * 0.6], [c[0] + tx * 0.6, c[1] + tz * 0.6]), g: k.groundY(c[0], c[1]) };
}
function yardSign(k: MassSite, d: Door) {
  const m = k.m, { e, g } = board(k, d), y0 = g + 0.6, y1 = g + 1.75;
  m.paint(WHITE);
  for (const s of [0.05, 1.15]) {
    m.ebox(e, s - 0.06, s + 0.06, g - 0.4, y1 + 0.25, -0.06, 0.06, 1);
    if (k.lod === 0) m.paint(STEEL).ebox(e, s - 0.07, s + 0.07, y1 + 0.25, y1 + 0.3, -0.07, 0.07, 1);
    m.paint(WHITE);
  }
  m.ebox(e, 0.1, 1.1, y0, y1, -0.02, 0.02);
  if (k.lod === 0) m.ebox(e, 0.1, 1.1, y1 + 0.12, y1 + 0.17, -0.02, 0.02);
  for (const q of [1, -1]) {
    const f = q > 0 ? e : edgeAB(e.b, e.a);
    m.paint(plain(0x3f8f4a)); front(m, f, 0.14, 1.06, y1 - 0.1, y1 - 0.03, 0.025);
    if (k.lod > 0) { m.paint(plain(0x1d3f8a)); front(m, f, 0.14, 1.06, y0 + 0.11, y0 + 0.41, 0.025); continue; }
    k.signs.push({ text: '905', p: at(f, 0.6, y1 - 0.45, 0.03), nx: f.nx, nz: f.nz, w: 0.9, h: 0.4, fg: 0x1d3f8a, bg: 0xf0efea, serif: false, lit: false });
    k.signs.push({ text: 'LEASING', p: at(f, 0.6, y0 + 0.26, 0.03), nx: f.nx, nz: f.nz, w: 0.92, h: 0.3, fg: 0xffffff, bg: 0x1d3f8a, serif: false, lit: false });
  }
}

function eaveOver(k: MassSite, e: Edge) {
  for (const v of k.detail.roof.eaves) {
    if (v.inner || v.rake) continue;
    let [A, B, C, Q] = v.q;
    if (Math.abs(outOf(e, A[0], A[2])) > 0.3 || Math.abs(outOf(e, B[0], B[2])) > 0.3) continue;
    const d = outOf(e, C[0], C[2]);
    if (d < 0.3) continue;
    if (along(e, A[0], A[2]) > along(e, B[0], B[2])) [A, B, C, Q] = [B, A, Q, C];
    return { s0: along(e, A[0], A[2]), s1: along(e, B[0], B[2]), t0: along(e, Q[0], Q[2]), t1: along(e, C[0], C[2]), d, y: C[1] - 0.23, top: C[1] };
  }
  return null;
}

function under(m: MeshBuf, e: Edge, p: P3[], lift: number) {
  const l = Math.hypot(lift, 1), nx = (e.nx * lift) / l, ny = -1 / l, nz = (e.nz * lift) / l;
  const [a, b, c] = p, up = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
  const q = up > 0 ? [...p].reverse() : p, i0 = m.nv;
  for (const v of q) m.v(v[0], v[1], v[2], nx, ny, nz, v[0], v[2]);
  m.q(i0, i0 + 1, i0 + 2, i0 + 3);
}

function soffit(k: MassSite, e: Edge, v: NonNullable<ReturnType<typeof eaveOver>>) {
  const m = k.m, y = v.y;
  const S = (f: number, o: number) => { const t = o / v.d; return f ? v.s1 + (v.t1 - v.s1) * t : v.s0 + (v.t0 - v.s0) * t; };
  const strip = (o0: number, o1: number, yy: number) => under(m, e, [at(e, S(0, o0), yy, o0), at(e, S(1, o0), yy, o0), at(e, S(1, o1), yy, o1), at(e, S(0, o1), yy, o1)], 1.1);
  m.paint(SOFFIT); strip(0, v.d, y);
  front(m, e, v.t0, v.t1, y, v.top - 0.1, v.d + 0.004);
  if (k.lod > 0) return;
  m.paint(VENT); strip(v.d * 0.36, v.d * 0.42, y - 0.004); strip(v.d * 0.58, v.d * 0.64, y - 0.004);
  const pitch = k.fine ? 0.3 : 0.6, n = Math.floor((v.s1 - v.s0) / pitch);
  for (let i = 0; i < n; i++) {
    const s = v.s0 + ((v.s1 - v.s0) * (i + 0.5)) / n, yy = y - 0.008;
    const bar = (a: number, b: number, o0: number, o1: number) => under(m, e, [at(e, a, yy, o0), at(e, b, yy, o0), at(e, b, yy, o1), at(e, a, yy, o1)], 1.1);
    m.paint(SEAM); bar(s - 0.012, s + 0.012, 0.05, v.d - 0.04);
  }
}

export default {
  id: 'osm:way/556865777',
  keepCorrections: true,
  arrange(city, model, reg) { K.prepare(city, model, reg, { doors: 'none', trim: true, noSign: true }); },
  draw(k) {
    const m = k.m, base = k.model.base;
    const wins = K.windows(k, k.detail.walls, { all: true });
    const upper = wins.filter((x) => x.y0 > base + 6.8);
    const sill = upper.length ? Math.min(...upper.map((x) => x.y0)) : base + 7.8, b1 = sill - 0.005, b0 = b1 - 0.32;
    for (const w of k.detail.walls) {
      const e = w.e, v = eaveOver(k, e);
      if (e.nx < -0.9) { balcony(k, w); carport(k, w); }
      if (v && k.lod < 2) {
        if (e.nz < -0.9) { spout(k, e, e.len - 0.2, v, 0.12); spout(k, e, 0.2, v, 0); }
        if (e.nz > 0.9) { spout(k, e, 0.2, v, -0.12); spout(k, e, e.len - 0.2, v, 0); }
      }
      m.paint(WHITE);
      if (k.lod === 2) front(m, e, 0, e.len, b0, b1, 0.05);
      else m.relief(e, -0.05, e.len + 0.05, b0, b1, 0.05, k.lod === 1);
      if (v && k.lod < 2) soffit(k, e, v);
      if (k.lod > 0) continue;
      m.paint(WHITE);
      const top = v ? v.y : k.top - 0.2;
      for (const [y0, y1] of [[base + G, b0], [b1, top]]) {
        m.relief(e, -0.03, 0.12, y0, y1, 0.03, true); m.relief(e, e.len - 0.12, e.len + 0.03, y0, y1, 0.03, true);
      }
    }
    const door = k.doors.find((d) => d.main);
    if (door && k.lod < 2) {
      yardSign(k, door);
      const e = door.wall.e, y = door.ground;
      m.paint(PAVE).ebox(e, door.s - 0.8, door.s + 0.8, y - 0.5, y + 0.06, 0, 1.0, 1);
    }
    K.casing(k, wins.filter((x) => x.y0 <= base + 6.8 && x.y0 > base + G), { width: 0.09, d: 0.045, closed: true, color: WHITE });
    K.casing(k, upper, { width: 0.08, d: 0.04, closed: false, color: WHITE });
  },
  collide(k) {
    for (const w of k.detail.walls) {
      if (w.e.nx > -0.9) continue;
      const b = bays(k, w);
      if (b) { apron(k, b); for (const [s0, s1, y0, y1, o0, o1] of solids(b)) k.m.ebox(b.e, s0, s1, y0, y1, o0, o1, 1); }
    }
    const door = k.doors.find((d) => d.main);
    if (door) { const { e, g } = board(k, door); k.m.ebox(e, 0, 1.2, g - 0.4, g + 2, -0.06, 0.06, 1); }
  },
} satisfies Site;
