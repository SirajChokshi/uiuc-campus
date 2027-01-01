import type { Kit } from '../../infra/kit.ts';
import type { Sink } from '../../infra/types.ts';
import { hash2, lerp, rng } from '../../util.ts';
import type { Bridge, Creek, PlantOpts, Run, V3 } from '../build.ts';
import { LOOK } from '../course.ts';
import type { PlantKind } from '../greenery.ts';
import { paint } from '../lining.ts';
import { BLOCK } from '../seams.ts';
import type { EdgeKind, Finish, Side } from '../types.ts';

export { paint, quad, surface } from '../lining.ts';
export { LOOK };

export const FINISH = {
  limestone: LOOK.stone.face,
  coping: LOOK.stone.top,
  concrete: LOOK.concrete.face,
  block: BLOCK,
  brick: { layer: 'brick', wear: 0.4 },
  steel: { layer: 'painted', tint: 0x2c2f31, wear: 0.2 },
  galv: { layer: 'steel', tint: 0x9a9ea0, wear: 0.2 },
  rust: LOOK.sheet.face,
  timber: { layer: 'timber', wear: 0.4 },
  soil: { layer: 'earth', ground: 'mulch' },
  gravel: { layer: 'ballast', ground: 'gravel' },
  grass: LOOK.natural.face,
} satisfies Record<string, Finish>;

const up = (p: V3, h: number): V3 => [p[0], p[1] + h, p[2]];
const mixv = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const flat = (a: V3, b: V3) => Math.hypot(b[0] - a[0], b[2] - a[2]);

export function spaced(line: V3[], gap: number): V3[] {
  let len = 0;
  for (let i = 1; i < line.length; i++) len += flat(line[i - 1], line[i]);
  if (len < 1e-3) return line.slice(0, 1);
  const n = Math.max(1, Math.round(len / gap)), out = [line[0]];
  let i = 1, acc = 0;
  for (let k = 1; k < n; k++) {
    const want = (len * k) / n;
    while (i < line.length - 1 && acc + flat(line[i - 1], line[i]) < want) acc += flat(line[i - 1], line[i++]);
    out.push(mixv(line[i - 1], line[i], (want - acc) / (flat(line[i - 1], line[i]) || 1)));
  }
  out.push(line[line.length - 1]);
  return out;
}

export function strip(k: Kit, line: V3[], w: number, lo: number, hi: number, caps = true) {
  const n = line.length;
  if (n < 2) return;
  const side = line.map((_, i) => {
    const a = line[Math.max(0, i - 1)], b = line[Math.min(n - 1, i + 1)], l = flat(a, b) || 1;
    return [(-(b[2] - a[2]) / l) * w / 2, ((b[0] - a[0]) / l) * w / 2];
  });
  const P = (i: number, s: number, h: number) => [line[i][0] + side[i][0] * s, line[i][1] + h, line[i][2] + side[i][1] * s];
  for (let i = 0; i + 1 < n; i++) {
    const [sx, sz] = side[i];
    k.faceTo(P(i, 1, lo), P(i + 1, 1, lo), P(i + 1, 1, hi), P(i, 1, hi), sx, 0, sz);
    k.faceTo(P(i, -1, lo), P(i + 1, -1, lo), P(i + 1, -1, hi), P(i, -1, hi), -sx, 0, -sz);
    k.faceTo(P(i, -1, hi), P(i + 1, -1, hi), P(i + 1, 1, hi), P(i, 1, hi), 0, 1, 0);
  }
  if (caps) for (const [i, j] of [[0, 1], [n - 1, n - 2]]) k.faceTo(P(i, -1, lo), P(i, 1, lo), P(i, 1, hi), P(i, -1, hi), line[i][0] - line[j][0], 0, line[i][2] - line[j][2]);
}

export interface WallOpts { h?: number; w?: number; edge?: EdgeKind; face?: Finish; cap?: Finish | null; sink?: number }
export function wall(o: Sink, line: V3[], { h = 0.8, w = 0.4, edge = 'stone', face, cap, sink = 0.3 }: WallOpts = {}) {
  const look = LOOK[edge], c = cap === undefined ? look.top : cap, ch = c ? 0.1 : 0;
  strip(paint(o.mid, face ?? look.face), line, w, -sink, h - ch);
  if (c) strip(paint(o.mid, c), line, o.lod ? w : w + 0.08, h - ch, h);
}

export function courses(o: Sink, line: V3[], h: number | ((i: number) => number), out: (i: number) => [number, number], { course = 0.35, block = 1.1, depth = 0.06, face = FINISH.limestone, seed = 1 }: { course?: number; block?: number; depth?: number; face?: Finish; seed?: number } = {}) {
  if (!o.near) return;
  const R = rng(seed);
  let carry = 0;
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i], b = line[i + 1], l = flat(a, b);
    if (l < 0.05) continue;
    const H = typeof h === 'number' ? h : Math.min(h(i), h(i + 1)), rows = Math.max(1, Math.round(H / course)), [ox, oz] = out(i);
    const X = [(b[0] - a[0]) / l, 0, (b[2] - a[2]) / l], Z = [ox, 0, oz], k = o.fine(a[0], a[2]);
    for (let r = 0; r < rows; r++) for (let s = -((r % 2) * block * 0.5 + carry) % block; s < l - 0.05; ) {
      const len = block * (0.7 + R() * 0.6), s0 = Math.max(0, s), s1 = Math.min(l, s + len);
      s += len;
      if (s1 - s0 < 0.15) continue;
      const c = mixv(a, b, (s0 + s1) / 2 / l), d = depth * (0.5 + R());
      paint(k, face, 0.85 + R() * 0.3).block([c[0] + ox * (d - 0.1), c[1] + ((r + 0.5) * H) / rows, c[2] + oz * (d - 0.1)], X, [0, 1, 0], Z, (s1 - s0) / 2 - 0.01, H / rows / 2 - 0.01, 0.1, 0, false);
    }
    carry = (carry + l) % block;
  }
}

