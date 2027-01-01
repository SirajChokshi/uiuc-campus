
import { SURF as S, type MeshBuf } from '../../../mesh.ts';
import type { Model } from '../../../model.ts';
import { carries, pinAt, pinned } from '../../mf-palette.ts';
import { findJoinery, joineryOf } from './joinery.ts';
import { JOINERY_STEP, KIND, MEMBER_STEP, TONES, SEEDS, SEED_STEP, TURNS, put, sizeOf, sizeStep, tagOf } from './timber-tag.ts';

export type Worn = (id: string, s: number, c: number) => { like: number; name: string } | undefined;

const worn: Worn = (id, s, c) => {
  if (!carries(id, s)) return undefined;
  const to = pinned(id, s, c);
  if (to < 0) return undefined;
  const p = pinAt(to);
  return p ? { like: p.like, name: p.name } : { like: to, name: '' };
};

const rgb = (c: number) => [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255];
function read(c: number) {
  const [r, g, b] = rgb(c), d = r - Math.min(g, b);
  if (r < Math.max(g, b) || d <= 0) return undefined;
  return { hue: (60 * (g - b)) / d, warm: (r - b) / r, sat: d / r, l: r * 0.3 + g * 0.59 + b * 0.11 };
}

export function bareWood(c: number) {
  const k = read(c);
  return !!k && k.hue >= 12 && k.hue <= 50 && k.sat >= 0.09 && k.l >= 0.1 && (k.l < 0.64 || k.warm >= 0.33);
}
export function woodySiding(c: number) {
  const k = read(c);
  return !!k && k.hue >= 14 && k.hue <= 38 && k.warm >= 0.34 && k.l >= 0.15 && k.l <= 0.55;
}

function kindOf(id: string, s: number, c: number, of: Worn): number {
  const v = of(id, s, c), name = v?.name ?? '';
  if (name === 'wood_look_plank') return bareWood(c) ? KIND.boards + PLANK : 0;
  if (name === 'siding_grooved') return woodySiding(c) ? KIND.grooved : 0;
  const like = v?.like ?? s;
  return (like === S.wood || like === S.wood_slat) && bareWood(c) ? KIND.boards : 0;
}
const PLANK = 16;

interface Face {
  v0: number; v1: number; kind: number; c: number; flat: boolean; plank: boolean;
  n: number[]; t: number[]; b: number[];
  x0: number; x1: number; y0: number; y1: number; o: number; area: number;
  lo: number[]; hi: number[];
  up: number;
  skew: number; long: number; wide: number;
  rise: number;
  door: number;
}

