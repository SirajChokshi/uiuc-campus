import { storyWho } from '../nstory/persona.ts';
import { personLook } from '../persona.ts';
import type { XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Appearance, Gender } from '../../characters/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { dist } from '../graph.ts';
import { carDoor } from '../nfollow/doorclimb.ts';
import { ownDoor } from '../nfollow/owndoor.ts';
import type { Actor } from '../packs/story/hooks.ts';
import type { Person } from '../packs/story/person.ts';
import type { Char, Stage } from '../packs/story/stage.ts';
import type { LateClimb } from './late.ts';
import { parked, watched } from './view.ts';

const GRACE = 3;
const REACH = 12;
const NEAR = 40;
const FAR = 160;

const pos = (v: Vehicle): XZ => [v.position.x, v.position.z];
const sound = (ctx: Ctx, v: Vehicle, n: string) => ctx.services.audio?.play(n, { volume: 0.7, at: { x: v.position.x, y: v.position.y + 1, z: v.position.z } });

export function wheelSide(st: Stage, v: Vehicle, was: XZ): XZ {
  const d = ownDoor(st.ctx, v, (q) => st.s.sites.blocked(q));
  return d ? [d.at.x, d.at.z] : was;
}

export function takeWheel(ctx: Ctx, a: Actor, v: Vehicle, blocked: (q: XZ) => boolean): LateClimb | null {
  if (v.driver !== 'ai' || !a.enter || a.vehicle || !watched(ctx, v.position)) return null;
  const d = ownDoor(ctx, v, blocked);
  if (!d || dist([a.position.x, a.position.z], [d.at.x, d.at.z]) > REACH) return null;
  v.unoccupied = true;
  let t = 0, over = false, inside = false;
  const end = () => {
    if (over) return;
    over = true;
    const sat = a as Actor & { appearance?: Appearance; gender?: Gender; role?: string; name?: string };
    const look = sat.appearance && personLook(sat.appearance, { gender: sat.gender, role: sat.role, name: sat.name }, ctx.services.characters);
    if (look) ctx.services.characters?.setDriver?.(v, look);
    a.remove();
    if (ctx.services.vehicles.all.includes(v)) v.unoccupied = false;
  };
  a.stop(); a.play('idle');
  void a.enter(v, { seat: 'driver', run: true }).then((ok) => { if (ok && !over) sound(ctx, v, 'car_door'); end(); }, end);
  return {
    end,
    tick(dt) {
      if (over) return false;
      if (!inside && a.vehicle === v) { inside = true; sound(ctx, v, 'car_door_open'); }
      if ((t += dt) > GRACE || !parked(ctx, v, 2.5)) end();
      return !over;
    },
  };
}

const waiting = new WeakMap<Person, () => void>();

export function ownerOutNear(st: Stage, who: Char, v: Vehicle): Person | null {
  const ctx = st.ctx, far = st.d(pos(v));
  const d = far > NEAR && far < FAR && parked(ctx, v) && watched(ctx, v.position, FAR) ? carDoor(ctx, v) : null;
  if (!d || st.s.sites.blocked([d.at.x, d.at.z])) return null;
  const p = st.cast(storyWho(who, ctx.services.characters), [d.at.x, d.at.z]), a = p.walker;
  if (a?.enter && a.exit) void a.enter(v, { seat: 'driver', instant: true });
  if (!a || a.vehicle !== v) { st.exit(who); return null; }
  v.unoccupied = false;
  let t = 0, unseen = 0;
  st.set.movers.add((dt) => {
    if (p.retired || p.walker !== a || a.vehicle !== v) { waiting.delete(p); return false; }
    t += dt;
    unseen = watched(ctx, v.position, FAR) ? 0 : unseen + dt;
    const near = st.d(pos(v)) < NEAR;
    if (!near && unseen < 1 && t < 25) return;
    const then = waiting.get(p); waiting.delete(p);
    v.unoccupied = true;
    void a.exit!(near ? {} : { instant: true });
    then?.();
    return false;
  });
  waiting.set(p, () => {});
  return p;
}

export function onceOut(p: Person, go: () => void) {
  if (waiting.has(p)) waiting.set(p, go); else go();
}
