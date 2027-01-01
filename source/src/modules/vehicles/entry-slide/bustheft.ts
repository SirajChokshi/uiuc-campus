
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Anim, Appearance, Character } from '../../characters/api.ts';
import { beHeard } from '../../hud/njack/heard.ts';
import type { Actor, SayKind } from '../../pedestrians/api.ts';
import type { CamInput } from '../../player/camera.ts';
import { offLine, rounds, type HeldSeat } from '../../player/entry-seats/driverwalk.ts';
import type { Drive, Rider } from '../../player/ncam/buswalk.ts';
import { gap, type BusSide, type P2 } from '../../player/ncam/busway.ts';
import type { DoorSide, Vehicle } from '../api.ts';
import type { CabinSeat } from '../cabinfit/api.ts';
import type { Temper } from '../carin/api.ts';
import { keptPlan } from '../carin/state.ts';
import type { DoorGrip } from '../dooranim/api.ts';
import { pressed } from '../entry-struggle/haste.ts';
import { drivesAlone } from '../ngarage/alone.ts';
import { bodyFor, driverOf, leavingPassenger, noteBody, noteWalker, personOf, seatedPassenger, seenPerson, saidBy, speakerFor, type Person, onFoot } from '../occupant.ts';
import type { Car } from '../vehicle.ts';
import { floorOf, placesFor, Route, soften, type Doorway, type Floor, type Places } from './busfloor.ts';
import { act, unact, type Act, type Hands } from './buspose.ts';
import { coverTheftOff } from '../peaceful-cover/off.ts';
import { coverMayWalk } from '../peaceful-cover/wheel.ts';

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const toward = (a: P2, b: P2) => Math.atan2(a.x - b.x, a.z - b.z);
const turnTo = (from: number, to: number, most: number) => wrap(from + clamp(wrap(to - from), -most, most));
const near = (x: number, to: number, by: number) => x + clamp(to - x, -by, by);

const MANNER: Record<Temper, { sit: number; rise: number; pace: number; hands: Hands; tone: SayKind; lines: string[] }> = {
  timid: { sit: 0.28, rise: 0.36, pace: 3.1, hands: 'up', tone: 'panic', lines: ['Okay! Okay, I\'m getting off!', 'Take it! I\'m going!', 'Please, I\'m just the driver!'] },
  wary: { sit: 0.42, rise: 0.4, pace: 2.7, hands: 'stop', tone: 'annoyed', lines: ['Whoa, easy. I\'m getting off.', 'Alright, alright. Take the bus.', 'You can\'t even drive this thing.'] },
  bold: { sit: 0.32, rise: 0.34, pace: 3.2, hands: 'fist', tone: 'annoyed', lines: ['Get away from my bus!', 'Not on my route!', 'Back off, pal!'] },
};
const RIDERS = ['Whoa! Let me off!', 'I\'m getting off here!', 'Hey, I was riding that!', 'Nope. I\'ll walk.'];
const SQUARE = 0.26, YANK = 0.55;
const LIMIT = 9;
const GRACE = 1.5;

interface Door { at: V3; side: DoorSide; lx: number; lz: number }
interface Climb { c: Character; t: number; dur: number; door: Door; clip: Anim | null; rate: number; sx: number; sy: number; sz: number }
interface Walk {
  v: Vehicle; side: BusSide; entering: boolean; path: P2[]; marks: number[]; total: number; foot: number;
  low: number; far: number; d: number; pace: number; top: number; t: number; yaw: number; y: number;
  carried: boolean; hurried: boolean; swung: boolean; looked: boolean; driver?: HeldSeat;
}
type Walker = { w?: Walk | null };

class Leaver {
  readonly c: Character; readonly k: Act; readonly seat: CabinSeat;
  route: Route; door: Doorway;
  sill: number;
  readonly at: P2 = { x: 0, z: 0 };
  y = 0; yaw = 0; d = 0; pace = 0; ground: number;
  wait: number; rise: number; t = 0; up = false; done = false;
  look: Person; actor: Actor | null = null; swap = 0; n = 0;
  hold = Infinity;
  constructor(v: Car, c: Character, seat: CabinSeat, route: Route, door: Doorway, sill: number, ground: number, wait: number, rise: number, look: Person) {
    this.c = c; this.seat = seat; this.route = route; this.door = door; this.sill = sill; this.ground = ground; this.wait = wait; this.rise = rise; this.look = look;
    this.k = act(c.object, v.object);
    this.k.seat = { x: seat.at.x, y: seat.at.y, z: seat.at.z, yaw: seat.yaw || 0 };
    this.k.risen = 0;
    this.at.x = seat.at.x; this.at.z = seat.at.z; this.yaw = seat.yaw || 0; this.y = seat.at.y - 0.47;
  }
}

