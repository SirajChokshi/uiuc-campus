
import { Euler, Quaternion, Vector3, type Object3D } from 'three/webgpu';
import type { DetailRig } from '../../../detail/bind.ts';
import { BROW_IN, BROW_OUT, CLIP_JAW, CORNER, EYE, LID_LOW, LID_UP, MOODS, MOUTH, RANGES, SWAY, jawCap } from '../../../detail/joints.ts';
import type { Poser } from '../../../detail/pose.ts';
import { intentOf, type ExpressionState, type Intent, type Moving } from '../../../express/driver.ts';
import type { Animator } from '../../../motion.ts';
import { CHEST, HEAD, JAW, NB, NECK, clav, sx, type Rig } from '../../../rig.ts';
import { bodyOf } from '../../life/intent.ts';
import { sculpted } from '../face/index.ts';
import { LOWER, NOD, SMILE as SMILING, TILT, WIDEN } from '../face/moods.ts';
import type { Binding, Frame, Lane, N, Vertex } from '../lane.ts';
import { BROW, KNIT, LOPSIDE, Mind, PRESS, SMILE, WIDE, animated, startTuning, tuning, type Around } from '../authored.ts';
import * as TSL from 'three/tsl';
import { WORLD } from '../../../motionfx/controls.ts';
import { read } from '../store.ts';
import { RANGE } from '../slots.ts';
import { ATTR, layBreath } from './breath.ts';

const clamp = (x: number, a = 0, b = 1) => (x > a ? (x < b ? x : b) : a);
const soft = (x: number, most: number) => most * Math.tanh(x / most);
const MOOD_LIST = [MOODS.smile, MOODS.frown, MOODS.surprise];
const SHIFTS = [BROW_IN, BROW_OUT, CORNER];

interface Bound { side: number; high: number; deep: number; rare: boolean }
interface State { mind: Mind; of: Intent; A: Around;   steady: number }
const STANDING = /^(idle\d?$|idle_(?!texting|loosen))/;

const bound = new WeakMap<DetailRig, Bound>();
const states = new WeakMap<Poser, State>();

function authored(b: Binding): unknown {
  for (const s of b.skins) {
    const m = (Array.isArray(s.material) ? s.material[0] : s.material)?.userData?.face_life;
    if (m !== undefined) return m;
    for (const bone of s.skeleton?.bones ?? []) if (bone.userData?.face_life !== undefined) return bone.userData.face_life;
    for (let o: Object3D | null = s; o; o = o.parent) if (o.userData?.face_life !== undefined) return o.userData.face_life;
  }
  return undefined;
}

export function bindLife(b: Binding) {
  const D = b.D;
  let any = false;
  for (let k = EYE; k < SWAY; k++) if (D.has[k]) any = true;
  if (!any) return;
  const F = D.range, R = RANGES;
  startTuning(D, b.parts.map((p) => p.g), authored(b));
  bound.set(D, {
    side: D.gaze ? D.gaze[0] : R.gazeYaw * F.gaze, high: D.gaze ? D.gaze[1] : R.gazeUp * F.gaze, deep: D.gaze ? D.gaze[2] : R.gazeDown * F.gaze,
    rare: animated(b),
  });
}

export function forgetLife(P: Poser) { states.delete(P); }
export const lifeOf = (P: Poser): Mind | undefined => states.get(P)?.mind;

const qa = new Quaternion(), qb = new Quaternion(), qc = new Quaternion(), E = new Euler(0, 0, 0, 'YXZ');
const AX = new Vector3(1, 0, 0), AZ = new Vector3(0, 0, 1), va = new Vector3(), vb = new Vector3(), vc = new Vector3();
const moods = new Float64Array(3);

let T: Float32Array = new Float32Array(0), O = 0;
function put(k: number, q: Quaternion, t: Vector3) {
  const i = O + (NB + k) * 8;
  T[i] = q.x; T[i + 1] = q.y; T[i + 2] = q.z; T[i + 3] = q.w; T[i + 4] = t.x; T[i + 5] = t.y; T[i + 6] = t.z;
}
function turn(D: DetailRig, k: number, q: Quaternion, about = k) {
  vc.fromArray(D.pivot, about * 3);
  va.copy(vc).applyQuaternion(q).negate().add(vc);
  put(k, q, va);
}
function slide(D: DetailRig, k: number, dy: number, r: number, u: number) {
  const tip = (dy / r) * 0.4;
  qc.setFromAxisAngle(AX, tip);
  vc.fromArray(D.pivot, k * 3);
  va.copy(vc).applyQuaternion(qc).negate().add(vc);
  va.y += dy - Math.sin(tip) * r; va.z -= (1 - Math.cos(tip)) * r + 0.05 * r * u;
  put(k, qc, va);
}

