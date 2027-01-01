import * as THREE from 'three/webgpu';
import type { Ctx } from '../../../../core/types.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import type { Character, RideFit } from '../../api.ts';
import { handset } from '../drive/grip.ts';
import { easeWrist, type Ease } from '../drive/hold.ts';
import type { Part } from '../drive/rim.ts';
import { Spring, clamp, damp, ramp } from '../gait/kit.ts';
import { ArmGoal, type Frame, type Layer } from '../types.ts';
import { barOf } from './bars.ts';
import { wrapBar, type Wrapped } from './wrap.ts';
import { Limb, clasp, stir, type Clasp } from '../fight/limb.ts';

type Ride = Vehicle & { model?: { fit?: RideFit; surface?: readonly number[]; lods?: Part[][] }; roll?: number; pitch?: number; rider?: Character | null; riderMine?: boolean };
interface Figure extends Character { holder?: THREE.Object3D; ride?: RideFit | null }
interface StandIn { seesArms?(body: THREE.Object3D): boolean }

let standIn: StandIn | null = null;
try {
  const found = import.meta.glob<StandIn>('../../move-popin/arms.ts', { eager: true });
  for (const k in found) standIn = found[k];
} catch {   }

const V = () => new THREE.Vector3();
const g = new ArmGoal(), frame = new THREE.Matrix4(), inv = new THREE.Matrix4(), e = new THREE.Euler(), q = new THREE.Quaternion();
const grips = [V(), V()], hub = V(), axis = V(), eye = V(), thumb = V(), origin = V(), pole = V(), spot = V();
const mid = V(), chest = V(), near = V(), line = V(), rest = V(), UP = new THREE.Vector3(0, 1, 0), turn = new THREE.Quaternion(), wq = new THREE.Quaternion();
const L = new Limb(), jolt = new Spring();
const SWEPT = -0.5;
const eases = new Float32Array(5), wrapped: Wrapped[] = [0, 1].map(() => ({ roll: 0, swing: 0, away: 0, on: false }));
let seen = false, lastY = 0, lastV = 0, squeeze = 0, of: Ride | null = null, lean = 0, swing = 0;

const FOLLOW = 0.7, MOST = 0.4;
const OUT = 0.24, DOWN = 0.28, BACK = 0.08;
const HOLD: Clasp = { keep: 0.4, extend: 0.12, slant: 0.18, follow: 0.4, reach: 0.88 };
const EASY: Ease = [0.65, 0.65, 0.22, 0.36];

function fitOf(v: Ride) { return (v.rider as Figure | null | undefined)?.ride ?? v.model?.fit ?? null; }

function place(v: Ride, fit: RideFit) {
  const seat = fit.steer?.from ?? v.model?.surface;
  if (seat) origin.set(seat[0], seat[1], seat[2]); else origin.set(v.seat?.x ?? 0, v.seat?.y ?? 0, v.seat?.z ?? 0);
  const st = fit.steer;
  if (st) { hub.set(origin.x + st.at[0], origin.y + st.at[1], origin.z + st.at[2]); q.setFromAxisAngle(axis.set(0, Math.cos(st.rake), Math.sin(st.rake)), v.steer ?? 0); }
  else { hub.set(0, 0, 0); q.identity(); }
  for (let s = 0; s < 2; s++) grips[s].set(origin.x + (s ? 1 : -1) * Math.abs(fit.hand[0]), origin.y + fit.hand[1], origin.z + fit.hand[2]).sub(hub).applyQuaternion(q).add(hub);
  frame.makeRotationFromEuler(e.set(v.pitch ?? 0, 0, v.roll ?? 0)).premultiply(v.object.matrixWorld);
}

export function inView(ahead: number, below: number, aside: number, fov: number, was: boolean) {
  const d = Math.hypot(ahead, below, aside), give = was ? 0.25 : 0;
  if (d > 1.15 + give || d < 0.2 || Math.abs(aside) > 0.5 + give) return false;
  const drop = Math.atan2(below, ahead), most = (fov * Math.PI) / 360 + 0.22 + give;
  return drop < most && drop > -0.3 - give;
}

function judge(ctx: Ctx, v: Ride) {
  const fit = fitOf(v);
  if (!fit?.hand) return false;
  if (v.rider && standIn?.seesArms?.(v.rider.object)) return true;
  inv.makeRotationFromEuler(e.set(v.pitch ?? 0, 0, v.roll ?? 0)).premultiply(v.object.matrixWorld).invert();
  eye.setFromMatrixPosition(ctx.camera.matrixWorld).applyMatrix4(inv);
  const seat = fit.steer?.from ?? v.model?.surface;
  const x = seat ? seat[0] : v.seat?.x ?? 0, y = (seat ? seat[1] : v.seat?.y ?? 0) + fit.hand[1], z = (seat ? seat[2] : v.seat?.z ?? 0) + fit.hand[2];
  return inView(eye.z - z, eye.y - y, eye.x - x, ctx.camera.fov, seen);
}


const cam = new THREE.Matrix4(), uncam = new THREE.Matrix4(), seenAt = V();
function hide(p: THREE.Vector3, camera: THREE.PerspectiveCamera) {
  seenAt.copy(p).applyMatrix4(cam);
  const floor = -(Math.max(0, -seenAt.z) * Math.tan((camera.fov * Math.PI) / 360) + 0.16);
  if (seenAt.y > floor && seenAt.z < 0.1) { seenAt.y = floor; p.copy(seenAt.applyMatrix4(uncam)); }
}

