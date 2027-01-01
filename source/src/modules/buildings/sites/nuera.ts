import { hasModelledFront } from '../realism/mf-standin.ts';
import { Face, JOINT, NO, hash, joints } from '../realism/brickwork-kit.ts';
import { Frame, lathe, poly, tube } from '../realism/roofwork-kit.ts';
import { edgesOf, offsetRing } from '../poly.ts';
import * as G from '../realism/roofwork-gear.ts';
import { MODE, SURF, at, material, shade, type Edge, type MassSite, type P3, type Style, type Surf, type Win, type Site, type Wall } from './_api.ts';

const BLACK: Surf = { s: SURF.plain, c: 0x2c2e32 };
const FRAME: Surf = { s: SURF.plain, c: 0x1f2023 };
const BATTEN: Surf = { s: SURF.plain, c: 0x35373b };
const DATUM = 1.04;

const facing = (walls: Wall[], nx: number, nz: number) => walls.find((w) => !w.ring && w.e.nx * nx + w.e.nz * nz > 0.95);
const along = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;

function plainStyle(st: Style) {
  st.cornice = 0; st.plinthH = 0; st.bands = false; st.baseCourse = false;
  st.second = undefined; st.ground = undefined; st.top = undefined;
  st.feat = new Set(['no_clutter']);
  st.win = { ...st.win, mode: MODE.none };
  st.trim = { s: SURF.plain, c: 0x1c1d20 }; st.trimGiven = true;
}

class Pen {
  k: MassSite; e: Edge; F: Face; near: boolean; mid: boolean; wall: Surf; win: Win;
  constructor(k: MassSite, w: Wall) {
    this.k = k; this.e = w.e; this.wall = w.style.wall; this.win = { ...w.style.win, frame: FRAME.c };
    this.near = k.close; this.mid = k.lod === 0;
    this.F = new Face(k.m, w.e); this.F.lite = !this.near; this.F.gr = k.gr;
  }
  paint(s: Surf, fin = 0) { this.F.paint(s, fin); return this; }
  black(s = BLACK) { return this.paint(s); }
  box(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, skip = 0) {
    if (this.near) this.F.block(s0, s1, y0, y1, o1, 0.01, skip, o0); else this.F.slab(s0, s1, y0, y1, o1, skip, o0);
  }
  bar(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, skip = 0) {
    if (!this.near && o1 - o0 < 0.1) this.F.front(s0, s1, y0, y1, o1); else this.F.slab(s0, s1, y0, y1, o1, skip, o0);
  }
  flat(s0: number, s1: number, y0: number, y1: number, o: number, k0 = 1, k1 = k0) { this.F.front(s0, s1, y0, y1, o, k0, k1); }
  P(s: number, y: number, o: number): P3 { return at(this.e, s, y, o); }
}

function minus(a: number, b: number, holes: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  let s = a;
  for (const [h0, h1] of [...holes].sort((x, y) => x[0] - y[0])) { if (h0 > s) out.push([s, Math.min(h0, b)]); s = Math.max(s, h1); }
  if (s < b) out.push([s, b]);
  return out;
}

const COURSE = 0.0677, BRICK = 0.2032;
const BLEND = [0xe6c99a, 0xe6c99a, 0xe6c99a, 0xe0ba89, 0xe0ba89, 0xe0ba89, 0xe0ba89, 0xd5af7f, 0xd5af7f, 0xd5af7f, 0xd5af7f, 0xc7a67c, 0xc7a67c, 0xd9a26c, 0xd9a26c, 0xd9a26c, 0xd4915f, 0xd4915f, 0xc58458, 0xc58458, 0xb58c62, 0xb58c62, 0xa48161, 0xa48161, 0xb39c7b, 0xb39c7b];
const ACCENT = [0x9f7e5e, 0x887055, 0x715e49, 0x887055, 0x625442, 0x715e49];
const MORTAR: Surf = { s: SURF.plain, c: 0xa49a8c };
const hue = (h: number) => BLEND[Math.floor(h * BLEND.length)];

