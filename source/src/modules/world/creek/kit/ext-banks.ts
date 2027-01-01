import { COVER, FRINGE, MIX_RIPRAP, MIX_SOIL, Plant, SCRUB, plant as tuft, vert as coverVert } from '../../infra/earthworks/shared.ts';
import type { Kit, V } from '../../infra/kit.ts';
import type { Sink } from '../../infra/types.ts';
import type { Mesh } from '../../mesh.ts';
import { L as WORLD } from '../../surfaces.ts';
import { Line, bbox, clamp, edgeDist, hash2, hashStr, inRing, lerp, noise, rng, smooth } from '../../util.ts';
import type { Creek, Run, V3 } from '../build.ts';
import { FOOT, RIM, SHORE, across, heightOn, soft, type Half, type Section } from '../course.ts';
import { surface } from '../lining.ts';
import { Patch, type Reshape } from '../patch.ts';
import type { BankAt, BankSpec, Finish, Profile, Side, XZ } from '../types.ts';

const earthworks = (c: Creek) => c.quality !== 'low' && c.plan.protos.has('earthworks.rock') && !c.plan.failed.includes('earthworks') && [...c.plan.jobs.values()].some((l) => l.some((j) => j.part === 'earthworks'));
const onHalf = (q: Section, k: number, o: number): XZ => across(q.st, k ? o : -o);

export type Path = readonly (XZ | V3)[];
const flatOf = (l: Path): XZ[] => l.map((p) => (p.length > 2 ? [p[0], p[2] as number] : [p[0], p[1]]));

export type BankLook = Finish;
export type BankSurface = 'soil' | 'silt' | 'grass' | 'gravel' | 'cobble' | 'limestone' | 'buff' | 'pale' | 'fieldstone' | 'wood';
export type BankLooks = Partial<Record<BankSurface, BankLook>>;

const LOOKS: Record<BankSurface, BankLook> = {
  soil: { layer: 'earth', tint: 0xdcd6cc, k: 0.85 },
  silt: { layer: 'earth', tint: 0xd8d4cc, k: 1 },
  grass: { layer: 'turf', tint: 0xffffff, k: 1 },
  gravel: { layer: 'ballast', tint: 0xffe8c8, k: 1.05 },
  cobble: { layer: 'ballast', tint: 0xf0dcc4, k: 0.9 },
  limestone: { layer: 'rockface', tint: 0xfff0dc, k: 1.05, wear: 0.35 },
  buff: { layer: 'rockface', tint: 0xffeed8, k: 1.15, wear: 0.3 },
  pale: { layer: 'rockface', tint: 0xf4f0ea, k: 1.12, wear: 0.3 },
  fieldstone: { layer: 'rockface', tint: 0xe6d4c0, k: 0.95, wear: 0.3 },
  wood: { layer: 'polewood', tint: 0xe8e4e0, k: 0.95, wear: 0.6 },
};
const PLAIN: Partial<Record<BankSurface, BankLook>> = {
  wood: { layer: 'timber', tint: 0xd8d0c8, k: 0.9, wear: 0.6 },
};
const PLAIN_ROCK: BankLook = { layer: 'concrete', tint: 0xfff0d8, k: 1.05, wear: 0.4 };

export type GroundMode = 'blend' | 'world' | 'kit';
export interface BankStyle { ground?: GroundMode; looks?: BankLooks;   stone?: BankSurface }

export function styleFor(c: Creek, looks?: BankLooks): BankStyle {
  const stone: BankSurface = c.key.startsWith('ct-') ? 'buff' : c.key.startsWith('nb-') ? 'pale' : 'limestone';
  return { ground: earthworks(c) ? 'blend' : 'world', looks, stone };
}

function base(k: Kit, s: BankSurface, st?: BankStyle): V {
  const l = st?.looks?.[s] ?? LOOKS[s];
  k.paint('tinted');
  const fallback = k.layer;
  k.paint(l.layer, l.tint ?? 0xffffff, l.k ?? 1, l.wear ?? 0);
  if (k.layer === fallback && l.layer !== 'tinted') { const q = PLAIN[s] ?? PLAIN_ROCK; k.paint(q.layer, q.tint, q.k, q.wear); }
  return [k.c[0], k.c[1], k.c[2]];
}
const seedOf = (s: string | number | undefined) => (typeof s === 'number' ? s | 0 : hashStr(s ?? 'bank') % 100003);
function tone(k: Mesh, c: V, r: number, g = r, b = r) { k.c = [Math.min(255, c[0] * r), Math.min(255, c[1] * g), Math.min(255, c[2] * b)]; }
const wetness = (h: number, band = 0.35) => 1 - smooth(-0.02, band, h);

const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V): V => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };


type Cut = { n: V; d: number };
export type StoneShape = 'block' | 'slab' | 'ledge' | 'round';

function cutBlock(h: V, cuts: Cut[]): V[][] {
  const [a, b, c] = h, P = (i: number, j: number, k: number): V => [i * a, j * b, k * c];
  let faces: V[][] = [
    [P(1, -1, -1), P(1, 1, -1), P(1, 1, 1), P(1, -1, 1)], [P(-1, -1, -1), P(-1, -1, 1), P(-1, 1, 1), P(-1, 1, -1)],
    [P(-1, 1, -1), P(-1, 1, 1), P(1, 1, 1), P(1, 1, -1)], [P(-1, -1, -1), P(1, -1, -1), P(1, -1, 1), P(-1, -1, 1)],
    [P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1)], [P(-1, -1, -1), P(-1, 1, -1), P(1, 1, -1), P(1, -1, -1)],
  ];
  for (const { n, d } of cuts) {
    const cap: V[] = [], next: V[][] = [];
    for (const f of faces) {
      const out: V[] = [];
      for (let i = 0; i < f.length; i++) {
        const p = f[i], q = f[(i + 1) % f.length], dp = dot(p, n) - d, dq = dot(q, n) - d;
        if (dp <= 0) out.push(p);
        if ((dp < 0 && dq > 0) || (dp > 0 && dq < 0)) {
          const t = dp / (dp - dq), m = [lerp(p[0], q[0], t), lerp(p[1], q[1], t), lerp(p[2], q[2], t)];
          out.push(m); cap.push(m);
        }
      }
      if (out.length >= 3) next.push(out);
    }
    if (cap.length >= 3) {
      const m = cap.reduce((s, p) => [s[0] + p[0] / cap.length, s[1] + p[1] / cap.length, s[2] + p[2] / cap.length], [0, 0, 0]);
      const U = norm(cross(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), W = cross(n, U);
      const ring = cap.map((p) => ({ p, a: Math.atan2(dot(sub(p, m), W), dot(sub(p, m), U)) })).sort((x, y) => x.a - y.a)
        .filter((e, i, all) => i === 0 || e.a - all[i - 1].a > 1e-4).map((e) => e.p);
      if (ring.length >= 3) next.push(ring);
    }
    faces = next;
  }
  return faces;
}

interface Form { p: V[]; n: V[]; f: number[]; uv: number[][]; t: number[]; half: number }
const forms = new Map<string, Form>();
const HALF: Record<StoneShape, number> = { block: 0.34, slab: 0.19, ledge: 0.16, round: 0.3 };
const lump = (p: V, f: number, s: number) => (Math.sin(p[0] * f + s + Math.sin(p[2] * f * 0.8 + s)) + Math.sin(p[1] * f * 1.3 + s * 1.7 + p[0] * f * 0.5) + Math.sin(p[2] * f * 1.1 - s + p[1] * f)) / 3;

function faceNormal(face: V[]): V {
  const n: V = [0, 0, 0];
  for (let i = 0; i < face.length; i++) { const p = face[i], q = face[(i + 1) % face.length]; n[0] += (p[1] - q[1]) * (p[2] + q[2]); n[1] += (p[2] - q[2]) * (p[0] + q[0]); n[2] += (p[0] - q[0]) * (p[1] + q[1]); }
  return norm(n);
}

function formOf(shape: StoneShape, variant: number, detail: number): Form {
  const key = `${shape}${variant}:${detail}`;
  let F = forms.get(key);
  if (F) return F;
  const R = rng(variant * 7919 + (shape === 'slab' ? 101 : shape === 'round' ? 211 : 17));
  F = { p: [], n: [], f: [], uv: [], t: [], half: HALF[shape] };
  forms.set(key, F);
  const add = (p: V, n: V, f: number, m: V = n) => {
    F!.p.push(p); F!.n.push(n); F!.f.push(f);
    const ax = Math.abs(m[0]), ay = Math.abs(m[1]), az = Math.abs(m[2]);
    F!.uv.push(ay >= ax && ay >= az ? [p[0], p[2]] : ax >= az ? [p[2], p[1]] : [p[0], p[1]]);
    return F!.p.length - 1;
  };
  const h: V = shape === 'slab' ? [0.5, 0.16 + R() * 0.06, 0.36 + R() * 0.1] : shape === 'round' ? [0.5, 0.3, 0.36 + R() * 0.1] : [0.5, 0.3 + R() * 0.08, 0.36 + R() * 0.1];
  const cuts: Cut[] = [];
  const cut = (dir: V, depth: number) => { const n = norm(dir); cuts.push({ n, d: (Math.abs(n[0]) * h[0] + Math.abs(n[1]) * h[1] + Math.abs(n[2]) * h[2]) * depth }); };
  const a0 = R() * 6.28, ph = R() * 6, ph2 = R() * 6;
  for (let i = 0; i < 5; i++) { const a = a0 + (i / 5) * 6.28 + (R() - 0.5) * 0.7, dir = [Math.cos(a), (R() - 0.3) * 0.6, Math.sin(a)], dp = 0.7 + R() * 0.15; cut(dir, dp); }
  cut([(R() - 0.5) * 0.7, 1, (R() - 0.5) * 0.7], 0.84 + R() * 0.1);
  for (let i = 0; i < 4; i++) { const a = a0 + i * 2.4 + R(), dir = [Math.cos(a), 0.5 + R() * 0.9, Math.sin(a)], dp = 0.68 + R() * 0.1; cut(dir, dp); }

  if (shape === 'ledge') {
    const box = detail ? [[1, 0.5], [0.82, 1], [0.25, 1.04], [-0.3, 0.98], [-0.78, 1], [-1, 0.45], [-1, -0.5], [-0.8, -1], [-0.2, -1.03], [0.35, -0.97], [0.8, -1], [1, -0.45]] : [[1, 0.6], [0.6, 1], [-0.8, 1], [-1, -0.6], [-0.6, -1], [0.8, -1]];
    const n = box.length, ring = box.map(([bx, bz]) => [bx * 0.5 * (0.92 + R() * 0.08), bz * 0.4 * (0.9 + R() * 0.1)]);
    const H = HALF.ledge, jit = ring.map(() => 0.94 + R() * 0.08), tilt = (R() - 0.5) * 0.04;
    const lvl = (k: number, y: number, rough = 0): V[] => ring.map(([x, z], i) => { const q = k * lerp(1, jit[i], rough); return [x * q, y + x * tilt + (rough ? (jit[(i + 3) % n] - 0.98) * 0.4 : 0), z * q]; });
    const quadF = (f: V[], sh: number, lean = 0) => {
      let N = faceNormal(f); const c = f[0];
      if (dot(N, [c[0], c[1] * 0.5, c[2]]) < 0) N = N.map((v) => -v);
      const ids = f.map((p) => { const o = norm([p[0], p[1] * 2, p[2]]); return add(p, norm([N[0] + o[0] * lean, N[1] + o[1] * lean, N[2] + o[2] * lean]), sh, N); });
      for (let i = 1; i < ids.length - 1; i++) F!.t.push(ids[0], ids[i], ids[i + 1]);
    };
    const rows = detail ? [lvl(0.97, -H), lvl(1.02, -H * 0.1, 1), lvl(0.99, H * 0.72, 0.6), lvl(0.92, H)] : [lvl(1, -H), lvl(0.94, H)];
    const shade = [0.8, 1, 1.12];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, sh = 0.9 + R() * 0.14;
      for (let r = 0; r + 1 < rows.length; r++) quadF([rows[r][i], rows[r][j], rows[r + 1][j], rows[r + 1][i]], sh * (detail ? shade[r] : 1), detail ? 0.35 : 0);
    }
    quadF(rows[rows.length - 1], 1.08);
    return F;
  }
  if (shape !== 'round' && !detail) {
    const lo: V[] = [], hi: V[] = [], n = 5, tilt = (R() - 0.5) * 0.9;
    for (let i = 0; i < n; i++) {
      const a = a0 + (i / n) * 6.28 + (R() - 0.5) * 0.7, r = 0.85 + R() * 0.3, q = 0.5 + R() * 0.4, cx = Math.cos(a) * h[0] * r * 1.1, cz = Math.sin(a) * h[2] * r * 1.1;
      lo.push([cx, -h[1] * 0.7, cz]); hi.push([cx * q, h[1] * (0.45 + R() * 0.4) + cx * tilt * 0.5 * h[1] * 2, cz * q]);
    }
    const peak: V = [(R() - 0.5) * 0.4, h[1] * 1.05, (R() - 0.5) * 0.3];
    const poly = (f: V[], sh: number) => {
      let N = faceNormal(f); const c = f[0];
      if (dot(N, [c[0], c[1] + 0.2, c[2]]) < 0) N = N.map((v) => -v);
      const ids = f.map((p) => add(p, N, sh));
      for (let i = 1; i < ids.length - 1; i++) F!.t.push(ids[0], ids[i], ids[i + 1]);
    };
    for (let i = 0; i < n; i++) { poly([lo[i], lo[(i + 1) % n], hi[(i + 1) % n], hi[i]], 0.85 + R() * 0.22); poly([hi[i], hi[(i + 1) % n], peak], 1 + R() * 0.08); }
    return F;
  }
  if (shape !== 'round') {
    let faces = cutBlock(h, cuts);
    if (detail > 1) {
      const seen = new Map<string, { p: V; q: V; n: V }>(), keyOf = (p: V) => p.map((v) => Math.round(v * 500)).join(), bev: Cut[] = [];
      for (const face of faces) {
        const n = faceNormal(face);
        for (let i = 0; i < face.length; i++) {
          const p = face[i], q = face[(i + 1) % face.length], o = seen.get(keyOf(q) + keyOf(p));
          if (!o) { seen.set(keyOf(p) + keyOf(q), { p, q, n }); continue; }
          const e = sub(q, p);
          if (dot(n, o.n) > 0.85 || Math.hypot(e[0], e[1], e[2]) < 0.12 || (p[1] < -h[1] * 0.5 && q[1] < -h[1] * 0.5)) continue;
          const m = norm([n[0] + o.n[0], n[1] + o.n[1], n[2] + o.n[2]]);
          bev.push({ n: m, d: dot(m, p) - (0.025 + R() * 0.03) });
        }
      }
      faces = cutBlock(h, [...cuts, ...bev.slice(0, 14)]);
    }
    const warp = (p: V): V => { const k = 1 + 0.09 * lump(p, 5, ph); return [p[0] * k, p[1] * k, p[2] * k]; };
    for (const face of faces) {
      const N = faceNormal(face);
      if (N[1] < -0.6) continue;
      const f = 0.88 + R() * 0.2;
      const lean = detail > 1 ? 0.3 : 0.25;
      const ids = face.map((p) => { const o = norm([p[0] / h[0], p[1] / h[1], p[2] / h[2]]); return add(warp(p), norm([N[0] + o[0] * lean, N[1] + o[1] * lean, N[2] + o[2] * lean]), f * (0.94 + 0.12 * lump(p, 7, ph2)), N); });
      if (detail > 1 && face.length > 4) {
        const c = face.reduce((a, p) => [a[0] + p[0] / face.length, a[1] + p[1] / face.length, a[2] + p[2] / face.length], [0, 0, 0]);
        const w = warp(c), bulge = 0.01 + R() * 0.03, j = norm([N[0] + (R() - 0.5) * 0.3, N[1] + (R() - 0.5) * 0.3, N[2] + (R() - 0.5) * 0.3]);
        const mid = add([w[0] + N[0] * bulge, w[1] + N[1] * bulge, w[2] + N[2] * bulge], j, f * 1.05, N);
        for (let i = 0; i < ids.length; i++) F.t.push(mid, ids[i], ids[(i + 1) % ids.length]);
      } else for (let i = 1; i < ids.length - 1; i++) F.t.push(ids[0], ids[i], ids[i + 1]);
    }
    return F;
  }
  const NU = [5, 9, 14][detail], NV = [2, 4, 7][detail], flats = cuts.slice(0, 3).map((c) => ({ n: c.n, d: c.d * 0.9 }));
  const shell = (i: number, j: number): V => {
    const az = ((i % NU) / NU) * Math.PI * 2 + (j & 1) * (Math.PI / NU), el = lerp(-0.6, Math.PI / 2, j / NV), c = Math.cos(el);
    const d = [Math.cos(az) * c, Math.sin(el), Math.sin(az) * c];
    let acc = Math.exp(-14 / Math.hypot(d[0] / h[0], d[1] / h[1], d[2] / h[2]));
    for (const q of flats) { const k = dot(d, q.n); if (k > 0.05) acc += Math.exp(-14 * (q.d / k)); }
    const r = (-Math.log(acc) / 14) * (1 + 0.07 * Math.sin(az * 2 + ph) * c + 0.04 * Math.sin(az * 3 + el * 3 + ph2) * c);
    return [d[0] * r, d[1] * r, d[2] * r];
  };
  const P: V[][] = Array.from({ length: NV + 1 }, (_, j) => Array.from({ length: NU }, (_, i) => shell(j === NV ? 0 : i, j)));
  for (let j = 0; j <= NV; j++) for (let i = 0; i < NU; i++) {
    const p = P[j][i];
    let n = j === NV ? [0, 1, 0] : norm(cross(sub(P[j + 1][i], P[Math.max(0, j - 1)][i]), sub(P[j][(i + 1) % NU], P[j][(i + NU - 1) % NU])));
    if (dot(n, p) < 0) n = n.map((v) => -v);
    add(p, n, 0.92 + 0.16 * noise(p[0] * 4 + 5, p[2] * 4 + p[1] * 3 + 5, variant + 3));
  }
  for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
    const a = j * NU + i, b = j * NU + ((i + 1) % NU), c = (j + 1) * NU + (j + 1 === NV ? 0 : (i + 1) % NU), d = (j + 1) * NU + (j + 1 === NV ? 0 : i);
    F.t.push(a, b, c);
    if (j < NV - 1) F.t.push(a, c, d);
  }
  return F;
}

