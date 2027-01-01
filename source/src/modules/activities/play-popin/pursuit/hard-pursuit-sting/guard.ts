import type { XZ } from '../../../../../core/data.ts';
import { dist, type Path } from '../../../graph.ts';
import { clamp } from '../../../packs/jobs/rules.ts';
import type { Chase, Scene, Suspect } from '../contract.ts';
import type { Track } from '../sting/kit.ts';

export function rammed(sc: Scene, q: Suspect): () => boolean {
  let hit = false, fast = 0;
  const off = sc.ctx.events?.on?.('vehicle:crash', (e) => {
    const mine = (e.vehicle === sc.ride && e.other === q.v) || (e.vehicle === q.v && e.other === sc.ride);
    if (mine && sc.driving && (fast > 3 || Math.abs(sc.ride.speed) > 3)) hit = true;
  });
  if (off) sc.onEnd(off);
  return () => {
    fast = Math.max(Math.abs(sc.ride.speed), fast * 0.95);
    return hit;
  };
}

export function rerouted(track: Track, spot: XZ, end: XZ): number | null {
  const way: Path | null = track.detour();
  if (!way || dist(way.points[way.points.length - 1].at, end) > 60) return null;
  track.adopt(way);
  const hit = way.project(spot, track.s);
  return hit.d < 25 && hit.s > track.s ? hit.s : -1;
}

const HOLD_CAP = 7;

export class CatchUp {
  private left: number;
  private on = true;
  constructor(gap: number) { this.left = Math.min(75, 20 + gap / 8); }
  tick(sc: Scene, c: Chase, dt: number) {
    if (!this.on) return;
    const gap = c.suspect.gap;
    this.left -= dt;
    if (gap < 70 || this.left <= 0) { this.on = false; c.boost = 1; c.cap = Infinity; return; }
    c.boost = 0.5;
    if (!sc.backup.active) c.cap = Math.min(c.cap, HOLD_CAP);
  }
}

export const DECIDE = 8;

export const commits = (t: number, gap: number) => (t > 5 && gap < 12) || (t > DECIDE && gap < 150) || t > 25;

export const stallPace = (gap: number, mine: number) => clamp(Math.max(12 - (gap - 80) * 0.08, gap < 160 ? mine - 6 : 0), 5, 20);