function units(p: Pen, s0: number, s1: number, y0: number, y1: number, o: number, col: number, u0: number, v0: number) {
  const F = p.F; F.col = col;
  p.k.m.q(F.v(s0, y0, o, 0, 0, 1, 1, u0, v0), F.v(s1, y0, o, 0, 0, 1, 1, u0 + s1 - s0, v0), F.v(s1, y1, o, 0, 0, 1, 1, u0 + s1 - s0, v0 + y1 - y0), F.v(s0, y1, o, 0, 0, 1, 1, u0, v0 + y1 - y0));
}

function courses(p: Pen, a: number, b: number, y0: number, y1: number, o: number, seed: number, run = 7.5) {
  if (b - a < 0.03 || y1 - y0 < 0.02) return;
  p.paint(MORTAR).flat(a, b, y0, y1, o - 0.004);
  p.paint(p.wall, joints(JOINT.brick, BRICK));
  for (let r = Math.floor(y0 / COURSE); r * COURSE < y1; r++) {
    const lo = Math.max(y0, r * COURSE + 0.005), hi = Math.min(y1, (r + 1) * COURSE - 0.005);
    if (hi - lo < 0.004) continue;
    const shift = (r % 2) * BRICK / 2;
    for (let i = Math.floor((a + shift) / BRICK); i * BRICK - shift < b;) {
      const h = hash(r, i, seed + 3), odd = h < 0.12 * (run + 1) / 3;
      const n = odd ? 1 : 1 + Math.floor(hash(i, r, seed) * run);
      const s0 = Math.max(a, i * BRICK - shift), s1 = Math.min(b, (i + n) * BRICK - shift);
      const col = odd ? ACCENT[Math.floor(hash(i, r, seed + 9) * ACCENT.length)] : hue(hash(i, r, seed + 7));
      if (s1 - s0 > 0.004) units(p, s0, s1, lo, hi, o, col, s0 + shift + r * 37 * BRICK, lo);
      i += n;
    }
  }
  p.k.m.style = 0;
}

function soldier(p: Pen, a: number, b: number, y0: number, y1: number, o: number, seed: number) {
  if (b - a < 0.05) return;
  if (!p.near) { p.paint(p.wall, joints(JOINT.brick, COURSE)).flat(a, b, y0, y1, o + 0.018); p.k.m.style = 0; return; }
  const n = Math.max(2, Math.round((b - a) / COURSE)), w = (b - a) / n;
  p.paint({ s: SURF.plain, c: shade(MORTAR.c, 0.9) }).flat(a, b, y0, y1, o - 0.004);
  p.paint(p.wall, joints(JOINT.brick, w));
  for (let i = 0; i < n;) {
    const k = Math.min(n - i, seed > 100 ? 1 : 1 + Math.floor(hash(i, y0, seed) * 1.8)), h = hash(y0, i, seed + 5);
    units(p, a + i * w, a + (i + k) * w, y0 + 0.005, y1 - 0.005, o, hue(h), i * w + seed * 11 * w, y0);
    i += k;
  }
  p.k.m.style = 0;
}

