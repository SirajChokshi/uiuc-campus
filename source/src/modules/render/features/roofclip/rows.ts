import * as THREE from 'three/webgpu';
import { lampPower, type Lamp } from '../../lamps.ts';
import { T, saturate, type N } from '../../tsl.ts';
import { OPEN, type Row } from './cover.ts';

const DOOR_POWER = lampPower(0.8, 9), DOOR_COLOR = new THREE.Color(0xffc890);

export const isDoorLamp = (l: Lamp) => l.range === 9 && !l.indoors && Math.abs(l.power - DOOR_POWER) < 1e-6 && l.color.equals(DOOR_COLOR);

export class CoverRows {
  private base = -1;
  private rows: THREE.Vector4[];
  private table: THREE.Vector4[];
  private slots: readonly { lamp: Lamp | null }[];

  constructor(slots: readonly { lamp: Lamp | null }[], table: THREE.Vector4[]) {
    this.slots = slots; this.table = table;
    this.rows = Array.from({ length: slots.length + 1 }, () => new THREE.Vector4(0, 0, 0, 1));
  }

  attach() {
    if (this.base >= 0) return;
    this.base = this.table.length;
    this.table.push(...this.rows);
  }

  shade(table: N, i: N, v: N, w: N): N {
    this.attach();
    const r = table.element(T.min(i, T.int(this.rows.length - 1)).add(T.int(this.base))).toVar();
    return w.mul(saturate(T.dot(v, r.xyz).add(r.w)));
  }

  fill(cam: THREE.Camera, cover: (l: Lamp) => Row | null) {
    this.attach();
    const m = cam.matrixWorldInverse.elements;
    let i = 0;
    for (const s of this.slots) {
      if (!s.lamp) continue;
      const [b, k] = (this.table[i].w > 0 ? null : cover(s.lamp)) ?? OPEN;
      this.rows[i++].set(m[4] * k, m[5] * k, m[6] * k, b);
    }
  }
}
