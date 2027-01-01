
import { clamp, hash2, lerp, noise, smooth } from '../../util.ts';
import { groundAt, heightOn, stretchesOf, type Section } from '../course.ts';
import { WADE } from '../field.ts';
import { footingOver } from '../seams-creek3.ts';
import { FINISH, RIM, SHORE, paint, quad, spaced, surface, type BankAt, type Channel, type Copy, type Creek, type Finish, type Kit, type Profile, type Run, type Segment, type Sink, type V3, type XZ } from '../kit/index.ts';

const COURSE = 0.2, BLOCK = 0.45, BATTER = 0.15;
const WEST = 1.4, EAST = 1.2;
const DEEP = 12;
const STAIR_X = 614.5;

const TAN = 0xb5ab95, OLD = 0x8a8370, MOSS = 0x74824f, DAMP = 0x57544a;
const CAP: Finish = { layer: 'tinted', tint: 0xc4bba8, k: 0.98, wear: 0.5 };
const CAP_OLD: Finish = { layer: 'tinted', tint: 0xa8a08c, k: 0.95, wear: 0.55 };
const CAST: Finish = { layer: 'tinted', tint: 0xa9a69e, k: 0.95, wear: 0.8 };
const GALV: Finish = { layer: 'steel', tint: 0xb4b8b6, k: 1.05, wear: 0.25 };
const PIPE: Finish = { layer: 'painted', tint: 0x8fa596, k: 1, wear: 0.3 };
const GRASS: Finish = { layer: 'turf', ground: 'grass' };
const PAVE: Finish = { layer: 'concrete', ground: 'sidewalk' };
const SOIL: Finish = { layer: 'earth', ground: 'mulch', k: 0.9 };

const S0 = stretchesOf('nc-lincoln')[0];
const groundOver = (at: BankAt, d: number) => {
  const st = S0.reach.st[S0.i0 + Math.round((at.s / at.len) * (S0.i1 - S0.i0))], k = at.side === 'right' ? 1 : 0;
  return groundAt(st, k, at.half + d) - at.level;
};

const flare = (s: number, side: number) => (side ? 0.5 : 1.0) * (1 - smooth(4, 11, s));

function profile(at: BankAt): Profile {
  const k = at.side === 'right' ? 1 : 0, shift = flare(at.s, k);
  const open = smooth(WEST + 1, WEST + 9, at.s) * smooth(EAST + 1, EAST + 8, at.len - at.s);
  const east = smooth(618, 626, at.x);
  const cap = k ? 0.32 : lerp(0.36, 0.6, Math.max(east, 1 - open));
  const w = k ? lerp(0.3, 1.7, open) : lerp(0.3, lerp(1.8, 0.9, east), open);
  const H = groundOver(at, shift + 0.4 + cap + w);
  const flush = k ? 0 : Math.max(smooth(STAIR_X - 8, STAIR_X - 3, at.x) * smooth(STAIR_X + 14, STAIR_X + 10, at.x), smooth(at.len - 18, at.len - 13, at.s));
  const drop = (k ? 0.8 : 0.12) * open * (1 - flush);
  let h = H - drop;
  if (drop > 0.08) h = Math.min(H, Math.round((h + at.level) / COURSE) * COURSE - at.level);
  const b = h * BATTER, c = b + cap, u = H - h, top = drop > 0.08 ? h : null;
  const shape: [number, number | null, boolean?][] = [[b, top, true], [c, top, false], [c + w * 0.3, top === null ? null : h + u * 0.22, false], [c + w * 0.6, top === null ? null : h + u * 0.58, false], [c + w * 0.85, top === null ? null : h + u * 0.88, false], [c + w, null, false]];
  return { edge: 'concrete', shift, shape, face: { layer: 'tinted', tint: k ? OLD : TAN }, top: CAP };
}

type P = number[];
const UP = [0, 1, 0];
const mixc = (a: number, b: number, t: number) => {
  t = clamp(t, 0, 1);
  const f = (s: number) => Math.round(lerp((a >> s) & 255, (b >> s) & 255, t)) << s;
  return f(16) | f(8) | f(0);
};
const uvOf = (q: P[], n: P) => q.map((p) => (Math.abs(n[1]) > 0.7 ? [p[0], p[2]] : [p[0] * n[2] - p[2] * n[0], p[1]]));
const face = (m: Kit | Sink['world']['g'], q: P[], n: P, shade?: (i: number) => void, ns?: P[]) => quad(m, q, n, uvOf(q, n), ns, shade);
const unit = (v: P) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const lift = (p: P, h: number): V3 => [p[0], p[1] + h, p[2]];

class Frame {
  x: number; z: number; dx: number; dz: number; r: Run;
  constructor(r: Run) {
    const a = r.secs[0].st, b = r.secs[r.secs.length - 1].st, l = Math.hypot(b.x - a.x, b.z - a.z);
    this.r = r; this.x = a.x; this.z = a.z; this.dx = (b.x - a.x) / l; this.dz = (b.z - a.z) / l;
  }
  at(s: number, o: number, y: number): V3 { return [this.x + this.dx * s - this.dz * o, y, this.z + this.dz * s + this.dx * o]; }
  xz(s: number, o: number): XZ { const p = this.at(s, o, 0); return [p[0], p[2]]; }
  dir(s: number, o: number, y = 0): V3 { return [this.dx * s - this.dz * o, y, this.dz * s + this.dx * o]; }
  box(k: Kit, s0: number, s1: number, o0: number, o1: number, y0: number, y1: number, r = 0, bottom = false) {
    k.block(this.at((s0 + s1) / 2, (o0 + o1) / 2, (y0 + y1) / 2), this.dir(1, 0), UP, this.dir(0, 1), Math.abs(s1 - s0) / 2, (y1 - y0) / 2, Math.abs(o1 - o0) / 2, r, bottom);
  }
  ring(s0: number, s1: number, o0: number, o1: number): XZ[] { return [this.xz(s0, o0), this.xz(s1, o0), this.xz(s1, o1), this.xz(s0, o1)]; }
}

function grid(nu: number, nv: number, f: (i: number, j: number) => P) {
  const pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
    pos.push(...f(i, j));
    if (i && j) { const a = (i - 1) * (nv + 1) + j - 1, b = a + nv + 1; idx.push(a, a + 1, b + 1, a, b + 1, b); }
  }
  return { pos, idx };
}

interface Masonry {
  u0: number; u1: number;
  at(u: number, y: number, out: number): P;
  lo(u: number): number; hi(u: number): number;
  n: P; t: P;
  level: number; tint: number; moss: number; seed: number;
  set: number;
}

function drip(M: Masonry, u: number, y: number) {
  const cell = 1.7, i0 = Math.floor(u / cell);
  let v = 0;
  for (let i = i0 - 1; i <= i0 + 1; i++) {
    const a = hash2(i, M.seed, 31);
    if (a < 0.4) continue;
    const at = (i + hash2(i, M.seed, 32)) * cell, w = 0.18 + hash2(i, M.seed, 33) * 0.3, len = 0.8 + hash2(i, M.seed, 34) * 1.8;
    const down = M.hi(clamp(u, M.u0, M.u1)) - y;
    v = Math.max(v, (1 - smooth(w * 0.3, w + 0.15, Math.abs(u - at))) * (1 - smooth(len * 0.3, len, down)) * (0.55 + a * 0.45));
  }
  return v;
}

