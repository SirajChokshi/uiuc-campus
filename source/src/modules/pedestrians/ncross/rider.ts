import type { Agent } from '../agent.ts';
import { calmly } from '../peaceful-pdata/calm.ts';
import { bandAt, type Band } from '../corridor.ts';
import type { Crowd } from '../reactions/crowd.ts';
import type { Rolling } from '../reactions/host.ts';
import { mindOf } from '../reactions/mind.ts';
import type { Sim } from '../sim.ts';
import { clamp, type Sample } from '../util.ts';

const ROOM = 1.05;
const AHEAD = 2;
const STEP = 2.8;

const q: Sample = { x: 0, z: 0, dx: 0, dz: 0 };
const band: Band = { lo: 0, hi: 0, min: 0, max: 0 };
const way = { x: 0, z: 0, v: 0, slow: 1 };
export const chosen = new WeakMap<Agent, { k: number; until: number }>();

export function riding(sim: Sim, c: Rolling) {
  return c.player && c.small && (sim.crowd.out.light?.(c.v) ?? true);
}

export function open(sim: Sim, a: Agent, x: number, z: number) {
  const p = a.position, e = a.edge, o = sim.obs;
  if (e && !a.goal && (e.through || e.clipped || e.deck)) return true;
  if (!o.free(x, z, 0.3) || o.crossesWall(p.x, p.z, x, z)) return false;
  return a.state === 'cross' || !sim.net.roadAt(x, z, 0.2) || !!sim.net.roadAt(p.x, p.z, 0.2);
}

function sideFor(sim: Sim, a: Agent, c: Rolling, lat: number, across: number) {
  const had = chosen.get(a);
  if (had && sim.time < had.until) { had.until = sim.time + 1; return had.k; }
  const p = a.position, first = Math.abs(across) > 0.6 ? Math.sign(across) : Math.abs(lat) < 0.12 ? (a.id % 2 ? 1 : -1) : Math.sign(lat);
  let k = 0;
  for (const s of [first, -first]) {
    const d = ROOM - lat * s;
    if (d < 1.8 && open(sim, a, p.x - c.mz * s * d, p.z + c.mx * s * d)) { k = s; break; }
  }
  chosen.set(a, { k, until: sim.time + 1 });
  if (k) sim.crowd.gaze(a, c.v.position, 1.5);
  return k;
}

export function makeRoomForRider(sim: Sim, a: Agent, vx: number, vz: number, lead: boolean) {
  way.v = 0; way.slow = 1;
  if (calmly()) return way;
  const cars = sim.crowd.host.cars;
  let c: Rolling | undefined;
  for (let i = 0; i < cars.length; i++) if (cars[i].player) { c = cars[i]; break; }
  if (!c || !c.small || a.mind?.act || !riding(sim, c)) return way;
  const p = a.position, sp = Math.abs(c.speed), ox = p.x - c.x, oz = p.z - c.z;
  if (sp < 2 || Math.abs(p.y - c.y) > 2) return way;
  const ahead = ox * c.mx + oz * c.mz - c.hl, lat = oz * c.mx - ox * c.mz;
  const closing = sp - (vx * c.mx + vz * c.mz), t = ahead / Math.max(closing, 1);
  if (ahead < -2 * c.hl || t > AHEAD + 0.4) return way;
  const across = vz * c.mx - vx * c.mz;
  if (Math.abs(across) > 0.8) {
    const on = Math.sign(across), to = -lat * on;
    if (to > ROOM - 0.15 && to < ROOM + Math.abs(across) * (t + 0.5) && t < AHEAD) way.slow = to < ROOM + 0.5 ? 0.05 : 0.3;
    return way;
  }
  if (Math.abs(lat) >= ROOM) { if (Math.abs(lat) < ROOM + 0.4 && chosen.has(a) && a.berthT > 0) a.berthT = Math.max(a.berthT, 0.5); return way; }
  if (t > AHEAD) return way;
  const k = sideFor(sim, a, c, lat, 0);
  if (!k) return way;
  const need = ROOM - lat * k;
  way.x = -c.mz * k; way.z = c.mx * k; way.v = clamp((need / Math.max(t - 0.2, 0.25)) * 1.3, 0.6, STEP);
  way.slow = way.v > 2 ? 0.6 : 0.85;
  keepLine(a, lead);
  return way;
}

export function keepLine(a: Agent, lead: boolean) {
  a.berthT = Math.max(a.berthT, 1.2);
  const e = a.edge, p = a.position;
  if (lead && e?.corridor) {
    e.line.sample(a.dir > 0 ? a.s : e.len - a.s, q);
    const b = bandAt(e, a.s + 1.5, a.dir, band), here = ((p.z - q.z) * q.dx - (p.x - q.x) * q.dz) * a.dir;
    a.veer = a.avoid = clamp(here - (b.lo + (b.hi - b.lo) * a.lane), -2.5, 2.5);
    a.hold = 1.5; a.passSide = 0;
  }
}

export function mustLeap(sim: Sim, a: Agent, c: Rolling, ahead: number, lat: number) {
  const sp = Math.abs(c.speed), t = (ahead - c.hl) / sp, body = c.hw + 0.3;
  if (t > 1.6 || Math.abs(lat) > ROOM) return false;
  const across = a.velocity.z * c.mx - a.velocity.x * c.mz;
  if ((a.state === 'walk' || a.state === 'cross') && !a.mind?.act && (a.speed > 0.4 || a.state === 'cross')) {
    return Math.abs(lat) < body && t < 0.8 && (body + 0.1 - Math.abs(lat)) / Math.max(t, 0.05) > STEP * 0.8 && Math.abs(lat + across * t) < body;
  }
  if (a.state === 'flee' || a.state === 'cower') return Math.abs(lat) < body + 0.2;
  if (a.state === 'sit' || Math.abs(lat) > body + 0.25) return false;
  const crowd = sim.crowd, kind = a.reaction;
  if (kind === 'aside' && a.mind?.act?.go) return false;
  if (kind === 'fight' || kind === 'shove' || kind === 'rise' || kind === 'talk' || kind === 'intervene') return Math.abs(lat) < body;
  if (Math.abs(lat) < body && t < 0.5) return true;
  if (!crowd.mobile(a) && !a.mind?.act?.loose) return Math.abs(lat) < body;
  const k = sideFor(sim, a, c, lat, 0);
  if (!k) return Math.abs(lat) < body;
  const d = ROOM + 0.35 - lat * k, p = a.position;
  const act = crowd.start(a, 'aside', Math.max(1.2, t + 0.8), 'idle', { look: c.v.position });
  if (!act) return Math.abs(lat) < body;
  crowd.walk(a, act, { x: p.x - c.mz * k * d, z: p.z + c.mx * k * d }, clamp(d / Math.max(t - 0.3, 0.3), 1.6, 3));
  if (sp > 8 && mindOf(a).temper > 0.6 && crowd.every('rider', 10)) crowd.say(a, 'bikeMiss');
  return false;
}

export function startles(crowd: Crowd, a: Agent, c: Rolling, gap: number) {
  if (calmly()) return false;
  if (!riding(crowd.sim, c)) return true;
  return gap < 0.6 && a.reaction !== 'aside' && crowd.now > (chosen.get(a)?.until ?? 0) + 1;
}