export interface StoneOptions {
  size: number;
  shape?: StoneShape;
  yaw?: number;
  flat?: number;
  bury?: number;
  up?: V;
  water?: number;
  detail?: 0 | 1 | 2;
  surface?: BankSurface;
  style?: BankStyle;
  seed?: number;
  moss?: number;
  wide?: number;
}

const riseOf = (shape: StoneShape, size: number, bury = 0.3) => HALF[shape] * 2 * size * (1 - bury);

export function stone(k: Kit, x: number, y: number, z: number, o: StoneOptions): number {
  const seed = (o.seed ?? Math.floor(hash2(Math.round(x * 20), Math.round(z * 20), 3) * 1e6)) >>> 0, R = rng(seed);
  const shape = o.shape ?? 'block', M = formOf(shape, seed % 10, o.detail ?? 1), yaw = o.yaw ?? R() * 6.28, S = o.size, F = o.flat ?? 1;
  const c = base(k, o.surface ?? (shape === 'round' ? 'fieldstone' : o.style?.stone ?? 'limestone'), o.style), Wd = o.wide ?? 1;
  const vary = 0.78 + R() * 0.36, warm = (R() - 0.5) * 0.16, moss = o.moss ?? 0, u0 = R() * 8, v0 = R() * 8;
  const Y = norm(o.up ?? [0, 1, 0]), Z = norm(cross([Math.cos(yaw), 0, -Math.sin(yaw)], Y)), X = cross(Y, Z);
  const half = M.half * S * F, lift = half * (1 - 2 * (o.bury ?? 0.3)), i0 = k.n;
  let top = y;
  for (let i = 0; i < M.p.length; i++) {
    const p = M.p[i], n = M.n[i], a = p[0] * S, b = p[1] * S * F + lift, d = p[2] * S * Wd, nd = n[2] / Wd;
    const wx = x + X[0] * a + Y[0] * b + Z[0] * d, wy = y + X[1] * a + Y[1] * b + Z[1] * d, wz = z + X[2] * a + Y[2] * b + Z[2] * d;
    const nb = n[1] / F, N = norm([X[0] * n[0] + Y[0] * nb + Z[0] * nd, X[1] * n[0] + Y[1] * nb + Z[1] * nd, X[2] * n[0] + Y[2] * nb + Z[2] * nd]);
    if (wy > top) top = wy;
    let m = vary * M.f[i] * lerp(0.5, 1.05, smooth(-0.05 * S, Math.max(0.08, half), b)), r = 1 + warm, g = 1, bl = 1 - warm;
    if (o.water !== undefined) {
      const w = wetness(wy - o.water, 0.25);
      m *= 1 - 0.45 * w; r *= 1 - 0.14 * w; bl *= 1 - 0.18 * w;
    }
    if (moss > 0) { const q = moss * smooth(0.45, 0.95, N[1]) * smooth(0.35, 0.7, noise(wx * 1.7, wz * 1.7, 5)); r *= 1 - 0.45 * q; g *= 1 - 0.18 * q; bl *= 1 - 0.6 * q; }
    tone(k, c, m * r, m * g, m * bl);
    const uv = M.uv[i], sc = shape === 'round' ? 0.6 : 1.3;
    if (shape === 'ledge') { const top = Math.abs(n[1]) > 0.7; k.v(wx, wy, wz, N[0], N[1], N[2], u0 + (top ? a : a + d) * sc, v0 + (top ? d : b) * sc); continue; }
    k.v(wx, wy, wz, N[0], N[1], N[2], u0 + (shape === 'round' ? p[0] + p[1] * 0.7 : uv[0]) * S * sc, v0 + (shape === 'round' ? p[2] + p[1] * 0.7 : uv[1]) * S * sc);
  }
  const cx = x + Y[0] * lift, cy = y + Y[1] * lift, cz = z + Y[2] * lift, P = k.pos;
  for (let t = 0; t < M.t.length; t += 3) {
    const A = i0 + M.t[t], B = i0 + M.t[t + 1], C = i0 + M.t[t + 2];
    const ux = P[B * 3] - P[A * 3], uy = P[B * 3 + 1] - P[A * 3 + 1], uz = P[B * 3 + 2] - P[A * 3 + 2], vx = P[C * 3] - P[A * 3], vy = P[C * 3 + 1] - P[A * 3 + 1], vz = P[C * 3 + 2] - P[A * 3 + 2];
    const s = (uy * vz - uz * vy) * (P[A * 3] - cx) + (uz * vx - ux * vz) * (P[A * 3 + 1] - cy) + (ux * vy - uy * vx) * (P[A * 3 + 2] - cz);
    if (s >= 0) k.idx.push(A, B, C); else k.idx.push(A, C, B);
  }
  return top;
}


export interface BankFace {
  s0: number; s1: number;
  span(s: number): [number, number];
  at(s: number, d: number): XZ;
  y(x: number, z: number, s: number, d: number): number;
  water(s: number): number;
  rows?(s: number): number[];
  stations?: number[];
  skip?(s: number): boolean;
  u0?: number;
}

interface Node { x: number; y: number; z: number; s: number; d: number; f: number; w: number; n: V; a: number; b: number; l: number; c: number }

function stationsOf(F: BankFace, s0: number, s1: number, step: number): number[] {
  const inner = F.stations ? F.stations.filter((s) => s > s0 + 0.05 && s < s1 - 0.05) : [];
  const keys = [s0];
  for (const s of inner) if (s - keys[keys.length - 1] >= step * 0.6) keys.push(s);
  if (keys.length > 1 && s1 - keys[keys.length - 1] < step * 0.4) keys.pop();
  keys.push(s1);
  const out = [s0];
  for (let i = 1; i < keys.length; i++) { const n = Math.max(1, Math.ceil((keys[i] - keys[i - 1]) / step - 0.15)); for (let j = 1; j <= n; j++) out.push(lerp(keys[i - 1], keys[i], j / n)); }
  return out;
}

function grid(F: BankFace, s0: number, s1: number, step: number, rows: number, every = 1): Node[][] {
  const coarse = rows < 4, even = Array.from({ length: rows + 1 }, (_, j) => j / rows), skipBy = coarse ? (rows < 3 ? 4 : 3) : every;
  const col = (s: number) => {
    const [a, b] = F.span(s), w = F.water(s);
    let ds = F.rows ? F.rows(s) : even.map((f) => lerp(a, b, f));
    if (F.rows && skipBy > 1) ds = ds.filter((_, j) => j % skipBy === 0 || j === ds.length - 1);
    return ds.map((d, j): Node => { const [x, z] = F.at(s, d); return { x, y: F.y(x, z, s, d), z, s, d, f: j / (ds.length - 1), w, n: [0, 1, 0], a: 0, b: 0, l: 1, c: 1 }; });
  };
  rows = col(s0).length - 1;
  const G = stationsOf(F, s0, s1, step).map(col), n = G.length - 1;
  const before = col(s0 - step), after = col(s1 + step);
  for (let i = 0; i <= n; i++) for (let j = 0; j <= rows; j++) {
    const A = i ? G[i - 1][j] : before[j], B = i < n ? G[i + 1][j] : after[j], C = G[i][Math.max(0, j - 1)], D = G[i][Math.min(rows, j + 1)];
    const m = cross([B.x - A.x, B.y - A.y, B.z - A.z], [D.x - C.x, D.y - C.y, D.z - C.z]);
    if (Math.hypot(m[0], m[1], m[2]) > 1e-8) G[i][j].n = norm(m[1] < 0 ? [-m[0], -m[1], -m[2]] : m);
  }
  return G;
}

const lawnTone = (x: number, z: number) => 0.88 + 0.18 * noise(x / 90, z / 90, 3) + 0.08 * noise(x / 23, z / 23, 4);

