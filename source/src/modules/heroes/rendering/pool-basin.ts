import * as THREE from 'three/webgpu';

const NAMED = /(?:^|[_\-. ])(?:pool|poolwater|swimming)(?:$|[_\-. \d])/i;
const NOT = /deck|table|edge|coping|tile|wall|light|cover|chair|fence|ladder/i;
const ATLAS: Record<string, [number, number]> = { emissive_water_vault: [0.5, 1] };
const LEAST = 20;

const plain = (name: string) => name.replace(/\.\d+$/, '');
export const namesPool = (name: string) => plain(name) in ATLAS || (NAMED.test(name) && !NOT.test(name));

export interface Sheet {
  pos: Float32Array; uv: Float32Array; idx: Uint32Array;
  rest: Uint32Array;
  area: number; y: number;
}

export function splitSheet(g: THREE.BufferGeometry, m: THREE.Matrix4, name: string): Sheet | null {
  const P = g.attributes.position, U = g.attributes.uv, I = g.index;
  if (!P || !U) return null;
  const band = ATLAS[plain(name)], n = I ? I.count : P.count, at = (i: number) => (I ? I.getX(i) : i);
  const flip = m.determinant() < 0, A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), N = new THREE.Vector3(), E = new THREE.Vector3();
  const levels = new Map<number, { area: number; tris: number[] }>();
  let all = 0;
  for (let t = 0; t + 2 < n; t += 3) {
    const a = at(t), b = at(t + (flip ? 2 : 1)), c = at(t + (flip ? 1 : 2));
    A.fromBufferAttribute(P, a).applyMatrix4(m); B.fromBufferAttribute(P, b).applyMatrix4(m); C.fromBufferAttribute(P, c).applyMatrix4(m);
    N.subVectors(C, B).cross(E.subVectors(A, B));
    const len = N.length();
    all += len / 2;
    if (len < 1e-8 || N.y / len < 0.999 || Math.max(A.y, B.y, C.y) - Math.min(A.y, B.y, C.y) > 0.02) continue;
    if (band) { const v = (U.getY(a) + U.getY(b) + U.getY(c)) / 3; if (v < band[0] || v > band[1]) continue; }
    const k = Math.round(A.y * 20), l = levels.get(k) ?? { area: 0, tris: [] };
    l.area += len / 2; l.tris.push(t); levels.set(k, l);
  }
  const best = [...levels.values()].sort((p, q) => q.area - p.area)[0];
  if (!best || best.area < LEAST || (!band && best.area < all * 0.9)) return null;
  const taken = new Set(best.tris), map = new Map<number, number>(), pos: number[] = [], uv: number[] = [], idx: number[] = [], rest: number[] = [];
  for (let t = 0; t + 2 < n; t += 3) {
    if (!taken.has(t)) { rest.push(at(t), at(t + 1), at(t + 2)); continue; }
    for (const i of flip ? [at(t), at(t + 2), at(t + 1)] : [at(t), at(t + 1), at(t + 2)]) {
      let j = map.get(i);
      if (j === undefined) {
        map.set(i, (j = map.size));
        A.fromBufferAttribute(P, i).applyMatrix4(m);
        pos.push(A.x, A.y, A.z); uv.push(U.getX(i), U.getY(i));
      }
      idx.push(j);
    }
  }
  return { pos: Float32Array.from(pos), uv: Float32Array.from(uv), idx: Uint32Array.from(idx), rest: Uint32Array.from(rest), area: best.area, y: pos[1] };
}

export interface Basin {
  x0: number; z0: number; w: number; d: number;
  nx: number; nz: number;
  data: Float32Array;
  lamps: Float32Array;
  jac: [number, number, number, number];
  axis: [number, number]; mid: [number, number];
  half: [number, number];
}

export const REACH = 8;

const SPACING = 11;

function lampsAlong(rim: number[][], inside: (x: number, z: number) => boolean) {
  const out: [number, number, number, number][] = [];
  for (const [ax, az, ex, ez] of [...rim].sort((p, q) => Math.hypot(q[2], q[3]) - Math.hypot(p[2], p[3]))) {
    const l = Math.hypot(ex, ez);
    if (l < 0.05) continue;
    let nx = -ez / l, nz = ex / l;
    if (!inside(ax + ex / 2 + nx * 0.6, az + ez / 2 + nz * 0.6)) { nx = -nx; nz = -nz; }
    const n = Math.max(1, Math.round(l / SPACING));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, x = ax + ex * t, z = az + ez * t;
      if (out.every(([ox, oz]) => Math.hypot(ox - x, oz - z) > SPACING * 0.75)) out.push([x, z, nx, nz]);
    }
  }
  return out;
}

