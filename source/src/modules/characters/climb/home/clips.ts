import { Euler, Quaternion, Vector3 } from 'three/webgpu';
import type { Clip } from '../../anims.ts';
import { SIDES, V, arm, bump, chestPt, clamp, ease, hang, inChest, look, mix, sin, torso } from '../../motionfx/pose.ts';
import { CHEST, HEAD, HIPS, Rig, SPINE, foot, shin, sx, thigh, toe } from '../../rig.ts';
import { mirror } from '../../tumble/poser.ts';
import { choreClips } from './chores.ts';
import { RECORDED } from './names.ts';
import { polish } from './polish.ts';
import * as refine from './refine.ts';
import { keepHome } from './table.ts';

export const BED = { top: 0.6, edge: 0.4, hips: 0.8 };
export const DESK = { top: 0.76, edge: 0.18 };

const e = new Euler(), q = new Quaternion();
const FWD = V(0, 0, -1);

function hipsAt(r: Rig, x: number, y: number, z: number) {
  r.root.set(x - r.rest[HIPS].x, y - r.rest[HIPS].y, z - r.rest[HIPS].z);
}

function onBed(r: Rig, sit: number, lie: number, breath = 0) {
  const turn = ease(0.05, 0.75, lie), back = ease(0.15, 1, lie), swing = ease(0, 0.7, lie);
  const hipY = mix(mix(r.rest[HIPS].y - 0.012, BED.top + 0.1, sit), BED.top + 0.1, back);
  const hipZ = mix(mix(r.rest[HIPS].z, BED.edge + 0.17, sit), BED.hips, ease(0, 0.8, lie));
  const hipX = mix(0, 0.08, back);
  hipsAt(r, hipX, hipY, hipZ);
  const lean = 0.35 * bump(0, 0.45, 0.6, 1, sit) * (1 - lie);
  r.local[HIPS].setFromEuler(e.set(mix(-0.05 * sit, 1.45, back) - lean * 0.5, (Math.PI / 2) * turn, 0, 'YXZ'));
  const b = Math.sin(breath * Math.PI * 2);
  torso(r, lean * 0.6 + 0.12 * bump(0, 0.3, 0.5, 0.9, lie) + 0.04 * back + 0.015 * b, -0.25 * bump(0, 0.3, 0.5, 0.85, lie));
  look(r, -lean * 0.5 + 0.28 * back + 0.1 * bump(0, 0.3, 0.6, 1, lie), 0.25 * back + 0.04 * b);
  r.fk();

  const frame = r.world[HIPS];
  for (const s of SIDES) {
    const g = sx(s), lift = clamp(swing * 1.25 - (s ? 0 : 0.25));
    const floor = V(g * 0.12, r.rest[foot(0)].y, mix(s ? 0.02 : -0.02, 0.08, sit));
    const rest = r.carry(HIPS, g * (s ? 0.14 : 0.12), r.rest[HIPS].y - (s ? 0.72 : 0.8), r.rest[HIPS].z + (s ? -0.02 : 0.02));
    rest.y = Math.max(rest.y, BED.top + 0.07);
    const at = floor.lerp(rest, ease(0, 1, lift));
    at.y += 0.18 * Math.sin(Math.PI * lift);
    const pole = V(g * 0.15, 0.1, -1).applyQuaternion(frame);
    r.ik(thigh(s), shin(s), foot(s), at, pole, FWD);
    const flat = new Quaternion().setFromEuler(new Euler(0, -g * 0.1, 0, 'YXZ'));
    const loose = r.world[shin(s)].clone().multiply(q.setFromEuler(e.set(-0.5, 0, g * 0.3, 'YXZ')));
    r.setWorld(foot(s), flat.slerp(loose, ease(0, 0.6, lift)));
    r.rot(toe(s), 0); r.fk1(toe(s));
  }

  for (const s of SIDES) {
    const g = sx(s);
    hang(r, s);
    r.fk(6 + s * 5);
    const prop = V(g * 0.3, BED.top + 0.03, BED.edge + 0.3);
    const k = ease(0.3, 0.9, sit) * (1 - ease(0.1, 0.55, lie));
    arm(r, s, k, prop, V(g * 0.5, 0, 1), V(0, -1, 0), V(g * 0.2, 0, -1), 0.1);
    const restAt = s ? chestPt(r, 0.06, 1.08, -0.1) : chestPt(r, -0.3, 0.95, 0.06);
    arm(r, s, ease(0.35, 0.95, lie), restAt, inChest(r, g, -0.2, 0.6), s ? inChest(r, 0, 0, 1) : inChest(r, 0.3, 0, -1), s ? inChest(r, -1, -0.3, 0) : inChest(r, 0, -1, 0), 0.2);
  }
  r.fk();
}

