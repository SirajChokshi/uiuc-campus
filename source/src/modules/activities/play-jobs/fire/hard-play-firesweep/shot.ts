import { dist } from '../../../graph.ts';
import type { Call, Facade, Spot, V3 } from '../api.ts';
import type { Sim, Victim } from '../sim/sim.ts';
import { rank } from '../triage/order.ts';
import type { Rig, Surroundings } from '../vantage.ts';
import { frame, serves, type Framing, type Mark, type Screen } from './frame.ts';
import { wallFor } from './view.ts';

export interface Scene {
  call: Call; sim: Sim; fires: readonly Spot[];
    person(v: Victim): V3;
}

export interface Held extends Framing { env: Surroundings; screen: Screen; seen: number; since: number; stale: boolean; wave: boolean }

const lift = (f: Spot): V3 => ({ x: f.src.x, y: f.src.y + 0.6, z: f.src.z });

function wallsOf(sc: Scene): Facade[] {
  const out: Facade[] = [];
  for (const f of [sc.call.place.facade, ...sc.fires.map((q) => q.spec.facade)]) if (f && !out.some((w) => w.building.id === f.building.id && w.out[0] * f.out[0] + w.out[1] * f.out[1] > 0.7)) out.push(f);
  return out;
}
const opposed = (w: Facade[]) => w.some((f) => f.out[0] * w[0].out[0] + f.out[1] * w[0].out[1] < -0.3);

function markOf(sc: Scene, walls: Facade[], at: V3, own: Facade | undefined, weight: number, must = false): Mark {
  const main = sc.call.place.facade, f = own ?? (opposed(walls) ? wallFor([at.x, at.z], walls, main) : main);
  return { at, own: own?.building ?? (opposed(walls) ? undefined : main?.building), out: f?.out, weight, must };
}
const fireMark = (sc: Scene, walls: Facade[], f: Spot, weight: number, must = false) => markOf(sc, walls, lift(f), f.spec.facade, weight, must);

export function urgent(sc: Scene): Spot | undefined {
  if (sc.call.kind !== 'triage') return undefined;
  const t = rank(sc.sim).find((q) => !q.hopeless);
  return t ? sc.fires[t.at] : undefined;
}

export function marks(sc: Scene, aim: Spot, chosen: boolean): Mark[] {
  const walls = wallsOf(sc), two = opposed(walls), top = two ? urgent(sc) : undefined;
  const lead = top && !chosen ? top : aim;
  const out: Mark[] = [fireMark(sc, walls, lead, 2, true)];
  const reach = two ? 45 : 24;
  for (const v of sc.sim.victims) {
    if (!sc.sim.active(v) || dist(v.at, lead.at) > reach) continue;
    const first = two && !chosen;
    out.push(markOf(sc, walls, sc.person(v), undefined, 2, first || (two && v.blockers.includes(lead.i))));
  }
  const others = sc.fires.filter((f) => f !== lead && sc.sim.targetable(f.i) && dist(f.at, lead.at) < (two ? 45 : 22))
    .sort((a, b) => Number(b === top || b === aim) - Number(a === top || a === aim) || dist(a.at, lead.at) - dist(b.at, lead.at)).slice(0, 3);
  for (const f of others) out.push(fireMark(sc, walls, f, f === top ? 2 : two && f.i === 0 ? 0.5 : 1));
  return out;
}

export function take(sc: Scene, env: Surroundings, rig: Rig, aim: Spot, eye: V3, screen: Screen, chosen: boolean, keep?: V3): Held | null {
  const f = frame(env, rig, marks(sc, aim, chosen), eye, screen, sc.call.place.facade?.out, keep);
  return f && { ...f, env, screen, seen: aim.i, since: 0, stale: false, wave: false };
}

export function due(h: Held, sc: Scene, aim: Spot, dt: number, spraying: boolean): boolean {
  h.since += dt;
  if (h.wave) {
    if (h.since < 0.15) return false;
    h.wave = h.stale = false; h.seen = aim.i;
    return true;
  }
  if (h.seen !== aim.i) { h.seen = aim.i; h.since = 0; h.stale = true; }
  if (!h.stale || h.since < (spraying ? 0.1 : 0.35)) return false;
  h.stale = false;
  const t = fireMark(sc, wallsOf(sc), aim, 2, true);
  return !serves(h.env, h, h.screen, t);
}