function tone(M: Masonry, u: number, y: number, r = 0.5, fine = false): [number, number] {
  const h = y - M.level, patch = noise(u / 2.6, y / 1.3, M.seed), streak = noise(u / 1.1, 3.1, M.seed + 5) * 0.6 + noise(u / 4, 1.7, M.seed + 6) * 0.4;
  const wet = 1 - smooth(0.35, 0.9 + patch * 0.7, h);
  const moss = clamp(M.moss * (0.3 + patch * 1.2) * (1 - smooth(0.4, 2.8, h)) + (M.moss > 0.3 ? (patch - 0.5) * 1.4 : (patch - 0.62) * 1.2), 0, 0.8);
  let c = mixc(M.tint, MOSS, moss);
  c = mixc(c, DAMP, wet * 0.85);
  const run = Math.max(Math.max(0, streak - 0.5) * 1.2 * smooth(0.4, 2.2, h), fine ? drip(M, u, y) : 0);
  c = mixc(c, 0x5f5a4e, run * 0.7);
  const k = (0.96 + r * 0.08) * (1 - wet * 0.38) * (1 - run * 0.38) * (0.86 + noise(u / 9, y / 4, M.seed + 9) * 0.24);
  return [c, k];
}

function masonry(o: Sink, M: Masonry) {
  const span = M.u1 - M.u0;
  if (span < 0.05) return;
  const n = Math.max(1, Math.ceil(span / (o.lod ? 16 : 5)));
  const k = o.mid.paint('tinted', M.tint, 1, 0.45);
  const sh = (u: number, y: number, f: number) => { const [c, b] = tone(M, u, y); k.shade(c, b * f); };
  for (let i = 0; i < n; i++) {
    const a = lerp(M.u0, M.u1, i / n), b = lerp(M.u0, M.u1, (i + 1) / n);
    const la = M.lo(a), lb = M.lo(b), ha = M.hi(a), hb = M.hi(b);
    const back = o.near ? 0.7 : 1;
    const band = (y0: number, y1: number, f0: number, f1: number) => {
      const A0 = clamp(y0, la, ha), A1 = clamp(y1, la, ha), B0 = clamp(y0, lb, hb), B1 = clamp(y1, lb, hb);
      if (A1 - A0 < 0.005 && B1 - B0 < 0.005) return;
      const q = [M.at(a, A0, 0), M.at(b, B0, 0), M.at(b, B1, 0), M.at(a, A1, 0)], us = [a, b, b, a];
      face(k, q, M.n, (j) => sh(us[j], q[j][1], back * (j < 2 ? f0 : f1)));
    };
    const lo = Math.min(la, lb), hi = Math.max(ha, hb);
    if (o.lod || o.near) { band(lo, M.level + 0.9, 1, 1); band(M.level + 0.9, hi, 1, 1); }
    else for (let r = Math.floor(lo / COURSE); r * COURSE < hi; r++) band(r * COURSE, (r + 1) * COURSE, 0.78, 1.08);
  }
  if (!o.near) return;
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i <= 8; i++) { const u = lerp(M.u0, M.u1, i / 8); lo = Math.min(lo, M.lo(u)); hi = Math.max(hi, M.hi(u)); }
  const deep = 0.04 + M.set;
  for (let r = Math.floor(lo / COURSE); r * COURSE < hi; r++) {
    const off = (r & 1) * BLOCK / 2;
    for (let i = Math.floor((M.u0 - off) / BLOCK); i * BLOCK + off < M.u1; i++) {
      const a = Math.max(M.u0, i * BLOCK + off + 0.004), b = Math.min(M.u1, (i + 1) * BLOCK + off - 0.004);
      if (b - a < 0.04) continue;
      const m = (a + b) / 2, y0 = Math.max(r * COURSE, M.lo(m)), y1 = Math.min((r + 1) * COURSE, M.hi(a), M.hi(b));
      if (y1 - y0 < 0.03) continue;
      const h = hash2(i, r, M.seed), g = hash2(i, r, M.seed + 1), q = hash2(i, r, M.seed + 2), ym = (y0 + y1) / 2;
      const [c, br] = tone(M, m, ym, h, true), ca = tone(M, a, ym, h, true), cb = tone(M, b, ym, h, true);
      const p = M.at(m, y0, 0), f = o.fine(p[0], p[2]).paint('tinted', c, br, 0.55 + g * 0.3);
      f.u0 = g * 3; f.v0 = h * 3;
      const e = deep + g * 0.01, sp = lerp(a, b, 0.25 + q * 0.5), bulge = e + 0.006 + h * 0.01;
      const lean = (d: number, up = 0) => unit([M.n[0] + M.t[0] * d, up, M.n[2] + M.t[2] * d]);
      const jit = (n: number, d: number) => lean(d + (hash2(i * 4 + n, r, M.seed + 3) - 0.5) * 0.16, (hash2(i * 4 + n, r, M.seed + 4) - 0.5) * 0.16);
      const mid: [number, number] = [c, br];
      const half = (l: [number, number], rr: [number, number]) => (j: number) => { const t = j % 3 ? rr : l; f.shade(t[0], t[1] * (j < 2 ? 0.8 : 1.04)); };
      const A0 = M.at(a, y0, e), C0 = M.at(sp, y0, bulge), B0 = M.at(b, y0, e), A1 = M.at(a, y1, e), C1 = M.at(sp, y1, bulge - 0.006), B1 = M.at(b, y1, e);
      quad(f, [A0, C0, C1, A1], lean(-0.1), [[a, y0], [sp, y0], [sp, y1], [a, y1]], [jit(0, -0.1), jit(1, -0.1), jit(2, -0.1), jit(3, -0.1)], half(ca, mid));
      quad(f, [C0, B0, B1, C1], lean(0.1), [[sp, y0], [b, y0], [b, y1], [sp, y1]], [jit(1, 0.1), jit(5, 0.1), jit(6, 0.1), jit(2, 0.1)], half(mid, cb));
      f.shade(c, br * 1.08);
      quad(f, [A1, B1, M.at(b, y1, -0.01), M.at(a, y1, -0.01)], UP, [[a, 0], [b, 0], [b, 0.08], [a, 0.08]]);
      f.u0 = f.v0 = 0;
    }
  }
}

function pipeRail(o: Sink, line: V3[], f: Finish = PIPE, h = 1.07) {
  if (line.length < 2) return;
  const k = paint(o.mid, f), seg = o.lod ? 0 : 8;
  const bar = (a: P, b: P, r: number) => (seg ? k.tube(a, b, r, seg) : k.strut(a, b, r * 2, r * 2));
  const posts = spaced(line, o.lod ? 6 : 1.8);
  for (const p of posts) {
    bar(lift(p, -0.1), lift(p, h), 0.028);
    if (o.near) { const q = paint(o.fine(p[0], p[2]), f, 0.9); q.box(p[0], p[1] - 0.02, p[2], 0.14, 0.035, 0.14); q.cyl(p[0], p[1] + h - 0.03, p[2], 0.036, 0.02, 0.065, 8); }
  }
  for (const y of o.lod ? [h] : [h, h * 0.52]) for (let i = 0; i + 1 < line.length; i++) bar(lift(line[i], y), lift(line[i + 1], y), y === h ? 0.03 : 0.024);
}

interface Bar { s0: number; s1: number; side: number; w: number; h: number; seed: number; weed: number }
const BARS: Bar[] = [
  { s0: 3.2, s1: 22, side: 1, w: 4.6, h: 0.24, seed: 3, weed: 0.55 },
  { s0: 16, s1: 34, side: -1, w: 4.3, h: 0.26, seed: 7, weed: 0.4 },
  { s0: 28, s1: 40, side: 1, w: 3.4, h: 0.22, seed: 11, weed: 0.38 },
];
const swell = (t: number) => Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(clamp(t, 0, 1), 0.8))), 0.6);
const barW = (B: Bar, t: number) => B.w * swell(t) * (0.75 + 0.4 * noise(t * 4, B.seed, 2) + 0.15 * noise(t * 13, B.seed, 3));
const barH = (B: Bar, t: number, v: number) => {
  const along = swell(t);
  return lerp(-0.1, B.h * (0.85 + 0.3 * noise(t * 7, v * 2, B.seed)), Math.pow(clamp(1 - v * v, 0, 1), 1.2) * Math.min(1, along * 1.5)) - 0.3 * smooth(0.88, 1, v);
};