const hash = (a: number, b: number, c: number) => {
  let h = Math.imul(a | 0, 0x85ebca6b) ^ Math.imul(b | 0, 0xc2b2ae35) ^ Math.imul(c | 0, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return (h ^ (h >>> 15)) >>> 0;
};
const dot = (f: Float32Array, i: number, a: number[]) => f[i] * a[0] + f[i + 1] * a[1] + f[i + 2] * a[2];

export const PIECE = 0.42;

function collect(m: Model, buf: MeshBuf, i0: number, of: Worn): Face[] {
  const { f, c, idx } = buf, out: Face[] = [], known = new Map<number, number>();
  let v0 = -1, v1 = -1, area = 0, kind = 0, col = 0, plank = false;
  const close = () => {
    if (v0 < 0) return;
    const a = v0 * 10, z = v1 * 10, l = Math.hypot(f[a + 3], f[a + 4], f[a + 5]) || 1, lz = Math.hypot(f[z + 3], f[z + 4], f[z + 5]) || 1;
    const n = [f[a + 3] / l, f[a + 4] / l, f[a + 5] / l], h = Math.hypot(n[0], n[2]);
    const smooth = Math.abs(f[z + 3] / lz - n[0]) + Math.abs(f[z + 4] / lz - n[1]) + Math.abs(f[z + 5] / lz - n[2]) > 0.02;
    const t = h > 0.05 ? [n[2] / h, 0, -n[0] / h] : [1, 0, 0];
    const b = [n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]];
    const upright = Math.abs(n[1]) < 0.3, level = Math.abs(n[1]) > 0.9;
    if (!smooth && area > 1e-4 && (upright || kind === KIND.boards)) {
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      const lo = [f[a], f[a + 1], f[a + 2]], hi = [f[a], f[a + 1], f[a + 2]];
      for (let i = a; i <= z; i += 10) {
        const x = f[i] * t[0] + f[i + 2] * t[2], y = f[i] * b[0] + f[i + 1] * b[1] + f[i + 2] * b[2];
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        for (let k = 0; k < 3; k++) { const w = f[i + k]; if (w < lo[k]) lo[k] = w; else if (w > hi[k]) hi[k] = w; }
      }
      out.push({ v0, v1: v1 + 1, kind, c: col, flat: level, plank, n, t, b, x0, x1, y0, y1, o: dot(f, a, n), area, lo, hi, up: out.length, skew: 0, long: 0, wide: 0, rise: -0.5, door: -1 });
      measure(f, out[out.length - 1]);
    }
    v0 = -1; area = 0;
  };
  for (let k = i0; k + 2 < buf.ni; k += 3) {
    const p = idx[k], s = c[p * 4 + 3];
    if ((s !== S.wood && s !== S.wood_slat && s !== S.siding) || f[p * 10 + 9] !== 0) { close(); continue; }
    const q = idx[k + 1], r = idx[k + 2], lo = Math.min(p, q, r), hi = Math.max(p, q, r);
    if (v0 >= 0 && (lo > v1 || hi < v0)) close();
    if (v0 < 0) {
      col = (c[p * 4] << 16) | (c[p * 4 + 1] << 8) | c[p * 4 + 2];
      const key = s * 16777216 + col;
      let got = known.get(key);
      if (got === undefined) {
        got = kindOf(m.id, s, col, of);
        known.set(key, got);
      }
      if (!got) continue;
      kind = got & 15; plank = got >= PLANK; v0 = lo; v1 = hi;
    } else { v0 = Math.min(v0, lo); v1 = Math.max(v1, hi); }
    const A = p * 10, B = q * 10, C = r * 10;
    const ux = f[B] - f[A], uy = f[B + 1] - f[A + 1], uz = f[B + 2] - f[A + 2], wx = f[C] - f[A], wy = f[C + 1] - f[A + 1], wz = f[C + 2] - f[A + 2];
    area += 0.5 * Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx);
  }
  close();
  return out;
}

function measure(f: Float32Array, q: Face) {
  const w = q.x1 - q.x0, h = q.y1 - q.y0;
  q.long = Math.max(w, h); q.wide = Math.min(w, h);
  if (q.kind !== KIND.boards || q.plank || q.area > w * h * 0.9) return;
  const ang = edgeTurn(f, q), off = Math.abs(ang - Math.round(ang / (Math.PI / 2)) * (Math.PI / 2));
  if (off < 0.03) return;
  const c = Math.cos(ang), s = Math.sin(ang);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let v = q.v0; v < q.v1; v++) {
    const x = dot(f, v * 10, q.t), y = dot(f, v * 10, q.b), a = x * c + y * s, b = y * c - x * s;
    x0 = Math.min(x0, a); x1 = Math.max(x1, a); y0 = Math.min(y0, b); y1 = Math.max(y1, b);
  }
  const long = x1 - x0, wide = Math.min(y1 - y0, q.area / Math.max(long, 1e-4));
  if (wide < PIECE && long > wide * 2.5 && long > 0.3) { q.skew = ang; q.long = long; q.wide = wide; }
}
const slender = (q: Face) => q.wide < PIECE && q.long > q.wide * 2.2;