function brickwork(p: Pen, bays: [number, number, number][], y: number, seed: number, end: 'left' | 'right', hi: number) {
  const L = p.e.len, base = material('cast_stone_smooth', '#66504c', { s: SURF.dressed, c: 0x66504c });
  const top = y + 0.62, spans = minus(0, L, bays.map(([a, b]) => [a, b]));
  const band = hi + 0.2, under = p.k.top - 0.2, openL = end === 'left', openR = end === 'right';
  for (const [a, b] of spans) {
    if (b - a < 0.05) continue;
    if (p.k.lod === 2) continue;
    plinth(p, base, a, b, y, top, 0.05, (openL && a === 0 ? 0 : 1) | (openR && b === L ? 0 : 2));
    soldier(p, a, b, top, top + 0.2, 0.012, seed);
    if (p.near) courses(p, a, b, top + 0.2, hi, 0.012, seed);
  }
  if (p.k.lod === 2) return;
  if (p.near) for (const [a, b, t] of bays) courses(p, a, b, t, hi, 0.012, seed);
  soldier(p, 0, L, hi, band, 0.012, seed + 1);
  if (p.near) courses(p, 0, L, band, under, 0.012, seed);
  const j0 = openL ? 0 : L - 0.012, j1 = j0 + 0.012, inner = openL ? NO.left : NO.right;
  p.paint({ s: SURF.plain, c: 0x5a4a42 });
  p.bar(j0, j1, y - 0.6, top - 0.02, 0, 0.056, inner | NO.bottom);
  p.bar(j0, j1, top - 0.02, under, 0, p.near ? 0.018 : 0.036, inner | NO.top);
}

function plinth(p: Pen, base: Surf, a: number, b: number, y: number, top: number, o: number, ends = 3) {
  p.paint(base);
  if (!p.near) { p.bar(a, b, y - 1, top, 0, o, NO.bottom); return; }
  p.F.run(a, b, [[o, y - 1], [o, top - 0.02], [o - 0.015, top], [0, top + 0.01]], ends);
  const n = Math.max(1, Math.round((b - a) / 1.2)), w = (b - a) / n, g = top - 0.62;
  for (let i = 0; i < n; i++) {
    const s = a + i * w, k = 0.8 + hash(i, a, 5) * 0.1;
    p.paint(base).flat(s + 0.008, s + w - 0.008, y - 1, g + 0.45, o + 0.003, k * 0.8, 1);
  }
  p.paint({ s: SURF.plain, c: 0x7e6c68 });
  for (let i = 1; i < n; i++) { const s = a + i * w; p.flat(s - 0.008, s + 0.008, y - 0.6, top - 0.02, o + 0.004); }
}

function glass(p: Pen, s0: number, s1: number, y0: number, y1: number, o: number) { p.k.pane(p.e, s0, s1, y0, y1, o, p.win, MODE.punched); }

function grid(p: Pen, s0: number, s1: number, y0: number, y1: number, o: number, n: number, kick: number, transom: number) {
  const bw = (s1 - s0) / n, t = 0.028, d = o + 0.05;
  p.black(FRAME);
  if (!p.mid) {
    for (let i = 1; i < n; i++) p.flat(s0 + i * bw - t, s0 + i * bw + t, y0, y1, o + 0.03);
    for (const y of [kick, transom]) p.flat(s0, s1, y - t, y + t, o + 0.03);
    return;
  }
  for (let i = 1; i < n; i++) p.bar(s0 + i * bw - t, s0 + i * bw + t, y0, y1, o, d, NO.top | NO.bottom);
  for (const y of [kick, transom]) p.bar(s0, s1, y - t, y + t, o, d - 0.005, NO.left | NO.right);
  for (let i = 0; i < n * 3; i++) if (i % 3) { const s = s0 + (i * bw) / 3; p.bar(s - 0.02, s + 0.02, transom, y1, o, d - 0.015, NO.top | NO.bottom); }
  p.bar(s0, s1, y0, y0 + 0.1, o, d, NO.left | NO.right | NO.bottom);
  p.bar(s0, s1, y1 - 0.06, y1, o, d, NO.left | NO.right | NO.top);
  p.bar(s0, s0 + 0.06, y0, y1, o, d, NO.left | NO.top | NO.bottom);
  p.bar(s1 - 0.06, s1, y0, y1, o, d, NO.right | NO.top | NO.bottom);
}

function battens(p: Pen, s0: number, s1: number, y0: number, y1: number, o: number) {
  const n = Math.max(2, Math.round((s1 - s0) / 0.4)), w = (s1 - s0) / n;
  p.black(BATTEN);
  for (let i = 1; i < n; i++) {
    const s = s0 + i * w;
    if (p.near) p.F.slab(s - 0.03, s + 0.03, y0, y1, o + 0.03, NO.top | NO.bottom, o);
    else if (p.mid) p.bar(s - 0.03, s + 0.03, y0, y1, o, o + 0.03, NO.top | NO.bottom);
    else p.flat(s - 0.035, s + 0.035, y0, y1, o + 0.015);
  }
}

