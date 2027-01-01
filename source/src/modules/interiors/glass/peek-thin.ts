
import type * as THREE from 'three/webgpu';
import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js';
import type { Steps } from '../hero-pace.ts';
import { along, clears, facing, front, reach, rise, rising, spread, type Opening } from './peek-opening.ts';
import { GONE, OPEN, TWO, face, sight, soup, type Soup } from './peek-large-sight.ts';
import { NEAR, WORTH, allowance, cardsOf, clumps, enlarge, faceNear, leafOf, nearest, sparse, turned, type Leaf, type Reshaped } from './peek-thin-lean.ts';

export interface Thinnable { g: THREE.BufferGeometry; M: THREE.Matrix4;   ix?: Uint32Array; lm?: string | null;   once?: boolean; pos?: Float32Array;   mended?: number; look: { two: boolean; hung: boolean; cut?: boolean; soft?: boolean; leafy?: number } }
export interface ThinOptions {
  ground?: number[];
  clear?: boolean;
  far?: number;
  lean?: boolean;
  both?: boolean;
}

type Flag = NonNullable<Parameters<typeof MeshoptSimplifier.simplify>[5]>[number];

const LARGE = 3;
const SOLID = 2;
const ERRORS = [0.015, 0.04, 0.08], GROW = [1, 1.6, 2.5, 3.5];
const STEP = 8000;

interface Shape { pos: Float32Array; idx: Uint32Array; weld?: Int32Array; group?: Int32Array; card?: Int32Array }
function shapeOf(g: THREE.BufferGeometry, only?: Uint32Array): Shape {
  const P = g.attributes.position, pos = new Float32Array(P.count * 3);
  for (let i = 0; i < P.count; i++) { pos[i * 3] = P.getX(i); pos[i * 3 + 1] = P.getY(i); pos[i * 3 + 2] = P.getZ(i); }
  return { pos, idx: only ?? (g.index ? Uint32Array.from(g.index.array) : Uint32Array.from({ length: P.count }, (_, i) => i)) };
}

function faces(S: Soup, t: number, O: Opening[]) {
  const o9 = t * 9, x = S.P[o9], y = S.P[o9 + 1], z = S.P[o9 + 2], nx = S.N[t * 3], ny = S.N[t * 3 + 1], nz = S.N[t * 3 + 2];
  for (const o of O) {
    const d = nx * (o.c[0] - x) + ny * (o.c[1] - y) + nz * (o.c[2] - z);
    if (d + Math.abs(nz * o.n[0] - nx * o.n[1]) * (o.hw + 0.3) + Math.abs(rising(o, nx, ny, nz)) * (o.hh + 0.3) > 0) return true;
  }
  return false;
}

function group(s: Shape, scale: number) {
  const n = s.pos.length / 3, up = Int32Array.from({ length: n }, (_, i) => i), weld = new Int32Array(n), at = new Map<number, number>(), q = 200 * scale;
  const find = (i: number) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  const join = (a: number, b: number) => { a = find(a); b = find(b); if (a !== b) up[b] = a; };
  for (let i = 0; i < n; i++) {
    const k = (Math.round(s.pos[i * 3] * q) & 0x1ffff) * 2 ** 34 + (Math.round(s.pos[i * 3 + 1] * q) & 0x1ffff) * 2 ** 17 + (Math.round(s.pos[i * 3 + 2] * q) & 0x1ffff), j = at.get(k);
    if (j === undefined) { at.set(k, i); weld[i] = i; } else { weld[i] = j; join(i, j); }
  }
  for (let i = 0; i < s.idx.length; i += 3) { join(s.idx[i], s.idx[i + 1]); join(s.idx[i], s.idx[i + 2]); }
  for (let i = 0; i < n; i++) up[i] = find(i);
  s.weld = weld; s.group = up;
}

function* nearby(S: Soup, O: Opening[]): Steps<number[][]> {
  const G = 4, grid = new Map<number, number[]>(), out = O.map((): number[] => []), key = (i: number, j: number) => (i + 4096) * 8192 + j + 4096;
  O.forEach((o, w) => {
    const r = o.hw + 2 + spread(o);
    for (let i = Math.floor((o.c[0] - r) / G); i <= Math.floor((o.c[0] + r) / G); i++) for (let j = Math.floor((o.c[2] - r) / G); j <= Math.floor((o.c[2] + r) / G); j++) {
      const k = key(i, j), l = grid.get(k);
      if (l) l.push(w); else grid.set(k, [w]);
    }
  });
  const P = S.P, mark = new Int32Array(O.length).fill(-1);
  for (let t = 0; t < S.n; t++) {
    if (t % 20000 === 0) yield;
    if (S.flag[t] & GONE) continue;
    const p = t * 9, i0 = Math.floor(Math.min(P[p], P[p + 3], P[p + 6]) / G), i1 = Math.floor(Math.max(P[p], P[p + 3], P[p + 6]) / G), j0 = Math.floor(Math.min(P[p + 2], P[p + 5], P[p + 8]) / G), j1 = Math.floor(Math.max(P[p + 2], P[p + 5], P[p + 8]) / G);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const l = grid.get(key(i, j));
      if (l) for (const w of l) if (mark[w] !== t) { mark[w] = t; out[w].push(t); }
    }
  }
  return out;
}

