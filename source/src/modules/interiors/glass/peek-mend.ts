
import * as THREE from 'three/webgpu';
import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js';
import type { Steps } from '../hero-pace.ts';
import { reach, type Opening } from './peek-opening.ts';

type N = any;
type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;

export interface Part { g: THREE.BufferGeometry; M: THREE.Matrix4 }

export interface Wear { n: number; bent: number; torn: number; broken: number }

const SAMPLE = 1500;
const FEW = 60;

const flat = (a: Attr, size: number) => (!(a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute && !a.normalized && a.itemSize === size && a.array instanceof Float32Array ? (a.array as Float32Array) : null);

export function wear(g: THREE.BufferGeometry, into: Wear = { n: 0, bent: 0, torn: 0, broken: 0 }): Wear {
  const P = g.attributes.position, Nn = g.attributes.normal, U = g.attributes.uv, ix = g.index?.array;
  const count = Math.floor((ix ? ix.length : P.count) / 3), step = Math.max(1, count / SAMPLE);
  const p = new Float64Array(9), n = new Float64Array(9), u = new Float64Array(6);
  for (let f = 0; f < count; f += step) {
    const t = Math.floor(f) * 3;
    for (let k = 0; k < 3; k++) {
      const i = ix ? ix[t + k] : t + k;
      p[k * 3] = P.getX(i); p[k * 3 + 1] = P.getY(i); p[k * 3 + 2] = P.getZ(i);
      if (Nn) { n[k * 3] = Nn.getX(i); n[k * 3 + 1] = Nn.getY(i); n[k * 3 + 2] = Nn.getZ(i); }
      if (U) { u[k * 2] = U.getX(i); u[k * 2 + 1] = U.getY(i); }
    }
    const ax = p[3] - p[0], ay = p[4] - p[1], az = p[5] - p[2], bx = p[6] - p[0], by = p[7] - p[1], bz = p[8] - p[2];
    let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (l < 2e-4) continue;
    nx /= l; ny /= l; nz /= l;
    into.n += step;
    let split = false;
    if (Nn) {
      const d0 = n[0] * nx + n[1] * ny + n[2] * nz, d1 = n[3] * nx + n[4] * ny + n[5] * nz, d2 = n[6] * nx + n[7] * ny + n[8] * nz, hi = Math.max(d0, d1, d2), gap = hi - Math.min(d0, d1, d2);
      if (gap > 0.3) into.bent += step;
      split = gap > 0.6 && hi > 0.95;
    }
    if (U) {
      const x1 = Math.sqrt(ax * ax + ay * ay + az * az), x2 = (ax * bx + ay * by + az * bz) / x1, y2 = l / x1;
      const s0 = (u[2] - u[0]) / x1, s1 = (u[3] - u[1]) / x1, t0 = (u[4] - u[0] - s0 * x2) / y2, t1 = (u[5] - u[1] - s1 * x2) / y2;
      const a = s0 * s0 + s1 * s1, b = t0 * t0 + t1 * t1, c = s0 * t0 + s1 * t1, s = a + b, d = Math.sqrt((a - b) ** 2 + 4 * c * c);
      if (s > 1e-10 && s + d > 16 * (s - d)) { into.torn += step; if (split) into.broken += step; }
    }
  }
  return into;
}
const bent = (w: Wear) => (w.n ? w.bent / w.n : 0), torn = (w: Wear) => (w.n ? w.torn / w.n : 0);
export const addWear = (a: Wear, b: Wear): Wear => ({ n: a.n + b.n, bent: a.bent + b.bent, torn: a.torn + b.torn, broken: a.broken + b.broken });

export function suspect(all: Wear) {
  return all.n >= FEW * 4 && all.broken >= 0.04 * all.n;
}
export function worn(coarse: Wear, fine: Wear) {
  return coarse.n >= FEW && fine.n >= FEW && (bent(coarse) - bent(fine) >= 0.1 || torn(coarse) - torn(fine) >= 0.15);
}
export function damaged(pairs: [Wear, Wear][]) {
  let n = 0, bad = 0, more = 0;
  for (const [c, f] of pairs) {
    if (!c.n || !f.n) continue;
    n += c.n;
    if (worn(c, f)) bad += c.n;
    more += c.n * (Math.max(0, bent(c) - bent(f)) + 0.5 * Math.max(0, torn(c) - torn(f)));
  }
  return n > 0 && bad >= 0.5 * n && more >= 0.2 * n;
}

const clean = (s: string | undefined) => THREE.PropertyBinding.sanitizeNodeName(s ?? '');
const facesIn = (j: N, pr: N) => Math.floor((j.accessors?.[pr.indices ?? pr.attributes?.POSITION]?.count ?? 0) / 3);

export function census(j: N, levels: Map<string, number>, shown: Set<number>, keep?: (level: number, material: string) => boolean) {
  const names = new Map([...levels].map(([k, v]) => [clean(k), v])), out = new Map<string, number>();
  const nodes: N[] = j.nodes ?? [], scene = j.scenes?.[j.scene ?? 0];
  const walk = (i: number, level: number, off: boolean) => {
    const n = nodes[i];
    if (!n) return;
    const name = clean(n.name), l = names.get(name) ?? level, gone = off || (l >= 0 && !shown.has(l)) || (names.has(name) && !shown.has(l)) || /^shadow_proxy/i.test(name);
    if (n.mesh !== undefined) {
      const m = j.meshes[n.mesh], repeated = !!n.extensions?.EXT_mesh_gpu_instancing || n.skin !== undefined;
      const left: N[] = [];
      if (!gone && !repeated) for (const pr of m.primitives ?? []) {
        const mat = j.materials?.[pr.material]?.name ?? '';
        if ((pr.mode ?? 4) !== 4) continue;
        const k = `${l}|${mat}`;
        out.set(k, (out.get(k) ?? 0) + facesIn(j, pr));
        if (keep?.(l, mat)) left.push(pr);
      }
      if (keep) {
        if (!left.length) delete n.mesh;
        else if (left.length < m.primitives.length) n.mesh = j.meshes.push({ ...m, primitives: left }) - 1;
      }
    }
    for (const c of n.children ?? []) walk(c, l, gone);
  };
  for (const r of scene?.nodes ?? []) walk(r, -1, false);
  return out;
}

function placed({ g, M }: Part) {
  const P = g.attributes.position, e = M.elements, out = new Float32Array(P.count * 3), src = flat(P, 3);
  for (let i = 0; i < P.count; i++) {
    const x = src ? src[i * 3] : P.getX(i), y = src ? src[i * 3 + 1] : P.getY(i), z = src ? src[i * 3 + 2] : P.getZ(i);
    out[i * 3] = e[0] * x + e[4] * y + e[8] * z + e[12]; out[i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; out[i * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
  }
  return out;
}
const indexOf = (g: THREE.BufferGeometry) => (g.index ? Uint32Array.from(g.index.array) : Uint32Array.from({ length: g.attributes.position.count }, (_, i) => i));

export class Near {
  private x0: number; private z0: number; private y0: number; private nx: number; private ny: number; private nz: number; private d: Float32Array;
  private O: Opening[];
  constructor(O: Opening[], most: number) {
    this.O = O;
    const xs = O.map((o) => o.c[0]), ys = O.map((o) => o.c[1]), zs = O.map((o) => o.c[2]), r = most + Math.max(...O.map((o) => Math.max(o.hw, o.hh)));
    this.x0 = Math.min(...xs) - r; this.y0 = Math.min(...ys) - r; this.z0 = Math.min(...zs) - r;
    this.nx = Math.ceil((Math.max(...xs) + r - this.x0) / GRID); this.ny = Math.ceil((Math.max(...ys) + r - this.y0) / GRID); this.nz = Math.ceil((Math.max(...zs) + r - this.z0) / GRID);
    this.d = new Float32Array(this.nx * this.ny * this.nz).fill(-1);
  }
  at(x: number, y: number, z: number) {
    const i = Math.floor((x - this.x0) / GRID), j = Math.floor((y - this.y0) / GRID), k = Math.floor((z - this.z0) / GRID);
    if (i < 0 || j < 0 || k < 0 || i >= this.nx || j >= this.ny || k >= this.nz) return Infinity;
    const c = (j * this.nz + k) * this.nx + i;
    let d = this.d[c];
    if (d < 0) {
      d = Infinity;
      const cx = this.x0 + (i + 0.5) * GRID, cy = this.y0 + (j + 0.5) * GRID, cz = this.z0 + (k + 0.5) * GRID;
      for (const o of this.O) { const r = reach(o, cx, cy, cz); if (r < d) d = r; }
      this.d[c] = d;
    }
    return d;
  }
}
const GRID = 1;

export const REACH = 14;
export const MOST_ADDED = 150000;
const EASE: [number, number][] = [[4, 0.008], [8, 0.016], [Infinity, 0.03]];
const CELL = 0.4;
const cellKey = (i: number, j: number, k: number) => ((i + 2048) * 4096 + (k + 2048)) * 4096 + ((j + 2048) & 4095);

function objects(pos: Float32Array, idx: Uint32Array) {
  const n = pos.length / 3, up = Int32Array.from({ length: n }, (_, i) => i), at = new Map<number, number>();
  const find = (i: number) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  for (let q = 0; q < idx.length; q++) {
    const i = idx[q];
    if (up[i] !== i) continue;
    const k = (Math.round(pos[i * 3] * 200) & 0x1ffff) * 2 ** 34 + (Math.round(pos[i * 3 + 1] * 200) & 0x1ffff) * 2 ** 17 + (Math.round(pos[i * 3 + 2] * 200) & 0x1ffff), j = at.get(k);
    if (j === undefined) at.set(k, i); else up[i] = j;
  }
  for (let i = 0; i < idx.length; i += 3) { const a = find(idx[i]); up[find(idx[i + 1])] = a; up[find(idx[i + 2])] = a; }
  for (let i = 0; i < n; i++) up[i] = find(i);
  return up;
}

function cover(pos: Float32Array, a: number, b: number, c: number, f: (k: number) => void) {
  a *= 3; b *= 3; c *= 3;
  const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
  const long = Math.sqrt(Math.max(ux * ux + uy * uy + uz * uz, vx * vx + vy * vy + vz * vz, (ux - vx) ** 2 + (uy - vy) ** 2 + (uz - vz) ** 2)), n = Math.min(16, Math.max(1, Math.ceil(long / CELL)));
  let last = -1;
  for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
    const s = i / n, t = j / n, k = cellKey(Math.floor((pos[a] + ux * s + vx * t) / CELL), Math.floor((pos[a + 1] + uy * s + vy * t) / CELL), Math.floor((pos[a + 2] + uz * s + vz * t) / CELL));
    if (k !== last) { f(k); last = k; }
  }
}

function ease(pos: Float32Array, idx: Uint32Array, err: number) {
  if (!MeshoptSimplifier.supported || idx.length < 36 * 3) return idx;
  try { const r = MeshoptSimplifier.simplify(idx, pos, 3, 0, err, ['ErrorAbsolute', 'Sparse'])[0]; return r.length ? r : idx; } catch { return idx; }
}

export interface Mended { coarse: Uint32Array[]; fine: Uint32Array[]; ratio: number;   added: number }

export function* mend(coarse: Part[], fine: Part[], near: Near, most = REACH, whole = false): Steps<Mended | null> {
  const F = fine.map((p) => ({ pos: placed(p), idx: indexOf(p.g), G: new Int32Array(0), dist: new Float32Array(0) }));
  let all = true, any = false;
  for (const f of F) {
    const { pos, idx } = f, G = (f.G = objects(pos, idx)), dist = (f.dist = new Float32Array(pos.length / 3).fill(Infinity));
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3, o = G[idx[t]];
      const d = Math.min(near.at((pos[a] + pos[b] + pos[c]) / 3, (pos[a + 1] + pos[b + 1] + pos[c + 1]) / 3, (pos[a + 2] + pos[b + 2] + pos[c + 2]) / 3), near.at(pos[a], pos[a + 1], pos[a + 2]));
      if (d < dist[o]) dist[o] = d;
    }
    for (let t = 0; t < idx.length; t += 3) if (dist[G[idx[t]]] > most) all = false; else any = true;
    yield;
  }
  if (!any) return null;
  const taken = new Set<number>(), left = new Set<number>(), out: Uint32Array[] = [], take = (k: number) => { taken.add(k); }, leave = (k: number) => { left.add(k); };
  let count = 0;
  for (const { pos, idx, G, dist } of F) {
    const bands: number[][] = EASE.map(() => []);
    for (let t = 0; t < idx.length; t += 3) {
      const d = dist[G[idx[t]]];
      if (d > most) { cover(pos, idx[t], idx[t + 1], idx[t + 2], leave); continue; }
      if (!all) cover(pos, idx[t], idx[t + 1], idx[t + 2], take);
      bands[EASE.findIndex(([r]) => d < r)].push(idx[t], idx[t + 1], idx[t + 2]);
    }
    const parts: Uint32Array[] = [];
    for (let i = 0; i < bands.length; i++) {
      if (!bands[i].length) continue;
      const b = Uint32Array.from(bands[i]);
      parts.push(whole ? b : ease(pos, b, EASE[i][1]));
      yield;
    }
    const joined = new Uint32Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) { joined.set(p, at); at += p.length; }
    out.push(joined); count += joined.length / 3;
  }
  if (!count) return null;
  let gone = 0;
  const rest = coarse.map((part) => {
    const idx = indexOf(part.g);
    if (all) { gone += idx.length / 3; return new Uint32Array(0); }
    const pos = placed(part);
    const keep = new Uint32Array(idx.length);
    let n = 0;
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
      const x = (pos[a] + pos[b] + pos[c]) / 3, y = (pos[a + 1] + pos[b + 1] + pos[c + 1]) / 3, z = (pos[a + 2] + pos[b + 2] + pos[c + 2]) / 3;
      const i = Math.floor(x / CELL), j = Math.floor(y / CELL), k = Math.floor(z / CELL), key = cellKey(i, j, k);
      let drop = taken.has(key);
      if (drop && left.has(key)) drop = near.at(x, y, z) <= most;
      else if (!drop && !left.has(key)) {
        let hit = 0, miss = 0;
        for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) for (let w = -1; w <= 1; w++) { const q = cellKey(i + u, j + v, k + w); if (taken.has(q)) hit++; if (left.has(q)) miss++; }
        drop = hit || miss ? hit >= miss : near.at(x, y, z) <= most;
      }
      if (drop) gone++; else { keep[n++] = idx[t]; keep[n++] = idx[t + 1]; keep[n++] = idx[t + 2]; }
    }
    return keep.slice(0, n);
  });
  return { coarse: rest, fine: out, ratio: Math.min(1, Math.max(0.25, gone / count)), added: count - gone };
}
