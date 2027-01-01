import * as THREE from 'three/webgpu';
import { CARD } from '../../spec.ts';
import { S, flat, islands, pixels, triangles, uvGradients, type Attr } from '../../surface-read.ts';

const clamp = THREE.MathUtils.clamp;
const G = 48;
export const SHELL = 1.6, TUFT = 1.3;

interface Lie { xx: Float32Array; yy: Float32Array; xy: Float32Array }
const lies = new WeakMap<Uint8ClampedArray, Lie>();

function lieOf(tex: Uint8ClampedArray): Lie {
  const had = lies.get(tex);
  if (had) return had;
  const l = new Float32Array(S * S), solid = new Uint8Array(S * S);
  for (let i = 0; i < S * S; i++) {
    l[i] = (tex[i * 4] + 2 * tex[i * 4 + 1] + tex[i * 4 + 2]) / 1020;
    solid[i] = tex[i * 4 + 3] > 230 ? 1 : 0;
  }
  const raw = [0, 1, 2].map(() => new Float32Array(G * G)), cell = S / G;
  for (let y = 1; y < S - 1; y++) for (let x = 1; x < S - 1; x++) {
    const i = y * S + x;
    if (!(solid[i] & solid[i - 1] & solid[i + 1] & solid[i - S] & solid[i + S])) continue;
    const gx = l[i + 1] - l[i - 1], gy = l[i + S] - l[i - S], k = Math.floor(y / cell) * G + Math.floor(x / cell);
    raw[0][k] += gx * gx; raw[1][k] += gy * gy; raw[2][k] += gx * gy;
  }
  const [xx, yy, xy] = raw.map((r) => {
    const o = new Float32Array(G * G);
    for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
      let s = 0;
      for (let b = Math.max(0, y - 2); b <= Math.min(G - 1, y + 2); b++) for (let a = Math.max(0, x - 2); a <= Math.min(G - 1, x + 2); a++) s += r[b * G + a];
      o[y * G + x] = s;
    }
    return o;
  });
  const lie = { xx, yy, xy };
  lies.set(tex, lie);
  return lie;
}

const wrap = (x: number) => (x >= 0 && x <= 1 ? x : x - Math.floor(x));
function sample(f: Float32Array, u: number, v: number) {
  const fx = clamp(wrap(u) * G - 0.5, 0, G - 1), fy = clamp(wrap(v) * G - 0.5, 0, G - 1);
  const x = Math.min(G - 2, Math.floor(fx)), y = Math.min(G - 2, Math.floor(fy)), a = fx - x, b = fy - y, k = y * G + x;
  return (f[k] * (1 - a) + f[k + 1] * a) * (1 - b) + (f[k + G] * (1 - a) + f[k + G + 1] * a) * b;
}

