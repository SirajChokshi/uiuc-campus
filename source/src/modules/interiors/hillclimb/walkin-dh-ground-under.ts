import * as THREE from 'three/webgpu';
import type { XZ } from '../../../core/data.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Prism } from '../carve.ts';
import { inPoly, inRect, overlaps } from '../geom.ts';
import type { Space } from './walkin-dh-ground-space.ts';

const BELOW = 0.08;
const LOOK = 3, PIT = 12;
const SOME = 0.5;

export interface Solid { v: ArrayLike<number>; i: ArrayLike<number>; boxes?: readonly { c: V3; s: V3; yaw: number }[] }
export interface Bed { room: Space; cut: Prism[]; beneath: Space[] }

export function floorsUnder(rooms: readonly Space[], S: Solid): number[] {
  const bins = rooms.map(() => new Map<number, number>());
  const add = (x: number, y: number, z: number, a: number) => {
    for (let k = 0; k < rooms.length; k++) {
      const r = rooms[k];
      if (y >= r.lo - 0.02 || y < r.lo - PIT || !inRect(r.box, x, z) || !inPoly(r.poly, x, z)) continue;
      const b = Math.floor(y * 10);
      bins[k].set(b, (bins[k].get(b) ?? 0) + a);
    }
  };
  const top = Math.max(...rooms.map((r) => r.lo)), bot = Math.min(...rooms.map((r) => r.lo)) - PIT, V = S.v, I = S.i;
  for (let o = 0; o + 2 < I.length; o += 3) {
    const a = I[o] * 3, b = I[o + 1] * 3, c = I[o + 2] * 3, y = (V[a + 1] + V[b + 1] + V[c + 1]) / 3;
    if (y >= top || y < bot) continue;
    const ux = V[b] - V[a], uy = V[b + 1] - V[a + 1], uz = V[b + 2] - V[a + 2], wx = V[c] - V[a], wy = V[c + 1] - V[a + 1], wz = V[c + 2] - V[a + 2];
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    if (Math.abs(ny) < 0.7 * Math.hypot(nx, ny, nz)) continue;
    add((V[a] + V[b] + V[c]) / 3, y, (V[a + 2] + V[b + 2] + V[c + 2]) / 3, Math.abs(ny) / 2);
  }
  for (const q of S.boxes ?? []) add(q.c.x, q.c.y + q.s.y / 2, q.c.z, q.s.x * q.s.z);
  return rooms.map((r, k) => {
    let low = r.lo, sum = 0;
    for (const [b, a] of [...bins[k]].sort((m, n) => m[0] - n[0])) if ((sum += a) >= SOME) { low = b / 10; break; }
    return low;
  });
}

export function sheetOf(beds: readonly Bed[], S: Solid | null): number[] {
  const use = beds.filter((b) => !b.beneath.some((q) => overlaps(q.box, b.room.box) && (q.poly[0].some((p) => inPoly(b.room.poly, ...p)) || b.room.poly[0].some((p) => inPoly(q.poly, ...p)))));
  if (!use.length) return [];
  const low = S ? floorsUnder(use.map((b) => b.room), S) : use.map((b) => b.room.lo);
  const out: number[] = [];
  use.forEach((b, k) => {
    if (low[k] < b.room.lo - LOOK) return;
    const y = low[k] - BELOW;
    for (const q of b.cut) for (let i = 1; i + 1 < q.ring.length; i++) {
      const [p, m, n]: XZ[] = [q.ring[0], q.ring[i], q.ring[i + 1]];
      out.push(p[0], y, p[1], n[0], y, n[1], m[0], y, m[1]);
    }
  });
  return out;
}

let mat: THREE.MeshBasicNodeMaterial | null = null;
export function sheet(tris: number[]): THREE.Mesh | null {
  if (!tris.length) return null;
  const [ox, oy, oz] = tris, P = new Float32Array(tris.length);
  for (let i = 0; i < tris.length; i += 3) { P[i] = tris[i] - ox; P[i + 1] = tris[i + 1] - oy; P[i + 2] = tris[i + 2] - oz; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.computeBoundingSphere();
  mat ??= Object.assign(new THREE.MeshBasicNodeMaterial({ color: 0x2a2622, side: THREE.DoubleSide, name: 'ground-under' }), { fog: false });
  mat.userData.weather = false;
  const m = new THREE.Mesh(g, mat);
  m.name = 'world:under'; m.position.set(ox, oy, oz); m.updateMatrixWorld(true);
  m.castShadow = m.receiveShadow = false; m.raycast = () => {}; m.userData.noOcclude = true;
  return m;
}
