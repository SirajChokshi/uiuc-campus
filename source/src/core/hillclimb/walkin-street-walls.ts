import type * as THREE from 'three/webgpu';
import type { Culler } from '../culling.ts';
import { Enclosure } from '../enclosure.ts';

type Pipe = { occlusion?: Culler['occlusion'] } | undefined;
const pipeOf = (r: unknown) => (r as { drawingPipeline?: Pipe } | undefined)?.drawingPipeline?.occlusion;

export function viewWalls(r: unknown) {
  const O = pipeOf(r);
  return O?.active && O.enclosed?.occupied && O.enclosed.tris ? O : null;
}

export class Around {
  private of: Enclosure | null = null;
  private mine: Enclosure | null = null;

  at(r: unknown, e: THREE.Vector3): Enclosure | null {
    const E = pipeOf(r)?.enclosed, v = (E as unknown as { view?: Enclosure | null } | undefined)?.view;
    if (!E?.enabled || !v || !v.shell.tris || !E.steady(v)) return null;
    const b = v.shell.box;
    if (e.x < b[0] || e.x > b[3] || e.y < b[1] || e.y > b[4] || e.z < b[2] || e.z > b[5]) return null;
    if (v !== this.of) { this.of = v; this.mine = new Enclosure(v.shell); this.mine.face(null); }
    this.mine!.place(e.x, e.y, e.z);
    return this.mine;
  }
  clear() { this.of = this.mine = null; }
}