export function followStrands(geo: THREE.BufferGeometry, mat: THREE.MeshStandardMaterial, given: Attr, skull: THREE.Vector3): boolean {
  if (!geo.attributes.uv || !geo.attributes.normal) return false;
  const out = geo.attributes.aSurf.array as Float32Array, n = out.length / 4;
  const P = flat(geo.attributes.position as Attr, 3), N = flat(geo.attributes.normal as Attr, 3), U = flat(geo.attributes.uv as Attr, 2);
  const idx = triangles(geo), of = islands(idx, n), size = new Map<number, number>();
  for (let i = 0; i < n; i++) size.set(of[i], (size.get(of[i]) ?? 0) + 1);
  const on = new Uint8Array(n);
  let any = false;
  for (let i = 0; i < n; i++) {
    if (Math.round((given.getX(i) * 255) / 32) * 32 !== CARD.infer || size.get(of[i])! < 200) continue;
    if (Math.hypot(out[i * 4], out[i * 4 + 1], out[i * 4 + 2]) < 0.9) continue;
    on[i] = 1; any = true;
  }
  if (!any) return false;
  fold(P, N, idx, on, out);
  const tex = pixels(mat.map);
  if (!tex) return false;
  const lie = lieOf(tex), g = uvGradients(P, U, idx), flip = mat.map?.flipY;
  const d = new THREE.Vector3(), nr = new THREE.Vector3(), was = new THREE.Vector3(), found = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    if (!on[i]) continue;
    was.fromArray(out, i * 4);
    const u = U[i * 2], v = flip ? 1 - U[i * 2 + 1] : U[i * 2 + 1];
    const xx = sample(lie.xx, u, v), yy = sample(lie.yy, u, v), xy = sample(lie.xy, u, v), tr = xx + yy;
    const sure = tr > 1e-5 ? clamp((Math.hypot(xx - yy, 2 * xy) / tr - 0.2) / 0.3, 0, 1) : 0;
    if (sure <= 0) { was.toArray(found, i * 3); continue; }
    const a = 0.5 * Math.atan2(2 * xy, xx - yy) + Math.PI / 2, du = Math.cos(a), dv = Math.sin(a) * (flip ? -1 : 1), k = i * 6;
    d.set(g[k] * du + g[k + 3] * dv, g[k + 1] * du + g[k + 4] * dv, g[k + 2] * du + g[k + 5] * dv);
    nr.fromArray(N, i * 3).normalize();
    d.addScaledVector(nr, -d.dot(nr));
    if (d.lengthSq() < 1e-20) { was.toArray(found, i * 3); continue; }
    d.normalize();
    if (d.dot(was) < 0) d.negate();
    d.lerp(was, 1 - sure).normalize().toArray(found, i * 3);
  }
  const sum = new Float32Array(n * 3);
  for (let pass = 0; pass < 3; pass++) {
    sum.set(found);
    for (let t = 0; t + 2 < idx.length; t += 3) for (let e = 0; e < 3; e++) {
      const i = idx[t + e], j = idx[t + ((e + 1) % 3)];
      if (!on[i] || !on[j]) continue;
      const s = found[i * 3] * found[j * 3] + found[i * 3 + 1] * found[j * 3 + 1] + found[i * 3 + 2] * found[j * 3 + 2] < 0 ? -1 : 1;
      for (let c = 0; c < 3; c++) { sum[i * 3 + c] += s * found[j * 3 + c]; sum[j * 3 + c] += s * found[i * 3 + c]; }
    }
    for (let i = 0; i < n; i++) if (on[i]) d.fromArray(sum, i * 3).normalize().toArray(found, i * 3);
  }
  for (let i = 0; i < n; i++) {
    if (!on[i]) continue;
    d.fromArray(found, i * 3); nr.fromArray(N, i * 3).normalize();
    d.addScaledVector(nr, -d.dot(nr));
    if (d.lengthSq() > 1e-6) d.normalize().toArray(out, i * 4);
  }
  const tuft = new Uint8Array(n), both = on.slice();
  for (let i = 0; i < n; i++) if (!on[i] && Math.round((given.getX(i) * 255) / 32) * 32 === CARD.infer && Math.hypot(out[i * 4], out[i * 4 + 1], out[i * 4 + 2]) > 0.9) tuft[i] = 1;
  settleTufts(P, N, of, on, tuft, out);
  for (let i = 0; i < n; i++) if (tuft[i]) both[i] = 1;
  round(geo, P, N, idx, both, skull);
  for (let i = 0; i < n; i++) if (both[i]) d.fromArray(out, i * 4).multiplyScalar(on[i] ? SHELL : TUFT).toArray(out, i * 4);
  return true;
}

function settleTufts(P: Float32Array, N: Float32Array, of: ArrayLike<number>, on: Uint8Array, tuft: Uint8Array, out: Float32Array) {
  const n = on.length, cell = 0.012, key = (x: number, y: number, z: number) => ((x + 512) * 1024 + (y + 512)) * 1024 + (z + 512);
  if (!tuft.includes(1)) return;
  const grid = new Map<number, number[]>();
  for (let i = 0; i < n; i++) if (on[i]) {
    const k = key(Math.floor(P[i * 3] / cell), Math.floor(P[i * 3 + 1] / cell), Math.floor(P[i * 3 + 2] / cell)), l = grid.get(k);
    if (l) l.push(i); else grid.set(k, [i]);
  }
  const under = new Int32Array(n).fill(-1), held = new Map<number, [number, number]>();
  for (let i = 0; i < n; i++) {
    if (!tuft[i]) continue;
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], cx = Math.floor(x / cell), cy = Math.floor(y / cell), cz = Math.floor(z / cell);
    let best = cell;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
      const l = grid.get(key(cx + a, cy + b, cz + c));
      if (l) for (const q of l) {
        const r = Math.hypot(P[q * 3] - x, P[q * 3 + 1] - y, P[q * 3 + 2] - z);
        if (r < best) { best = r; under[i] = q; }
      }
    }
    const h = held.get(of[i]) ?? [0, 0];
    h[0] += under[i] >= 0 ? 1 : 0; h[1]++;
    held.set(of[i], h);
  }
  const d = new THREE.Vector3(), nr = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    if (!tuft[i]) continue;
    const [near, all] = held.get(of[i])!;
    if (near < all * 0.5) { tuft[i] = 0; continue; }
    const j = under[i];
    if (j < 0) continue;
    d.fromArray(out, j * 4); nr.fromArray(N, i * 3).normalize();
    d.addScaledVector(nr, -d.dot(nr));
    if (d.lengthSq() < 1e-4) continue;
    if (d.x * out[i * 4] + d.y * out[i * 4 + 1] + d.z * out[i * 4 + 2] < 0) d.negate();
    d.normalize().toArray(out, i * 4);
    out[i * 4 + 3] = Math.min(out[i * 4 + 3], out[j * 4 + 3] + 0.05);
  }
}

