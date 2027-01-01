import { Rig } from '../rig.ts';

const EASE = 0.2;

export class SetOff {
  private steered = false;
  private t = EASE;
  private from: Rig; private last: Rig;
  constructor(joints: ArrayLike<number>) { this.from = new Rig(joints); this.last = new Rig(joints); }

  keep(R: Rig) { if (this.steered) this.last.copy(R); }

  see(steered: boolean, cut: boolean, moving: boolean, walked: boolean) {
    if (this.steered && !steered && cut && moving && !walked) { this.from.copy(this.last); this.t = 0; }
    else if (!moving || steered) this.t = EASE;
    this.steered = steered;
  }

  apply(R: Rig, dt: number) {
    if (this.t >= EASE) return;
    const u = this.t / EASE;
    this.t += Math.max(dt, 0);
    R.blend(this.from, 1 - (0.4 * u + 0.6 * u * u * (3 - 2 * u))).fk();
  }
}
