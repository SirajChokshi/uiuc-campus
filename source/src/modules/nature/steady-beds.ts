
import type { Plant } from './layout.ts';

const STEP = 10, EVERY = 1, AGAIN = 4;

export class EarlyBeds {
  private round: { p: Plant; d: number }[] = [];
  private at = 0;
  private x = 1e9; private z = 1e9;
  private since = 0;
  private left = 0;
  private owed: Plant[] = [];
  private reach: number;
  private near: (x: number, z: number, r: number) => Plant[] | null;
  private hits: (bed: Plant) => boolean;

  constructor(reach: number, near: (x: number, z: number, r: number) => Plant[] | null, hits: (bed: Plant) => boolean) {
    this.reach = reach; this.near = near; this.hits = hits;
  }

  update(dt: number, x: number, z: number, ms: number) {
    this.since += dt;
    const moved = Math.hypot(x - this.x, z - this.z), all = !Number.isFinite(ms), idle = this.at >= this.round.length;
    const due = moved > 60 || (idle && (moved > STEP || (!all && this.left > 0 && this.since > EVERY))), list = due ? this.near(x, z, this.reach) : null;
    if (list) {
      this.left = moved > STEP ? AGAIN : this.left - 1;
      this.x = x; this.z = z; this.since = 0; this.at = 0; this.round = [];
      for (const p of list) if (p.bed) this.round.push({ p, d: Math.hypot(p.x - x, p.z - z) });
      if (!all) this.round.sort((a, b) => a.d - b.d);
    }
    const end = performance.now() + ms;
    while (this.at < this.round.length) {
      const { p } = this.round[this.at++];
      if (!p.hidden && this.hits(p.bed!)) { p.hidden = p.bed!.hidden = true; this.owed.push(p.bed!); }
      if (!all && (this.at & 7) === 0 && performance.now() > end) break;
    }
    return this.owed.length > 0 && this.at >= this.round.length;
  }

  take() { return this.owed.splice(0); }
}
