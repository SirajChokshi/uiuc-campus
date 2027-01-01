import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { PlayerService } from '../../player/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { cabSeat, cabSeated, tallCab, type Boarder } from '../../vehicles/entry-jackfeel/cab.ts';
import { ascent, ascentAt, crewAscent, crewAt, takeoverAt, truckStepsAt } from '../../vehicles/entry-jackfeel/staged.ts';
import type { Takeover } from '../../vehicles/entry-strain/takeover.ts';
import { spot } from '../../vehicles/roadlife/state.ts';
import { prepare } from '../action/reels.ts';
import { SOUNDS, familyOf, surfaceOf, type SoundDef } from '../library.ts';
import type { Mixer, PlayOpts } from '../mixer.ts';
import { lateSlam } from './doorless.ts';
import { takeoverCues, Treads, treadsOf, truckCues, type Cue } from './cabsteps.ts';

interface Queued { fam: string; def: SoundDef; o: PlayOpts }
type Layer = readonly [string, number, number, number, number?];

const LINGER = 9;
const GAP = 0.16;
const TWO = [0.2, 0.65], ONE = [0.35];
const HIGH = 1.4;
const LOW = 0.15, TOP = 0.65;
const HIPS = 0.47;
const WARM = ['step_metal', 'land', 'impact_soft', 'impact_metal', 'touchdown_hard'];
const WARM_TAKEOVER = ['touchdown_hard', 'touchdown_soft', 'scuff_hard'];
const LATCH = 3;

interface Trip { v: Vehicle; entering: boolean; since: number; climbing: boolean; steps: readonly number[]; done: number; last: number; ground: number; rise: number; landed: boolean;
  mine: Treads | null; crew: Treads | null; crewOf: object | null; taken: Treads | null; takeover: Takeover | null; latch: Queued | null; foot: number }
interface State { trip: Trip | null; warm: boolean }
const states = new WeakMap<object, State>();

const weight = (v: Vehicle) => (v.kind === 'ambulance' ? 0.6 : 1);

function add(queue: Queued[], [name, volume, pitch, delay, cutoff]: Layer, after = 0, k = 1, at?: V3) {
  const def = SOUNDS.get(name);
  if (!def) return;
  const o: PlayOpts = { volume: volume * k, pitch };
  if (after + delay > 0) o.delay = after + delay;
  if (cutoff) o.cutoff = cutoff;
  if (at) o.at = at;
  queue.push({ fam: familyOf(name), def, o });
}

function doors(queue: Queued[], v: Vehicle) {
  const w = weight(v);
  for (let i = queue.length - 1; i >= 0; i--) {
    const q = queue[i], n = q.def.name;
    const from = q.o.at ?? undefined;
    if ((from && !lateSlam(q.o)) || (n !== 'car_door' && n !== 'car_door_open')) continue;
    const shut = n === 'car_door', vol = q.o.volume ?? 1, at = q.o.delay ?? 0;
    q.o = { ...q.o, volume: vol * (1 + 0.15 * w), pitch: (q.o.pitch ?? 1) * (1 - (shut ? 0.2 : 0.16) * w) };
    if (shut) {
      add(queue, ['land', 0.55, 0.7, 0.04, 900], at, w * vol, from);
      add(queue, ['impact_metal', 0.16, 0.6, 0.05, 1800], at, w * vol, from);
    } else add(queue, ['impact_soft', 0.4, 0.75, 0.15, 1400], at, w * vol, from);
  }
}

function footfall(queue: Queued[], i: number, w: number) {
  add(queue, ['step_metal', 1.5, i % 2 ? 0.98 : 0.88, 0]);
  add(queue, ['impact_soft', 0.3, 0.9, 0.01, 1200], 0, 0.6 + 0.4 * w);
}

const groundAt = (ctx: Ctx, p: V3) => surfaceOf(ctx.services.world?.surfaceAt?.(p.x, p.z, p.y + 0.5)) ?? 'asphalt';

