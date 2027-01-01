import type { Events } from '../../../core/events.ts';
import type { Vehicle, Weighed } from '../api.ts';
import { severityOf, veryHard, type Hit } from './rules.ts';

export class Verdict {
  private car: Vehicle | null = null;
  private told: Weighed | null = null;

  constructor(events?: Events) {
    events?.on('vehicle:crash', (e) => {
      if (this.told && e.vehicle === this.car) e.weighed = this.told;
      this.car = this.told = null;
    });
  }

  private cost = 0;
  harder = false;

  watch<C extends Vehicle>(hurt: (v: C, loss: number) => void) {
    return (v: C, loss: number) => {
      const was = v.health;
      hurt(v, loss);
      const took = was - v.health;
      if (this.told && v === this.car) this.told.severity = severityOf(took > 0 && v.health <= 0 ? Math.max(took, this.cost) : took);
    };
  }

  set(car: Vehicle, hit: Hit, fresh: boolean, cost: number, jolt: number, nx: number, nz: number) {
    this.car = car; this.cost = cost;
    this.told = { severity: 0, ejects: fresh && cost > 0 && veryHard(hit), jolt, nx, nz };
    if (this.harder) this.told.harder = true;
    this.harder = false;
  }

  throwing(car: Vehicle) { return this.car === car && !!this.told?.ejects; }
}
