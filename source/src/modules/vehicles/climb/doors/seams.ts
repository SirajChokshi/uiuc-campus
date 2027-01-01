import { MARK } from '../../dooranim/mark.ts';
import { bufOf, idxOf, S } from '../../dooranim/scan.ts';
import { pace, type Steps } from '../../dooranim/steps.ts';
import { FINISH, FINISH_STEP } from '../../finish.ts';
import { RIG } from '../../mesh.ts';
import type { Part } from '../../model.ts';
import { authoredOf, surfaceIndex } from '../../wreck/authored/index.ts';

const CARS = new Set(['sedan', 'hatchback', 'suv', 'pickup', 'sports', 'police', 'taxi']);
export const fitsSeams = (kind: string) => CARS.has(kind);

const fixed = (b: Float32Array, o: number) => b[o + 18] === RIG.fixed && b[o + 16] < MARK;
const painted = (b: Float32Array, o: number) => b[o + 11] > 1.5;
const lamp = (b: Float32Array, o: number) => b[o + 12] % FINISH_STEP > 0.5;
const cabin = (b: Float32Array, o: number) => Math.floor(b[o + 12] / FINISH_STEP) === FINISH.cabin;

export interface Island { tris: [number, number][]; z0: number; z1: number; y0: number; y1: number; x0: number; x1: number; area: number; paint: boolean; lamp: boolean; cabin: boolean }
export interface Seams {
  islands: Island[];
  kept: Set<number>[];
  lamps: Set<number>[];
  mirror: Set<number>[];
  seam: Float32Array;
  seamAt: number;
}

export function* seamsOf(parts: Part[], side: number, near: number[][], inner: number): Steps<Seams> {
  const kept = parts.map(() => new Set<number>()), lamps = parts.map(() => new Set<number>()), mirror = parts.map(() => new Set<number>());
  const carried = parts.map((p) => new Uint8Array(p.geo.attributes.position.count));
  const a = authoredOf(parts);
  if (a) {
    const of = new Map(parts.map((_, k) => [surfaceIndex(parts[k]), k]));
    for (const q of Object.values(a.parts)) for (const s of q?.spans ?? []) {
      const k = of.get(s.part);
      if (k === undefined) continue;
      const mark = q!.name === (side < 0 ? 'mirrorL' : 'mirrorR') ? 2 : 1;
      for (let i = s.start; i < s.start + s.count; i++) carried[k][i] = Math.max(carried[k][i], mark);
    }
  }
  const weld = new Map<number, number>(), up: number[] = [];
  const find = (i: number) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  const join = (i: number, j: number) => { i = find(i); j = find(j); if (i !== j) up[i] = j; };
  const at = (b: Float32Array, o: number) => {
    const key = ((Math.round(b[o] * 1000) + 4000) * 8000 + Math.round(b[o + 1] * 1000) + 2000) * 12000 + Math.round(b[o + 2] * 1000) + 6000;
    const k = key * 2 + (painted(b, o) ? 1 : 0);
    let w = weld.get(k);
    if (w === undefined) weld.set(k, (w = up.push(up.length) - 1));
    return w;
  };
  const list: number[] = [];
  for (let k = 0; k < parts.length; k++) {
    const p = parts[k], b = bufOf(p.geo), I = idxOf(p.geo);
    const N = near[k];
    for (let j = 0; j < N.length; j++) {
      if (j % pace(1500) === 0) yield;
      const t = N[j], A = I[t], B = I[t + 1], C = I[t + 2];
      if (carried[k][A]) { (carried[k][A] === 2 ? mirror : kept)[k].add(t); continue; }
      if (p.glass) continue;
      if (lamp(b, A * S)) lamps[k].add(t);
      const u = at(b, A * S), v = at(b, B * S), w = at(b, C * S);
      join(u, v); join(u, w);
      list.push(k, t, u);
    }
  }
  const by = new Map<number, Island>();
  const seam = new Float32Array(800), seamAt = -4;
  for (let j = 0; j < list.length; j += 3) {
    if (j % pace(6000) === 0) yield;
    const k = list[j], t = list[j + 1], r = find(list[j + 2]), b = bufOf(parts[k].geo), I = idxOf(parts[k].geo);
    let q = by.get(r);
    if (!q) by.set(r, (q = { tris: [], z0: 9, z1: -9, y0: 9, y1: -9, x0: 9, x1: -9, area: 0, paint: painted(b, I[t] * S), lamp: false, cabin: cabin(b, I[t] * S) }));
    q.tris.push([k, t]);
    for (let e = 0; e < 3; e++) {
      const o = I[t + e] * S, x = b[o] * side;
      if (x < q.x0) q.x0 = x; if (x > q.x1) q.x1 = x;
      if (b[o + 1] < q.y0) q.y0 = b[o + 1]; if (b[o + 1] > q.y1) q.y1 = b[o + 1];
      if (b[o + 2] < q.z0) q.z0 = b[o + 2]; if (b[o + 2] > q.z1) q.z1 = b[o + 2];
    }
    const A = I[t] * S, B = I[t + 1] * S, C = I[t + 2] * S;
    const ux = b[B] - b[A], uy = b[B + 1] - b[A + 1], uz = b[B + 2] - b[A + 2], vx = b[C] - b[A], vy = b[C + 1] - b[A + 1], vz = b[C + 2] - b[A + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz);
    q.area += Math.abs(nx) / 2;
    if (lamp(b, A)) q.lamp = true;
    if (q.paint && l > 1e-9 && Math.abs(nz) / l > 0.6 && Math.abs(ny) / l < 0.5) {
      const x = ((b[A] + b[B] + b[C]) / 3) * side;
      if (x > inner) {
        const c = Math.floor(((b[A + 2] + b[B + 2] + b[C + 2]) / 3 - seamAt) * 100);
        if (c >= 0 && c < 800) seam[c] += l / 2;
      }
    }
  }
  return { islands: [...by.values()], kept, lamps, mirror, seam, seamAt };
}