interface Scene {
  ctx: Ctx; v: Car; p: Rider; w: Walk; s: BusSide; floor: Floor; temper: Temper; haul: boolean;
  places: Places; foot: P2; inside: P2[]; approach: Route;
  driver: Leaver; climb: Climb; riders: Leaver[];
  me: Act; here: P2; hereY: number; d: number; pace: number; lean: number;
  t: number; rate: number; begun: boolean; freed: boolean; gone: boolean; over: boolean; live: boolean;
  post: number; squared: number; yanked: number;
  grip: DoorGrip | null; after: number; said: boolean; lead: ((dt: number, s: CamInput) => void) | null; mine: ((dt: number, s: CamInput) => void) | null;
  aim: number;
}

let due: { ctx: Ctx; v: Car; p: Rider; s: BusSide; path: readonly P2[] } | null = null;
let now: Scene | null = null;
const emptied = new WeakSet<Car>();
const climbs = new WeakMap<Climb, Scene>();

export function takeBus(ctx: Ctx, v: Car, drive: Drive, board: (d: Drive) => void) {
  if (coverTheftOff()) { if (coverMayWalk(v)) board(drive); return; }
  const C = ctx.services.characters;
  if (!C?.create || !C.seatOffset || !ctx.scene || !v.cabin?.seats?.[0]) { board(drive); return; }
  const p = ctx.services.player as unknown as Rider;
  const mine = () => (now && now.v === v && !now.live ? now : null);
  try {
    board({ planned: (s, path) => { drive.planned(s, path); due = { ctx, v, p, s, path }; }, other: () => (mine() ? null : drive.other()) });
  } finally { due = null; }
  const sc = mine();
  if (!sc) return;
  const w = (p.busWalk as unknown as Walker | undefined)?.w;
  if (!w || w.v !== (v as Vehicle) || !w.entering || !w.driver) { finish(sc); return; }
  sc.live = true; sc.w = w;
  sc.lead = p.cam.lead ?? null;
  sc.mine = (dt, c) => { sc.lead?.(dt, c); view(sc, dt, c); };
  p.cam.lead = sc.mine;
  sc.grip = v.doors.use('driver', { entering: true, seconds: 1, sound: false, keys: [0, 0.1, 0.9, 1], progress: () => (sc.over || !aboard(sc) ? 1 : 0.5) });
  steer(sc, 0);
}

export function leavesBus(v: Car, look: Appearance): Climb | null {
  if (coverTheftOff()) return null;
  const q = due;
  if (!q || q.v !== v) return null;
  const { ctx, p, s, path } = q, C = ctx.services.characters, w = (p.busWalk as unknown as Walker | undefined)?.w;
  if (!w || w.v !== (v as Vehicle) || w.side !== s) return null;
  if (!Array.isArray(w.marks) || !Array.isArray(w.path)) return null;
  const i = w.marks.findIndex((m) => Math.abs(m - w.foot) < 1e-3);
  if (i < 1 || i >= path.length - 1) return null;
  const asked = keptPlan(v)?.temper ?? 'wary', temper: Temper = Object.hasOwn(MANNER, asked) ? asked : 'wary';
  const haul = temper === 'bold' && !pressed(ctx, v, true);
  const foot = { ...path[i] };
  const places = placesFor(s, path.slice(0, i + 1), foot, w.low, haul, (l) => { const o = s.world(l, w.low); return !ctx.geo?.buildingAt?.(o.x, o.z); });
  if (!places) return null;
  if (now) finish(now);
  const floor = floorOf(ctx, v, s), seat = v.cabin!.seats[0], inside = path.slice(i + 1).map((o) => ({ x: o.x, z: o.z }));
  const inner = [...inside].reverse();
  inner[inner.length - 1] = { x: Math.min(inner[inner.length - 1].x, floor.front.top), z: s.door };
  const route = new Route([...soften(inner), ...places.exit]);
  let c = !v.riderMine && v.rider ? v.rider : null;
  const seated = !c && look.gender ? personOf(C, look, 'bus_driver', look, true) : driverOf(C, v);
  if (c) v.rider = null; else { c = bodyFor(C, seated); c.play('drive', 0); c.update(0.5); }
  const who = seenPerson(C, c, seated, 'bus_driver', true);
  noteBody(c, who);
  c.lookAt?.(null);
  ctx.scene.add(c.object);
  c.object.visible = true;
  v.cabin!.sit(c.object, seat, { keep: true });
  const m = MANNER[temper];
  const driver = new Leaver(v, c, seat, route, floor.front, route.near({ x: s.hw, z: s.door }), places.landY - s.y, m.sit, m.rise, who);
  const door: Door = { at: s.world(places.land, places.landY), side: 'right', lx: places.land.x, lz: places.land.z };
  const climb: Climb = { c, t: 0, dur: LIMIT + 1, door, clip: null, rate: 1, sx: seat.at.x, sy: driver.y, sz: seat.at.z };
  const approach = new Route(places.approach);
  now = {
    ctx, v, p, w, s, floor, temper, haul, places, foot, inside, approach, driver, climb, riders: [],
    me: act(p.character.object, v.object), here: { ...path[0] }, hereY: w.far, d: 0, pace: clamp(w.pace, 2.2, 6), lean: 0,
    t: 0, rate: 1, begun: false, freed: false, gone: false, over: false, live: false,
    post: route.near({ x: haul ? s.hw - 0.12 : floor.front.top, z: s.door }), squared: -1, yanked: -1,
    grip: null, after: 0, said: false, lead: null, mine: null, aim: 0,
  };
  emptied.add(v); climbs.set(climb, now);
  put(now, driver);
  return climb;
}