function lay(o: Sink, F: BankFace, G: Node[][], st: BankStyle | undefined, rock = false, under: BankSurface = 'soil', over: BankSurface = 'gravel', grain = 1) {
  let mode = st?.ground ?? 'world';
  if (mode === 'blend' && o.quality === 'low') mode = 'world';
  if (!o.world?.g && mode === 'world') mode = 'kit';
  const rows = G[0].length, off = G.map((c, i) => i < G.length - 1 && !!F.skip?.((c[0].s + G[i + 1][0].s) / 2));
  if (mode === 'blend') {
    const V = G.map((c) => { let v = 64 + c[0].d - F.span(F.s0)[0]; return c.map((q, j) => (j ? (v += grain * Math.hypot(q.x - c[j - 1].x, q.y - c[j - 1].y, q.z - c[j - 1].z)) : v)); });
    const made = [new Int32Array(G.length * rows).fill(-1), new Int32Array(G.length * rows).fill(-1)];
    const at = (w: number, i: number, j: number) => {
      const t = i * rows + j, q = G[i][j];
      if (made[w][t] < 0) made[w][t] = coverVert(o.own(w ? FRINGE : COVER), q.x, q.y, q.z, q.n[0], q.n[1], q.n[2], (q.s + (F.u0 ?? 0)) * grain, V[i][j], rock ? MIX_RIPRAP : MIX_SOIL, q.a, q.b, q.c, q.l);
      return made[w][t];
    };
    for (let i = 0; i < G.length - 1; i++) {
      if (off[i]) continue;
      for (let j = 0; j < rows - 1; j++) {
        const cs = [G[i][j].c, G[i + 1][j].c, G[i + 1][j + 1].c, G[i][j + 1].c], lo = Math.min(...cs), hi = Math.max(...cs);
        if (hi < 0.1 || (o.lod && lo + hi < 1)) continue;
        const w = lo < 0.999 && !o.lod ? 1 : 0, k = o.own(w ? FRINGE : COVER), a = at(w, i, j), b = at(w, i + 1, j), c = at(w, i + 1, j + 1), d = at(w, i, j + 1);
        k.up(a, b, c); k.up(a, c, d);
      }
    }
    return;
  }
  const m: Mesh = mode === 'world' ? o.world.g : o.flat;
  const surf: BankSurface[] = ['grass', rock ? 'gravel' : under, rock ? 'cobble' : over];
  const own = (s: BankSurface) => mode === 'kit' || s !== 'grass' || !!st?.looks?.[s];
  const cols = surf.map((s): V => (own(s) ? base(o.flat, s, st) : [128, 128, 128]));
  const layers = surf.map((s) => {
    if (own(s)) { base(o.flat, s, st); return { m: o.flat as Mesh, layer: o.flat.layer, bias: o.flat.bias }; }
    return { m, layer: WORLD.grass, bias: 1 };
  });
  const cache = [new Map<Node, number>(), new Map<Node, number>(), new Map<Node, number>()];
  const id = (q: Node, w: number) => {
    let i = cache[w].get(q);
    if (i !== undefined) return i;
    const L = layers[w], l = q.l * (w === 0 && mode === 'world' ? lawnTone(q.x, q.z) : 1);
    L.m.layer = L.layer; L.m.bias = L.bias; tone(L.m, cols[w], l);
    cache[w].set(q, (i = L.m.v(q.x, q.y, q.z, q.n[0], q.n[1], q.n[2], q.x, q.z)));
    return i;
  };
  const emit = (poly: Node[], w: number) => { for (let i = 1; i < poly.length - 1; i++) layers[w].m.up(id(poly[0], w), id(poly[i], w), id(poly[i + 1], w)); };
  const split = (poly: Node[], val: (q: Node) => number): [Node[], Node[]] => {
    const hi: Node[] = [], lo: Node[] = [];
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length], vp = val(p) - 0.5, vq = val(q) - 0.5;
      (vp > 0 ? hi : lo).push(p);
      if (vp > 0 !== vq > 0) {
        const t = vp / (vp - vq), e: Node = { x: lerp(p.x, q.x, t), y: lerp(p.y, q.y, t), z: lerp(p.z, q.z, t), s: 0, d: 0, f: 0, w: 0, n: norm([0, 1, 2].map((c) => lerp(p.n[c], q.n[c], t))), a: lerp(p.a, q.a, t), b: lerp(p.b, q.b, t), l: lerp(p.l, q.l, t), c: 1 };
        hi.push(e); lo.push(e);
      }
    }
    return [hi, lo];
  };
  const tri = (t: Node[]) => {
    const [top, rest] = split(t, (q) => q.b);
    emit(top, 2);
    if (rest.length < 3) return;
    const [mid, low] = split(rest, (q) => q.a);
    emit(mid, 1); emit(low, 0);
  };
  const cell = (t: Node[]) => { const [hi] = split(t, (q) => q.c); for (let i = 1; i < hi.length - 1; i++) tri([hi[0], hi[i], hi[i + 1]]); };
  for (let i = 0; i < G.length - 1; i++) if (!off[i]) for (let j = 0; j < rows - 1; j++) { cell([G[i][j], G[i + 1][j], G[i + 1][j + 1]]); cell([G[i][j], G[i + 1][j + 1], G[i][j + 1]]); }
}

const lodStep = (o: Sink, step: number) => (o.lod ? step * 12 : !o.near && o.quality !== 'low' ? step * 3 : o.quality === 'low' ? step * 2.2 : o.quality === 'medium' ? step * 1.4 : step);
const width = (F: BankFace) => { const [a, b] = F.span((F.s0 + F.s1) / 2); return Math.max(0.1, Math.abs(b - a)); };

interface Common {
  style?: BankStyle;
  seed?: string | number;
  range?: [number, number];
    clear?: (x: number, z: number) => boolean;
    blocked?: (x: number, z: number) => boolean;
    dress?: (q: { x: number; y: number; z: number; s: number; d: number; f: number; w: number; a: number; b: number; l: number; c: number }) => void;
}


export type SlopeStyle = 'mown' | 'meadow' | 'rough' | 'swale' | 'earth' | 'wood' | 'cut' | 'mulch';
export interface SlopeOptions extends Common {
  kind?: SlopeStyle;
  bare?: number;
  relief?: number;
  gravel?: number;
  taper?: number;
  step?: number;
  tufts?: number;
  reach?: number;
}


const grows = (o: Sink, st?: BankStyle) => st?.ground === 'blend' && !o.lod && o.quality !== 'low';

export interface GrowthOptions extends Common {
  density?: number;
  height?: number;
  flowers?: number;
  dry?: number;
  leafy?: number;
  shrubs?: number;
  clump?: number;
  above?: number; below?: number;
  where?(x: number, z: number, s: number, d: number, f: number): number;
}

function oneTuft(k: Kit, x: number, y: number, z: number, h: number, r: number, flowers: number, dry: number, lx = 0, lz = 0, light = 1, leafy = 0) {
  const q = (r * 91.7) % 1;
  if (leafy > 0 && (r * 53.3) % 1 < leafy) { tuft(k, x, y - 0.2, z, Plant.Bramble, r * 40, h * 0.9, 1.3, light, lx, lz); return; }
  const cell = r < flowers * 0.06 ? Plant.Goldenrod : r < flowers * 0.5 ? Plant.Forb : q < dry ? Plant.Dry : q < dry + 0.25 ? Plant.Seeded : Plant.Grass;
  tuft(k, x, y - 0.1, z, cell, r * 40, h * (cell >= Plant.Goldenrod ? 0.95 : 1), cell >= Plant.Goldenrod ? 0.9 : 1.3 + q * 0.6, light * (0.95 + 0.3 * ((r * 7.3) % 1)), lx, lz);
}

function oneBush(k: Kit, x: number, y: number, z: number, size: number, R: () => number) {
  const cell = R() < 0.5 ? Plant.Leaves : Plant.LeavesAlt;
  tuft(k, x, y - 0.3 * size, z, Plant.Bramble, R() * 6.28, 1.3 * size, 1.4, 0.95);
  for (let i = 0; i < 6; i++) {
    const a = R() * 6.28, r = (i ? 0.25 + R() * 0.45 : 0) * size, lift = (i ? 0.5 + R() * 0.45 : 1.0) * size * (1 - (r / size) * 0.45), h = (0.8 + R() * 0.5) * size;
    tuft(k, x + Math.cos(a) * r, y + lift - h / 2, z + Math.sin(a) * r, cell, a + R(), h, 1.15, 0.9 + (lift / size) * 0.3, i ? Math.cos(a) * 0.5 : 0, i ? Math.sin(a) * 0.5 : 0);
  }
}

export function drawGrowth(o: Sink, F: BankFace, opt: GrowthOptions = {}) {
  if (!grows(o, opt.style)) return;
  const seed = seedOf(opt.seed), [s0, s1] = opt.range ?? [F.s0, F.s1], W = width(F), dens = (opt.density ?? 2) * (o.quality === 'medium' ? 0.6 : 1);
  if (dens <= 0) return;
  const k = o.own(SCRUB), H = opt.height ?? 0.55, cl = opt.clump ?? 0.55, above = opt.above ?? 0.08, L = F.s1 - F.s0;
  const per = Math.min(dens * W, 3000 / Math.max(1, L)), cellLen = 1;
  for (let i = Math.floor((s0 - F.s0) / cellLen); F.s0 + i * cellLen < s1; i++) {
    const R = rng(seed * 31 + i * 7919), n = Math.floor(per + R());
    for (let j = 0; j < n; j++) {
      const s = F.s0 + (i + R()) * cellLen, f = R(), r1 = R(), r2 = R(), r3 = R();
      if (s < s0 || s >= s1 || s > F.s1) continue;
      const [a, b] = F.span(s), d = lerp(a, b, f), [x, z] = F.at(s, d);
      const m = noise(x / 7, z / 7, seed + 20) * 0.7 + noise(x / 2.5, z / 2.5, seed + 21) * 0.3;
      const keep = lerp(1, smooth(0.3, 0.62, m) * 0.9 + 0.1, cl) * (opt.where?.(x, z, s, d, f) ?? 1);
      if (r1 > keep || F.skip?.(s) || (opt.clear && !opt.clear(x, z))) continue;
      const y = F.y(x, z, s, d);
      if (y - F.water(s) < above || y - F.water(s) > (opt.below ?? Infinity)) continue;
      const [x2, z2] = F.at(s, d + (b - a) * 0.05), run = Math.hypot(x2 - x, z2 - z) || 1, g = clamp((F.y(x2, z2, s, d + (b - a) * 0.05) - y) / run, -1, 1) * 0.3;
      oneTuft(k, x, y, z, H * (0.65 + r3 * r3 * 0.8) * (0.7 + 0.6 * m) * (0.6 + 0.4 * keep), r2, opt.flowers ?? 0.15, (opt.dry ?? 0.06) * (0.4 + 1.2 * noise(x / 11, z / 11, seed + 22)), (-(x2 - x) / run) * g, (-(z2 - z) / run) * g, 1, opt.leafy ?? 0);
    }
    if (opt.shrubs && R() < (opt.shrubs * W) / 100) {
      const s = F.s0 + i + 0.5, f = 0.25 + R() * 0.6, [a, b] = F.span(s), d = lerp(a, b, f), [x, z] = F.at(s, d), y = F.y(x, z, s, d);
      if (s >= s0 && s < s1 && !F.skip?.(s) && (!opt.clear || opt.clear(x, z)) && y - F.water(s) > 0.4 && (opt.where?.(x, z, s, d, f) ?? 1) > 0.5) oneBush(k, x, y, z, 0.7 + R() * 0.6, R);
    }
  }
}

const ease = (t: number) => t * t * (3 - 2 * t);
const STYLES: Record<SlopeStyle, { bare: number; relief: number; patch: number; gravel: number; tufts: number; tall: number; bloom: number; bush: number; form: (t: number) => number }> = {
  mown: { bare: 0.08, relief: 0.03, patch: 0, gravel: 0, tufts: 0, tall: 0, bloom: 0, bush: 0, form: ease },
  meadow: { bare: 0.18, relief: 0.1, patch: 0.12, gravel: 0.3, tufts: 3, tall: 0.55, bloom: 0.5, bush: 0, form: (t) => 0.5 * t + 0.5 * ease(t) },
  rough: { bare: 0.15, relief: 0.08, patch: 0.2, gravel: 0.25, tufts: 4.5, tall: 0.7, bloom: 0.05, bush: 0.3, form: (t) => 0.6 * t + 0.4 * ease(t) },
  swale: { bare: 0.1, relief: 0.08, patch: 0.1, gravel: 0.45, tufts: 3.5, tall: 0.75, bloom: 0.4, bush: 0, form: (t) => (t < 0.08 ? (t / 0.08) * 0.14 : t < 0.45 ? 0.14 + ((t - 0.08) / 0.37) * 0.08 : 0.22 + 0.78 * ease((t - 0.45) / 0.55)) },
  earth: { bare: 0.45, relief: 0.16, patch: 0.55, gravel: 0.2, tufts: 2.2, tall: 0.5, bloom: 0.1, bush: 1, form: (t) => 1 - (1 - t) ** 1.6 },
  wood: { bare: 0.5, relief: 0.14, patch: 0.9, gravel: 0.15, tufts: 0.9, tall: 0.45, bloom: 0, bush: 3, form: (t) => 1 - (1 - t) ** 1.4 },
  cut: { bare: 0.9, relief: 0.14, patch: 0.8, gravel: 0.2, tufts: 1.4, tall: 0.55, bloom: 0.1, bush: 0.5, form: (t) => (t < 0.15 ? t * 0.6 : t < 0.5 ? 0.09 + ((t - 0.15) / 0.35) * 0.78 : 0.87 + 0.13 * smooth(0.5, 1, t)) },
  mulch: { bare: 99, relief: 0.03, patch: 0, gravel: 0, tufts: 0, tall: 0, bloom: 0, bush: 0, form: ease },
};

function bareness(kind: SlopeStyle, seed: number, foot: number, x: number, z: number, h: number, f: number, ny: number) {
  if (kind === 'mulch') return 1;
  const st = STYLES[kind], edge = foot * (0.5 + noise(x / 5, z / 5, seed + 3)) + (noise(x / 1.3, z / 1.3, seed + 4) - 0.5) * 0.2;
  const steep = smooth(0.8, 0.55, ny) * st.patch * (0.6 + noise(x / 2.5, z / 2.5, seed + 10));
  const worn = st.patch ? smooth(0.72 - st.patch * 0.4, 1.0 - st.patch * 0.35, noise(x / 4.5, z / 4.5, seed + 5) * 0.75 + noise(x / 1.6, z / 1.6, seed + 6) * 0.25) * (kind === 'wood' ? 1 : 1 - smooth(0.6, 1, f)) * 0.9 : 0;
  return clamp(Math.max(1 - smooth(-0.2, 0.3, h - edge), steep, worn), 0, 1) * (1 - smooth(0.9, 1, f));
}

export const slopeForm = (kind: SlopeStyle, t: number) => STYLES[kind].form(clamp(t, 0, 1));

export function slopeProfile(kind: SlopeStyle, run: number, lo: number, hi: number, n = 8): [number, number][] {
  return Array.from({ length: n + 1 }, (_, i) => [(run * i) / n, lerp(lo, hi, slopeForm(kind, i / n))]);
}

export function relieved(F: BankFace, o: SlopeOptions = {}): BankFace {
  const st = STYLES[o.kind ?? 'meadow'], A = o.relief ?? st.relief, seed = seedOf(o.seed), taper = o.taper ?? 2;
  if (A <= 0) return F;
  return {
    ...F,
    y(x, z, s, d) {
      const [a, b] = F.span(s), f = (d - a) / (b - a || 1e-3);
      const hold = Math.sin(Math.PI * clamp(f, 0, 1)) * (taper > 0 ? smooth(0, taper, Math.min(s - F.s0, F.s1 - s)) : 1);
      const hump = noise(x / 2.6, z / 2.6, seed) - 0.5 + 0.4 * (noise(x / 1.1, z / 1.1, seed + 1) - 0.5);
      const rill = st.patch > 0.5 ? -Math.max(0, noise(s / 1.7, f * 0.8, seed + 2) - 0.62) * 3 : 0;
      return F.y(x, z, s, d) + A * hold * Math.max(0, hump * 1.6 + rill + 0.4);
    },
  };
}

