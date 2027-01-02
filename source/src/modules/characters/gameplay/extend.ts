import { Euler, MathUtils, Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import type { Clip } from '../anims.ts';
import { gripFrame } from '../held.ts';
import { eatingClip, poseEating, served, type Served } from '../ncol1/eating.ts';
import type { Animator, Layer } from '../motion.ts';
import type { MotionExtension, PoseFrame } from '../motionfx/registry.ts';
import { HEAD, Rig, fing, hand } from '../rig.ts';

export const SIP = 'gp_sip', BITE = 'gp_bite';

export interface Grasp {
  at: Vector3;
  mouth: Vector3;
  turn: Quaternion;
  yaw: number;
  scale: number;
  lift: number;
  served?: Served | null;
}

interface Reach { side: number; from: number; near: number; far: number; to: number; fix: Quaternion; low: number; high: number }

const mouthOf = (r: Rig, out: Vector3) => r.carry(HEAD, 0, r.rest[HEAD].y - 0.04, r.rest[HEAD].z - 0.12, out);
const tmp = new Vector3(), tmp2 = new Vector3();
const gap = (r: Rig, s: number) => mouthOf(r, tmp).distanceTo(r.at[fing(s)]);

function measure(c: Clip, rig: Rig): Reach | null {
  const r = new Rig(rig.rest.flatMap((p) => p.toArray())), N = 60;
  const d = [0, 1].map((s) => Array.from({ length: N }, (_, i) => { r.reset(); c.pose(r, i / N); r.fk(); return gap(r, s); }));
  const side = Math.min(...d[0]) < Math.min(...d[1]) ? 0 : 1, D = d[side];
  const high = Math.min(...D), low = Math.max(...D);
  if (low - high < 0.12) return null;
  const start = D.indexOf(low), at = (i: number) => D[(start + i) % N], k = (i: number) => (low - at(i)) / (low - high);
  let a = 0; while (a < N && k(a) < 0.08) a++;
  let b = a; while (b < N && k(b) < 0.85) b++;
  let e = b; while (e < N && k(e) > 0.85) e++;
  let f = e; while (f < N && k(f) > 0.1) f++;
  const rot = (c.held?.rotation ?? [0, 0, 0]).map(MathUtils.degToRad);
  return { side, from: (start + Math.max(0, a - 2)) / N, near: (start + b) / N, far: (start + e) / N, to: (start + Math.min(N, f + 2)) / N,
    fix: new Quaternion().setFromEuler(new Euler(rot[0], rot[1], rot[2])), low, high };
}

function replay(name: string, src: Clip, keys: [number, number][], impact: number): Clip {
  const dur = keys[keys.length - 1][0];
  return { name, dur, loop: false, fade: 0.25, upper: true, impact, planted: src.planted, frames: Math.round(dur * 14), pose(r, t) {
    const s = t * dur;
    let i = 1; while (i < keys.length - 1 && keys[i][0] < s) i++;
    const [s0, u0] = keys[i - 1], [s1, u1] = keys[i], u = u0 + ((u1 - u0) * (s - s0)) / (s1 - s0);
    src.pose(r, ((u % 1) + 1) % 1);
  } };
}

let reach: Reach | null = null;

export function mealClips(library: readonly Clip[], rig: Rig): Clip[] {
  const src = library.find((c) => c.name === 'drink');
  reach = src ? measure(src, rig) : null;
  if (!src || !reach) return [];
  const { from, near, far, to } = reach, mid = from + (near - from) * 0.45, back = far + (to - far) * 0.6, bite = near + (far - near) * 0.15;
  return [
    replay(SIP, src, [[0, from], [0.35, from], [1.15, near], [2.1, far], [2.9, to], [3.2, to]], 1.2),
    eatingClip(BITE, library) ?? replay(BITE, src, [[0, from], [0.35, from], [0.95, bite], [1.2, bite], [1.6, back], [1.9, mid], [2.4, bite], [2.65, bite], [3.25, to], [3.5, to]], 1.0),
  ];
}

let watch: ((g: Grasp) => void) | null = null;
let seen: PoseFrame | null = null, body: Rig | null = null;
const grasp: Grasp = { at: new Vector3(), mouth: new Vector3(), turn: new Quaternion(), yaw: 0, scale: 1, lift: 0 };
const frame = new Matrix4(), grip = new Matrix4(), UP = new Vector3(0, 1, 0), one = new Vector3(), pos = new Vector3(), q = new Quaternion();
let gripFor: Rig | null = null;

export function watchGrasp(fn: ((g: Grasp) => void) | null) { watch = fn; seen = null; }

export const graspWatched = () => !!watch;

export function noteGrasp(r: Rig, f: PoseFrame) {
  if (watch && f.animator.hero) { seen = f; body = r; poseEating(r, f); }
}

export function placeGrasp(): boolean {
  const f = seen, r = body;
  seen = null;
  if (!watch || !f || !r || !reach) return false;
  const s = reach.side, b = hand(s);
  if (gripFor !== r) {
    grip.copy(gripFrame(r, s));
    if (!s) grip.multiply(frame.makeScale(-1, 1, 1));
    gripFor = r;
  }
  pos.setFromMatrixPosition(grip);
  r.carry(b, pos.x, pos.y, pos.z, grasp.at);
  tmp2.set(f.x, f.y, f.z);
  grasp.at.multiplyScalar(f.scale).applyAxisAngle(UP, f.yaw).add(tmp2);
  mouthOf(r, grasp.mouth).multiplyScalar(f.scale).applyAxisAngle(UP, f.yaw).add(tmp2);
  q.setFromRotationMatrix(frame.extractRotation(grip).scale(one.set(s ? 1 : -1, 1, 1)));
  grasp.turn.setFromAxisAngle(UP, f.yaw).multiply(r.world[b]).multiply(q).multiply(reach.fix);
  grasp.yaw = f.yaw; grasp.scale = f.scale;
  grasp.lift = MathUtils.clamp((reach.low - gap(r, s)) / (reach.low - reach.high), 0, 1);
  grasp.served = served(r, f);
  watch(grasp);
  return true;
}

const layerOf = (ch: object): Layer | null => (ch as { member?: { anim?: Animator } }).member?.anim?.layer ?? null;

export function grasping(ch: object): boolean {
  const L = layerOf(ch), n = L?.clip.clip.name;
  return (n === SIP || n === BITE) && L!.at < L!.length - 0.15;
}

export default { clips: mealClips, hook: () => noteGrasp } satisfies MotionExtension;