const ql = new Quaternion(), qw = new Quaternion();
function swing(rig: Rig, at: number, from: number, to: number, by: Quaternion) {
  const o = O + at * 8;
  const px = rig.rest[at];
  vc.copy(px).applyQuaternion(qb.fromArray(T, o));
  const q = qw.copy(qb).multiply(by).multiply(ql.copy(qb).invert());
  vc.x += T[o + 4]; vc.y += T[o + 5]; vc.z += T[o + 6];
  for (let b = from; b <= to; b++) {
    const i = O + b * 8;
    qb.fromArray(T, i).premultiply(q).toArray(T, i);
    va.fromArray(T, i + 4).sub(vc).applyQuaternion(q).add(vc).toArray(T, i + 4);
  }
}

export function poseLife(D: DetailRig, P: Poser, rig: Rig, anim: Animator, state: ExpressionState, table: Float32Array, src: number, out: number,
  w: number, dt: number, jumped: boolean) {
  const B = bound.get(D), U = tuning(D);
  if (!B || !U?.asked) return;
  const I = intentOf(state);
  if (!I) return;
  let S = states.get(P);
  if (!S || S.of !== I) {
    S = { mind: new Mind(I.seed), of: I, A: { yaw: 0, pitch: 0, speed: 0, side: 0, high: 0, deep: 0, gaze: 1, blink: 1, expression: 1, warmth: 0, free: 1 }, steady: 0 };
    states.set(P, S);
  }
  const M = S.mind, A = S.A, C = bodyOf(anim);
  if (jumped) M.reset();
  va.set(0, 0, -1).applyQuaternion(rig.world[HEAD]);
  A.yaw = Math.atan2(-va.x, -va.z) + P.stance.yaw * P.stance.flip;
  A.pitch = Math.asin(clamp(va.y, -1, 1));
  const clip = anim.cur.clip;
  A.speed = clip.stride ? Math.max(clip.speed ?? 0, anim.speed ?? 0) : 0;
  A.side = B.side; A.high = B.high; A.deep = B.deep;
  A.rare = B.rare;
  const sculpt = sculpted(D);
  A.sculpted = !!sculpt;
  A.gaze = U.gaze * (sculpt ? 0.8 : 1); A.blink = U.blink; A.expression = U.expression; A.warmth = U.warmth; 
  const given = C?.breath;
  A.breath = given && (given.fresh || dt <= 0) && given.shown > 0 ? given : null;
  if (given && dt > 0) given.fresh = false;
  const mv = anim as Animator & Moving, over = Math.max(mv.layer?.w ?? 0, mv.poise?.w ?? 0);
  A.free = anim.flight?.on || anim.held || mv.ctl?.grip ? 0 : 1 - clamp(over / 0.3);
  M.update(I, A, dt);
  let steady = 0;
  if (sculpt) {
    const go = anim.ctl?.intent;
    const on = STANDING.test(clip.name) && !anim.moving && !(go && go.left > 0 && go.speed > 0) && !anim.ctl?.target() && !I.locked && !WORLD.scripted ? A.free * M.calm : 0;
    S.steady = jumped ? on : S.steady + (on - S.steady) * (1 - Math.exp(-(on > S.steady ? 2.5 : 8) * Math.max(0, dt)));
    va.set(0, 0, -1).applyQuaternion(rig.world[HEAD]);
    steady = -soft(Math.atan2(-va.x, -va.z), 0.4) * 0.75 * S.steady * w;
  }
  if (w <= 0) return;
  T = table; O = out;

  const F = D.range, R = RANGES, L = D.lids, X = M.face;
  moods[0] = clamp(I.felt); moods[1] = clamp(I.frown); moods[2] = clamp(I.surprise);
  let up = 0, low = 0, jaw = I.panting ? M.mouth : I.jaw;
  for (let i = 0; i < 3; i++) { const m = MOOD_LIST[i]; up += m.up * moods[i]; low += m.low * moods[i]; jaw += m.jaw * moods[i]; }
  const lids = clamp(Math.max(I.lids, U.rest * M.calm)), blink = M.shut;


  const lp = M.lidPitch, f = U.follow, most = 0.035 + 0.2 * M.intent;
  const follow = lp < 0 ? soft(-lp * (0.5 + 0.35 * M.intent), most) * f : -soft(lp * 0.6 * f, R.lidLift);
  const base = Math.max(up, lids * R.lidUpper + Math.min(up, 0));
  let U0 = base + follow - X[WIDE] * 0.06 - X[BROW] * 0.03;
  U0 = Math.max(U0, -R.lidLift);
  U0 = Math.min(U0, R.lidUpper);
  const L0 = clamp(low + X[SMILE] * 0.02 + clamp(lp * 0.2 * f, -0.03, 0.01), -0.03, R.lidLower);

  if (sculpt) {
    const Q = M.moods, both = (c: number) => (Q.left[c] + Q.right[c]) / 2;
    U0 = clamp(U0 + both(LOWER) * 0.09 - both(WIDEN) * 0.06, -R.lidLift, R.lidUpper);
    for (let s = 0; s < 2; s++) {
      const Y = s ? Q.right : Q.left, u = clamp(U0 + (Y[LOWER] - both(LOWER)) * 0.09, -R.lidLift, R.lidUpper) / R.lidUpper;
      sculpt.shut[s] = u + (1 - u) * blink;
    }
    sculpt.moods = Q; sculpt.live = true;
    for (let i = 0; i < 3; i++) sculpt.given[i] = moods[i];
  }
  state.blink = clamp(Math.max(0, U0) / R.lidUpper + (1 - Math.max(0, U0) / R.lidUpper) * blink);
  state.jaw = clamp(jaw); state.smile = clamp(moods[0] + X[SMILE]); state.frown = clamp(moods[1] + X[KNIT] * 0.5); state.surprise = moods[2];
  if (sculpt) state.smile = clamp(Math.max(moods[0], (M.moods.left[SMILING] + M.moods.right[SMILING]) / 2));
  state.gaze[0] = M.yaw; state.gaze[1] = M.pitch;

  let open = 0;
  if (D.has[MOUTH]) {
    qa.fromArray(table, src + HEAD * 8).invert().multiply(qb.fromArray(table, src + JAW * 8));
    const sg = qa.w < 0 ? -1 : 1, cap = jawCap(F), given = (clamp(-2 * Math.atan2(sg * qa.x, sg * qa.w), 0, CLIP_JAW) / CLIP_JAW) * cap;
    open = given + (Math.max(given, Math.min(1, jaw) * cap) - given) * w;
    turn(D, MOUTH, qc.setFromAxisAngle(AX, -open));
  }
  const browUp = clamp(M.browPitch, -0.06, 0.15) * 0.012 * U.follow;

  for (let s = 0; s < 2; s++) {
    const k = sx(s), fav = k === M.favour;
    const share = 1 + X[LOPSIDE] * (fav ? 0.4 : -0.6) + (fav ? 0.06 : -0.06);
    if (D.has[EYE + s]) {
      const pitch = clamp(M.pitch - 0.04 * blink, -B.deep, B.high) * w, yaw = clamp(M.yaw + k * M.verge, -B.side, B.side) * w;
      qc.setFromEuler(E.set(pitch, yaw, 0, 'YXZ'));
      vc.fromArray(D.pivot, (EYE + s) * 3);
      va.copy(vc).applyQuaternion(qc).negate().add(vc);
      if (L) va.z += L.r[s] * 0.3 * Math.min(1, F.blink) * blink * blink * w;
      put(EYE + s, qc, va);
    }
    if (L) {
      const a = Math.max(0, U0) / R.lidUpper, b = (Math.max(0, L0) / R.lidLower) * 0.6, u = (a + (1 - a) * blink) * w, l = (b + (1 - b) * blink) * w;
      slide(D, LID_UP + s, -L.up[s] * u, L.r[s], u); slide(D, LID_LOW + s, L.low[s] * l, L.r[s], l);
    } else {
      const kb = F.blink * w;
      const shutAt = R.lidUpper * kb, at = (U0 - follow) * kb + follow * w * Math.min(1, F.blink * 2);
      const now = clamp(at, -R.lidLift * kb, shutAt);
      if (D.has[LID_UP + s]) turn(D, LID_UP + s, qc.setFromAxisAngle(AX, -(now + (shutAt - now) * blink)));
      if (D.has[LID_LOW + s]) turn(D, LID_LOW + s, qc.setFromAxisAngle(AX, (L0 + (R.lidLower - L0) * blink) * kb));
    }
    for (let n = 0; n < 3; n++) {
      const j = SHIFTS[n] + s;
      if (!D.has[j]) continue;
      vb.set(0, 0, 0);
      for (let i = 0; i < 3; i++) { const m = MOOD_LIST[i], o = n === 0 ? m.inner : n === 1 ? m.outer : m.corner; vb.x += o[0] * moods[i]; vb.y += o[1] * moods[i]; vb.z += o[2] * moods[i]; }
      const raise = X[BROW] * (fav ? 1.15 : 0.85), knit = X[KNIT];
      if (n === 0) { vb.x -= 0.003 * knit; vb.y += 0.005 * raise - 0.003 * knit + browUp; }
      else if (n === 1) vb.y += 0.0045 * raise - 0.001 * knit + browUp * 0.8;
      else {
        const sm = X[SMILE] * share, pr = X[PRESS];
        vb.x += 0.0035 * sm + 0.0012 * pr; vb.y += 0.006 * sm + 0.0004 * pr; vb.z += 0.0035 * sm + 0.0015 * pr;
      }
      vb.x *= k; vb.clampLength(0, R.reach).multiplyScalar((n === 2 ? F.mouth : F.brow) * w);
      if (n === 2 && D.has[MOUTH]) {
        qc.setFromAxisAngle(AX, (-open / 2) * w);
        vc.fromArray(D.pivot, MOUTH * 3);
        va.copy(vc).applyQuaternion(qc).negate().add(vc).add(vb);
        put(j, qc, va);
      } else put(j, qc.identity(), vb);
    }
  }

  const free = w * M.free;
  if (free < 0.002 && Math.abs(steady) < 1e-4) return;
  const br = M.fill * (0.022 + 0.04 * M.effort) * U.breath * M.own * free;
  if (br > 1e-5) {
    swing(rig, CHEST, CHEST, clav(1) + 4, qa.setFromAxisAngle(AX, br));
    for (let s = 0; s < 2; s++) swing(rig, clav(s), clav(s), clav(s) + 4, qa.setFromAxisAngle(AZ, sx(s) * br * 1.3));
  }
  const hk = U.head * free;
  const lean = sculpt ? M.moods.left[TILT] * 0.045 : 0, nod = sculpt ? M.moods.left[NOD] * 0.035 : 0;
  const hy = M.headYaw * hk * (sculpt ? 0.6 : 1) + steady, hp = (M.headPitch + nod) * hk - br * 0.8, hr = (M.headRoll + lean) * hk;
  if (Math.abs(hy) + Math.abs(hp) + Math.abs(hr) > 1e-5) {
    qa.setFromEuler(E.set(hp * 0.4, hy * 0.4, hr * 0.4, 'YXZ'));
    swing(rig, NECK, NECK, JAW, qa);
    qa.setFromEuler(E.set(hp * 0.6, hy * 0.6, hr * 0.6, 'YXZ'));
    swing(rig, HEAD, HEAD, JAW, qa);
  }
}

