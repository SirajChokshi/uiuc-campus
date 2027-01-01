import * as THREE from 'three/webgpu';
import { HEAD, JAW, NECK, fing, fore, hand, thigh, upper } from '../../rig.ts';
import { SURF } from '../../roles.ts';
import { alongArm, armOf, partOf } from './outfit.ts';
import { flat, readable } from './read.ts';
import type { Cloth } from './tailor.ts';

export interface Cut {
  geometry: THREE.BufferGeometry;
  sleeves: number; all: number;
  body: number;
  front: Float32Array;
  cuffs: Float32Array;
  hip: number[] | null;
  bytes: number;
  gone: boolean;
  dispose(): void;
}

export const LOW = 0.8, HIGH = 1.6, ROWS = 16;
export const SEVER = 0.3;
export const CAP = 0.4;

const isHead = (b: number) => b === HEAD || b === JAW;


export interface CutOptions {
  sleeves: boolean;
  cap?: number;
  tuck?: boolean;
  bare?: (i: number, t: number) => boolean;
  twist?: boolean;
  fit?: Cloth;
  legs?: [number, number];
  legKind?: number;
}

export function clothOf(g: THREE.BufferGeometry): Cloth | null {
  const A = g.attributes;
  if (!readable(g.index) || !readable(A.position) || !readable(A.aBones) || !readable(A.aWeights) || g.groups.length) return null;
  return { P: flat(A.position, 3), B: flat(A.aBones, 4), W: flat(A.aWeights, 4), I: g.index.array as ArrayLike<number>, N: readable(A.normal) ? flat(A.normal, 3) : undefined };
}