const aboard = (sc: Scene) => !sc.driver.done || sc.riders.some((r) => !r.done);

function put(sc: Scene, l: Leaver) {
  const o = l.c.object;
  sc.s.world(l.at, sc.s.y + l.y, o.position);
  o.rotation.set(0, sc.s.yaw + l.yaw, 0);
}

export function busPlaced(k: Climb) {
  const sc = climbs.get(k);
  if (!sc) return false;
  put(sc, sc.driver);
  return true;
}

export function busStep(k: Climb, dt: number) {
  const sc = now;
  if (!sc || sc.climb !== k) return false;
  tick(sc, dt);
  if (!sc.driver.done) { k.t = Math.min(sc.t, k.dur - 1); return true; }
  const l = sc.driver, end = l.route.pts[l.route.pts.length - 1];
  l.at.x = end.x; l.at.z = end.z; l.y = l.ground;
  put(sc, l);
  unact(l.c.object);
  k.t = k.dur;
  return false;
}

function say(sc: Scene, l: Leaver, text: string, kind: SayKind) {
  const at = l.c.object.position;
  beHeard(at);
  sc.ctx.events?.emit('ped:say', { text, x: at.x, y: at.y + 2.1, z: at.z, ped: speakerFor(sc.v.id * 8 + l.n, at, l.look), ...saidBy(l.look), kind });
}

function show(k: Act, hands: Hands, on: number, dt: number) {
  if (k.hands !== hands && hands !== 'none') { if (k.w > 0.05 && k.hands !== 'none') { k.w = near(k.w, 0, dt * 9); return; } k.hands = hands; }
  k.w = near(k.w, hands === 'none' ? 0 : on, dt * 6);
}
const aimAt = (o: V3, p: P2, y: number) => { o.x = p.x; o.y = y; o.z = p.z; };

function height(sc: Scene, l: Leaver) {
  const f = sc.floor, d = l.door, x = l.at.x;
  if (l.d > l.sill + 0.5) return l.ground;
  const floor = l === sc.driver || (d !== f.front && Math.abs(l.at.z - d.z) < 0.5) ? d.y : f.aisle(l.at.z);
  return l.ground + (floor - l.ground) * f.up(d, x);
}

function rise(sc: Scene, l: Leaver, dt: number) {
  l.t += dt; l.k.t += dt;
  if (l.t < l.wait) { l.c.play('drive', 0); return false; }
  const u = clamp((l.t - l.wait) / l.rise), a = l.route.pts[0];
  if (!l.up) {
    l.up = true;
    l.c.play('idle');
    (l.c as unknown as { m?: { anim?: { cutIn?(): void } } }).m?.anim?.cutIn?.();
  }
  l.k.risen = u;
  if (u < 1) {
    const e = ease(0, 1, u);
    l.at.x = l.seat.at.x + (a.x - l.seat.at.x) * e; l.at.z = l.seat.at.z + (a.z - l.seat.at.z) * e;
    l.y = height(sc, l); l.k.deck = true;
    l.yaw = (l.seat.yaw || 0) + wrap(l.route.yaw(0) - (l.seat.yaw || 0)) * ease(0.2, 1, u) * 0.8;
    return false;
  }
  return true;
}

function walk(sc: Scene, l: Leaver, want: number, dt: number, stop = l.route.len, face?: number) {
  l.pace = near(l.pace, want, (want > l.pace ? 14 : 20) * dt);
  const was = l.d;
  l.d = Math.min(Math.max(stop, l.d), l.d + l.pace * dt);
  if (l.d >= stop && want <= 0.01) l.pace = 0;
  const moved = dt > 0 ? (l.d - was) / dt : 0;
  l.route.at(l.d, l.at);
  l.y += (height(sc, l) - l.y) * (1 - Math.exp(-22 * dt));
  l.yaw = turnTo(l.yaw, face ?? l.route.yaw(l.d), 10 * dt);
  l.k.roof = l.at.x < sc.s.hw - 0.1 ? sc.floor.roof : Infinity;
  l.k.deck = l.y - l.ground > 0.06;
  gait(l.c, moved * sc.rate, sc.rate);
}
function gait(c: Character, sp: number, rate = 1) {
  if (sp < 0.25) c.play('idle'); else c.play(sp > 2.9 ? 'run' : 'walk', Math.max(1.1, sp) / rate);
}

