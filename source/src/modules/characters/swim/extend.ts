import { Vector3 } from 'three/webgpu';
import type { Clip } from '../anims.ts';
import type { MotionExtension } from '../motionfx/registry.ts';
import { CHEST, HEAD, HIPS, NECK, SPINE, type Rig, foot, shin, sx, thigh, toe, upper } from '../rig.ts';



const LINE = 1.3;

const TAU = Math.PI * 2, SIDES = [0, 1];
const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
const FWD = V(0, 0, -1);
const clip = (name: string, dur: number, frames: number, pose: Clip['pose'], fade = 0.3): Clip => ({ name, dur, loop: true, frames, fade, planted: false, pose });

function trunk(r: Rig, lean: number, back: number, nod: number, turn = 0) {
  r.bend(HIPS, lean, turn); r.bend(SPINE, back / 2, -turn / 2); r.bend(CHEST, back / 2, -turn / 2);
  r.bend(NECK, nod * 0.45); r.bend(HEAD, nod * 0.55);
}
function kick(r: Rig, s: number, at: Vector3, knee: Vector3) {
  r.ik(thigh(s), shin(s), foot(s), at, knee, FWD);
  r.rot(foot(s), -0.7); r.rot(toe(s), 0); r.fk(foot(s));
}
function cycle(p: number[][], t: number) {
  const n = p.length, f = (((t % 1) + 1) % 1) * n, i = Math.floor(f), u = f - i;
  const a = p[(i + n - 1) % n], b = p[i % n], c = p[(i + 1) % n], d = p[(i + 2) % n];
  return b.map((v, k) => 0.5 * (2 * v + (c[k] - a[k]) * u + (2 * a[k] - 5 * v + 4 * c[k] - d[k]) * u * u + (3 * v - a[k] + d[k] - 3 * c[k]) * u * u * u));
}

const STROKE = [[-0.1, -0.02, -0.5], [0.08, -0.03, -0.47], [0.27, -0.08, -0.26], [0.16, -0.14, -0.12], [-0.1, -0.1, -0.18], [-0.11, -0.04, -0.38]];

const swim = clip('swim_stroke', 1.25, 24, (r, t) => {
  const lift = Math.sin(TAU * (t - 0.2));
  r.root.set(0, LINE - 0.2 + 0.025 * lift - r.rest[HIPS].y, 0.3);
  trunk(r, 1.15 - 0.06 * lift, -0.3, -0.65 + 0.04 * lift);
  r.fk();
  const [x, y, z] = cycle(STROKE, t), draw = 0.5 + 0.5 * Math.cos(TAU * (t - 0.6));
  for (const s of SIDES) {
    const k = sx(s), sh = r.at[upper(s)].clone(), hp = r.at[thigh(s)].clone();
    r.arm(s, sh.add(V(k * x, y - 0.05, z)), V(k, -0.3, 0.5), V(-k * 0.3, -1, 0.2)); r.grip(s, 0.05);
    kick(r, s, hp.add(V(k * (0.05 + 0.22 * draw), -0.3, 0.82 - 0.35 * draw)), V(k, -1, 0));
  }
  r.fk();
}, 0.4);

const tread = clip('swim_tread', 1.8, 20, (r, t) => {
  const a = TAU * t, bob = Math.sin(a * 2) * 0.02;
  r.root.set(0, LINE - r.rest[upper(1)].y + 0.06 + bob, 0);
  trunk(r, 0.12, -0.05, 0, Math.sin(a) * 0.08);
  r.fk();
  for (const s of SIDES) {
    const k = sx(s), sh = r.at[upper(s)].clone(), out = Math.sin(a * 2) * 0.12;
    r.arm(s, V(k * (0.42 + out), LINE - 0.05, sh.z - 0.25 + 0.04 * Math.cos(a * 2)), V(k, -0.2, 0.6), V(0, -1, 0)); r.grip(s, 0.05);
    const p = a + s * Math.PI;
    kick(r, s, r.at[thigh(s)].clone().add(V(k * (0.2 + 0.08 * Math.cos(p)), -0.6, -0.05 + 0.15 * Math.sin(p))), V(k, 0, -1));
  }
  r.fk();
}, 0.4);

function wade(name: string, base: Clip, pace: number, frames: number, out: number): Clip {
  return clip(name, base.stride ? base.stride / pace : base.dur, frames, (r, t) => {
    base.pose(r, t); r.fk();
    for (const s of SIDES) {
      const k = sx(s), sh = r.at[upper(s)], sway = base.stride ? Math.sin(TAU * t + s * Math.PI) * 0.1 : Math.sin(TAU * t) * 0.015;
      r.arm(s, V(sh.x + k * out, sh.y - 0.36, sh.z - 0.12 + sway), V(k, 0.4, 0.6)); r.grip(s, 0.1);
    }
    r.fk();
  }, 0.2);
}

function clips(library: readonly Clip[], rig: Rig): Clip[] {
  const has = (n: string) => library.find((c) => c.name === n);
  if (has('swim') && has('wade')) return [];
  const gait = (v: number) => library.filter((c) => c.stride && c.speed).sort((a, b) => Math.abs(a.speed! - v) - Math.abs(b.speed! - v))[0];
  const slow = gait(1.65), brisk = gait(2.25), idle = has('idle');
  return [swim, tread, ...(slow ? [wade('wade_walk', slow, 1.6, 24, 0.32)] : []), ...(brisk ? [wade('wade_brisk', brisk, 2.4, 24, 0.28)] : []), ...(idle ? [wade('wade_stand', idle, 0, 8, 0.22)] : [])];
}

export default { clips } satisfies MotionExtension;