export interface RailOpts { h?: number; gap?: number; style?: 'bars' | 'picket' | 'pipe' | 'timber'; finish?: Finish; bars?: number }
export function rail(o: Sink, line: V3[], { h = 1.05, gap = 2, style = 'bars', finish, bars = 3 }: RailOpts = {}) {
  if (line.length < 2) return;
  const wood = style === 'timber', f = finish ?? (wood ? FINISH.timber : FINISH.steel), k = paint(o.mid, f), t = wood ? 0.1 : 0.05;
  const member = (a: V3, b: V3, s: number) => (style === 'pipe' && !o.lod ? k.tube(a, b, s / 2, 6) : k.strut(a, b, s, s));
  for (const p of spaced(line, o.lod ? gap * 2 : gap)) k.strut(up(p, -0.05), up(p, h), t * 1.2, t * 1.2);
  const rows = o.lod ? 1 : style === 'picket' ? 2 : bars;
  for (let r = 0; r < rows; r++) {
    const y = style === 'picket' && r ? 0.12 : h - (r * (h - 0.1)) / rows;
    for (let i = 0; i + 1 < line.length; i++) member(up(line[i], y), up(line[i + 1], y), r ? t * 0.7 : t);
  }
  if (style === 'picket' && o.near) for (const p of spaced(line, 0.14)) paint(o.fine(p[0], p[2]), f).strut(up(p, 0.12), up(p, h), 0.02, 0.02);
}

export function rock(k: Kit, p: V3, r: number, seed = 1, finish: Finish = { layer: 'rockface', wear: 0.3 }) {
  const R = rng(seed), n = 6, a0 = R() * 6, ring = (y: number, s: number) => Array.from({ length: n }, (_, i) => { const a = a0 + (i / n) * 6.283, q = r * s * (0.75 + R() * 0.4); return [p[0] + Math.cos(a) * q, p[1] + y * r * (0.8 + R() * 0.4), p[2] + Math.sin(a) * q]; });
  const A = ring(-0.3, 1), B = ring(0.35, 0.85), top = [p[0] + (R() - 0.5) * r * 0.4, p[1] + r * 0.7, p[2] + (R() - 0.5) * r * 0.4];
  paint(k, finish, 0.8 + R() * 0.35);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, d = [(A[i][0] + A[j][0]) / 2 - p[0], r * 0.3, (A[i][2] + A[j][2]) / 2 - p[2]];
    k.faceTo(A[i], A[j], B[j], B[i], d[0], d[1], d[2]);
    k.tri(B[i], B[j], top, [d[0], r, d[2]]);
  }
}

export function steps(k: Kit, a: V3, b: V3, w = 1.5, rise = 0.17) {
  const n = Math.max(1, Math.round((b[1] - a[1]) / rise));
  for (let i = 0; i < n; i++) {
    const p = mixv(a, b, i / n), q = mixv(a, b, (i + 1) / n), top = a[1] + ((i + 1) * (b[1] - a[1])) / n, mid = (top + a[1] - 0.2) / 2;
    k.strut([p[0], mid, p[2]], [q[0], mid, q[2]], w, top - a[1] + 0.2);
  }
}

export function bridge(o: Sink, b: Bridge, { slab = FINISH.concrete, depth = 0.35, railing = {} }: { slab?: Finish; depth?: number; railing?: RailOpts | null } = {}) {
  const n = Math.max(1, Math.ceil(b.len / (o.lod ? 8 : 3))), mid = (b.half[1] - b.half[0]) / 2;
  const line = Array.from({ length: n + 1 }, (_, i) => b.at((b.len * i) / n, mid, -0.02));
  const k = paint(o.big, slab);
  for (let i = 0; i < n; i++) k.strut(up(line[i], -depth / 2), up(line[i + 1], -depth / 2), b.half[0] + b.half[1] + 0.4, depth);
  if (railing) for (const s of [0, 1]) for (const [t0, t1] of b.rails[s]) {
    const m = Math.max(1, Math.ceil((t1 - t0) / 3)), off = (s ? 1 : -1) * (b.half[s] + 0.1);
    rail(o, Array.from({ length: m + 1 }, (_, i) => b.at(lerp(t0, t1, i / m), off, b.kerb)), railing);
  }
}

export function drift(c: Creek, side: Side, kinds: PlantKind[], { run = c.run, s0 = 0, s1 = run.len, d0 = 0.5, d1 = 2.5, every = 1.5, opts = {} }: { run?: Run; s0?: number; s1?: number; d0?: number; d1?: number; every?: number; opts?: PlantOpts } = {}) {
  const R = c.rng(`drift${side}${s0}${d0}`), step = every / Math.min(1.2, c.scale);
  for (let s = s0 + R() * step; s < s1; s += step * (0.6 + R() * 0.8)) {
    const [x, , z] = run.bank(s, side).at(lerp(d0, d1, R())), kind = kinds[Math.floor(R() * kinds.length)], v = 0.8 + hash2(Math.round(x * 7), Math.round(z * 7)) * 0.4;
    if (c.onWay(x, z, 0.6)) continue;
    c.plant(kind, x, z, { ...opts, ...(opts.w ? { w: opts.w * v } : {}), ...(opts.h ? { h: opts.h * v } : {}) });
  }
}