function tick(sc: Scene, dt: number) {
  if (sc.over || dt <= 0) return;
  const { v, p, w } = sc;
  if (!v.alive || sc.t > LIMIT || Math.abs(v.speed) > 2.5 || gap(v.position, sc.s) > 1.2) { finish(sc); return; }
  const walking = (p.busWalk as unknown as Walker | undefined)?.w === w && p.vehicle === (v as Vehicle);
  if (!walking && !sc.gone) {
    sc.gone = true;
    if (!sc.freed) release(sc, false);
  }
  const keys = pressedKeys(sc.ctx);
  sc.rate = near(sc.rate, sc.gone ? (keys ? 2.2 : 1.4) : w.hurried ? 1.6 : sc.approach.len > 5 ? 1.2 : 1, dt * 4);
  const h = dt * sc.rate;
  sc.t += dt;
  if (!sc.begun && (sc.gone || sc.approach.len - sc.d < 4 || sc.t > 2.5)) {
    sc.begun = true;
    const m = MANNER[sc.temper];
    say(sc, sc.driver, m.lines[Math.abs(v.id) % m.lines.length], m.tone);
    if (sc.haul) sc.ctx.services.audio?.play('horn_truck', { at: { x: v.position.x, y: v.position.y + 1, z: v.position.z }, volume: 0.7 });
  }
  if (!sc.driver.done) { drive(sc, h); put(sc, sc.driver); sc.driver.c.update(h); }
  for (const r of sc.riders) ride(sc, r, h, dt);
  if (sc.gone) sc.after += dt;
  if (!aboard(sc) && sc.riders.every((r) => r.swap < 0)) end(sc);
}

function pressedKeys(ctx: Ctx) { const i = ctx.input; return !!i?.axis && Math.abs(i.axis('back', 'forward')) > 0.2; }

function drive(sc: Scene, dt: number) {
  const l = sc.driver, k = l.k, m = MANNER[sc.temper], me = sc.here, meY = sc.hereY - sc.s.y;
  aimAt(k.gaze, me, meY + 1.55);
  if (sc.yanked < 0) aimAt(k.reach, me, meY + 1.4);
  if (!sc.begun) { k.t += dt; k.look = near(k.look, 1, dt * 3); l.c.play('drive', 0); return; }
  const stood = rise(sc, l, dt);
  k.look = near(k.look, sc.gone ? 0 : 1, dt * 5);
  const left = l.route.len - l.d;
  if (!stood) {
    k.side = 1;
    show(k, sc.haul && l.t < l.wait * 0.5 ? 'none' : m.hands, 1, dt);
    k.lean = sc.temper === 'timid' ? -0.12 * (1 - k.risen) : sc.temper === 'bold' ? 0.1 : 0;
    return;
  }
  const slow = Math.min(m.pace, 1.2 + left * 3.5);
  if (sc.haul) {
    if (sc.yanked < 0) {
      if (l.d < sc.post - 0.02) { walk(sc, l, Math.min(m.pace, 1 + (sc.post - l.d) * 5), dt, sc.post); show(k, 'none', 0, dt); return; }
      if (sc.squared < 0) sc.squared = l.t;
      walk(sc, l, 0, dt, sc.post, toward(l.at, me));
      show(k, 'stop', 1, dt); k.lean = 0.15;
      if ((l.t - sc.squared > SQUARE && (sc.d >= sc.approach.len - 0.05 || l.t - sc.squared > 1)) || sc.gone) {
        sc.yanked = l.t; l.pace = 2.5;
        sc.ctx.services.audio?.play('body_rustle', { at: l.c.object.position, volume: 1.4 });
        sc.ctx.services.player.shake?.(0.12);
      }
      return;
    }
    const y = l.t - sc.yanked, pull = 1 - ease(YANK * 0.6, YANK + 0.3, y);
    walk(sc, l, Math.min(2.6 + 2.4 * pull, 1 + left * 3), dt);
    const settle = ease(0.1, 0.7, left);
    k.lean = 0.42 * pull * settle; k.tilt = 0.12 * Math.sin(y * 11) * pull * settle; k.look = 0.6 * (1 - pull) * settle;
    if (y < 0.28 && !sc.gone) { k.hands = 'held'; k.side = sc.places.way > 0 ? 0 : 1; k.w = 1; aimAt(k.reach, sc.me.reach, sc.me.reach.y); }
    else { if (k.hands === 'held') k.hands = 'flail'; show(k, 'flail', left > 0.5 ? 0.9 : 0, dt); }
  } else {
    const out = l.d - l.sill;
    const face = sc.temper === 'wary' && left < 0.7 ? toward(l.at, me) : undefined;
    walk(sc, l, slow, dt, l.route.len, face);
    const settle = ease(0.1, 0.8, left);
    k.lean = (sc.temper === 'timid' ? 0.12 : 0.04) * settle; k.look = Math.min(k.look, settle);
    if (sc.temper === 'timid') { show(k, 'up', left > 0.7 ? 1 : 0, dt); k.look = Math.min(k.look, 0.8 - 0.3 * ease(0, 0.6, out)); }
    else { k.side = sc.places.way > 0 ? 0 : 1; show(k, 'stop', out > -0.6 && left > 0.6 ? 1 : 0, dt); }
  }
  if (!sc.freed && !sc.gone && sc.d >= sc.approach.len - 0.3 && l.d > l.sill + 0.4 && offLine([sc.here, sc.foot, { x: sc.s.hw - 0.3, z: sc.s.door }], l.at) > 0.7) release(sc, true);
  if (left <= 0.01) {
    k.w = near(k.w, 0, dt * 10); k.lean = near(k.lean, 0, dt * 4); k.tilt = 0; k.look = near(k.look, 0, dt * 8);
    if (sc.temper !== 'timid') l.yaw = turnTo(l.yaw, toward(l.at, me), 10 * dt);
    l.c.play('idle');
    if (k.w <= 0.01 && Math.abs(k.lean) < 0.02 && k.look < 0.1) { l.done = true; if (!sc.freed) release(sc, !sc.gone); }
  }
}

