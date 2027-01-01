import type * as THREE from 'three/webgpu';

export function crossesStrip(pos: ArrayLike<number>, idx: ArrayLike<number>, stride: number,
  ox: number, oz: number, dx: number, dz: number, from: number, to: number, lo: number, hi: number) {
  const W = 0.22, mid = (from + to) / 2;
  const r = to - from + 1, mx = ox + dx * mid, mz = oz + dz * mid;
  const U = [0, 0, 0], V = [0, 0, 0], Y = [0, 0, 0];
  for (let i = 0; i + 2 < idx.length; i += 3) {
    const a = idx[i] * stride, ay = pos[a + 1];
    const b = idx[i + 1] * stride, c = idx[i + 2] * stride, by = pos[b + 1], cy = pos[c + 1];
    if ((ay < lo && by < lo && cy < lo) || (ay > hi && by > hi && cy > hi)) continue;
    const ax = pos[a] - mx, bx = pos[b] - mx, cx = pos[c] - mx;
    if ((ax > r && bx > r && cx > r) || (ax < -r && bx < -r && cx < -r)) continue;
    const az = pos[a + 2] - mz, bz = pos[b + 2] - mz, cz = pos[c + 2] - mz;
    if ((az > r && bz > r && cz > r) || (az < -r && bz < -r && cz < -r)) continue;
    U[0] = ax * dx + az * dz + mid; V[0] = az * dx - ax * dz; Y[0] = ay;
    U[1] = bx * dx + bz * dz + mid; V[1] = bz * dx - bx * dz; Y[1] = by;
    U[2] = cx * dx + cz * dz + mid; V[2] = cz * dx - cx * dz; Y[2] = cy;
    for (let k = 0; k < 3; k++) {
      const n = (k + 1) % 3;
      if (Math.abs(V[k]) < W && U[k] > from && U[k] < to && Y[k] > lo && Y[k] < hi) return true;
      if ((V[k] < 0) !== (V[n] < 0)) {
        const t = V[k] / (V[k] - V[n]), u = U[k] + (U[n] - U[k]) * t, y = Y[k] + (Y[n] - Y[k]) * t;
        if (u > from && u < to && y > lo && y < hi) return true;
      }
    }
  }
  return false;
}

export function drawnAcross(scene: THREE.Object3D, key: string, x: number, z: number, dx: number, dz: number, from: number, to: number, lo: number, hi: number) {
  const root = scene.getObjectByName(`landmark:${key}`);
  if (!root?.visible) return false;
  root.updateWorldMatrix(true, true);
  let hit = false;
  root.traverseVisible((o) => {
    const m = o as THREE.Mesh;
    if (hit || !m.isMesh || m.name) return;
    const p = m.geometry.attributes.position as THREE.BufferAttribute | undefined, idx = m.geometry.index;
    if (!p?.array || !idx || p.normalized || p.itemSize !== 3) return;
    const e = m.matrixWorld.elements;
    if (Math.abs(e[0] - 1) > 1e-3 || Math.abs(e[10] - 1) > 1e-3) return;
    hit = crossesStrip(p.array, idx.array, 3, x - e[12], z - e[14], dx, dz, from, to, lo - e[13], hi - e[13]);
  });
  return hit;
}
