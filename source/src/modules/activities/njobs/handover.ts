import type { XZ } from '../../../core/data.ts';
import type { Actor } from '../../pedestrians/api.ts';
import { dist } from '../graph.ts';

export const GREET = 20;
export const ARM = 2.4;
export const TOSS = 4;
const GREET_PACE = 3.8, HURRY = 5, PATIENCE = 1.5;

const at = (a: Actor): XZ => [a.position.x, a.position.z];

export class Approach {
  private a: Actor; private pace: number; private goal?: XZ; private wait = 0;
  constructor(a: Actor, pace = GREET_PACE) { this.a = a; this.pace = pace; }
  hurry() { this.pace = HURRY; this.wait = 0; if (this.goal) void this.a.walkTo(this.goal, { speed: HURRY, run: true, within: 1.3 }); }
  tick(dt: number, p: XZ) {
    const me = at(this.a), gap = dist(me, p);
    if ((this.wait -= dt) > 0) return;
    if (gap < 1.8) { if (this.goal) { this.goal = undefined; this.a.stop(); } this.a.face(p); this.wait = 0.3; return; }
    if (this.goal) {
      const ux = (this.goal[0] - me[0]) / (dist(me, this.goal) || 1), uz = (this.goal[1] - me[1]) / (dist(me, this.goal) || 1);
      const ahead = (p[0] - me[0]) * ux + (p[1] - me[1]) * uz, off = Math.abs((p[1] - me[1]) * ux - (p[0] - me[0]) * uz);
      if (dist(this.goal, p) < 1.2 || (off < 1.2 + gap * 0.1 && ahead > 0 && ahead < dist(me, this.goal) + 1.5)) return;
    }
    this.goal = [p[0], p[1]]; this.wait = 0.35;
    void this.a.walkTo(this.goal, { speed: this.pace, run: true, within: 1.3 });
  }
}

interface Coming { a: Actor; go: Approach; left: number; then: (close: boolean) => void }

export class Handovers {
  private list: Coming[] = [];
  private here: () => XZ;
  constructor(here: () => XZ) { this.here = here; }

  meet(a: Actor, then: (close: boolean) => void, go = new Approach(a, HURRY)) {
    const gap = dist(at(a), this.here());
    if (gap <= ARM) { then(true); return; }
    if (gap > 14) { then(false); return; }
    go.hurry();
    go.tick(0, this.here());
    this.list.push({ a, go, left: Math.min(PATIENCE, 0.6 + (gap - ARM) / HURRY), then });
  }

  update(dt: number) {
    if (!this.list.length) return;
    for (const c of [...this.list]) {
      c.left -= dt;
      const p = this.here(), gap = dist(at(c.a), p);
      if (gap > ARM && c.left > 0) { c.go.tick(dt, p); continue; }
      this.list.splice(this.list.indexOf(c), 1);
      c.then(gap <= TOSS);
    }
  }
}