function relay(w: Walk, outside: P2[], inside: P2[], d: number) {
  const r = new Route([...outside, ...inside]);
  w.path = r.pts; w.marks = r.marks; w.total = r.len; w.foot = r.marks[outside.length - 1]; w.d = d;
}

function release(sc: Scene, board: boolean) {
  sc.freed = true;
  unact(sc.p.character.object);
  const w = sc.w;
  if (sc.mine && sc.p.cam.lead === sc.mine) sc.p.cam.lead = sc.lead;
  if (!board) return;
  const behind = sc.approach.pts.filter((_, i) => sc.approach.marks[i] < sc.d - 0.15);
  const here = { ...sc.here };
  if (!behind.length) behind.push({ x: here.x + 0.001, z: here.z });
  relay(w, [...behind, here, sc.foot], sc.inside, new Route([...behind, here]).len);
  w.pace = Math.max(2, sc.pace); w.top = 3.6;
}

export function waitsAside(w: Walk, dt: number) {
  const sc = now;
  if (!sc || sc.w !== w || sc.freed || !sc.live) return false;
  steer(sc, dt);
  return true;
}

function steer(sc: Scene, dt: number) {
  const { w, p, s, me, driver: l, approach: A } = sc, c = p.character, o = c.object;
  w.t += dt;
  const i = sc.ctx.input, keys = !!i?.axis && Math.abs(i.axis('back', 'forward')) + Math.abs(i.axis('left', 'right')) > 0.2;
  if (!keys) w.carried = false; else if (!w.carried) w.hurried = true;
  const left = A.len - sc.d, top = clamp(A.len / 1.1, 2.6, 7.5) * (w.hurried ? 1.4 : 1);
  sc.pace = near(sc.pace, left > 0.01 ? Math.min(top, 1.3 + left * 4) : 0, 20 * dt);
  const was = sc.d;
  sc.d = Math.min(A.len, sc.d + sc.pace * dt);
  let sp = dt > 0 ? (sc.d - was) / dt : 0;
  A.at(sc.d, sc.here);
  const there = A.len - sc.d < 0.02;
  if (sc.haul) {
    const y = sc.yanked < 0 ? -1 : l.t - sc.yanked;
    const want = sc.squared >= 0 && l.t - sc.squared > SQUARE * 0.4 && y < 0.12 ? 1 : 0, before = sc.lean;
    sc.lean = near(sc.lean, want, dt * (want ? 5 : 3.5));
    const g = gap(sc.places.wait, l.at) || 1, by = 0.22 * ease(0, 1, sc.lean) / g;
    if (there) { sc.here.x += (l.at.x - sc.here.x) * by; sc.here.z += (l.at.z - sc.here.z) * by; if (dt > 0) sp = Math.max(sp, (Math.abs(sc.lean - before) * 0.22) / dt); }
  }
  const guess = w.far + (sc.places.waitY - w.far) * (A.len > 0 ? sc.d / A.len : 1);
  const g = s.ground(sc.here, guess) ?? guess;
  sc.hereY = dt > 0 ? sc.hereY + (g - sc.hereY) * (1 - Math.exp(-18 * dt)) : g;
  w.y = sc.hereY;
  s.world(sc.here, sc.hereY, o.position);
  const watch = toward(sc.here, l.at.x > s.hw - 0.6 ? l.at : { x: s.hw - 0.5, z: s.door });
  const face = there || A.len < 1.3 ? watch : A.yaw(sc.d);
  w.yaw = turnTo(w.yaw, s.yaw + face, 10 * dt);
  o.rotation.set(0, w.yaw, 0);
  o.visible = !p.cam.hides; w.driver?.hide(w.v);
  c.steer?.(null);
  gait(c, sp);
  c.update(dt);
  const behind = A.pts.filter((_, n) => A.marks[n] < sc.d - 0.05);
  if (!behind.length) behind.push({ ...A.pts[0] });
  relay(w, [...behind, { ...sc.here }, sc.foot], sc.inside, new Route([...behind, sc.here]).len);

  me.t += dt;
  aimAt(me.gaze, l.at, l.y + (l.up ? 1.55 : 1.2));
  me.look = near(me.look, 1, dt * 4);
  me.side = sc.places.way > 0 ? 0 : 1;
  const close = A.len - sc.d < 0.6;
  if (sc.haul) {
    const y = sc.yanked < 0 ? -1 : l.t - sc.yanked;
    if (sc.squared >= 0 && l.t - sc.squared > SQUARE * 0.4 && y < 0.3) {
      me.hands = 'grab'; me.w = near(me.w, 1, dt * 8);
      aimAt(me.reach, { x: l.at.x + (sc.here.x - l.at.x) * 0.4, z: l.at.z + (sc.here.z - l.at.z) * 0.4 }, Math.min(l.y + 1.25, sc.hereY - s.y + 1.6));
      me.lean = y < 0 ? 0.3 : -0.15;
    } else { show(me, y < 0 && close && sc.begun ? 'beckon' : 'none', 1, dt); me.lean = near(me.lean, 0.05, dt * 2); }
  } else {
    show(me, close && sc.begun && l.d < l.sill - 0.2 ? 'beckon' : 'none', 1, dt);
    me.lean = 0.06;
  }
}

