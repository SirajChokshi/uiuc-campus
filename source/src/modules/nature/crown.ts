import * as THREE from 'three/webgpu';

export const authoredOpen = new WeakMap<object, Float32Array>();

function reorder(g: THREE.BufferGeometry, own: Float32Array, out: Float32Array) {
  const T = g.attributes.tint.array, idx = g.index!.array, used = new Uint8Array(own.length), at: number[] = [];
  for (let t = 0; t < idx.length; t++) used[idx[t]] = 1;
  for (let i = 0; i < own.length; i++) {
    if (!used[i] || T[i * 4 + 3] < 0) continue;
    if (!Number.isFinite(own[i])) return;
    at.push(i);
  }
  at.sort((a, b) => own[a] - own[b]);
  if (at.length < 2 || own[at[0]] === own[at[at.length - 1]]) return;
  const measured = Float32Array.from(at, (i) => out[i * 4 + 3]).sort();
  for (let a = 0; a < at.length;) {
    let b = a, sum = 0;
    for (; b < at.length && own[at[b]] === own[at[a]]; b++) sum += measured[b];
    for (let k = a; k < b; k++) out[at[k] * 4 + 3] = sum / (b - a);
    a = b;
  }
}

export function crownOf(geos: THREE.BufferGeometry[], tree: boolean, others: THREE.BufferGeometry[] = []) {
  let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  const pts: number[] = [];
  for (const g of geos) {
    const P = g.attributes.position.array, T = g.attributes.tint.array, idx = g.index!.array;
    for (let i = 0; i < P.length / 3; i++) {
      if (T[i * 4 + 3] < 0) continue;
      for (let c = 0; c < 3; c++) { const v = P[i * 3 + c]; lo[c] = Math.min(lo[c], v); hi[c] = Math.max(hi[c], v); }
    }
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t] * 3, b = idx[t + 1] * 3, d = idx[t + 2] * 3;
      if (T[idx[t] * 4 + 3] < 0) continue;
      const span = Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2]), k = span > 1.2 ? 6 : span > 0.5 ? 3 : 1;
      for (let s = 0; s < k; s++) {
        let u = (s * 0.618 + t * 0.173 + 0.3) % 1, v = (s * 0.382 + t * 0.291 + 0.6) % 1;
        if (u + v > 1) { u = 1 - u; v = 1 - v; }
        for (let c = 0; c < 3; c++) pts.push(P[a + c] * (1 - u - v) + P[b + c] * u + P[d + c] * v);
      }
    }
  }
  const leafy = pts.length > 30;
  if (!leafy) { lo = [-0.5, 0, -0.5]; hi = [0.5, 1, 0.5]; }
  const ext = [0, 1, 2].map((c) => Math.max(0.05, ((hi[c] - lo[c]) / 2) * 0.9)), mid = [0, 1, 2].map((c) => (hi[c] + lo[c]) / 2);
  if (tree) { mid[0] *= 0.5; mid[2] *= 0.5; }

  const N = 10, size = [0, 1, 2].map((c) => Math.max(0.1, hi[c] - lo[c]) * 1.001);
  const cell = (c: number, v: number) => Math.max(0, Math.min(N - 1, Math.floor(((v - lo[c]) / size[c]) * N)));
  const grid = new Float32Array(N * N * N);
  let filled = 0;
  for (let i = 0; i < pts.length; i += 3) if (!grid[(cell(0, pts[i]) * N + cell(1, pts[i + 1])) * N + cell(2, pts[i + 2])]++) filled++;
  const full = Math.max(1, (pts.length / 3 / Math.max(1, filled)) * 0.8);
  for (let i = 0; i < grid.length; i++) grid[i] = Math.min(1, grid[i] / full);
  const open = new Float32Array(N * N * N);
  const dirs = [[0, 1, 0], [1, 1, 0], [-1, 1, 0], [0, 1, 1], [0, 1, -1], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]];
  for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) for (let z = 0; z < N; z++) {
    let sum = 0;
    for (const [dx, dy, dz] of dirs) {
      let occ = 0;
      for (let a = x + dx, b = y + dy, c = z + dz; a >= 0 && b < N && c >= 0 && a < N && c < N; a += dx, b += dy, c += dz) occ += grid[(a * N + b) * N + c];
      sum += Math.exp(-occ * 0.6) * (dy ? 1.5 : 1);
    }
    open[(x * N + y) * N + z] = sum / 11.5;
  }
  const f = (c: number, v: number) => Math.max(0, Math.min(N - 1.001, ((v - lo[c]) / size[c]) * N - 0.5));
  const sample = (x: number, y: number, z: number) => {
    const fx = f(0, x), fy = f(1, y), fz = f(2, z), i = fx | 0, j = fy | 0, k = fz | 0, u = fx - i, v = fy - j, w = fz - k, o = (i * N + j) * N + k, S = N * N;
    const row = (q: number) => open[q] + (open[q + 1] - open[q]) * w, face = (q: number) => row(q) + (row(q + N) - row(q)) * v;
    return face(o) + (face(o + S) - face(o)) * u;
  };

  const mark = (g: THREE.BufferGeometry) => {
    if (g.attributes.crown) return;
    const P = g.attributes.position.array, n = P.length / 3, out = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
      let o = leafy ? sample(x, y, z) : 0.7;
      if (leafy && y < lo[1]) o = Math.max(o, Math.min(0.75, 0.45 + (0.3 * (lo[1] - y)) / Math.max(1, ext[0])));
      if (!tree) o = Math.max(o * 0.8 + 0.25 * Math.min(1, y / hi[1]), 0.2);
      out[i * 4] = (x - mid[0]) / ext[0]; out[i * 4 + 1] = (y - mid[1]) / ext[1]; out[i * 4 + 2] = (z - mid[2]) / ext[2]; out[i * 4 + 3] = o;
    }
    const own = tree && leafy ? authoredOpen.get(g.attributes.position) : undefined;
    if (own?.length === n) reorder(g, own, out);
    g.setAttribute('crown', new THREE.BufferAttribute(out, 4));
  };
  for (const g of [...geos, ...others]) mark(g);
  for (const g of geos) g.userData.extent = (ext[0] + ext[1] + ext[2]) / 3;
  return mark;
}

