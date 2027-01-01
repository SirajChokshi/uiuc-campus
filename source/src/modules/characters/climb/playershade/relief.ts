
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { SURF } from '../../roles.ts';
import { flat, triangles, type Attr } from '../../surface-read.ts';

type N = any;
const T: N = TSL;
const { float, vec3, mix, max, min, smoothstep, dot, cross } = T;

const G = 96, SPAN = 0.2, DROP = 0.015, DEEP = 0.12;

export interface Relief { map: THREE.DataTexture; at: THREE.Vector4 }

const made = new WeakMap<object, Relief | null>();

export function depthOf(P: Float32Array, S: Float32Array, idx: ArrayLike<number>, nose: { x: number; y: number; z: number }): Float32Array | null {
  const D = new Float32Array(G * G).fill(DEEP), k = G / SPAN, x0 = nose.x - SPAN / 2, y0 = nose.y - DROP - SPAN / 2;
  let hits = 0;
  for (let t = 0; t + 2 < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    if (Math.round(S[a * 4]) !== SURF.skin) continue;
    const az = P[a * 3 + 2] - nose.z, bz = P[b * 3 + 2] - nose.z, cz = P[c * 3 + 2] - nose.z;
    if (az > DEEP && bz > DEEP && cz > DEEP) continue;
    const ax = (P[a * 3] - x0) * k, ay = (P[a * 3 + 1] - y0) * k, bx = (P[b * 3] - x0) * k, by = (P[b * 3 + 1] - y0) * k, cx = (P[c * 3] - x0) * k, cy = (P[c * 3 + 1] - y0) * k;
    const i0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), i1 = Math.min(G - 1, Math.floor(Math.max(ax, bx, cx)));
    const j0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), j1 = Math.min(G - 1, Math.floor(Math.max(ay, by, cy)));
    if (i0 > i1 || j0 > j1) continue;
    const det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(det) < 1e-9) continue;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const px = i + 0.5 - ax, py = j + 0.5 - ay, u = (px * (cy - ay) - (cx - ax) * py) / det, v = ((bx - ax) * py - px * (by - ay)) / det;
      if (u < -0.02 || v < -0.02 || u + v > 1.02) continue;
      const z = Math.max(0, az + (bz - az) * u + (cz - az) * v), o = j * G + i;
      if (z < D[o]) { D[o] = z; hits++; }
    }
  }
  return hits > G * 4 ? D : null;
}

function soften(src: Float32Array, r: number): Float32Array {
  const a = src.slice();
  const b = new Float32Array(a.length), w = 1 / (2 * r + 1), cl = (i: number) => (i < 0 ? 0 : i >= G ? G - 1 : i);
  for (let pass = 0; pass < 4; pass++) {
    const along = pass & 1;
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
      let s = 0;
      for (let d = -r; d <= r; d++) s += along ? a[cl(j + d) * G + i] : a[j * G + cl(i + d)];
      b[j * G + i] = s * w;
    }
    a.set(b);
  }
  return a;
}

function close(D: Float32Array) {
  const out = D.slice();
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
    const o = j * G + i;
    let up = DEEP, dn = DEEP, du = 0, dd = 0;
    for (let s = 1; s <= 5; s++) {
      if (j + s < G && D[o + s * G] < up) { up = D[o + s * G]; du = s; }
      if (j - s >= 0 && D[o - s * G] < dn) { dn = D[o - s * G]; dd = s; }
    }
    if (du && dd) {
      const bridge = (up * dd + dn * du) / (du + dd) + 0.006;
      if (D[o] > bridge + 0.004) out[o] = bridge;
    }
  }
  return out;
}