function view(sc: Scene, dt: number, c: CamInput) {
  if (sc.freed || sc.w.swung) return;
  const { s, w, p } = sc, left = sc.approach.len - sc.d;
  sc.aim = near(sc.aim, left < 2.5 ? 1 : 0, dt * 2.5);
  if (sc.aim <= 0) return;
  const e = ease(0, 1, sc.aim), mid = s.world({ x: sc.here.x + (s.hw + 0.2 - sc.here.x) * 0.6 * e, z: sc.here.z + (s.door + sc.places.way * 0.4 - sc.here.z) * 0.85 * e }, sc.hereY);
  c.target.set(mid.x, mid.y, mid.z);
  if (left < 0.1) c.speed = 0;
  if (w.looked || (rounds(s, sc.approach.pts[0]) && left > 2)) return;
  const want = s.yaw + Math.PI / 2 + sc.places.way * 0.2;
  p.cam.yaw = wrap(p.cam.yaw + clamp(wrap(want - p.cam.yaw) * 3, -2.2, 2.2) * dt);
}


export const carriesRiders = (v: Car) => v.kind === 'bus' && v.owner === 'traffic' && v.enterable && v.name === 'Coach' && !v.waiting && !emptied.has(v) && !drivesAlone(v);

function frontSeats(seats: readonly CabinSeat[], id: number): CabinSeat[] {
  const all = seats.filter((q) => q.index > 0).sort((a, b) => a.at.z - b.at.z);
  if (!all.length) return [];
  const low = Math.min(...all.map((q) => q.at.y)), deck = all.filter((q) => q.at.y < low + 0.2), out: CabinSeat[] = [];
  for (let n = 0; n < 2; n++) {
    const side = (n + id) % 2 ? 1 : -1, z = deck[0].at.z + 0.7 + n * 1.6 + (id % 3) * 0.3;
    const free = deck.filter((q) => !out.includes(q)), pick = free.filter((q) => Math.sign(q.at.x) === side && (q.yaw || Math.abs(q.at.x) < 0.8));
    const best = (pick.length ? pick : free).sort((a, b) => Math.abs(a.at.z - z) - Math.abs(b.at.z - z))[0];
    if (best) out.push(best);
  }
  return out;
}

