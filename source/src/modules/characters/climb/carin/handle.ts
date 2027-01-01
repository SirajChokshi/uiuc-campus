import { Quaternion, Vector3 } from 'three/webgpu';
import type { Car } from '../../../vehicles/vehicle.ts';
import type { Animator } from '../../motion.ts';
import { addBend, clamp, ease } from '../../motionfx/pose.ts';
import { CHEST, HEAD, HIPS, NECK, SPINE, foot, fore, hand, thigh, toe, upper, type Rig } from '../../rig.ts';
import { tornOff } from '../../../vehicles/entry-cover/torn.ts';
import { styleOf } from './variants.ts';

interface Seq { readonly entering: boolean; readonly progress: number; readonly side: number; readonly hurry: boolean; readonly whole: number }
type Leaf = NonNullable<ReturnType<Car['doors']['of']>>;
interface Reach { car: Car; leaf: Leaf; seq: Seq; w: number; held: number; led: boolean }

let now: Reach | null = null;

const WIDE = 0.28;

export function reachFor(car: unknown, seq: Seq) {
  const v = car as Car;
  if (now?.car === v && now.seq === seq) return;
  now = null;
  if (!seq.entering || seq.whole < 1 || !v.doors || styleOf(v) !== 'tall') return;
  const seat = v.cabin?.seats[0]?.at ?? v.seat, leaf = v.doors.of(seat);
  if (!leaf || tornOff(v, leaf.id) || leaf.plan.slide || leaf.plan.side !== seq.side) return;
  now = { car: v, leaf, seq, w: 0, held: 0, led: false };
}
export function letGo() { now = null; }
export const reaching = (car: unknown) => now?.car === car;

function lead(c: Reach) {
  const g = c.leaf.grips?.find((q) => q.progress && !q.over);
  if (!g || g.len < 1) return;
  c.led = true;
  const follow = g.progress!;
  let from = NaN;
  g.keys[0] = 0; g.keys[1] = WIDE;
  g.progress = () => {
    const u = follow();
    if (!(u < 1) || now !== c) return u;
    const at = c.seq.progress, t = at < 0 ? at / g.len : at;
    if (Number.isNaN(from)) {
      if (c.held < 0.04 && at < 0.1 && !c.seq.hurry) return -0.01;
      from = t;
    }
    return t < WIDE ? ((t - from) / Math.max(0.05, WIDE - from)) * WIDE : t;
  };
}

const at = new Vector3(), goal = new Vector3(), edge = new Vector3(), tmp = new Vector3(), wrist = new Vector3(), q = new Quaternion();
const feet = [new Vector3(), new Vector3()], soles = [new Quaternion(), new Quaternion()];

export function reachHandle(a: Animator, r: Rig, dt: number, x: number, y: number, z: number, face: number) {
  const c = now;
  if (!c || !c.car.alive) return;
  if (!c.led) lead(c);
  dt = clamp(dt, 0, 0.1);
  const p = c.leaf.plan, side = p.side, s = side < 0 ? 1 : 0, H = c.leaf.handle, k = a.size > 0 ? a.size : 1;
  const ang = side * Math.abs(p.angle) * c.leaf.open, co = Math.cos(ang), sn = Math.sin(ang);
  c.car.object.updateWorldMatrix(true, false);
  const cs = Math.cos(face), fs = Math.sin(face);
  const place = (o: Vector3, hx: number, hz: number) => {
    const dx = hx - p.hx, dz = hz - p.hz;
    at.set(p.hx + co * dx + sn * dz, H.y, p.hz - sn * dx + co * dz).applyMatrix4(c.car.object.matrixWorld);
    const ox = at.x - x, oz = at.z - z;
    return o.set((ox * cs - oz * fs) / k, (at.y - y) / k, (ox * fs + oz * cs) / k);
  };
  place(goal, H.x + side * 0.07, H.z);

  const sh = r.at[upper(s)], L = (r.len(upper(s), fore(s)) + r.len(fore(s), hand(s))) * 0.97;
  const far = goal.distanceTo(sh) / L, prog = c.seq.progress;
  const want = !c.seq.hurry && prog > -0.6 && prog < 0.16 && c.leaf.open < 0.25 && far < 2.2 ? 1 : 0;
  c.w = want ? Math.min(1, c.w + dt / 0.26) : Math.max(0, c.w - dt / 0.35);
  if (c.w <= 0) return;
  const w = ease(0, 1, c.w);

  const H0 = r.at[HIPS], toward = clamp(Math.atan2(-(goal.x - H0.x), -(goal.z - H0.z)), -0.9, 0.9);
  const lean = clamp((far - 0.8) * 0.5, 0, 0.2) * w;
  addBend(r, SPINE, lean * 0.5, toward * 0.25 * w);
  addBend(r, CHEST, lean * 0.5, toward * 0.3 * w);
  addBend(r, NECK, 0, toward * 0.15 * w);
  addBend(r, HEAD, 0, toward * 0.15 * w);
  r.fk();
  tmp.subVectors(goal, sh);
  let d = tmp.length();
  const by = clamp(d - L, 0, 0.15 / k) * w;
  if (by > 0.001) {
    for (let i = 0; i < 2; i++) { feet[i].copy(r.at[foot(i)]); soles[i].copy(r.world[foot(i)]); }
    tmp.y = 0;
    r.root.addScaledVector(tmp.normalize(), by); r.fk();
    for (let i = 0; i < 2; i++) { r.reach(thigh(i), feet[i], 0.03); r.turnTo(foot(i), soles[i]); r.fk1(toe(i)); }
    tmp.subVectors(goal, sh); d = tmp.length();
  }
  const off = ease(0.15, 0.55, c.leaf.open);
  if (off > 0) goal.lerp(place(edge, H.x + side * 0.1, p.z1 + 0.1), off);
  tmp.subVectors(goal, sh); d = tmp.length();
  if (d > L) goal.copy(sh).addScaledVector(tmp, L / d);
  q.copy(r.world[hand(s)]);
  r.reach(upper(s), wrist.lerpVectors(r.at[hand(s)], goal, w), -0.05);
  r.turnTo(hand(s), q);
  r.fk();
  if (c.w > 0.9) c.held += dt;
}
