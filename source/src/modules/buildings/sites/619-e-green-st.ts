
import { craftDoor } from '../realism/mf-craft-doors.ts';
import * as CW from '../realism/mf-craft-windows.ts';
import * as G from '../realism/roofwork-gear.ts';
import { FIN, Frame, UP } from '../realism/roofwork-kit.ts';
import { hasModelledFront, modelledFrontDepth } from '../realism/mf-standin.ts';
import { site, type KitWall, type SiteKit } from '../realism/mf-site-kit.ts';
import { SURF, at, mixc, shade, type Edge, type MeshBuf, type P3, type Surf } from './_api.ts';

const FRONTAGE_TOP = 4.0;
const COPE: Surf = { s: SURF.dressed, c: 0xc4b8a2 };
const ORNAMENT = 0xd0b48e;
const UNIT = 0.068, FLUSH = 0.008;
const UNIT_L = 0.2032, UNIT_H = 1.6256 / 24, SOLDIER = '#b09884';
const UNITS = [5, 6, 19, 39, 49, 68, 70, 85, 16, 17, 18, 33, 50, 52, 1, 2, 53, 54, 66, 67, 3, 7, 22, 4, 36, 51];
const MORTAR: Surf = { s: SURF.plain, c: 0xa89c8e };
const FLAT = -1;
const TIE: Surf = { s: SURF.plain, c: 0x54463a };
const IRON: Surf = { s: SURF.metal, c: 0x2b2826 };
const GREY = 0xc6bbaa;
const RED = 0xf04a38;
const EVEN = [0.542, 0.606, 0.662, 0.754, 0.824, 0.876, 0.918, 0.958, 1, 1.034, 1.076, 1.126];
const even = (k: number) => { const t = Math.max(0, Math.min(10.999, (k - 0.6) / 0.05)), i = Math.floor(t); return EVEN[i] + (EVEN[i + 1] - EVEN[i]) * (t - i); };
const clay = (s: Surf, k: number): Surf => ({ s: s.s, c: shade(s.c, even(k)) });

const UPPER = [1.95, 5.1, 8.6, 11.75].map((s, i) => ({ s, s0: s - 1.15, s1: s + 1.15, y0: FRONTAGE_TOP + (i < 2 ? 0.16 : 0.24), y1: 6.2 }));
const FRONTS = [{ id: 'cracked', out: 0.475 }, { id: 'kajiken', out: 0.6 }];

const tone = (s: Surf, k: number): Surf => ({ s: s.s, c: shade(s.c, k) });
const hash = (i: number, j = 0) => { const v = Math.sin(i * 12.9898 + j * 78.233) * 43758.5453; return v - Math.floor(v); };

let W3 = new Float64Array(96);