function findRisers(F: Face[]) {
  const rows = new Map<number, Face[]>();
  for (const q of F) {
    const w = q.x1 - q.x0, h = q.y1 - q.y0;
    if (w < 0.6 || w > 4.5 || h < 0.1 || h > 5 || q.kind !== KIND.boards || q.plank || q.skew || q.door >= 0 || Math.abs(q.n[1]) > 0.05 || q.area < w * h * 0.95) continue;
    const key = hash(Math.round(q.n[0] * 50) * 131 + Math.round(q.n[2] * 50), Math.round(q.x0 * 20), Math.round(q.x1 * 20));
    const l = rows.get(key); if (l) l.push(q); else rows.set(key, [q]);
  }
  for (const l of rows.values()) {
    if (l.length < 2 || l.length > 80) continue;
    l.sort((a, b) => b.y1 - a.y1);
    for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) {
      const A = l[i], B = l[j], run = B.o - A.o, rise = A.y1 - B.y1;
      if (rise > 0.28) break;
      if (run < 0.18 || run > 0.5 || rise < 0.1 || B.y1 - B.y0 < rise * 0.8) continue;
      if (A.rise < 0) A.rise = rise;
      B.rise = rise;
      break;
    }
  }
}

const root = (F: Face[], i: number): number => { while (F[i].up !== i) i = F[i].up = F[F[i].up].up; return i; };
const GAP = 0.012;

function join(F: Face[]) {
  const planes = new Map<number, number[]>();
  F.forEach((q, i) => {
    if (q.skew || q.rise > 0 || q.door >= 0) return;
    const key = hash(Math.round(q.n[0] * 50) * 131 + Math.round(q.n[2] * 50), Math.round(q.n[1] * 50), Math.round(q.o * 50) * 8 + q.kind);
    const l = planes.get(key); if (l) l.push(i); else planes.set(key, [i]);
  });
  for (const l of planes.values()) {
    if (l.length < 2) continue;
    l.sort((a, b) => F[a].x0 - F[b].x0);
    for (let i = 0; i < l.length; i++) {
      const A = F[l[i]];
      for (let j = i + 1, seen = 0; j < l.length && seen < 64; j++) {
        const B = F[l[j]];
        if (B.x0 > A.x1 + GAP) break;
        seen++;
        const ox = Math.min(A.x1, B.x1) - Math.max(A.x0, B.x0), oy = Math.min(A.y1, B.y1) - Math.max(A.y0, B.y0);
        if (oy < -GAP || Math.max(ox, oy) < 0.02) continue;
        if (A.c === B.c) F[root(F, l[j])].up = root(F, l[i]);
      }
    }
  }
}

function edgeTurn(f: Float32Array, q: Face) {
  let best = 0, ang = 0;
  for (let v = q.v0; v < q.v1; v++) {
    const a = v * 10, b = (v + 1 < q.v1 ? v + 1 : q.v0) * 10;
    const dx = dot(f, b, q.t) - dot(f, a, q.t), dy = dot(f, b, q.b) - dot(f, a, q.b), l = dx * dx + dy * dy;
    if (l > best) { best = l; ang = Math.atan2(dy, dx); }
  }
  return ang;
}

function extent(f: Float32Array, faces: Face[], ax: number[], ay: number[]) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const q of faces) for (let v = q.v0; v < q.v1; v++) {
    const x = dot(f, v * 10, ax), y = dot(f, v * 10, ay);
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return { x0, x1, y0, y1, w: x1 - x0, h: y1 - y0 };
}
const COS = Array.from({ length: TURNS }, (_, i) => Math.cos((i / TURNS) * Math.PI)), SIN = Array.from({ length: TURNS }, (_, i) => Math.sin((i / TURNS) * Math.PI));
const turned = (q: Face, step: number) => (step === 0 ? { ax: q.t, ay: q.b } : along(q, COS[step], SIN[step]));
const along = (q: Face, c: number, s: number) => {
  const t = q.t, b = q.b;
  return { ax: [t[0] * c + b[0] * s, t[1] * c + b[1] * s, t[2] * c + b[2] * s], ay: [b[0] * c - t[0] * s, b[1] * c - t[1] * s, b[2] * c - t[2] * s] };
};
const stepOf = (ang: number) => ((Math.round((ang / Math.PI) * TURNS) % TURNS) + TURNS) % TURNS;

