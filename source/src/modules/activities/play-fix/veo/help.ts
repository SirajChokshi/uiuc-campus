import type { XZ } from '../../../../core/data.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { dist, type Path } from '../../graph.ts';
import type { Session } from '../../packs.ts';
import { toPath } from '../../packs/veo/route.ts';

export const REMOUNT = 4.5;

export function remount(s: Session, bike: () => Vehicle | null, wanted: () => boolean) {
  const vs = s.ctx.services.vehicles;
  const near = () => {
    const v = bike();
    if (!v || s.car || !wanted() || vs.offered || s.ctx.services.player.mode !== 'foot') return null;
    return Math.hypot(v.position.x - s.here[0], v.position.z - s.here[1]) < REMOUNT && Math.abs(v.speed) < 2 ? v : null;
  };
  s.prompt({ label: 'Ride this Veo', action: 'vehicle', at: null, priority: 5, enabled: () => !!near(), run: () => { const v = near(); if (v) vs.enter(v); } });
}

export function backAlong(path: Path, here: XZ, from: number, to: number): Path {
  const pts: XZ[] = [here];
  const dir = to < from ? -1 : 1;
  for (let s = from + dir * 4; dir < 0 ? s > to + 2 : s < to - 2; s += dir * 6) pts.push(path.sample(s).at);
  pts.push(path.sample(to).at);
  return toPath(pts);
}

export const overshot = (s: number, stop: number, was: boolean) => s - stop > (was ? 6 : 25);

export class Backtrack {
  path: Path | null = null;
  s = 0;
  private again = 0;
  update(dt: number, base: Path, here: XZ, at: number, stop: number) {
    this.again -= dt;
    if (!overshot(at, stop, !!this.path)) { this.path = null; return false; }
    if (this.path) {
      const q = this.path.project(here, this.s - 20, this.s + 60);
      this.s = q.s;
      if (q.d < 15 || this.again > 0) return true;
    }
    this.again = 3; this.s = 0;
    this.path = backAlong(base, here, at, stop);
    return true;
  }
  clear() { this.path = null; }
}

