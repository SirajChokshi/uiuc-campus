import * as THREE from 'three/webgpu';
import type { Polygon } from '../../../core/data.ts';
import { boundsOf, inPolygon } from '../../../core/geo.ts';
import type { EstateSpec } from '../estate.ts';

type Stair = Pick<EstateSpec['stairs'][number], 'from' | 'to' | 'rect'>;
type Plan = { stairs: readonly Stair[]; rooms: readonly Pick<EstateSpec['rooms'][number], 'kind' | 'level' | 'poly'>[] };
type Rect = readonly number[];
type Held = { well: Well; hidden: THREE.Object3D[]; casters: THREE.Object3D[] };
interface Well { lo: number; hi: number; rects: Rect[]; rooms: Map<number, Rect[]> }

const AROUND = 1.5;
const DOOR = 1;

const grow = (r: Rect, d: number): Rect => [r[0] - d, r[1] - d, r[2] + d, r[3] + d];
const within = (r: Rect, x: number, z: number) => x >= r[0] && z >= r[1] && x <= r[2] && z <= r[3];
const overlap = (a: Rect, b: Rect) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
const boxOf = (p: Polygon): Rect => { const b = boundsOf(p[0]); return [b.minX, b.minZ, b.maxX, b.maxZ]; };

export function stairwells({ stairs, rooms }: Plan): Well[] {
  const wells: Well[] = [];
  for (const s of [...stairs].sort((a, b) => Math.min(a.from, a.to) - Math.min(b.from, b.to))) {
    const lo = Math.min(s.from, s.to), hi = Math.max(s.from, s.to), w = wells.find((q) => q.hi === lo && overlap(q.rects[q.rects.length - 1], s.rect));
    if (w) { w.hi = hi; w.rects.push(s.rect); } else wells.push({ lo, hi, rects: [s.rect], rooms: new Map() });
  }
  const tall = wells.filter((w) => w.hi - w.lo > 1);
  for (const w of tall) for (let l = w.lo; l <= w.hi; l++) {
    const own = rooms.filter((r) => r.level === l && /stair/i.test(r.kind) && w.rects.some((q) => inPolygon(r.poly, (q[0] + q[2]) / 2, (q[1] + q[3]) / 2)));
    w.rooms.set(l, own.length ? own.map((r) => grow(boxOf(r.poly), DOOR)) : w.rects.map((q) => grow(q, AROUND)));
  }
  return tall;
}

function reaches(m: THREE.Mesh, rects: readonly Rect[], toModel: THREE.Matrix4) {
  const P = m.geometry.attributes.position, M = toModel.clone().multiply(m.matrixWorld), v = new THREE.Vector3();
  if ((m as THREE.InstancedMesh).isInstancedMesh || !P || !((P as THREE.BufferAttribute).array ?? (P as THREE.InterleavedBufferAttribute).data?.array)) return true;
  if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
  const b = m.geometry.boundingBox!.clone().applyMatrix4(M);
  if (!rects.some((r) => overlap(r, [b.min.x, b.min.z, b.max.x, b.max.z]))) return false;
  for (let i = 0; i < P.count; i++) {
    v.fromBufferAttribute(P, i).applyMatrix4(M);
    for (const r of rects) if (within(r, v.x, v.z)) return true;
  }
  return false;
}

const restore = (h: Held) => { for (const m of h.hidden) m.visible = true; for (const m of h.casters) m.castShadow = true; };

export class StairwellView {
  private wells: Well[];
  private off = new Map<THREE.Object3D, Held>();
  private spare = new WeakMap<THREE.Object3D, Map<Well, THREE.Object3D[]>>();
  constructor(plan: Plan) { this.wells = stairwells(plan); }

  show(levels: readonly { s: { level: number }; o: THREE.Object3D }[], cur: number | undefined, model: THREE.Object3D, at: () => readonly number[]) {
    if (!this.wells.length) return;
    if (!levels.length && this.off.size) { this.off.forEach(restore); this.off.clear(); }
    const p = cur === undefined ? null : at(), well = p ? this.wells.find((w) => w.rooms.get(cur!)?.some((r) => within(r, p[0], p[2]))) : undefined;
    for (const { s, o } of levels) {
      const far = well && Math.abs(s.level - cur!) > 1 && s.level >= well.lo && s.level <= well.hi ? well : undefined;
      if (far) o.visible = true;
      const was = this.off.get(o);
      if (was?.well === far) continue;
      if (was) { restore(was); this.off.delete(o); }
      if (!far) continue;
      const hidden = this.outside(o, far, model).filter((m) => m.visible);
      for (const m of hidden) m.visible = false;
      const casters: THREE.Object3D[] = [];
      o.traverse((m) => { if (m.castShadow) { m.castShadow = false; casters.push(m); } });
      this.off.set(o, { well: far, hidden, casters });
    }
  }

  private outside(o: THREE.Object3D, well: Well, model: THREE.Object3D) {
    let known = this.spare.get(o);
    if (!known) this.spare.set(o, (known = new Map()));
    let list = known.get(well);
    if (!list) {
      const found: THREE.Object3D[] = (list = []), rects = [...new Set([...well.rooms.values()].flat())];
      model.updateWorldMatrix(true, false); o.updateWorldMatrix(true, true);
      const toModel = model.matrixWorld.clone().invert();
      for (const c of o.children) if (/_furniture$/.test(c.name)) c.traverse((n) => { if ((n as THREE.Mesh).isMesh && !reaches(n as THREE.Mesh, rects, toModel)) found.push(n); });
      known.set(well, list);
    }
    return list;
  }
}
