import type { XZ } from '../../../core/data.ts';
import { dist, Path, type Obstacles } from '../nav.ts';

interface Walker { position: { x: number; y: number; z: number }; state: string; path: Path | null; s: number; goal: XZ; repath: number; side: number; wait: number; timer: number }
interface Seen { x: number; z: number; t: number }

export class OffDuty {
  private seen = new WeakMap<Walker, Seen>();
  private obs: Pick<Obstacles, 'clear' | 'free'>;
  private open: (ax: number, az: number, bx: number, bz: number, y: number) => boolean;
  turned = 0;

  constructor(obs: Pick<Obstacles, 'clear' | 'free'>, open: (ax: number, az: number, bx: number, bz: number, y: number) => boolean) { this.obs = obs; this.open = open; }

  watch(c: Walker, dt: number, p: { x: number; z: number }) {
    const o = c.position, dp = dist(o.x, o.z, p.x, p.z);
    let s = this.seen.get(c);
    if (!s) { this.seen.set(c, { x: o.x, z: o.z, t: 0 }); return; }
    const going = c.wait <= 0 && !!c.path && c.s < c.path.len - 1 && !(c.state === 'patrol' && dp < 5.5);
    if (!going || dist(o.x, o.z, s.x, s.z) > 1) { s.x = o.x; s.z = o.z; s.t = 0; return; }
    if ((s.t += dt) < 2) return;
    s.t = 0;
    const ahead = c.path!.at(c.s + 6), a0 = Math.atan2(ahead.z - o.z, ahead.x - o.x);
    let best: XZ | null = null, score = -Infinity;
    for (let k = 1; k <= 11; k++) {
      const a = a0 + (k % 2 ? 1 : -1) * c.side * Math.ceil(k / 2) * (Math.PI / 6), ux = Math.cos(a), uz = Math.sin(a);
      for (const r of [16, 8]) {
        const x = o.x + ux * r, z = o.z + uz * r;
        const v = r + (c.state === 'leave' ? (dist(x, z, p.x, p.z) - dp) * 0.8 : -Math.ceil(k / 2));
        if (v <= score || !this.obs.free(x, z, 0.5) || !this.obs.clear(o.x, o.z, x, z, 0.4, true)) continue;
        if (dp < 100 && !this.open(o.x, o.z, x, z, o.y)) continue;
        best = [x, z]; score = v;
        break;
      }
    }
    c.side = -c.side;
    if (!best) { if (c.state === 'patrol') { c.path = null; c.timer = 0; } return; }
    this.turned++;
    c.path = new Path([[o.x, o.z], best]); c.s = 0; c.goal = best; c.repath = 0;
  }
}
