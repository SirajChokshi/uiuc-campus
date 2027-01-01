
import * as THREE from 'three/webgpu';
import type { Steps } from '../hero-pace.ts';

interface Sitter { at: readonly [number, number]; y: number; yaw: number }

const PROBES: [number, number][] = [[0, 0], [0.1, 0], [-0.1, 0], [0, 0.1], [0, -0.1], [0.35, 0], [0.5, 0], [0.7, 0]];
const FROM = 0.3, TO = 1.36, SLACK = 0.005, CELL = 1, CHUNK = 6000;

interface Probe { x: number; z: number; y0: number; y1: number }

export function* nearSeats(root: THREE.Object3D, sitters: readonly Sitter[]): Steps<THREE.Object3D> {
  const out = new THREE.Group();
  if (!sitters.length) return out;
  const probes: Probe[] = [];
  let X0 = Infinity, X1 = -Infinity, Z0 = Infinity, Z1 = -Infinity, Y0 = Infinity, Y1 = -Infinity;
  for (const p of sitters) {
    const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
    for (const [f, r] of PROBES) {
      const q = { x: p.at[0] + fx * f - fz * r, z: p.at[1] + fz * f + fx * r, y0: p.y + FROM - SLACK, y1: p.y + TO + SLACK };
      probes.push(q);
      X0 = Math.min(X0, q.x - SLACK); X1 = Math.max(X1, q.x + SLACK); Z0 = Math.min(Z0, q.z - SLACK); Z1 = Math.max(Z1, q.z + SLACK); Y0 = Math.min(Y0, q.y0); Y1 = Math.max(Y1, q.y1);
    }
  }
  const W = Math.floor((X1 - X0) / CELL) + 1, D = Math.floor((Z1 - Z0) / CELL) + 1, grid: (Probe[] | undefined)[] = new Array(W * D);
  const ci = (x: number) => (x <= X0 ? 0 : x >= X1 ? W - 1 : Math.floor((x - X0) / CELL)), cj = (z: number) => (z <= Z0 ? 0 : z >= Z1 ? D - 1 : Math.floor((z - Z0) / CELL));
  for (const q of probes) for (let j = cj(q.z - SLACK); j <= cj(q.z + SLACK); j++) for (let i = ci(q.x - SLACK); i <= ci(q.x + SLACK); i++) (grid[j * W + i] ??= []).push(q);
  const S = W + 1, sum = new Int32Array(S * (D + 1));
  for (let j = 0; j < D; j++) for (let i = 0; i < W; i++) sum[(j + 1) * S + i + 1] = (grid[j * W + i] ? 1 : 0) + sum[j * S + i + 1] + sum[(j + 1) * S + i] - sum[j * S + i];
  const any = (i0: number, j0: number, i1: number, j1: number) => sum[(j1 + 1) * S + i1 + 1] - sum[j0 * S + i1 + 1] - sum[(j1 + 1) * S + i0] + sum[j0 * S + i0] > 0;
  const hit = (l: Probe[], x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => {
    for (let k = 0; k < l.length; k++) { const q = l[k]; if (q.x >= x0 - SLACK && q.x <= x1 + SLACK && q.z >= z0 - SLACK && q.z <= z1 + SLACK && y1 >= q.y0 && y0 <= q.y1) return true; }
    return false;
  };
  const meets = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => {
    if (x1 < X0 || x0 > X1 || z1 < Z0 || z0 > Z1) return false;
    const i0 = ci(x0), i1 = ci(x1), j0 = cj(z0), j1 = cj(z1);
    if (i0 === i1 && j0 === j1) { const l = grid[j0 * W + i0]; return !!l && hit(l, x0, x1, y0, y1, z0, z1); }
    if (!any(i0, j0, i1, j1)) return false;
    if ((i1 - i0 + 1) * (j1 - j0 + 1) > 16) return hit(probes, x0, x1, y0, y1, z0, z1);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const l = grid[j * W + i]; if (l && hit(l, x0, x1, y0, y1, z0, z1)) return true; }
    return false;
  };

  root.updateWorldMatrix(true, true);
  const meshes: THREE.InstancedMesh[] = [];
  root.traverse((o) => {
    const m = o as THREE.InstancedMesh, G = m.geometry;
    if (!m.isMesh || !G?.attributes?.position || (G as THREE.InstancedBufferGeometry).isInstancedBufferGeometry || (m as unknown as THREE.BatchedMesh).isBatchedMesh) return;
    const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.Material | undefined;
    if (!mat || mat.transparent || !mat.visible || !mat.colorWrite || mat.depthWrite === false || m.name === 'casters' || m.name === 'contact') return;
    meshes.push(m);
  });

  const scan = (raw: ArrayLike<number>, s: number, o: number, ix: ArrayLike<number> | null, e: number[], k: number, from: number, to: number, kept: number[]) => {
    const m0 = e[0] * k, m1 = e[1] * k, m2 = e[2] * k, m4 = e[4] * k, m5 = e[5] * k, m6 = e[6] * k, m8 = e[8] * k, m9 = e[9] * k, m10 = e[10] * k, tx = e[12], ty = e[13], tz = e[14];
    for (let t = from; t + 2 < to; t += 3) {
      const a = ix ? ix[t] : t, b = ix ? ix[t + 1] : t + 1, c = ix ? ix[t + 2] : t + 2, A = a * s + o, B = b * s + o, C = c * s + o;
      const u = raw[A], v = raw[A + 1], w = raw[A + 2], ay = m1 * u + m5 * v + m9 * w + ty;
      const u1 = raw[B], v1 = raw[B + 1], w1 = raw[B + 2], by = m1 * u1 + m5 * v1 + m9 * w1 + ty;
      const u2 = raw[C], v2 = raw[C + 1], w2 = raw[C + 2], cy = m1 * u2 + m5 * v2 + m9 * w2 + ty;
      if ((ay < Y0 && by < Y0 && cy < Y0) || (ay > Y1 && by > Y1 && cy > Y1)) continue;
      const ax = m0 * u + m4 * v + m8 * w + tx, bx = m0 * u1 + m4 * v1 + m8 * w1 + tx, cx = m0 * u2 + m4 * v2 + m8 * w2 + tx;
      const az = m2 * u + m6 * v + m10 * w + tz, bz = m2 * u1 + m6 * v1 + m10 * w1 + tz, cz = m2 * u2 + m6 * v2 + m10 * w2 + tz;
      const x0 = ax < bx ? (ax < cx ? ax : cx) : bx < cx ? bx : cx, x1 = ax > bx ? (ax > cx ? ax : cx) : bx > cx ? bx : cx;
      const z0 = az < bz ? (az < cz ? az : cz) : bz < cz ? bz : cz, z1 = az > bz ? (az > cz ? az : cz) : bz > cz ? bz : cz;
      const y0 = ay < by ? (ay < cy ? ay : cy) : by < cy ? by : cy, y1 = ay > by ? (ay > cy ? ay : cy) : by > cy ? by : cy;
      if (meets(x0, x1, y0, y1, z0, z1)) kept.push(a, b, c);
    }
  };

  let owed = 0;
  const mid = new THREE.Vector3(), N = new THREE.Matrix4(), M = new THREE.Matrix4();
  for (const m of meshes) {
    const G = m.geometry, P = G.attributes.position as THREE.InterleavedBufferAttribute;
    if (!G.boundingSphere) G.computeBoundingSphere();
    const B = G.boundingSphere!;
    for (let c = 0, copies = m.isInstancedMesh ? m.count : 1; c < copies; c++) {
      M.copy(m.matrixWorld);
      if (m.isInstancedMesh) { m.getMatrixAt(c, N); M.multiply(N); }
      const r = B.radius * M.getMaxScaleOnAxis() + SLACK;
      mid.copy(B.center).applyMatrix4(M);
      if (mid.y + r < Y0 || mid.y - r > Y1 || !meets(mid.x - r, mid.x + r, mid.y - r, mid.y + r, mid.z - r, mid.z + r)) continue;
      const raw = P.array, ix = G.index?.array ?? null;
      if (!raw?.length || (G.index && !ix?.length)) continue;
      const s = P.isInterleavedBufferAttribute ? P.data.stride : P.itemSize, o = P.isInterleavedBufferAttribute ? P.offset : 0;
      const k = P.normalized ? THREE.MathUtils.denormalize(1, raw as Float32Array) : 1, count = ix ? ix.length : P.count, kept: number[] = [];
      for (let t = 0; t + 2 < count; t += CHUNK * 3) {
        const to = Math.min(count, t + CHUNK * 3);
        scan(raw, s, o, ix, M.elements, k, t, to, kept);
        if ((owed += (to - t) / 3) >= CHUNK) { owed = 0; yield; }
      }
      if (!kept.length) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', P); g.setIndex(new THREE.BufferAttribute(Uint32Array.from(kept), 1)); g.boundingSphere = B;
      const part = new THREE.Mesh(g, m.material);
      part.matrixAutoUpdate = false; part.matrix.copy(M);
      out.add(part);
    }
  }
  out.updateMatrixWorld(true);
  return out;
}