export function drawSlope(o: Sink, F: BankFace, opt: SlopeOptions = {}) {
  const kind = opt.kind ?? 'meadow', st = STYLES[kind], bare = opt.bare ?? st.bare, seed = seedOf(opt.seed), grav = opt.gravel ?? st.gravel;
  const long = clamp(Math.sqrt((F.s1 - F.s0) / 50), 1, 2);
  const [s0, s1] = opt.range ?? [F.s0, F.s1], step = lodStep(o, opt.step ?? 0.8 * long), RF = relieved(F, opt);
  const G = grid(RF, s0, s1, step, o.lod ? 2 : !o.near ? 3 : clamp(Math.round(width(F) / step), 4, 12), long > 1.25 || width(F) < 3 ? 2 : 1);
  const footOf = (top: number) => opt.bare ?? Math.max(bare, top * bare * 0.6);
  for (const c of G) for (const q of c) {
    const h = q.y - q.w;
    q.a = bareness(kind, seed, footOf(c[c.length - 1].y - q.w), q.x, q.z, h, q.f, q.n[1]);
    q.b = grav > 0 ? 0.75 * (1 - smooth(0, kind === 'swale' ? 0.3 : 0.18, h)) * smooth(0.75 - grav * 0.6, 0.95 - grav * 0.6, noise(q.x / 4, q.z / 4, seed + 8)) : 0;
    q.l = (1 - 0.45 * wetness(h, 0.3)) * (kind === 'mulch' ? 0.7 : kind === 'wood' ? 0.85 : 1) * lerp(0.92 + 0.14 * noise(q.x / 6, q.z / 6, seed + 7), 1, smooth(0.8, 1, q.f));
  }
  if (opt.dress) for (const c of G) for (const q of c) opt.dress(q);
  lay(o, F, G, opt.style);
  const tufts = st.tufts * (opt.tufts ?? 1) || (opt.tufts ?? 0) * 2;
  if (tufts <= 0 || !grows(o, opt.style)) return;
  const mid = G[G.length >> 1], foot = footOf(mid[mid.length - 1].y - mid[0].w), reach = opt.reach ?? (kind === 'rough' ? 3 : Infinity), taper = opt.taper ?? 2;
  drawGrowth(o, RF, {
    style: opt.style, seed: seed + 50, range: [s0, s1], clear: opt.clear, density: tufts, height: st.tall || 0.55, flowers: st.bloom, shrubs: st.bush, dry: kind === 'rough' ? 0.12 : 0.06, clump: kind === 'swale' || kind === 'meadow' || kind === 'rough' ? 0.25 : 0.55, leafy: kind === 'wood' || kind === 'earth' ? 0.12 : kind === 'rough' ? 0.06 : 0,
    where: (x, z, s, d, f) => {
      const [a] = F.span(s), off = Math.abs(d - a), y = F.y(x, z, s, d);
      const ends = taper > 0 ? smooth(0, taper, Math.min(s - F.s0, F.s1 - s)) : 1;
      const lim = Math.min(1 - smooth(0.75, 1, f), reach < 1e3 ? 1 - smooth(reach * 0.7, reach * 1.15, off + (noise(x / 4, z / 4, seed) - 0.5)) : 1);
      return ends * lim * (1 - smooth(0.45, 0.85, bareness(kind, seed, foot, x, z, y - F.water(s), f, 1)));
    },
  });
}


export interface RiprapOptions extends Common {
  size?: number;
  cover?: number;
  max?: number;
  taper?: number;
  backing?: boolean;
  overgrown?: number;
  shape?: StoneShape;
  surface?: BankSurface;
}

export function drawRiprap(o: Sink, F: BankFace, opt: RiprapOptions = {}) {
  const size = opt.size ?? 0.65, seed = seedOf(opt.seed), taper = opt.taper ?? 2.5, [s0, s1] = opt.range ?? [F.s0, F.s1], grown = opt.overgrown ?? 0.25;
  const W = width(F), fade = (s: number) => (taper > 0 ? smooth(0, Math.min(taper, (F.s1 - F.s0) / 3), Math.min(s - F.s0, F.s1 - s)) : 1);
  const keep = (s: number, f: number, x: number, z: number) => {
    const e = fade(s), top = (1 - grown * 0.6) * (0.35 + 0.65 * e) + (grown > 0 ? (noise(x / 2.2, z / 2.2, seed + 9) - 0.5) * 0.35 : 0.2);
    return Math.min(smooth(0, 0.3, e), 1 - smooth(top - 0.2, top + 0.05, f));
  };
  if (opt.backing ?? true) {
    const step = lodStep(o, 0.6), G = grid(F, s0, s1, step, o.lod ? 2 : !o.near ? 3 : clamp(Math.round(W / step), 4, 8));
    for (const c of G) for (const q of c) {
      const k = keep(q.s, q.f, q.x, q.z);
      q.b = smooth(0.2, 0.8, k); q.a = smooth(0, 0.5, k) * 0.7;
      q.l = (o.lod || !o.near ? 1.1 : 0.85) * (1 - 0.4 * wetness(q.y - q.w));
    }
    if (opt.dress) for (const c of G) for (const q of c) opt.dress(q);
    lay(o, F, G, opt.style, true, 'soil', 'gravel', 1.4);
  }
  if (o.lod) return;
  const cover = (opt.cover ?? 1) * (o.quality === 'low' ? 0.3 : o.quality === 'medium' ? 0.7 : 1);
  let pitch = (size * 0.72) / Math.sqrt(Math.max(0.05, cover));
  const total = ((F.s1 - F.s0) * W) / (pitch * pitch), max = opt.max ?? 320;
  if (total > max) pitch *= Math.sqrt(total / max);
  const rows = Math.max(1, Math.round(W / pitch)), fine = o.quality !== 'medium' && o.quality !== 'low';
  for (let i = Math.max(0, Math.floor((s0 - F.s0) / pitch) - 1); F.s0 + i * pitch < s1; i++) for (let j = 0; j < rows; j++) {
    const s = F.s0 + (i + 0.05 + 0.7 * hash2(i, j, seed) + (j & 1) * 0.3) * pitch;
    if (s < s0 || s >= s1 || s > F.s1 || F.skip?.(s)) continue;
    const [a, b] = F.span(s), f = (j + 0.15 + 0.7 * hash2(i, j, seed + 1)) / rows, d = lerp(a, b, f), q = hash2(i, j, seed + 2);
    const [x, z] = F.at(s, d), kp = keep(s, f, x, z);
    if (q > kp * 1.25 || (opt.blocked?.(x, z))) continue;
    const r5 = hash2(i, j, seed + 5), r6 = hash2(i, j, seed + 6);
    const y = F.y(x, z, s, d), len = size * lerp(1.3, 0.8, f) * (0.7 + 0.65 * hash2(i, j, seed + 3)) * (0.75 + 0.25 * kp);
    const e = (b - a) * 0.08, [x2, z2] = F.at(s, d + e), run = Math.hypot(x2 - x, z2 - z) || 1, g = ((F.y(x2, z2, s, d + e) - y) / run) * 0.8;
    const big = len > size * 1.45;
    if (!big && !o.near && o.quality !== 'low') continue;
    stone(big || !o.near ? o.mid : o.fine(x, z), x, y, z, {
      size: len, shape: opt.shape ?? (hash2(i, j, seed + 4) < 0.4 ? 'slab' : 'block'), up: [(-(x2 - x) / run) * g + (r5 - 0.5) * 0.7, 1, (-(z2 - z) / run) * g + (r6 - 0.5) * 0.7],
      flat: 0.85 + r6 * 0.4, bury: 0.36 + r5 * 0.15, water: F.water(s), detail: o.near && fine && (big || (len > size * 1.2 && r5 < 0.5)) ? 1 : 0, surface: opt.surface, style: opt.style, seed: Math.floor(q * 1e6),
    });
  }
  if (grown > 0) drawGrowth(o, F, { style: opt.style, seed: seed + 60, range: [s0, s1], clear: opt.clear, density: 1.5 * grown * 3, height: 0.5, flowers: 0.1, where: (x, z, s, _d, f) => 1 - smooth(0.3, 0.9, keep(s, f, x, z)) + 0.06 });
}

export interface Boulder { x: number; y: number; z: number; size: number; height: number; yaw: number; shape: StoneShape; seed: number }

export function boulderAt(x: number, z: number, ground: (x: number, z: number) => number, size = 1.2, shape: StoneShape = 'block', yaw?: number): Boulder {
  const e = size * 0.3, seed = Math.floor(hash2(Math.round(x * 20), Math.round(z * 20), 13) * 1e6);
  const y = Math.min(ground(x, z), ground(x + e, z), ground(x - e, z), ground(x, z + e), ground(x, z - e));
  return { x, y, z, size, height: riseOf(shape, size), yaw: yaw ?? (seed % 628) / 100, shape, seed };
}

export function boulderGroup(x: number, z: number, ground: (x: number, z: number) => number, o: { size?: number; count?: number; shape?: StoneShape; dir?: XZ; ok?: (x: number, z: number, r: number) => boolean; seed?: string | number } = {}): Boulder[] {
  const R = rng(seedOf(o.seed ?? `${Math.round(x * 10)},${Math.round(z * 10)}`)), size = o.size ?? 1.3, n = o.count ?? 3 + Math.floor(R() * 3), shape = o.shape ?? 'block';
  const a0 = o.dir ? Math.atan2(o.dir[1], o.dir[0]) : R() * 6.28, out: Boulder[] = [];
  for (let t = 0; out.length < n && t < n * 6; t++) {
    const first = !out.length, len = first ? size : size * (0.35 + R() * 0.4), a = a0 + (t % 2) * Math.PI + (R() - 0.5) * 1.8, d = first ? 0 : size * (0.55 + R() * 0.35 + t * 0.03);
    const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
    if (o.ok && !o.ok(px, pz, len / 2)) { if (first) return out; continue; }
    if (out.some((b) => Math.hypot(b.x - px, b.z - pz) < (b.size + len) * 0.4)) continue;
    out.push(boulderAt(px, pz, ground, len, !first && shape === 'block' && R() < 0.3 ? 'slab' : shape, -a0 + (R() - 0.5) * 1.2));
  }
  return out;
}

export function drawBoulders(o: Sink, list: readonly Boulder[], opt: { water?: number | ((x: number, z: number) => number); surface?: BankSurface; style?: BankStyle; moss?: number } = {}) {
  for (const b of list) {
    if (o.lod && (b.size < 1.4 || b.seed % 2)) continue;
    const water = typeof opt.water === 'function' ? opt.water(b.x, b.z) : opt.water;
    if (b.size < 0.8 && !o.near) continue;
    stone(b.size > 1.6 ? o.big : b.size < 0.8 ? o.fine(b.x, b.z) : o.mid, b.x, b.y, b.z, { size: b.size, shape: b.shape, yaw: b.yaw, seed: b.seed, bury: 0.3, water, detail: o.lod || !o.near ? 0 : b.size > 1.1 ? 2 : 1, surface: opt.surface, style: opt.style, moss: opt.moss ?? 0.35 });
  }
}

export const rocksInWater = (list: readonly Boulder[], water: (x: number, z: number) => number) =>
  list.filter((b) => b.y < water(b.x, b.z) && b.y + b.height > water(b.x, b.z) - 0.1).map((b) => ({ at: [b.x, b.z] as XZ, r: b.size * 0.42, top: b.y + b.height }));


export interface BarOptions {
  s: number; length: number;
  reach: number;
  rise?: number;
  grass?: number;
  silt?: number;
  cobbles?: number;
  style?: BankStyle;
  seed?: string | number;
}

export function barShape(F: BankFace, opt: BarOptions): BankFace & { waterline: XZ[] } {
  const seed = seedOf(opt.seed), rise = opt.rise ?? 0.16, s0 = Math.max(F.s0, opt.s - opt.length / 2), s1 = Math.min(F.s1, opt.s + opt.length / 2);
  const swell = (s: number) => Math.sin(Math.PI * clamp((s - s0) / Math.max(1e-3, s1 - s0), 0, 1) ** 0.75) ** 0.8;
  const dir = (s: number) => { const [a, b] = F.span(s); return { a, g: Math.sign(b - a) || 1, r: Math.max(0.05, Math.min(Math.abs(b - a) * 0.8, opt.reach * swell(s) * (0.75 + 0.4 * noise(s / 3.5, 1, seed) + 0.15 * noise(s / 1.2, 5, seed)))) }; };
  const y = (x: number, z: number, s: number, d: number) => {
    const { a, g, r } = dir(s), f = clamp(((d - a) * g) / r, 0, 1), bedY = F.y(x, z, s, d), w = F.water(s), k = swell(s);
    const crown = w + rise * k * (1 - f * f) + 0.06 * (noise(x / 1.8, z / 1.8, seed + 1) - 0.5) - 0.16 * smooth(0.45, 1, f) - 0.2 * (1 - smooth(0, 0.35, k));
    return Math.max(bedY - 0.03, lerp(crown, bedY - 0.03, smooth(0.8, 1, f)));
  };
  const waterline: XZ[] = [];
  for (let i = 0; i <= 16; i++) {
    const s = lerp(s0, s1, i / 16), { a, g, r } = dir(s);
    let d = a;
    for (let j = 20; j > 0; j--) { const e = a + (g * r * j) / 20, [x, z] = F.at(s, e); if (y(x, z, s, e) > F.water(s)) { d = e; break; } }
    waterline.push(F.at(s, d));
  }
  return { s0, s1, at: (s, d) => F.at(s, d), water: (s) => F.water(s), span: (s) => { const { a, g, r } = dir(s); return [a - g * 0.3, a + g * r]; }, y, waterline };
}

