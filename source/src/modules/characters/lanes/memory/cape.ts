import * as THREE from 'three/webgpu';
import type { Piece } from '../../authored.ts';
import { generatedSkin, matrices, pose, type Skin } from '../../cabinfit/hull.ts';
import { bit, type Look } from '../../looks.ts';
import type { MeshData } from '../../mesh.ts';
import { CHEST, HEAD, HIPS, JAW, NB, NECK, SPINE, clav, fore, hand, shin, thigh, upper } from '../../rig.ts';

const COLS = 64, ROWS = 22;
const SLICE = 0.02;
const GAP = 0.024;
const SAG = 0.025;
const MOST = 5000;

const DX = Float32Array.from({ length: COLS }, (_, c) => Math.sin((c / COLS) * Math.PI * 2)), DZ = Float32Array.from({ length: COLS }, (_, c) => -Math.cos((c / COLS) * Math.PI * 2));

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const ease = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

function filled(s: Skin, index: ArrayLike<number>): Skin {
  const more: number[] = [], seen = new Set<number>();
  for (let t = 0; t + 2 < index.length && s.n + more.length / 2 < MOST; t += 3) for (let k = 0; k < 3; k++) {
    const a = Math.min(index[t + k], index[t + ((k + 1) % 3)]), b = Math.max(index[t + k], index[t + ((k + 1) % 3)]), id = a * 65536 + b;
    if (seen.has(id)) continue;
    seen.add(id);
    const x = s.pos[a * 3] - s.pos[b * 3], y = s.pos[a * 3 + 1] - s.pos[b * 3 + 1], z = s.pos[a * 3 + 2] - s.pos[b * 3 + 2];
    if (x * x + y * y + z * z > 0.035 * 0.035) more.push(a, b);
  }
  if (!more.length) return s;
  const n = s.n + more.length / 2, out: Skin = { n, pos: new Float32Array(n * 3), bone: new Uint8Array(n * 4), w: new Float32Array(n * 4) };
  out.pos.set(s.pos); out.bone.set(s.bone); out.w.set(s.w);
  for (let q = 0; q < more.length; q += 2) {
    const a = more[q], b = more[q + 1], o = s.n + q / 2;
    for (let k = 0; k < 3; k++) out.pos[o * 3 + k] = (s.pos[a * 3 + k] + s.pos[b * 3 + k]) / 2;
    out.bone.set(s.bone.subarray(a * 4, a * 4 + 4), o * 4); out.w.set(s.w.subarray(a * 4, a * 4 + 4), o * 4);
  }
  return out;
}

export function bodySkin(pieces: Piece[]): Skin {
  const solid = pieces.filter((p) => !(p.material.alphaTest > 0 || p.material.transparent) && p.geometry.userData.surf !== 'hair');
  const list = solid.length ? solid : pieces, total = list.reduce((s, p) => s + p.geometry.attributes.position.count, 0), step = Math.max(1, Math.ceil(total / MOST));
  const n = list.reduce((s, p) => s + Math.ceil(p.geometry.attributes.position.count / step), 0), index: number[] = [];
  const out: Skin = { n, pos: new Float32Array(n * 3), bone: new Uint8Array(n * 4), w: new Float32Array(n * 4) };
  let o = 0;
  for (const { geometry: g } of list) {
    const A = g.attributes;
    if (step === 1 && g.index) for (let i = 0; i < g.index.count; i++) index.push(o + g.index.getX(i));
    for (let i = 0; i < A.position.count; i += step, o++) {
      out.pos[o * 3] = A.position.getX(i); out.pos[o * 3 + 1] = A.position.getY(i); out.pos[o * 3 + 2] = A.position.getZ(i);
      for (let c = 0; c < 4; c++) { out.bone[o * 4 + c] = A.aBones.getComponent(i, c); out.w[o * 4 + c] = A.aWeights.getComponent(i, c); }
    }
  }
  return filled(out, index);
}

export const CLOTHES = bit('hood') | bit('collar') | bit('backpack') | bit('belt') | bit('skirt') | bit('badge') | bit('coat');
export const madeSkin = (d: MeshData, L: Look) => generatedSkin(d, { ...L, parts: L.parts & CLOTHES });

