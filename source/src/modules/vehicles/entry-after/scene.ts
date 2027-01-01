import { peacefulStarts } from '../../player/peaceful-start/start.ts';
import { GROUP, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Anim } from '../../characters/api.ts';
import type { Actor, ActorHit } from '../../pedestrians/api.ts';
import type { EngageOptions, Fighter, MeleeEnd } from '../../player/api.ts';
import type { After, Beat } from '../carin/api.ts';
import { jacking } from '../carin/state.ts';
import type { DoorGrip, VehicleDoor } from '../dooranim/api.ts';
import { makeRoom, stillDown } from '../entry-cross/room.ts';
import { answerPunch, breakOff } from '../entry-riders/provoke.ts';
import { awayFromDoor, curbFromDoor, doorstep, fleeDoor, type Doorstep } from '../entry-slide/busflee.ts';
import { heed } from '../njack/heed.ts';
import { streetAt } from '../njack/refuge.ts';
import { frame, spot } from '../roadlife/state.ts';
import type { Car } from '../vehicle.ts';
import * as L from './lines.ts';
import { stepUp } from './step.ts';

const REACT = 2.8, LINGER = 0.3;
const SAFE = 22, TOO_NEAR = 7;
const WARY = 6.5;
const NEAR = 10, LOST = 26;
export const TERMS: EngageOptions = { difficulty: 'easy', crime: false, leash: 16, downFor: 3, spare: 30 };
export const BOUT = 18, LULL = 8, LONGEST = 45;
export const COOL = 20;

const shown = new WeakSet<Car>();
export function staged(v: Car) { if (jacking()?.v === v) shown.add(v); else shown.delete(v); }

interface Nerve { fighter: Fighter | null; open: boolean; struck: boolean; ready?: boolean; opened?: Fighter; dares?: () => boolean }
const nerves = new WeakMap<Actor, Nerve>();
export function standsGround(a: Actor | null, h: ActorHit) {
  const n = a && h.cause === 'punch' ? nerves.get(a) : undefined;
  if (!n || !peacefulStarts() || !(n.fighter || (n.open && (n.dares?.() ?? true)))) return false;
  n.struck = true;
  breakOff(a!);
  return true;
}
const cooled = new WeakMap<Ctx, number>();

const gap = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const copy = (p: V3): V3 => ({ x: p.x, y: p.y, z: p.z });
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const cut = (b: Beat, stop: () => boolean): Beat => ({ dur: b.dur, until: () => stop() || !!b.until?.() });

class Scene {
  readonly ctx: Ctx; readonly v: Car; readonly a: Actor; readonly k: After;
  readonly from: V3;
  readonly step: Doorstep | null;
  constructor(k: After) {
    this.k = k; this.ctx = k.ctx; this.v = k.v; this.a = k.a;
    this.from = copy(k.v.position); this.step = doorstep(k.v, k.a.position);
  }
  get now() { return this.ctx.time ?? 0; }
  get me() { return this.ctx.services.player; }
  get far() { return gap(this.a.position, this.me.position); }
  say(list: readonly string[]) { this.a.say(L.line(this.ctx, L.linesFor(this.v.kind, list))); }
  clip(name: string) { return this.ctx.services.characters?.clipInfo?.(name as Anim) ?? null; }
  act(name: string, fallback: string, max = 1.6, look: V3 = this.me.position): Beat {
    const b = this.k.act(name, fallback, look, max);
    return { dur: Math.min(b.dur, max) };
  }
  hold(name: string, fallback: string, dur: number, look: V3 = this.me.position): Beat {
    this.a.play((this.clip(name) ? name : fallback) as Anim);
    this.a.face(look);
    heed(this.a, look, look === this.me.position);
    return { dur };
  }
  inStreet(p: V3 = this.a.position) { return !!this.ctx.geo && !!streetAt(this.ctx.geo, p.x, p.z); }
  clear(a: V3, b: V3, mask: number = GROUP.static | GROUP.prop | GROUP.vehicle) {
    const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
    return d < 0.05 || !this.ctx.physics?.raycast({ x: a.x, y: a.y + 1, z: a.z }, { x: dx / d, y: 0, z: dz / d }, d + 0.4, mask);
  }
  open(p: V3) { return !this.ctx.geo?.buildingAt?.(p.x, p.z); }
  *go(to: V3, speed: number, max: number, within = 0.6, stop?: () => boolean): Generator<Beat> {
    heed(this.a, undefined, false);
    const b = this.k.go(to, speed, max, within);
    yield stop ? cut(b, stop) : b;
    this.a.stop();
  }
  *flee(distance: number, time: number): Generator<Beat> {
    heed(this.a, undefined, false);
    const a = this.a, off = this.step && fleeDoor(this.step, this.ctx, this.v, a, this.me.position, distance, time, (q) => this.k.curb(q));
    if (off) yield off;
    else if (a.flee) {
      let over = false;
      a.play('idle');
      void a.flee(() => this.me.position, { speed: 5.2, distance, time }).then(() => { over = true; });
      yield { dur: time + 0.5, until: () => over || a.state === 'idle' };
    } else yield this.k.flee(copy(this.me.position), distance, time);
    a.stop();
  }
  *toCurb(speed = 2.4): Generator<Beat> {
    const p = this.a.position;
    if (!this.inStreet(p)) return;
    const c = this.step ? curbFromDoor(this.step, this.ctx, this.v, this.me.position, p, (q) => this.k.curb(q)) : this.k.curb(p);
    if (c) yield* this.go(c, speed, 10);
  }

