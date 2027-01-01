import { Box3, Vector3, type Object3D } from 'three/webgpu';
import type { ActivityInfo } from '../../api.ts';
import type { RealService, Thing } from '../api.ts';
import { thingFor } from './rules.ts';

const RESTORE = 12;

interface Placed { o: Object3D; grow?: number; go?: unknown; from?: unknown }

export class Prop {
  thing: Thing | null = null;
  private real: RealService;
  private p: Placed;
  private kind: string;
  private loose: boolean;
  private activity: ActivityInfo | null;
  private done = false;

  constructor(real: RealService, p: Placed, kind: string, loose = false) {
    this.real = real; this.p = p; this.kind = kind; this.loose = loose; this.activity = real.activity();
    if (loose) this.enrol();
  }

  private enrol() {
    const o = this.p.o, t = thingFor(this.kind, this.loose);
    const yaw = o.rotation.y;
    let size;
    if (t.kind !== 'exempt') {
      o.rotation.y = 0; o.updateMatrixWorld(true);
      const b = new Box3().setFromObject(o).getSize(new Vector3());
      o.rotation.y = yaw; o.updateMatrixWorld(true);
      size = { x: b.x, y: b.y, z: b.z };
    }
    this.thing = this.real.thing(o, {
      ...t, source: 'story', activity: this.activity, size,
      restore: t.kind === 'gear' ? RESTORE : undefined,
      judge: t.kind === 'exempt' ? () => true : (e) => !e.byPlayer,
    });
  }

  tick() {
    const p = this.p, o = p.o;
    if (this.done) return false;
    if (p.go || !o.parent?.parent) { this.drop(); return false; }
    if (this.loose) return true;
    if (p.grow !== undefined || p.from) return true;
    if (!o.visible) { this.thing?.remove(); this.thing = null; return true; }
    if (!this.thing) this.enrol();
    return true;
  }
  rehome() {
    if (this.done || !this.thing) return;
    this.thing.remove(); this.p.o.rotation.x = this.p.o.rotation.z = 0; this.enrol();
  }
  drop() { this.done = true; this.thing?.remove(); this.thing = null; }
}