export function seamNear(s: Seams, z: number, r: number) {
  const c = Math.floor((z - s.seamAt) * 100), n = Math.round(r * 100);
  let best = 0, at = z;
  for (let i = Math.max(1, c - n); i <= Math.min(798, c + n); i++) {
    const w = (s.seam[i] + 0.5 * (s.seam[i - 1] + s.seam[i + 1])) * (1 - 0.5 * Math.abs(i - c) / n);
    if (w > best) { best = w; at = s.seamAt + (i + 0.5) / 100; }
  }
  return best > 0.0012 ? at : z;
}

export function doorSkin(s: Seams, z0: number, z1: number, belt: number) {
  let best: Island | null = null, score = 0;
  const mid = (z0 + z1) / 2;
  for (const q of s.islands) {
    if (!q.paint || q.area < 0.25) continue;
    const l = q.z1 - q.z0, h = q.y1 - q.y0;
    if (l < 0.55 || l > 1.6 || h < 0.35 || h > 1.1 || q.y1 > belt + 0.2 || q.y0 > belt - 0.3) continue;
    if (mid < q.z0 || mid > q.z1) continue;
    const overlap = Math.min(z1, q.z1) - Math.max(z0, q.z0);
    if (overlap / l < 0.6) continue;
    const w = overlap * (1 - Math.abs((q.z0 + q.z1) / 2 - mid));
    if (w > score) { score = w; best = q; }
  }
  return best;
}

export function outlineOf(parts: Part[], q: Island) {
  const n = 16, front = new Float32Array(n).fill(9), rear = new Float32Array(n).fill(-9), low = new Float32Array(n).fill(9);
  const h = q.y1 - q.y0, l = q.z1 - q.z0;
  for (const [k, t] of q.tris) {
    const b = bufOf(parts[k].geo), I = idxOf(parts[k].geo);
    for (let e = 0; e < 3; e++) {
      const A = I[t + e] * S, B = I[t + ((e + 1) % 3)] * S;
      const m = Math.max(1, Math.ceil(Math.hypot(b[B + 1] - b[A + 1], b[B + 2] - b[A + 2]) / 0.02));
      for (let i = 0; i <= m; i++) {
        const y = b[A + 1] + ((b[B + 1] - b[A + 1]) * i) / m, z = b[A + 2] + ((b[B + 2] - b[A + 2]) * i) / m;
        const r = Math.min(n - 1, Math.floor(((y - q.y0) / h) * n)), c = Math.min(n - 1, Math.floor(((z - q.z0) / l) * n));
        if (z < front[r]) front[r] = z; if (z > rear[r]) rear[r] = z;
        if (y < low[c]) low[c] = y;
      }
    }
  }
  for (let i = 0; i < n; i++) {
    if (front[i] > rear[i]) { front[i] = q.z0; rear[i] = q.z1; }
    if (low[i] > q.y1) low[i] = q.y0;
  }
  const pick = (a: Float32Array, f: number) => a[Math.max(0, Math.min(n - 1, Math.floor(f * n)))];
  return {
    front: (y: number) => pick(front, (y - q.y0) / h),
    rear: (y: number) => pick(rear, (y - q.y0) / h),
    low: (z: number) => pick(low, (z - q.z0) / l),
  };
}

export function wholePieces(s: Seams, skin: Island | null, others: Island[], inside: (z: number, y: number, x: number) => boolean, mirror: boolean, parts: number, near: number[][]) {
  const take = Array.from({ length: parts }, () => new Set<number>()), keep = s.kept.map((k) => new Set(k));
  const put = (to: Set<number>[], q: Island) => { for (const [k, t] of q.tris) to[k].add(t); };
  if (skin) put(take, skin);
  for (const o of others) put(keep, o);
  for (const q of s.islands) {
    if (q === skin || others.includes(q)) continue;
    if (q.lamp && !mirror) { put(keep, q); continue; }
    if (q.cabin || q.z1 - q.z0 > 0.4 || q.y1 - q.y0 > 0.3) continue;
    let n = 0;
    for (const [u, v] of [[0.5, 0.5], [0.1, 0.1], [0.9, 0.1], [0.1, 0.9], [0.9, 0.9]]) if (inside(q.z0 + (q.z1 - q.z0) * u, q.y0 + (q.y1 - q.y0) * v, q.x1)) n++;
    if (n === 0) continue;
    if (n === 5 || inside((q.z0 + q.z1) / 2, (q.y0 + q.y1) / 2, q.x1)) put(take, q);
    else put(keep, q);
  }
  if (!mirror) s.lamps.forEach((l, k) => { for (const t of l) { take[k].delete(t); keep[k].add(t); } });
  s.mirror.forEach((m, k) => { if (near[k].length) for (const t of m) (mirror ? take : keep)[k].add(t); });
  return { take, keep };
}
