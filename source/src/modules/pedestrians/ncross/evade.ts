import type { Agent } from '../agent.ts';
import type { Rolling } from '../reactions/host.ts';
import type { Sim } from '../sim.ts';
import { mustLeap, riding } from './rider.ts';

const AHEAD = 1.7;

export function evade(sim: Sim, a: Agent, c: Rolling, ahead: number, lat: number, dt: number): number {
  const sp = Math.abs(c.speed), t = Math.max(0, (ahead - c.hl) / sp);
  if (t > AHEAD || (c.small && riding(sim, c) && !mustLeap(sim, a, c, ahead, lat))) return 0;
  const across = a.velocity.z * c.mx - a.velocity.x * c.mz, room = c.hw + 1.1, body = c.hw + 0.45;
  const moving = Math.abs(across) > 0.5 && (a.state === 'cross' || Math.abs(lat) <= room);
  if (!moving) { if (Math.abs(lat) > room) return 0; }
  else {
    const then = lat + across * t, after = lat + across * (t + Math.min(1.2, (2 * c.hl) / sp));
    if (Math.abs(lat) > room ? Math.abs(after) > body + 0.3 && lat * after > 0 : Math.abs(then) > room && lat * then > 0) return 0;
  }
  if (a.react < 0) a.react = a.nerve * (a.state === 'phone' ? 1.6 : 1);
  a.react -= dt;
  if (a.react > 0) return 2;
  a.react = -1;
  return choose(sim, a, c, lat, moving ? across : 0, body);
}

function prefer(a: Agent, lat: number, across: number, body: number) {
  if (!across) return Math.abs(lat) < 0.05 ? (a.id % 2 ? 1 : -1) : Math.sign(lat);
  const on = Math.sign(across);
  return body - lat * on <= body + lat * on + 1.2 ? on : -on;
}

function choose(sim: Sim, a: Agent, c: Rolling, lat: number, across: number, body: number) {
  let s = prefer(a, lat, across, body);
  const p = a.position, d = Math.min(3, Math.max(1.5, body + 0.3 - lat * s));
  const shut = (k: number, m: number) => sim.obs.hits(p.x - c.mz * k * m, p.z + c.mx * k * m, 0.3) || !!sim.obs.buildingAt(p.x - c.mz * k * m, p.z + c.mx * k * m);
  if (shut(s, d) && !shut(-s, Math.min(3, Math.max(1.5, body + 0.3 + lat * s)))) s = -s;
  return s;
}