interface Bay { s0: number; s1: number; y: number; head: number; top: number; g: number; f: number; n: number;   back?: number }

function bay(p: Pen, B: Bay) {
  const { s0, s1, y, head, top, g, f, n } = B, back = B.back ?? 0, j = B.back ? 0.1 : 0.16, lo = y - 0.6, po = B.back ? -0.06 : f - 0.08;
  if (p.k.lod === 2) {
    p.black().flat(s0, s1, lo, top, f);
    glass(p, s0 + j, s1 - j, y + 0.1, head, f + 0.03);
    return;
  }
  const a = s0 + j, b = s1 - j, kick = y + 0.95, tr = head - 0.5;
  p.black();
  p.box(s0, a, lo, head, back, f, NO.bottom | NO.top);
  p.box(b, s1, lo, head, back, f, NO.bottom | NO.top);
  p.box(s0, s1, head, head + 0.2, back, f);
  p.box(s0, s1, head + 0.2, top - 0.06, back, po, NO.bottom | NO.top);
  p.box(s0, s1, top - 0.06, top, back, po + 0.05);
  battens(p, s0 + 0.05, s1 - 0.05, head + 0.2, top - 0.06, po);
  glass(p, a, b, y, head, g);
  grid(p, a, b, y, head, g, n, kick, tr);
  p.black(FRAME).flat(a, b, lo, y, g);
}

const SURROUND = 0.07;

const KAMS_BASE = 1.5 + 7 * COURSE - BRICK;

function framed(p: Pen, s0: number, s1: number, y: number, head: number, seed: number) {
  const L = p.e.len, base = material('cast_stone_smooth', '#66504c', { s: SURF.dressed, c: 0x66504c });
  const top = KAMS_BASE, foot = top + BRICK, band = head + 0.2, step = band + 2 * COURSE, under = p.k.top - 0.2, d = SURROUND, o = 0.012;
  const a = s0 - 0.2, b = s1 + 0.2, run = 3.2, mid = d / 2, A = a - 0.12, Z = b + 0.12, over = step + 2 * COURSE;
  for (const [l, r] of [[0, s0], [s1, L]]) {
    if (p.k.lod < 2) plinth(p, base, l, r, y, top, d + 0.02);
  }
  if (p.k.lod === 2) return;
  soldier(p, 0, A, top, foot, d, seed + 100); soldier(p, A, a, top, foot, mid, seed + 100); soldier(p, a, s0, top, foot, o, seed + 100);
  soldier(p, s1, b, top, foot, o, seed + 100); soldier(p, b, Z, top, foot, mid, seed + 100); soldier(p, Z, L, top, foot, d, seed + 100);
  soldier(p, a, b, head, band, o, seed + 101);
  if (!p.near) {
    p.paint(p.wall);
    p.F.slab(0, A, top, under, d, NO.top | NO.bottom); p.F.slab(Z, L, top, under, d, NO.top | NO.bottom);
    p.F.slab(A, Z, over, under, d, NO.top | NO.left | NO.right);
    p.F.slab(A, a, top, over, mid, NO.top | NO.bottom | NO.left); p.F.slab(b, Z, top, over, mid, NO.top | NO.bottom | NO.right);
    p.F.slab(a, b, step, over, mid, NO.top | NO.left | NO.right);
    return;
  }
  courses(p, a, s0, foot, head, o, seed, run); courses(p, s1, b, foot, head, o, seed, run); courses(p, a, b, band, step, o, seed, run);
  courses(p, A, a, foot, step, mid, seed, run); courses(p, b, Z, foot, step, mid, seed, run); courses(p, A, Z, step, over, mid, seed, run);
  courses(p, 0, A, foot, under, d, seed, run); courses(p, Z, L, foot, under, d, seed, run); courses(p, A, Z, over, under, d, seed, run);
  p.paint({ s: SURF.plain, c: 0x94806c });
  for (const [l, r, t, q0, q1] of [[a, b, step, 0, mid], [A, Z, over, mid, d]]) {
    p.F.quad([l, top, q0], [l, t, q0], [l, t, q1], [l, top, q1], 1, 0, 0, 0.7, 1);
    p.F.quad([r, top, q0], [r, t, q0], [r, t, q1], [r, top, q1], -1, 0, 0, 0.7, 1);
    p.F.quad([l, t, q0], [r, t, q0], [r, t, q1], [l, t, q1], 0, -1, 0, 0.55, 0.85);
  }
  p.F.quad([0, top, 0], [0, under, 0], [0, under, d], [0, top, d], -1, 0, 0, 0.9, 1);
  p.F.quad([L, top, 0], [L, under, 0], [L, under, d], [L, top, d], 1, 0, 0, 0.9, 1);
}

