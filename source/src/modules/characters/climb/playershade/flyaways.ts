import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { flat, type Attr } from '../../surface-read.ts';
import { SHELL, TUFT } from './hair-flow.ts';
import { safeNorm, sat } from '../shade/light.ts';

type N = any;

const FLY = 2, FLY_SPAN = 0.5;
const LEVELS = 4;
const SEG = 2;
const MOST = 800;

export function growStrands(geo: THREE.BufferGeometry, map: THREE.DataTexture) {
  const A = geo.attributes, I = geo.index;
  if (!I || geo.groups.length || !A.uv || !A.normal || !A.aSurf || !A.position || Object.keys(geo.morphAttributes).length) return;
  if (!(A.aSurf.array instanceof Float32Array) || A.aSurf.itemSize !== 4 || A.uv.itemSize !== 2) return;
  const keys = Object.keys(A);
  if (keys.some((k) => (A[k] as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute)) return;
  const P = flat(A.position as Attr, 3), N = flat(A.normal as Attr, 3), U = flat(A.uv as Attr, 2), S = A.aSurf.array as Float32Array;
  const n = P.length / 3, idx = I.array as ArrayLike<number>;
  const img = map.image as { data: Uint8Array; width: number; height: number };
  const cover = (u: number, v: number) => {
    const x = Math.min(img.width - 1, Math.max(0, Math.floor(u * img.width))), y = Math.min(img.height - 1, Math.max(0, Math.floor((map.flipY ? 1 - v : v) * img.height)));
    return img.data[(y * img.width + x) * 4 + 3] / 255;
  };
  const tagged = (i: number, t: number) => Math.abs(Math.hypot(S[i * 4], S[i * 4 + 1], S[i * 4 + 2]) - t) < 0.1;
  const shell = (i: number) => tagged(i, SHELL);

  const tris: number[] = [], sums: number[] = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  let area = 0, verts = 0;
  for (let i = 0; i < n; i++) if (shell(i)) verts++;
  for (let t = 0; t + 2 < idx.length; t += 3) {
    const i = idx[t], j = idx[t + 1], k = idx[t + 2];
    if (!shell(i) || !shell(j) || !shell(k)) continue;
    a.fromArray(P, i * 3); b.fromArray(P, j * 3).sub(a); c.fromArray(P, k * 3).sub(a);
    area += b.cross(c).length() / 2;
    tris.push(t); sums.push(area);
  }
  const count = Math.min(MOST, Math.floor(verts * 0.24));
  if (count < 100 || area <= 0) return;

  const cell = 0.01, key = (x: number, y: number, z: number) => ((x + 512) * 1024 + (y + 512)) * 1024 + (z + 512);
  const grid = new Map<number, number[]>(), over = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    const g = shell(i) ? grid : tagged(i, TUFT) ? over : null;
    if (!g) continue;
    const k = key(Math.floor(P[i * 3] / cell), Math.floor(P[i * 3 + 1] / cell), Math.floor(P[i * 3 + 2] / cell)), l = g.get(k);
    if (l) l.push(i); else g.set(k, [i]);
  }
  const nearest = (p: THREE.Vector3, g = grid) => {
    const cx = Math.floor(p.x / cell), cy = Math.floor(p.y / cell), cz = Math.floor(p.z / cell);
    let best = cell * cell, j = -1;
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
      const l = g.get(key(cx + x, cy + y, cz + z));
      if (l) for (const q of l) {
        const dx = P[q * 3] - p.x, dy = P[q * 3 + 1] - p.y, dz = P[q * 3 + 2] - p.z, r = dx * dx + dy * dy + dz * dz;
        if (r < best) { best = r; j = q; }
      }
    }
    return j;
  };

  let seed = 0x2545f491;
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const per = (SEG + 1) * 2, room = count * per;
  const from = new Int32Array(room), pos = new Float32Array(room * 3), nrm = new Float32Array(room * 3), uv = new Float32Array(room * 2), surf = new Float32Array(room * 4);
  const p = new THREE.Vector3(), d = new THREE.Vector3(), o = new THREE.Vector3(), q = new THREE.Vector3(), e = new THREE.Vector3(), side = new THREE.Vector3();
  let made = 0;
  for (let tries = 0; made < count && tries < count * 3; tries++) {
    const r = rnd() * area;
    let lo = 0, hi = sums.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (sums[m] < r) lo = m + 1; else hi = m; }
    const t = tris[lo], i = idx[t], j = idx[t + 1], k = idx[t + 2];
    let s1 = rnd(), s2 = rnd();
    if (s1 + s2 > 1) { s1 = 1 - s1; s2 = 1 - s2; }
    const s0 = 1 - s1 - s2, mix = (F: ArrayLike<number>, w: number, ch: number) => F[i * w + ch] * s0 + F[j * w + ch] * s1 + F[k * w + ch] * s2;
    const u = mix(U, 2, 0), v = mix(U, 2, 1);
    if (cover(u, v) < 0.97) continue;
    p.set(mix(P, 3, 0), mix(P, 3, 1), mix(P, 3, 2));
    o.set(mix(N, 3, 0), mix(N, 3, 1), mix(N, 3, 2)).normalize();
    d.set(S[i * 4], S[i * 4 + 1], S[i * 4 + 2]).normalize();
    if (rnd() < 0.5) d.negate();
    const len = 0.025 + rnd() * 0.025, lift = 0.001 + rnd() ** 2.5 * 0.0045, bend = (rnd() - 0.5) * 0.3;
    const base = made * per, root = FLY + Math.round(THREE.MathUtils.clamp((mix(S, 4, 3) - 0.5) / 0.5, 0, 1) * (LEVELS - 1));
    let inside = true;
    for (let s = 0; s <= SEG; s++) {
      const f = s / SEG;
      if (s > 0) {
        p.addScaledVector(d, len / SEG);
        const h = nearest(p);
        if (h < 0 || cover(U[h * 2], U[h * 2 + 1]) < 0.9) { inside = false; break; }
        e.fromArray(N, h * 3).normalize();
        q.fromArray(P, h * 3);
        p.addScaledVector(e, q.sub(p).dot(e));
        o.lerp(e, 0.6).normalize();
        e.fromArray(S, h * 4).normalize();
        if (e.dot(d) < 0) e.negate();
        d.lerp(e, 0.5);
        side.crossVectors(o, d).normalize();
        d.addScaledVector(side, bend * 0.3);
        d.addScaledVector(o, -d.dot(o)).normalize();
      }
      const up = -0.0002 + lift * Math.sin(Math.PI * (0.12 + f * 0.7));
      const tuft = over.size ? nearest(p, over) : -1;
      const above = tuft < 0 ? 0 : Math.min(0.004, Math.max(0, q.fromArray(P, tuft * 3).sub(p).dot(o)));
      q.copy(p).addScaledVector(o, up + above);
      for (let w = 0; w < 2; w++) {
        const at = base + s * 2 + w;
        from[at] = i;
        q.toArray(pos, at * 3); o.toArray(nrm, at * 3);
        uv[at * 2] = u; uv[at * 2 + 1] = v;
        const tag = root + FLY_SPAN * f;
        surf[at * 4] = d.x * tag; surf[at * 4 + 1] = d.y * tag; surf[at * 4 + 2] = d.z * tag;
        surf[at * 4 + 3] = w ? 1 : -1;
      }
    }
    if (inside) made++;
  }
  if (!made) return;
  const add = made * per, total = n + add;
  for (const k of keys) {
    const old = A[k] as THREE.BufferAttribute, w = old.itemSize, src = old.array as Float32Array;
    const own = k === 'position' ? pos : k === 'normal' ? nrm : k === 'uv' ? uv : k === 'aSurf' ? surf : null;
    if (own) {
      const out = new Float32Array(total * w);
      out.set(flat(old, w));
      out.set(own.subarray(0, add * w), n * w);
      geo.setAttribute(k, new THREE.BufferAttribute(out, w));
      continue;
    }
    const out = new (src.constructor as Float32ArrayConstructor)(total * w);
    out.set(src.subarray(0, n * w));
    for (let i = 0; i < add; i++) for (let ch = 0; ch < w; ch++) out[(n + i) * w + ch] = src[from[i] * w + ch];
    if (k === 'aDetail') { Object.assign(old, { array: out, count: total, needsUpdate: true }); }
    else geo.setAttribute(k, new THREE.BufferAttribute(out, w, old.normalized));
  }
  const index = total > 65535 ? new Uint32Array(idx.length + made * SEG * 6) : new Uint16Array(idx.length + made * SEG * 6);
  index.set(idx);
  let o2 = idx.length;
  for (let m = 0; m < made; m++) for (let s = 0; s < SEG; s++) {
    const v0 = n + m * per + s * 2;
    index[o2++] = v0; index[o2++] = v0 + 1; index[o2++] = v0 + 2;
    index[o2++] = v0 + 1; index[o2++] = v0 + 3; index[o2++] = v0 + 2;
  }
  geo.setIndex(new THREE.BufferAttribute(index, 1));
}

