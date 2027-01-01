import { Euler, Quaternion, Vector3 } from 'three/webgpu';
import type { Clip } from '../anims.ts';
import { CHEST, HEAD, HIPS, NECK, SPINE, type Rig, clav, foot, sx, toe } from '../rig.ts';

export const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
export const TAU = Math.PI * 2;
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const ease = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const bump = (a: number, b: number, c: number, d: number, x: number) => ease(a, b, x) * (1 - ease(c, d, x));
export const sin = (t: number, k = 1, ph = 0) => Math.sin(TAU * (t * k + ph));
export const wrap = (a: number) => { a = (a + Math.PI) % TAU; return (a < 0 ? a + TAU : a) - Math.PI; };
export const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

export function track(t: number, ...k: number[]) {
  const n = k.length / 2;
  if (t <= k[0]) return k[1];
  if (t >= k[2 * n - 2]) return k[2 * n - 1];
  let i = 0;
  while (t > k[2 * i + 2]) i++;
  const T = (j: number) => k[2 * j], Y = (j: number) => k[2 * j + 1];
  const slope = (j: number) => {
    if (j <= 0 || j >= n - 1) return 0;
    const a = (Y(j) - Y(j - 1)) / (T(j) - T(j - 1)), b = (Y(j + 1) - Y(j)) / (T(j + 1) - T(j));
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  };
  const h = T(i + 1) - T(i), u = (t - T(i)) / h, u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * Y(i) + (u3 - 2 * u2 + u) * h * slope(i) + (3 * u2 - 2 * u3) * Y(i + 1) + (u3 - u2) * h * slope(i + 1);
}

export function torso(r: Rig, lean: number, turn = 0, tilt = 0) {
  r.bend(SPINE, lean * 0.5, turn * 0.5, tilt * 0.5).bend(CHEST, lean * 0.5, turn * 0.5, tilt * 0.5);
}
export function look(r: Rig, down: number, turn = 0, tilt = 0) {
  r.bend(NECK, down * 0.4, turn * 0.4, tilt * 0.4).bend(HEAD, down * 0.6, turn * 0.6, tilt * 0.6);
}
export function hang(r: Rig, s: number, fwd = 0.02, out = 0.13, elbow = 0.2, grip = 0.15, twist = 0.15) { r.swing(s, fwd, out, elbow, twist, 0.2); r.grip(s, grip); }

export function plant(r: Rig, s: number, x: number, z: number, pitch = 0, lift = 0, yaw = -sx(s) * 0.1, splay = 0.1) {
  const h = r.rest[foot(0)].y, piv = pitch > 0 ? 0.05 : -0.13, c = Math.cos(pitch), sn = Math.sin(pitch);
  r.leg(s, x, lift + h * c + piv * sn, z + piv + h * sn - piv * c, pitch, yaw, splay);
  r.rot(toe(s), Math.max(0, -pitch) * clamp(1 - lift / 0.08)); r.fk1(toe(s));
}

export function body(r: Rig, x: number, drop: number, z: number, lean = 0.02, turn = 0, tilt = 0, down = -0.02, gaze = 0, cock = 0, hipShare = 0.4) {
  r.root.set(x, -drop - 0.012, z);
  r.bend(HIPS, lean * hipShare, turn * hipShare, tilt * hipShare);
  torso(r, lean * (1 - hipShare), turn * (1 - hipShare), tilt * (1 - hipShare));
  look(r, down, gaze, cock);
  for (const s of [0, 1]) hang(r, s);
  r.fk();
}
export function feet(r: Rig, width = 0.11, spread = 0.02) {
  plant(r, 0, -width, -spread); plant(r, 1, width, spread);
}
export function tuck(r: Rig, s: number, x: number, down: number, z: number, pitch = -0.4, splay = 0.1) {
  r.leg(s, r.root.x + x, r.rest[HIPS].y + r.root.y - down, r.root.z + z, pitch, 0, splay);
}

export const chestPt = (r: Rig, x: number, y: number, z: number) => r.carry(CHEST, x, y, z);
export const hipsPt = (r: Rig, x: number, y: number, z: number) => r.carry(HIPS, x, y, z);
export const inHead = (r: Rig, x: number, y: number, z: number) => V(x, y, z).applyQuaternion(r.world[HEAD]);
export const inChest = (r: Rig, x: number, y: number, z: number) => V(x, y, z).applyQuaternion(r.world[CHEST]);

const held = [0, 1, 2, 3, 4].map(() => new Quaternion());
export function arm(r: Rig, s: number, k: number, at: Vector3, elbow: Vector3, palm?: Vector3, point?: Vector3, grip?: number) {
  if (k <= 0.001) return;
  const a = clav(s);
  for (let i = 1; i < 5; i++) held[i].copy(r.local[a + i]);
  r.arm(s, at, elbow, palm, point);
  if (grip !== undefined) r.grip(s, grip);
  if (k < 0.999) for (let i = 1; i < 5; i++) r.local[a + i].copy(held[i].slerp(r.local[a + i], k));
  for (let i = 1; i < 5; i++) r.fk1(a + i);
}
export function akimbo(r: Rig, s: number, k = 1) {
  arm(r, s, k, hipsPt(r, sx(s) * 0.2, 1.04, 0.0), V(sx(s), 0, 0.45), V(-sx(s), -0.3, 0), V(-sx(s) * 0.2, -1, -0.5), 0.1);
}
export function onThigh(r: Rig, s: number, k: number, knee: Vector3, hip: Vector3) {
  arm(r, s, k, hip.clone().lerp(knee, 0.85).add(V(sx(s) * 0.03, 0.07, -0.06)), V(sx(s), 0, 0.6), V(-sx(s) * 0.3, -0.5, 0.8), V(-sx(s) * 0.4, -1, -0.3), 0.2);
}

const e = new Euler();
const q = new Quaternion();
export function addBend(r: Rig, i: number, lean: number, turn = 0, tilt = 0) {
  r.local[i].multiply(q.setFromEuler(e.set(-lean, turn, -tilt, 'YXZ')));
}

type Extra = Partial<Pick<Clip, 'impact' | 'upper' | 'planted' | 'fade' | 'held' | 'frames'>>;
export const once = (name: string, dur: number, pose: Clip['pose'], o: Extra = {}): Clip => ({ name, dur, loop: false, fade: 0.15, planted: true, frames: Math.min(40, Math.round(dur * 24)), pose, ...o });
export const air = (name: string, dur: number, pose: Clip['pose'], o: Extra = {}): Clip => once(name, dur, pose, { fade: 0.1, planted: false, ...o });
export const loop = (name: string, dur: number, pose: Clip['pose'], o: Extra = {}): Clip => ({ name, dur, loop: true, fade: 0.25, planted: true, frames: Math.round(dur * (dur > 3 ? 8 : 20)), pose, ...o });
export const SIDES = [0, 1];
export const env = (t: number, i = 0.2, o = 0.22) => bump(0, i, 1 - o, 1, t);

export const gesture = (name: string, dur: number, pose: Clip['pose'], impact?: number) => once(name, dur, pose, { upper: true, impact });
