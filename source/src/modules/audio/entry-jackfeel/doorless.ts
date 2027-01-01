import type { Ctx } from '../../../core/types.ts';
import type { PlayerService } from '../../player/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { VehicleDoor } from '../../vehicles/dooranim/api.ts';
import { tornOff } from '../../vehicles/entry-cover/torn.ts';
import type { SoundDef } from '../library.ts';
import type { PlayOpts } from '../mixer.ts';

interface Queued { def: SoundDef; o: PlayOpts }
type Climber = PlayerService & { climbSide?: number };

const LINGER = 10;
const LONGEST = 4;
const NEAR_SHUT = 0.35;
const NEAR = 3;

interface Trip { v: Vehicle; side: number; since: number; bailed: boolean; owed: Queued | null }
const trips = new WeakMap<object, { trip: Trip | null }>();

const late = new WeakSet<PlayOpts>();
export const lateSlam = (o: PlayOpts) => late.has(o);

const isDoor = (q: Queued) => !q.o.at && (q.def.name === 'car_door' || q.def.name === 'car_door_open');

function sideOf(P: Climber, v: Vehicle, entering: boolean) {
  if (P.climbSide) return Math.sign(P.climbSide);
  const own = Math.sign(v.doorFor?.('driver')?.center.x || v.seat?.x || -1);
  const p = P.position;
  if (entering || !p) return own;
  const x = (p.x - v.position.x) * Math.cos(v.yaw) - (p.z - v.position.z) * Math.sin(v.yaw);
  return Math.abs(x) > (v.size?.x ?? 2) * 0.3 ? Math.sign(x) : own;
}

type Leaf = VehicleDoor & { want?: number };
const doorOf = (t: Trip): Leaf | null => t.v.doors?.near(t.side * Math.max(0.3, Math.abs(t.v.seat?.x ?? 0.4)), t.v.seat?.z ?? 0) ?? null;

export function fitCarDoors(ctx: Ctx, queue: Queued[]) {
  const P = ctx?.services?.player as Climber | undefined;
  if (!P) return;
  let st = trips.get(queue);
  if (!st) {
    const s = (st = { trip: null as Trip | null });
    trips.set(queue, s);
    const begin = (v: Vehicle | undefined, entering: boolean) => { s.trip = v?.position ? { v, side: sideOf(P, v, entering), since: ctx.time, bailed: false, owed: null } : null; };
    ctx.events?.on?.('vehicle:enter', (e) => begin(e?.vehicle, true));
    ctx.events?.on?.('vehicle:exit', (e) => begin(e?.vehicle, false));
    ctx.events?.on?.('vehicle:bailout', (e) => { if (s.trip && s.trip.v === e?.vehicle) s.trip.bailed = true; });
  }
  const t = st.trip;
  if (!t) return;
  const age = ctx.time - t.since;
  if (age > LINGER) { st.trip = null; return; }

  if (t.bailed) {
    for (let i = queue.length - 1; i >= 0; i--) {
      const q = queue[i];
      if (q.o.at) continue;
      if (q.def.name.startsWith('step_') && q.o.delay === 0.35) queue.splice(i, 1);
      else if (q.def.name === 'car_door' && age < 0.5 && doorOf(t)?.want) { queue.splice(i, 1); t.owed = q; }
    }
    if (t.owed) {
      const d = doorOf(t);
      if (!d || age > LONGEST || (t.v as { alive?: boolean }).alive === false) t.owed = null;
      else if (!d.want && d.open < NEAR_SHUT) {
        const c = t.v.position, far = !P.position || Math.hypot(c.x - P.position.x, c.z - P.position.z) > NEAR;
        const o: PlayOpts = { ...t.owed.o, delay: undefined, ...(far ? { at: { x: c.x, y: c.y + 0.8, z: c.z }, outside: true } : {}) };
        late.add(o);
        queue.push({ ...t.owed, o });
        t.owed = null;
      }
    }
  }
  for (let i = queue.length - 1; i >= 0; i--) {
    if (!isDoor(queue[i])) continue;
    const d = doorOf(t);
    if (tornOff(t.v, d?.id ?? (t.side < 0 ? 'fl' : 'fr'))) queue.splice(i, 1);
  }
}