const TS: N = TSL;
const { If } = TS;
export const BREATH = RANGE.helpers[0];

interface Breathing { breathes: boolean }

export function living(f: Frame) {
  if (!tuning(f.D)?.asked || !intentOf(f.state) || (f.dt <= 0 && !WORLD.alive)) return undefined;
  return lifeOf(f.P);
}

function bind(b: Binding): Breathing | null {
  return { breathes: layBreath(b.rig, b.parts, b.skins) };
}

function pose(f: Frame, B: Breathing) {
  const M = living(f);
  if (!M || !B.breathes || f.w <= 0) return;
  const speed = f.anim?.moving ? f.anim.vel || f.anim.speed || 0 : 0, run = Math.min(1, Math.max(0, (speed - 2) / 3));
  f.table[f.out + (NB + BREATH) * 8 + 7] = M.fill * ((sculpted(f.D) ? 1.5 : 1) + 1.4 * M.effort) * (1 - 0.5 * run) * f.w;
}

function vertex(v: Vertex) {
  const a = read(ATTR).toVar();
  If(a.w.greaterThan(0), () => {
    const [, t] = v.slot(BREATH);
    v.p.addAssign(a.xyz.mul(t.w));
  });
}

export const helpers: Lane<Breathing> = { own: true, name: 'helpers', attrs: [ATTR], bind, pose, vertex };