function build(c: Creek) {
  if (c.mode !== 'lowered') return;
  const r = c.run, F = new Frame(r), L = r.len, A = WEST, Z = L - EAST;
  const sec = (s: number) => r.section(s);
  const sg = (k: number) => (k ? 1 : -1);
  const W = (q: Section, k: number, o: number, y: number) => F.at(q.s, sg(k) * o, y);
  const clear = (x: number, z: number, pad: number) => !c.onWay(x, z, pad) && !c.M.F.inBuilding(x, z, pad + 0.4) && c.M.zones.at(x, z)?.a.kind !== 'parking';
  const trunks = (c.M.input.props ?? []).filter((p) => p?.at && p.kind === 'tree' && c.owns(p.at[0], p.at[1], 8)).map((p) => p.at as XZ);

  c.clipWalls(3, () => true);
  c.clearPlants(F.ring(0, L, -7.5, 6.6));

  const t2 = r.sAt('x', STAIR_X - 0.75), t1 = t2 + 1.5, inner = 3.0, cheek = 3.75, outer = 5.0;
  const capAt = (s: number) => sec(s).halves[0].y[3];
  const y1 = capAt(t2), y0 = r.water(t1 + 5.5) - WADE, t0 = t1 + (y1 - y0) / 0.58, tf = t0 + 1.5, yb = capAt(tf);
  const sy = (s: number) => lerp(y0, y1, clamp((t0 - s) / (t0 - t1), 0, 1));
  {
    const cuts = [t2, t1, t0, tf], fl = grid(3, 1, (i, j) => F.at(cuts[i], -(j ? outer : inner - 0.3), sy(cuts[i])));
    c.reshape({ ring: F.ring(t2, tf, -outer, -(inner - 0.3)), ...fl, finish: null, edge: null, trees: false, key: 'concrete' });
  }
  {
    const m = F.at((t2 + t0) / 2, -(inner + cheek) / 2, 0);
    c.box(m[0], y0 - 0.3, m[2], t0 - t2, y1 - y0 + 0.3, cheek - inner, Math.atan2(-F.dz, F.dx));
    const top = grid(1, 1, (i, j) => F.at(i ? t0 : t2, -(j ? cheek : inner), y1));
    c.mesh(top.pos, top.idx);
  }
  const backRail = [F.at(t1 + 0.3, -(outer + 0.15), capAt(t1 + 0.3)), F.at(tf + 0.15, -(outer + 0.15), yb), F.at(tf + 0.15, -(inner + 0.55), yb)];
  c.wall(backRail, 1.07, 0.12, 'railing');
  {
    const m = F.at(t1, -inner, 0), lv = r.water(t0);
    c.draw(m[0], m[2], (o) => {
      const n = o.lod ? 5 : Math.round((y1 - y0) / 0.18), k = paint(o.mid, { layer: 'concrete', k: 0.9, wear: 0.6 });
      const tread = (a: number, b: number, y: number, w0 = cheek, w = outer) => face(k, [F.at(a, -w0, y), F.at(b, -w0, y), F.at(b, -w, y), F.at(a, -w, y)], UP);
      tread(t0, tf, y0, inner);
      for (let i = 0; i < n; i++) {
        const a = lerp(t0, t1, i / n), b = lerp(t0, t1, (i + 1) / n), y = sy((a + b) / 2), prev = i ? sy(lerp(t0, t1, (i - 0.5) / n)) : y0;
        k.shade(0xffffff, 0.9 + hash2(i, 4) * 0.08);
        tread(a, b, y);
        k.shade(0xffffff, 0.75);
        face(k, [F.at(a, -cheek, prev), F.at(a, -outer, prev), F.at(a, -outer, y), F.at(a, -cheek, y)], F.dir(1, 0));
      }
      k.shade(0xffffff, 0.95);
      tread(t1, t2 - 0.15, y1 + 0.005, cheek, outer + 0.15);
      face(k, [F.at(t1, -cheek, y1 - 0.2), F.at(t1, -outer, y1 - 0.2), F.at(t1, -outer, y1), F.at(t1, -cheek, y1)], F.dir(1, 0));
      const base = { level: lv, tint: TAN, moss: 0.14, set: 0.005 };
      const front = (y: number) => { const h = sec(t1).halves[0]; return h.o[SHORE] + Math.max(0, y - h.y[SHORE]) * ((h.o[3] - h.o[SHORE]) / (h.y[3] - h.y[SHORE])); };
      masonry(o, { ...base, set: COURSE * BATTER, u0: t2, u1: t0, at: (u, y, out) => F.at(u, -front(y) + out, y), lo: () => lv - 0.3, hi: capAt, n: F.dir(0, 1), t: F.dir(1, 0), seed: 5 });
      masonry(o, { ...base, u0: inner, u1: cheek, at: (u, y, out) => F.at(t0 + out, -Math.max(u, front(y)), y), lo: () => lv - 0.6, hi: () => capAt(t0), n: F.dir(1, 0), t: F.dir(0, -1), seed: 24 });
      masonry(o, { ...base, u0: t1, u1: t0, at: (u, y, out) => F.at(u, -cheek - out, y), lo: (u) => Math.min(capAt(u), sy(u) - 0.15), hi: capAt, n: F.dir(0, -1), t: F.dir(1, 0), seed: 27 });
      masonry(o, { ...base, u0: t1, u1: tf, at: (u, y, out) => F.at(u, -outer + out, y), lo: (u) => sy(u) - 0.15, hi: capAt, n: F.dir(0, 1), t: F.dir(1, 0), seed: 22 });
      masonry(o, { ...base, u0: inner, u1: outer, at: (u, y, out) => F.at(tf - out, -Math.max(u, front(y)), y), lo: () => lv - 0.3, hi: () => yb, n: F.dir(-1, 0), t: F.dir(0, -1), seed: 23 });
      const cp = paint(o.mid, CAP);
      const cope = (a: number, b: number, w0: number, w1: number, up: number) => {
        const P4 = (s: number, w: number, d: number) => F.at(s, -w, capAt(s) + up + d);
        const q = [P4(a, w0, 0), P4(b, w0, 0), P4(b, w1, 0), P4(a, w1, 0)];
        face(cp, q, UP);
        [F.dir(0, 1), F.dir(1, 0), F.dir(0, -1), F.dir(-1, 0)].forEach((n, i) => { const u = q[i], v = q[(i + 1) % 4]; face(cp, [lift(u, -0.14), lift(v, -0.14), v, u], n); });
      };
      cope(t2, t0 + 0.06, front(y1) - 0.07, cheek + 0.06, 0.01);
      cope(t1, tf + 0.3, outer - 0.07, outer + 0.3, 0.02);
      cope(tf - 0.07, tf + 0.3, front(yb) - 0.07, outer - 0.07, 0.015);
      pipeRail(o, backRail, GALV);
    });
  }

  const spans: [number, number, number, boolean][] = [];
  for (const [k, a, b, notch] of [[0, A, t2, false], [0, t2, tf, true], [0, tf, Z, false], [1, A, Z, false]] as [number, number, number, boolean][]) {
    const ps = r.stations(a, b, 16);
    for (let i = 0; i + 1 < ps.length; i++) spans.push([k, ps[i], ps[i + 1], notch]);
  }
  for (const [k, s0, s1, notch] of spans) {
    const m = F.at((s0 + s1) / 2, 0, 0);
    c.draw(m[0], m[2], (o) => {
      const ss = r.stations(s0, s1, o.lod ? 16 : 2), Q = ss.map(sec);
      {
        const g = sg(k), lv = Q[0].level;
        const onWall = (u: number, y: number, out: number) => { const h = sec(u).halves[k]; return F.at(u, g * (h.o[SHORE] + Math.max(0, y - h.y[SHORE]) * ((h.o[3] - h.o[SHORE]) / (h.y[3] - h.y[SHORE])) - out), y); };
        if (!notch) masonry(o, {
          u0: s0, u1: s1, at: onWall, lo: () => lv - 0.3, hi: (u) => sec(u).halves[k].y[3], n: F.dir(0, -g), t: F.dir(1, 0),
          level: lv, tint: k ? OLD : TAN, moss: k ? 0.55 : 0.14, seed: 5 + k, set: COURSE * BATTER,
        });
        for (let i = 0; i + 1 < Q.length; i++) {
          const a = Q[i], b = Q[i + 1], ha = a.halves[k], hb = b.halves[k];
          if (notch) {
            const e = outer - 0.05;
            face(surface(o, GRASS, m[0], m[2]), [W(a, k, e, heightOn(ha, e)), W(b, k, e, heightOn(hb, e)), W(b, k, hb.o[RIM], hb.y[RIM]), W(a, k, ha.o[RIM], ha.y[RIM])], UP);
            const lip = (q: Section, d: number, up: number) => { const p = W(q, k, q.halves[k].o[RIM] + d, 0); p[1] = d ? c.grade(p[0], p[2]) + up : q.halves[k].y[RIM]; return p; };
            const lm = surface(o, GRASS, m[0], m[2]);
            face(lm, [lip(a, 0, 0), lip(b, 0, 0), lip(b, 0.35, 0.03), lip(a, 0.35, 0.03)], UP);
            face(lm, [lip(a, 0.35, 0.03), lip(b, 0.35, 0.03), lip(b, 0.7, -0.06), lip(a, 0.7, -0.06)], UP);
            continue;
          }
          const cp = paint(o.mid, k ? CAP_OLD : CAP), ov = o.lod ? 0 : 0.07;
          const fa = W(a, k, ha.o[3] - ov, ha.y[3]), fb = W(b, k, hb.o[3] - ov, hb.y[3]);
          face(cp, [fa, fb, W(b, k, hb.o[4], hb.y[4]), W(a, k, ha.o[4], ha.y[4])], UP);
          if (ov) {
            face(cp, [lift(fa, -0.1), lift(fb, -0.1), fb, fa], F.dir(0, -g));
            cp.shade(k ? CAP_OLD.tint! : CAP.tint!, 0.6);
            face(cp, [lift(fa, -0.1), lift(fb, -0.1), W(b, k, hb.o[3] + 0.02, hb.y[3] - 0.1), W(a, k, ha.o[3] + 0.02, ha.y[3] - 0.1)], [0, -1, 0]);
          }
          if (o.near) {
            for (let j = Math.ceil(a.s / 1.2) * 1.2; j < b.s; j += 1.2) {
              const h = sec(j).halves[k], p = F.at(j, g * h.o[3], h.y[3] + 0.004), f = o.fine(p[0], p[2]).paint('tinted', 0x4a463e, 0.8, 0);
              face(f, [p, F.at(j + 0.018, g * h.o[3], p[1]), F.at(j + 0.018, g * h.o[4], p[1]), F.at(j, g * h.o[4], p[1])], UP);
            }
          }
          const fin = k || (b.s > t2 - 4 && a.s < tf + 3) || b.s > Z - 9 ? GRASS : SOIL;
          const rows = o.lod ? [4, RIM] : [4, 5, 6, 7, RIM];
          const nrm = (q: Section, j: number) => { const h = q.halves[k], j0 = Math.max(4, j - 1), j1 = Math.min(RIM, j + 1); return j === RIM ? UP : unit(F.dir(0, -g * (h.y[j1] - h.y[j0]), h.o[j1] - h.o[j0])); };
          const p0 = W(a, k, ha.o[4], 0), gm = surface(o, fin, p0[0], p0[2]);
          for (let j = 0; j + 1 < rows.length; j++) {
            const u = rows[j], v = rows[j + 1];
            face(gm, [W(a, k, ha.o[u], ha.y[u]), W(b, k, hb.o[u], hb.y[u]), W(b, k, hb.o[v], hb.y[v]), W(a, k, ha.o[v], ha.y[v])], UP, undefined, [nrm(a, u), nrm(b, u), nrm(b, v), nrm(a, v)]);
          }
          const lip = (q: Section, d: number, up: number) => { const p = W(q, k, q.halves[k].o[RIM] + d, 0); p[1] = d ? c.grade(p[0], p[2]) + up : q.halves[k].y[RIM]; return p; };
          const lm = surface(o, GRASS, p0[0], p0[2]);
          face(lm, [lip(a, 0, 0), lip(b, 0, 0), lip(b, 0.35, 0.03), lip(a, 0.35, 0.03)], UP);
          face(lm, [lip(a, 0.35, 0.03), lip(b, 0.35, 0.03), lip(b, 0.7, -0.06), lip(a, 0.7, -0.06)], UP);
        }
        if (o.near && !notch) for (let s = Math.ceil(s0 / 9) * 9 + 1.3; s < s1; s += 9) {
          const y = lv + 0.7, p = onWall(s, y, 0.1), q = onWall(s, y, -0.02), f = o.fine(p[0], p[2]);
          f.paint('matte', 0x6d6a62, 0.9, 0.5).tube(q, p, 0.055, 10);
          f.paint('matte', 0x121210, 0.6, 0);
          const e = onWall(s, y, 0.103);
          f.tube(onWall(s, y, 0.09), e, 0.045, 10, 0.001);
        }
      }
    });
  }
  c.along((o, s0, s1) => {
    const k = o.flat.paint('tinted', 0x4e4c40, 0.7, 0.3), Q = r.stations(s0, s1, 8).map(sec);
    for (let i = 0; i + 1 < Q.length; i++) { const a = Q[i], b = Q[i + 1], y = a.level - 0.6; face(k, [W(a, 0, a.halves[0].o[SHORE] + 0.1, y), W(b, 0, b.halves[0].o[SHORE] + 0.1, y), W(b, 1, b.halves[1].o[SHORE] + 0.1, y), W(a, 1, a.halves[1].o[SHORE] + 0.1, y)], UP); }
  }, { piece: 44 });

  const plants: (Partial<Copy> & { kind: Copy['kind']; x: number; z: number; scale?: number })[] = [];
  const R = c.rng('plants'), dens = clamp(c.scale, 0.5, 1.2);
  const weed = (p: P, size: number) => {
    const pick = R(), kind: Copy['kind'] = pick < 0.45 ? 'fern' : pick < 0.6 ? 'viburnum' : 'reed';
    const sc = size * (kind === 'viburnum' ? 0.24 + R() * 0.1 : kind === 'fern' ? 0.45 + R() * 0.25 : 0.28 + R() * 0.14), low = kind === 'viburnum' ? 0.75 : 1;
    plants.push({ kind, x: p[0], y: p[1] - 0.06, z: p[2], sx: sc * 1.3, sy: sc * low, sz: sc * 1.3 });
  };
  const barAt = (B: Bar, t: number, v: number): V3 => {
    const s = lerp(B.s0, B.s1, t), q = sec(s), shore = q.halves[B.side > 0 ? 1 : 0].o[SHORE] + 0.08;
    return F.at(s, B.side * (shore - v * Math.max(0.05, barW(B, t))), q.level + barH(B, t, v));
  };
  for (const B of BARS) {
    footingOver(c, 24, 7, (t, v) => barAt(B, t, v));
    const m = barAt(B, 0.5, 0.4);
    c.draw(m[0], m[2], (o) => {
      const nu = o.lod ? 5 : 24, nv = o.lod ? 2 : 7, lv = r.water((B.s0 + B.s1) / 2);
      const k = o.flat.paint('ballast', 0xe8dcc8, 1, 0.1);
      const nrm = (t: number, v: number) => { const a = barAt(B, t, Math.max(0, v - 0.1)), b = barAt(B, t, Math.min(1, v + 0.1)); return unit([b[0] - a[0], 0, b[2] - a[2]].map((d, i) => (i === 1 ? 1 : d * (a[1] - b[1]) * 2))); };
      for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
        const tv = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([a, b]) => [a / nu, b / nv]), q = tv.map(([t, v]) => barAt(B, t, v));
        quad(k, q, UP, q.map((p) => [p[0] * 1.8, p[2] * 1.8]), tv.map(([t, v]) => nrm(t, v)), (n) => { const h = q[n][1] - lv, g = smooth(0.08, 0.2, h) * smooth(B.weed - 0.15, B.weed + 0.25, noise(q[n][0] / 3, q[n][2] / 3, B.seed)) * 0.8; k.shade(mixc(0xf2e2c8, 0x8a8c60, g), lerp(0.7, 1.6, smooth(-0.04, 0.1, h)) * (1 - 0.3 * g)); });
      }
      if (o.near) for (let i = 0; i < 160; i++) {
        const t = 0.04 + hash2(i, B.seed, 1) * 0.92, v = 0.15 + hash2(i, B.seed, 2) * 0.72, p = barAt(B, t, v), rad = 0.04 + hash2(i, B.seed, 3) ** 2 * 0.1;
        const f = o.fine(p[0], p[2]).paint('tinted', mixc(0x8a8072, 0xb0a694, hash2(i, B.seed, 4)), 1.0, 0.3), a0 = i * 2.4;
        const ring = [0, 1, 2, 3, 4].map((n) => [p[0] + Math.cos(a0 + n * 1.2566) * rad * 1.3, p[1] - rad * 0.2, p[2] + Math.sin(a0 + n * 1.2566) * rad]);
        const top = [p[0] + rad * 0.2, p[1] + rad * 0.35, p[2]];
        for (let n = 0; n < 5; n++) f.tri(ring[n], ring[(n + 1) % 5], top, UP);
      }
    });
    for (let i = 0; i < 110 * dens; i++) {
      const t = 0.08 + R() * 0.84, v = 0.08 + R() * 0.55, p = barAt(B, t, v), mass = noise(p[0] / 3, p[2] / 3, B.seed), keep = R();
      if (p[1] < r.water(lerp(B.s0, B.s1, t)) + 0.08 || keep > smooth(B.weed - 0.15, B.weed + 0.25, mass) * 0.85 + 0.05) continue;
      weed(p, 0.75 + Math.max(0, mass - B.weed) * 1.5);
    }
  }

  const deckOf = (end: 0 | 1, far: number) => {
    const qe = r.secs[end ? r.secs.length - 1 : 0], sF = end ? Z : A, sE = end ? L : 0, into = end ? -1 : 1;
    const qf = sec(sF), lv = qe.level;
    const oN = Math.max(qe.halves[0].o[RIM], qf.halves[0].o[RIM]) + 0.02, oS = Math.max(qe.halves[1].o[RIM], qf.halves[1].o[RIM]) + 0.02;
    const gE = (o: number) => c.grade(...F.xz(sE - into * 0.4, o));
    const top = Math.max(gE(0), qf.halves[0].y[RIM], qf.halves[1].y[RIM]) + 0.03, D = Math.abs(sF - sE);
    r.ownEnd(end);
    let reach = 0.5;
    while (reach < 6 && !c.onWay(...F.xz(sE - into * reach, 0), 0)) reach += 0.05;
    const back = D + reach + 0.08;
    const yAt = (d: number, w: number) => {
      const g = c.grade(...F.xz(sF - into * d, w)) + 0.03;
      return lerp(top, g, smooth(0, D + 0.4, d));
    };
    const d = grid(4, 6, (i, j) => { const w = lerp(-oN, oS, j / 6), u = (back * i) / 4; return F.at(sF - into * u, w, yAt(u, w)); });
    c.mesh(d.pos, d.idx);
    c.clearGrass(F.ring(sF, sF - into * back, -oN, oS));
    return { sF, sE, into, qf, lv, oN, oS, top, D, far, back, yAt };
  };
  type Deck = ReturnType<typeof deckOf>;
  const behind = (E: Deck, d: number, o: number, y: number) => F.at(E.sF - E.into * d, o, y);
  const deckTop = (o: Sink, E: Deck) => {
    const m = behind(E, 1, 0, 0), k = surface(o, PAVE, m[0], m[2]), s = (d: number, w: number) => behind(E, d, w, E.yAt(d, w));
    const nu = o.lod ? 1 : 4, nv = o.lod ? 2 : 6;
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const a = lerp(-E.oN, E.oS, j / nv), b = lerp(-E.oN, E.oS, (j + 1) / nv), u = (E.back * i) / nu, v = (E.back * (i + 1)) / nu;
      face(k, [s(u, a), s(v, a), s(v, b), s(u, b)], UP);
    }
    const e = paint(o.mid, CAST, 0.9);
    for (const [w, g] of [[-E.oN, -1], [E.oS, 1]]) for (let i = 0; i < nu; i++) {
      const a = s((E.back * i) / nu, w), b = s((E.back * (i + 1)) / nu, w);
      face(e, [lift(a, -0.5), lift(b, -0.5), b, a], F.dir(0, g));
    }
  };
  const solid = (E: Deck, d0: number, d1: number, o0: number, o1: number, ya: number, yb: number, kind = 'wall') => {
    const m = behind(E, (d0 + d1) / 2, (o0 + o1) / 2, 0);
    c.box(m[0], ya, m[2], Math.abs(d1 - d0), yb - ya, Math.abs(o1 - o0), Math.atan2(-F.dz, F.dx), kind);
  };
  const gloom = (d: number) => 0.45 * Math.exp(-d / 1.4);
  const dim = (n: P, d: number) => unit([lerp(n[0], 0, smooth(1, 5, d)), lerp(n[1], -1, smooth(1, 5, d)), lerp(n[2], 0, smooth(1, 5, d))]);
  const DOWN = [[0, -1, 0], [0, -1, 0], [0, -1, 0], [0, -1, 0]];
  const rings = (o: Sink, E: Deck) => (o.lod ? [0, 5, E.far] : [0, 1, 2.5, 5, 8, E.far]);
  const tunnelEnd = (o: Sink, E: Deck, w0: number, w1: number, roof: number) => {
    const k = o.flat.paint('tinted', 0x000000, 0, 0), y = E.lv - 0.6;
    face(k, [behind(E, E.D - 0.2, w0, y), behind(E, E.D - 0.2, w1, y), behind(E, E.far, w1, y), behind(E, E.far, w0, y)], UP);
    face(k, [behind(E, E.far, w0, E.lv - 0.8), behind(E, E.far, w1, E.lv - 0.8), behind(E, E.far, w1, roof + 0.1), behind(E, E.far, w0, roof + 0.1)], F.dir(E.into, 0), undefined, DOWN);
    if (o.lod) return;
    const sh = paint(o.big, CAST, 0.1), a = E.sF - E.into * 0.05, b = E.sF - E.into * (E.far + 0.3);
    F.box(sh, a, b, w0 - 0.6, w1 + 0.6, roof + 0.05, roof + 0.2, 0, true);
    for (const [u, v] of [[w0 - 0.6, w0 - 0.1], [w1 + 0.1, w1 + 0.6]]) F.box(sh, a, b, u, v, E.lv - 0.8, roof + 0.1);
    F.box(sh, b, b - E.into * 0.4, w0 - 0.6, w1 + 0.6, E.lv - 0.8, roof + 0.1);
  };
  const worn = (w: number, y: number, seed: number) => 0.78 + 0.3 * (noise(w / 1.3, y / 2.5, seed) * 0.6 + noise(w / 4, y / 3, seed + 1) * 0.4);

  {
    const E = deckOf(0, WEST + DEEP), mid = (E.qf.halves[1].o[SHORE] - E.qf.halves[0].o[SHORE]) / 2, hw = 2.6, spring = E.lv + 1.8, crown = Math.min(E.lv + 2.6, E.top - 0.55);
    const arc = (w: number) => Math.sqrt(Math.max(0, 1 - (w / hw) ** 2));
    const arch = (w: number) => spring + (crown - spring) * arc(w);
    const lo = E.lv - 0.8, par = 0.35;
    solid(E, 0, E.D, -E.oN, mid - hw, lo, E.top - 0.3); solid(E, 0, E.D, mid + hw, E.oS, lo, E.top - 0.3);
    solid(E, 0, 0.4, -E.oN, E.oS, E.top - 0.1, E.top + 1.1);
    const m = behind(E, 1, 0, 0);
    c.draw(m[0], m[2], (o) => {
      deckTop(o, E);
      const n = o.lod ? 6 : 18, N = F.dir(1, 0), k = paint(o.big, CAST);
      const ws = Array.from({ length: n + 1 }, (_, i) => -hw * Math.cos((Math.PI * i) / n));
      const B = (d: number, w: number, y: number) => behind(E, d, mid + w, y), G = (d: number, w: number, y: number) => behind(E, d, w, y);
      const wl = mid - hw, wr = mid + hw;
      const cast = (w: number, y: number) => { const wet = 1 - smooth(0, 1.1, y - E.lv); k.shade(mixc(CAST.tint!, DAMP, wet * 0.8), worn(w, y, 3) * (1 - wet * 0.3)); };
      const panel = (a: number, b: number, ya: number, yb: number) => {
        const q = [G(0, a, ya), G(0, b, yb), G(0, b, E.top), G(0, a, E.top)];
        face(k, q, N, (i) => cast(i % 3 ? b : a, q[i][1]));
      };
      for (const [a, b] of [[-E.oN, wl], [wr, E.oS]]) {
        const m = o.lod ? 1 : 4;
        for (let i = 0; i < m; i++) {
          const u = lerp(a, b, i / m), v = lerp(a, b, (i + 1) / m), q = [G(0, u, lo), G(0, v, lo), G(0, v, E.lv + 1.1), G(0, u, E.lv + 1.1)];
          face(k, q, N, (j) => cast(j % 3 ? v : u, q[j][1]));
          panel(u, v, E.lv + 1.1, E.lv + 1.1);
        }
      }
      for (let i = 0; i < n; i++) panel(mid + ws[i], mid + ws[i + 1], arch(ws[i]), arch(ws[i + 1]));
      const f = paint(o.flat, CAST), ds = rings(o, E);
      const prof = [[-hw, lo], ...ws.map((w) => [w, arch(w)]), [hw, lo]];
      const inn = (p: number[]) => unit(F.dir(0, -p[0] / hw, p[1] <= spring ? 0 : -((p[1] - spring) / (crown - spring)) * 1.5 - 0.2));
      for (let j = 0; j + 1 < ds.length; j++) for (let i = 0; i + 1 < prof.length; i++) {
        const [a, b] = [prof[i], prof[i + 1]], na = inn(a), nb = inn(b);
        face(f, [B(ds[j], a[0], a[1]), B(ds[j], b[0], b[1]), B(ds[j + 1], b[0], b[1]), B(ds[j + 1], a[0], a[1])], na, (q) => f.shade(CAST.tint!, gloom(ds[q < 2 ? j : j + 1])), [dim(na, ds[j]), dim(nb, ds[j]), dim(nb, ds[j + 1]), dim(na, ds[j + 1])]);
      }
      tunnelEnd(o, E, wl, wr, crown);
      F.box(paint(o.mid, CAST, 1.0), E.sF - 0.35, E.sF + 0.005, -E.oN, E.oS, E.top - 0.05, E.top + par);
      pipeRail(o, [G(0.17, -E.oN + 0.2, E.top + par), G(0.17, E.oS - 0.2, E.top + par)], FINISH.steel, 0.7);
    });
  }

  {
    const E = deckOf(1, EAST + DEEP), under = E.top - 0.65, lo = E.lv - 0.8, wN = E.qf.halves[0].o[SHORE], wS = E.qf.halves[1].o[SHORE];
    solid(E, 0, E.D, -E.oN, E.oS, under, E.top - 0.3);
    solid(E, 0, E.D, -E.oN, -wN, lo, under); solid(E, 0, E.D, wS, E.oS, lo, under);
    const line = [behind(E, 0.2, -E.oN + 0.05, E.top), behind(E, 0.2, E.oS - 0.05, E.top)];
    c.wall(line, 1.07, 0.15, 'railing');
    const m = behind(E, 1, 0, 0);
    c.draw(m[0], m[2], (o) => {
      deckTop(o, E);
      const N = F.dir(-1, 0), k = paint(o.big, CAST, 1.0), B = (d: number, w: number, y: number) => behind(E, d, w, y), ds = rings(o, E);
      const np = o.lod ? 1 : 12;
      for (let i = 0; i < np; i++) {
        const u = lerp(-E.oN, E.oS, i / np), v = lerp(-E.oN, E.oS, (i + 1) / np);
        face(k, [B(0, u, under), B(0, v, under), B(0, v, E.top), B(0, u, E.top)], N, (j) => k.shade(CAST.tint!, worn(j % 3 ? v : u, j < 2 ? under : E.top, 8) * (j < 2 ? 0.85 : 1.05)));
      }
      k.shade(CAST.tint!, 0.95);
      for (const [a, b] of [[-E.oN, -wN + 0.05], [wS - 0.05, E.oS]]) face(k, [B(0.01, a, lo), B(0.01, b, lo), B(0.01, b, under), B(0.01, a, under)], N);
      const f = paint(o.flat, CAST);
      for (let j = 0; j + 1 < ds.length; j++) face(f, [B(ds[j], -wN, under), B(ds[j], wS, under), B(ds[j + 1], wS, under), B(ds[j + 1], -wN, under)], [0, -1, 0], (i) => f.shade(CAST.tint!, gloom(ds[i < 2 ? j : j + 1]) * 0.8));
      tunnelEnd(o, E, -wN, wS, under);
      const rust = o.flat.paint('rust', 0xffffff, 1, 0.7), pitch = 0.8, cells = o.lod ? 0 : 10, end = cells * pitch;
      for (const [w, g] of [[-wN, 1], [wS, -1]] as const) {
        const prof: number[][] = [];
        for (let i = 0; i < cells; i++) { const d = i * pitch; prof.push([d, 0.02], [d + pitch * 0.3, 0.02], [d + pitch * 0.5, 0.22], [d + pitch * 0.8, 0.22]); }
        prof.push([end, 0.02], ...ds.filter((d) => d > end + 0.1).map((d) => [d, 0.02]));
        for (let i = 0; i + 1 < prof.length; i++) {
          const [a, b] = [prof[i], prof[i + 1]], n = unit(F.dir(E.into * (b[1] - a[1]), g * (b[0] - a[0])));
          const v = (0.7 + hash2(i >> 2, g + 2, 5) * 0.6) * (i % 2 ? 0.75 : 1) * (i % 4 === 0 ? 0.8 : 1);
          const ys = o.lod ? [lo, under] : [lo, E.lv + 0.7, under];
          const wa = w + g * a[1], wb = w + g * b[1];
          for (let j = 0; j + 1 < ys.length; j++) face(rust, [B(a[0], wa, ys[j]), B(b[0], wb, ys[j]), B(b[0], wb, ys[j + 1]), B(a[0], wa, ys[j + 1])], n, (q) => {
            const d = (q % 3 ? b : a)[0], wet = j === 0 && q < 2 ? 0.5 : 1;
            rust.shade(0xffffff, 1.4 * Math.exp(-d / 2.2) * v * wet);
          }, [dim(n, a[0]), dim(n, b[0]), dim(n, b[0]), dim(n, a[0])]);
        }
      }
      pipeRail(o, line, GALV);
    });
  }

  const gs0 = Z - 7.5, gs1 = Z - 2.4;
  {
    const s = Z - 1.2, q = sec(s), h = q.halves[0], w = -h.o[3], y = h.y[3], yaw = Math.atan2(-F.dz, F.dx);
    const ledge = Math.round((sec(gs1).halves[0].y[3] + 0.35) / COURSE) * COURSE, f0 = sec(gs0).halves[0].o[3] + 0.12, f1 = f0 + 0.75;
    const lm = F.at((gs0 + gs1) / 2, -(f0 + f1) / 2, 0), foot = Math.min(sec(gs0).halves[0].y[3], sec(gs1).halves[0].y[3]) - 0.15;
    c.box(lm[0], foot, lm[2], gs1 - gs0, ledge - foot, f1 - f0, yaw);
    const lt = grid(1, 1, (i, j) => F.at(i ? gs1 : gs0, -(j ? f1 : f0), ledge));
    c.mesh(lt.pos, lt.idx);
    const cab = { s0: gs1 - 1.9, s1: gs1 - 1.15, o0: -(f1 - 0.08), o1: -(f0 + 0.1) }, tall = ledge + 2.0;
    const cm = F.at((cab.s0 + cab.s1) / 2, (cab.o0 + cab.o1) / 2, 0);
    c.box(cm[0], ledge, cm[2], cab.s1 - cab.s0, 2.0, cab.o1 - cab.o0, yaw, 'infra');
    const pw = w - 0.3, post = F.at(s, pw, y);
    c.post(post[0], y, post[2], 0.12, 1.9);
    c.draw(post[0], post[2], (o) => {
      const base = { level: q.level, tint: TAN, moss: 0.05, set: 0.02, lo: () => foot, hi: () => ledge - 0.08 };
      masonry(o, { ...base, u0: gs0, u1: gs1, at: (u, yy, out) => F.at(u, -f0 + out * 0.6, yy), n: F.dir(0, 1), t: F.dir(1, 0), seed: 41 });
      masonry(o, { ...base, u0: gs0, u1: gs1, at: (u, yy, out) => F.at(u, -f1 - out * 0.6, yy), n: F.dir(0, -1), t: F.dir(1, 0), seed: 42 });
      for (const [u, g] of [[gs0, -1], [gs1, 1]]) masonry(o, { ...base, u0: f0, u1: f1, at: (v, yy, out) => F.at(u + g * out * 0.6, -v, yy), n: F.dir(g, 0), t: F.dir(0, -1), seed: 43 });
      F.box(paint(o.mid, CAP), gs0 - 0.06, gs1 + 0.06, -(f1 + 0.06), -(f0 - 0.06), ledge - 0.09, ledge);
      const k = paint(o.mid, { layer: 'steel', tint: 0xaeb2b2, k: 1.05, wear: 0.25 }), bv = o.lod ? 0 : 0.012;
      F.box(k, cab.s0, cab.s1, cab.o0, cab.o1, ledge, tall, bv);
      F.box(k, cab.s0 - 0.02, cab.s1 + 0.02, cab.o0 - 0.02, cab.o1 + 0.03, tall, tall + 0.04, 0, true);
      paint(k, { layer: 'painted', tint: 0xa4a8a6, k: 1, wear: 0.3 });
      F.box(k, s - 0.05, s + 0.05, pw - 0.05, pw + 0.05, y, y + 1.85);
      F.box(k, s - 0.2, s + 0.2, pw + 0.05, pw + 0.3, y + 1.35, y + 1.8, bv, true);
      paint(k, GALV);
      F.box(k, s - 0.03, s + 0.03, pw, w + 0.62, y + 0.95, y + 1.01, 0, true);
      k.strut(F.at(s, pw, y + 0.55), F.at(s, w + 0.35, y + 0.96), 0.04, 0.04);
      F.box(k, s - 0.025, s + 0.025, w + 0.55, w + 0.6, y + 0.6, y + 0.95);
      F.box(k, s - 0.16, s + 0.16, w + 0.42, w + 0.74, y + 0.32, y + 0.6, bv, true);
      if (o.lod) return;
      const d = o.near ? o.fine(post[0], post[2]) : k;
      paint(d, GALV, 0.95);
      d.cyl(...F.at(s, w + 0.58, y + 0.22), 0.09, 0.06, 0.1, 10, false);
      d.cyl(...F.at(s + 0.55, pw - 0.1, y - 0.05), 0.06, 0.06, 0.95, 10);
      d.cyl(...F.at(s + 0.55, pw - 0.1, y + 0.9), 0.075, 0.07, 0.06, 10);
      F.box(d, s - 0.13, s + 0.13, pw - 0.13, pw + 0.13, y, y + 0.02);
      paint(d, GALV, 0.85).pipe([F.at(s - 0.08, pw - 0.08, y), F.at(s - 0.08, pw - 0.08, y + 1.4)], 0.02, 6);
      d.pipe([F.at(cab.s1, cab.o0 + 0.15, ledge + 1.7), F.at(cab.s1 + 0.06, cab.o0 + 0.15, ledge + 1.6), F.at(cab.s1 + 0.06, cab.o0 + 0.15, ledge)], 0.02, 6);
      d.paint('matte', 0x3a3c3c, 1, 0.2);
      for (const u of [cab.s0 + 0.06, cab.s1 - 0.06]) F.box(d, u - 0.005, u + 0.005, cab.o1, cab.o1 + 0.006, ledge + 0.1, tall - 0.1);
      for (const v of [ledge + 0.1, tall - 0.1]) F.box(d, cab.s0 + 0.06, cab.s1 - 0.06, cab.o1, cab.o1 + 0.006, v - 0.005, v + 0.005);
      F.box(d, cab.s1 - 0.14, cab.s1 - 0.11, cab.o1, cab.o1 + 0.03, ledge + 1.0, ledge + 1.14);
      F.box(d, s + 0.15, s + 0.18, pw + 0.3, pw + 0.32, y + 1.52, y + 1.62);
      d.paint('matte', 0xe8e6dc, 1, 0.3);
      const gs = s - 0.7, wo = (yy: number) => -(h.o[SHORE] + (yy - q.level) * BATTER) + 0.1;
      d.strut(F.at(gs, wo(q.level - 0.2), q.level - 0.2), F.at(gs, wo(q.level + 2), q.level + 2), 0.12, 0.02, 0, F.dir(0, 1));
      d.paint('matte', 0x1a1a1a, 1, 0);
      for (let i = 0; i < 20; i++) { const yy = q.level + i * 0.1; F.box(d, gs - 0.05, gs + (i % 5 ? 0 : 0.05), wo(yy) + 0.008, wo(yy) + 0.016, yy, yy + 0.025); }
    });
  }

  const railOn = (line: V3[], f: Finish) => { c.wall(line, 1.07, 0.12, 'railing'); c.draw(line[0][0], line[0][2], (o) => pipeRail(o, line, f)); };
  const rimLine = (k: number, a: number, b: number, d: number) => r.stations(a, b, 4).map((s) => { const q = sec(s), h = q.halves[k], oo = h.o[RIM] + d, p = W(q, k, oo, 0); p[1] = d < 0 ? heightOn(h, oo) : c.ground(p[0], p[2]); return p; });
  railOn([backRail[1], ...rimLine(0, tf + 0.4, Z - 0.1, 0.35)], PIPE);
  railOn(rimLine(0, A, A + 5, 0.3), FINISH.steel);
  railOn(rimLine(1, A, A + 6, 0.3), FINISH.steel);
  railOn([...rimLine(1, Z - 5, Z - 0.1, 0.3), F.at(Z + 0.2, sec(Z).halves[1].o[RIM] - 0.03, sec(Z).halves[1].y[RIM])], GALV);

  const free = (x: number, z: number, pad = 0.5) => clear(x, z, pad) && !trunks.some((t) => Math.hypot(t[0] - x, t[1] - z) < 0.7);
  const h0 = A + 6, h1 = Z - 5, hedgeO = (s: number) => sec(s).halves[1].o[RIM] + 0.75;
  const nH = Math.round((h1 - h0) / 2);
  for (let i = 0; i < nH; i++) {
    const s = lerp(h0, h1, (i + 0.5) / nH), [x, z] = F.xz(s, hedgeO(s));
    plants.push({ kind: 'hedge_yew', x, y: c.ground(x, z) - 0.05, z, yaw: Math.atan2(F.dx, F.dz), sx: 0.85, sy: 0.95, sz: ((h1 - h0) / nH + 0.06) / 2 });
  }
  c.wall(r.stations(h0, h1, 8).map((s) => { const p = F.at(s, hedgeO(s), 0); p[1] = c.ground(p[0], p[2]); return p; }), 1.0, 0.7, 'hedge');
  for (let s = A + 3; s < gs0 - 0.6; s += (1.0 + R() * 0.9) / dens) {
    if (s > t2 - 2.2 && s < t1 + 0.6) continue;
    const q = sec(s), h = q.halves[0], west = F.at(s, 0, 0)[0] < 622, mass = noise(s / 6, 2.5, 4), byStair = s > t1 && s < tf + 1.5;
    for (let row = 0; row < (west && !byStair && mass > 0.35 ? 2 : 1); row++) {
      const oo = byStair ? outer + 1.0 + R() * 0.4 : h.o[4] + (west ? 0.7 + row * 1.4 : 0.45) + R() * 0.5, p = W(q, 0, oo, 0);
      p[0] += (R() - 0.5) * 0.7;
      if (!free(p[0], p[2], 0.4)) continue;
      const pick = R(), kind: Copy['kind'] = pick < 0.45 ? 'privet' : pick < 0.8 ? 'viburnum' : 'yew';
      const sc = (byStair ? 0.55 : west ? 0.7 : 0.6) + mass * 0.4 + R() * 0.2;
      plants.push({ kind, x: p[0], y: c.ground(p[0], p[2]) - 0.1, z: p[2], sx: sc * (1 + R() * 0.3), sy: sc * (0.8 + R() * 0.35), sz: sc * (0.9 + R() * 0.3) });
    }
  }
  for (const [s, w, sc] of [[t2 - 3.4, 5.8, 0.9], [t1 + 1.8, 7.3, 0.85]]) {
    const [x, z] = F.xz(s, -w);
    if (free(x, z, 0.4)) plants.push({ kind: 'viburnum', x, y: c.ground(x, z) - 0.1, z, scale: sc });
  }
  for (let s = A + 7; s < Z - 6; s += (0.8 + R() * 1.4) / dens) {
    const mass = noise(s / 5, 7.5, 9);
    if (mass < 0.45) continue;
    const q = sec(s), h = q.halves[1], sc = 0.9 + (mass - 0.42) * 1.6 + R() * 0.3, p = W(q, 1, h.o[3] + 0.12, h.y[3] - 0.04);
    plants.push({ kind: 'trail', x: p[0], y: p[1], z: p[2], sx: sc * 1.3, sy: sc * (0.8 + R() * 1.0), sz: sc });
    if (R() < 0.6) {
      const oo = h.o[4] + 0.15 + R() * 0.7;
      weed(W(q, 1, oo, heightOn(h, oo)), 1.1 + (mass - 0.42) * 1.5);
    }
  }
  for (const k of [0, 1]) for (let i = 0; i < (k ? 18 : 12) * dens; i++) {
    const s = lerp(A + 2, k ? Z - 2 : gs0 - 1, R());
    if (!k && s > t2 - 0.5 && s < tf + 0.5) continue;
    const q = sec(s), h = q.halves[k], y = Math.round(lerp(h.y[3] - 1.3, h.y[3] - 0.3, R()) / COURSE) * COURSE;
    const p = W(q, k, h.o[SHORE] + (y - h.y[SHORE]) * ((h.o[3] - h.o[SHORE]) / (h.y[3] - h.y[SHORE])) - 0.06, y - 0.08);
    const sc = 0.28 + R() * 0.18;
    plants.push({ kind: 'fern', x: p[0], y: p[1], z: p[2], sx: sc * 0.8, sy: sc, sz: sc * 0.8 });
  }
  c.trees((t) => {
    const l = r.locate(t.x, t.z);
    if (l.s <= 0.5 || l.s >= L - 0.5 || l.o > 0) return;
    const need = sec(l.s).halves[0].o[RIM] + 0.6;
    if (-l.o < need) { const [x, z] = F.xz(l.s, -need - 0.4); t.move(x, z); }
  });
  for (const [x, z, height] of [[578.5, -418.6, 8], [592, -430.6, 7], [607, -431.2, 8], [599.5, -431, 7]]) {
    if (clear(x, z, 0.8) && !trunks.some((t) => Math.hypot(t[0] - x, t[1] - z) < 3)) c.tree(x, z, { species: 'redbud', height });
  }
  c.copies(plants);
}

