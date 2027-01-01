import type { Object3D } from 'three/webgpu';
import type { Ctx } from '../../../core/types.ts';
import { cabDoor } from '../../characters/animcarinb/cab.ts';
import { beHeard } from '../../hud/njack/heard.ts';
import type { JackView, Plan, Temper } from '../carin/api.ts';
import { jacking, keepPlan, keptPlan, keptWay } from '../carin/state.ts';
import { coming } from '../entry-cover/reach.ts';
import { driverOf, saidBy, speakerFor } from '../occupant.ts';
import { frame } from '../roadlife/state.ts';
import type { Car } from '../vehicle.ts';
import { planEarly } from './plan.ts';
import { GIVE, showAlarm, type Alarmed } from './pose.ts';
import { linesOf, reactionTo, type Reaction } from './react.ts';
import { coverTheftOff } from '../peaceful-cover/off.ts';

interface Walk { readonly car: Car | null; readonly side?: number }
type Leaver = { climb: { c: { object: Object3D }; t?: number } | null };
type Thief = { boarding?: unknown; climbAt?: number; character?: { object: Object3D } };

const HONK = 0.16, SHOUT = 0.08, SHOUT_AFTER = 0.4;
const SETTLE = 0.5;
const AGAIN = 4;
const MOST = 1.75;
const BRIEF = 0.3;

let live: Alarm | null = null;
export function alarmTaken(v: Car, d: Leaver) { live?.take(v, d); }

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

interface Now extends Alarmed {
  plan: Plan; honked: boolean; said: boolean; over: boolean; fresh: boolean;
  d: Leaver | null; j: JackView | null; since: number;
}

export class Alarm {
  private ctx: Ctx;
  private walk: Walk;
  private rng: () => number;
  private now: Now | null = null;
  private due: { v: Car; d: Leaver; j: JackView; at: number; seen: boolean } | null = null;
  private heardAt = new WeakMap<object, number>();
  private last: Partial<Record<Temper, string>> = {};

  constructor(ctx: Ctx, walk: Walk) { this.ctx = ctx; this.walk = walk; this.rng = ctx.rng('entry-alarm'); live = this; }

  get showing(): Reaction | null { return this.now && (!this.now.over || this.now.waits) ? this.now.how : null; }
  private get thief() { return this.ctx.services.player as Ctx['services']['player'] & Thief; }

  private across(v: Car) {
    const way = keptWay(v), P = this.thief;
    const side = way ? way.side : P?.boarding === undefined || (v.spec.l >= 7 && !cabDoor(v)) ? 0 : this.walk.side ?? 0;
    return !!side && -side * (v.seat?.x || -1) > 0;
  }

  private begin(v: Car, plan: Plan) {
    const how = reactionTo(plan, this.rng(), this.rng());
    const quiet = this.ctx.time - (this.heardAt.get(v) ?? -Infinity) < AGAIN;
    const free = (v.seat?.x || -1) < 0 ? 1 : 0;
    this.now = { v, plan, how, t: 0, w: 1, yaw: 0, free, heir: null, gone: 0, fade: 0.3, honked: quiet, said: quiet, over: false, fresh: true, d: null, j: null, since: 0 };
    showAlarm(this.now);
    return this.now;
  }

  private end() { this.now = null; showAlarm(null); }

  take(v: Car, d: Leaver) {
    if (coverTheftOff()) return;
    const shown = jacking(), j = shown?.v === v ? shown : null, a = this.now;
    this.due = null;
    if (a?.v === v && !a.heir && d.climb) { this.hand(a, d, j); return; }
    if (a?.v === v) this.end();
    if (j && d.climb && j.plan.style !== 'scramble') this.due = { v, d, j, at: this.ctx.time, seen: false };
  }

  private hand(a: Now, d: Leaver, j: JackView | null) {
    a.over = true; a.d = d; a.j = j; a.heir = d.climb!.c.object; a.since = this.ctx.time;
    a.waits = !!j;
  }

  private line(t: Temper) {
    const all = linesOf(t).filter((l) => l !== this.last[t]);
    return (this.last[t] = all[Math.floor(this.rng() * all.length) % all.length]);
  }