const T: N = TSL;
const { float, vec4, mix, max, min, dot, step, smoothstep } = T;

const WIDTH = 0.0018;

const tagOf = (len: N) => {
  const t = len.sub(FLY - 0.25), level = T.floor(t);
  return { level, along: sat(t.sub(level).sub(0.25).div(FLY_SPAN)) };
};

const pixel = (d: N): N => d.mul(2).div(T.cameraProjectionMatrix.mul(vec4(0, 1, 0, 0)).y.mul(T.screenSize.y));
const halfWidth = (d: N): N => max(float(WIDTH), pixel(d).mul(1.5));
const nearness = (d: N): N => sat(d.sub(1).div(3)).oneMinus();

export function faceStrands(p: N, flow: N, n: N): N {
  const l = T.length(flow.xyz), on = step(FLY - 0.2, l), f = tagOf(l).along;
  const pv = T.modelViewMatrix.mul(vec4(p, 1)).xyz, dist = T.length(pv), eye = pv.negate().div(max(dist, 1e-3));
  const across = safeNorm(T.cross(flow.xyz, eye));
  const live = on.mul(step(0.001, nearness(dist)));
  const w = halfWidth(dist).mul(f.mul(-0.5).add(1)).mul(flow.w).mul(live);
  const nv = T.transformNormalToView(n);
  const graze = smoothstep(0.1, 0.6, T.abs(dot(nv, eye))).oneMinus();
  const rise = T.sin(f.mul(Math.PI)).mul(0.0025).mul(graze).mul(live);
  return T.inverse(T.modelViewMatrix).mul(vec4(across.mul(w).add(nv.mul(rise)), 0)).xyz;
}