export function drawBar(o: Sink, F: BankFace, opt: BarOptions) {
  const B = barShape(F, opt), seed = seedOf(opt.seed), grass = opt.grass ?? 0.3, silt = opt.silt ?? 0.5, rise = opt.rise ?? 0.16;
  if (B.s1 - B.s0 < 0.5) return;
  const G = grid(B, B.s0, B.s1, lodStep(o, 0.5), o.lod ? 3 : 9);
  const green = (x: number, z: number, h: number, f: number) => (grass > 0 ? clamp(smooth(rise * 0.2, rise * 0.7, h) * (1 - smooth(0.3 + grass * 0.3, 0.75 + grass * 0.15, f)) * smooth(0.75 - grass * 0.6, 0.95 - grass * 0.6, noise(x / 2.5, z / 2.5, seed + 3)) * 1.3, 0, 1) : 0);
  for (const c of G) for (const q of c) {
    const h = q.y - q.w, g = green(q.x, q.z, h, q.f), t = (q.s - B.s0) / (B.s1 - B.s0);
    q.a = 1 - g;
    q.b = (1 - g) * clamp(1.1 - silt * 0.8 - t * 0.35 + (noise(q.x / 2, q.z / 2, seed + 4) - 0.5) * 0.5 + q.f * 0.4, 0, 0.9);
    q.l = (1.05 - 0.45 * wetness(h, 0.06)) * (0.9 + 0.2 * noise(q.x, q.z, seed + 2));
  }
  lay(o, B, G, opt.style, false, 'silt', 'gravel', 1.1);
  if (grass > 0) drawGrowth(o, B, { style: opt.style, seed: seed + 70, density: 3 + grass * 4, height: 0.55, flowers: 0.1, above: 0.02, below: rise + 0.1, clump: 0.25, where: (x, z, s, d, f) => green(x, z, B.y(x, z, s, d) - B.water(s), f) + grass * 0.3 });
  if (!o.near) return;
  const R = rng(seed), n = opt.cobbles ?? Math.min(110, Math.round((B.s1 - B.s0) * opt.reach * 3));
  for (let i = 0; i < n; i++) {
    const s = lerp(B.s0, B.s1, R() ** 1.4), [a, b] = B.span(s), d = lerp(a, b, 0.15 + R() * 0.75), [x, z] = B.at(s, d), y = B.y(x, z, s, d), r = R();
    if (y < F.y(x, z, s, d) + 0.02) continue;
    stone(o.fine(x, z), x, y, z, { size: 0.12 + r * r * 0.32, shape: i % 3 ? 'round' : 'slab', detail: 0, bury: 0.4, water: F.water(s), style: opt.style, seed: seed + i });
  }
}

export interface CobbleOptions extends Common {
  size?: number;
  cover?: number;
  max?: number;
  silt?: number;
  taper?: number;
  surface?: BankSurface;
}

export function drawCobbles(o: Sink, F: BankFace, opt: CobbleOptions = {}) {
  const seed = seedOf(opt.seed), [s0, s1] = opt.range ?? [F.s0, F.s1], W = width(F), size = opt.size ?? 0.26, silt = opt.silt ?? 0.2, taper = opt.taper ?? 2;
  const keep = (s: number, f: number, x: number, z: number) => {
    const e = taper > 0 ? smooth(0, Math.min(taper, (F.s1 - F.s0) / 3), Math.min(s - F.s0, F.s1 - s)) : 1;
    const top = (0.8 + (noise(x / 2.5, z / 2.5, seed + 1) - 0.5) * 0.6) * (0.3 + 0.7 * e);
    return Math.min(smooth(0, 0.25, e), 1 - smooth(top - 0.15, top + 0.1, f));
  };
  const step = lodStep(o, clamp(0.6 * Math.sqrt((F.s1 - F.s0) / 40), 0.6, 1.5)), G = grid(F, s0, s1, step, o.lod ? 2 : !o.near ? 3 : clamp(Math.round(W / step), 4, 6));
  for (const c of G) for (const q of c) {
    const k = keep(q.s, q.f, q.x, q.z), n = noise(q.x / 3, q.z / 3, seed + 2);
    q.a = k; q.b = k * clamp(0.95 - silt + (n - 0.5) * 0.7, 0, 0.85); q.c = q.f > 0.99 ? 0 : smooth(0, 0.6, k);
    q.l = (1.05 - 0.45 * wetness(q.y - q.w, 0.1)) * (0.9 + 0.25 * noise(q.x / 1.5, q.z / 1.5, seed + 3));
  }
  if (opt.dress) for (const c of G) for (const q of c) opt.dress(q);
  lay(o, F, G, opt.style, false, 'silt', 'gravel', 1.1);
  if (!o.near) return;
  const cover = (opt.cover ?? 0.6) * (o.quality === 'medium' ? 0.6 : 1);
  if (cover <= 0) return;
  let pitch = (size * 1.05) / Math.sqrt(cover);
  const total = ((F.s1 - F.s0) * W) / (pitch * pitch), max = opt.max ?? 450;
  if (total > max) pitch *= Math.sqrt(total / max);
  const rows = Math.max(1, Math.round(W / pitch));
  for (let i = Math.max(0, Math.floor((s0 - F.s0) / pitch)); F.s0 + i * pitch < s1; i++) for (let j = 0; j < rows; j++) {
    const s = F.s0 + (i + hash2(i, j, seed + 4)) * pitch;
    if (s < s0 || s >= s1 || F.skip?.(s)) continue;
    const [a, b] = F.span(s), f = (j + hash2(i, j, seed + 5)) / rows, d = lerp(a, b, f), [x, z] = F.at(s, d), q = hash2(i, j, seed + 6), r = hash2(i, j, seed + 7);
    if (q > keep(s, f, x, z) * (0.4 + noise(x / 2, z / 2, seed + 8)) || opt.blocked?.(x, z)) continue;
    stone(o.fine(x, z), x, F.y(x, z, s, d), z, { size: size * (0.6 + r * r * 1.3), shape: r > 0.7 ? 'slab' : 'round', detail: 0, bury: 0.4, water: F.water(s), surface: opt.surface ?? (q < 0.4 ? opt.style?.stone : 'fieldstone'), style: opt.style, seed: Math.floor(q * 1e6) });
  }
}

export interface BedOptions extends Common {
  gravel?: number;
  stones?: number;
  max?: number;
  step?: number;
}

export function drawBed(o: Sink, F: BankFace, opt: BedOptions = {}) {
  const seed = seedOf(opt.seed), [s0, s1] = opt.range ?? [F.s0, F.s1], W = width(F), step = lodStep(o, opt.step ?? 1), g = opt.gravel ?? 0.5;
  const G = grid(F, s0, s1, step, clamp(Math.round(W / step), 2, 12));
  for (const c of G) for (const q of c) {
    q.a = 1; q.b = clamp(0.5 + (noise(q.s / 9, q.d / 3, seed) * 0.7 + Math.sin(Math.PI * q.f) * 0.3 + g - 1) * 3, 0, 1);
    q.l = lerp(0.8, 0.45, smooth(0, 1.2, q.w - q.y));
  }
  if (opt.dress) for (const c of G) for (const q of c) opt.dress(q);
  lay(o, F, G, opt.style, false, 'silt', 'cobble', 0.7);
  const per = opt.stones ?? 0.15;
  if (!o.near || per <= 0) return;
  const pitch = Math.max(Math.sqrt(1 / per), Math.sqrt(((F.s1 - F.s0) * W) / (opt.max ?? 120))), rows = Math.max(1, Math.round(W / pitch));
  for (let i = Math.max(0, Math.floor((s0 - F.s0) / pitch)); F.s0 + i * pitch < s1; i++) for (let j = 0; j < rows; j++) {
    const s = F.s0 + (i + hash2(i, j, seed + 5)) * pitch;
    if (s < s0 || s >= s1 || F.skip?.(s)) continue;
    const [a, b] = F.span(s), d = lerp(a, b, (j + hash2(i, j, seed + 6)) / rows), [x, z] = F.at(s, d), q = hash2(i, j, seed + 7);
    stone(o.fine(x, z), x, F.y(x, z, s, d), z, { size: 0.18 + q ** 3 * 0.5, shape: q > 0.5 ? 'round' : 'slab', detail: 0, bury: 0.4, water: F.water(s), style: opt.style, seed: Math.floor(q * 1e6) });
  }
}

export function drawRiffle(o: Sink, F: BankFace, s: number, opt: { size?: number; bow?: number; rows?: number; lift?: number; surface?: BankSurface; style?: BankStyle; seed?: string | number } = {}) {
  if (o.lod) return;
  const R = rng(seedOf(opt.seed ?? Math.round(s * 10))), size = opt.size ?? 0.7, [a, b] = F.span(s), rows = opt.rows ?? 1, n = Math.max(2, Math.round((Math.abs(b - a) / (size * 0.8)) * (rows > 1 ? rows * 1.4 : 1)));
  for (let i = 0; i < n; i++) {
    const f = clamp((i + R() * 1.6 - 0.3) / n, 0.02, 0.98), spread = rows > 1 ? (R() + R() - 1) * rows * size * 0.55 : (R() - 0.5) * 0.7;
    const t = clamp(s + spread + (opt.bow ?? -0.8) * Math.sin(Math.PI * f), F.s0, F.s1), d = lerp(a, b, f), [x, z] = F.at(t, d);
    const y = F.y(x, z, t, d), w = F.water(t), len = size * (0.55 + R() ** 1.3 * 1.1), want = w - y + (opt.lift ?? 0.05) - Math.abs(spread) * 0.1 + (R() - 0.5) * 0.3, skip = R() < 0.1, sd = Math.floor(R() * 1e6), tilt = (R() - 0.5) * 0.5;
    if (skip) continue;
    const shape: StoneShape = sd % 5 === 0 ? 'round' : sd % 5 < 3 ? 'slab' : 'block';
    const flat = clamp(want / riseOf(shape, len), 0.6, shape === 'slab' ? 2 : 1.6), seat = Math.max(y, y + want - riseOf(shape, len) * flat);
    stone(o.mid, x, seat, z, { size: len, shape, flat, bury: 0.3, water: w, up: [tilt, 1, -tilt * 0.6], detail: o.near ? 1 : 0, surface: opt.surface ?? (shape === 'round' ? opt.style?.stone : undefined), style: opt.style, seed: sd });
  }
}

export function faceCollider(F: BankFace, step = 1, range: [number, number] = [F.s0, F.s1]) {
  const G = grid(F, range[0], range[1], step, clamp(Math.round(width(F) / step), 1, 10)), rows = G[0].length, pos: number[] = [], idx: number[] = [];
  for (const c of G) for (const q of c) pos.push(q.x, q.y, q.z);
  const A = G[0][0], B = G[1][0], C = G[0][1], flip = (B.x - A.x) * (C.z - A.z) - (B.z - A.z) * (C.x - A.x) > 0;
  for (let i = 0; i < G.length - 1; i++) for (let j = 0; j < rows - 1; j++) {
    const a = i * rows + j, b = a + rows, c = b + 1, d = a + 1;
    if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d);
  }
  return { pos, idx };
}


export interface Stretch { run?: Run; s0?: number; s1?: number }
type Sides = Side | 'both';
const sidesOf = (s: Sides): Side[] => (s === 'both' ? ['left', 'right'] : [s]);
const idx = (s: Side) => (s === 'right' ? 1 : 0);

export function surfaceAt(c: Creek, x: number, z: number): number {
  for (let i = c.patches.length - 1; i >= 0; i--) { const y = c.patches[i].at(x, z); if (!Number.isNaN(y)) return y; }
  for (const r of c.runs) {
    const l = r.locate(x, z);
    if (l.s <= 0 || l.s >= r.len) continue;
    const q = r.section(l.s), h = q.halves[l.o < 0 ? 0 : 1], o = Math.abs(l.o);
    if (o > h.o[RIM]) continue;
    if (c.mode === 'lowered') return heightOn(h, o);
    if (o >= h.o[SHORE]) return Math.max(c.grade(x, z), heightOn(h, o));
    return h.y[SHORE] - 0.3;
  }
  return c.ground(x, z);
}

const levelOf = (c: Creek, q: Section, k: number) => (c.mode === 'grade' ? q.halves[k].y[SHORE] + 0.02 : q.level);

function underDeck(c: Creek) {
  const list = c.bridges.map((b) => ({ b, a: b.at(0), e: b.at(b.len) }));
  return (x: number, z: number, pad = 0.5) => list.some(({ b, a, e }) => {
    const dx = e[0] - a[0], dz = e[2] - a[2], l = Math.hypot(dx, dz) || 1, t = ((x - a[0]) * dx + (z - a[2]) * dz) / l, o = ((z - a[2]) * dx - (x - a[0]) * dz) / l;
    return (t > -pad && t < l + pad && o > -b.outer[0] - pad && o < b.outer[1] + pad) || (!!b.disc && Math.hypot(x - b.disc.at[0], z - b.disc.at[1]) < b.disc.r + pad);
  });
}

function taken(c: Creek, x: number, z: number, r = 0.3) {
  for (const e of c.exits) {
    const l = e.run.locate(x, z);
    if (l.s < e.s0 - r - 0.5 || l.s > e.s2 + r + 0.5 || (l.o < 0) !== (e.side === 'left')) continue;
    const h = e.run.section(l.s).halves[l.o < 0 ? 0 : 1], d = Math.abs(l.o) - h.o[SHORE];
    if (d > -1.6 - r && d < h.o[RIM] - h.o[SHORE] + 1 + r) return true;
  }
  return c.walks.any && c.walks.near(x, z, r, c.ground(x, z) + 0.2);
}
const patchedAt = (c: Creek, x: number, z: number) => { for (let i = c.patches.length - 1; i >= 0; i--) { const y = c.patches[i].at(x, z); if (!Number.isNaN(y)) return y; } return NaN; };

function sections(run: Run) {
  let at = NaN, q = run.secs[0];
  return (s: number) => (s === at ? q : (at = s, (q = run.section(s))));
}