function gooseneck(p: Pen, s: number, y: number, o = 0) {
  if (p.k.lod === 2) return;
  const m = p.k.m, R = o + 0.3, c = p.P(s, y, R), mount = y + 0.1, crown = y + 0.42, glow: Surf = { s: SURF.lamp, c: 0xffe2b0 };
  const body: Surf = { s: SURF.metal, c: 0x26282c };
  if (!p.near) {
    m.paint(body);
    p.paint(body).F.slab(s - 0.02, s + 0.02, crown - 0.1, crown - 0.06, R, NO.top | NO.bottom, o);
    m.paint(body).cyl(c[0], y, c[2], 0.16, 0.06, 0.22, 6, false);
    if (p.mid) m.paint(glow).cyl(c[0], y - 0.05, c[2], 0.03, 0.05, 0.06, 4, false);
    return;
  }
  p.paint(body).F.boss(s, mount, [[0.06, o], [0.06, o + 0.025], [0.02, o + 0.045]], 8);
  m.paint(body);
  const neck: P3[] = [p.P(s, mount, o + 0.04), p.P(s, mount, o + 0.075), p.P(s, mount + 0.025, o + 0.1)];
  const mid = (o + 0.1 + R) / 2, r = 0.1;
  for (let i = 0; i <= 6; i++) { const t = Math.PI * (1 - i / 6); neck.push(p.P(s, crown - r + Math.sin(t) * r, mid + Math.cos(t) * r)); }
  neck.push(p.P(s, y + 0.2, R));
  tube(m, neck, 0.015, 5);
  lathe(m, c[0], y, c[2], [[0.165, 0], [0.14, 0.015], [0.105, 0.045], [0.08, 0.085], [0.072, 0.16], [0.055, 0.195], [0, 0.225]], 10);
  m.paint({ s: SURF.lamp, c: 0xc8b898 });
  lathe(m, c[0], y, c[2], [[0, 0.08], [0.162, 0.003]], 10);
  m.paint(glow);
  lathe(m, c[0], y - 0.01, c[2], [[0, -0.05], [0.046, 0], [0.02, 0.09]], 6);
}

function camera(p: Pen, s: number, y: number, o = 0) {
  if (!p.near) return;
  p.paint({ s: SURF.plain, c: 0xdcdcd8 }).F.boss(s, y, [[0.06, o], [0.06, o + 0.03], [0.036, o + 0.075]], 8);
  p.paint({ s: SURF.plain, c: 0x24262a }).F.boss(s, y, [[0.036, o + 0.075], [0, o + 0.095]], 8);
}

