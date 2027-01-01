
import * as THREE from 'three/webgpu';

export interface Cluster {
  at: Float64Array;
  y: number;
  hits: number[][];
}

type Arr = ArrayLike<number>;
const UNIT = new Map<unknown, number>([[Int16Array, 1 / 32767], [Uint16Array, 1 / 65535], [Int8Array, 1 / 127], [Uint8Array, 1 / 255]]);
const PAD = 1e-3;
const FINE = 2;
const FEW = 6;

interface Shape { raw: Arr; stride: number; off: number; k: number; ix: Arr | null; n: number; box: Float64Array }
interface Copy { shape: Shape; e: Float64Array; box: Float64Array }

const mid = new THREE.Vector3();

function shapeOf(G: THREE.BufferGeometry): Shape {
  const P = G.attributes.position as THREE.InterleavedBufferAttribute, ix: Arr | null = G.index?.array ?? null;
  let raw: Arr = P.array, stride = P.isInterleavedBufferAttribute ? P.data.stride : P.itemSize, off = P.isInterleavedBufferAttribute ? P.offset : 0;
  let k = (P.normalized ? UNIT.get(P.array.constructor) : 1) ?? 0;
  if (!k) {
    const plain = new Float64Array(P.count * 3);
    for (let i = 0; i < P.count; i++) { mid.fromBufferAttribute(P, i); plain[i * 3] = mid.x; plain[i * 3 + 1] = mid.y; plain[i * 3 + 2] = mid.z; }
    raw = plain; stride = 3; off = 0; k = 1;
  }
  if (!G.boundingBox) G.computeBoundingBox();
  const b = G.boundingBox!;
  return { raw, stride, off, k, ix, n: ix ? ix.length : P.count, box: Float64Array.of(b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z) };
}

function carry(b: Float64Array, o: number, e: Arr, out: Float64Array, pad: number) {
  const cx = (b[o] + b[o + 3]) / 2, cy = (b[o + 1] + b[o + 4]) / 2, cz = (b[o + 2] + b[o + 5]) / 2, hx = (b[o + 3] - b[o]) / 2, hy = (b[o + 4] - b[o + 1]) / 2, hz = (b[o + 5] - b[o + 2]) / 2;
  for (let a = 0; a < 3; a++) {
    const m = e[a] * cx + e[a + 4] * cy + e[a + 8] * cz + e[a + 12], r = Math.abs(e[a]) * hx + Math.abs(e[a + 4]) * hy + Math.abs(e[a + 8]) * hz + pad;
    out[a] = m - r; out[a + 3] = m + r;
  }
}
const apart = (a: Float64Array, b: Float64Array, o: number) => a[3] < b[o] || a[0] > b[o + 3] || a[5] < b[o + 2] || a[2] > b[o + 5] || a[4] < b[o + 1] || a[1] > b[o + 4];