export function faceOf(c: Creek, run: Run, side: Side, o: { s0?: number; s1?: number; d0?: number; d1?: number; follow?: boolean } = {}): BankFace {
  const k = idx(side), sec = sections(run), grade = c.mode === 'grade', s0 = clamp(o.s0 ?? 0, 0, run.len), s1 = clamp(o.s1 ?? run.len, s0, run.len);
  const custom = o.d0 !== undefined || o.d1 !== undefined;
  const lo = (h: Half) => o.d0 ?? (grade ? 0 : Math.max(-0.8, h.o[FOOT] - h.o[SHORE]));
  const hi = (h: Half) => o.d1 ?? h.o[RIM] - h.o[SHORE];
  const pts = grade ? [SHORE, 3, 4, 5, 6, 7, RIM] : [-1, SHORE, 3, 4, 5, 6, 7, RIM];
  const rows = (s: number) => {
    const h = sec(s).halves[k], at = pts.map((j) => (j < 0 ? lo(h) : h.o[j] - h.o[SHORE])), out = [at[0]];
    for (let i = 1; i < at.length; i++) out.push((at[i - 1] + at[i]) / 2, at[i]);
    return out;
  };
  const deck = grade ? underDeck(c) : null;
  return {
    s0, s1, u0: run.secs[0].st.s + k * 37,
    stations: run.secs.map((q) => q.s),
    rows: custom ? undefined : rows,
    span: (s) => { const h = sec(s).halves[k]; return [lo(h), hi(h)]; },
    at: (s, d) => { const q = sec(s); return onHalf(q, k, q.halves[k].o[SHORE] + d); },
    y: (x, z, s, d) => {
      const h = sec(s).halves[k], oo = h.o[SHORE] + d;
      if (o.follow && c.patches.length) { const y = patchedAt(c, x, z); if (!Number.isNaN(y)) return y; }
      if (oo > h.o[RIM]) return c.ground(x, z);
      return grade ? Math.max(heightOn(h, oo), c.grade(x, z)) : heightOn(h, oo);
    },
    water: (s) => levelOf(c, sec(s), k),
    skip: (s) => {
      const q = sec(s), h = q.halves[k], [x, z] = onHalf(q, k, h.o[SHORE] + 0.3);
      if (c.patches.some((p) => p.has(x, z))) return !o.follow;
      if (!custom && (!soft(h.edge) || h.riser.some(Boolean))) return true;
      return grade && (c.onWay(x, z, 0.2) || c.M.F.inBuilding(x, z) || deck!(x, z));
    },
  };
}

export function channelOf(c: Creek, run: Run, from: Side = 'left', o: { s0?: number; s1?: number; follow?: boolean } = {}): BankFace {
  const sec = sections(run), g = from === 'left' ? 1 : -1, k = idx(from);
  const off = (q: Section, d: number) => g * (d - q.halves[k].o[SHORE]);
  return {
    s0: clamp(o.s0 ?? 0, 0, run.len), s1: clamp(o.s1 ?? run.len, 0, run.len), u0: run.secs[0].st.s, stations: run.secs.map((q) => q.s),
    span: (s) => { const q = sec(s); return [0, q.halves[0].o[SHORE] + q.halves[1].o[SHORE]]; },
    at: (s, d) => { const q = sec(s); return across(q.st, off(q, d)); },
    y: (x, z, s, d) => { if (o.follow && c.patches.length) { const y = patchedAt(c, x, z); if (!Number.isNaN(y)) return y; } const q = sec(s), oo = off(q, d); return c.mode === 'grade' ? levelOf(c, q, k) - 0.3 : heightOn(q.halves[oo < 0 ? 0 : 1], Math.abs(oo)); },
    water: (s) => levelOf(c, sec(s), k),
    skip: (s) => { const q = sec(s); return !o.follow && c.patches.some((p) => p.has(q.st.x, q.st.z)); },
  };
}

const RUN: Record<SlopeStyle, number> = { mown: 2.4, meadow: 1.8, rough: 3, swale: 3.5, earth: 1.3, wood: 1.5, cut: 1.1, mulch: 1.8 };

export function spec(kind: SlopeStyle = 'meadow', o: Omit<BankSpec, 'profile'> & { run?: number; shift?: number; replace?: boolean; wander?: number } = {}): BankSpec {
  const { run, shift, replace, wander = 0.25, ...rest } = o, seed = seedOf(kind);
  return { ...rest, profile: (at: BankAt): Profile => {
    const drop = Math.max(0.3, at.ground - at.level), n = noise(at.x / 14, at.z / 14, seed) - 0.5;
    const R = clamp((run ?? drop * RUN[kind]) * (1 + n * wander * 2), 0.8, 7.5);
    const shape = (kind === 'swale' ? [0.08, 0.28, 0.45, 0.62, 0.8] : [0.12, 0.28, 0.46, 0.65, 0.83]).map((t): [number, number | null] => [R * t, Math.max(0.05, drop * slopeForm(kind, t))]);
    shape.push([R, null]);
    return { edge: kind === 'mown' ? 'mown' : 'natural', shift: shift === undefined ? undefined : shift + n * wander, shape, run: R, bare: !!replace };
  } };
}

const lifted = (F: BankFace, by: (s: number, f: number) => number): BankFace => ({ ...F, y: (x, z, s, d) => { const [a, b] = F.span(s); return F.y(x, z, s, d) + by(s, (d - a) / (b - a || 1)); } });

function deckShade(c: Creek) {
  const near = underDeck(c);
  return c.bridges.length ? (x: number, z: number) => (near(x, z, 0) ? 0.7 : near(x, z, 1) ? 0.85 : 1) : () => 1;
}

interface Dressed { F: BankFace; bare: boolean; dress: NonNullable<Common['dress']> }

function dressFace(c: Creek, run: Run, side: Side, o: Stretch, taper: number): Dressed {
  const k = idx(side), base = faceOf(c, run, side, o), mid = run.section((base.s0 + base.s1) / 2).halves[k], bare = mid.bare, shade = deckShade(c);
  const cut0 = base.s0 > 0.01, cut1 = base.s1 < run.len - 0.01;
  const ends = (s: number) => Math.min(cut0 ? smooth(0, taper, s - base.s0) : 1, cut1 ? smooth(0, taper, base.s1 - s) : 1);
  if (bare) return { F: base, bare, dress: (q) => { q.l *= shade(q.x, q.z); } };
  return {
    F: lifted(base, (s, f) => 0.035 + 0.01 * (1 - f)), bare,
    dress: (q) => { q.c = Math.min(ends(q.s), 1 - smooth(0.86, 1, q.f)); q.l *= shade(q.x, q.z); },
  };
}

function lip(c: Creek, o: Sink, run: Run, side: Side, s0: number, s1: number, F: BankFace) {
  if (c.mode !== 'lowered') return;
  const k = idx(side), ss = stationsOf(F, s0, s1, lodStep(o, 1.5)), g = surface(o, { layer: 'turf', ground: 'grass' }, 0, 0), t = c.M.t;
  let prev: number[] | null = null;
  for (const s of ss) {
    const q = run.section(s), h = q.halves[k];
    const row = [[0, 0], [0.4, 0.03], [0.8, -0.06]].map(([d, up]) => {
      const [x, z] = onHalf(q, k, h.o[RIM] + d), n = t.flat ? [0, 1, 0] : t.normal(x, z);
      g.c = [128 * lawnTone(x, z), 128 * lawnTone(x, z), 128 * lawnTone(x, z)];
      return g.v(x, d ? t.at(x, z) + up : h.y[RIM], z, n[0], n[1], n[2], x, z);
    });
    if (prev && !F.skip?.(s - 0.01)) for (let j = 0; j < 2; j++) { g.up(prev[j], row[j], row[j + 1]); g.up(prev[j], row[j + 1], prev[j + 1]); }
    prev = row;
  }
}

function halfBed(c: Creek, run: Run, side: Side, o: Stretch): BankFace {
  const F = channelOf(c, run, side, o), k = idx(side);
  return { ...F, span: (s) => [0, run.section(s).halves[k].o[SHORE]] };
}

function open(c: Creek) { const deck = underDeck(c); return (x: number, z: number) => !deck(x, z, 0.5) && !c.onWay(x, z, 0.4) && !taken(c, x, z); }
const blocked = (c: Creek) => (x: number, z: number) => taken(c, x, z, 0.4);

export function slope(c: Creek, side: Sides = 'both', o: SlopeOptions & Stretch = {}) {
  const style = o.style ?? styleFor(c);
  for (const run of o.run ? [o.run] : c.runs) for (const sd of sidesOf(side)) {
    const D = dressFace(c, run, sd, o, o.taper ?? 3);
    if (D.F.s1 - D.F.s0 < 0.5) continue;
    const opt: SlopeOptions = { seed: `${c.key}${sd}`, ...o, style, dress: D.dress, clear: open(c), taper: o.taper ?? 3 };
    const bed = D.bare && c.mode === 'lowered' ? halfBed(c, run, sd, o) : null;
    c.along((k, s0, s1) => {
      drawSlope(k, D.F, { ...opt, range: [s0, s1] });
      if (D.bare) lip(c, k, run, sd, s0, s1, D.F);
      if (bed) drawBed(k, bed, { style, range: [s0, s1], stones: 0.08, step: 2 });
    }, { run, s0: D.F.s0, s1: D.F.s1 });
  }
}

export function riprap(c: Creek, side: Sides = 'both', o: RiprapOptions & Stretch & { d0?: number; d1?: number } = {}) {
  const style = o.style ?? styleFor(c);
  for (const run of o.run ? [o.run] : c.runs) for (const sd of sidesOf(side)) {
    let D = dressFace(c, run, sd, o, o.taper ?? 2);
    if (o.d0 !== undefined || o.d1 !== undefined) { const F = lifted(faceOf(c, run, sd, { ...o, follow: true }), () => 0.06); D = { F, bare: false, dress: (q) => { q.c = smooth(0, 0.3, Math.max(q.a, q.b)); } }; }
    else if (!D.bare) D = { ...D, F: lifted(D.F, () => 0.03), dress: (q) => { q.c = smooth(0, 0.3, Math.max(q.a, q.b)); } };
    if (D.F.s1 - D.F.s0 < 0.5) continue;
    const opt: RiprapOptions = { seed: `${c.key}${sd}r${D.F.s0}`, ...o, style, dress: D.dress, clear: open(c), blocked: blocked(c) };
    const bed = D.bare && c.mode === 'lowered' ? halfBed(c, run, sd, o) : null;
    c.along((k, s0, s1) => {
      drawRiprap(k, D.F, { ...opt, range: [s0, s1] });
      if (D.bare) lip(c, k, run, sd, s0, s1, D.F);
      if (bed) drawBed(k, bed, { style, range: [s0, s1], stones: 0.08, step: 1.5, gravel: 0.8 });
    }, { run, s0: D.F.s0, s1: D.F.s1 });
  }
}

export function cobbles(c: Creek, side: Sides = 'both', o: CobbleOptions & Stretch & { d0?: number; d1?: number } = {}) {
  const style = o.style ?? styleFor(c), shade = deckShade(c);
  for (const run of o.run ? [o.run] : c.runs) for (const sd of sidesOf(side)) {
    const F = lifted(faceOf(c, run, sd, { s0: o.s0, s1: o.s1, d0: o.d0 ?? -0.6, d1: o.d1 ?? 1.2, follow: true }), () => 0.07);
    if (F.s1 - F.s0 < 0.5) continue;
    c.along((k, s0, s1) => drawCobbles(k, F, { seed: `${c.key}${sd}c`, ...o, style, range: [s0, s1], blocked: blocked(c), dress: (q) => { q.l *= shade(q.x, q.z); } }), { run, s0: F.s0, s1: F.s1 });
  }
}

export interface BoulderLook { surface?: BankSurface; style?: BankStyle; moss?: number; collide?: boolean }

export function place(c: Creek, list: Boulder[], o: BoulderLook = {}): Boulder[] {
  if (!list.length) return list;
  const water = new Map(list.map((b) => [`${b.x},${b.z}`, c.water(b.x, b.z)]));
  const style = o.style ?? styleFor(c);
  const free = (l: Boulder[]) => (c.exits.length ? l.filter((b) => !taken(c, b.x, b.z, b.size * 0.4)) : l);
  if (o.collide ?? true) c.later(() => { for (const b of free(list)) if (b.height > 0.35) c.post(b.x, b.y - 0.2, b.z, b.size * 0.36, b.height + 0.15, 'rock'); });
  for (let i = 0; i < list.length; i += 12) { const part = list.slice(i, i + 12); c.draw(part[0].x, part[0].z, (k) => drawBoulders(k, free(part), { ...o, style, water: (x, z) => water.get(`${x},${z}`) ?? -1e9 })); }
  return list;
}

const roomFor = (c: Creek) => { const deck = underDeck(c); return (x: number, z: number, r: number) => !c.onWay(x, z, r + 0.2) && !deck(x, z, r + 0.5) && !c.M.F.inBuilding(x, z, r); };

export function boulders(c: Creek, x: number, z: number, o: BoulderLook & { size?: number; count?: number; shape?: StoneShape; dir?: XZ; seed?: string | number } = {}): Boulder[] {
  return place(c, boulderGroup(x, z, (a, b) => surfaceAt(c, a, b), { ...o, ok: roomFor(c) }), o);
}

export function boulderRow(c: Creek, side: Sides = 'both', o: BoulderLook & Stretch & { every?: number; d0?: number; d1?: number; size?: number; count?: number; shape?: StoneShape; seed?: string | number } = {}): Boulder[] {
  const out: Boulder[] = [], every = o.every ?? 14;
  for (const run of o.run ? [o.run] : c.runs) for (const sd of sidesOf(side)) {
    const R = rng(seedOf(o.seed ?? `${c.key}${run.index}${sd}b`));
    for (let s = (o.s0 ?? 0) + every * (0.3 + R() * 0.5); s < (o.s1 ?? run.len) - 1; s += every * (0.6 + R() * 0.8)) {
      const [x, , z] = run.bank(s, sd).at(lerp(o.d0 ?? -0.3, o.d1 ?? 0.8, R())), m = run.centre(s);
      out.push(...boulders(c, x, z, { ...o, dir: [m.dx, m.dz], size: (o.size ?? 1.2) * (0.75 + R() * 0.5), seed: Math.floor(R() * 1e6) }));
    }
  }
  return out;
}

export interface Bar { y(x: number, z: number): number; waterline: XZ[]; crown: XZ[] }

export function bar(c: Creek, side: Side, o: BarOptions & { run?: Run }): Bar | undefined {
  if (c.mode !== 'lowered') return undefined;
  const run = o.run ?? c.run, F = lifted(channelOf(c, run, side, { follow: true }), () => 0.02), opt = { style: styleFor(c), seed: `${c.key}${o.s}`, ...o }, m = run.centre(o.s);
  c.draw(m.x, m.z, (k) => drawBar(k, F, opt));
  const B = barShape(F, opt), k = idx(side), inner: XZ[] = [], outer: XZ[] = [];
  for (let i = 0; i <= 10; i++) { const s = lerp(B.s0, B.s1, 0.2 + (i / 10) * 0.6), [a, b] = B.span(s); inner.push(B.at(s, Math.max(0.05, a))); outer.push(B.at(s, Math.max(0.15, lerp(a, b, 0.55)))); }
  return { waterline: B.waterline, crown: [...inner, ...outer.reverse()], y: (x, z) => {
    const l = run.locate(x, z), d = run.section(l.s).halves[k].o[SHORE] - (k ? l.o : -l.o);
    return l.s < B.s0 || l.s > B.s1 || d > B.span(l.s)[1] ? NaN : B.y(x, z, l.s, d);
  } };
}

