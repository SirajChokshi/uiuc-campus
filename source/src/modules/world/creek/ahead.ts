
import type { Body } from '../infra/types.ts';

type MeshBody = Extract<Body, { type: 'mesh' }>;
type Soup = ReturnType<MeshBody['make']>;
interface Job { i: number; j: number; make?: () => Soup }

const CELL = 64, LOADS = 2;
const AHEAD = 2;
const SLICE = 1.5, REST = 6;

const owned = new WeakSet<Body>();
export function ownBodies(bodies: Body[], from: number) {
  for (let i = from; i < bodies.length; i++) if (bodies[i].type === 'mesh') owned.add(bodies[i]);
}

export class Ahead {
  private left: Job[] = [];
  private idleI = NaN;
  private idleJ = NaN;
  private rest = 0;

  constructor(bodies: Body[]) {
    for (const b of bodies) {
      if (b.type !== 'mesh' || !owned.has(b)) continue;
      let make: (() => Soup) | undefined = b.make, kept: Soup | undefined;
      const job: Job = { i: Math.floor(b.x / CELL), j: Math.floor(b.z / CELL) };
      job.make = b.make = () => {
        if (!kept) { kept = make!(); make = job.make = undefined; }
        return kept;
      };
      this.left.push(job);
    }
  }

  get pending() { return this.left.length; }

  step(x: number, z: number, ms = SLICE) {
    if (!this.left.length) return;
    if (this.rest > 0) { this.rest--; return; }
    const ci = Math.floor(x / CELL), cj = Math.floor(z / CELL);
    if (ci === this.idleI && cj === this.idleJ) return;
    const t0 = performance.now();
    for (let n = this.left.length - 1; n >= 0; n--) if (!this.left[n].make) this.drop(n);
    for (;;) {
      let best = -1, near = LOADS + AHEAD + 1;
      for (let n = 0; n < this.left.length; n++) {
        const q = this.left[n];
        const d = Math.max(Math.abs(q.i - ci), Math.abs(q.j - cj));
        if (d < near) { near = d; best = n; }
      }
      if (best < 0) { this.idleI = ci; this.idleJ = cj; return; }
      const q = this.left[best];
      this.drop(best);
      q.make!();
      const spent = performance.now() - t0;
      if (spent >= ms) { this.rest = Math.min(REST, Math.floor(spent / ms) - 1); return; }
    }
  }

  private drop(n: number) { this.left[n] = this.left[this.left.length - 1]; this.left.pop(); }
}
