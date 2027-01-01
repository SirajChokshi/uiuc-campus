import type { Bystander, Errand, Exposure, Meeting } from '../../pedestrians/real-traffic/api.ts';
import type { Person } from '../play-real/api.ts';
import { rooted } from '../play-real/traffic/rules.ts';
import { may, spares } from './rules.ts';

export const watchAll = () => !may('run-over');

export function calmExposure(how: Exposure, e: () => Errand, p: Person): Exposure {
  if (may('run-over')) return how;
  return {
    hurts: () => false,
    leaps: () => may('leap') && !rooted(e().pose) && e().kind !== 'board' && (p.role === 'exempt' || p.touchable()),
  };
}

export function calmBystander(b: Bystander): Bystander {
  if (may('run-over')) return b;
  return {
    errand: () => b.errand(),
    own: (on) => b.own(on && !watchAll()),
    exposed: () => b.exposed(false),
    sense: (dt, how) => b.sense(dt, how),
    strike: (m) => !spares('run-over') && b.strike(m),
    leap: (m) => b.leap(m),
    shove: (c) => { if (!spares('car-shove')) b.shove(c); },
    release: () => b.release(),
  };
}

export function calmMeeting(b: Bystander, how: Exposure, m: Meeting, at: { x: number; z: number }): boolean {
  if (may('run-over')) return false;
  if (m.kind === 'leap') { b.leap(m); return true; }
  spares(m.kind === 'brush' ? 'car-shove' : 'run-over');
  const c = m.car;
  if (!how.leaps(c) || b.errand().lent) return true;
  const s = Math.sign((at.z - c.z) * c.mx - (at.x - c.x) * c.mz) || 1;
  b.leap({ kind: 'leap', car: c, speed: m.speed, x: -c.mz * s, z: c.mx * s });
  return true;
}