export function bars(c: Creek, o: Omit<BarOptions, 's' | 'length' | 'reach'> & Stretch & { every?: number; length?: number; reach?: number } = {}): Bar[] {
  const out: Bar[] = [], every = o.every ?? 22, deck = underDeck(c);
  if (c.mode !== 'lowered') return out;
  for (const run of o.run ? [o.run] : c.runs) {
    const R = rng(seedOf(o.seed ?? `${c.key}${run.index}bars`)), end = o.s1 ?? run.len;
    let k = R() < 0.5 ? 0 : 1;
    for (let s = (o.s0 ?? 0) + every * (0.4 + R() * 0.3); s < end - every * 0.3; s += every * (0.75 + R() * 0.5), k = 1 - k) {
      const q = run.section(s), W = q.halves[0].o[SHORE] + q.halves[1].o[SHORE], length = (o.length ?? every * 0.6) * (0.75 + R() * 0.5);
      if (deck(q.st.x, q.st.z, length / 2)) continue;
      const b = bar(c, k ? 'right' : 'left', { grass: 0.6, ...o, run, s, length, reach: Math.min(W * 0.6, (o.reach ?? W * 0.35) * (0.75 + R() * 0.5)), seed: Math.floor(R() * 1e5) });
      if (b) out.push(b);
    }
  }
  return out;
}

export function bed(c: Creek, o: BedOptions & Stretch & { draw?: boolean } = {}) {
  if (c.mode !== 'lowered') return;
  const style = o.style ?? styleFor(c), shade = deckShade(c);
  for (const run of o.run ? [o.run] : c.runs) {
    const F = lifted(channelOf(c, run, 'left', { ...o, follow: true }), () => 0.03);
    c.along((k, s0, s1) => drawBed(k, F, { seed: c.key, ...o, style, range: [s0, s1], dress: (q) => { q.l *= shade(q.x, q.z); if (!o.draw) q.c = 0; } }), { run, s0: F.s0, s1: F.s1 });
  }
}

export function riffle(c: Creek, s: number, o: NonNullable<Parameters<typeof drawRiffle>[3]> & { run?: Run } = {}) {
  if (c.mode !== 'lowered') return;
  const run = o.run ?? c.run, F = channelOf(c, run, 'left', { follow: true }), m = run.centre(s), opt = { style: styleFor(c), ...o };
  c.draw(m.x, m.z, (k) => drawRiffle(k, F, s, opt));
}

export function growth(c: Creek, side: Sides = 'both', o: GrowthOptions & Stretch & { d0?: number; d1?: number } = {}) {
  const style = o.style ?? styleFor(c), clear = open(c);
  for (const run of o.run ? [o.run] : c.runs) for (const sd of sidesOf(side)) {
    const F = faceOf(c, run, sd, { s0: o.s0, s1: o.s1, d0: o.d0 ?? 0.1, d1: o.d1, follow: true });
    if (F.s1 - F.s0 < 0.5) continue;
    const G: BankFace = { ...F, y: (x, z) => surfaceAt(c, x, z) };
    c.along((k, s0, s1) => drawGrowth(k, G, { seed: `${c.key}${sd}g`, ...o, style, clear, range: [s0, s1] }), { run, s0: F.s0, s1: F.s1 });
  }
}

export function faceAlong(c: Creek, line: Path, d0: number, d1: number, o: { side?: 1 | -1; water?: number; y?(x: number, z: number): number } = {}): BankFace {
  const L = new Line(flatOf(line)), g = o.side ?? 1, [mx, mz] = L.pt(L.len / 2, 0), w = o.water ?? c.water(mx, mz);
  return { s0: 0, s1: L.len, span: () => [d0, d1], at: (s, d) => L.pt(clamp(s, 0, L.len), g * d), y: (x, z) => (o.y ? o.y(x, z) : surfaceAt(c, x, z)), water: () => w };
}

export function over(c: Creek, F: BankFace, draw: (o: Sink, F: BankFace, range: [number, number], style: BankStyle) => void, style = styleFor(c)) {
  const n = Math.max(1, Math.ceil((F.s1 - F.s0) / 24));
  for (let i = 0; i < n; i++) {
    const r: [number, number] = [lerp(F.s0, F.s1, i / n), lerp(F.s0, F.s1, (i + 1) / n)], m = (r[0] + r[1]) / 2, [x, z] = F.at(m, F.span(m)[0]);
    c.draw(x, z, (k) => draw(k, F, r, style));
  }
}

export interface EdgeOptions extends BoulderLook {
  size?: [number, number]; gaps?: number; shape?: StoneShape; seed?: string | number; max?: number;
  stray?: number;
  cluster?: number;
}

export function edgeAlong(c: Creek, line: Path, o: EdgeOptions = {}): Boulder[] {
  if (line.length < 2) return [];
  const seed = seedOf(o.seed ?? `${c.key}${Math.round(line[0][0])},${Math.round(line[0][1])}`);
  const L = new Line(flatOf(line)), R = rng(seed), [lo, hi] = o.size ?? [0.5, 1.5], out: Boulder[] = [], room = roomFor(c), max = o.max ?? 90, stray = o.stray ?? 0.45;
  const g = (a: number, b: number) => surfaceAt(c, a, b);
  const pace = Math.max(1, ((L.len / ((lo + hi) * 0.5)) * 1.1) / max);
  for (let s = R() * 0.5; s < L.len && out.length < max;) {
    const swell = noise(s / 6, 2, seed), len = lerp(lo, hi, clamp(swell * 1.3 - 0.35 + (R() - 0.4) * 0.6, 0, 1)), off = (R() - 0.5) * 2 * stray;
    const [x, z] = L.pt(s, off), [, , dx, dz] = L.at(s), gap = R() < (o.gaps ?? 0.15) * (1.6 - swell * 1.2), q = R();
    const at = s;
    s += len * (gap ? 2.5 + R() * 2 : 0.8 + R() * 0.45) * pace;
    if (gap || !room(x, z, len * 0.3)) continue;
    const yaw = -Math.atan2(dz, dx) + (R() - 0.5) * 1.4;
    out.push(boulderAt(x, z, g, len, o.shape ?? (q < 0.35 ? 'slab' : 'block'), yaw));
    if (len > (lo + hi) / 2 && R() < (o.cluster ?? 0.6)) for (let i = 0; i < 2 && out.length < max; i++) {
      const small = len * (0.35 + R() * 0.25), [u, v] = L.pt(clamp(at + (i ? 1 : -1) * len * 0.35, 0, L.len), off + (R() < 0.5 ? -1 : 1) * len * 0.45);
      if (room(u, v, small * 0.3)) out.push(boulderAt(u, v, g, small, o.shape ?? 'block'));
    }
  }
  return place(c, out, o);
}

export function boulderEdge(c: Creek, side: Sides = 'both', o: EdgeOptions & Stretch & { d?: number } = {}): Boulder[] {
  const out: Boulder[] = [];
  for (const run of o.run ? [o.run] : c.runs) for (const sd of sidesOf(side)) {
    const F = faceOf(c, run, sd, o), n = Math.max(1, Math.ceil((F.s1 - F.s0) / 2));
    out.push(...edgeAlong(c, Array.from({ length: n + 1 }, (_, i) => F.at(lerp(F.s0, F.s1, i / n), o.d ?? 0.1)), { seed: `${c.key}${run.index}${sd}e`, ...o }));
  }
  return out;
}

export interface LedgeOptions extends Common {
  courses?: number;
  rise?: number;
  setback?: number;
  depth?: number;
  taper?: number;
  surface?: BankSurface;
}

export function drawLedges(o: Sink, F: BankFace, opt: LedgeOptions = {}) {
  const seed = seedOf(opt.seed), [s0, s1] = opt.range ?? [F.s0, F.s1], n = opt.courses ?? 3, rise = opt.rise ?? 0.42, back = opt.setback ?? 0.55, deep = opt.depth ?? 0.9, taper = opt.taper ?? 3;
  const R = rng(seed + 1);
  for (let j = 0; j < n; j++) {
    const a0 = F.s0 + (taper * j) / n + R() * 0.6, a1 = F.s1 - (taper * j) / n - R() * 0.6;
    for (let s = a0; s < a1 - 0.3;) {
      const len = Math.min(a1 - s, 1.0 + R() * 1.5), m = s + len / 2, r = R(), r2 = R(), sd = Math.floor(R() * 1e6);
      s += len * 0.92;
      if (m < s0 || m >= s1 || F.skip?.(m) || (o.lod && r < 0.4) || opt.blocked?.(...F.at(m, F.span(m)[0]))) continue;
      const [a, b] = F.span(m), g = Math.sign(b - a) || 1, d = a + g * (j * back + deep * 0.4 + (r - 0.5) * 0.12);
      const [x, z] = F.at(m, d), [x1, z1] = F.at(m + 0.5, d), [fx, fz] = F.at(m, a), foot = Math.max(F.y(fx, fz, m, a), F.water(m) - 0.1);
      const [bx, bz] = F.at(m, d + g * deep * 0.5), behind = F.y(bx, bz, m, d + g * deep * 0.5);
      const top = Math.max(Math.min(foot + rise * (j + 1), behind + rise * 0.9), F.y(x, z, m, d) + 0.05) + (r2 - 0.5) * 0.08, hgt = rise * 1.5, S = len * 1.1;
      stone(o.mid, x, top - hgt, z, { size: S, shape: 'ledge', wide: (deep * 1.1) / (S * 0.8), flat: hgt / (HALF.ledge * 2 * S), bury: 0, yaw: -Math.atan2(z1 - z, x1 - x) + (r - 0.5) * 0.14, up: [(r - 0.5) * 0.06, 1, (r2 - 0.5) * 0.06], water: F.water(m), detail: o.lod || !o.near ? 0 : 1, surface: opt.surface, style: opt.style, seed: sd, moss: 0.2 });
    }
  }
}

export function ledges(c: Creek, side: Side, o: LedgeOptions & Stretch & { d0?: number } = {}) {
  const style = o.style ?? styleFor(c);
  for (const run of o.run ? [o.run] : c.runs) {
    const F = faceOf(c, run, side, { s0: o.s0, s1: o.s1, d0: o.d0 ?? -0.2, follow: true });
    if (F.s1 - F.s0 < 1) continue;
    c.along((k, s0, s1) => drawLedges(k, F, { seed: `${c.key}${side}l`, ...o, style, range: [s0, s1], blocked: blocked(c) }), { run, s0: F.s0, s1: F.s1 });
  }
}

export function cascade(c: Creek, line: Path, o: BoulderLook & { top: number; bottom: number; width?: number; steps?: number; size?: number; seed?: string | number }): Boulder[] {
  if (line.length < 2) return [];
  const L = new Line(flatOf(line)), W = o.width ?? 3, n = o.steps ?? Math.max(2, Math.round((o.top - o.bottom) / 0.65)), R = rng(seedOf(o.seed ?? `${c.key}cascade`)), size = o.size ?? 1.4;
  const out: Boulder[] = [], style = o.style ?? styleFor(c);
  const steps: { x: number; z: number; y: number; yaw: number; len: number; seed: number }[] = [];
  for (let i = 0; i < n; i++) {
    const s = ((i + 0.5) / n) * L.len, y = lerp(o.top, o.bottom, (i + 0.5) / n), [, , dx, dz] = L.at(s), across = Math.max(1, Math.round(W / 1.3));
    for (let j = 0; j < across; j++) {
      const [x, z] = L.pt(s + (R() - 0.5) * 0.4, ((j + 0.5) / across - 0.5) * W);
      steps.push({ x, z, y: y + (R() - 0.5) * 0.12, yaw: -Math.atan2(dx, -dz) + (R() - 0.5) * 0.3, len: (W / across) * 1.35, seed: Math.floor(R() * 1e6) });
    }
    for (const g of [-1, 1]) for (let t = 0; t < 2; t++) {
      const len = size * (t ? 0.6 + R() * 0.4 : 0.9 + R() * 0.5), [x, z] = L.pt(clamp(s + (t - 0.3) * (L.len / n) * 0.6, 0, L.len), g * (W / 2 + len * 0.3 + t * len * 0.6));
      const h = riseOf('block', len), seat = Math.min(y + 0.25 + R() * 0.4, Math.max(y - 0.3, surfaceAt(c, x, z)) + h) - h;
      out.push({ x, y: seat, z, size: len, height: h, yaw: R() * 6.28, shape: 'block', seed: Math.floor(R() * 1e6) });
    }
  }
  const [mx, mz] = L.pt(L.len / 2, 0), drop = (o.top - o.bottom) / n, run = L.len / n;
  const loose = Array.from({ length: Math.round(n * W * 0.8) }, (_, i) => {
    const t = i % 3 ? Math.floor(R() * n) : n - 1, len = 0.3 + R() * 0.5, [x, z] = L.pt(clamp(((t + 0.3 + R() * 0.7) / n) * L.len, 0, L.len), (R() - 0.5) * W);
    return { x, z, y: lerp(o.top, o.bottom, (t + 0.5) / n) - 0.05, len, seed: Math.floor(R() * 1e6) };
  });
  c.draw(mx, mz, (k) => {
    for (const q of steps) {
      if (k.lod && q.seed % 2) continue;
      const h = drop + 0.5, S = Math.max(q.len, run);
      stone(k.mid, q.x, q.y - h, q.z, { size: S, shape: 'ledge', flat: h / (HALF.ledge * 2 * S), bury: 0, yaw: q.yaw, water: q.y - 0.05, detail: k.near ? 1 : 0, surface: o.surface, style, seed: q.seed, moss: 0.4 });
    }
    if (k.near) for (const q of loose) stone(k.fine(q.x, q.z), q.x, q.y, q.z, { size: q.len, shape: 'slab', water: q.y + 0.1, detail: 0, surface: o.surface, style, seed: q.seed });
    for (const b of out) if (!k.lod || b.size > size) stone(k.mid, b.x, b.y, b.z, { size: b.size, flat: b.seed % 3 ? clamp(b.height / riseOf('block', b.size), 0.7, 1.8) : 1.8, bury: 0.3, yaw: b.yaw, shape: b.seed % 3 ? 'block' : 'ledge', detail: k.near ? (b.size > size ? 2 : 1) : 0, surface: o.surface, style, seed: b.seed, moss: o.moss ?? 0.4 });
  });
  if (o.collide ?? true) for (const b of out) c.post(b.x, b.y - 0.2, b.z, b.size * 0.36, b.height + 0.1, 'rock');
  return out;
}