function channel(d: Channel, _i: number, _live: [boolean, boolean], r: Run): Partial<Channel> {
  const F = new Frame(r);
  const a = d.course[0], b = d.course[d.course.length - 1], ring = d.outline[0], out: XZ[] = [];
  const push = (p: XZ, e: number): XZ => [p[0] + e, p[1]];
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i], q = ring[(i + 1) % ring.length];
    out.push(p);
    const e = Math.abs(p[0] - q[0]) > 0.01 ? 0 : Math.abs(p[0] - a.at[0]) < 0.01 ? -DEEP : Math.abs(p[0] - b.at[0]) < 0.01 ? DEEP : 0;
    if (e) out.push(push(p, e), push(q, e));
  }
  const covers = [
    { outline: F.ring(-DEEP, WEST, -5, 5), under: a.level + 2.4, top: a.level + 3.3 },
    { outline: F.ring(r.len - EAST, r.len + DEEP, -4, 4), under: b.level + 2.6, top: b.level + 3.2 },
  ];
  return { outline: [out], covers, course: [{ ...a, at: push(a.at, -DEEP) }, ...d.course, { ...b, at: push(b.at, DEEP) }] };
}

export const segment: Segment = {
  active: true,
  mode: 'lowered',
  lining: false,
  exits: false,
  guards: false,
  banks: [{ side: 'both', mode: 'lowered', profile }],
  water: { depth: 0.6, speed: 0.15, rough: 0.06, along: (s) => (s < 40 ? { depth: 0.5, speed: 0.3, rough: 0.25 } : {}), channel },
  build,
};
