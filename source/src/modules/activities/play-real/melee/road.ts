import type { Object3D } from 'three/webgpu';
import type { V3 } from '../../../../core/physics.ts';
import type { Anim } from '../../../characters/api.ts';
import type { RideState, Vehicle } from '../../../vehicles/api.ts';
import type { Role } from '../api.ts';
import { fairHit } from '../cast/road.ts';
import { MET } from '../traffic/rules.ts';

const RIDING = new Set<string>(['drive', 'ride', 'ride_stand', 'car_enter', 'car_exit']);
const aboard = (o: Object3D | null, v: Vehicle) => { for (; o; o = o.parent) if (o === v.object) return true; return false; };

export const roadForce = (speed: number, knock: boolean) => (knock ? Math.min(1, 0.4 + Math.max(0, speed - 4.5) / 25) : Math.min(0.1, speed / 50));

export class Watch {
  vx = 0; vz = 0;
  private x = NaN; private z = NaN; private t = -1e9;
  private rode = -1e9;
  private away = true;
  private met = -1e9;

  see(now: number, at: V3, anim: Anim | undefined, shown: boolean, o: Object3D, v: Vehicle) {
    const near = Math.hypot(at.x - v.position.x, at.z - v.position.z) < (v.size?.z || 4.5) / 2 + 4;
    if ((anim && RIDING.has(anim)) || aboard(o.parent, v) || (near && (!shown || this.away))) this.rode = now;
    this.away = !shown;
    const dt = now - this.t;
    if (dt < 0.05) return;
    if (dt < 1) {
      const dx = (at.x - this.x) / dt, dz = (at.z - this.z) / dt, k = Math.min(1, dt * 6);
      if (Math.hypot(dx, dz) < 15) { this.vx += (dx - this.vx) * k; this.vz += (dz - this.vz) * k; } else { this.vx = this.vz = 0; if (near) this.rode = now; }
    } else this.vx = this.vz = 0;
    const pace = Math.hypot(this.vx, this.vz), ox = at.x - v.position.x, oz = at.z - v.position.z, d = Math.hypot(ox, oz) || 1;
    if (pace > 0.5 && d < 15 && -(this.vx * ox + this.vz * oz) / (pace * d) > 0.6) this.met = now + MET;
    this.x = at.x; this.z = at.z; this.t = now;
  }
  skip() { this.t = -1e9; this.vx = this.vz = 0; this.away = false; }

  fair(now: number, at: V3, role: Role, v: Vehicle, speed: number, moved: boolean, ride: Readonly<RideState> | null = null) {
    if (moved) return fairHit({ at, doing: 'go', goal: null, sinceRide: 99, foe: role === 'foe', ride }, v, speed);
    return fairHit({
      at, doing: v.cabin?.boarding?.length ? 'board' : Math.hypot(this.vx, this.vz) > 0.5 ? 'walk' : 'idle', goal: null, sinceRide: now - this.rode,
      vx: this.vx, vz: this.vz, close: role === 'ally' || now < this.met, foe: role === 'foe', ride,
    }, v, speed);
  }
}
