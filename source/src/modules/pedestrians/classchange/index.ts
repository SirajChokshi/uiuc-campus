import type { Sim } from '../sim.ts';
import { Doorways } from './doorways.ts';
import { Surge } from './surge.ts';

export class ClassChange {
  readonly doors: Doorways;
  readonly surge: Surge;
  constructor(sim: Sim, ground: (x: number, z: number) => number) {
    this.doors = new Doorways(sim, ground);
    this.surge = new Surge(sim.crowd, this.doors);
  }
  reset() { this.doors.through.reset(); this.surge.reset(); }
}
