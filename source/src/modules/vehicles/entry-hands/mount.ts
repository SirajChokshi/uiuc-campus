import { Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import { SEATS } from '../../characters/anims.ts';
import { depth, restore, type Seated } from '../../characters/cabinfit/fit.ts';
import type { CabinHold } from '../../characters/cabinfit/types.ts';
import { markFitted } from '../../characters/climb/carin/hands.ts';
import { arm, bend, bump, clamp, ease, hipsAt, keys, leg, look, mix, place, rigs, spin, swing, torso, turned, W } from '../../characters/climb/jack/stage.ts';
import type { Animator } from '../../characters/motion.ts';
import { HEAD, HIPS, foot, hand, shin, sx, thigh, type Rig } from '../../characters/rig.ts';
import type { CarCabin } from '../cabinfit/cabin.ts';
import { aboard } from './small.ts';

const SEAT = SEATS.drive, CROWN = 0.17;
const FROM = 0.14, TO = 0.78;

export const mounted = (seated: number) => clamp((seated - FROM) / (TO - FROM));

interface Style {
  across: number[]; rise: number[];
  turn: number[];
  lean: number;
  lead: [number, number]; trail: [number, number];
  short: number;
  ahead: number;
}
const CART: Style = { across: [0, 0, 0.3, 0.3, 0.65, 0.82, 1, 1], rise: [0, 0, 0.4, 0.07, 0.75, 0.03, 1, 0], turn: [0, 0, 0.3, 0.75, 0.55, 0.6, 1, 0], lean: 0.22, lead: [0.05, 0.42], trail: [0.45, 0.85], short: 0.12, ahead: 0.1 };
const PLOW: Style = { across: [0, 0, 0.25, 0.25, 0.6, 0.62, 1, 1], rise: [0, 0, 0.25, 0.06, 0.6, 0.13, 1, 0], turn: [0, 0, 0.3, 1.0, 0.6, 0.9, 1, 0], lean: 0.42, lead: [0.05, 0.42], trail: [0.4, 0.85], short: 0.3, ahead: 0.12 };

let R: Rig, I: Rig, S: Rig;
const V = () => new Vector3();
const pos = V(), sc = V(), goal = V(), pole = V(), shift = V(), hip = V(), feet = [V(), V()];
const rot = new Quaternion(), M = new Matrix4();

export function mountPose(a: Animator, poses: Float32Array, out: Float32Array, row: number, hold: CabinHold | null, fit: Seated | null, like: Rig): boolean {
  const on = aboard(), h = hold as (CabinHold & { cabin?: CarCabin }) | null, name = a.cur.clip.name;
  if (!on || !a.hero || h?.cabin?.car !== on.v || !h.space || (name !== 'car_enter' && name !== 'car_exit')) return false;
  const { s, v } = on, entering = name === 'car_enter';
  if (entering !== s.entering) return false;
  markFitted(a);
  const t = mounted(s.seated);
  if (t >= 1 && fit) return false;
  if (!R) [R, I, S] = rigs(like.rest.flatMap((p) => p.toArray()), 3);
  const st = on.kind === 'plow' ? PLOW : CART, side = s.side, c = h.space;

  M.copy(h.toBody).decompose(pos, rot, sc);
  const seatY = s.seat.y + SEAT, k = ease(0.6, 1, t);
  const s0 = a.scale > 0 ? a.scale : a.size || 1, s1 = (fit?.k ?? 1) * sc.y, size = mix(s0, s1, k);
  const ground = s.outside.y / size, ox = (s.outside.x - s.seat.x) / size, oz = (s.outside.z - s.seat.z) / size;

  I.read(poses, a.standing().start);
  place(I, ox, ground, oz);
  if (fit) restore(S, fit); else S.read(poses, (a.clip('drive') ?? a.standing()).start);
  S.root.add(S.rest[0]); S.root.y -= SEAT; S.root.multiplyScalar(s1 / size); S.root.y += seatY / size; S.root.sub(S.rest[0]);
  S.fk();

  const go = keys(t, st.across), face = side * keys(t, st.turn), mid = bump(0, 0.35, 0.6, 1, t);
  hip.lerpVectors(I.at[HIPS], S.at[HIPS], go);
  hip.y += keys(t, st.rise) / size;
  hip.z -= (st.ahead / size) * mid;

  const inner = side < 0 ? 1 : 0;
  for (let i = 0; i < 2; i++) {
    const from = I.at[foot(i)], to = S.at[foot(i)], f = feet[i];
    if (i === inner) {
      const [p, r] = st.lead, u = ease(p, r, t), on2 = ease(st.trail[0], st.trail[1] + 0.05, t);
      f.lerpVectors(from, to, u);
      f.x += side * (st.short / size) * u * (1 - on2);
      f.z += (st.ahead / size) * u * (1 - on2) * 0.5;
      f.y = mix(from.y, to.y, ease(p - 0.02, mix(p, r, 0.6), t)) + 0.1 * Math.sin(Math.PI * u);
    } else {
      const [p, r] = st.trail, u = ease(p, r, t);
      f.lerpVectors(from, to, u);
      f.y = mix(from.y, to.y, ease(p, mix(p, r, 0.55), t)) + 0.12 * Math.sin(Math.PI * u);
    }
  }

  R.copy(I).blend(S, ease(0.35, 1, t));
  hipsAt(R, hip.x, hip.y, hip.z);
  spin(R, face);
  bend(R, HIPS, st.lean * 0.3 * mid);
  torso(R, st.lean * 0.7 * mid, side * 0.15 * mid);
  look(R, 0.15 * bump(0, 0.2, 0.4, 0.7, t) - st.lean * 0.4 * mid, side * 0.3 * bump(0, 0.15, 0.4, 0.7, t));
  R.fk();

  const top = c.open ? Infinity : depth(c.top, 0, 0.1);
  if (Number.isFinite(top)) {
    const edge = (v.size.x / 2 - Math.abs(s.seat.x)) / size, under = 1 - ease(edge - 0.1, edge + 0.3, R.at[HEAD].x * side);
    const roof = (seatY + top) / size - 0.03, over = () => (R.at[HEAD].y + CROWN - roof) * under;
    let o = over();
    if (o > 0) { torso(R, clamp(o * 2, 0, 0.45)); R.fk(); o = over(); }
    if (o > 0) { R.root.y -= Math.min(o, 0.15); R.fk(); }
  }

  let sink = 0;
  for (let i = 0; i < 2; i++) {
    const H = R.at[thigh(i)], f = feet[i], L = (R.len(thigh(i), shin(i)) + R.len(shin(i), foot(i))) * 0.98;
    const flat = Math.hypot(f.x - H.x, f.z - H.z), room = Math.sqrt(Math.max(0.05, L * L - flat * flat));
    const held = i === inner ? 1 - ease(st.lead[0], st.lead[0] + 0.1, t) : 1 - ease(st.trail[0] - 0.2, st.trail[0] + 0.1, t);
    sink = Math.max(sink, (H.y - f.y - room) * held);
  }
  if (sink > 0) { R.root.y -= Math.min(sink, 0.1); R.fk(); }
  const limbs = ease(0, 0.12, t);
  for (let i = 0; i < 2; i++) {
    const f = feet[i];
    f.y = Math.min(f.y, R.at[thigh(i)].y - 0.2);
    turned(pole, sx(i) * 0.2, 0.3, -1, face);
    leg(R, i, f, face * 0.8, 0, pole);
  }

  const outer = 1 - inner;
  swing(R, outer, mid, 0.35, 0.12, 0.5);
  turned(pole, sx(inner) * 0.6, -1, 0.4, face);
  goal.copy(S.at[hand(inner)]);
  arm(R, inner, ease(0.1, 0.45, t), goal, pole, 0.6);
  turned(pole, sx(outer) * 0.6, -1, 0.4, face);
  goal.copy(S.at[hand(outer)]);
  arm(R, outer, ease(0.45, 0.85, t), goal, pole, 0.6);

  if (limbs < 1) { I.blend(R, limbs); R.copy(I); }
  if (k > 0) R.blend(S, k);

  shift.set(0, -seatY, 0).applyQuaternion(rot).add(pos).divideScalar(size);
  R.root.add(R.rest[0]).applyQuaternion(rot).add(shift).sub(R.rest[0]);
  R.local[HIPS].premultiply(rot);
  R.fk().write(out, row * W);
  a.size = size; a.pivot = 0;
  return true;
}
