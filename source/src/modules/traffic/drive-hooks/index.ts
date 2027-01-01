import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { queueOf } from '../behavior/lane.ts';
import { cruiseLane } from '../drivers/cruise.ts';
import { BIKE, CAR, type Hit } from '../graph.ts';
import { sample, wrap } from '../path.ts';
import type { Agent, Sim } from '../sim.ts';
import { Zones } from './zones.ts';

const REACH = 7;
const P = sample();
const GRACE = 30;
const kept = new WeakMap<Agent, number>();
export const fresh = (a: Agent, now: number) => (kept.get(a) ?? 0) > now;

interface Bound { a: Agent; own: boolean; was: { driver: Vehicle['driver']; kinematic: boolean } }
interface Host<C extends Bound> {
  cars: Map<Vehicle, C>;
  wrecks: Map<Vehicle, unknown>;
  crew: { release(v: Vehicle, keep?: boolean): boolean };
  fit(a: Agent, v: Vehicle): void;
  bind(a: Agent, v: Vehicle, own: boolean, was: Bound['was']): C;
}

function laneFor(sim: Sim, v: Vehicle, self?: Agent): Hit | null {
  const { x, z } = v.position, fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw), cls = v.kind === 'bike' || v.kind === 'scooter' ? BIKE : CAR;
  let best: Hit | null = null, low = Infinity;
  for (const h of sim.g.near(x, z, REACH, cls, (e) => (e.roam & cls) !== 0 && e.portal <= 0)) {
    h.lane.path.at(h.s, P);
    const c = P.dx * fx + P.dz * fz;
    if (c < 0.3 || (h.dist > 3 && (h.s < 0.1 || h.s > h.lane.len - 0.1))) continue;
    if (queueOf(h.lane).some((o) => o !== self && Math.abs(o.s - h.s) < o.hl + 3)) continue;
    const cost = h.dist + (1 - c) * 6;
    if (cost < low) { low = cost; best = h; }
  }
  return best;
}

export function hooks<C extends Bound>(ctx: Ctx, sim: Sim, host: Host<C>) {
  const S = ctx.services, zones = new Zones(sim);
  const sync = () => { sim.zones = zones.any ? zones : null; };

  const adopt = (v: Vehicle) => {
    if (!v || v.driver === 'player' || S.player?.vehicle === v || !(v.health > 0) || !S.vehicles.all.includes(v)) return false;
    const st = S.vehicles.status?.(v);
    if (st && (!st.drivable || st.flipped)) return false;
    const c = host.cars.get(v);
    if (c?.own && c.a.ambient) return true;
    const { x, y, z } = v.position, yaw = v.yaw, speed = Math.max(0, v.speed || 0);
    const bike = v.kind === 'bike' || v.kind === 'scooter';
    let a = c?.a;
    if (!a) {
      const h = (bike ? null : cruiseLane(sim.g, x, z, yaw, (q) => sim.roomOn(q.lane, q.s, 5))) ?? laneFor(sim, v);
      if (!h) return false;
      host.crew.release(v, true);
      host.wrecks.delete(v);
      a = sim.adopt(v.kind, x, z, yaw, speed, h.lane, h.s);
    } else if (a.trip) {
      const t = a.trip;
      a.trip = null; t.done(false);
    }
    const was = a.ambient;
    a.ambient = true; a.cruising = false; a.parked = false; a.coast = 0; a.siren = false;
    a.passing = null; a.shiftGoal = 0; a.halt = 0; a.still = a.stuck = 0; a.indicator = null;
    a.honkAt = sim.time + 10;
    kept.set(a, sim.time + GRACE);
    if (!c) { host.fit(a, v); a.y = y; }
    if (a.cls === CAR && !a.mood) sim.life.dress(a);
    else if (!was) a.pace = 1;
    if (a.lane.src && !a.prev) a.prev = a.lane.src;
    if (!a.lane.src && !a.held.length) a.plan = [];
    sim.life.ops.extend(a);
    if (c) { c.own = true; c.was = { driver: 'none', kinematic: false }; }
    else {
      sim.pose(a, 0);
      a.ox += x - a.x; a.oz += z - a.z;
      sim.pose(a, 0);
      a.oyaw = wrap(yaw - a.yawBody);
      sim.pose(a, 0);
    }
    (S.vehicles as { unpark?(v: Vehicle): void }).unpark?.(v);
    v.owner = 'traffic';
    if (v.siren) { v.siren = false; ctx.events.emit('vehicle:siren', { vehicle: v, on: false }); }
    if (v.unoccupied) v.unoccupied = false;
    if (!c) { v.control(0, 0, 0); host.bind(a, v, true, { driver: 'none', kinematic: false }); }
    return true;
  };

  return {
    zone(area: Parameters<Zones['add']>[0], opts: Parameters<Zones['add']>[1]) {
      const done = zones.add(area, opts);
      sync();
      return () => { done(); sync(); };
    },
    adopt,
  };
}