  *react(overlaid: boolean): Generator<Beat> {
    const angry = this.k.plan.angry, name = angry ? 'jack_angry' : 'jack_fear', info = this.clip(name);
    if (overlaid) {
      this.a.play('idle'); this.a.face(this.me.position); heed(this.a, this.me.position, true);
      yield { dur: info ? Math.min(REACT, info.duration + LINGER) - 0.2 : REACT - 0.3 };
      return;
    }
    yield this.act(name, angry ? 'angry' : 'startle', angry ? 2.2 : 2);
  }
}

export function* timid(k: After, overlaid: boolean): Generator<Beat> {
  const s = new Scene(k);
  s.say(L.SCARED);
  yield* s.react(overlaid);
  yield* s.flee(SAFE, 6);
  yield* s.toCurb(3.6);
  for (let i = 0; ; i++) {
    const chased = () => i < 2 && s.far < TOO_NEAR;
    if (!chased()) {
      yield cut(s.act('look_around', 'idle', 1), chased);
      s.say(L.CALLING);
      yield cut(s.hold('phone_call', 'phone', 4), chased);
      if (!chased()) break;
    }
    s.say(L.AGAIN);
    yield* s.flee(SAFE + 8, 6);
    yield* s.toCurb(3.6);
  }
  yield* k.report();
}

function backOff(s: Scene): V3 | null {
  const p = s.a.position, m = (s.step && awayFromDoor(s.step, s.v, s.me.position, p)) || s.me.position, d = gap(p, m);
  const curb = s.step ? curbFromDoor(s.step, s.ctx, s.v, s.me.position, p, (q) => s.k.curb(q)) : s.k.curb(p);
  if (curb && s.inStreet(p) && gap(curb, m) >= Math.max(WARY - 1, d + 1.5) && gap(curb, p) < 12) return curb;
  const dir = d > 0.1 ? Math.atan2(p.x - m.x, p.z - m.z) : 0, step = clamp(WARY - d, 2.5, 5);
  let fallback: V3 | null = null;
  for (const turn of [0, 0.6, -0.6, 1.1, -1.1]) {
    const q = { x: p.x + Math.sin(dir + turn) * step, y: p.y, z: p.z + Math.cos(dir + turn) * step };
    if (!s.open(q) || !s.clear(p, q)) continue;
    if (!s.inStreet(q)) return q;
    const c = s.k.curb(q);
    if (c && gap(c, m) > d + 1.5 && gap(c, p) < 10) return c;
    fallback ??= q;
  }
  return fallback;
}