export function reliefTexels(D0: Float32Array): Uint8Array {
  const D = close(D0), fine = soften(D, 1), broad = soften(D, 3), cell = SPAN / G;
  const at = (A: Float32Array, i: number, j: number) => A[Math.min(G - 1, Math.max(0, j)) * G + Math.min(G - 1, Math.max(0, i))];
  const px = new Uint8Array(G * G * 4), q = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255);
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
    const o = j * G + i, z = fine[o];
    const sx = (at(broad, i + 1, j) - at(broad, i - 1, j)) / (2 * cell), sy = (at(broad, i, j + 1) - at(broad, i, j - 1)) / (2 * cell);
    const len = Math.hypot(sx, sy, 1);
    let sum = 0, tot = 0;
    for (let d = 0; d < 8; d++) {
      const an = (d / 8) * Math.PI * 2, dx = Math.cos(an), dy = Math.sin(an), w = 1 + 0.8 * dy;
      let h = 0;
      for (const s of [2, 4, 7, 11]) h = Math.max(h, (z - at(fine, Math.round(i + dx * s), Math.round(j + dy * s))) / (s * cell));
      sum += w * (1 - h / Math.hypot(h, 1)); tot += w;
    }
    px[o * 4] = q(z / DEEP); px[o * 4 + 1] = q((sx / len) * 0.5 + 0.5); px[o * 4 + 2] = q((sy / len) * 0.5 + 0.5); px[o * 4 + 3] = q(sum / tot);
  }
  return px;
}

export function reliefOf(geo: THREE.BufferGeometry): Relief | null {
  const had = made.get(geo.attributes);
  if (had !== undefined) return had;
  const A = geo.attributes, nose = geo.userData.face?.nose as THREE.Vector3 | undefined;
  let r: Relief | null = null;
  if (nose && A.position && A.aSurf) {
    const D = depthOf(flat(A.position as Attr, 3), flat(A.aSurf as Attr, 4), triangles(geo), nose);
    if (D) {
      const map = new THREE.DataTexture(reliefTexels(D), G, G);
      map.magFilter = map.minFilter = THREE.LinearFilter; map.generateMipmaps = false; map.needsUpdate = true;
      r = { map, at: new THREE.Vector4(nose.x, nose.y - DROP, nose.z, 1) };
      geo.addEventListener('dispose', () => { map.dispose(); made.delete(geo.attributes); });
    }
  }
  made.set(geo.attributes, r);
  return r;
}

export function headFrame(ahead: N, up: N) {
  const f = T.normalize(ahead.add(vec3(0, 0, 1e-4))), r = T.normalize(cross(f, up).add(vec3(1e-3, 0, 1e-3))), u = cross(r, f);
  return {
    into: (v: N): N => vec3(dot(v, r), dot(v, u), dot(v, f).negate()),
    out: (v: N): N => r.mul(v.x).add(u.mul(v.y)).sub(f.mul(v.z)),
  };
}

const STEPS = [0.004, 0.008, 0.013, 0.02, 0.03, 0.045];

export function readRelief(map: N, at: N, p: N) {
  const q = p.sub(at.xyz), uvOf = (v: N): N => v.xy.mul(1 / SPAN).add(0.5);
  const here = map.sample(uvOf(q)).level(0);
  const edge = max(T.abs(q.x), T.abs(q.y));
  const on = at.w.mul(smoothstep(SPAN * 0.28, SPAN * 0.4, edge).oneMinus()).mul(smoothstep(DEEP * 0.6, DEEP * 0.8, q.z).oneMinus());
  const nxy = here.yz.mul(2).sub(1);
  const form = vec3(nxy, max(float(1).sub(dot(nxy, nxy)), 0.04).sqrt().negate());
  const reach = (L: N): N => {
    const start = q.add(form.mul(0.0025)).toVar();
    let vis: N = float(1);
    for (const s of STEPS) {
      const m = start.add(L.mul(s)), z = map.sample(uvOf(m)).level(0).x.mul(DEEP);
      const under = m.z.sub(z), w = (0.0015 + s * 0.35) * 1.3;
      vis = min(vis, smoothstep(-w, w, under).oneMinus());
    }
    return mix(vis, float(1), smoothstep(0.1, 0.5, L.z));
  };
  return { on, form, open: here.w, reach };
}
