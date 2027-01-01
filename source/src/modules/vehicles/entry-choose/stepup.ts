
import { Euler, Quaternion, Vector3, type Object3D } from 'three/webgpu';
import type { Ctx } from '../../../core/types.ts';
import { SEATS } from '../../characters/anims.ts';
import { depth, restore, type Seated } from '../../characters/cabinfit/fit.ts';
import type { Occupant } from '../../characters/cabinfit/occupant.ts';
import type { CabinHold } from '../../characters/cabinfit/types.ts';
import { Stage, W, clamp, ease, mix, rigs } from '../../characters/climb/jack/stage.ts';
import type { Animator } from '../../characters/motion.ts';
import { HEAD, HIPS, foot, shin, sx, thigh, toe, type Rig } from '../../characters/rig.ts';
import type { Vehicle } from '../api.ts';
import { jacking } from '../carin/state.ts';
import type { Slide } from '../entry-slide/slide.ts';
import type { Car } from '../vehicle.ts';

type P3 = { x: number; y: number; z: number };
interface Climbing { readonly entering: boolean; readonly phase: string; readonly side: number; readonly outside: P3 }
type Peek = { hold: (CabinHold & { cabin?: { car: Car } }) | null; fit: Seated | null };

const KINDS = new Set(['pickup', 'suv', 'van']);
const LOWEST = 0.78, HIGHEST = 1.15;
const TAKE = [0.03, 0.11], NEAR = [0.07, 0.23], UP = [0.14, 0.35], RISE = [0.34, 0.54];
const OFF = [0.39, 0.66], ON = [0.55, 0.72], SETTLE = [0.55, 0.7], DONE = 0.73;
const OVER = 0.05;
const CROWN = 0.17;
const DROP = 0.2;

interface Up {
  v: Car; body: Object3D; s: Climbing; slide: Slide | null; side: number;
  seat: P3; skin: number; z0: number; z1: number; ground: number;
  from: Vector3[] | null; y0: number; since: number; fresh: boolean;
}

let now: Up | null = null;

export function stepUp(ctx: Ctx, v: Vehicle, body: Object3D, s: Climbing, way: { follow?: unknown; slide?: Slide } | null, again: boolean, own: boolean) {
  now = null;
  const car = v as Car;
  if (own || !s.entering || !KINDS.has(v.kind) || car.depth || car.flooded || jacking()?.v === car) return;
  if (way?.follow && !way.slide) return;
  const d = v.cabin?.seats[0];
  if (!d || d.yaw || Math.abs(d.at.x) < 0.2 || d.at.y < LOWEST || d.at.y > HIGHEST) return;
  if (((ctx.services?.player as { wading?: { sink?: number } } | undefined)?.wading?.sink ?? 0) > 0.02) return;
  const x = d.at.x + (way?.slide?.by ?? 0), p = car.doors?.of?.({ x, z: d.at.z })?.plan;
  if (!p || p.row || p.side !== s.side || Math.sign(x) !== s.side || Math.abs(p.seat[2] - d.at.z) > 0.6) return;
  if (Math.abs(s.outside.y) > 0.4) return;
  now = { v: car, body, s, slide: way?.slide ?? null, side: s.side, seat: { x, y: d.at.y, z: d.at.z }, skin: p.x, z0: p.z0, z1: p.z1, ground: s.outside.y, from: null, y0: 0, since: 0, fresh: !again };
}
export const stepUpDone = () => { now = null; };

const S = new Stage();
let R: Rig, B: Rig;
const V = () => new Vector3();
const feet = [V(), V()], road = V(), sill = V(), rest = [V(), V()], pole = V(), bend = V(), dir = V(), aim = V(), was = V();
const soles = [new Quaternion(), new Quaternion()], sat = [new Quaternion(), new Quaternion()], q = new Quaternion(), e = new Euler();
const kept = [0, 1, 2, 3].map(() => new Quaternion()), FWD = new Vector3(0, 0, -1);