function tread(ctx: Ctx, queue: Queued[], [, what, k]: Cue, t: Trip, p: V3, at?: V3) {
  const w = weight(t.v), g = groundAt(ctx, p), soft = /grass|leaves|dirt|sand|snow|gravel/.test(g), from = queue.length;
  switch (what) {
    case 'metal': add(queue, ['step_metal', 1.5, t.foot++ % 2 ? 0.98 : 0.88, 0], 0, k, at); add(queue, ['impact_soft', 0.3, 0.9, 0.01, 1200], 0, k * (0.6 + 0.4 * w), at); break;
    case 'floor': add(queue, ['step_metal', 1.1, 0.78, 0, 3000], 0, k, at); add(queue, ['impact_soft', 0.3, 0.8, 0.01, 900], 0, k, at); break;
    case 'ground': add(queue, [`step_${g}`, 1.3, 0.95, 0], 0, k, at); if (k >= 1) add(queue, ['land', 0.1 + 0.3 * w, 1.05, 0], 0, 1, at); break;
    case 'hop': add(queue, [soft ? 'touchdown_soft' : 'touchdown_hard', 0.7, 1, 0], 0, k, at); add(queue, [`step_${g}`, 1.4, 0.95, 0], 0, k, at); break;
    case 'drop': add(queue, [soft ? 'touchdown_soft' : 'touchdown_hard', 1, 0.95, 0], 0, k, at); add(queue, [`step_${g}`, 1.5, 0.9, 0], 0, k, at); add(queue, [soft ? 'scuff_soft' : 'scuff_hard', 1.5, 0.9, 0.06], 0, k, at); break;
    case 'scuff': add(queue, [soft ? 'scuff_soft' : 'scuff_hard', 1.3, 1.05, 0], 0, k, at); add(queue, [`step_${g}`, 1, 1, 0.05], 0, k, at); break;
    default: { const never: never = what; void never; }
  }
  for (let i = from; i < queue.length; i++) queue[i].o.force = true;
}

function others(ctx: Ctx, queue: Queued[], t: Trip, m?: Partial<Mixer>) {
  const q = t.entering ? takeoverAt(t.v) : null;
  if (q && t.takeover !== q) {
    t.takeover = q; t.taken = new Treads(takeoverCues(q), 1, q.t);
    if (m?.prewarm) prepare(m as Mixer, WARM_TAKEOVER);
  }
  if (q && q.t < q.T.open && ctx.time - t.since < LATCH) {
    const i = queue.findIndex((s) => !s.o.at && s.def.name === 'car_door_open');
    if (i >= 0) t.latch = queue.splice(i, 1)[0];
  } else if (t.latch) { if (q) queue.push(t.latch); t.latch = null; }
  if (q && q.going) for (let c = t.taken!.due(q.t); c; c = t.taken!.due(q.t)) {
    const p = spot(t.v, q.touch.x, q.ground + 0.1, q.touch.z);
    tread(ctx, queue, c, t, p, c[3] ? p : undefined);
  }
  const crew = t.entering ? crewAt(t.v) : null;
  if (crew) {
    const up = crewAscent(crew);
    if (t.crewOf !== crew) { t.crewOf = crew; t.crew = new Treads(treadsOf(crew), -1, up); }
    for (let c = t.crew!.due(up); c; c = t.crew!.due(up)) {
      const p = spot(t.v, crew.land.x, crew.ground + 0.1, crew.land.z);
      tread(ctx, queue, [c[0], c[1], c[2] * 0.85], t, p, p);
    }
  }
}