class Pen {
  readonly m: MeshBuf; readonly e: Edge; readonly Y: number; readonly near: boolean; readonly close: boolean;
  constructor(k: SiteKit, w: KitWall) { this.m = k.raw.m; this.e = w.raw.e; this.Y = k.raw.model.base; this.near = k.lod === 0 && k.fine; this.close = this.near && k.raw.close; }
  p(s: number, y: number, o: number): P3 { return at(this.e, s, y + this.Y, o); }
  use(s: Surf) { this.m.paint(s); return this; }
  q(pts: P3[], d: P3) {
    const e = this.e, m = this.m, n = pts.length, ax = e.a[0], az = e.a[1], ex = e.tx, ez = e.tz, ox = e.nx, oz = e.nz, Y = this.Y;
    if (W3.length < n * 3) W3 = new Float64Array(n * 6);
    const w = W3;
    for (let i = 0; i < n; i++) {
      const p = pts[i], s = p[0], o = p[2];
      w[i * 3] = ax + ex * s + ox * o; w[i * 3 + 1] = p[1] + Y; w[i * 3 + 2] = az + ez * s + oz * o;
    }
    let nx = 0, ny = 0, nz = 0;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const a = j * 3, b = i * 3;
      nx += (w[a + 1] - w[b + 1]) * (w[a + 2] + w[b + 2]); ny += (w[a + 2] - w[b + 2]) * (w[a] + w[b]); nz += (w[a] - w[b]) * (w[a + 1] + w[b + 1]);
    }
    const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (l < 1e-6) return;
    const flip = nx * (ex * d[0] + ox * d[2]) + ny * d[1] + nz * (ez * d[0] + oz * d[2]) < 0, k = (flip ? -1 : 1) / l;
    nx *= k; ny *= k; nz *= k;
    const h = Math.sqrt(nx * nx + nz * nz), tx = h > 0.05 ? nz / h : 1, tz = h > 0.05 ? -nx / h : 0;
    const bx = ny * tz, by = nz * tx - nx * tz, bz = -ny * tx, v0 = m.nv;
    for (let i = 0; i < n; i++) {
      const a = (flip ? n - 1 - i : i) * 3, x = w[a], y = w[a + 1], z = w[a + 2];
      m.v(x, y, z, nx, ny, nz, x * tx + z * tz, x * bx + y * by + z * bz);
    }
    for (let i = 1; i < n - 1; i++) m.tri(v0, v0 + i, v0 + i + 1);
  }
  face(s0: number, s1: number, y0: number, y1: number, o: number) { this.m.wall(this.e, s0, s1, y0 + this.Y, y1 + this.Y, s0, y0, o); }
  box(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, skip = 0) {
    if (!this.close && o1 - o0 <= 0.05) skip |= 15;
    if (!(skip & 16)) this.face(s0, s1, y0, y1, o1);
    if (!(skip & 2)) this.q([[s0, y1, o0], [s1, y1, o0], [s1, y1, o1], [s0, y1, o1]], [0, 1, 0]);
    if (!(skip & 1)) this.q([[s0, y0, o0], [s1, y0, o0], [s1, y0, o1], [s0, y0, o1]], [0, -1, 0]);
    if (!(skip & 4)) this.q([[s0, y0, o0], [s0, y0, o1], [s0, y1, o1], [s0, y1, o0]], [-1, 0, 0]);
    if (!(skip & 8)) this.q([[s1, y0, o0], [s1, y0, o1], [s1, y1, o1], [s1, y1, o0]], [1, 0, 0]);
  }
  run(s0: number, s1: number, prof: [number, number][], ends = true) {
    for (let i = 0; i < prof.length - 1; i++) {
      const [a, ya] = prof[i], [b, yb] = prof[i + 1];
      this.q([[s0, ya, a], [s1, ya, a], [s1, yb, b], [s0, yb, b]], [0, a - b, yb - ya]);
    }
    if (!ends) return;
    this.q(prof.map(([o, y]): P3 => [s0, y, o]), [-1, 0, 0]);
    this.q(prof.map(([o, y]): P3 => [s1, y, o]), [1, 0, 0]);
  }
  laid(wall: Surf, s0: number, s1: number, y0: number, y1: number, o: number, upright = false, shift = 0) {
    const e = this.e;
    this.m.paint(wall, 0, this.Y || 1e-3);
    const v = (s: number, y: number) => upright ? this.m.v(...this.p(s, y, o), e.nx, 0, e.nz, y - y0 + shift, 3 + s) : this.m.v(...this.p(s, y, o), e.nx, 0, e.nz, s + shift, y);
    this.m.q(v(s0, y0), v(s1, y0), v(s1, y1), v(s0, y1));
  }
  soldiers(bond: Surf, s0: number, s1: number, y0: number, y1: number) {
    const e = this.e, m = this.m, n = Math.max(1, Math.round((s1 - s0) / UNIT)), w = (s1 - s0) / n;
    const quad = (a: number, b: number, lo: number, hi: number, o: number, u0: number, u1: number, v0: number, v1: number) => {
      const v = (s: number, y: number, p: number, q: number) => m.v(...this.p(s, y, o), e.nx, 0, e.nz, p, q);
      m.q(v(a, lo, u0, v0), v(b, lo, u0, v1), v(b, hi, u1, v1), v(a, hi, u1, v0));
    };
    if (!this.close) { m.paint(bond, FLAT); quad(s0, s1, y0, y1, FLUSH, 0.012, UNIT_L - 0.012, 0, n * UNIT_H); return; }
    this.use(MORTAR).face(s0, s1, y0, y1, FLUSH);
    for (let i = 0; i < n; i++) {
      const a = s0 + i * w, id = UNITS[Math.floor(hash(i, s0) * UNITS.length)], u = (id % 8) * UNIT_L, v = Math.floor(id / 8) * UNIT_H;
      m.paint(tone(bond, 0.95 + 0.1 * hash(i, s1)), FLAT);
      quad(a + 0.006, a + w - 0.006, y0 + 0.008, y1 - 0.006, FLUSH + 0.004, u + 0.012, u + UNIT_L - 0.012, v + 0.01, v + UNIT_H - 0.01);
    }
  }
  blend(surf: number, s0: number, s1: number, y0: number, y1: number, o: number, c: number[]) {
    const e = this.e, m = this.m;
    const v = (s: number, y: number, i: number) => { m.paint({ s: surf, c: c[i] }); return m.v(...this.p(s, y, o), e.nx, 0, e.nz, s, y); };
    m.q(v(s0, y0, 0), v(s1, y0, 1), v(s1, y1, 2), v(s0, y1, 3));
  }
  fade(surf: number, s0: number, s1: number, y0: number, y1: number, o: number, lo: number, hi: number) {
    const e = this.e, m = this.m;
    m.paint({ s: surf, c: lo });
    const a = m.v(...this.p(s0, y0, o), e.nx, 0, e.nz, s0, y0), b = m.v(...this.p(s1, y0, o), e.nx, 0, e.nz, s1, y0);
    m.paint({ s: surf, c: hi });
    const c = m.v(...this.p(s1, y1, o), e.nx, 0, e.nz, s1, y1), d = m.v(...this.p(s0, y1, o), e.nx, 0, e.nz, s0, y1);
    m.q(a, b, c, d);
  }
  boss(s: number, y: number, r0: number, r1: number, o0: number, o1: number, n: number, turn = 0) {
    const P = (i: number, r: number, o: number): P3 => { const t = turn + (i / n) * Math.PI * 2; return [s + Math.cos(t) * r, y + Math.sin(t) * r, o]; };
    for (let i = 0; i < n; i++) {
      const t = turn + ((i + 0.5) / n) * Math.PI * 2;
      this.q(r1 > 0 ? [P(i, r0, o0), P(i + 1, r0, o0), P(i + 1, r1, o1), P(i, r1, o1)] : [P(i, r0, o0), P(i + 1, r0, o0), [s, y, o1]], [Math.cos(t), Math.sin(t), 0.3]);
    }
    if (r1 > 0) this.q(Array.from({ length: n }, (_, i) => P(i, r1, o1)), [0, 0, 1]);
  }
}

