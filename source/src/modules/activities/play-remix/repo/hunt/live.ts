import type { XZ } from '../../../../../core/data.ts';
import type { Vehicle } from '../../../../vehicles/api.ts';
import { dist } from '../../../graph.ts';
import { around, clear, findSpot, where } from '../../../packs/garage/parking.ts';
import type { Folk, Run } from '../contract.ts';
import type { Hide, Pose } from './layout.ts';

export { where };

export const due = (r: Run, p: XZ) => { const d = dist(r.me, p); return r.due ? r.due(p) || (r.t < 0.5 && d < 300) : d < 300 && (d > 120 || r.t < 0.5 || !r.seen(p) || d < 60); };

export function settle(r: Run, h: Hide, from: XZ): Pose {
  const was = r.left?.('car', h.at);
  if (was) return { at: where(was), yaw: was.yaw };
  const s = r.s, W = r.ctx.services.world, least = dist(from, h.at) * 0.8, far = (p: Pose | null) => (p && dist(from, p.at) >= least ? p : null);
  if (h.lot) {
    const stalls = (W?.parkingStalls?.(h.at[0], h.at[1], 30) ?? []).filter((q) => q.length >= 4.5 && dist(from, [q.x, q.z]) >= least).sort((a, b) => dist([a.x, a.z], h.at) - dist([b.x, b.z], h.at));
    for (const q of stalls.slice(0, 30)) if (clear(s, [q.x, q.z], q.yaw, null, 0.1)) return { at: [q.x, q.z], yaw: q.yaw };
  }
  if (clear(s, h.at, h.yaw, null, 0.2)) return h;
  return far(around(s, h.at, h.yaw)) ?? far(findSpot(s, h.at, null, 60)) ?? (clear(s, h.at, h.yaw, null, -0.3) ? h : around(s, h.at, h.yaw) ?? h);
}

export class Flasher {
  private left = 0; private v: Vehicle | null = null; private lit = false;
  start(v: Vehicle, seconds = 3) { if (this.left <= 0) this.lit = !!v.lights; this.v = v; this.left = seconds; v.indicator = 'hazard'; v.lights = true; }
  get on() { return this.left > 0; }
  tick(dt: number) {
    if (this.left <= 0 || !this.v) return;
    this.left -= dt;
    this.v.lights = this.left > 0 && Math.floor(this.left * 3) % 2 === 0;
    if (this.left <= 0) this.stop();
  }
  stop() { if (this.v && this.left > -1) { this.v.indicator = null; this.v.lights = this.lit; } this.left = -1; }
}

export const up = (f: Folk | null | undefined): f is Folk => !!f && !f.gone;