function limb(k: Kit, col: V, a: V, b: V, r: number, r1: number, N: number, water = -1e9) {
  const D = sub(b, a), len = Math.hypot(D[0], D[1], D[2]) || 1, T = norm(D), U = norm(cross(T, Math.abs(T[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0])), W = cross(U, T), M = Math.max(1, Math.ceil(len / 1.5)), i0 = k.n;
  const ring = (j: number) => { const an = (j / N) * 6.2832, cs = Math.cos(an), sn = Math.sin(an); return [U[0] * cs + W[0] * sn, U[1] * cs + W[1] * sn, U[2] * cs + W[2] * sn]; };
  for (let i = 0; i <= M; i++) for (let j = 0; j <= N; j++) {
    const t = i / M, n = ring(j), rr = lerp(r, r1, t) * (1 + 0.08 * Math.sin(i * 2.1 + (j % N) * 1.7)), y = a[1] + D[1] * t + n[1] * rr;
    tone(k, col, (0.6 + 0.5 * (n[1] * 0.5 + 0.5)) * (1 - 0.45 * wetness(y - water, 0.2)));
    k.v(a[0] + D[0] * t + n[0] * rr, y, a[2] + D[2] * t + n[2] * rr, n[0], n[1], n[2], (j / N) * r * 6.28, t * len);
  }
  for (let i = 0; i < M; i++) for (let j = 0; j < N; j++) { const p = i0 + i * (N + 1) + j, q = p + N + 1; k.idx.push(p, q, q + 1, p, q + 1, p + 1); }
  if (r < 0.06) return;
  for (const [e, sg, rr] of [[a, -1, r], [b, 1, r1]] as [V, number, number][]) {
    tone(k, col, 1.3);
    const c0 = k.v(e[0], e[1], e[2], T[0] * sg, T[1] * sg, T[2] * sg, 0, 0);
    for (let j = 0; j < N; j++) { const n = ring(j); k.v(e[0] + n[0] * rr, e[1] + n[1] * rr, e[2] + n[2] * rr, T[0] * sg, T[1] * sg, T[2] * sg, n[0] * rr, n[2] * rr); }
    for (let j = 0; j < N; j++) { const p = c0 + 1 + j, q = c0 + 1 + ((j + 1) % N); if (sg > 0) k.idx.push(c0, q, p); else k.idx.push(c0, p, q); }
  }
}

export function log(c: Creek, a: V, b: V, r = 0.18, style?: BankStyle) {
  const w = c.water(a[0], a[2]), R = rng(seedOf(`${a[0]},${a[2]}`)), D = sub(b, a), T = norm(D), U = norm(cross(T, [0, 1, 0]));
  const stubs = [0.3, 0.55, 0.75].map((t, i): [V, V] => { const p = [0, 1, 2].map((e) => a[e] + D[e] * t), g = i % 2 ? 1 : -1, l = r * (2.5 + R() * 3); return [p, [p[0] + (U[0] * g + T[0] * 0.6) * l, p[1] + l * (0.3 + R() * 0.5), p[2] + (U[2] * g + T[2] * 0.6) * l]]; });
  c.draw(a[0], a[2], (o) => {
    if (o.lod) return;
    limb(o.mid, base(o.mid, 'wood', style), a, b, r, r * 0.65, 7, w);
    if (o.near) { const k = o.fine(a[0], a[2]), col = base(k, 'wood', style); for (const [p, q] of stubs) limb(k, col, p, q, r * 0.3, r * 0.15, 5, w); }
  });
}

export function driftwood(c: Creek, x: number, z: number, o: { dir?: XZ; count?: number; size?: number; y?: number; style?: BankStyle; seed?: string | number } = {}) {
  const R = rng(seedOf(o.seed ?? `${Math.round(x * 10)},${Math.round(z * 10)}`)), w = c.water(x, z), size = o.size ?? 1, a0 = o.dir ? Math.atan2(o.dir[1], o.dir[0]) : R() * 6.28;
  const floor = (u: number, v: number) => o.y ?? Math.max(surfaceAt(c, u, v), w - 0.05);
  const limbs = Array.from({ length: o.count ?? 6 }, (_, i) => {
    const a = a0 + (R() - 0.5) * 1.6, l = (i ? 0.8 + R() * 1.4 : 2.4) * size, r = (i ? 0.025 + R() * 0.03 : 0.08) * size, ox = x + (R() - 0.5) * size, oz = z + (R() - 0.5) * size;
    const dx = (Math.cos(a) * l) / 2, dz = (Math.sin(a) * l) / 2;
    return { a: [ox - dx, floor(ox - dx, oz - dz) + r + R() * 0.3 * size, oz - dz], b: [ox + dx, floor(ox + dx, oz + dz) + r * 0.5, oz + dz], r };
  });
  c.draw(x, z, (k) => {
    if (!k.near) return;
    const m = k.fine(x, z), col = base(m, 'wood', o.style);
    for (const l of limbs) limb(m, col, l.a, l.b, l.r, l.r * 0.5, 5, w);
  });
}

export function growthIn(c: Creek, outline: Path, o: GrowthOptions & { water?: number; y?(x: number, z: number): number } = {}) {
  if (outline.length < 3) return;
  const ring = flatOf(outline), b = bbox(ring), style = o.style ?? styleFor(c), w = o.water ?? c.water((b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2);
  const F: BankFace = { s0: b.minX, s1: b.maxX, span: () => [b.minZ, b.maxZ], at: (s, d) => [s, d], y: (x, z) => (o.y ? o.y(x, z) : surfaceAt(c, x, z)), water: () => w };
  const clear = open(c);
  over(c, F, (k, f, range) => drawGrowth(k, f, { seed: `${c.key}${Math.round(b.minX)}`, ...o, style, range, clear: (x, z) => inRing(ring, x, z) && clear(x, z), where: (x, z, s, d, t) => (inRing(ring, x, z) ? smooth(0, 1.2, edgeDist([ring], x, z)) * (o.where?.(x, z, s, d, t) ?? 1) : 0) }), style);
}

export interface GroundOptions extends Omit<Reshape, 'finish'> {
  kind?: SlopeStyle;
  bare?: number;
  gravel?: number;
  mix?(x: number, z: number, h: number): { soil?: number; gravel?: number; light?: number };
  tufts?: number;
  growth?: GrowthOptions;
  water?: number | ((x: number, z: number) => number);
  style?: BankStyle;
  seed?: string | number;
}

export function ground(c: Creek, o: GroundOptions) {
  const { kind = 'meadow', bare, gravel, mix, tufts, growth: gr, water, style: st0, seed: sd, ...spec } = o;
  const style = st0 ?? styleFor(c), st = STYLES[kind], seed = seedOf(sd ?? `${c.key}${Math.round(o.ring[0][0])}`), foot = bare ?? st.bare, grav = gravel ?? st.gravel;
  const cx = o.ring.reduce((n, p) => n + p[0], 0) / o.ring.length, cz = o.ring.reduce((n, p) => n + p[1], 0) / o.ring.length, w0 = water ?? c.water(cx, cz), wAt = typeof w0 === 'function' ? w0 : () => w0;
  const weigh = (x: number, z: number, y: number, ny: number) => {
    const h = y - wAt(x, z), m = mix?.(x, z, h);
    const a = m?.soil ?? (h < 0 ? 1 : bareness(kind, seed, foot, x, z, h, 0.5, ny));
    const b = m?.gravel ?? (grav > 0 ? (1 - smooth(0, 0.25, h)) * smooth(0.75 - grav * 0.6, 0.95 - grav * 0.6, noise(x / 5, z / 5, seed + 8)) : 0);
    return { a, b, l: m?.light ?? (h < 0 ? lerp(0.6, 0.45, smooth(0, 1, -h)) : (1 - 0.4 * wetness(h, 0.3)) * (kind === 'mulch' ? 0.7 : 0.94 + 0.12 * noise(x / 6, z / 6, seed + 7))) };
  };
  if (style.ground !== 'blend') {
    return c.reshape({ key: 'grass', ...spec, finish: (x, z) => { const q = weigh(x, z, c.ground(x, z), 1); return q.b > 0.5 ? LOOKS.gravel : q.a > 0.5 ? LOOKS.soil : { layer: 'turf', ground: 'grass' }; } });
  }
  const at = c.reshape({ key: 'grass', ...spec, y: typeof spec.y === 'number' ? ((v) => () => v)(spec.y) : spec.y, finish: null });
  const P = c.patches[c.patches.length - 1], V3 = P.pos, I = P.idx, N = new Float64Array(V3.length);
  for (let i = 0; i < I.length; i += 3) {
    const a = I[i] * 3, b = I[i + 1] * 3, d = I[i + 2] * 3, n = cross([V3[b] - V3[a], V3[b + 1] - V3[a + 1], V3[b + 2] - V3[a + 2]], [V3[d] - V3[a], V3[d + 1] - V3[a + 1], V3[d + 2] - V3[a + 2]]), sg = n[1] < 0 ? -1 : 1;
    for (const v of [a, b, d]) for (let e = 0; e < 3; e++) N[v + e] += n[e] * sg;
  }
  const W = Array.from({ length: V3.length / 3 }, (_, i) => { const n = norm([N[i * 3], N[i * 3 + 1] || 1e-6, N[i * 3 + 2]]); return { n, ...weigh(V3[i * 3], V3[i * 3 + 2], V3[i * 3 + 1], n[1]) }; });
  const dens = (st.tufts || (tufts ? 2 : 0)) * (tufts ?? 1) * 0.7, clear = open(c);
  let far: { pos: number[]; idx: number[]; W: typeof W } | null = null;
  if (!spec.pos && I.length / 3 > 500) {
    const cell = Math.max((spec.cell ?? 1) * 3, Math.sqrt(((P.b.maxX - P.b.minX) * (P.b.maxZ - P.b.minZ)) / 300));
    const Q = new Patch({ ring: o.ring, y: (x, z) => P.at(x, z), cell }, () => 0);
    far = { pos: Q.pos, idx: Q.idx, W: Array.from({ length: Q.pos.length / 3 }, (_, i) => { const x = Q.pos[i * 3], y = Q.pos[i * 3 + 1], z = Q.pos[i * 3 + 2], h = (u: number, v: number) => { const t = P.at(u, v); return Number.isNaN(t) ? y : t; }, n = norm([h(x - 1, z) - h(x + 1, z), 2, h(x, z - 1) - h(x, z + 1)]); return { n, ...weigh(x, z, y, n[1]) }; }) };
  }
  c.draw(cx, cz, (k) => {
    const m = k.own(COVER), i0 = m.n, M = k.lod && far ? far : { pos: V3, idx: I, W };
    M.W.forEach((q, i) => { const x = M.pos[i * 3], y = M.pos[i * 3 + 1], z = M.pos[i * 3 + 2]; coverVert(m, x, y, z, q.n[0], q.n[1], q.n[2], x - cx + y * 0.5, 256 + z - cz + y * 0.5, MIX_SOIL, q.a, q.b, 1, q.l); });
    for (let i = 0; i < M.idx.length; i += 3) m.up(i0 + M.idx[i], i0 + M.idx[i + 1], i0 + M.idx[i + 2]);
    if (dens <= 0 || !grows(k, style)) return;
    const out = k.own(SCRUB), R = rng(seed + 90), H = gr?.height ?? (st.tall || 0.55);
    let total = 0;
    const areas: number[] = [];
    for (let i = 0; i < I.length; i += 3) { const a = I[i] * 3, b = I[i + 1] * 3, d = I[i + 2] * 3, A = Math.abs((V3[b] - V3[a]) * (V3[d + 2] - V3[a + 2]) - (V3[d] - V3[a]) * (V3[b + 2] - V3[a + 2])) / 2; areas.push(A); total += A; }
    const per = Math.min(gr?.density ?? dens, 3000 / Math.max(1, total)) * (k.quality === 'medium' ? 0.6 : 1);
    for (let i = 0; i < I.length; i += 3) {
      const cnt = Math.floor(areas[i / 3] * per + R());
      for (let j = 0; j < cnt; j++) {
        let u = R(), v = R(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
        const A = I[i], B = I[i + 1], C = I[i + 2], t = 1 - u - v, f = (e: number) => V3[A * 3 + e] * t + V3[B * 3 + e] * u + V3[C * 3 + e] * v;
        const x = f(0), y = f(1), z = f(2), r1 = R(), r2 = R(), r3 = R();
        const soil = Math.max(W[A].a, W[A].b) * t + Math.max(W[B].a, W[B].b) * u + Math.max(W[C].a, W[C].b) * v, cl = noise(x / 8, z / 8, seed + 20) * 0.7 + noise(x / 3, z / 3, seed + 21) * 0.3;
        const keep = lerp(1, smooth(0.3, 0.62, cl) * 0.9 + 0.1, gr?.clump ?? 0.7) * (1 - smooth(0.45, 0.85, soil)) * (gr?.where?.(x, z, 0, 0, 0) ?? 1);
        if (r1 > keep || y - wAt(x, z) < (gr?.above ?? 0.08) || y - wAt(x, z) > (gr?.below ?? Infinity) || !clear(x, z)) continue;
        oneTuft(out, x, y, z, H * (0.65 + r3 * r3 * 0.8) * (0.7 + 0.6 * cl), r2, gr?.flowers ?? st.bloom, gr?.dry ?? 0.12, 0, 0, 1, gr?.leafy ?? 0);
      }
    }
  });
  return at;
}