function drift(x: number, y: number, seed: number) {
  const i = Math.floor(x), j = Math.floor(y), sm = (t: number) => t * t * (3 - 2 * t), u = sm(x - i), v = sm(y - j);
  const h = (a: number, b: number) => hash(a + seed * 31.7, b + seed * 17.3);
  return 2 * ((h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v) - 1;
}

function rosette(P: Pen, s: number, y: number, r: number) {
  const at2 = (a: number, k: number, o: number): P3 => [s + Math.cos(a) * r * k, y + Math.sin(a) * r * k, o];
  const c = (k: number) => P.use({ s: SURF.plain, c: shade(ORNAMENT, k) });
  if (!P.near) { c(0.95).q(Array.from({ length: 6 }, (_, i) => at2(i * 1.0472, 0.9, 0.03)), [0, 0, 1]); return; }
  c(0.55).q(Array.from({ length: 8 }, (_, i) => at2(i * 0.7854, 0.72, 0.012)), [0, 0, 1]);
  for (let i = 0; i < 8; i++) {
    const a = i * 0.7854 + 0.3927, tip = at2(a, 1, 0.035), ridge = at2(a, 0.55, 0.085), root = at2(a, 0.15, 0.05);
    for (const k of [-1, 1]) {
      const side = at2(a + k * 0.4, 0.66, 0.025), nn: P3 = [Math.cos(a + k * 1.57), Math.sin(a + k * 1.57), 1.6];
      c(k < 0 ? 1.1 : 0.88);
      P.q([root, side, ridge], nn); P.q([side, tip, ridge], nn);
      if (P.close) c(0.7).q([side, tip, [tip[0], tip[1], 0], [side[0], side[1], 0]], [Math.cos(a + k * 0.8), Math.sin(a + k * 0.8), 0]);
    }
  }
  c(1.15).boss(s, y, r * 0.28, P.close ? r * 0.17 : 0, 0.05, 0.105, P.close ? 8 : 6);
}

function stripCaps(P: Pen, y0: number) {
  const m = P.m, e = P.e, r = COPE.c >> 16, g = (COPE.c >> 8) & 255, b = COPE.c & 255;
  const cap = (i: number) => {
    const c = i * 4, q = i * 10;
    if (m.c[c] !== r || m.c[c + 1] !== g || m.c[c + 2] !== b || m.f[q + 1] - P.Y < y0) return false;
    const dx = m.f[q] - e.a[0], dz = m.f[q + 2] - e.a[1], s = dx * e.tx + dz * e.tz;
    return Math.abs(dx * e.nx + dz * e.nz - 0.04) < 0.004 && s > -0.01 && s < e.len + 0.01;
  };
  for (let t = m.ni - 3, away = 0; t >= Math.max(0, m.ni - 60000) && away < 3000; t -= 3) {
    const a = m.idx[t], s = (m.f[a * 10] - e.a[0]) * e.tx + (m.f[a * 10 + 2] - e.a[1]) * e.tz;
    away = s < -5 || s > e.len + 5 ? away + 1 : 0;
    if (cap(a) && cap(m.idx[t + 1]) && cap(m.idx[t + 2])) m.idx.fill(a, t, t + 3);
  }
}

function roller(P: Pen, s0: number, s1: number, y0: number, y1: number, drop: number) {
  const o = P.near ? -0.21 : 0.022, lo = y1 - (y1 - y0) * drop, c = 0xb4b6b0;
  if (!P.close) { P.fade(SURF.plain, s0, s1, lo, y1, o, c, shade(c, 0.82)); return; }
  const n = 8, w = (s1 - s0) / n, fold = (i: number) => 0.98 + 0.03 * hash(i, s0);
  for (let i = 0; i < n; i++) {
    const a = fold(i), b = fold(i + 1);
    P.blend(SURF.plain, s0 + i * w, s0 + (i + 1) * w, lo, y1, o, [shade(c, a), shade(c, b), shade(c, b * 0.8), shade(c, a * 0.8)]);
  }
  P.use({ s: SURF.plain, c: shade(c, 0.78) }).face(s0, s1, lo, lo + 0.03, o + 0.006);
  P.use({ s: SURF.plain, c: shade(c, 0.7) }).face(s0, s1, y1 - 0.05, y1, o + 0.006);
}

function stoneSill(P: Pen, a: number, b: number, y0: number, y1: number, o: number, back: number) {
  const S = SURF.concrete, lip = y1 - 0.02;
  P.use({ s: S, c: shade(GREY, 0.7) }).run(a, b, [[back, y0], [o, y0]], false);
  P.use({ s: S, c: shade(GREY, 0.95) }).run(a, b, [[o, lip], [back, y1]], false);
  P.use({ s: S, c: shade(GREY, 0.85) });
  for (const [x, k] of [[a, -1], [b, 1]]) P.q([[x, y0, back], [x, y0, o], [x, lip, o], [x, y1, back]], [k, 0, 0]);
  const per = P.close ? 16 : P.near ? 6 : 1, w = (b - a) / per;
  const at2 = (i: number): [number, number] => {
    const x = a + i * w, end = Math.max(0, 1 - Math.min(x - a, b - x) / 0.4);
    const wet = Math.min(1.2, Math.max(0, drift(x * 3.2, a, 12) * 0.7 + drift(x * 9, a, 13) * 0.6) * 0.9 + end * 0.6);
    return [mixc(shade(GREY, 0.95 - 0.24 * wet), 0x5a5044, 0.15 * wet), shade(GREY, 1.02 - 0.14 * wet)];
  };
  let prev = at2(0);
  for (let i = 1; i <= per; i++) {
    const next = at2(i), x = a + (i - 1) * w;
    P.blend(S, x, x + w, y0, lip, o, [prev[0], next[0], next[1], prev[1]]);
    prev = next;
  }
}

function front(k: SiteKit, w: KitWall) {
  const P = new Pen(k, w), L = w.length, brick = w.finish, fit = w.raw.fit;
  const wins = UPPER, head = wins[0].y1, course = head + 0.24;

  const crests = (fit?.crests ?? []).map((c) => ({ s0: c.s0, s1: c.s1, y: c.y - P.Y + c.rise })).sort((a, b) => a.s0 - b.s0);
  const steps: { s0: number; s1: number; y: number }[] = [];
  let t = 0;
  for (const c of crests) { if (c.s0 - t > 0.05) steps.push({ s0: t, s1: c.s0, y: w.crown }); steps.push(c); t = c.s1; }
  if (L - t > 0.05) steps.push({ s0: t, s1: L, y: w.crown });
  stripCaps(P, Math.min(...steps.map((c) => c.y)) - 0.2);
  for (const [i, c] of steps.entries()) {
    const a = c.s0 - (i > 0 && steps[i - 1].y < c.y ? 0.04 : 0), b = c.s1 + (i < steps.length - 1 && steps[i + 1].y < c.y ? 0.04 : 0);
    const lo = c.y - 0.065, hi = c.y + 0.035;
    P.use(COPE).run(a, b, P.close
      ? [[-0.34, lo], [0.045, lo], [0.045, hi - 0.012], [0.033, hi], [-0.34, hi - 0.01], [-0.34, lo]]
      : [[0, lo], [0.045, lo], [0.045, hi], [-0.34, hi - 0.01]], P.near);
    if (!P.close) continue;
    const n = Math.max(1, Math.round((b - a) / 1.2));
    for (let j = 0; j < n; j++) {
      const s = a + ((b - a) * j) / n, k = 0.93 + 0.1 * hash(i, j);
      P.fade(COPE.s, s + 0.005, s + (b - a) / n - 0.005, lo, hi - 0.012, 0.048, shade(COPE.c, k * 0.86), shade(COPE.c, k));
    }
  }
  const crest = (s: number) => (steps.find((q) => s >= q.s0 && s <= q.s1) ?? steps[0]).y;
  const ties = [0.45, 2.4, 4.65, L / 2, 9.05, 11.3, L - 0.45].map((s): [number, number] => [s, crest(s) - 0.26]);
  CW.drawPlaced(k.raw);
  if (P.near) for (const [s, top] of ties) {
    const mid = top - 0.17;
    P.use(TIE);
    if (!P.close) { P.face(s - 0.018, s + 0.018, top - 0.34, top, 0.018); continue; }
    P.run(s - 0.018, s + 0.018, [[0, top - 0.34], [0.018, mid - 0.06], [0.018, mid + 0.06], [0, top]]);
    P.use(tone(TIE, 1.15)).boss(s, mid, 0.028, 0.018, 0.018, 0.04, 6);
  }

  const d = 0.025, bh = 0.075;
  P.use(clay(brick, 0.7)).run(0.01, L - 0.01, [[0, course - 0.02], [d, course]], false);
  P.use(brick).run(0.01, L - 0.01, [[d, course + bh], [0, course + bh + 0.02]], false);
  P.laid(clay(brick, 0.85), 0.01, L - 0.01, course, course + bh, d);
  const piers: [number, number][] = [[0.02, wins[0].s0 - 0.04]];
  for (let i = 1; i < wins.length; i++) piers.push([wins[i - 1].s1 + 0.04, wins[i].s0 - 0.04]);
  piers.push([wins[wins.length - 1].s1 + 0.04, L - 0.02]);
  if (P.near) for (const [a, b] of piers) for (let j = 0; j < 2; j++) {
    const inset = 0.04 + j * 0.1, x0 = a < 0.1 ? a : a + inset, x1 = b > L - 0.1 ? b : b - inset, y = course - (j + 1) * 0.068, o = 0.03 - j * 0.012;
    P.use(clay(brick, 0.7)).run(x0, x1, [[0, y - 0.02], [o, y]], false);
    P.use(clay(brick, 0.8)).box(x0, x1, y, y + 0.068, 0, o, 19);
    P.laid(clay(brick, 0.95), x0, x1, y, y + 0.068, o);
  }

  const bond = k.surf('brick_blend', SOLDIER);
  for (const [i, v] of wins.entries()) {
    if (i === 1) [0.97, 0.95].forEach((drop, j) => roller(P, j ? v.s + 0.03 : v.s0 + 0.05, j ? v.s1 - 0.05 : v.s - 0.03, v.y0 + 0.065, v.y1 - 0.065, drop));
    if (i < 2 && P.near) {
      P.use({ s: SURF.plain, c: 0x2a2424 });
      const g = 0.025, o = -0.2, lo = v.y0 + 0.065, hi = v.y1 - 0.065;
      for (const [a, b] of [[v.s0 + 0.065, v.s - 0.035], [v.s + 0.035, v.s1 - 0.065]]) {
        P.face(a, b, lo, lo + g, o); P.face(a, b, hi - g, hi, o);
        P.face(a, a + g, lo + g, hi - g, o); P.face(b - g, b, lo + g, hi - g, o);
      }
    }
    const shop = FRONTS[v.s < L / 2 ? 0 : 1], depth = modelledFrontDepth(shop.id) ?? (hasModelledFront(shop.id) ? shop.out : 0);
    const o = depth > 0.12 ? depth + 0.03 : 0.08;
    const foot = v.y0 - 0.11, coat = i < 2 ? fit?.cuts.find((q) => q.coat)?.coat : undefined;
    stoneSill(P, v.s0 - 0.03, v.s1 + 0.03, foot, v.y0, o, 0);
    if (coat) P.use(coat).face(v.s0 - 0.03, v.s1 + 0.03, FRONTAGE_TOP, foot, FLUSH);
    if (P.near) P.use(IRON).face(v.s0, v.s1, v.y1, v.y1 + 0.02, FLUSH);
    P.soldiers(bond, v.s0, v.s1, v.y1 + (P.near ? 0.02 : 0), course - 0.02);
    if (P.near) P.use({ s: SURF.concrete, c: shade(GREY, 0.8) }).run(v.s0 + 0.004, v.s1 - 0.004, [[0, v.y0], [-0.2, v.y0 + 0.03]], false);
    rosette(P, v.s, head + 1.75, 0.125);
  }
  const ty = head + 1.2, tile: Surf = { s: SURF.tile, c: 0x93a084 };
  P.use(tile).box(L / 2 - 0.16, L / 2 + 0.16, ty, ty + 0.18, 0, 0.02);
  if (P.close) {
    P.use(tone(tile, 0.8)).face(L / 2 - 0.12, L / 2 + 0.12, ty + 0.04, ty + 0.14, 0.026);
    P.use(tone(tile, 1.1)).face(L / 2 - 0.1, L / 2 + 0.1, ty + 0.06, ty + 0.12, 0.032);
  }
}

const paint = (c: number): Surf => ({ s: SURF.plain, c });
const REAR_DOOR = 1.65, PIPE = 4.7;
const REAR_WIN = { s0: 6.3, s1: 9.0, y0: 5.6, y1: 7.8 };

function rear(k: SiteKit, w: KitWall) {
  const P = new Pen(k, w), ground = (s: number) => { const [x, , z] = w.at(s, 0, 0.6); return k.groundAt(x, z); };
  const g = ground(REAR_DOOR), door = 0x4a4e6a, r = { s0: REAR_DOOR - 0.55, s1: REAR_DOOR + 0.55, y0: g, y1: g + 2.2 };
  if (P.near) craftDoor(w, r, { kind: 'steel', inside: true, o: 0.005, color: door, frame: 0x3a3c48, metal: 0x9a9a96, kick: false });
  else P.use(paint(door)).face(r.s0, r.s1, r.y0 - 0.1, r.y1, 0.02);

  const a = r.s0 - 0.3, b = r.s1 + 0.3, hi = r.y1 + 0.55, lo = r.y1 + 0.25, d = 0.75, hood = 0xb4ada6;
  P.use(paint(hood)).run(a, b, [[0, lo - 0.12], [d, lo - 0.12], [d, lo], [0, hi]]);
  if (P.near) {
    P.use(paint(shade(hood, 0.8)));
    for (const x of [a + 0.08, b - 0.14]) P.run(x, x + 0.06, [[0, lo - 0.5], [0.06, lo - 0.5], [d - 0.1, lo - 0.12], [0, lo - 0.12]]);
  }

  const v = REAR_WIN;
  CW.window(w, v, {
    kind: 'fixed', lights: 2, transom: 1.0, depth: 0.2, frame: 0x8f8a84, frameW: 0.06, mullion: 0.09,
    glass: 0x15171a, lit: 0, blinds: 0, sill: 'slim', trim: 0x8a8580, reveal: { s: w.finish.s, c: shade(w.finish.c, 0.8) }, over: true,
  });

  const p = ground(PIPE) + 2.0, pipe = paint(0x5e5448);
  P.use(pipe).box(PIPE - 0.06, PIPE + 0.06, p, 7.4, 0.03, 0.15, 2);
  P.box(PIPE - 0.06, PIPE + 0.06, 7.28, 7.4, 0, 0.15);
  P.box(PIPE - 0.06, PIPE + 0.6, p, p + 0.1, 0.03, 0.13);
  const fit = (s0: number, s1: number, y0: number, h: number, o: number, c = 0xa9a59c) => {
    const y = ground((s0 + s1) / 2) + y0;
    P.use(paint(c)).box(s0, s1, y, y + h, 0, o);
    if (P.close) P.use(paint(shade(c, 0.85))).face(s0 + 0.04, s1 - 0.04, y + 0.04, y + h - 0.04, o + 0.006);
  };
  fit(PIPE - 0.25, PIPE + 0.2, 1.5, 0.6, 0.2);
  fit(PIPE + 0.45, PIPE + 1.05, 1.85, 0.4, 0.18);
  const q = 7.5, foot = ground(q) + 1.6;
  P.use(paint(0x4a4642)).box(q - 0.05, q + 0.05, foot, v.y0 - 0.08, 0.03, 0.13);
  fit(q - 0.45, q + 0.35, 1.0, 0.65, 0.25);
  fit(q + 0.7, q + 1.15, 1.2, 0.8, 0.2);
  P.m.paint(w.finish);
}

const PALE = 0xc4c7c6, SHEET = 0xb4b8ba;
const flat = (f: Frame, a0: number, b0: number, a1: number, b1: number, h: number) => f.quad([[a0, h, b0], [a1, h, b0], [a1, h, b1], [a0, h, b1]], UP);

function airUnit(f: Frame, len: number, wid: number, h: number) {
  const A = len / 2, B = wid / 2, curb = 0.3;
  if (f.hi) {
    for (const s of [f, f.at(0, 0, 0, 2)]) {
      const n = Math.max(2, Math.round(len / 0.9)), w = (len - 0.16) / n;
      for (let i = 0; i < n; i++) {
        const a0 = -A + 0.08 + i * w + 0.03, a1 = a0 + w - 0.06;
        s.paint(shade(PALE, 0.62)).panel(a0 - 0.012, curb + 0.1, a1 + 0.012, h - 0.1, B + 0.006);
        s.paint(shade(PALE, 0.97 + (i % 2) * 0.03)).panel(a0, curb + 0.11, a1, h - 0.11, B + 0.014);
        s.paint(0x303234).panel(a1 - 0.1, (curb + h) / 2 - 0.06, a1 - 0.07, (curb + h) / 2 + 0.06, B + 0.02);
      }
      s.paint(0x9a9c98).box(A - 0.4, curb + 0.3, B + 0.014, A - 0.18, curb + 0.6, B + 0.11, 16);
    }
    return;
  }
  if (f.lite) { f.paint(shade(PALE, 0.95)).box(-A, 0, -B, A, h, B, 1, 0.75); return; }
  f.paint(0x3a3c3e).box(-A + 0.08, -0.05, -B + 0.08, A - 0.08, curb, B - 0.08, 3, 0.7);
  f.paint(shade(PALE, 0.93)).box(-A, curb, -B, A, h - 0.06, B, 3, 0.85);
  f.paint(PALE).box(-A - 0.03, h - 0.06, -B - 0.03, A + 0.03, h, B + 0.03, 1, 0.9);
  const e = f.at(-A, 0, 0, 3), w = B * 0.8, y0 = curb + 0.2, y1 = h - 0.1, o = 0.4;
  e.paint(shade(PALE, 0.95));
  e.quad([[-w, y0, o], [w, y0, o], [w, y1, 0], [-w, y1, 0]], [0, 1, 1]);
  for (const q of [-1, 1]) e.quad([[q * w, y0, 0], [q * w, y0, o], [q * w, y1, 0]], [q, 0, 0], 0.9);
  e.paint(0x1d1e1f, FIN.hollow).quad([[-w, y0, 0], [w, y0, 0], [w, y0, o], [-w, y0, o]], [0, -1, 0]);
  if (!f.lite) f.at(A, 0, 0, 1).paint(PALE).louvres(-B * 0.7, curb + 0.15, B * 0.7, h - 0.18, 0.006, 0.07);
}

function duct(f: Frame, len: number, w: number, h: number, drop = true, y = 0.3) {
  const hw = w / 2, end = len - h;
  f.paint(SHEET, FIN.zinc, SURF.metal).box(0, y, -hw, len, y + h, hw, 1, 0.85);
  if (drop && f.lite) f.box(end, 0, -hw, len, y, hw, 3, 0.8);
  else if (drop) {
    f.box(end, 0.15, -hw, len, y, hw, 3, 0.8);
    f.paint(0x55585a).box(end - 0.05, -0.02, -hw - 0.05, len + 0.05, 0.18, hw + 0.05, 1);
  }
  if (f.lite) return;
  f.paint(0x5f5c56);
  for (let t = 0.5; t < end - 0.2; t += 1.8) f.blk(t, 0, 0, 0.14, y, w + 0.16, 3);
}

function upblast(f: Frame, r: number) {
  const c = 0.45;
  f.paint(0xa4a7a8, FIN.zinc, SURF.metal).box(-r * 0.95, -0.02, -r * 0.95, r * 0.95, c, r * 0.95, 1, 0.7);
  f.paint(0xc0c3c4, FIN.zinc, SURF.metal).lathe(0, 0, [[r * 0.7, c], [r * 1.1, c + r * 0.8], [r * 0.6, c + r * 1.6]], 10, 0.8);
  f.paint(0x2a2c2e, FIN.hollow).lathe(0, 0, [[r * 0.6, c + r * 1.6], [0, c + r * 1.6]], f.lite ? 10 : 8);
}

type Kept = WeakMap<object, ({ f: Float32Array; c: Uint8Array; idx: Uint32Array } | undefined)[]>;
const gears: Kept = new WeakMap();
function kept(store: Kept, k: SiteKit, P: Pen, draw: () => void) {
  const m = P.m, level = P.near ? (P.close ? 2 : 1) : 0, v0 = m.nv, i0 = m.ni;
  let had = store.get(k.raw.model);
  if (!had) store.set(k.raw.model, (had = []));
  const got = had[level];
  if (got) {
    m.room(v0 + got.c.length / 4, i0 + got.idx.length);
    m.f.set(got.f, v0 * 10); m.c.set(got.c, v0 * 4);
    for (let i = 0; i < got.idx.length; i++) m.idx[i0 + i] = got.idx[i] + v0;
    m.nv = v0 + got.c.length / 4; m.ni = i0 + got.idx.length;
    return;
  }
  draw();
  const idx = m.idx.slice(i0, m.ni);
  for (let i = 0; i < idx.length; i++) idx[i] -= v0;
  had[level] = { f: m.f.slice(v0 * 10, m.nv * 10), c: m.c.slice(v0 * 4, m.nv * 4), idx };
}

function gear(k: SiteKit, w: KitWall, near: boolean, close: boolean) {
  const m = k.raw.m, Y = k.raw.mass.y1, deck = k.raw.detail.style.deck;
  const [x0, , z0] = w.at(w.length, 0, 0), base = new Frame(m, x0, Y, z0);
  const put = (u: number, d: number, draw: (f: Frame) => void, turn = 0, fine = false) => {
    const f = base.at(u, 0, d, turn);
    f.lite = !(close && fine);
    draw(f);
  };
  put(0, 0, (f) => {
    if (f.hi) return;
    f.surf(shade(deck.c, 1.6), deck.s);
    for (const u of [2.6, 4.3, 7.0, 9.0, 10.6]) flat(f, u - 0.06, 0.6, u + 0.06, 30.2, 0.01);
    flat(f, 1.0, 29.3, 13.2, 29.42, 0.012);
    for (const [a0, b0, a1, b1] of [[5.2, 9.6, 7.0, 9.72], [5.2, 10.9, 7.0, 11.02], [5.2, 9.6, 5.32, 11.0]]) flat(f, a0, b0, a1, b1, 0.012);
  });
  put(5.1, 5.5, (f) => { airUnit(f, 2.1, 1.25, 1.35); if (close) { f.hi = true; airUnit(f, 2.1, 1.25, 1.35); } }, 1, true);
  put(5.6, 17.1, (f) => { airUnit(f, 3.9, 1.3, 1.5); if (close) { f.hi = true; airUnit(f, 3.9, 1.3, 1.5); } }, 1, true);
  put(5.6, 19.05, (f) => duct(f, 1.2, 0.7, 0.5, true, 0.45), 1);
  put(10.4, 6.7, (f) => duct(f, 2.5, 1.0, 0.6, false));
  put(12.4, 7.2, (f) => duct(f, 3.1, 1.0, 0.6), 1);
  const cooler = (f: Frame) => { f.paint(0x8d8f8c).blk(0, 0, 0, 0.95, 1.0, 0.95, 1, 0.7); };
  put(12.8, 12.1, cooler);
  put(11.4, 15.0, (f) => G.rtuFar(f, 2.4, 1.4, 1.9, 0.62, PALE, 0));
  put(10.9, 19.6, (f) => G.rtuFar(f, 2.5, 1.4, 1.9, 0.21, PALE, 0));
  put(12.8, 19.9, (f) => G.mushroom(f, 0.42));
  put(12.7, 25.8, cooler);
  put(12.9, 27.6, (f) => duct(f, 2.6, 0.8, 0.5), 1);
  put(1.35, 17.1, (f) => duct(f, 3.4, 0.8, 0.55), 3);
  put(1.4, 17.9, (f) => upblast(f, 0.42));
  put(1.5, 21.6, (f) => G.mushroom(f, 0.38));
  put(6.2, 21.4, (f) => G.mushroom(f, 0.36));
  put(6.2, 22.9, (f) => upblast(f, 0.52));
  put(6.2, 24.5, (f) => upblast(f, 0.48));
  put(6.4, 26.8, (f) => G.hatch(f, deck));
  put(7.3, 3.7, (f) => G.walkway(f, 7.2, deck, 0.4), 1);
  put(6.5, 27.6, (f) => G.walkway(f, 2.2, deck, 0.7), 1);
  if (near) for (const [u, d] of [[8.8, 20.9], [4.0, 18.4]]) put(u, d, (f) => f.paint(SHEET, FIN.zinc, SURF.metal).lathe(0, 0, [[0.14, 0], [0.14, 0.9], [0, 0.9]], 8, 0.7));
}

export default site({
  id: 'osm:way/265508795',

  style(st) {
    st.trim = { ...COPE };
    st.plinthH = 0;
    st.cornice = 0;
    st.bands = false;
  },
  arrange(_city, model) {
    for (const d of model.detail ?? []) for (const w of d.walls) {
      if (!w.front && w.e.nz > 0.9) {
        w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] };
        w.fit.cuts.push({ s0: 0, s1: w.e.len, y0: model.base + 100, y1: model.base + 101 });
      }
      const fit = w.fit;
      if (fit?.crests.length) {
        const steps = [...fit.crests].sort((p, q) => p.s0 - q.s0), level: typeof steps = [];
        let t = 0;
        for (const c of [...steps, { s0: w.e.len, s1: w.e.len }]) {
          if (c.s0 - t > 0.05) level.push({ ...steps[0], s0: t, s1: c.s0, rise: 0 });
          t = c.s1;
        }
        fit.crests = [...steps, ...level].sort((p, q) => p.s0 - q.s0).map((c) => ({ ...c, cap: { ...COPE } }));
      }
      if (w.e.nz < -0.9 && w.e.len > 10) UPPER.forEach((v, i) => CW.place(model, w, v, {
        lights: 2, kind: 'fixed', depth: 0.22, frame: i < 2 ? RED : 0x26272a, frameW: 0.065, mullion: 0.07, sill: false,
        reveal: { s: w.style.wall.s, c: shade(w.style.wall.c, 0.95) },
      }));
    }
  },
  draw(k) { if (k.lod >= 2) CW.drawPlaced(k); },
  build(k) {
    const n = k.wall('N'), s = k.wall('S');
    if (n && !k.raw.col) {
      front(k, n);
      const P = new Pen(k, n);
      kept(gears, k, P, () => gear(k, n, P.near, P.close));
    }
    if (s && !k.raw.col) rear(k, s);
  },
});
