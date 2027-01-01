import * as THREE from 'three/webgpu';
import type { FxEmitter, FxService } from '../../../fx/api.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { even, Underglow } from './underglow.ts';

export class Style {
  private v: Vehicle;
  private glow?: Underglow;
  private cycle: boolean;
  private smoke: FxEmitter[] = [];
  private puff = 0;

  constructor(v: Vehicle, glow: string | undefined, smoke: string | undefined, fx?: FxService) {
    this.v = v; this.cycle = glow === 'cycle';
    if (glow) {
      this.glow = new Underglow(v);
      even(this.glow.hue.value.set(this.cycle ? 0xff0000 : glow));
    }
    if (smoke && fx) for (const s of [-1, 1]) {
      const at = new THREE.Vector3();
      const e = fx.emit('dust', () => at.set(s * (v.size.x / 2 - 0.2), 0.3, v.size.z * 0.3).applyQuaternion(v.object.quaternion).add(v.object.position), { color: smoke, rate: 40, scale: 0.9, radius: 0.35 });
      e.strength = 0;
      this.smoke.push(e);
    }
  }

  update(dt: number, t: number, night: number, show = false) {
    const h = this.v.handling;
    if (this.glow) {
      this.glow.mesh.visible = !h?.airborne && this.v.health > 0;
      if (this.cycle) even(this.glow.hue.value.setHSL((t * 0.12) % 1, 1, 0.5));
      this.glow.update(night);
    }
    if (!this.smoke.length) return;
    const on = show ? 0.6 : this.v.driver === 'player' ? Math.max(h?.drift ?? 0, (h?.wheelspin ?? 0) * 0.6) : 0;
    this.puff += (on - this.puff) * Math.min(1, dt * 8);
    for (const e of this.smoke) e.strength = this.puff < 0.05 ? 0 : this.puff;
  }

  remove() {
    for (const e of this.smoke) e.stop();
    this.smoke = [];
    this.glow?.remove();
    this.glow = undefined;
  }
}