interface Load { v: Car; seats: readonly CabinSeat[]; picks: CabinSeat[]; riders: Character[] }
const loads = new WeakMap<Ctx, Load>();

export function coachRiders(ctx: Ctx, cars: readonly Car[], budget: number, dt: number) {
  let l = loads.get(ctx);
  const drawn = (v: Car) => !!v.rider && v.driver === 'ai' && v.alive && carriesRiders(v);
  if (l && (!drawn(l.v) || l.v.cabin?.seats !== l.seats)) {
    loads.delete(ctx);
    if (!(l.v.driver === 'player' && ridersLeave(l.v, l.riders, l.picks))) for (const c of l.riders) { c.object.removeFromParent(); c.dispose(); }
    l = undefined;
  }
  const C = ctx.services.characters;
  if (!C) return;
  if (!l) {
    let best: Car | null = null, d = Infinity;
    for (const v of cars) {
      if (v.kind !== 'bus' || !drawn(v) || !v.cabin?.seats) continue;
      const e = gap(v.position, ctx.camera.position);
      if (e < d) { d = e; best = v; }
    }
    if (!best) return;
    const seats = best.cabin!.seats;
    loads.set(ctx, (l = { v: best, seats, picks: frontSeats(seats, best.id), riders: [] }));
  }
  const { v } = l, hour = ctx.services.env?.time ?? 12, k = l.riders.length;
  if (k < Math.min(l.picks.length, budget < 4 || hour < 6 || hour >= 22 ? 1 : 2)) {
    const c = seatedPassenger(C, v, k);
    c.object.userData.actor = true;
    v.cabin!.sit(c.object, l.picks[k]);
    c.play('drive', 0); c.update(1.5);
    l.riders.push(c);
  }
  for (const c of l.riders) c.update(dt || 0.01);
}

export function ridersLeave(v: Car, riders: readonly Character[], seats: readonly CabinSeat[]) {
  if (coverTheftOff()) return false;
  const sc = now;
  if (!sc || sc.v !== v || sc.over || !sc.live || !riders.length) return false;
  const { s, floor } = sc, order = riders.map((c, i) => ({ c, seat: seats[i], k: i })).filter((r) => r.seat).sort((a, b) => a.seat.at.z - b.seat.at.z);
  const queue = new Map<Doorway, number>();
  order.forEach(({ c, seat, k }, n) => {
    const a = seat.at, stand = seat.yaw ? { x: a.x * 0.55, z: a.z } : { x: a.x * 0.6, z: a.z - 0.3 };
    let door = floor.front;
    for (const d of floor.more) if (Math.abs(d.z - a.z) < Math.abs(door.z - a.z) + 1.5 && s.room({ x: s.hw + 1.4, z: d.z + 0.8 }, sc.w.low)) door = d;
    const nth = queue.get(door) ?? 0; queue.set(door, nth + 1);
    const front = door === floor.front, way = front ? sc.places.way : 1;
    let land = { x: s.hw + 1.0, z: door.z }, landY = sc.w.low;
    for (const [r, dz] of front ? [[2.1, 0.7 + nth * 0.5], [2.0, 2.0 + nth * 0.4], [1.0, 2.8 + nth * 0.6], [2.4, 0.2]] : [[1.7, 0.9 + nth * 0.6], [1.4, -0.9], [1.0, 0.3]]) {
      const q = { x: s.hw + r, z: door.z + way * dz }, y = s.ground(q, sc.w.low);
      if (y !== null && Math.abs(y - sc.w.low) < 0.5 && s.room(q, y) && s.clear({ x: s.hw + 0.3, z: door.z }, q, sc.w.low, y) && gap(q, sc.places.land) > 0.8) { land = q; landY = y; break; }
    }
    const lane = 0.05, dir = Math.sign(door.z - stand.z) || -1;
    const inner: P2[] = [stand, { x: lane, z: stand.z + dir * 0.25 }];
    if (Math.abs(stand.z - door.z) > 1) inner.push({ x: lane, z: door.z - dir * 0.4 });
    inner.push({ x: Math.min(0.5, Math.max(0.3, door.top)), z: door.z });
    const route = new Route([...soften(inner, 0.25), { x: s.hw + 0.4, z: door.z }, land]);
    sc.ctx.scene.add(c.object);
    c.object.visible = true;
    v.cabin!.sit(c.object, seat, { keep: true });
    const r = new Leaver(v, c, seat, route, door, route.near({ x: s.hw, z: door.z }), landY - s.y, 0.3 + n * 0.22, 0.4, leavingPassenger(sc.ctx.services.characters, v, k, c));
    r.n = n + 1;
    if (front) r.hold = Math.max(0, route.near({ x: lane, z: door.z - dir * 0.95 }) - nth * 0.75);
    put(sc, r);
    sc.riders.push(r);
  });
  return true;
}