export function* wary(k: After, overlaid: boolean): Generator<Beat> {
  const s = new Scene(k);
  k.a.say(k.line);
  yield* s.react(overlaid);
  const crowded = () => !s.me.vehicle && s.far < 3;
  for (let i = 0; i < 2; i++) {
    const to = s.far < WARY + 2 ? backOff(s) : null;
    if (to) {
      s.say(i ? L.KEEP_BACK : L.PROTEST);
      yield* s.go(to, 2.2, 5);
    } else if (!i) s.say(L.PROTEST);
    yield cut(s.act(i ? 'shake_head' : 'point', 'talk', 1.5), crowded);
    yield cut(s.hold(i ? 'calm_down' : 'angry', 'talk', 2.2), crowded);
    if (!crowded()) break;
  }
  yield s.act('shrug', 'idle', 1.3);
  yield* k.report();
}

interface Post { at: V3; face: V3; side: number; door: VehicleDoor | null }

 
const half = (v: Car) => [Math.max(v.spec.w, v.size?.x || 0) / 2, Math.max(v.spec.l, v.size?.z || 0) / 2];

function post(s: Scene, side: number, open = false): Post {
  const v = s.v, [hw, hl] = half(v);
  const near = v.doors?.near?.(side * Math.max(0.3, Math.abs(v.seat.x)), v.seat.z) ?? null;
  const door = near && Math.sign(near.center.x) === side ? near : null;
  const mid = door ? door.center.z : v.seat.z, rear = door ? mid + door.length / 2 : mid + 0.5;
  const seat = door ? door.seat.z : v.seat.z, z = clamp(open ? rear + 0.2 : clamp(seat, mid - 0.3, rear), -hl + 0.4, hl - 0.4), y = s.a.position.y;
  return { at: { ...spot(v, side * (hw + 0.42), 0, z), y }, face: { ...spot(v, open ? v.seat.x : 0, 0, open ? seat : z), y }, side, door };
}

export function* bold(k: After, overlaid: boolean): Generator<Beat> {
  if (!peacefulStarts()) { yield* wary(k, overlaid); return; }
  const s = new Scene(k), { a, ctx } = s;
  const nerve: Nerve = { fighter: null, open: false, struck: false };
  nerves.set(a, nerve);
  const dares = (nerve.dares = nerveOf(s).dares);
  yield* answerPunch(ctx, a, dare(s, nerve, overlaid), TERMS, () => nerves.get(a) === nerve && nerve.open && !nerve.fighter && dares(),
    (f) => { nerve.fighter = nerve.opened = f; nerve.struck = true; nerve.open = false; },
    function* () { yield* scuffle(s, nerve); nerves.delete(a); yield* s.toCurb(); yield* k.report(); });
}

function nerveOf(s: Scene) {
  const { a, ctx } = s, S = ctx.services;
  const afoot = () => !s.me.vehicle && s.me.mode === 'foot' && !s.me.dead;
  const fair = () => peacefulStarts() && !!s.me.melee && !s.me.melee.hostile.length && !S.activities?.active && (S.police?.level ?? 0) < 3
    && (ctx.state?.health ?? 100) > TERMS.spare! + 5 && s.now >= (cooled.get(ctx) ?? -1);
  const dares = () => afoot() && fair() && !s.me.swimming && !S.interiors?.inside && s.far < NEAR && Math.abs(s.me.position.y - a.position.y) < 2;
  return { afoot, fair, dares };
}