function wallBehind(S: Soup, o: Opening, near: number[]) {
  const bins = new Float64Array(24), whole = 4 * o.hw * o.hh;
  for (const t of near) {
    if (S.flag[t] & (GONE | OPEN) || Math.abs(facing(o, S.N[t * 3], S.N[t * 3 + 1], S.N[t * 3 + 2])) < 0.9) continue;
    const p = t * 9, d = -front(o, S.P[p], S.P[p + 1], S.P[p + 2]);
    if (d < 0 || d >= 1.2) continue;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (let k = 0; k < 9; k += 3) {
      const u = along(o, S.P[p + k], S.P[p + k + 2]), v = rise(o, S.P[p + k], S.P[p + k + 1], S.P[p + k + 2]);
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    const cu = Math.min(u1, o.hw) - Math.max(u0, -o.hw), cv = Math.min(v1, o.hh) - Math.max(v0, -o.hh);
    if (cu > 0 && cv > 0) bins[Math.floor(d / 0.05)] += (cu * cv) / 2 / whole;
  }
  for (let i = 0; i < 20; i++) if (bins[i] + bins[i + 1] > 0.6) return (i + 2) * 0.05 + 0.15;
  return 0;
}

export const thinnerReady = () => (MeshoptSimplifier.supported ? MeshoptSimplifier.ready.catch(() => {}) : Promise.resolve());

interface Kept { p: number; idx: Uint32Array; w: number; area: number; band: number; cost: number; fixed: boolean }

function* coarsen(s: Shape, idx: Uint32Array, target: number, err: number, flags: Flag[]): Steps<Uint32Array> {
  const one = (part: Uint32Array, f: Flag[]) => {
    try { return MeshoptSimplifier.simplify(part, s.pos, 3, Math.floor((target * part.length) / idx.length / 3) * 3, err, f)[0]; } catch { return part; }
  };
  if (idx.length <= STEP * 3) return one(idx, flags);
  const out: Uint32Array[] = [];
  for (let i = 0; i < idx.length; i += STEP * 3) { out.push(one(idx.subarray(i, i + STEP * 3), [...flags, 'LockBorder'])); yield; }
  return join(out);
}
function join(l: Uint32Array[]) {
  const c = new Uint32Array(l.reduce((n, o) => n + o.length, 0));
  let at = 0;
  for (const o of l) { c.set(o, at); at += o.length; }
  return c;
}

interface Placed { g: number; e: number[]; flip: boolean; scale: number; lm: boolean; mended?: number; look: Thinnable['look'] }
export interface ThinJob { shapes: Shape[]; pieces: Placed[]; O: Opening[]; budget: number; opt: ThinOptions }

export function* pack(pieces: Thinnable[], O: Opening[], budget: number, opt: ThinOptions = {}): Steps<ThinJob> {
  const ids = new Map<THREE.BufferGeometry, number>(), shapes: Shape[] = [], placed: Placed[] = [];
  let work = 0;
  for (const { g, M, lm, look, ix, mended } of pieces) {
    let i = ix ? undefined : ids.get(g);
    if (i === undefined) {
      i = shapes.length; if (!ix) ids.set(g, i); shapes.push(shapeOf(g, ix));
      if ((work += g.attributes.position.count) > 20000) { work = 0; yield; }
    }
    placed.push({ g: i, e: M.elements.slice(), flip: M.determinant() < 0, scale: M.getMaxScaleOnAxis() || 1, lm: !!lm, ...(mended ? { mended } : {}), look: { two: look.two, hung: look.hung, cut: !!look.cut, soft: !!look.soft, ...(look.leafy ? { leafy: look.leafy } : {}) } });
  }
  return { shapes, pieces: placed, O, budget, opt };
}
export type Thinned = (Uint32Array | Reshaped | null)[] | null;
export function unpack(pieces: Thinnable[], res: Thinned) {
  if (res) pieces.forEach((p, i) => {
    const r = res[i];
    if (r && !(r instanceof Uint32Array)) Object.assign(p, { ix: r.idx, once: r.once, pos: r.pos });
    else p.ix = r ?? new Uint32Array(0);
  });
  return !!res;
}

export function* thin(pieces: Thinnable[], O: Opening[], budget: number, opt: ThinOptions = {}): Steps<boolean> {
  return unpack(pieces, yield* reduce(yield* pack(pieces, O, budget, opt)));
}

export function* reduce({ shapes, pieces, O, budget, opt }: ThinJob): Steps<Thinned> {
  const of = (g: number) => shapes[g];
  const first = new Int32Array(pieces.length + 1);
  pieces.forEach((p, i) => { first[i + 1] = first[i] + Math.floor(of(p.g).idx.length / 3); });
  const S = soup(first[pieces.length]), tri = new Float32Array(9);
  let work = 0;
  for (let i = 0; i < pieces.length; i++) {
    const { g, e, flip, look } = pieces[i], { pos, idx } = of(g), f = (look.two || look.hung ? TWO : 0) | (look.cut || look.soft ? OPEN : 0);
    for (let t = first[i], k = 0; t < first[i + 1]; t++, k += 3) {
      if (++work % 6000 === 0) yield;
      for (let c = 0; c < 3; c++) {
        const v = idx[k + (flip && c ? 3 - c : c)] * 3, x = pos[v], y = pos[v + 1], z = pos[v + 2], o = t * 9 + c * 3;
        S.P[o] = e[0] * x + e[4] * y + e[8] * z + e[12]; S.P[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; S.P[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      }
      S.flag[t] = f; face(S, t);
    }
  }
  const hung = new Uint8Array(S.n);
  pieces.forEach((p, i) => { if (p.look.hung) hung.fill(1, first[i], first[i + 1]); });
  const near = yield* nearby(S, O);
  if (opt.clear) {
    for (let w = 0; w < O.length; w++) {
      yield;
      const one = [O[w]];
      for (const t of near[w]) {
        if (hung[t] || S.flag[t] & GONE) continue;
        for (let k = 0; k < 9; k++) tri[k] = S.P[t * 9 + k];
        if (clears(one, tri)) S.flag[t] |= GONE;
      }
    }
  }
  for (let w = 0; w < O.length; w++) {
    const o = O[w];
    yield;
    const deep = wallBehind(S, o, near[w]);
    if (!deep) continue;
    for (const t of near[w]) {
      if (hung[t] || S.flag[t] & GONE) continue;
      const p = t * 9, x = (S.P[p] + S.P[p + 3] + S.P[p + 6]) / 3, z = (S.P[p + 2] + S.P[p + 5] + S.P[p + 8]) / 3, d = -front(o, x, (S.P[p + 1] + S.P[p + 4] + S.P[p + 7]) / 3, z);
      if (d < -1.5 || d > deep) continue;
      let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
      for (let k = 0; k < 9; k += 3) { const u = along(o, S.P[p + k], S.P[p + k + 2]), v = rise(o, S.P[p + k], S.P[p + k + 1], S.P[p + k + 2]); u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
      if (Math.min(u1, o.hw) - Math.max(u0, -o.hw) > 0.02 && Math.min(v1, o.hh) - Math.max(v0, -o.hh) > 0.02) S.flag[t] |= GONE;
    }
  }

  const low = Math.min(...O.map((o) => o.c[1] - 1.65));
  const seen = yield* sight(S, O, (w) => opt.ground?.[w] ?? low, opt.far);

  const lean = !!opt.lean, leaves: Leaf[] = [];
  let twice = 0;
  if ((lean || pieces.some((p) => p.mended)) && opt.both) pieces.forEach((p, i) => { if (p.look.two && !p.look.soft) for (let t = first[i]; t < first[i + 1]; t++) if (seen[t] > 0) twice++; });
  const shared = twice >= WORTH, once = (p: Placed) => shared && p.look.two && !p.look.soft;
  const indexOf = (i: number, l: number[]) => {
    const p = pieces[i], s = of(p.g), a = first[i], idx = new Uint32Array(l.length * 3), to = once(p) && l.length ? nearest(S, l[0], O) : null;
    l.forEach((t, j) => { const k = (t - a) * 3, r = to ? turned(S, t, to) : false; idx[j * 3] = s.idx[k]; idx[j * 3 + 1] = s.idx[k + (r ? 2 : 1)]; idx[j * 3 + 2] = s.idx[k + (r ? 1 : 2)]; });
    return idx;
  };
  const band = (d: number) => (d < 3 ? 0 : d < 7 ? 1 : d < 13 ? 2 : 3), sideOf = (p: Placed) => (p.look.two && !once(p) ? 2 : 1);

  const kept: Kept[] = [];
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i], a = first[i], b = first[i + 1], side = sideOf(p);
    const foliage = lean && !!p.look.cut && !p.look.hung && !p.look.soft && (p.look.leafy ?? 0) >= 0;
    let any = false;
    for (let t = a; t < b && !any; t++) any = seen[t] > 0;
    if (!any) continue;
    if ((work += b - a) > 6000) { work = 0; yield; }
    const s = of(p.g), scale = p.scale;
    if (!s.group) group(s, scale);
    const G = foliage ? (s.card ??= cardsOf(s.pos, s.idx)) : s.group!, Wd = s.weld!, by = new Map<number, number[]>();
    for (let t = a; t < b; t++) {
      if (S.flag[t] & GONE) continue;
      const k = G[s.idx[(t - a) * 3]], l = by.get(k);
      if (l) l.push(t); else by.set(k, [t]);
    }
    for (const l of by.values()) {
      let w = 0, area = 0, cx = 0, cy = 0, cz = 0, x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
      for (const t of l) {
        area += S.area[t];
        const o = t * 9;
        if (seen[t] > 0) { w += seen[t]; cx += S.P[o] * seen[t]; cy += S.P[o + 1] * seen[t]; cz += S.P[o + 2] * seen[t]; }
        for (let k = 0; k < 9; k += 3) {
          const x = S.P[o + k], y = S.P[o + k + 1], z = S.P[o + k + 2];
          if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
        }
      }
      if (!w) continue;
      const leaf = foliage ? leafOf(S, seen, i, l, p.look.leafy === 1) : null;
      if (leaf) { leaf.cost *= side; leaves.push(leaf); continue; }
      let d = Infinity;
      for (const o of O) d = Math.min(d, reach(o, cx / w, cy / w, cz / w));
      const across = Math.hypot(x1 - x0, y1 - y0, z1 - z0), large = across > LARGE || l.length > 4000;
      let pick = l, hung = p.look.hung;
      if (lean && hung && !p.look.soft) {
        hung = d <= NEAR || (d - across <= NEAR && l.some((t) => faceNear(S, t, O)));
      }
      if (large) {
        const ring = new Set<number>();
        for (const t of l) if (seen[t] > 0) for (let k = 0; k < 3; k++) ring.add(Wd[s.idx[(t - a) * 3 + k]]);
        pick = l.filter((t) => { if (seen[t] > 0) return true; const k = (t - a) * 3; return (S.flag[t] & TWO || faces(S, t, O)) && (ring.has(Wd[s.idx[k]]) || ring.has(Wd[s.idx[k + 1]]) || ring.has(Wd[s.idx[k + 2]])); });
        if (lean && hung && !p.look.soft) {
          const away = pick.filter((t) => !faceNear(S, t, O));
          if (away.length === pick.length) hung = false;
          else if (away.length) {
            kept.push({ p: i, idx: indexOf(i, away), w: away.reduce((n, t) => n + seen[t], 0), area: away.reduce((n, t) => n + S.area[t], 0), band: 1, cost: side, fixed: false });
            pick = pick.filter((t) => faceNear(S, t, O));
          }
        }
      } else if (!p.look.two && !hung) pick = l.filter((t) => seen[t] > 0 || faces(S, t, O));
      kept.push({ p: i, idx: indexOf(i, pick), w, area, band: band(d), cost: side, fixed: hung });
    }
  }
  if (!kept.length && !leaves.length) return null;
  const cost = (k: Kept) => (k.idx.length / 3) * k.cost, total = (l: Kept[]) => l.reduce((n, k) => n + cost(k), 0);

  const moved = new Map<number, Float32Array>();
  let green: Kept[] = [];
  if (leaves.length) {
    const asKept = (f: Leaf): Kept => {
      let d = Infinity;
      for (const o of O) d = Math.min(d, reach(o, f.c[0], f.c[1], f.c[2]));
      return { p: f.p, idx: indexOf(f.p, f.faces), w: f.w, area: f.faces.reduce((n, t) => n + S.area[t], 0), band: band(d), cost: sideOf(pieces[f.p]), fixed: false };
    };
    const sum = (l: Leaf[]) => l.reduce((n, f) => n + f.cost, 0);
    const { inside, rest } = sum(leaves) + total(kept) > budget ? clumps(leaves) : { inside: [], rest: leaves };
    for (const f of rest) kept.push(asKept(f));
    const { kept: some, grow } = yield* sparse(inside, allowance(sum(inside), total(kept), budget));
    green = some.map(asKept);
    if (grow > 1) {
      const done = new Map<number, Uint8Array>();
      for (const f of some) {
        const s = of(pieces[f.p].g);
        let pos = moved.get(f.p);
        if (!pos) { moved.set(f.p, (pos = s.pos.slice())); done.set(f.p, new Uint8Array(s.pos.length / 3)); }
        enlarge(s.pos, pos, s.idx, first[f.p], f.faces, grow, done.get(f.p)!);
      }
    }
    yield;
  }
  budget -= total(green);


  const weigh = (k: Kept) => { const p = pieces[k.p]; return cost(k) * (p.mended ?? 1) * (!lean && once(p) ? 2 : 1); };
  const rank = (k: Kept) => (k.fixed ? Infinity : (k.w / Math.sqrt(Math.max(1, weigh(k)))) * (k.area > SOLID ? 50 : 1));
  const trim = (l: Kept[], most: number, all: boolean) => {
    let n = total(l);
    if (n <= most) return l;
    const gone = new Set<Kept>();
    for (const { k } of l.map((k) => ({ k, r: rank(k) })).sort((a, b) => a.r - b.r)) {
      if (n <= most) break;
      if (!all && (k.area > SOLID || k.fixed)) continue;
      gone.add(k); n -= cost(k);
    }
    return l.filter((k) => !gone.has(k));
  };
  let list = trim(kept, budget * 2.2, false);
  if (MeshoptSimplifier.supported && total(list) > budget) {
    const batches = new Map<number, Kept[]>();
    for (const k of list) { const key = (k.p * 4 + k.band) * 2 + (k.fixed ? 1 : 0), l = batches.get(key); if (l) l.push(k); else batches.set(key, [k]); }
    list = [];
    for (const l of batches.values()) {
      const big = l.filter((k) => k.area > SOLID), small = l.filter((k) => k.area <= SOLID);
      if (big.length) list.push({ ...big[0], idx: join(big.map((k) => k.idx)), w: big.reduce((n, k) => n + k.w, 0), area: big.reduce((n, k) => n + k.area, 0) });
      for (const k of small) list.push(k);
    }
    const source = list.map((k) => k.idx), cache = new Map<number, Map<number, Uint32Array>>();
    const start = total(list), aim = Math.min(0.9, (budget / start) * 0.8);
    for (const err of ERRORS) {
      if (total(list) <= budget) break;
      cache.clear();
      for (let j = 0; j < list.length; j++) {
        const k = list[j], p = pieces[k.p], src = source[j];
        if (k.fixed || p.look.cut || src.length < 36 * 3) continue;
        const s = of(p.g), whole = src.length === s.idx.length;
        let memo = cache.get(p.g);
        if (!memo) cache.set(p.g, (memo = new Map()));
        let r = whole ? memo.get(k.band) : undefined;
        if (!r) {
          const loose = !p.lm && !p.mended && k.area <= SOLID && err > ERRORS[0];
          r = yield* coarsen(s, src, src.length * aim, (err * GROW[k.band] * (p.mended ? 0.5 : 1)) / p.scale, loose ? ['ErrorAbsolute', 'Sparse', 'Permissive'] : ['ErrorAbsolute', 'Sparse']);
          if (whole) memo.set(k.band, r);
          if ((work += src.length / 3) > 3000) { work = 0; yield; }
        }
        if (r.length) k.idx = r;
      }
    }
  }

  list = trim(list, budget, false);
  let now = total(list);
  if (now > budget) {
    if (now > budget && MeshoptSimplifier.supported) {
      const share = (budget * 0.95) / now;
      for (const k of list) {
        if (k.idx.length < 60 * 3) continue;
        try { const r = MeshoptSimplifier.simplifySloppy(k.idx, of(pieces[k.p].g).pos, 3, null, Math.floor((k.idx.length * share) / 3) * 3, 1)[0]; if (r.length) k.idx = r; } catch {   }
        yield;
      }
      now = total(list);
    }
    list = trim(list, budget, true);
  }
  const out = new Map<number, Uint32Array[]>();
  for (const k of green.length ? list.concat(green) : list) { const l = out.get(k.p); if (l) l.push(k.idx); else out.set(k.p, [k.idx]); }
  return pieces.map((p, i) => {
    const l = out.get(i), idx = !l ? null : l.length === 1 ? l[0].slice() : join(l), pos = moved.get(i);
    return idx && (pos || once(p)) ? { idx, once: once(p), pos } : idx;
  });
}
