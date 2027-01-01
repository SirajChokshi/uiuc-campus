import { inHaste, leaveAlone } from '../../vehicles/entry-hands/grip.ts';
import { aside, clearOfSwing } from '../../characters/animcarin/swing.ts';
import type { Anim, Appearance, Character, CharactersService } from '../../characters/api.ts';
import type { CabinSeat, Vehicle } from '../../vehicles/api.ts';
import { vacant } from '../nfollow/vacant.ts';
import { coverRobbed } from '../../vehicles/peaceful-cover/off.ts';
import { clamp } from '../util.ts';
import type { Climb, Rider } from './host.ts';
import { lookFor, personaFor } from './persona.ts';
import { hurryDoor } from '../../vehicles/entry-riders/pace.ts';
import { farOff, squeezed } from '../../vehicles/entry-riders/squeeze.ts';
import { cabDrop, offTruck, truckCab } from '../../vehicles/entry-riders/trucks.ts';

const REAR = new Set(['sedan', 'hatchback', 'suv', 'taxi', 'police', 'van']);
const DOORED = new Set(['sedan', 'hatchback', 'suv', 'pickup', 'sports', 'taxi', 'police']);
const HIGHEST = 1.6;
const RAISED = 0.55;

type Seat = 'driver' | 'passenger';

function place(ch: CharactersService | undefined, v: Vehicle, seat: Seat, index: number): { anim: Anim; x: number; y: number; z: number; s?: CabinSeat } | null {
  const hip = v.seat;
  if (!ch || !hip || !v.object || (v.kind === 'bus' && seat === 'passenger')) return null;
  const anim: Anim = v.kind === 'bike' ? 'ride' : v.kind === 'scooter' ? 'ride_stand' : 'drive';
  const off = ch.seatOffset?.(anim);
  if (!off) return null;
  if (v.cabin && anim === 'drive') {
    const s = v.cabin.seats[seat === 'driver' ? 0 : index];
    return s ? { anim, s, x: s.at.x - off.x, y: s.at.y - off.y, z: s.at.z - off.z } : null;
  }
  const back = index >= 2;
  if (seat === 'passenger' && (Math.abs(hip.x) < 0.2 || (back && !REAR.has(v.kind)) || index > 3)) return null;
  const x = seat === 'driver' || index === 3 ? hip.x : -hip.x, z = hip.z + (back ? 0.85 : 0), y = hip.y - (anim === 'drive' ? 0.03 : 0);
  return { anim, x: x - off.x, y: y - off.y + (back ? 0.02 : 0), z: z - off.z };
}

function doorOf(ch: CharactersService | undefined, v: Vehicle, seat: Seat, index: number, anim: Anim = 'car_enter') {
  const truck = truckCab(v), tall = v.kind !== 'bus' && ((v.size?.z ?? 0) < 7 || truck) && !!v.cabin && !!v.doors?.list.length;
  if ((!tall && !DOORED.has(v.kind)) || (seat === 'driver' && v.driver !== 'none' && !vacant(v))) return null;
  const at = place(ch, v, seat, index), clip = ch?.clipInfo?.(anim);
  if (!at || at.s?.yaw || (at.s && !besideDoor(at.s)) || !clip?.door || !(clip.duration > 0) || Math.abs(at.x) < 0.2 || at.y > (tall ? HIGHEST : RAISED) || at.y < -0.2) return null;
  const flip = at.x > 0 ? -1 : 1, dx = clip.door.x * flip, short = (v.size?.x ?? 1.9) / 2 + 0.22 - Math.abs(at.x + dx);
  if (short > (tall ? 0.7 : 0)) return null;
  const reach = short > 0 && !truck ? Math.sign(dx) * (short + 0.15) : 0;
  const clear = offTruck(v, at, dx, clearOfSwing(v, at, { x: at.x + dx + reach, z: at.z + clip.door.z }));
  return { at, flip, seconds: clip.duration, dx: dx + reach + clear.x, dz: clip.door.z + clear.z, reach, clear, high: at.y > 0.45, truck };
}

export function doorway(ch: CharactersService | undefined, v: Vehicle, seat: Seat, index: number) {
  const d = doorOf(ch, v, seat, index);
  if (!d) return null;
  const lx = d.at.x + d.dx, lz = d.at.z + d.dz, c = Math.cos(v.yaw), s = Math.sin(v.yaw);
  return { x: v.position.x + lx * c + lz * s, z: v.position.z - lx * s + lz * c };
}