const CARRY = [HIPS, SPINE, CHEST, upper(0), fore(0), upper(1), fore(1), thigh(0), thigh(1)];
const carrier = new Int8Array(NB).fill(-1);
for (let b = 0; b < NB; b++) {
  let to = b;
  if (b === NECK || b === clav(0) || b === clav(1)) to = CHEST;
  for (const s of [0, 1]) {
    if (b === hand(s) || b === hand(s) + 1) to = fore(s);
    if (b >= shin(s) && b <= shin(s) + 2) to = thigh(s);
  }
  carrier[b] = CARRY.indexOf(to);
}

function at(M: Float32Array, b: number, J: ArrayLike<number>) {
  const x = J[b * 3], y = J[b * 3 + 1], z = J[b * 3 + 2], m = b * 12;
  return new THREE.Vector3(M[m] * x + M[m + 1] * y + M[m + 2] * z + M[m + 3], M[m + 4] * x + M[m + 5] * y + M[m + 6] * z + M[m + 7], M[m + 8] * x + M[m + 9] * y + M[m + 10] * z + M[m + 11]);
}

function outline(pts: number[][]) {
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (l: number[][]) => {
    const h: number[][] = [];
    for (const p of l) {
      while (h.length > 1) { const a = h[h.length - 2], b = h[h.length - 1]; if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break; h.pop(); }
      h.push(p);
    }
    h.pop();
    return h;
  };
  return [...half(pts), ...half(pts.reverse())];
}

function reach(h: number[][], out: Float32Array, o: number, gap: number) {
  for (let i = 0; i < h.length; i++) {
    const a = h[i], b = h[(i + 1) % h.length], ex = b[0] - a[0], ez = b[1] - a[1], num = a[0] * ez - a[1] * ex;
    for (let c = 0; c < COLS; c++) {
      const den = DX[c] * ez - DZ[c] * ex;
      if (Math.abs(den) < 1e-9) continue;
      const t = num / den, u = (a[0] * DZ[c] - a[1] * DX[c]) / den;
      if (t > 0 && u >= -1e-6 && u <= 1 + 1e-6) out[o + c] = Math.max(out[o + c], Math.min(t, 0.75) + gap);
    }
  }
}

function taut(r: Float32Array, r0: number) {
  const hull: number[][] = [[0, r0]];
  for (let s = 0; s < r.length; s++) {
    if (r[s] <= 0) continue;
    const p = [(s + 0.5) * SLICE, r[s]];
    while (hull.length > 1) { const a = hull[hull.length - 2], b = hull[hull.length - 1]; if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) < 0) break; hull.pop(); }
    hull.push(p);
  }
  let wide = 0;
  hull.forEach((p, k) => { if (p[1] > hull[wide][1]) wide = k; });
  hull.length = wide + 1;
  hull.push([1e3, hull[wide][1]]);
  return Float32Array.from(r, (_, s) => {
    const d = (s + 0.5) * SLICE;
    let k = 1;
    while (hull[k][0] < d) k++;
    return hull[k - 1][1] + ((hull[k][1] - hull[k - 1][1]) * (d - hull[k - 1][0])) / (hull[k][0] - hull[k - 1][0]);
  });
}

const ring = (r: number, c: number) => r * COLS + ((c + COLS) % COLS);

export function capeGeometry(skin: Skin, poses: Float32Array, start: number, frames: number, J: ArrayLike<number>) {
  const job = capeSteps(skin, poses, start, frames, J);
  for (;;) { const r = job.next(); if (r.done) return r.value; }
}