export function cabSound(ctx: Ctx, queue: Queued[], m?: Partial<Mixer>) {
  const P = ctx?.services?.player as (PlayerService & Boarder) | undefined;
  if (!P) return;
  let st = states.get(queue);
  if (!st) {
    states.set(queue, (st = { trip: null, warm: false }));
    const s = st;
    const begin = (v: Vehicle | undefined, entering: boolean) => {
      if (!v || !tallCab(v)) { s.trip = null; return; }
      const hip = cabSeat(v), body = P.character?.object?.position;
      const feet = entering ? body : P.position, ground = feet ? Math.min(0.5, Math.max(-0.5, feet.y - v.position.y)) : 0;
      s.trip = { v, entering, since: ctx.time, climbing: cabSeated(P, entering) !== null, steps: hip >= HIGH ? TWO : ONE, done: 0, last: -9, ground, rise: Math.max(0.3, hip - HIPS - ground), landed: false, mine: null, crew: null, crewOf: null, taken: null, takeover: null, latch: null, foot: 0 };
      const k = cabSeated(P, entering);
      if (k !== null) { const u = stretch(k); while (s.trip.done < s.trip.steps.length && passed(s.trip, u)) s.trip.done++; }
    };
    ctx.events?.on?.('vehicle:enter', (e) => begin(e?.vehicle, true));
    ctx.events?.on?.('vehicle:exit', (e) => begin(e?.vehicle, false));
  }
  if (!st.warm && (st.trip || tallCab(ctx.services.vehicles?.offered))) {
    st.warm = true;
    if (m?.prewarm) prepare(m as Mixer, WARM);
  }
  const t = st.trip;
  if (!t) return;
  if (ctx.time - t.since > LINGER) { st.trip = null; return; }
  others(ctx, queue, t, m);
  doors(queue, t.v);
  if (!t.climbing) return;
  const k = cabSeated(P, t.entering);
  if (k === null) { t.climbing = false; return; }
  if ((P.climbAt ?? 0) < 0) return;

  if (!t.entering) for (let i = queue.length - 1; i >= 0; i--) if (!queue[i].o.at && queue[i].def.name.startsWith('step_')) queue.splice(i, 1);

  const a = ascentAt(t.v);
  if (a && a.up === t.entering) {
    const up = ascent(a, !!a.way);
    t.mine ??= new Treads(treadsOf(a), a.up ? 1 : -1, up); t.landed = true;
    for (let c = t.mine.due(up); c; c = t.mine.due(up)) tread(ctx, queue, c, t, P.position ?? t.v.position);
    return;
  }

  const s = truckStepsAt(t.v, P.character?.object);
  if (s && s.entering === t.entering) {
    t.mine ??= new Treads(truckCues(s.course), 1, s.u);
    for (let c = t.mine.due(s.u); c; c = t.mine.due(s.u)) tread(ctx, queue, c, t, P.position ?? t.v.position);
    return;
  }

  if (t.mine) return;
  const u = share(t, P, k);
  if (t.done < t.steps.length && passed(t, u) && ctx.time - t.last >= GAP) {
    footfall(queue, t.done++, weight(t.v));
    t.last = ctx.time;
  } else if (!t.entering && !t.landed && u <= 0.03 && ctx.time - t.last >= GAP) {
    t.landed = true;
    const p = P.position ?? t.v.position, g = surfaceOf(ctx.services.world?.surfaceAt?.(p.x, p.z, p.y + 0.5)) ?? 'asphalt';
    add(queue, [`step_${g}`, 1.3, 0.95, 0]);
    add(queue, ['land', 0.35 * weight(t.v) + 0.1, 1.05, 0]);
  }
}

const stretch = (seated: number) => Math.min(1, Math.max(0, (seated - LOW) / (TOP - LOW)));

function share(t: Trip, P: PlayerService, seated: number) {
  const by = stretch(seated);
  const body = P.character?.object;
  if (!body?.visible || !body.position) return by;
  const up = Math.min(1, Math.max(0, (body.position.y - t.v.position.y - t.ground) / t.rise));
  return t.entering ? Math.max(up, Math.max(0, (by - 0.5) / 0.5)) : Math.min(up, Math.min(1, by / 0.5));
}
const passed = (t: Trip, u: number) => (t.entering ? u >= t.steps[t.done] : u <= t.steps[t.steps.length - 1 - t.done]);