export function measure(s: Sheet, most = 192): Basin | null {
  const { pos, uv, idx } = s, X = (i: number) => pos[i * 3], Z = (i: number) => pos[i * 3 + 2];
  const key = (i: number) => `${Math.round(X(i) * 200)},${Math.round(Z(i) * 200)}`;
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  const n = pos.length / 3;
  for (let i = 0; i < n; i++) { x0 = Math.min(x0, X(i)); x1 = Math.max(x1, X(i)); z0 = Math.min(z0, Z(i)); z1 = Math.max(z1, Z(i)); }
  const edges = new Map<string, [number, number, number]>();
  let big = 0, from = 0, jac: Basin['jac'] = [0, 0, 0, 0];
  for (let t = 0; t < idx.length; t += 3) {
    for (let e = 0; e < 3; e++) {
      const a = idx[t + e], b = idx[t + ((e + 1) % 3)], ka = key(a), kb = key(b), k = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
      const had = edges.get(k);
      if (had) had[2]++; else edges.set(k, [a, b, 1]);
    }
    const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    const ex = X(b) - X(a), ez = Z(b) - Z(a), fx = X(c) - X(a), fz = Z(c) - Z(a), det = ex * fz - ez * fx;
    if (Math.abs(det) <= big) continue;
    big = Math.abs(det); from = a;
    const g = (o: number): [number, number] => { const p = uv[b * 2 + o] - uv[a * 2 + o], q = uv[c * 2 + o] - uv[a * 2 + o]; return [(p * fz - q * ez) / det, (q * ex - p * fx) / det]; };
    jac = [...g(0), ...g(1)];
  }
  for (let i = 0; i < n; i++) {
    const dx = X(i) - X(from), dz = Z(i) - Z(from);
    if (Math.abs(uv[from * 2] + jac[0] * dx + jac[1] * dz - uv[i * 2]) > 0.01 || Math.abs(uv[from * 2 + 1] + jac[2] * dx + jac[3] * dz - uv[i * 2 + 1]) > 0.01) return null;
  }
  const rim = [...edges.values()].filter((e) => e[2] === 1).map(([a, b]) => [X(a), Z(a), X(b) - X(a), Z(b) - Z(a)]);
  let axis: [number, number] = [1, 0], long = 0;
  for (const [, , ex, ez] of rim) { const l = Math.hypot(ex, ez); if (l > long) { long = l; axis = [ex / l, ez / l]; } }
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (let i = 0; i < n; i++) {
    const u = X(i) * axis[0] + Z(i) * axis[1], v = Z(i) * axis[0] - X(i) * axis[1];
    u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
  }
  const mu = (u0 + u1) / 2, mv = (v0 + v1) / 2, mid: [number, number] = [mu * axis[0] - mv * axis[1], mu * axis[1] + mv * axis[0]];
  let half: [number, number] = [(u1 - u0) / 2, (v1 - v0) / 2];
  if (half[1] > half[0]) { axis = [-axis[1], axis[0]]; half = [half[1], half[0]]; }

  const px = Math.max(0.15, Math.max(x1 - x0, z1 - z0) / (most - 8)), pad = px * 4;
  x0 -= pad; z0 -= pad;
  const nx = Math.ceil((x1 - x0 + pad) / px), nz = Math.ceil((z1 - z0 + pad) / px), data = new Float32Array(nx * nz).fill(REACH * REACH);
  const inside = new Uint8Array(nx * nz);
  const span = (lo: number, hi: number, o: number, m: number) => [Math.max(0, Math.floor((lo - o) / px)), Math.min(m - 1, Math.floor((hi - o) / px))];
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2], ax = X(a), az = Z(a), bx = X(b) - ax, bz = Z(b) - az, cx = X(c) - ax, cz = Z(c) - az, det = bx * cz - bz * cx;
    if (Math.abs(det) < 1e-9) continue;
    const [i0, i1] = span(ax + Math.min(0, bx, cx), ax + Math.max(0, bx, cx), x0, nx), [j0, j1] = span(az + Math.min(0, bz, cz), az + Math.max(0, bz, cz), z0, nz);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const qx = x0 + (i + 0.5) * px - ax, qz = z0 + (j + 0.5) * px - az, w1 = (qx * cz - qz * cx) / det, w2 = (bx * qz - bz * qx) / det;
      if (w1 >= -1e-4 && w2 >= -1e-4 && w1 + w2 <= 1 + 1e-4) inside[j * nx + i] = 1;
    }
  }
  for (const [ax, az, ex, ez] of rim) {
    const inv = 1 / (ex * ex + ez * ez || 1);
    const [i0, i1] = span(Math.min(ax, ax + ex) - REACH, Math.max(ax, ax + ex) + REACH, x0, nx), [j0, j1] = span(Math.min(az, az + ez) - REACH, Math.max(az, az + ez) + REACH, z0, nz);
    for (let j = j0; j <= j1; j++) {
      const qz = z0 + (j + 0.5) * px - az;
      for (let i = i0; i <= i1; i++) {
        const qx = x0 + (i + 0.5) * px - ax, t = Math.min(1, Math.max(0, (qx * ex + qz * ez) * inv)), u = qx - ex * t, v = qz - ez * t, e = u * u + v * v, k = j * nx + i;
        if (e < data[k]) data[k] = e;
      }
    }
  }
  for (let k = 0; k < data.length; k++) data[k] = Math.sqrt(data[k]) * (inside[k] ? 1 : -1);
  const set = lampsAlong(rim, (x, z) => inside[Math.floor((z - z0) / px) * nx + Math.floor((x - x0) / px)] === 1);
  const lamps = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = x0 + (i + 0.5) * px, z = z0 + (j + 0.5) * px;
    let e = 0;
    for (const [lx, lz, ux, uz] of set) {
      const dx = x - lx, dz = z - lz, ahead = dx * ux + dz * uz, side = dz * ux - dx * uz;
      e += Math.exp(-Math.hypot(Math.max(ahead, 0) * 0.7 + Math.max(-ahead, 0) * 2, side * 1.2) / 3);
    }
    lamps[j * nx + i] = 1 - Math.exp(-e * 1.6);
  }
  return { x0, z0, w: nx * px, d: nz * px, nx, nz, data, lamps, jac, axis, mid, half };
}