export function cutBody(g: THREE.BufferGeometry, J: ArrayLike<number>, o: CutOptions): Cut | null {
  const A = g.attributes, I = g.index;
  if (!readable(I) || !readable(A.position) || g.groups.length) return null;
  const four = readable(A.aBones) && readable(A.aWeights);
  if (!four && !readable(A.aSkin)) return null;
  const F = four ? o.fit : undefined;
  let P = F ? (o.legs ? F.P.slice() : F.P) : flat(A.position, 3);
  const n = P.length / 3;
  const B = F ? F.B.slice() : four ? flat(A.aBones, 4) : new Float32Array(n * 4), W = F ? F.W.slice() : four ? flat(A.aWeights, 4) : new Float32Array(n * 4);
  const K = four ? null : flat(A.aSkin, 4);
  if (K) for (let i = 0; i < n; i++) { B[i * 4] = K[i * 4]; B[i * 4 + 1] = K[i * 4 + 1]; W[i * 4] = K[i * 4 + 2]; W[i * 4 + 1] = 1 - K[i * 4 + 2]; }
  const S = four && readable(A.aSurf) && g.userData.surf === 'body' ? flat(A.aSurf, 4) : null;
  const neckY = J[NECK * 3 + 1], neckZ = J[NECK * 3 + 2], hipY = J[thigh(1) * 3 + 1];
  let waist = -1;
  if (o.legs && F?.pants) {
    const ys: number[] = [];
    for (let i = 0; i < n; i++) if (F.pants[i] && P[i * 3 + 1] > hipY) ys.push(P[i * 3 + 1]);
    ys.sort((p, q) => p - q);
    if (ys.length > 20) waist = Math.min(ys[Math.floor(ys.length * 0.9)] - 0.02, hipY + 0.12);
    if (waist < hipY + 0.03) waist = -1;
  }

  const tag = new Uint8Array(n), side = new Int8Array(n).fill(-1), along = new Float32Array(n), seat = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    let head = 0, neck = 0, arm = 0, paw = 0, s = -1;
    for (let c = 0; c < 4; c++) {
      const w = W[i * 4 + c], b = B[i * 4 + c] | 0;
      if (w <= 0) continue;
      if (isHead(b)) head += w; else if (b === NECK) neck += w;
      const a = armOf(b);
      if (a >= 0) { arm += w; s = a; if (partOf(b) >= 3) paw += w; }
    }
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
    const kind = S ? Math.round(S[i * 4]) : K ? Math.round(K[i * 4 + 3]) % 16 : -1;
    const skin = S ? kind === SURF.skin : false;
    if (K && (kind === 1 || kind === 2 || kind === 11 || kind === 12)) { tag[i] = 1; continue; }
    if (S && (kind === SURF.eye || kind === SURF.hair)) { tag[i] = 1; continue; }
    if (head > 0.4) { tag[i] = 1; continue; }
    const inNeck = Math.hypot(x, z - neckZ) < 0.085;
    if ((skin || (K && kind === 0)) ? (y > neckY + 0.01 && inNeck) || (neck > 0.7 && y > neckY) : neck > 0.8 && y > neckY + 0.06) { tag[i] = 1; continue; }
    if (o.legs && y > o.legs[0] && y < o.legs[1] && !skin && !(S && (kind === SURF.leather || kind === SURF.hard)) && !(K && (kind === 7 || kind === 8))) {
      let lw = 0, fw = 0;
      for (let c = 0; c < 4; c++) { const b = B[i * 4 + c] | 0; if (b >= 16 && W[i * 4 + c] > 0) { lw += W[i * 4 + c]; if ((b - 16) % 4 >= 2) fw += W[i * 4 + c]; } }
      const same = K ? kind === 4 || kind === 0 : !S || o.legKind === undefined || kind === o.legKind;
      if (waist > 0 && F?.pants?.[i] && fw < 0.5) { tag[i] = 1; continue; }
      if (lw > 0.5 && fw < 0.5 && (same || y < o.legs[1] - 0.14)) { tag[i] = 1; continue; }
    }
    if (F?.pants?.[i] && y >= o.legs![1] && y < waist) { tag[i] = 1; continue; }
    if (o.legs && waist < 0 && y >= o.legs[1] && y < o.legs[1] + 0.08 && !skin && !(S && (kind === SURF.leather || kind === SURF.hard)) && !(K && (kind === 7 || kind === 8)) && arm < 0.5) {
      let lw = 0;
      for (let c = 0; c < 4; c++) if ((B[i * 4 + c] | 0) >= 16) lw += W[i * 4 + c];
      if (lw > 0.3 && (K ? kind === 4 || kind === 0 : !S || o.legKind === undefined || kind === o.legKind)) seat[i] = 1;
    }
    if (arm >= 0.5) {
      const t = alongArm(J, y);
      side[i] = s; along[i] = t;
      if (!o.sleeves && t < (o.cap ?? CAP)) continue;
      if (!o.sleeves || skin || (paw > 0.6 && t > 1.08) || t > 1.15 || (o.bare && o.bare(i, t))) { tag[i] = 1; continue; }
      tag[i] = t > SEVER ? 2 : 3;
    }
  }

  let tucked = false;
  if (o.tuck && !o.sleeves && four) {
    const cap = o.cap ?? CAP;
    for (let i = 0; i < n; i++) {
      if (side[i] < 0 || tag[i] === 1 || along[i] < cap * 0.3) continue;
      if (!tucked) { P = P.slice(); tucked = true; }
      const u = upper(side[i]) * 3, k = 0.35 * THREE.MathUtils.smoothstep(along[i], cap * 0.3, cap);
      P[i * 3] += (J[u] - P[i * 3]) * k; P[i * 3 + 2] += (J[u + 2] - P[i * 3 + 2]) * k;
    }
  }
  let hip: number[] | null = null, hemmed = false;
  if (o.legs && waist > 0 && F?.pants) {
    const jx = J[thigh(1) * 3], jz = J[thigh(1) * 3 + 2], out: number[] = [];
    for (const y of [o.legs[1], hipY, waist]) {
      const xs: number[] = [], zs: number[] = [];
      for (let i = 0; i < n; i++) if (F.pants[i] && Math.abs(P[i * 3 + 1] - y) < 0.025) { xs.push(Math.abs(P[i * 3])); zs.push(jz - P[i * 3 + 2]); }
      if (xs.length < 8) break;
      xs.sort((p, q) => p - q); zs.sort((p, q) => p - q);
      const lo = Math.floor(xs.length * 0.03), hi = Math.floor(xs.length * 0.97);
      out.push(xs[hi] - jx, (zs[hi] + zs[lo]) / 2, (zs[hi] - zs[lo]) / 2);
    }
    if (out.length === 9) {
      hip = [0, out[1], out[0], out[2], waist - hipY, ...out.slice(3)];
      const all = I.array;
      for (let t = 0; t + 2 < all.length; t += 3) {
        if (tag[all[t]] !== 1 && tag[all[t + 1]] !== 1 && tag[all[t + 2]] !== 1) continue;
        for (let k = 0; k < 3; k++) { const i = all[t + k]; if (F.pants[i] && tag[i] !== 1 && P[i * 3 + 1] >= waist) P[i * 3 + 1] = waist + 0.004; }
      }
      for (let i = 0; i < n; i++) {
        if (!F.pants[i] || tag[i] === 1 || P[i * 3 + 1] < waist) continue;
        const k = 0.05 * THREE.MathUtils.smoothstep(waist + 0.025 - P[i * 3 + 1], 0, 0.02);
        P[i * 3] *= 1 - k; P[i * 3 + 2] += (jz - out[7] - P[i * 3 + 2]) * k;
      }
      hemmed = true;
    } else for (let i = 0; i < n; i++) if (F.pants[i] && P[i * 3 + 1] >= o.legs[1] && P[i * 3 + 1] < waist) tag[i] = 0;
  } else if (o.legs) {
    const jx = J[thigh(1) * 3], jz = J[thigh(1) * 3 + 2], xs: number[] = [], zs: number[] = [];
    for (let i = 0; i < n; i++) if (seat[i] && P[i * 3 + 1] < o.legs[1] + 0.04) { xs.push(Math.abs(P[i * 3]) - jx); zs.push(jz - P[i * 3 + 2]); }
    if (xs.length > 12) {
      xs.sort((p, q) => p - q); zs.sort((p, q) => p - q);
      const lo = Math.floor(xs.length * 0.03), hi = Math.floor(xs.length * 0.97);
      const w = (xs[hi] - xs[lo]) / 2, d = (zs[hi] - zs[lo]) / 2;
      if (w > 0.03 && d > 0.03) hip = [(xs[hi] + xs[lo]) / 2, (zs[hi] + zs[lo]) / 2, w, d];
    }
    if (hip) {
      const all = I.array;
      for (let t = 0; t + 2 < all.length; t += 3) {
        const a = all[t], b = all[t + 1], c = all[t + 2];
        if (tag[a] !== 1 && tag[b] !== 1 && tag[c] !== 1) continue;
        for (let k = 0; k < 3; k++) {
          const i = all[t + k];
          if (!seat[i] || tag[i] === 1) continue;
          P[i * 3 + 1] = Math.min(P[i * 3 + 1], o.legs[1] + 0.005);
          hemmed = true;
        }
      }
      for (let i = 0; i < n; i++) {
        if (!seat[i] || tag[i] === 1) continue;
        const k = 0.08 * THREE.MathUtils.smoothstep(o.legs[1] + 0.03 - P[i * 3 + 1], 0, 0.025), s = P[i * 3] < 0 ? -1 : 1;
        P[i * 3] += (s * (jx + hip[0]) - P[i * 3]) * k; P[i * 3 + 2] += (jz - hip[1] - P[i * 3 + 2]) * k;
        hemmed = true;
      }
    }
  }
  const cuffs = new Float32Array(8);
  if (o.sleeves) for (const s of [0, 1]) {
    const ts: number[] = [];
    for (let i = 0; i < n; i++) if (tag[i] === 2 && side[i] === s) ts.push(along[i]);
    if (ts.length < 8) continue;
    ts.sort((p, q) => p - q);
    const end = ts[Math.floor(ts.length * 0.97)];
    let x0 = 9, x1 = -9, z0 = 9, z1 = -9;
    for (let i = 0; i < n; i++) if (tag[i] === 2 && side[i] === s && along[i] > end - 0.08 && along[i] <= end + 0.01) {
      x0 = Math.min(x0, P[i * 3]); x1 = Math.max(x1, P[i * 3]); z0 = Math.min(z0, P[i * 3 + 2]); z1 = Math.max(z1, P[i * 3 + 2]);
    }
    cuffs.set([(x0 + x1) / 2, (z0 + z1) / 2, end, (x1 - x0 + z1 - z0) / 4], s * 4);
  }
  const idx = I.array, sl: number[] = [], rest: number[] = [];
  const front = new Float32Array(ROWS).fill(1);
  for (let t = 0; t + 2 < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    if (F?.drop?.[t / 3]) continue;
    if (tag[a] === 1 || tag[b] === 1 || tag[c] === 1) continue;
    if (tag[a] === 2 && tag[b] === 2 && tag[c] === 2) { sl.push(a, b, c); continue; }
    rest.push(a, b, c);
    if (!tag[a] && Math.abs(P[a * 3]) < 0.16) {
      const r = Math.floor(((P[a * 3 + 1] - LOW) / (HIGH - LOW)) * ROWS);
      if (r >= 0 && r < ROWS && P[a * 3 + 2] < front[r]) front[r] = P[a * 3 + 2];
    }
  }
  if (!sl.length && !rest.length) return null;

  const out = new THREE.BufferGeometry();
  for (const k in A) out.setAttribute(k, A[k]);
  const mine: string[] = [];
  let bytes = 0;
  if (F?.moved || tucked || hemmed) {
    const N = F?.N ?? (readable(A.normal) ? flat(A.normal, 3) : undefined);
    if (N) {
      const arr = new Float32Array(n * 6), buf = new THREE.InterleavedBuffer(arr, 6);
      for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) { arr[i * 6 + c] = P[i * 3 + c]; arr[i * 6 + 3 + c] = N[i * 3 + c]; }
      out.setAttribute('position', new THREE.InterleavedBufferAttribute(buf, 3, 0)); out.setAttribute('normal', new THREE.InterleavedBufferAttribute(buf, 3, 3));
      mine.push('position', 'normal'); bytes += arr.byteLength;
    } else { out.setAttribute('position', new THREE.BufferAttribute(P, 3)); mine.push('position'); bytes += P.byteLength; }
  }
  if (four && (sl.length || F?.reweighed)) {
    let changed = !!F?.reweighed;
    for (let i = 0; i < n; i++) {
      if (tag[i] !== 2) continue;
      const s = side[i];
      let sum = 0;
      for (let c = 0; c < 4; c++) {
        const q = i * 4 + c, b = B[q] | 0;
        if (W[q] <= 0) continue;
        if (armOf(b) !== s) { if (W[q] > 0.02) changed = true; B[q] = along[i] < 0.5 ? upper(s) : fore(s); }
        else if (b === fing(s) || (F && b === hand(s))) { if (W[q] > 0.02) changed = true; B[q] = F ? fore(s) : hand(s); }
        sum += W[q];
      }
      if (sum > 0) for (let c = 0; c < 4; c++) W[i * 4 + c] /= sum;
      for (let c = 1; c < 4; c++) for (let e = 0; e < c; e++) if (W[i * 4 + c] > 0 && W[i * 4 + e] > 0 && B[i * 4 + c] === B[i * 4 + e]) { W[i * 4 + e] += W[i * 4 + c]; W[i * 4 + c] = 0; }
      if (o.twist) {
        const k = THREE.MathUtils.smoothstep(along[i], 0.6, 0.98);
        for (let c = 0; c < 4 && k > 0.01; c++) {
          if ((B[i * 4 + c] | 0) !== fore(s) || W[i * 4 + c] <= 0) continue;
          let free = -1;
          for (let e = 0; e < 4; e++) if (W[i * 4 + e] <= 0.001) { free = e; break; }
          if (free < 0) { let least = -1; for (let e = 0; e < 4; e++) if (e !== c && (least < 0 || W[i * 4 + e] < W[i * 4 + least])) least = e; if (W[i * 4 + least] > 0.1) break; W[i * 4 + c] += W[i * 4 + least]; free = least; }
          const w = W[i * 4 + c];
          W[i * 4 + c] = w * (1 - k); B[i * 4 + free] = fing(s); W[i * 4 + free] = w * k; changed = true;
          break;
        }
      }
    }
    if (changed) {
      const arr = new Float32Array(n * 8), buf = new THREE.InterleavedBuffer(arr, 8);
      for (let i = 0; i < n; i++) for (let c = 0; c < 4; c++) { arr[i * 8 + c] = B[i * 4 + c]; arr[i * 8 + 4 + c] = W[i * 4 + c]; }
      out.setAttribute('aBones', new THREE.InterleavedBufferAttribute(buf, 4, 0));
      out.setAttribute('aWeights', new THREE.InterleavedBufferAttribute(buf, 4, 4));
      mine.push('aBones', 'aWeights'); bytes += arr.byteLength;
    }
  }
  const all = sl.length + rest.length, index = n < 65536 && idx instanceof Uint16Array ? new Uint16Array(all) : new Uint32Array(all);
  index.set(sl); index.set(rest, sl.length);
  bytes += index.byteLength;
  out.setIndex(new THREE.BufferAttribute(index, 1));
  out.boundingSphere = g.boundingSphere; out.boundingBox = g.boundingBox;
  out.userData = g.userData; out.name = g.name;
  const cut: Cut = {
    geometry: out, gone: false, sleeves: sl.length, all, body: rest.length / 3, front, cuffs, hip, bytes,
    dispose() {
      g.removeEventListener('dispose', lost);
      for (const k in out.attributes) if (!mine.includes(k)) out.deleteAttribute(k);
      out.dispose();
    },
  };
  const lost = () => { cut.gone = true; };
  g.addEventListener('dispose', lost);
  return cut;
}