function cardsOf(g: THREE.BufferGeometry) {
  const P = g.attributes.position.array, T = g.attributes.tint.array, idx = g.index!.array, n = P.length / 3;
  const parent = new Int32Array(n).map((_, i) => i);
  const find = (i: number) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  const seen = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    const k = (Math.round(P[i * 3] * 200) & 0x7fff) * 2 ** 30 + (Math.round(P[i * 3 + 1] * 200) & 0x7fff) * 2 ** 15 + (Math.round(P[i * 3 + 2] * 200) & 0x7fff), j = seen.get(k);
    if (j === undefined) seen.set(k, i); else parent[i] = parent[j];
  }
  for (let t = 0; t < idx.length; t += 3) { const a = find(idx[t]); parent[find(idx[t + 1])] = a; parent[find(idx[t + 2])] = a; }
  const of = new Int32Array(n).fill(-1), slot = new Int32Array(n).fill(-1), count = new Int32Array(n);
  for (let i = 0; i < n; i++) count[find(i)] += T[i * 4 + 3] < 0 ? 1000 : 1;
  const centre: number[] = [], face: number[] = [], size: number[] = [];
  for (let i = 0; i < n; i++) {
    const r = find(i);
    if (count[r] > 24) continue;
    if (slot[r] < 0) { slot[r] = size.length; size.push(0); centre.push(0, 0, 0); face.push(0, 0, 0); }
    const c = (of[i] = slot[r]);
    size[c]++; for (let k = 0; k < 3; k++) centre[c * 3 + k] += P[i * 3 + k];
  }
  for (let c = 0; c < size.length; c++) for (let k = 0; k < 3; k++) centre[c * 3 + k] /= size[c];
  for (let t = 0; t < idx.length; t += 3) {
    const c = of[idx[t]];
    if (c < 0) continue;
    const a = idx[t] * 3, b = idx[t + 1] * 3, d = idx[t + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[d] - P[a], vy = P[d + 1] - P[a + 1], vz = P[d + 2] - P[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, o = c * 3, s = x * face[o] + y * face[o + 1] + z * face[o + 2] < 0 ? -1 : 1;
    face[o] += s * x; face[o + 1] += s * y; face[o + 2] += s * z;
  }
  return { of, centre, face, n: size.length };
}

export function markCards(g: THREE.BufferGeometry, extent: number) {
  if (g.userData.canopy) return;
  const base = Math.max(1, Math.min(63, Math.round(extent * 2))) * 262144, enc = (v: number) => Math.round((v * 0.5 + 0.5) * 511);
  const { of, centre, face, n } = cardsOf(g), P = g.attributes.position.array, out = new Float32Array(of.length * 4), code = new Float32Array(n);
  for (let c = 0; c < n; c++) {
    const s = (face[c * 3 + 1] < 0 ? -1 : 1) / (Math.hypot(face[c * 3], face[c * 3 + 1], face[c * 3 + 2]) || 1);
    code[c] = base + enc(face[c * 3] * s) * 512 + enc(face[c * 3 + 2] * s);
  }
  for (let i = 0; i < of.length; i++) {
    const c = of[i];
    if (c < 0) { out[i * 4 + 3] = base; continue; }
    for (let k = 0; k < 3; k++) out[i * 4 + k] = P[i * 3 + k] - centre[c * 3 + k];
    out[i * 4 + 3] = code[c];
  }
  g.setAttribute('card', new THREE.BufferAttribute(out, 4));
}

export function thinCards(g: THREE.BufferGeometry, keep: number): THREE.BufferGeometry {
  const { of, centre, n } = cardsOf(g), idx = g.index!.array, grow = Math.sqrt(1 / keep) * 0.95;
  if (n < 24) return g;
  const kept = Uint8Array.from({ length: n }, (_, c) => (Math.floor((c + 1) * keep + 0.5) > Math.floor(c * keep + 0.5) ? 1 : 0));
  const out = new THREE.BufferGeometry(), map = new Int32Array(of.length).fill(-1), pick: number[] = [];
  for (let i = 0; i < of.length; i++) if (of[i] < 0 || kept[of[i]]) { map[i] = pick.length; pick.push(i); }
  for (const k of ['position', 'normal', 'uv', 'tint']) {
    const a = g.attributes[k], s = a.itemSize, d = new Float32Array(pick.length * s);
    pick.forEach((i, j) => {
      for (let c = 0; c < s; c++) {
        const v = a.array[i * s + c], m = k === 'position' && of[i] >= 0 ? centre[of[i] * 3 + c] : v;
        d[j * s + c] = m + (v - m) * grow;
      }
    });
    out.setAttribute(k, new THREE.BufferAttribute(d, s));
  }
  const list: number[] = [];
  for (let t = 0; t < idx.length; t++) if (map[idx[t]] >= 0) list.push(map[idx[t]]);
  out.setIndex(list);
  out.computeBoundingBox();
  return out;
}