function* dare(s: Scene, nerve: Nerve, overlaid: boolean): Generator<Beat> {
  const { k, a, v, ctx } = s, S = ctx.services, { afoot, fair, dares } = nerveOf(s);
  nerve.open = fair();
  const seated = () => v.alive && s.me.vehicle === v;
  const parked = () => seated() && Math.abs(v.speed || 0) < 1.5 && gap(v.position, s.from) < 4;
  const left = () => !parked();

  a.say(k.line);
  yield* s.react(overlaid);

  let at: Post | null = null, pulls = false;
  if (parked()) {
    const own = v.seat.x > 0.2 ? 1 : -1, [lx, lz] = frame(v, a.position.x, a.position.z), here = Math.sign(lx) || own;
    const [hw, hl] = half(v), y = a.position.y, walls = GROUP.static | GROUP.prop;
    const roll = L.luck(ctx).rng(), swings = (side: number) => post(s, side).door?.motion === 'swing' && roll < 0.6;
    let way: V3[] = [];
    at = post(s, own, (pulls = swings(own)));
    if (here !== own) {
      const round = (end: number) => {
        const z = end * (hl + 0.8), x = hw + 0.6, legs = [spot(v, here * x, 0, lz), spot(v, here * x, 0, z), spot(v, -here * x, 0, z), at!.at].map((q) => ({ ...q, y }));
        return v.spec.l < 7 && legs.every((q, n) => !n || s.clear(legs[n - 1], q)) ? legs.slice(1, 3) : null;
      };
      const end = lz < -1 ? -1 : 1, legs = round(end) ?? round(-end);
      if (legs) way = legs; else at = post(s, here, (pulls = swings(here)));
    }
    if (gap(a.position, at.at) > 0.2) {
      heed(a, undefined, false);
      const led = (way.length || (gap(a.position, at.at) < 5 && s.clear(a.position, at.at, walls))) ? stepUp(a, [...way, at.at], way.length ? 3.4 : 2.6, left) : null;
      if (led) yield led;
      else for (const q of [...way, at.at]) if (parked()) yield* s.go(q, 3, 3, q === at.at ? 0.2 : 0.7, left);
    }
    if (gap(a.position, at.at) > 1.3) at = null;
  }

  const strike = function* (name: string, fallback: string, sound: string, volume: number, pitch = 1, max = 1): Generator<Beat> {
    const b = s.act(name, fallback, max, at!.face), hit = Math.min(b.dur * 0.7, s.clip(name)?.impact ?? b.dur * 0.4);
    yield cut({ dur: hit }, left);
    if (left()) return;
    S.audio?.play(sound, { at: a.position, volume, pitch });
    if (v.spec.mass < 6000) v.rollV += at!.side * 0.12;
    s.me.shake?.(0.06);
    ctx.input?.rumble?.(0.15, 70);
    yield cut({ dur: b.dur - hit }, left);
    a.play('idle');
  };

  if (at && parked()) {
    s.say(L.TUG);
    const door = at.door;
    const grip: DoorGrip | null = pulls && door ? v.doors.use({ x: door.center.x, z: door.center.z }, { entering: true, seconds: 2.5, keys: [0, 0.15, 0.82, 1] }) : null;
    if (grip) {
      yield* strike('interact', 'interact', 'body_rustle', 1, 1, 0.45);
      if (parked()) yield* strike('receive', 'interact', 'body_rustle', 1.3);
      if (parked()) yield* strike('shove', 'punch', 'body_rustle', 1.3, 0.9);
      grip.release();
    } else {
      yield* strike('interact', 'interact', 'door_locked', 1, 1, 0.7);
      if (parked()) yield* strike('interact', 'interact', 'door_locked', 1, 1.1, 0.7);
    }
    if (parked()) s.say(L.BANG);
    for (let i = 0; i < (grip ? 2 : 3) && parked(); i++) yield* strike(i === 1 ? 'shove' : 'punch', 'punch', 'knock', 1.3, 0.8 + i * 0.08);
    if (parked()) yield cut(s.hold('angry', 'talk', 2, at.face), left);
    a.play('idle');
  }

  if (seated() && !parked() && s.far < LOST) {
    s.say(L.CHASE);
    const side = Math.sign(frame(v, a.position.x, a.position.z)[0]) || -1, [hw, hl] = half(v);
    heed(a, undefined, false);
    const caught = () => Math.abs(v.speed) < 1.5 && Math.abs(frame(v, a.position.x, a.position.z)[1]) < hl;
    for (let i = 0; i < 4 && seated() && s.far < LOST && !(i && caught()); i++) {
      const lz = frame(v, a.position.x, a.position.z)[1], back = v.speed < 0 ? -1 : 1;
      const on = back * Math.max(back * lz - 8, 0);
      yield cut(k.go({ ...spot(v, side * (hw + 1.3), 0, on), y: a.position.y }, 5, 0.8, 0.5), () => !seated() || s.far > LOST);
    }
    a.stop();
    if (!dares()) {
      yield cut(s.act('point', 'talk', 1.4), dares);
      yield cut(s.hold('catch_breath', 'idle', 1.8), dares);
    }
  }

  const room = !seated() && afoot() && s.far < NEAR ? makeRoom(ctx, v, a, dares(), () => !afoot()) : null;
  if (room) { nerve.ready = room.guarded; if (nerve.ready) s.say(L.SQUARE); yield room.beat; }
  if (!nerve.ready && !seated() && s.me.boarding && s.far < NEAR) yield cut(s.hold('angry', 'talk', 2.5), () => !s.me.boarding);

  const fights = dares();
  if (!fights) room?.done();
  if (fights) yield* scuffle(s, nerve, room?.done);
  else if (!seated() && s.far < NEAR) {
    s.say(L.TUG);
    yield s.act('point', 'talk', 1.6);
    yield s.hold('angry', 'talk', 3);
  }
  nerves.delete(a);
  yield* s.toCurb();
  yield* k.report();
}