function coping(k: MassSite) {
  const m = k.m, t = k.top, ring = k.mass.poly[0], es = edgesOf(ring), n = ring.length;
  m.paint({ s: SURF.plain, c: 0x141518 });
  for (let i = 0; i < n; i++) {
    const e = es[i], O = e.nz > 0.95 ? SURROUND + 0.05 : 0.085;
    const prof: [number, number][] = k.close ? [[0, t - 0.23], [O, t - 0.23], [O, t + 0.03], [O - 0.02, t + 0.05], [-0.365, t + 0.015], [-0.365, t - 0.14]] : [[O, t - 0.23], [O, t + 0.05], [-0.365, t + 0.05]];
    const rings = prof.map(([o]) => (o ? offsetRing(ring, o) : ring));
    const P = (j: number, q: number): P3 => [rings[j][q % n][0], prof[j][1], rings[j][q % n][1]];
    for (let j = 0; j < prof.length - 1; j++) {
      const dout = prof[j + 1][0] - prof[j][0], dup = prof[j + 1][1] - prof[j][1];
      poly(m, [P(j, i), P(j, i + 1), P(j + 1, i + 1), P(j + 1, i)], [e.nx * dup, -dout, e.nz * dup], j || !k.close ? 1 : 0.7);
    }
    if (k.close && O > 0.1) for (const [q, d] of [[i, -1], [i + 1, 1]]) poly(m, prof.map((_, j) => P(j, q)), [e.tx * d, 0, e.tz * d]);
  }
}

function unit(k: MassSite, x: number, z: number, sx: number, h: number, sz: number, seed: number, turn = false) {
  const f = new Frame(k.m, x, k.mass.y1, z, turn ? 0 : 1, turn ? 1 : 0);
  if (k.close) G.rtu(f, sx, h, sz, k.detail.style.deck, 0, seed, 0xb4b6b2);
  else if (k.lod === 2) f.paint(0xb4b6b2).box(-sx / 2, -0.2, -sz / 2, sx / 2, k.top - k.mass.y1 + 1.2, sz / 2);
  else G.rtuFar(f, sx, h, sz, seed, 0xb4b6b2, 0);
}


const RECESS = 0.3;
const LINING: Surf = { s: SURF.plain, c: 0x1c1d20 };

interface Opening { s0: number; s1: number; y: number; top: number }
function openings(w: Wall): Opening[] {
  if (w.ring) return [];
  if (w.e.nx < -0.95) {
    const s0 = along(w.e, -968.32, -327);
    return [{ s0: 2.3, s1: 8.5, y: DATUM, top: 5.7 }, { s0, s1: s0 + 5.5, y: DATUM, top: 5.7 }];
  }
  if (w.e.nz > 0.95) { const s0 = along(w.e, -961, -313); return [{ s0, s1: s0 + 4.5, y: 1.23, top: 5.85 }]; }
  return [];
}

function lining(p: Pen, { s0, s1, y, top }: Opening) {
  if (p.k.lod === 2) { p.paint(LINING).flat(s0, s1, y - 1, top, 0); return; }
  const lo = y - 1, o = -RECESS, f = p.near ? 0.012 : 0;
  p.paint(LINING).flat(s0, s1, lo, top, o);
  p.F.quad([s0, lo, o], [s0, top, o], [s0, top, f], [s0, lo, f], 1, 0, 0, 0.7, 1);
  p.F.quad([s1, lo, o], [s1, top, o], [s1, top, f], [s1, lo, f], -1, 0, 0, 0.7, 1);
  p.F.quad([s0, top, o], [s1, top, o], [s1, top, f], [s0, top, f], 0, -1, 0, 0.6, 0.85);
}