  private honk(v: Car, name: string) {
    const A = this.ctx.services.audio, heavy = v.kind === 'truck' || v.kind === 'bus' || v.kind === 'firetruck', cart = /\bcart\b/i.test(v.name ?? '');
    const at = { x: v.position.x, y: v.position.y + 1, z: v.position.z }, pitch = 0.92 + (v.id % 7) * 0.03;
    if (v.driver === 'player') A?.play(heavy ? 'horn_truck' : cart ? 'horn_scooter' : name, { at, volume: 0.9, pitch });
    else if (name !== 'horn' && !heavy && !cart && A?.ready && A.has?.(name)) A.play(name, { at, volume: 0.9, pitch });
    else this.ctx.events.emit('vehicle:horn', { vehicle: v });
  }

  private shout(v: Car, how: Reaction) {
    const at = { x: v.position.x, y: v.position.y, z: v.position.z };
    beHeard(at);
    const who = driverOf(this.ctx.services.characters, v);
    this.ctx.events.emit('ped:say', { text: this.line(how.temper), x: at.x, y: at.y + v.size.y + 0.4, z: at.z, ped: speakerFor(v.id, at, who), ...saidBy(who), kind: how.tone });
  }

  private rouse() {
    const q = this.due!;
    if (!q.seen) { q.seen = true; return; }
    this.due = null;
    if (jacking() !== q.j || q.d.climb?.t !== 0 || !coming(this.ctx, q.v, this.ctx.time - q.at) || -(this.thief.climbAt ?? 0) < BRIEF) return;
    if (this.now) this.stop();
    this.hand(this.begin(q.v, q.j.plan), q.d, q.j);
    this.now!.since = q.at;
  }

  update(dt: number) {
    if (coverTheftOff()) { this.due = null; if (this.now) this.end(); return; }
    const car = this.walk.car;
    if (this.due) this.rouse();
    if (!car && !this.now) return;
    if (car && (this.now?.v !== car || this.now.over)) { if (this.now) this.stop(); this.begin(car, planEarly(this.ctx, car, this.rng() < 0.6, this.across(car))); }
    const a = this.now;
    if (!a) return;
    const v = a.v;
    a.t += dt;
    if (a.heir) {
      if (a.j) {
        const k = a.d!.climb;
        if (!v.alive || !k || k.c.object !== a.heir || jacking() !== a.j) { this.end(); return; }
        if (a.waits && ((k.t ?? 1) > 0 || !coming(this.ctx, v, this.ctx.time - a.since))) a.waits = false;
        if (a.waits) {

          const held = k.c as { owed?: number };
          if (typeof held.owed === 'number') held.owed = Math.min(0.5, held.owed + dt);
          this.follow(a, this.thief.character?.object.position ?? this.thief.position, dt);
          return;
        }
        a.gone += dt;
        if (a.clock === undefined ? a.gone > a.fade : a.clock > GIVE[a.j.plan.style] || a.gone > 1.5) this.end();
        return;
      }
      if ((a.gone += dt) > a.fade || !v.alive) this.end();
      return;
    }
    if (car !== v && !a.over) this.stop();
    if (a.over) {
      a.w -= dt / SETTLE;
      if (a.w <= 0 || !v.alive) this.end();
      return;
    }
    this.follow(a, this.thief.position, dt);
  }

  private follow(a: Now, p: { x: number; z: number }, dt: number) {
    const v = a.v, [x, z] = frame(v, p.x, p.z);
    let want = Math.atan2(-(x - v.seat.x), -(z - v.seat.z));
    if (Math.abs(a.yaw) > 1.2 && want * a.yaw < 0 && Math.abs(want) > 2.3) want = Math.sign(a.yaw) * MOST;
    want = Math.max(-MOST, Math.min(MOST, want));
    a.yaw = a.fresh ? want : a.yaw + Math.max(-9 * dt, Math.min(9 * dt, wrap(want - a.yaw)));
    a.fresh = false;

    const { how } = a;
    if (!a.honked && how.horn && a.t >= HONK) { a.honked = true; this.heardAt.set(v, this.ctx.time); this.honk(v, how.horn); }
    if (!a.said && how.shouts && a.t >= (how.horn ? SHOUT_AFTER : SHOUT)) { a.said = true; this.heardAt.set(v, this.ctx.time); this.shout(v, how); }
  }

  private stop() {
    const a = this.now!;
    a.over = true;
    if (keptPlan(a.v) === a.plan) keepPlan(a.v, null);
  }
}
