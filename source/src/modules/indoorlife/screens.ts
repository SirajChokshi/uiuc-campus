import * as THREE from 'three/webgpu';
import type { XZ } from '../../core/data.ts';

const SCREEN = /emissive_screen|laptop|monitor|keyboard|computer/;
const NEAR = 0.2, FAR = 0.9, SIDE = 0.45, LOW = 0.01, HIGH = 0.35;
const WIDE = 0.15, OFF = 0.05;

interface Seat { at: XZ; yaw: number; top: number }

export function screensBefore(root: THREE.Object3D, seats: readonly Seat[]): boolean[] {
  const lo = seats.map(() => Infinity), hi = seats.map(() => -Infinity);
  if (!seats.length) return [];
  const sin = seats.map((s) => Math.sin(s.yaw)), cos = seats.map((s) => Math.cos(s.yaw));
  const p = new THREE.Vector3(), m = new THREE.Matrix4(), n = new THREE.Matrix4(), box = new THREE.Box3();
  root.updateWorldMatrix(true, true);
  root.traverse((o) => {
    const mesh = o as THREE.InstancedMesh, G = mesh.geometry, P = G?.attributes?.position as THREE.BufferAttribute | undefined;
    if (!mesh.isMesh || !P?.array?.length) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    if (!mats.some((q) => q && (SCREEN.test(q.name) || q.userData.role === 'screen')) && !SCREEN.test(mesh.name)) return;
    if (!G.boundingBox) G.computeBoundingBox();
    for (let k = 0; k < (mesh.isInstancedMesh ? mesh.count : 1); k++) {
      if (mesh.isInstancedMesh) { mesh.getMatrixAt(k, n); m.multiplyMatrices(mesh.matrixWorld, n); } else m.copy(mesh.matrixWorld);
      box.copy(G.boundingBox!).applyMatrix4(m);
      const near = seats.flatMap((s, i) => (s.at[0] > box.min.x - FAR && s.at[0] < box.max.x + FAR && s.at[1] > box.min.z - FAR && s.at[1] < box.max.z + FAR && box.max.y > s.top + LOW && box.min.y < s.top + HIGH ? [i] : []));
      if (!near.length) continue;
      for (let v = 0; v < P.count; v++) {
        p.fromBufferAttribute(P, v).applyMatrix4(m);
        for (const i of near) {
          const s = seats[i], up = p.y - s.top;
          if (up < LOW || up > HIGH) continue;
          const dx = p.x - s.at[0], dz = p.z - s.at[1], f = -dx * sin[i] - dz * cos[i], r = dx * cos[i] - dz * sin[i];
          if (f < NEAR || f > FAR || Math.abs(r) > SIDE) continue;
          lo[i] = Math.min(lo[i], r); hi[i] = Math.max(hi[i], r);
        }
      }
    }
  });
  return seats.map((_, i) => hi[i] - lo[i] >= WIDE && lo[i] <= OFF && hi[i] >= -OFF);
}