function corner(p: Pen, modelled: boolean) {
  const L = p.e.len, a = along(p.e, -967.362, -318.92), b = along(p.e, -963.138, -313.98), under = p.k.top - 0.2, o = 0.012;
  const base = material('cast_stone_smooth', '#66504c', { s: SURF.dressed, c: 0x66504c });
  p.paint(LINING).flat(a, b, 0.1, modelled ? 6.58 : p.k.top, 0.006);
  const strips: [number, number, number, number, number, number, number, number][] = [
    [0, a, DATUM, DATUM + 0.62, 0.05, 0.2, 5.7, 31],
    [b, L, 1.23, KAMS_BASE, SURROUND + 0.02, BRICK, 5.85, 37],
  ];
  for (const [l, r, y, top, d, low, hi, seed] of strips) {
    if (p.k.lod === 2) continue;
    plinth(p, base, l === 0 ? l - 0.02 : l, l === 0 ? r : r + 0.04, y, top, d);
    const field = (s0: number, s1: number, out: number) => {
      if (out > o && !p.mid) out = o;
      if (out > o && !p.near) p.paint(p.wall).F.slab(s0, s1, top, under, out, NO.top | NO.bottom);
      soldier(p, s0, s1, top, top + low, out, seed);
      soldier(p, s0, s1, hi, hi + 0.2, out, seed + 1);
      if (p.near) { courses(p, s0, s1, top + low, hi, out, seed, 3); courses(p, s0, s1, hi + 0.2, under, out, seed, 3); }
    };
    if (l === 0) field(l, r, o);
    else {
      const q = b + 0.3;
      field(l, q, o); field(q, r + 0.03, SURROUND);
      if (p.near) {
        p.paint({ s: SURF.plain, c: 0x94806c });
        p.F.quad([q, top, 0], [q, under, 0], [q, under, SURROUND], [q, top, SURROUND], -1, 0, 0, 0.7, 1);
      }
    }
    const c = (l + r) / 2, out = l === 0 ? o : SURROUND;
    gooseneck(p, c, 4.65, out);
    camera(p, c, 5.3, out);
  }
}

export default {
  id: 'osm:way/1127860871',
  style: plainStyle,
  arrange(_city, model) {
    for (const w of model.detail![0].walls) for (const { s0, s1, top } of openings(w)) {
      (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] }).cuts.push({ s0, s1, y0: -1e4, y1: top });
    }
  },
  draw(k) {
    const W = facing(k.detail.walls, -1, 0), S = facing(k.detail.walls, 0, 1), C = facing(k.detail.walls, -0.76, 0.65), modelled = hasModelledFront('nuera');
    if (k.lod < 2) coping(k);
    const line = (p: Pen, q: Opening) => { if (modelled) lining(p, q); else p.paint(LINING).flat(q.s0, q.s1, q.y - 1, q.top, 0); };
    if (W) {
      const p = new Pen(k, W), y = DATUM, top = 5.7, s0 = along(W.e, -968.32, -327), s1 = s0 + 5.5, a = 2.3, b = 8.5;
      const [north, south] = openings(W);
      lining(p, north); line(p, south);
      brickwork(p, [[a, b, top], [s0, s1, top]], y, 11, 'left', top);
      if (!modelled) bay(p, { s0: a, s1: b, y, head: y + 2.94, top, g: -0.22, f: 0.06, n: 3, back: -RECESS + 0.01 });
      gooseneck(p, a - 0.9, y + 3.15); gooseneck(p, (b + s0) / 2, y + 3.15);
      k.castLight(p.P((b + s0) / 2, y + 2.25, 0.9), { color: 0xffc890, intensity: 1.8, range: 8 });
    }
    if (S) {
      const p = new Pen(k, S), y = 1.23, s0 = along(S.e, -961, -313), s1 = s0 + 4.5;
      line(p, openings(S)[0]);
      framed(p, s0, s1, y, 5.85, 23);
      camera(p, along(S.e, -961.75, -313), 5.3, SURROUND);
    }
    if (C) {
      const p = new Pen(k, C);
      corner(p, modelled);
      k.castLight(p.P(C.e.len - 0.65, 4.0, 0.9), { color: 0xffdcb0, intensity: 1.8, range: 8 });
    }

    unit(k, -963.2, -323.2, 2.6, 1.4, 1.7, 0.31, true);
    unit(k, -958.9, -323.0, 2.6, 1.4, 1.7, 0.62, true);
  },
} satisfies Site;