function reach(C: Cluster[], lo: number, hi: number) {
  const B = new Float64Array(C.length * 6);
  for (let c = 0; c < C.length; c++) {
    const { at, y } = C[c], o = c * 6;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let k = 0; k < at.length; k += 2) { const x = at[k], z = at[k + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
    B[o] = x0 - PAD; B[o + 1] = y + lo - PAD; B[o + 2] = z0 - PAD; B[o + 3] = x1 + PAD; B[o + 4] = y + hi + PAD; B[o + 5] = z1 + PAD;
  }
  return B;
}
const none = (U: Float64Array) => { U[0] = U[1] = U[2] = Infinity; U[3] = U[4] = U[5] = -Infinity; return U; };
function grow(U: Float64Array, B: Float64Array, o: number) {
  for (let a = 0; a < 3; a++) { if (B[o + a] < U[a]) U[a] = B[o + a]; if (B[o + a + 3] > U[a + 3]) U[a + 3] = B[o + a + 3]; }
}

export function surfaces(root: THREE.Object3D, C: Cluster[], lo: number, hi: number): Copy[] {
  const B = reach(C, lo, hi), U = none(new Float64Array(6));
  for (let o = 0; o < B.length; o += 6) grow(U, B, o);
  const out: Copy[] = [], M = new THREE.Matrix4(), N = new THREE.Matrix4(), box = new Float64Array(6);
  const take = (shape: Shape, e: Arr) => {
    carry(shape.box, 0, e, box, PAD);
    if (apart(box, U, 0)) return;
    for (let o = 0; o < B.length; o += 6) if (!apart(box, B, o)) { out.push({ shape, e: Float64Array.from(e), box: box.slice() }); return; }
  };
  root.updateWorldMatrix(true, true);
  root.traverse((o) => {
    const m = o as THREE.InstancedMesh, G = m.geometry;
    if (!m.isMesh || !G?.attributes?.position || (G as THREE.InstancedBufferGeometry).isInstancedBufferGeometry || (m as unknown as THREE.BatchedMesh).isBatchedMesh) return;
    const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.Material | undefined;
    if (!mat || mat.transparent || !mat.visible || !mat.colorWrite || mat.depthWrite === false || m.name === 'casters' || m.name === 'contact') return;
    const P = G.attributes.position as THREE.BufferAttribute;
    if (!P.array?.length || (G.index && !G.index.array?.length)) return;
    const shape = shapeOf(G);
    if (m.isInstancedMesh) for (let k = 0; k < m.count; k++) { m.getMatrixAt(k, N); M.multiplyMatrices(m.matrixWorld, N); take(shape, M.elements); }
    else take(shape, m.matrixWorld.elements);
  });
  return out;
}

interface Field { C: Cluster[]; B: Float64Array; x0: number; z0: number; W: number; D: number; start: Int32Array; list: Int32Array; sum: Int32Array; mark: Int32Array; stamp: number; lo: number; hi: number; near: Int32Array; count: number }

function field(C: Cluster[], B: Float64Array, lo: number, hi: number): Field {
  const U = none(new Float64Array(6));
  for (let o = 0; o < B.length; o += 6) grow(U, B, o);
  const x0 = U[0], z0 = U[2], W = Math.floor((U[3] - x0) * FINE) + 1, D = Math.floor((U[5] - z0) * FINE) + 1, n = W * D;
  const start = new Int32Array(n + 1), span = new Int32Array(C.length * 4);
  for (let c = 0; c < C.length; c++) {
    const o = c * 6, i0 = Math.floor((B[o] - x0) * FINE), j0 = Math.floor((B[o + 2] - z0) * FINE), i1 = Math.min(W - 1, Math.floor((B[o + 3] - x0) * FINE)), j1 = Math.min(D - 1, Math.floor((B[o + 5] - z0) * FINE));
    span[c * 4] = i0; span[c * 4 + 1] = j0; span[c * 4 + 2] = i1; span[c * 4 + 3] = j1;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) start[j * W + i + 1]++;
  }
  for (let k = 0; k < n; k++) start[k + 1] += start[k];
  const list = new Int32Array(start[n]), fill = start.slice(0, n);
  for (let c = 0; c < C.length; c++) for (let j = span[c * 4 + 1]; j <= span[c * 4 + 3]; j++) for (let i = span[c * 4]; i <= span[c * 4 + 2]; i++) list[fill[j * W + i]++] = c;
  const S = W + 1, sum = new Int32Array(S * (D + 1));
  for (let j = 0; j < D; j++) for (let i = 0, row = 0; i < W; i++) { const k = j * W + i; if (start[k + 1] > start[k]) row++; sum[(j + 1) * S + i + 1] = row + sum[j * S + i + 1]; }
  return { C, B, x0, z0, W, D, start, list, sum, mark: new Int32Array(C.length), stamp: 0, lo, hi, near: new Int32Array(C.length), count: 0 };
}

const T = new Float64Array(15);

function cross(F: Field, c: number) {
  const B = F.B, o = c * 6, lx = T[9], hx = T[10], ly = T[11], hy = T[12], lz = T[13], hz = T[14];
  if (hx < B[o] || lx > B[o + 3] || hz < B[o + 2] || lz > B[o + 5] || hy < B[o + 1] || ly > B[o + 4]) return;
  const ax = T[0], ay = T[1], az = T[2], bx = T[3], by = T[4], bz = T[5], cx = T[6], cy = T[7], cz = T[8];
  const den = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
  if (Math.abs(den) < 1e-10) return;
  const { at, y, hits } = F.C[c];
  for (let k = 0; k < at.length; k += 2) {
    const qx = at[k], qz = at[k + 1];
    if (qx < lx || qx > hx || qz < lz || qz > hz) continue;
    const u = ((bz - cz) * (qx - cx) + (cx - bx) * (qz - cz)) / den, w = ((cz - az) * (qx - cx) + (ax - cx) * (qz - cz)) / den;
    if (u < 0 || w < 0 || u + w > 1) continue;
    const h = u * ay + w * by + (1 - u - w) * cy - y;
    if (h > F.lo && h < F.hi) hits[k >> 1].push(h);
  }
}