export function ageStep(m: Model) {
  const w = (m.b.facade as { weathering?: unknown } | undefined)?.weathering, y = m.b.yearBuilt;
  const usual = y && y > 1700 ? 0.25 + 0.65 * Math.min(1, Math.max(0, (2022 - y) / 100)) : m.arch === 'modern' ? 0.36 : 0.55;
  const k = usual * (typeof w === 'number' && Number.isFinite(w) ? Math.max(0, Math.min(1.5, w)) : 1);
  return Math.max(0, Math.min(3, Math.floor(k * 4.5)));
}

export function memberTone(seed: number, x: number, y: number, z: number) {
  const own = (hash(seed, 11, 5) & 0xffff) / 65536, s = (x + z) / 0.9, i = Math.floor(s), t = s - i, row = Math.floor(y / 2.5);
  const a = (hash(i, row, 77) & 0xffff) / 65536, b = (hash(i + 1, row, 77) & 0xffff) / 65536, k = t * t * (3 - 2 * t);
  return Math.max(0, Math.min(0.999, 0.5 + (own - 0.5) * 0.8 + (a + (b - a) * k - 0.5) * 0.55));
}

const PITCH: Record<number, number> = { [KIND.boards]: 0.14, [KIND.grooved]: 0.136 };

export function layTimber(m: Model, buf: MeshBuf, i0: number, of: Worn = worn): number {
  if (!m.site || m.site.failed) return 0;
  const F = collect(m, buf, i0, of);
  if (!F.length) return 0;
  const doors = findJoinery(F.filter((q) => q.kind === KIND.boards), m.doors);
  if (doors.length) for (const q of F) if (q.kind === KIND.boards) q.door = joineryOf(doors, q);
  findRisers(F);
  join(F);
  const f = buf.f, age = put('age', ageStep(m));

  const groups: (Face[] | undefined)[] = new Array(F.length);
  for (let i = 0; i < F.length; i++) {
    const r = root(F, i), g = groups[r];
    if (g) g.push(F[i]); else groups[r] = [F[i]];
  }
  for (let r = 0; r < F.length; r++) {
    const g = groups[r];
    if (!g || g.length < 2 || g[0].kind !== KIND.boards || g[0].plank) continue;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, area = 0, thin = 0;
    for (const q of g) { x0 = Math.min(x0, q.x0); x1 = Math.max(x1, q.x1); y0 = Math.min(y0, q.y0); y1 = Math.max(y1, q.y1); area += q.area; if (slender(q)) thin++; }
    const fill = area / Math.max((x1 - x0) * (y1 - y0), 1e-6);
    if (!thin || fill > (thin === g.length ? 0.8 : 0.5)) continue;
    const rest = g.filter((q) => !slender(q));
    groups[r] = rest.length ? rest : undefined;
    for (const q of g) if (slender(q)) groups.push([q]);
  }

  let done = 0, last: { lo: number[]; hi: number[]; c: number; seed: number; n: number; tone: number } | undefined;
  for (let r = 0; r < groups.length; r++) {
    const g = groups[r];
    if (!g) continue;
    const q = g[0];
    let base = 0;
    if (q.flat || Math.abs(q.n[1]) >= 0.3) base = stepOf(edgeTurn(f, q)) % (TURNS / 2);
    let fr = turned(q, base), e = g.length === 1 && !base ? { x0: q.x0, x1: q.x1, y0: q.y0, y1: q.y1, w: q.x1 - q.x0, h: q.y1 - q.y0 } : extent(f, g, fr.ax, fr.ay);
    if (e.w > 200 || e.h > 200) continue;
    const short = Math.min(e.w, e.h), long = Math.max(e.w, e.h);
    let kind = q.kind, turn = base;
    const single = g.length === 1 || short < PIECE;
    if (q.door >= 0) kind = KIND.joinery;
    else if (q.skew) kind = KIND.member;
    else if (kind === KIND.boards && !q.plank && q.rise < 0 && single && (short < PIECE || long < 0.7)) kind = KIND.member;
    else if (kind !== KIND.boards && short < 0.25) continue;

    if (q.skew) {
      const a = q.skew + Math.PI / 2;
      turn = stepOf(a); fr = along(q, Math.cos(a), Math.sin(a)); e = extent(f, g, fr.ax, fr.ay);
    }
    else if (kind === KIND.joinery) turn = e.w <= e.h * 1.1 ? base : base + TURNS / 2;
    else if (kind === KIND.member) turn = e.w <= e.h ? base : base + TURNS / 2;
    else if (q.plank || q.rise > 0) turn = base + TURNS / 2;
    else if (kind === KIND.boards) {
      if (q.flat) turn = e.w >= e.h ? base : base + TURNS / 2;
      else if (e.h < 1.3 && e.w > e.h * 2.5) turn = base + TURNS / 2;
    }
    turn %= TURNS;
    if (turn !== base && !q.skew) { fr = turned(q, turn); e = extent(f, g, fr.ax, fr.ay); }

    let seed = hash(Math.round((q.lo[0] + q.hi[0]) * 10), Math.round((q.lo[1] + q.hi[1]) * 10), Math.round((q.lo[2] + q.hi[2]) * 10));
    let size: number, u0: number, su = 1, v = e.y0;
    if (kind === KIND.joinery) {
      last = undefined;
      size = sizeStep(e.w);
      u0 = (e.x0 + e.x1) / 2 - Math.floor(((seed >>> 8) & 0xffff) / 65536 * TONES) * JOINERY_STEP;
      v = e.y0 - 8 - ((seed >>> 4) % 64) * 0.37;
    } else if (kind === KIND.member) {
      let same = !!last && last.c === q.c && last.n < 8;
      if (same) for (let k = 0, wide = 0; k < 3 && same; k++) {
        const L = last!;
        if (q.lo[k] > L.hi[k] + 0.005 || q.hi[k] < L.lo[k] - 0.005) same = false;
        else if (Math.max(q.hi[k], L.hi[k]) - Math.min(q.lo[k], L.lo[k]) > PIECE + 0.05 && ++wide > 1) same = false;
      }
      if (same && last) { seed = last.seed; last.n++; for (let k = 0; k < 3; k++) { last.lo[k] = Math.min(last.lo[k], q.lo[k]); last.hi[k] = Math.max(last.hi[k], q.hi[k]); } }
      else last = { lo: q.lo.slice(), hi: q.hi.slice(), c: q.c, seed, n: 1, tone: Math.floor(memberTone(seed, (q.lo[0] + q.hi[0]) / 2, (q.lo[1] + q.hi[1]) / 2, (q.lo[2] + q.hi[2]) / 2) * TONES) };
      size = sizeStep(e.w);
      u0 = (e.x0 + e.x1) / 2 - last.tone * MEMBER_STEP;
      v = e.y0 - 8 - ((seed >>> 16) % 64) * 0.37;
    } else {
      last = undefined;
      const want = PITCH[kind], n = Math.max(1, Math.round(e.w / want));
      size = sizeStep(e.w / n);
      su = (n * sizeOf(size)) / e.w;
      if (Math.abs(su - 1) > 0.3) su = 1;
      u0 = e.x0;
      if (q.rise > 0) {
        size = sizeStep(q.rise); su = sizeOf(size) / q.rise;
        u0 = e.x1 - Math.ceil(e.w / q.rise) * q.rise;
      }
      if (kind !== KIND.boards || q.plank) v = e.y0 - (((e.y0 % 64) + 64) % 64) - 8;
    }
    const tag = tagOf(put('kind', kind) | put('turn', turn) | put('size', size) | age);
    const lift = (seed % SEEDS) * SEED_STEP - v;
    for (const p of g) {
      for (let k = p.v0; k < p.v1; k++) {
        const i = k * 10;
        f[i + 6] = (dot(f, i, fr.ax) - u0) * su;
        f[i + 7] = dot(f, i, fr.ay) + lift;
        f[i + 9] = tag;
      }
      done++;
    }
  }
  return done;
}
