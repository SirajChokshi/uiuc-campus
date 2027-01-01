import type { V3 } from '../../../../core/physics.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import type { Plume } from '../../ngarage/exhaust.ts';
import type { FirePatch, FireService } from '../api.ts';
import { DriveSource, clamp01, place, realFires } from './source.ts';

const LINGER = 5.5;

export class ExhaustSmoke {
  private src: DriveSource;
  private patch: FirePatch;
  private out: V3 = { x: 0, y: 0.2, z: 1 };
  private v: Vehicle;
  private pipe: V3;
  private size = 0;
  private due = 1;

  constructor(v: Vehicle, pipe: V3) {
    this.v = v; this.pipe = pipe;
    const roof = pipe.y > 2;
    if (roof) { this.out.y = 1; this.out.z = 0.3; }
    this.patch = { at: { x: pipe.x, y: pipe.y, z: pipe.z + (roof ? 0 : 0.2) }, width: 0.15, length: 0.15, shape: 'point', out: this.out };
    this.src = new DriveSource('exhaust', {
      fuel: 'vehicle', pose: (p) => place(p, this.v.position.x, this.v.position.y, this.v.position.z, this.v.yaw),
    }, [this.patch]);
    this.src.spec.velocity = this.src.vel;
  }

  run(s: FireService, p: Plume, share: number, push: number, vx: number, vz: number, mine: boolean, dt: number) {
    const k = share > 0 && p.rate > 0 ? 0.8 * clamp01((p.rate / 11) * (p.alpha / 0.2)) * share : 0;
    if (s.of(this.v) || (!mine && realFires(s) >= 3)) { this.src.end(); return; }
    if (k <= 0.005) { this.src.rest(dt); return; }
    const src = this.src;
    src.smoke = 0.12 + k; src.each[0] = 1;
    const speed = Math.hypot(vx, vz);
    if (speed > 0.5) {
      const laid = (speed / 0.3) * Math.min(1, 0.6 + src.smoke * 0.6) + 8 * Math.sqrt(src.smoke);
      this.due = Math.min(1, this.due + (p.rate * share) / laid);
      if (this.due >= 1) this.due = 0; else src.smoke = 0;
    } else this.due = 1;
    src.soot = p.soot ? 0.65 : 0;
    src.spec.linger = Math.max(0.3, p.life / LINGER);
    src.spec.floor = this.v.position.y;
    src.spec.ceiling = this.v.position.y + this.pipe.y + 0.9;
    src.vel.x = vx; src.vel.z = vz;
    if (this.pipe.y <= 2) this.out.y = 0.15 / (0.6 + push * 1.2);
    if (Math.abs(p.size - this.size) > 0.08) {
      this.size = p.size;
      this.patch.width = this.patch.length = 0.06 + p.size * 0.25;
      src.fire?.reshape(src.patches);
    }
    src.hold(s, mine);
  }

  rest(dt: number) { this.src.rest(dt); }
  end() { this.src.end(); }
}
