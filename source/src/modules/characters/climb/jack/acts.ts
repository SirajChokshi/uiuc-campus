import { Vector3, type Object3D } from 'three/webgpu';
import { GROUP } from '../../../../core/physics.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import type { DoorGrip } from '../../../vehicles/dooranim/api.ts';
import { frame, spot } from '../../../vehicles/roadlife/state.ts';
import type { Car } from '../../../vehicles/vehicle.ts';
import { SEATS, type Baked } from '../../anims.ts';
import type { Character } from '../../api.ts';
import { reflect } from '../../cabinfit/fit.ts';
import type { Animator } from '../../motion.ts';
import { HIPS, type Rig } from '../../rig.ts';
import { acts } from './clips.ts';
import { Stage, W, clamp, ease, mix, place, rigs } from './stage.ts';

const OFFICER = { x: -1.15, z: 0.4 }, KNEEL = { x: -1.6, z: 0.3 };
const LEAD = 0.25;

interface Arrest {
  ctx: Ctx; v: Car; driver: Character; officer: Character; side: number; seat: Vector3; ground: number; out: number;
  t0: number; grip: DoorGrip | null; from: { x: number; z: number } | null;
}
let arrest: Arrest | null = null;

const take = (n: string) => acts?.clips.get(n);
const carOf = (v: Vehicle | null | undefined) => (v && 'doors' in v && typeof (v as Car).doors?.of === 'function' ? (v as Car) : null);

export function arrestFromCar(ctx: Ctx, v: Vehicle | null | undefined, driver: Character, officer: Character | null | undefined): boolean {
  const car = carOf(v);
  if (!car || !officer || !take('jack_arrested') || !take('jack_arrest') || Math.abs(car.speed) > 2) return false;
  const s = car.cabin?.seats[0];
  if (!s || s.yaw || s.rear || Math.abs(s.at.x) < 0.2 || s.at.y > 1.1) return false;
  const leaf = car.doors.of(s.at);
  if (!leaf || leaf.plan.slide || leaf.plan.side !== Math.sign(s.at.x)) return false;
  const P = ctx.services.player, dp = P?.character === driver && P.position ? P.position : driver.object.getWorldPosition(new Vector3());
  const side = leaf.plan.side, op = officer.object.getWorldPosition(new Vector3());
  const [dx] = frame(car, dp.x, dp.z), [ox, oz] = frame(car, op.x, op.z);
  if (dx * side < 0) return false;
  const out = clamp(leaf.plan.x - Math.abs(s.at.x) - 0.55, -0.1, 0.3);
  const at = (q: { x: number; z: number }) => ({ x: s.at.x + side * (Math.abs(q.x) + out), z: s.at.z + q.z });
  const st = at(OFFICER), kn = at(KNEEL);
  if (Math.hypot(ox - st.x, oz - st.z) > 4) return false;
  const ground = dp.y - car.position.y, a0 = spot(car, side * (leaf.plan.x + 0.15), 0, s.at.z), a1 = spot(car, kn.x + side * 0.5, 0, kn.z + 0.4);
  const ex = a1.x - a0.x, ez = a1.z - a0.z, n = Math.hypot(ex, ez);
  if (ctx.physics.raycast({ x: a0.x, y: dp.y + 0.8, z: a0.z }, { x: ex / n, y: 0, z: ez / n }, n, GROUP.static | GROUP.prop | GROUP.vehicle)) return false;
  endArrest();
  const j: Arrest = { ctx, v: car, driver, officer, side, seat: new Vector3(s.at.x, s.at.y, s.at.z), ground, out, t0: ctx.time, grip: null, from: null };
  j.grip = car.doors.use(leaf.seat, { entering: true, seconds: 1, clip: false, sound: false, progress: () => {
    if (arrest !== j) return 2;
    const t = ctx.time - j.t0;
    return t < 0.3 ? 0.25 * (t / 0.3) : 0.5;
  } });
  arrest = j;
  return true;
}

export const acting = () => !!arrest;

export function endArrest() { const j = arrest; arrest = null; j?.grip?.release(); }

const S = new Stage();
let R: Rig, A: Rig, B: Rig;

function sample(r: Rig, c: Baked, t: number, mirror = false) {
  const row = c.start + clamp(t / c.clip.dur) * c.frames;
  return mirror ? reflect(B.read(acts!.data, row), r) : r.read(acts!.data, row).fk();
}

function shift(r: Rig, x: number, y: number, z: number) { r.root.x += x; r.root.y += y; r.root.z += z; return r.fk(); }

function poseArrest(j: Arrest, officer: boolean) {
  const c = take(officer ? 'jack_arrest' : 'jack_arrested')!, t = j.ctx.time - j.t0 - LEAD, sd = j.side, k = acts!.k;
  sample(A, c, Math.max(0, t), sd > 0);
  const hips = A.at[HIPS], o = Math.abs(hips.x) / k;
  const outside = officer ? 1 : ease(0.1, 0.9, o);
  const y = officer ? S.u(j.ground) : mix(S.u(j.seat.y - SEATS.drive), S.u(j.ground), outside);
  place(A, S.u(j.seat.x + sd * j.out * outside), y, S.u(j.seat.z));
  if (officer) {
    if (!j.from) j.from = { x: R.at[HIPS].x * S.s, z: R.at[HIPS].z * S.s };
    const start = { x: j.seat.x + sd * (Math.abs(OFFICER.x) * k * S.s + j.out), z: j.seat.z + OFFICER.z * k * S.s };
    const far = Math.hypot(j.from.x - start.x, j.from.z - start.z), span = clamp(far / 4, 0.2, 0.4);
    const w = ease(-LEAD, -LEAD + span, t);
    if (w < 1) {
      shift(A, S.u(j.from.x - start.x) * (1 - w), 0, S.u(j.from.z - start.z) * (1 - w));
      R.blend(A, ease(-LEAD, 0, t)).fk();
      return;
    }
  }
  R.copy(A).fk();
}

export function actPose(fitted: boolean, body: Object3D, a: Animator, joints: ArrayLike<number>, out: Float32Array, row: number, turn: number) {
  const j = arrest;
  if (!j) return fitted;
  const P = j.ctx.services.player;
  if (!j.v.alive || !j.officer.object.parent || j.ctx.time - j.t0 > 6 || (P?.character === j.driver && P.mode !== 'locked')) { endArrest(); return fitted; }
  const officer = body === j.officer.object;
  if (!officer && body !== j.driver.object) return fitted;
  if (!R) [R, A, B] = rigs(joints, 3);
  const size = a.size > 0 ? a.size : 1;
  S.set(j.v.object, body, size, a.pivot * (1 - size), fitted ? 0 : turn);
  S.take(R.read(out, row));
  poseArrest(j, officer);
  S.put(R).write(out, row * W);
  return true;
}