function stride(o: Vector3, a: Vector3, b: Vector3, t: number, lift: number, early = 0.3) {
  const h = ease(early, 1, t), v = ease(0.05, 0.85, t);
  return o.set(mix(a.x, b.x, h), mix(a.y, b.y, v) + lift * Math.sin(Math.PI * clamp(t)), mix(a.z, b.z, h));
}
const span = (r: readonly number[], u: number) => clamp((u - r[0]) / (r[1] - r[0]));
const sole = (o: Quaternion, side: number, face: number, pitch = 0) => o.setFromEuler(e.set(pitch, side * face, 0, 'YXZ'));

export function stepUpPose(fitted: boolean, body: Object3D, a: Animator, joints: ArrayLike<number>, out: Float32Array, row: number, turn: number, cabin: Occupant | null, dist: number) {
  const c = now;
  if (!c || c.body !== body || c.s.phase !== 'clip' || dist > 30 || a.cur.clip.name !== 'car_enter') return fitted;
  const u = a.time / a.cur.clip.dur;
  if (u >= DONE || c.slide?.going || c.slide?.led) return fitted;
  if (jacking()?.v === c.v) { now = null; return fitted; }
  const peek = cabin as unknown as Peek | null, fit = peek?.fit, space = peek?.hold?.space;
  if (!fit || !space || peek!.hold!.cabin?.car !== c.v) return fitted;
  if (!R) [R, B] = rigs(joints, 2);
  const k = a.size > 0 ? a.size : 1, sd = c.side, lead = sd < 0 ? 1 : 0, trail = 1 - lead;
  S.set(c.v.object, body, k, a.pivot * (1 - k), fitted ? 0 : turn);
  S.take(R.read(out, row));

  restore(B, fit);
  B.root.add(B.rest[0]); B.root.y -= SEATS.drive; B.root.multiplyScalar(fit.k / k);
  B.root.x += c.seat.x / k; B.root.y += c.seat.y / k; B.root.z += c.seat.z / k;
  B.root.sub(B.rest[0]); B.fk();
  const seatY = B.at[HIPS].y * k;
  for (let s = 0; s < 2; s++) { rest[s].copy(B.at[foot(s)]).multiplyScalar(k); sat[s].copy(B.world[foot(s)]); }

  const H = R.at[HIPS], ankle = R.rest[foot(0)].y * k, g = c.ground + ankle;
  const stand = R.rest[HIPS].y * k * 0.97;
  if (!c.from) {
    c.from = [0, 1].map((s) => R.at[foot(s)].clone().multiplyScalar(k));
    c.y0 = H.y * k; c.since = u;
    if (!c.fresh || u > TAKE[1]) {
      c.fresh = false;
      const o = c.s.outside;
      for (let s = 0; s < 2; s++) c.from[s].set(o.x + sx(s) * 0.12, g, o.z);
      c.y0 = c.ground + stand;
    }
  }
  if (u <= TAKE[0]) { for (let s = 0; s < 2; s++) c.from[s].copy(R.at[foot(s)]).multiplyScalar(k); c.y0 = H.y * k; return fitted; }
  const w = (c.fresh ? ease(TAKE[0], TAKE[1], u) : ease(c.since, c.since + 0.12, u)) * (1 - ease(DONE - 0.06, DONE, u));
  if (w <= 0.001) return fitted;

  const floor = c.seat.y + clamp(Number.isFinite(space.floor) ? space.floor : -0.4, -0.5, -0.2);
  const sillZ = clamp(c.seat.z - 0.12, c.z0 + 0.35, c.z1 - 0.25);
  const low = clamp(c.y0 - 0.03, c.ground + stand - 0.05, c.ground + stand), top = Math.max(seatY, low) + OVER, full = floor + ankle;
  const spring = clamp(full + DROP - low, 0, Math.min(0.08, top - low));
  const hold = Math.min(full, low + spring - DROP), hang = clamp((full - hold) / 0.12);
  sill.set(sd * (c.skin - mix(0.16, 0, hang)), hold, sillZ);
  road.set(sd * (c.skin + 0.24), g, clamp(c.seat.z + 0.32, c.z0 + 0.45, c.z1 + 0.1));
  for (let s = 0; s < 2; s++) c.from[s].y = Math.max(c.from[s].y, g - 0.03);

  let y = mix(c.y0, low, ease(0.06, 0.22, u)) + spring * ease(0.22, UP[1], u);
  y = mix(y, top, ease(RISE[0], RISE[1], u));
  y = mix(y, seatY, ease(SETTLE[0], SETTLE[1], u));
  if (!space.open) {
    const roof = depth(space.top, 0, 0.1);
    if (Number.isFinite(roof)) {
      const hd = R.at[HEAD], under = 1 - ease(c.skin - 0.1, c.skin + 0.25, hd.x * k * sd);
      const most = Math.max(c.seat.y + roof, B.at[HEAD].y * k + CROWN * k) - (hd.y - H.y + CROWN) * k;
      if (y > most) y -= (y - most) * under;
    }
  }

  stride(feet[trail], c.from[trail], road, span(NEAR, u), 0.06, 0);
  stride(feet[lead], c.from[lead], sill, span(UP, u), 0.08, 0.1);
  const off = span(OFF, u), on = span(ON, u);
  if (off > 0) stride(feet[trail], road, rest[trail], off, 0.06, 0.2);
  if (on > 0) stride(feet[lead], sill, rest[lead], on, 0.04, 0);

  R.root.y += ((y - H.y * k) * w) / k;
  R.fk();

  const L = (R.len(thigh(0), shin(0)) + R.len(shin(0), foot(0))) * 0.98 * k;
  const hip = was.copy(R.at[thigh(trail)]).multiplyScalar(k), far = dir.subVectors(feet[trail], hip).length();
  const heel = clamp((far - L * 0.93) / (L * 0.07));
  if (far > L) {
    const down = Math.sqrt(Math.max(0.25 * L * L, L * L - dir.x * dir.x - dir.z * dir.z));
    const away = ease(0, 0.5, off);
    feet[trail].y = Math.max(feet[trail].y, hip.y - down);
    feet[trail].lerp(aim.copy(hip).addScaledVector(dir, L / far), away);
  }

  sole(soles[lead], sd, mix(0.2, mix(0.55, 0.9, hang), ease(UP[0], UP[1], u)), 0.45 * hang * ease(UP[0], UP[1], u)).slerp(sat[lead], ease(0, 1, on));
  sole(soles[trail], sd, mix(0.1, 0.45, ease(NEAR[0], NEAR[1], u)), -0.5 * heel * (1 - ease(0, 0.6, off))).slerp(sat[trail], ease(0.3, 1, off));

  for (let s = 0; s < 2; s++) {
    const t = thigh(s), h = R.at[t];
    aim.copy(feet[s]).divideScalar(k);
    const home = s === lead ? ease(0, 1, on) : ease(0.4, 1, off);
    pole.set(-sd * 0.3 + sx(s) * 0.2, 0.5, -1).normalize();
    dir.subVectors(aim, h).normalize();
    pole.y += 1.2 * clamp(-dir.z);
    pole.addScaledVector(dir, -pole.dot(dir)).normalize();
    dir.subVectors(R.at[foot(s)], h).normalize();
    bend.subVectors(R.at[shin(s)], h); bend.addScaledVector(dir, -bend.dot(dir));
    if (bend.lengthSq() > 1e-4) pole.lerp(bend.normalize(), home);
    for (let i = 0; i < 4; i++) kept[i].copy(R.local[t + i]);
    R.ik(t, t + 1, t + 2, aim, pole, FWD);
    R.turnTo(foot(s), soles[s]);
    R.local[toe(s)].identity();
    if (w < 0.999) for (let i = 0; i < 4; i++) R.local[t + i].copy(q.copy(kept[i]).slerp(R.local[t + i], w));
    for (let i = 0; i < 4; i++) R.fk1(t + i);
  }
  S.put(R).write(out, row * W);
  return true;
}