function round(geo: THREE.BufferGeometry, P: Float32Array, N: Float32Array, idx: ArrayLike<number>, on: Uint8Array, skull: THREE.Vector3) {
  const n = on.length, s = Float32Array.from(N);
  for (let pass = 0; pass < 2; pass++) {
    const acc = s.slice();
    for (let t = 0; t + 2 < idx.length; t += 3) for (let e = 0; e < 3; e++) {
      const i = idx[t + e], j = idx[t + ((e + 1) % 3)];
      if (!on[i] || !on[j]) continue;
      for (let c = 0; c < 3; c++) { acc[i * 3 + c] += s[j * 3 + c]; acc[j * 3 + c] += s[i * 3 + c]; }
    }
    for (let i = 0; i < n; i++) if (on[i]) {
      const l = Math.hypot(acc[i * 3], acc[i * 3 + 1], acc[i * 3 + 2]) || 1;
      for (let c = 0; c < 3; c++) s[i * 3 + c] = acc[i * 3 + c] / l;
    }
  }
  const nr = new THREE.Vector3(), o = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    if (!on[i]) continue;
    nr.fromArray(s, i * 3);
    o.fromArray(P, i * 3).sub(skull);
    if (o.y < 0) o.y *= 0.3;
    const far = clamp((o.length() - 0.12) / 0.05, 0, 1);
    o.normalize();
    if (o.dot(nr) > 0) nr.lerp(o, 0.2 * (1 - far)).normalize();
    nr.toArray(s, i * 3);
  }
  geo.setAttribute('normal', new THREE.BufferAttribute(s, 3));
}

function fold(P: Float32Array, N: Float32Array, idx: ArrayLike<number>, on: Uint8Array, out: Float32Array) {
  const n = on.length, bend = new Float32Array(n), w = new Float32Array(n);
  for (let t = 0; t + 2 < idx.length; t += 3) for (let e = 0; e < 3; e++) {
    const i = idx[t + e], j = idx[t + ((e + 1) % 3)];
    if (!on[i] || !on[j]) continue;
    const x = P[j * 3] - P[i * 3], y = P[j * 3 + 1] - P[i * 3 + 1], z = P[j * 3 + 2] - P[i * 3 + 2], l = Math.hypot(x, y, z);
    if (l < 1e-7) continue;
    bend[i] += (x * N[i * 3] + y * N[i * 3 + 1] + z * N[i * 3 + 2]) / l; w[i]++;
    bend[j] -= (x * N[j * 3] + y * N[j * 3 + 1] + z * N[j * 3 + 2]) / l; w[j]++;
  }
  for (let i = 0; i < n; i++) bend[i] = w[i] ? bend[i] / w[i] : 0;
  for (let pass = 0; pass < 2; pass++) {
    const s = bend.slice(); w.fill(1);
    for (let t = 0; t + 2 < idx.length; t += 3) for (let e = 0; e < 3; e++) {
      const i = idx[t + e], j = idx[t + ((e + 1) % 3)];
      if (!on[i] || !on[j]) continue;
      s[i] += bend[j]; w[i]++; s[j] += bend[i]; w[j]++;
    }
    for (let i = 0; i < n; i++) bend[i] = s[i] / w[i];
  }
  for (let i = 0; i < n; i++) if (on[i]) out[i * 4 + 3] *= clamp(1 - Math.max(bend[i] + 0.01, 0) * 2.2, 0.78, 1);
}