function visit(F: Field) {
  const ax = T[0], ay = T[1], az = T[2], bx = T[3], by = T[4], bz = T[5], cx = T[6], cy = T[7], cz = T[8];
  const lx = (T[9] = ax < bx ? (ax < cx ? ax : cx) : bx < cx ? bx : cx), hx = (T[10] = ax > bx ? (ax > cx ? ax : cx) : bx > cx ? bx : cx);
  const lz = (T[13] = az < bz ? (az < cz ? az : cz) : bz < cz ? bz : cz), hz = (T[14] = az > bz ? (az > cz ? az : cz) : bz > cz ? bz : cz);
  T[11] = ay < by ? (ay < cy ? ay : cy) : by < cy ? by : cy; T[12] = ay > by ? (ay > cy ? ay : cy) : by > cy ? by : cy;
  const { near, count } = F;
  if (count <= FEW) { for (let q = 0; q < count; q++) cross(F, near[q]); return; }
  const { start, list, sum, mark, W, D, x0, z0 } = F, S = W + 1;
  const i0 = Math.max(0, Math.floor((lx - x0) * FINE)), i1 = Math.min(W - 1, Math.floor((hx - x0) * FINE));
  const j0 = Math.max(0, Math.floor((lz - z0) * FINE)), j1 = Math.min(D - 1, Math.floor((hz - z0) * FINE));
  if (i1 < i0 || j1 < j0 || sum[(j1 + 1) * S + i1 + 1] - sum[j0 * S + i1 + 1] - sum[(j1 + 1) * S + i0] + sum[j0 * S + i0] === 0) return;
  if ((i1 - i0 + 1) * (j1 - j0 + 1) > count) { for (let q = 0; q < count; q++) cross(F, near[q]); return; }
  const stamp = ++F.stamp;
  for (let r = j0; r <= j1; r++) for (let g = r * W + i0, end = r * W + i1; g <= end; g++) for (let q = start[g]; q < start[g + 1]; q++) {
    const c = list[q];
    if (mark[c] === stamp) continue;
    mark[c] = stamp;
    cross(F, c);
  }
}

let local = new Float64Array(6 * 64);
const inv = new THREE.Matrix4(), box = new Float64Array(6);
let kept = new Int32Array(1024);

function sieve(raw: Arr, s: number, off: number, ix: Arr, n: number, u: number, v: number, w: number) {
  const L = local, u0 = L[u], u1 = L[u + 3], v0 = L[v], v1 = L[v + 3], w0 = L[w], w1 = L[w + 3], ou = off + u, ov = off + v, ow = off + w;
  let out = kept, m = 0;
  for (let t = 0; t + 2 < n; t += 3) {
    const A = ix[t] * s, a = raw[A + ou];
    if (a < u0) { if (raw[ix[t + 1] * s + ou] < u0 && raw[ix[t + 2] * s + ou] < u0) continue; }
    else if (a > u1 && raw[ix[t + 1] * s + ou] > u1 && raw[ix[t + 2] * s + ou] > u1) continue;
    const P = ix[t + 1] * s, Q = ix[t + 2] * s, b = raw[A + ov];
    if (b < v0) { if (raw[P + ov] < v0 && raw[Q + ov] < v0) continue; }
    else if (b > v1 && raw[P + ov] > v1 && raw[Q + ov] > v1) continue;
    const c = raw[A + ow];
    if (c < w0) { if (raw[P + ow] < w0 && raw[Q + ow] < w0) continue; }
    else if (c > w1 && raw[P + ow] > w1 && raw[Q + ow] > w1) continue;
    if (m === out.length) { const more = new Int32Array(m * 2); more.set(out); out = kept = more; }
    out[m++] = t;
  }
  return m;
}

