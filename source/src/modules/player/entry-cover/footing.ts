import type { V3 } from '../../../core/physics.ts';
import type { Vehicle } from '../../vehicles/api.ts';

export type Footing = 'free' | 'wait' | 'lost';

const PATIENCE = 2.5;
const NEAR = 0.5;

interface Climb { from: V3; to: V3 }

function along({ from: a, to: b }: Climb, p: V3) {
  const dx = b.x - a.x, dz = b.z - a.z, l = dx * dx + dz * dz;
  const k = l > 1e-6 ? Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.z - a.z) * dz) / l)) : 0;
  return Math.hypot(p.x - a.x - dx * k, p.z - a.z - dz * k) < NEAR && Math.abs(p.y - b.y) < 2.5;
}

export class AwaitFooting {
  private car: Vehicle | null = null;
  private then: (() => void) | null = null;
  private footing: () => Footing = () => 'lost';
  private climb: Climb | null = null;
  private waited = 0;

  get active() { return !!this.then; }

  hold(car: Vehicle, then: () => void, footing: () => Footing, climb: Climb | null) {
    this.car = car; this.then = then; this.footing = footing; this.climb = climb; this.waited = 0;
  }

  drop() { this.car = this.then = this.climb = null; }

  placed(at: V3) {
    if (this.climb && along(this.climb, at)) this.climb = null;
    else this.drop();
  }

  tick(dt: number, on: (car: Vehicle, then: () => void) => void) {
    const { car, then } = this;
    if (!car || !then) return;
    const f = this.footing();
    this.waited += dt;
    if (f === 'lost' || Math.abs(car.speed) > 3) { this.drop(); return; }
    if (f === 'wait' && this.waited < PATIENCE) return;
    this.drop();
    on(car, then);
  }
}
