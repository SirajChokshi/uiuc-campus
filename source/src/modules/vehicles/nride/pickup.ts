import { wrapAngle, yawFromDir } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Character } from '../../characters/api.ts';
import { smooth } from '../twowheel/model.ts';

interface Fallen { over: number; done: boolean; yaw: number; readonly gap: number; readonly pos: V3 }

export class Pickup {
  private t = -1;
  private span = 0.4;
  private arrived = false;

  step(f: Fallen, bike: V3, who: Character | null, back: boolean, dt: number, hurry: boolean) {
    if (this.t < 0) {
      f.over = 1;
      if (!back || (!f.done && f.gap > 1.3)) return;
      if (f.done && f.gap > 2) { this.t = this.span = 0; return; }
      this.t = 0; this.span = hurry ? 0.28 : 0.4;
      who?.oneShot?.('pick_up', { seconds: this.span + 0.1 });
    }
    if (!this.span) return;
    this.t += dt;
    f.over = 1 - smooth(0.25, 1, this.t / this.span);
    if (f.done || this.arrived) {
      if (!this.arrived) { this.arrived = true; who?.play('idle'); }
      f.yaw = wrapAngle(f.yaw + wrapAngle(yawFromDir(bike.x - f.pos.x, bike.z - f.pos.z) - f.yaw) * Math.min(1, dt * 14));
      f.done = this.t >= this.span;
    }
  }
}
