
import { wrapAngle, yawFromDir } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Anim } from '../../characters/api.ts';
import type { Brawler } from '../footcops/scuffle.ts';
import { clamp } from '../nav.ts';

const ASIDE = 4.5, NEAR = 10;

export class Sideline {
  private men = new Map<Brawler, { until: number; pose: Anim }>();
  private moving = new Set<Brawler>();

  add(who: Brawler, until = -1, pose: Anim = 'catch_breath') { this.men.set(who, { until, pose }); }
  until(who: Brawler) { return this.men.get(who)?.until ?? -1; }
  get any() { return this.men.size > 0; }
  drop(who: Brawler) { this.men.delete(who); this.moving.delete(who); }
  clear() { this.men.clear(); this.moving.clear(); }

  has(who: Brawler) { return this.men.has(who); }

  hold(who: Brawler, p: V3, dt: number, stays: boolean) {
    const m = this.men.get(who);
    if (!m) return false;
    const o = who.pos, d = Math.hypot(p.x - o.x, p.z - o.z) || 1e-3;
    if (!stays || d > NEAR || Math.abs(o.y - p.y) > 2) { this.drop(who); who.resume(); return false; }
    const ux = (p.x - o.x) / d, uz = (p.z - o.z) / d;
    const face = (yaw: number) => who.turn(wrapAngle(who.yaw + clamp(wrapAngle(yaw - who.yaw), -6 * dt, 6 * dt)));
    if (d < ASIDE - (this.moving.has(who) ? 0 : 1)) {
      const x = o.x, z = o.z, s = 1.6 * dt;
      who.shift(o.x - ux * s, o.z - uz * s);
      if (Math.hypot(o.x - x, o.z - z) > s * 0.3) { face(yawFromDir(-ux, -uz)); this.moving.add(who); who.pose('walk', 1.6); return true; }
    }
    face(yawFromDir(ux, uz));
    this.moving.delete(who);
    who.pose(m.pose);
    return true;
  }
}