export function* capeSteps(skin: Skin, poses: Float32Array, start: number, frames: number, J: ArrayLike<number>): Generator<void, THREE.BufferGeometry> {
  const mats: Float32Array[] = [];
  for (let f = 0; f < Math.max(1, frames); f += Math.max(1, Math.floor(frames / 12))) mats.push(matrices(poses, (start + f) * NB * 8, new Float32Array(NB * 12)));
  const necks = mats.map((m) => at(m, NECK, J)), mid = necks.reduce((a, b) => a.add(b), new THREE.Vector3()).divideScalar(necks.length);
  const ref = necks.reduce((b, p, i) => (p.distanceTo(mid) < necks[b].distanceTo(mid) ? i : b), 0), M = mats[ref];
  const marks = mats.map((m) => [NECK, fore(0), fore(1), hand(0), hand(1)].map((b) => at(m, b, J)));
  const tried = [ref], apart = marks.map(() => Infinity);
  while (tried.length < Math.min(5, mats.length)) {
    const last = marks[tried[tried.length - 1]];
    marks.forEach((l, i) => { apart[i] = Math.min(apart[i], l.reduce((d, p, k) => d + p.distanceTo(last[k]), 0)); });
    tried.push(apart.indexOf(Math.max(...apart)));
  }
  const P = pose(skin, M, new Float32Array(skin.n * 3));
  const hips = at(M, HIPS, J), neck = at(M, NECK, J), head = at(M, HEAD, J), knee = at(M, shin(0), J).add(at(M, shin(1), J)).multiplyScalar(0.5);
  const lap = at(M, thigh(0), J).y, up = head.clone().sub(neck).normalize();

  const collar = neck.clone(), keep: number[] = [], lead = new Uint8Array(skin.n), rise = new Float32Array(skin.n);
  const side = new THREE.Vector3(1, 0, 0).addScaledVector(up, -up.x).normalize(), back = new THREE.Vector3().crossVectors(side, up);
  const shoulders: number[] = [];
  for (let i = 0; i < skin.n; i++) {
    let b = skin.bone[i * 4], w = skin.w[i * 4];
    for (let c = 1; c < 4; c++) if (skin.w[i * 4 + c] > w) { w = skin.w[i * 4 + c]; b = skin.bone[i * 4 + c]; }
    const x = P[i * 3] - neck.x, y = P[i * 3 + 1] - neck.y, z = P[i * 3 + 2] - neck.z, h = x * up.x + y * up.y + z * up.z;
    lead[i] = b; rise[i] = h;
    if (b !== HEAD && b !== JAW && b !== NECK && h > -0.1 && h < 0.08 && Math.abs(x * side.x + y * side.y + z * side.z) > 0.1) shoulders.push(h);
  }
  shoulders.sort((a, b) => a - b);
  const lift = clamp(shoulders.length ? shoulders[Math.floor(shoulders.length * 0.95)] + 0.015 : 0, 0.005, 0.03);
  collar.addScaledVector(up, lift);
  const around: number[][] = [];
  for (let i = 0; i < skin.n; i++) {
    const x = P[i * 3] - collar.x, y = P[i * 3 + 1] - collar.y, z = P[i * 3 + 2] - collar.z, h = rise[i] - lift, b = lead[i];
    const u = x * side.x + y * side.y + z * side.z, v = x * back.x + y * back.y + z * back.z;
    if (Math.abs(h - 0.015) < 0.025 && Math.hypot(u, v) < 0.095) around.push([u, v]);
    if (b !== HEAD && b !== JAW && h < 0.015) keep.push(i);
  }
  let rx = 0.062, rz = 0.066;
  if (around.length > 8) {
    const span = (k: number) => { const l = around.map((q) => q[k]).sort((a, b) => a - b); return [l[Math.floor(l.length * 0.06)], l[Math.floor(l.length * 0.94)]]; };
    const [u0, u1] = span(0), [v0, v1] = span(1);
    collar.addScaledVector(side, clamp((u0 + u1) / 2, -0.03, 0.03)).addScaledVector(back, clamp((v0 + v1) / 2, -0.04, 0.03));
    rx = clamp((u1 - u0) / 2, 0.052, 0.072); rz = clamp((v1 - v0) / 2, 0.055, 0.078);
  }
  const dx = DX, dz = DZ;
  const neckR = Float32Array.from(dx, (x, c) => 1 / Math.hypot(x / rx, dz[c] / rz) + 0.004);

  const cx = hips.x, cz = hips.z - 0.02, top = collar.y, low = knee.y - 0.22;
  const lean = (y: number) => clamp((y - lap) / (top - lap), 0, 1);
  const ax = (y: number) => cx + (collar.x - cx) * lean(y), az = (y: number) => cz + (collar.z - cz) * lean(y);

  const S = Math.ceil((top - low) / SLICE), bins: number[][][] = Array.from({ length: S }, () => []);
  for (const i of keep) {
    const y = P[i * 3 + 1], s = Math.max(0, Math.floor((top - y) / SLICE));
    if (s >= 0 && s < S) bins[s].push([P[i * 3] - ax(y), P[i * 3 + 2] - az(y)]);
  }
  const R = new Float32Array(S * COLS);
  for (let s = 0; s < S; s++) {
    if (s % 16 === 15) yield;
    const pts = [...(bins[s - 1] ?? []), ...bins[s], ...(bins[s + 1] ?? [])];
    if (pts.length < 3) continue;
    pts.push([0.03, 0.03], [-0.03, 0.03], [0.03, -0.03], [-0.03, -0.03]);
    reach(outline(pts), R, s * COLS, GAP + 0.01 * ease(lap + 0.25, lap + 0.05, top - s * SLICE));
  }

  yield;
  const F = new Float32Array(S * COLS), F0 = new Float32Array(S * COLS), F1 = new Float32Array(S * COLS), col1 = new Float32Array(S);
  const hang = () => {
    for (let c = 0; c < COLS; c++) {
      for (let s = 0; s < S; s++) col1[s] = R[s * COLS + c];
      const line = taut(col1, neckR[c]);
      for (let s = 0; s < S; s++) F[s * COLS + c] = F0[s * COLS + c] = Math.max(col1[s], line[s] - SAG * ease(0.1, 0.4, s * SLICE));
    }
    for (let pass = 0; pass < 14; pass++) {
      F1.set(F);
      for (let s = 0; s < S; s++) for (let c = 0; c < COLS; c++) {
        const i = s * COLS + c, avg = (F1[i] * 2 + F1[ring(s, c + 1)] + F1[ring(s, c - 1)] + F1[ring(Math.max(0, s - 1), c)] + F1[ring(Math.min(S - 1, s + 1), c)]) / 6;
        F[i] = Math.max(R[i] - 0.006, F0[i] - 0.015, avg);
      }
    }
  };
  hang();

  const V = (ROWS + 1) * COLS, pos = new Float32Array(V * 3), along = new Float32Array(V), slice = new Int16Array(V);
  const lay = () => {
    for (let c = 0; c < COLS; c++) {
      const front = ease(-0.2, 0.65, -dz[c]), hem = lap - 0.03 + (low - lap + 0.03) * front, end = clamp(Math.round((top - hem) / SLICE), 3, S);
      const prof: number[][] = [[0, neckR[c]]];
      for (let s = 1; s < end; s++) prof.push([(s + 0.5) * SLICE, Math.max(neckR[c], F[s * COLS + c])]);
      const len = [0];
      for (let k = 1; k < prof.length; k++) len.push(len[k - 1] + Math.hypot(prof[k][0] - prof[k - 1][0], prof[k][1] - prof[k - 1][1]));
      const tilt = -(up.x * dx[c] + up.z * dz[c]) * neckR[c];
      for (let r = 0, k = 1; r <= ROWS; r++) {
        const o = (r * COLS + c) * 3;
        if (r < 2) {
          const h = r ? 0 : 0.016, rad = neckR[c] - (r ? 0 : 0.005);
          pos[o] = collar.x + dx[c] * rad + up.x * h; pos[o + 1] = top + tilt + up.y * h; pos[o + 2] = collar.z + dz[c] * rad + up.z * h;
          continue;
        }
        const d = (len[len.length - 1] * (r - 1)) / (ROWS - 1);
        while (k < prof.length - 1 && len[k] < d) k++;
        const t = clamp((d - len[k - 1]) / Math.max(len[k] - len[k - 1], 1e-6), 0, 1);
        const depth = prof[k - 1][0] + (prof[k][0] - prof[k - 1][0]) * t, rad = prof[k - 1][1] + (prof[k][1] - prof[k - 1][1]) * t, y = top - depth;
        pos[o] = ax(y) + dx[c] * rad; pos[o + 1] = y + tilt * (1 - ease(0, 0.1, d)) + 0.016 * ease(0, 0.06, d); pos[o + 2] = az(y) + dz[c] * rad;
        along[r * COLS + c] = d; slice[r * COLS + c] = Math.min(S - 1, Math.floor(depth / SLICE));
      }
    }
  };
  lay();

  yield;
  const K = CARRY.length, W = new Float32Array(V * K), few = Math.min(keep.length, 400), near = new Float32Array(few * 7);
  for (let q = 0; q < few; q++) {
    const i = keep[Math.floor((q * keep.length) / few)], o = q * 7;
    near[o] = P[i * 3]; near[o + 1] = P[i * 3 + 1]; near[o + 2] = P[i * 3 + 2];
    near[o + 3] = Math.max(0, carrier[skin.bone[i * 4]]); near[o + 4] = carrier[skin.bone[i * 4]] < 0 ? 0 : skin.w[i * 4];
    near[o + 5] = Math.max(0, carrier[skin.bone[i * 4 + 1]]); near[o + 6] = carrier[skin.bone[i * 4 + 1]] < 0 ? 0 : skin.w[i * 4 + 1];
  }
  const acc = new Float32Array(K), GC = COLS / 4, GR = ROWS / 2 + 1, coarse = new Float32Array(GC * GR * K);
  for (let r = 0; r < GR; r++) for (let c = 0; c < GC; c++) {
    if (!c && r % 4 === 3) yield;
    const v = r * 2 * COLS + c * 4, x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
    acc.fill(0);
    for (let o = 0; o < near.length; o += 7) {
      const ex = near[o] - x, ey = near[o + 1] - y, ez = near[o + 2] - z, d2 = ex * ex + ey * ey + ez * ez + 0.0015;
      if (d2 > 0.09) continue;
      const k = 1 / (d2 * d2);
      acc[near[o + 3]] += near[o + 4] * k; acc[near[o + 5]] += near[o + 6] * k;
    }
    norm(acc, 0, K);
    coarse.set(acc, (r * GC + c) * K);
  }
  const C2 = new Float32Array(coarse.length);
  for (let pass = 0; pass < 2; pass++) {
    C2.set(coarse);
    for (let r = 0; r < GR; r++) for (let c = 0; c < GC; c++) {
      const v = r * GC + c, a = r * GC + ((c + 1) % GC), b = r * GC + ((c + GC - 1) % GC), d = Math.max(0, r - 1) * GC + c, e = Math.min(GR - 1, r + 1) * GC + c;
      for (let k = 0; k < K; k++) coarse[v * K + k] = C2[v * K + k] * 0.4 + 0.15 * (C2[a * K + k] + C2[b * K + k] + C2[d * K + k] + C2[e * K + k]);
    }
  }
  for (let r = 0; r <= ROWS; r++) for (let c = 0; c < COLS; c++) {
    const r0 = r >> 1, r1 = Math.min(GR - 1, r0 + 1), fr = (r & 1) / 2, c0 = c >> 2, c1 = (c0 + 1) % GC, fc = (c & 3) / 4;
    for (let k = 0; k < K; k++) {
      const top0 = coarse[(r0 * GC + c0) * K + k] * (1 - fc) + coarse[(r0 * GC + c1) * K + k] * fc, bot = coarse[(r1 * GC + c0) * K + k] * (1 - fc) + coarse[(r1 * GC + c1) * K + k] * fc;
      W[(r * COLS + c) * K + k] = top0 * (1 - fr) + bot * fr;
    }
  }
  yield;
  const bones = new Uint8Array(V * 4), wts = new Float32Array(V * 4), order = [0, 0, 0, 0], pick = new Float32Array(K);
  const inv = new Float32Array(V * 12), sum = new Float32Array(12), B = new THREE.Matrix4(), e = B.elements;
  for (let v = 0; v < V; v++) {
    let total = 0;
    for (let k = 0; k < K; k++) pick[k] = W[v * K + k];
    for (let c = 0; c < 4; c++) {
      let best = 0;
      for (let k = 1; k < K; k++) if (pick[k] > pick[best]) best = k;
      order[c] = best; total += pick[best]; pick[best] = -1;
    }
    sum.fill(0);
    for (let c = 0; c < 4; c++) {
      const b = CARRY[order[c]], w = W[v * K + order[c]] / total;
      bones[v * 4 + c] = b; wts[v * 4 + c] = w;
      for (let k = 0; k < 12; k++) sum[k] += M[b * 12 + k] * w;
    }
    B.set(sum[0], sum[1], sum[2], sum[3], sum[4], sum[5], sum[6], sum[7], sum[8], sum[9], sum[10], sum[11], 0, 0, 0, 1).invert();
    for (let k = 0; k < 12; k++) inv[v * 12 + k] = e[(k & 3) * 4 + (k >> 2)];
  }
  const unbind = (src: Float32Array, dst: Float32Array, point: number) => {
    for (let v = 0, i = 0, m = 0; v < V; v++, i += 3, m += 12) {
      const x = src[i], y = src[i + 1], z = src[i + 2];
      for (let k = 0; k < 3; k++) dst[i + k] = inv[m + k * 4] * x + inv[m + k * 4 + 1] * y + inv[m + k * 4 + 2] * z + inv[m + k * 4 + 3] * point;
    }
    return dst;
  };

  yield;
  const index: number[] = [];
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const a = ring(r, c), b = ring(r, c + 1), d = a + COLS, f = b + COLS;
    index.push(a, b, d, b, f, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(index); g.computeVertexNormals();
  const nrm = g.attributes.normal.array as Float32Array;

  const n = Math.min(keep.length, 800), probes: Skin = { n, pos: new Float32Array(n * 3), bone: new Uint8Array(n * 4), w: new Float32Array(n * 4) };
  for (let q = 0; q < n; q++) {
    const i = keep[Math.floor((q * keep.length) / n)];
    probes.pos.set(skin.pos.subarray(i * 3, i * 3 + 3), q * 3); probes.bone.set(skin.bone.subarray(i * 4, i * 4 + 4), q * 4); probes.w.set(skin.w.subarray(i * 4, i * 4 + 4), q * 4);
  }
  const cloth: Skin = { n: V, pos: unbind(pos, new Float32Array(V * 3), 1), bone: bones, w: wts };
  const tips: Skin = { ...cloth, pos: unbind(pos.map((x, i) => x + nrm[i] * 0.05), new Float32Array(V * 3), 1) };
  const Q = new Float32Array(V * 3), T = new Float32Array(V * 3), O = new Float32Array(n * 3), push = new Float32Array(V);
  const CELL = 0.06, G = 32, first = new Int32Array(G * G * G).fill(-1), next = new Int32Array(V), held = new Int32Array(n).fill(-1);
  const cell = (x: number) => clamp(Math.floor(x / CELL) + G / 2, 1, G - 2);
  const far = (v: number, x: number, y: number, z: number) => { const ex = Q[v * 3] - x, ey = Q[v * 3 + 1] - y, ez = Q[v * 3 + 2] - z; return ex * ex + ey * ey + ez * ez; };
  for (let v = 2 * COLS; v < V - COLS; v++) { const k = (cell(pos[v * 3]) * G + cell(pos[v * 3 + 1])) * G + cell(pos[v * 3 + 2]); next[v] = first[k]; first[k] = v; }
  pose(probes, M, O);
  for (let q = 0; q < n; q++) {
    const x = O[q * 3], y = O[q * 3 + 1], z = O[q * 3 + 2], k0 = (cell(x) * G + cell(y)) * G + cell(z);
    let best = CELL * CELL;
    for (let i = -G * G; i <= G * G; i += G * G) for (let j = -G; j <= G; j += G) for (let l = -1; l <= 1; l++) {
      for (let v = first[k0 + i + j + l]; v >= 0; v = next[v]) {
        const ex = pos[v * 3] - x, ey = pos[v * 3 + 1] - y, ez = pos[v * 3 + 2] - z, d = ex * ex + ey * ey + ez * ez;
        if (d < best) { best = d; held[q] = v; }
      }
    }
  }
  yield;
  for (const f of tried) {
    yield;
    const m = mats[f];
    pose(cloth, m, Q); pose(tips, m, T); pose(probes, m, O);
    for (let q = 0; q < n; q++) {
      let hit = held[q];
      if (hit < 0) continue;
      const x = O[q * 3], y = O[q * 3 + 1], z = O[q * 3 + 2];
      for (let best = far(hit, x, y, z), moved = true, k = 0; moved && k < 4; k++) {
        const r = Math.floor(hit / COLS), c = hit % COLS;
        moved = false;
        for (let e = 0; e < 4; e++) {
          const v = e === 0 ? ring(r, c + 1) : e === 1 ? ring(r, c - 1) : ring(clamp(r + (e === 2 ? 1 : -1), 2, ROWS - 1), c), d = far(v, x, y, z);
          if (d < best) { best = d; hit = v; moved = true; }
        }
      }
      const i = hit * 3, nx = T[i] - Q[i], ny = T[i + 1] - Q[i + 1], nz = T[i + 2] - Q[i + 2];
      const out = ((x - Q[i]) * nx + (y - Q[i + 1]) * ny + (z - Q[i + 2]) * nz) / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1) + 0.016;
      if (out > push[hit]) push[hit] = Math.min(out, 0.04);
    }
  }
  yield;
  for (let v = 0; v < V; v++) {
    if (!push[v]) continue;
    for (let i = -2; i <= 2; i++) for (let j = -3; j <= 3; j++) {
      const s = clamp(slice[v] + i, 0, S - 1), q = ring(s, (v % COLS) + j);
      F1[q] = Math.max(F1[q], F[q] + push[v] * (1 - 0.12 * (Math.abs(i) + Math.abs(j))));
    }
  }
  for (let i = 0; i < R.length; i++) R[i] = Math.max(R[i], F1[i] > F[i] ? F1[i] : 0);
  hang(); lay();

  yield;
  g.computeVertexNormals();
  const col = new Float32Array(V * 3), tone = new THREE.Color(0x34373f), band = new THREE.Color(0xa9a59c);
  for (let r = 0; r <= ROWS; r++) for (let c = 0; c < COLS; c++) {
    const v = r * COLS + c, a = (c / COLS) * Math.PI * 2, grow = ease(0.12, 0.6, along[v]);
    const wave = Math.sin(a * 12 + 0.7 + 0.8 * Math.sin(a * 3)) * (0.75 + 0.25 * Math.sin(a * 5 + 1)), out = (wave + 1) * 0.012 * grow;
    for (let k = 0; k < 3; k++) pos[v * 3 + k] += nrm[v * 3 + k] * out;
    (r < 2 ? band : tone).toArray(col, v * 3);
    const k = r < 2 ? 1 : 1 - 0.35 * grow * (0.5 - 0.5 * wave);
    for (let j = 0; j < 3; j++) col[v * 3 + j] *= k;
  }
  g.computeVertexNormals();
  unbind(pos, pos, 1); unbind(nrm, nrm, 0);
  g.normalizeNormals();

  const split = (a: Float32Array | Uint8Array, n: number) => { const o = new Float32Array((V + COLS) * n); o.set(a); o.copyWithin(V * n, COLS * n, 2 * COLS * n); return o; };
  const out = new THREE.BufferGeometry();
  const colour = split(col, 3);
  for (let c = 0; c < COLS; c++) tone.toArray(colour, (V + c) * 3);
  out.setAttribute('position', new THREE.BufferAttribute(split(pos, 3), 3)); out.setAttribute('normal', new THREE.BufferAttribute(split(nrm, 3), 3));
  out.setAttribute('aBones', new THREE.BufferAttribute(split(bones, 4), 4)); out.setAttribute('aWeights', new THREE.BufferAttribute(split(wts, 4), 4));
  out.setAttribute('color', new THREE.BufferAttribute(colour, 3));
  out.setIndex(index.map((i, k) => (k >= COLS * 6 && i < 2 * COLS ? V + i - COLS : i)));
  out.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.9);
  out.boundingBox = new THREE.Box3(new THREE.Vector3(-0.4, 0, -0.3), new THREE.Vector3(0.4, 1.8, 0.3));
  out.userData.shared = true;
  return out;
}

function norm(W: Float32Array, o: number, K: number) {
  let s = 0;
  for (let k = 0; k < K; k++) s += W[o + k];
  if (s > 0) for (let k = 0; k < K; k++) W[o + k] /= s; else W[o] = 1;
}