function* scuffle(s: Scene, nerve: Nerve, handed?: (passed: boolean) => void): Generator<Beat> {
  const { a, ctx } = s, me = s.me, M = me.melee!;
  const gone = () => !!me.vehicle || me.mode !== 'foot' || !!me.dead || s.far > NEAR + 4;
  if (!nerve.ready) s.say(L.SQUARE);
  if (!nerve.opened) {
    if (!nerve.struck && !nerve.ready) yield cut(s.act('point', 'talk', 1), () => gone() || nerve.struck);
    if (!gone() && !nerve.ready && s.far > 3) yield* s.go(copy(me.position), 4, 2.5, 2.2, gone);
    if (gone()) { handed?.(false); return; }
    heed(a, undefined, false);
    a.stop(); a.play('idle');
  }
  const f = nerve.opened ?? M.engage(a, { ...TERMS, passive: !nerve.struck });
  handed?.(!!f);
  if (!f) { yield s.hold('angry', 'talk', 2.5); return; }
  nerve.fighter = f; nerve.open = false;
  cooled.set(ctx, s.now + LONGEST + COOL);
  let why: MeleeEnd | null = null;
  void f.done.then((w) => { why = w; });
  const over = () => !peacefulStarts() || why !== null || gone() || (ctx.services.police?.level ?? 0) >= 3 || (ctx.state?.health ?? 100) <= TERMS.spare!;
  if (!nerve.struck) {
    yield cut({ dur: 1.2 }, () => over() || nerve.struck);
    if (!over()) M.engage(a, { passive: false });
  }
  const t0 = s.now;
  let last = -Infinity, left = f.health;
  const spent = () => {
    if (f.health < left) last = s.now;
    left = f.health;
    return s.now - t0 >= BOUT && s.now - last > LULL;
  };
  yield cut({ dur: LONGEST }, () => over() || spent());
  const rising = () => f.state === 'rising' || f.state === 'down' || f.state === 'out';
  if (why === null && !gone()) yield { dur: 6, until: () => why !== null || !rising() };
  if (why === null) f.release();
  cooled.set(ctx, s.now + COOL);
  const end = (why ?? 'released') as MeleeEnd;
  nerve.fighter = null;
  if (end === 'gone' || a.state === 'removed') return;
  if (end === 'ko') {
    yield { dur: TERMS.downFor! + 4, until: () => !stillDown(f) };
    yield { dur: 0.3 };
    s.say(L.BEATEN);
    yield* s.flee(25, 6);
    return;
  }
  if (end === 'player_down' || (ctx.state?.health ?? 100) <= TERMS.spare!) { s.say(L.GLOAT); yield s.act('cheer_pump', 'cheer', 1.6); return; }
  s.say(L.ENOUGH);
  yield s.hold('catch_breath', 'idle', 1.6);
}

export const wasStaged = (v: Car) => { const was = shown.has(v); shown.delete(v); return was; };
