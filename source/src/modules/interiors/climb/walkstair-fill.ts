import * as THREE from 'three/webgpu';
import { RAPIER, refreshQueries, type Physics } from '../../../core/physics.ts';
import { Mesher } from '../mesher.ts';
import type { Plan } from '../plan.ts';
import { walkFinish } from './walkstair-draw.ts';
import { lidOn } from './walkstair-lid.ts';
import { laidOn } from './walkstair-plan.ts';
import { beyond, type WalkStair } from './walkstair-spec.ts';
import { drawUnder, underBoxes, underStair } from './walkstair-under.ts';

export function authoredSoup(cols: readonly RAPIER.Collider[]) {
  const v: number[] = [], i: number[] = [];
  for (const c of cols) {
    if (!c.isValid() || c.shapeType() !== RAPIER.ShapeType.TriMesh) continue;
    const p = c.vertices(), q = c.indices(), o = c.translation(), base = v.length / 3;
    if (!p || !q) continue;
    for (let k = 0; k < p.length; k += 3) v.push(p[k] + o.x, p[k + 1] + o.y, p[k + 2] + o.z);
    for (let k = 0; k < q.length; k++) i.push(q[k] + base);
  }
  return { v, i };
}

export function fillUnder(ph: Physics, surf: { meshes(M: Mesher, into: THREE.Object3D): void }, l: { plan: Plan; y: number; built: { group: THREE.Group } }, stairs: WalkStair[], cols: readonly RAPIER.Collider[], id: string): () => void {
  const list = laidOn(l.plan).filter((q) => !q.w.up && stairs.some((w) => w.hop.id === q.w.id && Math.hypot(w.at[0] - q.w.at[0], w.at[1] - q.w.at[1]) < 0.01));
  if (!list.length) return () => {};
  const { v, i } = authoredSoup(cols), M = new Mesher(), made: RAPIER.Collider[] = [], f = walkFinish.get(l.plan) ?? { wall: 'wall_paint', wc: 0xe4e2dc };
  for (const q of list) {
    const [x, z] = beyond(q, q.w.landing / 2), roof = Math.min(l.plan.rooms[l.plan.roomAt(x, z)]?.h ?? l.plan.height, lidOn(l.plan.floor)?.clear ?? Infinity);
    const U = underStair({ at: q.w.at, n: q.w.n, y: l.y, width: q.w.width, well: q.w.well, rise: q.w.rise }, v, i, roof);
    for (const b of underBoxes(U)) {
      const [u, t] = beyond(q.w, b.a, b.s);
      made.push(ph.addBox({ x: u, y: l.y + b.h / 2, z: t }, { x: b.ls, y: b.h, z: b.la }, q.w.yaw, { kind: 'interior', id, ref: id }));
    }
    drawUnder(M, U, q.at, q.n, f.wall, f.wc);
  }
  const g = new THREE.Group();
  g.name = 'walk-under';
  surf.meshes(M, g);
  l.built.group.add(g);
  g.updateMatrixWorld(true);
  refreshQueries(ph);
  return () => {
    for (const c of made) ph.remove(c);
    g.removeFromParent();
    for (const m of g.children) (m as THREE.Mesh).geometry.dispose();
  };
}
