import * as THREE from 'three/webgpu';
import { perLayer } from '../kit/apart.ts';
import { HIPS, NB, shin, thigh, type Rig } from '../rig.ts';

const sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const isArm = (b: number) => (b >= 7 && b <= 10) || (b >= 12 && b <= 15);

const SKIRTED = new WeakSet<THREE.BufferGeometry>();
const KIT_SKIRTS = new WeakMap<THREE.BufferGeometry, string[]>();
let found: Map<THREE.BufferGeometry, Uint8Array> | null = null;
export function wearsSkirt(model: { lods: Map<number, { geometry: THREE.BufferGeometry }[]> } | null, worn?: Partial<Record<string, string>> | null) {
  if (model) for (const pieces of model.lods.values()) for (const p of pieces) {
    if (SKIRTED.has(p.geometry)) return true;
    const own = KIT_SKIRTS.get(p.geometry);
    if (own && worn && own.some((k) => { const [slot, name] = k.split('/'); return worn[slot] === name; })) return true;
  }
  return false;
}

interface Skin { g: THREE.BufferGeometry; P: Float32Array; N: Float32Array; B: Float32Array; W: Float32Array; I: ArrayLike<number>; at: number; drape: Float32Array | null }
interface Part { lo: number[]; hi: number[]; n: number; id: number }

