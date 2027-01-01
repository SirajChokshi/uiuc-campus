import type { Vehicle } from '../../../vehicles/api.ts';
import { dropPointer, pointer } from '../../packs/jobs/props.ts';
import { clamp, ease, toward } from '../../packs/jobs/rules.ts';
import type { Shift } from '../../packs/jobs/shift.ts';

export class Arrow {
  private m: ReturnType<typeof pointer> | null = null;
  private k = 0;
  private sh: Shift<unknown>; private v: Vehicle; private color: string;
  constructor(sh: Shift<unknown>, v: Vehicle, color: string) { this.sh = sh; this.v = v; this.color = color; }

  draw(on: boolean, picked: boolean) {
    this.k = toward(this.k, on ? 1 : 0, this.sh.dt * (on ? 2 : 3));
    if (this.k <= 0) { this.drop(); return; }
    if (!this.m) { this.m = pointer(this.color); this.sh.root.add(this.m); }
    const p = this.v.position, me = this.sh.s.here, now = this.sh.s.ctx.time;
    const k = clamp(Math.hypot(me[0] - p.x, me[1] - p.z) / 30, 1.2, 4.5) * (picked ? 1.25 : 1);
    this.m.position.set(p.x, p.y + this.v.size.y + 1.8 + (k - 1) * 1.2 + Math.sin(now * 4) * 0.2, p.z);
    this.m.scale.setScalar(k * ease(this.k)); this.m.rotation.y = now * 2;
  }
  drop() { if (this.m) { dropPointer(this.m); this.m = null; } }
}