function lieDown(r: Rig, t: number) { onBed(r, ease(0, 0.3, t), ease(0.24, 1, t)); }
function getUp(r: Rig, t: number) { onBed(r, 1 - ease(0.6, 1, t), 1 - ease(0, 0.68, t)); }
function lie(r: Rig, t: number) { onBed(r, 1, 1, t); }

function fromStand(idle: Clip, rig: Rig, pose: Clip['pose'], standing: (t: number) => number): Clip['pose'] {
  const o = new Rig(rig.rest.flatMap((p) => p.toArray()));
  return (r, t) => {
    pose(r, t);
    const k = standing(t);
    if (k > 0) { idle.pose(o.reset(), 0); r.blend(o, k); r.fk(); }
  };
}

function study(sit: Clip, rig: Rig): Clip['pose'] {
  const o = new Rig(rig.rest.flatMap((p) => p.toArray()));
  sit.pose(o, 0); o.fk();
  const h = o.at[thigh(0)], [y, z] = sit.seat ?? [h.y - 0.09, h.z];
  const shift = V(0, 0.45 - y, -z);
  return (r, t) => {
    sit.pose(r, t);
    r.root.add(shift);
    const write = bump(0.35, 0.45, 0.85, 0.95, t);
    r.bend(SPINE, 0.14 + 0.03 * write, 0.04 * sin(t));
    r.bend(CHEST, 0.12 + 0.02 * write + 0.01 * sin(t, 2), -0.05 * write);
    look(r, 0.32 + 0.06 * write + 0.03 * sin(t, 3), 0.12 * sin(t, 2) * (1 - write) - 0.08 * write);
    r.fk();
    const top = DESK.top + 0.06, near = -DESK.edge - 0.12;
    const page = bump(0.12, 0.18, 0.22, 0.3, t);
    const left = V(-0.16 + 0.14 * page, top + 0.06 * page, near);
    refine.onDesk(r, 0, left, V(0.2, -1, 0), V(0.35, -0.1, -1), 0.15);
    const stroke = write * Math.sin(t * Math.PI * 2 * 12), line = write * (0.5 - 0.5 * Math.cos(t * Math.PI * 2 * 6));
    const right = V(0.12 - 0.04 * write + 0.05 * line + 0.008 * stroke, top + 0.01 + 0.006 * Math.abs(stroke), near + 0.02 - 0.03 * write);
    refine.onDesk(r, 1, right, V(-0.3 - 0.5 * write, -1 + 0.4 * write, 0), V(-0.4, -0.15, -1), 0.2 + 0.4 * write);
    r.fk();
  };
}

export function homeClips(list: readonly Clip[], rig: Rig): Clip[] {
  const get = (n: string) => list.find((c) => c.name === n);
  const idle = get('idle'), sit = get('sit');
  if (!idle || !sit) return [];
  const [d, l, g, e, s] = RECORDED.map(get);
  const recorded = d && l && g;
  const down = recorded ? refine.lieDown(d, l, rig) : lieDown, rest = recorded ? refine.lie(l) : lie, up = recorded ? refine.getUp(g, l, rig) : getUp;
  const smooth = (dur: number, pose: Clip['pose']) => polish({ name: '', dur, loop: false, pose }, rig).pose;
  const downP = smooth(2, down), upP = smooth(2, up);
  const bed = (suffix: string, f: (p: Clip['pose']) => Clip['pose']): Clip[] => [
    { name: `home_lie_down${suffix}`, dur: 2, loop: false, fade: 0.2, pose: fromStand(idle, rig, f(downP), (t) => 1 - ease(0, 0.12, t)) },
    { name: `home_lie${suffix}`, dur: 2, loop: true, fade: 0.1, pose: f(rest) },
    { name: `home_get_up${suffix}`, dur: 2, loop: false, fade: 0.1, pose: fromStand(idle, rig, f(upP), (t) => ease(0.88, 1, t)) },
  ];
  const right = bed('', (p) => p), left = bed('_left', mirror);
  const variant = (of: Clip[], kind: string) => of.map((c) => ({ ...c, name: c.name.replace(/^(home_(?:lie_down|lie|get_up))/, `$1_${kind}`) }));
  return keepHome([
    ...right, ...left,
    ...variant(right, 'high'), ...variant(left, 'high'), ...variant(right, 'tight'), ...variant(left, 'tight'),
    { name: 'home_eat', dur: 2.4, loop: false, fade: 0.2, held: { item: 'snack', side: 1, during: refine.SNACK_OUT }, pose: fromStand(idle, rig, polish({ name: '', dur: 2.4, loop: false, pose: refine.eat(e ?? idle) }, rig, false).pose, (t) => Math.max(1 - ease(0, 0.06, t), ease(0.94, 1, t))) },
    { name: 'home_study', dur: 6, loop: true, fade: 0.4, pose: s ? refine.study(s, rig) : study(sit, rig) },
    ...choreClips(list, rig, idle, sit),
  ], rig, idle, sit);
}
