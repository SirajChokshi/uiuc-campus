import { FarCover } from '../people-prof1/cover.ts';
import { outlook } from '../../../core/outlook.ts';
import type { Crowd } from '../../characters/api.ts';
import type { Feed, Rows } from '../../characters/hillclimb/walkA-feed.ts';
import type { Agent } from '../agent.ts';
import type { FarCrowd, FarView } from './walkA.ts';

interface Lend { take(a: Agent): number; give(a: Agent, id: number): void; free(): void }

export class FarBodies implements FarView {
  private F: FarCrowd; private crowd: Crowd; private feed: Feed<never>; private L: Lend; private R: Rows; private t = 0;
  static fits(crowd: Crowd | undefined) { return !!(crowd as (Crowd & { feed?: unknown }) | undefined)?.feed; }
  constructor(F: FarCrowd, crowd: Crowd, L: Lend) {
    this.F = F; this.crowd = crowd; this.L = L; this.feed = (crowd as Crowd & { feed: Feed<never> }).feed;
    this.R = { n: 0, list: F.list, id: new Int32Array(F.cap).fill(-1), x: F.x, y: F.y, z: F.z, gx: F.gx, gz: F.gz, until: F.until, clock: 0, yaw: F.yaw, v: F.v, mode: F.mode, dist: F.dist, pose: F.pose };
    this.feed.rows = this.R;
  }
  private cover = new FarCover();
  everyone(near: Set<Agent>, pass: (list: Iterable<Agent>) => void) { this.cover.pass(near, this.F, this.R.id, pass); }
  join(a: Agent, i: number) {
    if (outlook.thin || !a.view) return;
    const id = this.L.take(a);
    if (id < 0) return;
    this.R.id[i] = id; this.R.clock = this.F.clock; this.feed.take(i);
  }
  leave(a: Agent, i: number, gone: boolean) {
    const id = this.R.id[i];
    if (id < 0) return;
    if (gone) { this.crowd.remove(id); this.L.free(); } else { this.feed.give(i); this.L.give(a, id); }
    this.R.id[i] = -1;
  }
  update() {
    const F = this.F, R = this.R;
    R.n = F.n;
    if (outlook.thin) { for (let k = 0; k < F.n; k++) { const i = F.list[k]; if (R.id[i] >= 0) this.leave(F.who[i]!, i, true); } return; }
    R.clock = F.clock;
    if (++this.t % 3 === 0) for (let k = 0, made = 0; k < F.n && made < 12; k++) {
      const i = F.list[k];
      if (R.id[i] >= 0) continue;
      const id = this.L.take(F.who[i]!);
      if (id < 0) continue;
      R.id[i] = id; this.feed.take(i); made++;
    }
    this.feed.update();
  }
}