function ride(sc: Scene, r: Leaver, dt: number, real: number) {
  const k = r.k;
  if (r.done) {
    if (r.swap < 0) return;
    r.swap += real;
    const a = r.actor, o = r.c.object;
    if (!a || r.swap > 0.5 || sc.ctx.scene.children.some((q) => q !== o && q.name === 'character' && Math.abs(q.position.x - a.position.x) < 0.05 && Math.abs(q.position.z - a.position.z) < 0.05)) { drop(r); return; }
    o.position.set(a.position.x, a.position.y, a.position.z); r.c.update(real);
    return;
  }
  if (!sc.begun) { r.c.update(dt); return; }
  const me = sc.s.local(sc.p.character.object.position);
  aimAt(k.gaze, sc.gone ? sc.driver.seat.at : me, sc.floor.front.y + 1.5);
  k.look = near(k.look, r.d > r.sill ? 0 : 0.8, dt * 3);
  if (rise(sc, r, dt)) {
    const busy = !sc.gone && !(sc.freed && me.x < Math.max(0.35, sc.inside[sc.inside.length - 1].x + 0.3));
    let stop = busy ? r.hold : r.route.len;
    for (const o of sc.riders) if (o !== r && !o.done && o.door === r.door && o.up && o.sill - o.d < r.sill - r.d) stop = Math.min(stop, r.sill - (o.sill - o.d) - 0.7);
    const room = stop - r.d, left = r.route.len - r.d;
    const pace = sc.gone ? clamp((r.sill + 0.3 - r.d) / Math.max(0.3, (GRACE - 0.2 - sc.after) * sc.rate), 3.4, 6) : clamp(r.sill / 1.5, 2.8, 4.2);
    walk(sc, r, room < 0.03 ? 0 : Math.min(pace, 0.8 + room * 4, 1.6 + left * 3), dt, Math.max(r.d, stop));
    show(k, r.d < 1.2 ? 'shield' : 'none', 0.8, dt);
    k.lean = 0.1;
    if (left < 0.03) { setDown(sc, r); return; }
  } else show(k, 'shield', 0.8, dt);
  put(sc, r);
  r.c.update(dt);
}

function drop(r: Leaver) { unact(r.c.object); r.c.object.removeFromParent(); r.c.dispose(); r.swap = -1; }

function setDown(sc: Scene, r: Leaver, atOnce = false) {
  r.done = true;
  unact(r.c.object);
  const end = r.route.pts[r.route.pts.length - 1], at = sc.s.world(end, sc.s.y + r.ground), yaw = sc.s.yaw + r.route.yaw(r.route.len);
  const a = (r.actor = sc.ctx.services.pedestrians?.spawnActor?.(at, yaw, { ...onFoot(r.look), anim: 'idle', greet: false, indoor: false, tone: () => 'panic' }) ?? null);
  if (a) {
    noteWalker(sc.ctx.services.characters, a, r.look);
    const off = () => { if (a.dismiss) void a.dismiss({ run: true }); else a.remove(); };
    const line = sc.said ? undefined : RIDERS[Math.abs(sc.v.id) % RIDERS.length];
    sc.said = true;
    const from = sc.s.world({ x: end.x - 2, z: end.z - (Math.sign(end.z - r.door.z) || 1) * 2.5 }, at.y);
    if (a.flee) void a.flee({ x: from.x, z: from.z }, { speed: 4.6, distance: 22, time: 7, line }).then(off, off); else off();
  }
  if (!a || atOnce) { drop(r); return; }
  r.c.object.position.set(at.x, at.y, at.z);
  r.c.update(1 / 60);
}

export const ridersAboard = (v: Car) => !!now && now.v === v && !now.over && now.after < GRACE && now.riders.some((r) => !r.done && r.d < r.sill + 0.3);

export function stepBusTheft(dt: number) {
  const sc = now;
  if (!sc) return;
  if (!sc.driver.c.object.parent && !sc.driver.done) { finish(sc); return; }
  if (sc.driver.done) tick(sc, dt);
}

function end(sc: Scene) {
  sc.over = true;
  sc.grip?.release();
  if (!sc.freed) release(sc, !sc.gone && sc.live);
  if (now === sc) now = null;
}

function finish(sc: Scene) {
  const l = sc.driver;
  if (!l.done) {
    l.done = true; unact(l.c.object);
    const e = l.route.pts[l.route.pts.length - 1];
    l.at.x = e.x; l.at.z = e.z; l.y = l.ground; put(sc, l);
    sc.climb.t = sc.climb.dur;
  }
  for (const r of sc.riders) { if (!r.done) setDown(sc, r, true); else if (r.swap >= 0) drop(r); }
  end(sc);
}