export function drapeSkirts<P extends { geometry: THREE.BufferGeometry; material: THREE.Material }>(pieces: P[], rig: Rig): P[] {
  const geos = pieces.filter((p) => !(p.material.alphaTest > 0 || p.material.transparent)).map((p) => p.geometry);
  const skirts = new Map<THREE.BufferGeometry, string[]>();
  if (perLayer(geos, ['position', 'normal', 'aBones', 'aWeights'], (layer) => {
    const here = (found = new Map<THREE.BufferGeometry, Uint8Array>());
    try { drapeSkirts(layer.map((x) => ({ geometry: x.sub, material: pieces.find((p) => p.geometry === x.of)!.material })), rig); } finally { found = null; }
    for (const { of, sub, parts } of layer) {
      const S = here.get(sub);
      if (S) for (const { range, at, own } of parts) if (own && S.subarray(at, at + range.vn).includes(1)) {
        const list = skirts.get(of) ?? [], key = `${range.slot}/${range.name}`;
        if (!list.includes(key)) list.push(key);
        skirts.set(of, list);
      }
    }
  })) { for (const [g, list] of skirts) KIT_SKIRTS.set(g, list); return pieces; }
  const skins: Skin[] = [];
  let total = 0;
  for (const g of geos) {
    const A = g.attributes, P = A.position?.array as Float32Array, N = A.normal?.array as Float32Array, B = A.aBones?.array as Float32Array, W = A.aWeights?.array as Float32Array;
    if (!P || !N || !B || !W || !g.index) continue;
    skins.push({ g, P, N, B, W, I: g.index.array, at: total, drape: null });
    total += P.length / 3;
  }
  if (!total) return pieces;
  const hip = rig.rest[thigh(0)].y, knee = rig.rest[shin(0)].y, mid = rig.rest[thigh(0)].z;

  const pos = new Float32Array(total * 3), up = new Int32Array(total), skinOf = new Uint16Array(total);
  skins.forEach((s, k) => { pos.set(s.P, s.at * 3); skinOf.fill(k, s.at, s.at + s.P.length / 3); });
  let size = 1; while (size < total * 2) size <<= 1;
  const table = new Int32Array(size).fill(-1), Q = new Int32Array(total * 3);
  const roof = hip + 0.45;
  for (let i = 0; i < total; i++) {
    if (pos[i * 3 + 1] > roof) { up[i] = i; continue; }
    for (let j = 0; j < 3; j++) Q[i * 3 + j] = Math.round(pos[i * 3 + j] * 1e4);
    const x = Q[i * 3], y = Q[i * 3 + 1], z = Q[i * 3 + 2];
    let h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & (size - 1);
    for (;;) {
      const j = table[h];
      if (j < 0) { table[h] = i; up[i] = i; break; }
      if (Q[j * 3] === x && Q[j * 3 + 1] === y && Q[j * 3 + 2] === z) { up[i] = j; break; }
      h = (h + 1) & (size - 1);
    }
  }
  const root = (i: number) => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; };
  for (const s of skins) for (let t = 0; t + 2 < s.I.length; t += 3) {
    const i0 = s.at + s.I[t], i1 = s.at + s.I[t + 1], i2 = s.at + s.I[t + 2];
    if (pos[i0 * 3 + 1] > roof || pos[i1 * 3 + 1] > roof || pos[i2 * 3 + 1] > roof) continue;
    const a = root(i0), b = root(i1);
    if (a !== b) up[b] = a;
    const c = root(i2);
    if (a !== c) up[c] = a;
  }
  const partOf = new Int32Array(total).fill(-1), parts: Part[] = [], member = new Int32Array(total).fill(-1);
  for (const s of skins) for (let i = 0, n = s.P.length / 3; i < n; i++) {
    if (s.P[i * 3 + 1] > roof) continue;
    let arm = 0;
    for (let c = 0; c < 4; c++) if (isArm(s.B[i * 4 + c])) arm += s.W[i * 4 + c];
    if (arm >= 0.3) continue;
    const v = s.at + i, r = root(v);
    let k = partOf[r];
    if (k < 0) { k = partOf[r] = parts.length; parts.push({ lo: [9, 9, 9], hi: [-9, -9, -9], n: 0, id: k }); }
    const p = parts[k];
    for (let j = 0; j < 3; j++) { const w = pos[v * 3 + j]; if (w < p.lo[j]) p.lo[j] = w; if (w > p.hi[j]) p.hi[j] = w; }
    p.n++; member[v] = k;
  }

  const acc = new Float32Array(NB);
  let skirt = false;
  for (const p of parts) {
    const lo = p.lo[1], hi = p.hi[1];
    if (p.n < 8 || p.lo[0] > -0.08 || p.hi[0] < 0.08 || lo < hip - 0.62 || lo > hip - 0.2 || hi < hip - 0.07) continue;
    const apron = p.hi[2] < mid;
    if (!apron && hi > hip + 0.3) continue;
    const under = new Uint8Array(parts.length);
    let legs = false;
    for (const q of parts) if (q !== p && q.n >= 8 && q.lo[1] < lo - 0.15 && q.hi[1] > lo + 0.05 && q.lo[0] < 0.05 && q.hi[0] > -0.05) { under[q.id] = 1; legs = true; }
    if (!legs) continue;

    const cut = lo + 0.08;
    let across = 0, between = 0;
    const tri = [0, 0, 0];
    for (const s of skins) for (let t = 0; t + 2 < s.I.length; t += 3) {
      const a = s.at + s.I[t];
      if (partOf[root(a)] !== p.id) continue;
      tri[0] = a; tri[1] = s.at + s.I[t + 1]; tri[2] = s.at + s.I[t + 2];
      let x0 = 9, x1 = -9, zs = 0, xs = 0, hits = 0;
      for (let e = 0; e < 3; e++) {
        const u = tri[e] * 3, w = tri[(e + 1) % 3] * 3, yu = pos[u + 1] - cut, yw = pos[w + 1] - cut;
        if (yu * yw >= 0) continue;
        const k = yu / (yu - yw), x = pos[u] + (pos[w] - pos[u]) * k, z = pos[u + 2] + (pos[w + 2] - pos[u + 2]) * k;
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); xs += x; zs += z; hits++;
      }
      if (hits !== 2) continue;
      if (x0 <= 0 && x1 >= 0) across++;
      if (Math.abs(xs / 2) < 0.06 && Math.abs(zs / 2 - mid) < 0.04) between++;
    }
    if (!across || between) continue;
    if (!apron) skirt = true;

    const y0 = lo - 0.1, step = 0.05, rows = Math.ceil((hip + 0.1 - y0) / step) + 1;
    const legsAt = [0, 1, 2].map(() => new Float32Array(rows)), clothAt = [0, 1, 2].map(() => new Float32Array(rows));
    for (let v = 0; v < total; v++) {
      const m = member[v];
      if (m < 0 || (m !== p.id && !under[m])) continue;
      const x = Math.abs(pos[v * 3]), y = pos[v * 3 + 1], z = pos[v * 3 + 2] - mid, own = m === p.id, reach = own ? 0.08 : 0.05;
      const E = own ? clothAt : legsAt;
      for (let r = Math.max(0, Math.ceil((y - reach - y0) / step)); r < rows && y0 + r * step <= y + reach; r++) {
        E[0][r] = Math.max(E[0][r], x); E[1][r] = Math.max(E[1][r], -z); E[2][r] = Math.max(E[2][r], z);
      }
    }
    const blur = (S: Float32Array) => {
      const O = new Float32Array(rows);
      for (let r = 0; r < rows; r++) { let s = 0; for (let d = -2; d <= 2; d++) s += S[Math.min(rows - 1, Math.max(0, r + d))] * (3 - Math.abs(d)); O[r] = s / 9; }
      return O;
    };
    const least = [0.15, 0.09, 0.05];
    const fit = legsAt.map((L, j) => blur(L.map((l, r) => {
      const K = clothAt[j][r], body = Math.max(l, least[j]) + 0.04;
      return K > body ? (body + (K - body) * 0.2) / K : 1;
    })));
    const wide = clothAt.map(blur);
    const read = (S: Float32Array, y: number) => { const f = Math.min(rows - 1.001, Math.max(0, (y - y0) / step)), r = Math.floor(f); return S[r] + (S[r + 1] - S[r]) * (f - r); };

    for (let v = 0; v < total; v++) {
      if (member[v] !== p.id) continue;
      const s = skins[skinOf[v]], i = v - s.at, y = s.P[i * 3 + 1];
      const a = sm(hip + 0.1, hip + 0.03, y);
      if (a <= 0) continue;
      let x = s.P[i * 3], dz = s.P[i * 3 + 2] - mid;
      const rad = Math.hypot(x, dz) || 1;
      const lining = !apron && (s.N[i * 3] * x + s.N[i * 3 + 2] * dz) / rad < -0.2;
      if (lining) {
        const k = 1 - 0.12 * sm(lo, lo + 0.08, y);
        x *= k; dz *= k;
        s.P[i * 3] = x; s.P[i * 3 + 2] = mid + dz;
      }
      const down = sm(hip + 0.08, hip - 0.08, y), leg = down * 0.85, right = Math.min(1, Math.max(0, 0.5 + x / 0.24));
      acc.fill(0);
      for (let c = 0; c < 4; c++) acc[s.B[i * 4 + c]] += s.W[i * 4 + c] * (1 - a);
      acc[HIPS] += (1 - leg) * a;
      acc[thigh(0)] += leg * a * (1 - right); acc[thigh(1)] += leg * a * right;
      let all = 0;
      for (let c = 0; c < 4; c++) {
        let best = 0; for (let q = 1; q < NB; q++) if (acc[q] > acc[best]) best = q;
        s.B[i * 4 + c] = best; s.W[i * 4 + c] = acc[best]; all += acc[best]; acc[best] = 0;
      }
      for (let c = 0; c < 4; c++) s.W[i * 4 + c] /= all;
      const n = s.P.length / 3;
      s.drape ??= new Float32Array(n * 4);
      s.drape[i * 4 + 2] = a;
      if (found && !apron) { let S = found.get(s.g); if (!S) found.set(s.g, (S = new Uint8Array(n))); S[i] = 1; }
      let lx = x, lz = dz;
      if (!apron) {
        const d = sm(hip + 0.06, hip - 0.1, y), tuck = lining ? 1 - 0.25 * sm(lo, lo + 0.06, y) : 1;
        const kx = read(wide[0], y) || 1, kz = read(wide[dz < 0 ? 1 : 2], y) || 1;
        const th = Math.atan2(x / kx, -dz / kz), c = Math.cos(th), sn = Math.sin(th);
        lx = x * (1 + (read(fit[0], y) - 1) * d) * tuck;
        lz = dz * (1 + (read(fit[dz < 0 ? 1 : 2], y) - 1) * d) * tuck;
        lz += d * (0.012 * Math.max(0, c) * (1 - sm(0.02, 0.1, Math.abs(lx))) + 0.04 * sm(0.6, 1, Math.abs(sn)));
        s.drape[i * 4] = lx - x; s.drape[i * 4 + 1] = lz - dz;
      }
      const spread = apron ? 0.18 - 0.13 * sm(0, -0.08, lz) : 0.16 - 0.04 * sm(0.04, -0.04, lz);
      const side = Math.min(1, Math.max(0, 0.5 + lx / spread)), low = apron ? 0.5 * sm(knee + 0.1, knee - 0.1, y) : 0.45 * sm(knee + 0.1, knee - 0.06, y);
      s.drape[i * 4 + 3] = Math.round(down * 255) * 65536 + Math.round(side * 255) * 256 + Math.round(low * 255);
    }
  }
  for (const s of skins) if (s.drape) { if (skirt) SKIRTED.add(s.g); s.g.setAttribute('aDrape', new THREE.BufferAttribute(s.drape, 4)); }
  return pieces;
}

export function packDrape(g: THREE.BufferGeometry) {
  const D = g.attributes.aDrape as THREE.BufferAttribute | undefined, B = g.attributes.aBones as THREE.InterleavedBufferAttribute | undefined;
  if (!D?.isBufferAttribute || !B?.isInterleavedBufferAttribute || D.count !== B.count || !(B.data.array instanceof Float32Array)) return;
  const old = B.data, s = old.stride, src = old.array as Float32Array, d = D.array as Float32Array, n = D.count, all = new Float32Array(n * (s + 4));
  for (let i = 0; i < n; i++) {
    all.set(src.subarray(i * s, i * s + s), i * (s + 4));
    all.set(d.subarray(i * 4, i * 4 + 4), i * (s + 4) + s);
  }
  const buf = new THREE.InterleavedBuffer(all, s + 4);
  for (const [k, a] of Object.entries(g.attributes)) {
    const x = a as THREE.InterleavedBufferAttribute;
    if (x.isInterleavedBufferAttribute && x.data === old) g.setAttribute(k, new THREE.InterleavedBufferAttribute(buf, x.itemSize, x.offset, x.normalized));
  }
  g.setAttribute('aDrape', new THREE.InterleavedBufferAttribute(buf, 4, s));
}