const layer: Layer = {
  sense(ctx, view) {
    if (view !== 'ride') { seen = false; return; }
    const v = ctx.services.player.vehicle as Ride | null;
    if (!v || v.riderMine === false || ctx.services.vehicles?.ride?.fallen) return 'none';
    seen = judge(ctx, v);
    if (!seen) return 'none';
  },
  stop() { of = null; },
  pose(f: Frame, k) {
    if (f.view !== 'ride') { of = null; return; }
    const v = f.player.vehicle as Ride | null, fit = f.ride ?? (v && fitOf(v));
    if (!v || !fit) return;
    const c = f.character as Figure, R = f.ctx.services.vehicles?.ride, dt = f.dt;
    place(v, fit);
    inv.copy(frame).invert();
    eye.copy(f.eye).applyMatrix4(inv);
    const speed = Math.abs(v.speed ?? 0), y = v.object.position.y, steer = fit.steer ? v.steer ?? 0 : 0, roll = v.roll ?? 0;
    const swingTo = clamp(steer * FOLLOW, -MOST, MOST), leanTo = clamp(roll, -0.6, 0.6);
    if (of !== v || f.fresh) { of = v; lastY = y; lastV = speed; jolt.reset(); squeeze = 0; swing = swingTo; lean = leanTo; wrapped[0].on = wrapped[1].on = false; }
    if (dt > 0) {
      jolt.v += clamp((y - lastY) / dt, -2, 2) * 0.05;
      const acc = clamp((speed - lastV) / dt, -10, 10);
      jolt.v -= acc * dt * 0.02;
      lastY = y; lastV = speed;
      jolt.step(0, 16, 0.5, dt);
      squeeze += ((v.braking || R?.hopping || (R?.skid ?? 0) > 0.2 ? 1 : 0) - squeeze) * damp(10, dt);
      swing += (swingTo - swing) * damp(14, dt); lean += (leanTo - lean) * damp(8, dt);
    }
    const crank = c.crankTurn?.() ?? -1, effort = R?.effort ?? 0;
    const rock = crank >= 0 ? Math.sin(crank * Math.PI * 2) * (0.3 + effort) : 0;
    const bar = barOf(v.model?.lods?.[0], origin.x + Math.abs(fit.hand[0]), origin.y + fit.hand[1], origin.z + fit.hand[2]);
    const radius = bar.radius, set = bar.z < SWEPT ? handset(f.arms) : null, wraps = set?.bar(radius);

    mid.lerpVectors(grips[0], grips[1], 0.5);
    chest.set(eye.x + (mid.x - eye.x) * 0.5 - lean * 0.04, eye.y - DOWN + jolt.x * 0.5 - Math.abs(lean) * 0.03, eye.z + BACK);
    turn.setFromAxisAngle(UP, swing);
    L.size(f.arms);
    const over = chest.distanceTo(mid) - 0.06 - L.full * 0.8;
    if (over > 0) chest.addScaledVector(line.subVectors(mid, chest).normalize(), Math.min(over, 0.12));

    cam.copy(f.camera.matrixWorld).invert().multiply(frame); uncam.copy(cam).invert();
    HOLD.extend = 0.12 - 0.06 * squeeze;
    const swept = ramp(0.35, 0.9, -bar.z);
    HOLD.slant = 0.18 + 0.1 * swept; HOLD.follow = 0.4 - 0.25 * swept;
    const tight = clamp(0.08 + squeeze * 0.3 + ramp(0.1, 0.5, Math.abs(lean)) * 0.15 + effort * 0.08, 0, 0.5);
    for (let s = 0; s < 2; s++) {
      const x = s ? 1 : -1, at = grips[s];
      const inner = clamp(-lean * x * 2.5, -1, 1);
      near.set(x * (OUT + 0.04 * swept), -inner * 0.03 + rock * x * 0.008, 0).applyQuaternion(turn).add(chest);
      const far = near.distanceTo(at) - 0.07 - L.full * HOLD.reach;
      if (far > 0) { line.subVectors(at, near).normalize(); near.addScaledVector(line, far); near.y -= far * 0.6; }
      hide(near, f.camera);
      pole.set(x * (0.55 + 0.3 * swept + 0.15 * inner + rock * x * 0.08), -1, 0.2).applyQuaternion(turn);
      g.reset(); g.weight = 1;
      const h = f.arms.hold(s, 'grip', radius);
      stir(g.curl, s, f.time, 0.16, tight);
      spot.copy(at);
      if (set && wraps) {
        thumb.set(x * bar.x, bar.y, bar.z).normalize().applyQuaternion(q);
        const F = set.fingers[s];
        wrapBar(L, s, wraps, F.grip, at, thumb, near, pole, HOLD.extend, HOLD.reach, wrapped[s]);
        for (let i = 0; i < 5; i++) eases[i] = clamp((0.12 - g.curl[i]) * 3, 0, 0.8);
        g.digits = F.set(0, eases).pose;
        g.curl.fill(0);
        spot.copy(h.at).applyQuaternion(L.q).add(L.W);
      } else {
        thumb.set(-x * Math.max(-bar.x, 0.8), clamp(bar.y, -0.15, 0.15), Math.max(bar.z, -0.6)).normalize().applyQuaternion(q);
        rest.set(0, -0.3, -1).applyQuaternion(q);
        clasp(L, s, h, at, thumb, rest, near, pole, HOLD);
        easeWrist(L, s, h, at, HOLD.reach, EASY, 3);
      }
      L.S.applyMatrix4(frame); L.E.applyMatrix4(frame); L.W.applyMatrix4(frame);
      L.fore.transformDirection(frame); L.pole.transformDirection(frame);
      L.q.premultiply(wq.setFromRotationMatrix(frame));
      L.write(g, f.shoulders[s], spot.applyMatrix4(frame));
      g.shape = g.shape2 = 'grip'; g.radius = radius;
      k.put(s, g);
    }
  },
};
export default layer;
