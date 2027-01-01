import { standsAlone } from './relay.ts';
import type { Character, CharactersService } from '../api.ts';
import type { Vehicle } from '../../vehicles/api.ts';

interface Officer { position: { x: number; y: number; z: number; set(x: number, y: number, z: number): unknown }; yaw: number; ch: Character; state: string; anim: string; wait: number; age: number }
interface Out { v: Vehicle; t: number; len: number; rate: number; x: number; y: number; z: number; tell: (t: number) => void }

const OUT = 0.6;
const SEEN = 26;
const CUT = 1.2;

const climbing = new WeakMap<Officer, Out>();
const ease = (t: number) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };

function toWorld(v: Vehicle, x: number, z: number) {
  const c = Math.cos(v.yaw), s = Math.sin(v.yaw);
  return { x: v.position.x + x * c + z * s, z: v.position.z - x * s + z * c };
}

export function climbOut(C: CharactersService | undefined, o: Officer, v: Vehicle, eye: { x: number; z: number }, free: (x: number, z: number) => boolean) {
  const cabin = v.cabin, clip = C?.clipInfo?.('car_exit'), off = C?.seatOffset?.('drive');
  if (!cabin || !clip?.door || !off || !(clip.duration > 0) || !v.doors?.list.length || v.size.z >= 7 || Math.abs(v.speed) > 3) return false;
  if (Math.hypot(eye.x - v.position.x, eye.z - v.position.z) > SEEN) return false;
  const q = v.object.quaternion;
  if (1 - 2 * (q.x * q.x + q.z * q.z) < 0.9) return false;
  const dx = o.position.x - v.position.x, dz = o.position.z - v.position.z, side = Math.sign(dx * Math.cos(v.yaw) - dz * Math.sin(v.yaw));
  const seat = cabin.seats.find((s) => !s.rear && !s.yaw && s.at.x * side > 0.2 && s.door.own !== false);
  if (!seat) return false;
  const flip = Math.sign(clip.door.x) !== side, x = seat.at.x - off.x, y = seat.at.y - off.y, z = seat.at.z - off.z;
  const end = toWorld(v, x + (flip ? -clip.door.x : clip.door.x), z + clip.door.z);
  if (Math.abs(o.position.y - v.position.y) > 0.6 || !free(end.x, end.z)) return false;
  o.position.set(end.x, o.position.y, end.z);
  o.yaw = v.yaw;
  const ch = o.ch;
  cabin.sit(ch.object, seat, { keep: true, mirror: flip });
  ch.play('drive', 0); ch.update(CUT); ch.play('car_exit', 0);
  const len = Math.min(OUT, clip.duration);
  const k: Out = { v, t: 0, len, rate: clip.duration / len, x, y, z, tell: cabin.board(seat, true, len, { body: ch.object }) };
  climbing.set(o, k);
  place(o, k);
  return true;
}

function place(o: Officer, k: Out) {
  const b = o.ch.object, v = k.v, at = toWorld(v, k.x, k.z), low = v.position.y + k.y;
  b.position.set(at.x, o.position.y + (low - o.position.y) * ease((1 - k.t / k.len - 0.35) / 0.35), at.z);
  b.rotation.set(0, v.yaw, 0);
}

export function climbingOut(o: Officer, dt: number) {
  const k = climbing.get(o);
  if (!k) return false;
  const ch = o.ch;
  o.age += dt; o.wait -= dt; k.t += dt;
  if (k.t < k.len && o.state !== 'down' && Math.abs(k.v.speed) < 4 && k.v.object.parent) { k.tell(k.t); place(o, k); ch.update(dt * k.rate); return true; }
  climbing.delete(o);
  k.tell(k.len);
  standsAlone(ch.object);
  ch.play('idle', 0); ch.update(CUT);
  ch.object.position.set(o.position.x, o.position.y, o.position.z);
  ch.object.rotation.set(0, o.yaw, 0);
  o.anim = '';
  return false;
}