const smooth = (a: number, b: number, t: number) => { const k = clamp((t - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };

export function rider(ch: CharactersService | undefined, v: Vehicle, look: Appearance, seat: Seat, index: number, climb?: Climb,   who?: object): Rider | null {
  const at = place(ch, v, seat, index);
  if (!at || !ch) return null;
  const { anim } = at;
  let p = personaFor({ gender: look.gender, role: look.role, appearance: look }, look, look.seed ?? 0, null, ch), c: Character = ch.create(lookFor(look, p));
  c.object.userData.gender = p.gender;
  c.object.position.set(at.x, at.y, at.z);
  c.object.userData.actor = true;
  c.object.userData.borrowWho = who; c.object.userData.borrowDriver = seat === 'driver';
  v.object.add(c.object);
  const cabin = at.s && v.cabin, shape = () => v.cabin?.seats;
  let laid = cabin && shape();
  const sit = () => {
    const s = cabin && (who && seat === 'passenger' ? cabin.claim(who) : cabin.seats[index]);
    if (!cabin || !s) return;
    cabin.sit(c.object, s, { who: seat === 'passenger' ? who : undefined });
    ({ x: at.x, y: at.y, z: at.z } = c.object.position); at.s = s; laid = shape();
  };
  sit();
  let moving: { out: boolean; t: number; len: number; rate: number; lift: number; reach: number; clear: Readonly<{ x: number; z: number }>; high: boolean; truck: boolean; tell?: (t: number) => void } | null = null;
  const pose = () => {
    if (!moving) return;
    moving.tell?.(moving.t);
    const k = Math.min(1, moving.t / moving.len), inside = moving.out ? 1 - k : k;
    c.object.position.y = at.y + moving.lift * (moving.truck ? cabDrop(inside) : 1 - (moving.high ? smooth(0.35, 0.7, inside) : smooth(0.2, 0.6, inside)));
    const by = aside(inside);
    c.object.position.x = at.x + moving.reach * (1 - smooth(0.15, 0.65, inside)) + moving.clear.x * by;
    c.object.position.z = at.z + moving.clear.z * by;
  };
  const start = (o: Climb, out: boolean) => {
    const name: Anim = out ? 'car_exit' : 'car_enter', d = doorOf(ch, v, seat, index, name);
    if (!d) return false;
    const len = Math.min(d.seconds, o.hurry ? 1.2 : out ? 1.5 : 1.7);
    o.seconds = len;
    if (at.s && cabin) cabin.sit(c.object, at.s, { who: seat === 'passenger' ? who : undefined, mirror: d.flip < 0 });
    else c.object.scale.x = d.flip;
    if (out && o.flee) { if (coverRobbed(v)) leaveAlone(c.object); else inHaste(c.object); } else if (out && farOff(v, index)) inHaste(c.object);
    moving = { out, t: 0, len, rate: d.seconds / len, lift: clamp(o.y - v.position.y - at.y, d.high ? -HIGHEST - 0.3 : -0.6, 0.4), reach: d.reach, clear: squeezed(v, index, d.clear), high: d.high, truck: d.truck, tell: at.s && cabin?.board(at.s, out, len, { body: c.object }) };
    c.play(name, 0); c.update(0);
    pose();
    return true;
  };
  if (!climb || !start(climb, false)) { c.play(anim, 0); c.update(1.5); }
  let sliding: { x: number; t: number; len: number } | null = null;
  return {
    body: c, get gender() { return p.gender; }, get role() { return p.role; },
    dress: (l) => {
      p = personaFor({ gender: l.gender, role: l.role, appearance: l }, l, l.seed ?? 0, null, ch);
      c.setAppearance(lookFor(l, p));
      c.object.userData.gender = p.gender;
    },
    slide: (seconds) => {
      const s = cabin && who ? cabin.claim(who) : null;
      if (!cabin || !s) return;
      sliding = { x: c.object.position.x, t: 0, len: seconds };
      index = s.index; sit();
      cabin.sit(c.object, s, { who, sliding: true });
      c.object.position.x = sliding.x;
    },
    climbOut: (o) => { if (sliding) { sliding = null; sit(); } start(o, true); },
    update: (dt) => {
      if (!c.object.parent) v.object.add(c.object);
      if (sliding) {
        sliding.t += dt;
        c.object.position.x = sliding.x + (at.x - sliding.x) * smooth(0, sliding.len, sliding.t);
        c.update(dt);
        return;
      }
      if (moving) {
        moving.t += dt;
        if (moving.out && Math.abs(v.speed || 0) >= 0.8) hurryDoor(v, c.object, moving.t);
        c.update(dt * moving.rate);
        pose();
        if (moving.t < moving.len || moving.out) return;
        moving.tell?.(moving.len); moving = null; c.object.scale.x = 1; c.object.position.x = at.x; c.object.position.y = at.y; c.object.position.z = at.z;
        c.play(anim, 0); c.update(0.3);
        return;
      }
      if (cabin && shape() !== laid) sit();
      c.play(anim, anim === 'drive' ? Math.abs(v.speed) : 0); c.update(dt);
    },
    dispose: () => { moving?.tell?.(moving.len); c.object.removeFromParent(); c.dispose(); },
  };
}

const besideDoor = (s: CabinSeat) => (s.door.own === undefined ? Math.abs(s.door.z - s.at.z) <= 0.5 : s.door.own && s.door.x * s.at.x > 0);