export function flyAt(len: N, flow: N) {
  const { level, along } = tagOf(len);
  return { on: step(FLY - 0.2, len), along, open: sat(level.div(LEVELS - 1)).mul(0.5).add(0.5), across: flow.w, dir: flow.xyz.div(max(len, 1e-3)) };
}

export function flyShade(f: ReturnType<typeof flyAt>, nrm: N, seed: N) {
  const dist = T.length(T.positionView), V = T.positionViewDirection;
  const thin = min(float(WIDTH).div(halfWidth(dist)), 1);
  const x = f.across.mul(0.5).add(0.5).mul(3), cellI = T.floor(x), inC = T.fract(x).sub(0.5).mul(2);
  const h = T.fract(seed.mul(3).add(cellI.mul(0.618)));
  const ends = smoothstep(0, 0.15, f.along).mul(smoothstep(h.mul(0.3).add(0.45), h.mul(0.3).add(0.7), f.along).oneMinus());
  const graze = smoothstep(0.15, 0.6, T.abs(dot(nrm, V))).oneMinus();
  const sideways = smoothstep(0.55, 0.85, T.abs(dot(f.dir, V))).oneMinus();
  const prof = sat(T.abs(inC).oneMinus().mul(1.6));
  const body = ends.mul(nearness(dist)).mul(thin).mul(mix(0.35, 0.95, graze)).mul(prof).mul(sideways);
  return { alpha: sat(body), tone: h.sub(0.5).mul(0.8).add(0.95) };
}
