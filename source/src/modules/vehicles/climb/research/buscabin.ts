import * as THREE from 'three';
import { STRIDE } from '../../compiled.ts';
import { L, RIG, SECTION } from '../../mesh.ts';

export const FILL = 0.45;

export interface Cabin { x: number; floor: number; roof: number; front: number; back: number; lamp: number; strip: number; sill: number; head: number;   wheels: number[]; r: number }

const OUTSIDE = /^(livery|paint|decal|wrap|far)/;

export function cabinOf(scene: THREE.Object3D): Cabin | null {
  scene.updateMatrixWorld(true);
  const glass = new THREE.Box3(), strips = new THREE.Box3(), seats = new THREE.Box3(), b = new THREE.Box3(), p = new THREE.Vector3();
  const panes: THREE.Mesh[] = [], wheels: number[] = [];
  let r = 0;
  scene.traverse((o) => {
    if (o.name.startsWith('anchor_seat_')) seats.expandByPoint(o.getWorldPosition(p));
    if (o.name.startsWith('wheel_') && !o.parent?.name.startsWith('wheel_')) { o.getWorldPosition(p); wheels.push(p.z); r = Math.max(r, p.y); }
    const m = o as THREE.Mesh;
    if (!m.isMesh || Array.isArray(m.material)) return;
    const src = m.material as THREE.MeshStandardMaterial;
    const into = src.name === 'emissive_interior' ? strips : src.transparent && !src.map ? glass : null;
    if (!into) return;
    if (into === glass) panes.push(m);
    if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
    into.union(b.copy(m.geometry.boundingBox!).applyMatrix4(m.matrixWorld));
  });
  if (strips.isEmpty() || glass.isEmpty() || seats.isEmpty()) return null;
  const x = Math.max(-glass.min.x, glass.max.x);
  let sill = Infinity;
  for (const m of panes) {
    const P = m.geometry.attributes.position;
    for (let i = 0; i < P.count; i++) {
      p.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld);
      if (p.x < -x + 0.2 && p.y > seats.min.y) sill = Math.min(sill, p.y);
    }
  }
  return {
    x,
    floor: seats.min.y - 0.55,
    roof: strips.max.y + 0.12,
    lamp: strips.max.y,
    strip: Math.max(0.2, Math.max(-strips.min.x, strips.max.x)),
    front: Math.min(glass.min.z, strips.min.z),
    back: Math.max(glass.max.z, strips.max.z + 0.4, seats.max.z + 0.5),
    sill: Number.isFinite(sill) ? sill : glass.min.y,
    head: glass.max.y,
    wheels, r,
  };
}

export function lightCabin(c: Cabin, src: THREE.MeshStandardMaterial, v: Float32Array, first: number, n: number, opaque: boolean) {
  if (OUTSIDE.test(src.name)) return false;
  let lit = false;
  const end = first + n * STRIDE;
  if (opaque) {
    for (let o = first; o < end; o += STRIDE) {
      const y = v[o + 1], z = v[o + 2];
      if (v[o + 12] !== L.none || y < c.floor) continue;
      const h = Math.min(1, Math.max(0, (y - c.sill) / Math.max(0.3, c.head - c.sill)));
      const cab = Math.min(1, Math.max(0, (z - c.front - 0.3) / 1.5));
      v[o + 12] = -FILL * (0.35 + 0.65 * h) * (0.3 + 0.7 * cab);
      lit = true;
    }
    return lit;
  }
  if (src.transparent) return false;
  for (let o = first; o < end; o += STRIDE) {
    if (v[o + 12] !== L.none) continue;
    const code = v[o + 18] % SECTION;
    if (code === RIG.roll || code === RIG.steerRoll) continue;
    const x = v[o], y = v[o + 1], z = v[o + 2], ax = Math.abs(x);
    if (ax > c.x || y < c.floor || y > c.roof || z < c.front || z > c.back) continue;
    if (y < c.r * 2.4 && ax > c.x - 0.75 && c.wheels.some((w) => Math.abs(z - w) < c.r * 1.6)) continue;
    const nx = v[o + 3], ny = v[o + 4], nz = v[o + 5];
    if (ax > c.x - 0.12 && nx * Math.sign(x) > 0.3) continue;
    if ((z < c.front + 0.3 && nz < -0.3) || (z > c.back - 0.3 && nz > 0.3)) continue;
    if (y > c.lamp - 0.05 && ny > 0.3) continue;
    if (y < c.floor + 0.15 && ny < -0.3) continue;
    const dx = Math.abs(ax - c.strip), dy = c.lamp - y;
    const near = 1 / (1 + 0.3 * (dx * dx + dy * dy));
    const face = 0.6 + 0.4 * Math.max(0, ny) + 0.3 * Math.max(0, -ny) * near;
    v[o + 12] = FILL * Math.min(1, (0.4 + 0.6 * near) * face);
    lit = true;
  }
  return lit;
}