function scan(F: Field, { shape: { raw, stride: s, off, k, ix, n, box: own }, e }: Copy, U: Float64Array) {
  const m0 = e[0] * k, m1 = e[1] * k, m2 = e[2] * k, m4 = e[4] * k, m5 = e[5] * k, m6 = e[6] * k, m8 = e[8] * k, m9 = e[9] * k, m10 = e[10] * k, tx = e[12], ty = e[13], tz = e[14];
  inv.fromArray(e).invert();
  const I = inv.elements, { near, count, B } = F, few = count > 1 && count <= FEW;
  if (local.length < (count + 1) * 6) local = new Float64Array((count + 1) * 12);
  const L = local;
  carry(U, 0, I, box, 0);
  for (let a = 0; a < 6; a++) L[a] = box[a] / k;
  if (few) for (let q = 0; q < count; q++) { carry(B, near[q] * 6, I, box, 0); for (let a = 0; a < 6; a++) L[q * 6 + 6 + a] = box[a] / k; }
  let m = Math.floor(n / 3);
  if (ix !== null) {
    const share = (a: number) => (Math.min(L[a + 3] * k, own[a + 3]) - Math.max(L[a] * k, own[a])) / (own[a + 3] - own[a] || 1);
    const sx = share(0), sy = share(1), sz = share(2), u = sx <= sy && sx <= sz ? 0 : sy <= sz ? 1 : 2;
    m = sieve(raw, s, off, ix, n, u, (u + 1) % 3, (u + 2) % 3);
  }
  const first = few ? 6 : 0, last = few ? count * 6 : 0;
  for (let i = 0; i < m; i++) {
    const t = ix === null ? i * 3 : kept[i];
    const A = (ix === null ? t : ix[t]) * s + off, P = (ix === null ? t + 1 : ix[t + 1]) * s + off, Q = (ix === null ? t + 2 : ix[t + 2]) * s + off;
    const xa = raw[A], ya = raw[A + 1], za = raw[A + 2], xb = raw[P], yb = raw[P + 1], zb = raw[P + 2], xc = raw[Q], yc = raw[Q + 1], zc = raw[Q + 2];
    if (few || ix === null) {
      let q = first;
      for (; q <= last; q += 6) {
        const l = L[q], h = L[q + 3];
        if (xa < l ? xb < l && xc < l : xa > h && xb > h && xc > h) continue;
        const f = L[q + 2], g = L[q + 5];
        if (za < f ? zb < f && zc < f : za > g && zb > g && zc > g) continue;
        const d = L[q + 1], r = L[q + 4];
        if (ya < d ? yb < d && yc < d : ya > r && yb > r && yc > r) continue;
        break;
      }
      if (q > last) continue;
    }
    T[0] = m0 * xa + m4 * ya + m8 * za + tx; T[1] = m1 * xa + m5 * ya + m9 * za + ty; T[2] = m2 * xa + m6 * ya + m10 * za + tz;
    T[3] = m0 * xb + m4 * yb + m8 * zb + tx; T[4] = m1 * xb + m5 * yb + m9 * zb + ty; T[5] = m2 * xb + m6 * yb + m10 * zb + tz;
    T[6] = m0 * xc + m4 * yc + m8 * zc + tx; T[7] = m1 * xc + m5 * yc + m9 * zc + ty; T[8] = m2 * xc + m6 * yc + m10 * zc + tz;
    visit(F);
  }
}

export function stretches(m: Copy, n: number): Copy[] {
  const { shape } = m;
  if (shape.n <= n) return [m];
  const out: Copy[] = [];
  for (let t = 0; t < shape.n; t += n) {
    const k = Math.min(n, shape.n - t);
    const ix = shape.ix ? (shape.ix as Uint32Array).subarray(t, t + k) : Int32Array.from({ length: k }, (_, i) => t + i);
    out.push({ ...m, shape: { ...shape, ix, n: k } });
  }
  return out;
}

export function probe(copies: Copy[], C: Cluster[], lo: number, hi: number) {
  if (!C.length || !copies.length) return;
  const B = reach(C, lo, hi), F = field(C, B, lo, hi), U = new Float64Array(6);
  for (const c of copies) {
    F.count = 0; none(U);
    for (let i = 0; i < C.length; i++) if (!apart(c.box, B, i * 6)) { F.near[F.count++] = i; grow(U, B, i * 6); }
    if (F.count) scan(F, c, U);
  }
}
