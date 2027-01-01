import { Quaternion, Vector3 } from 'three/webgpu';
import type { Clip, Held } from '../../anims.ts';
import { V, addBend, akimbo, arm, bump, ease, inChest, inHead, mix, sin, track } from '../../motionfx/pose.ts';
import { CHEST, HEAD, HIPS, JAW, NECK, Rig, SPINE, clav, foot, fore, hand, shin, sx, thigh, toe, upper } from '../../rig.ts';
import { REACH, fistOf, hold, turnFist } from './items.ts';
import type { Chore } from './names.ts';

export const STOVE = { top: 0.92, pan: 0.5 };
export const FRIDGE = { door: 0.55 };

const lean = (r: Rig, fwd: number, turn = 0, tilt = 0) => { addBend(r, SPINE, fwd * 0.5, turn * 0.5, tilt * 0.5); addBend(r, CHEST, fwd * 0.5, turn * 0.5, tilt * 0.5); };
const nod = (r: Rig, down: number, turn = 0, tilt = 0) => { addBend(r, NECK, down * 0.4, turn * 0.4, tilt * 0.4); addBend(r, HEAD, down * 0.6, turn * 0.6, tilt * 0.6); };
const AHEAD = V(0, 0, -1);
const spare = (rig: Rig) => new Rig(rig.rest.flatMap((p) => p.toArray()));
const onHead = (r: Rig, x: number, y: number, z: number) => r.carry(HEAD, x, r.rest[HEAD].y + y, r.rest[HEAD].z + z);
const onChest = (r: Rig, x: number, y: number, z: number) => r.carry(CHEST, x, r.rest[CHEST].y + y, r.rest[CHEST].z + z);
const onHips = (r: Rig, x: number, y: number, z: number) => r.carry(HIPS, x, r.rest[HIPS].y + y, r.rest[HIPS].z + z);
const mouth = (r: Rig) => onHead(r, 0, -0.04, -0.11);

function shift(r: Rig, x: number, y: number, z: number) {
  const feet = [0, 1].map((s) => [r.at[foot(s)].clone(), r.world[foot(s)].clone()] as const);
  r.root.x += x; r.root.y += y; r.root.z += z;
  r.fk();
  for (const s of [0, 1]) {
    r.reach(thigh(s), feet[s][0], 0.05);
    r.setWorld(foot(s), feet[s][1]); r.fk1(toe(s));
  }
}

function between(idle: Clip, rig: Rig, pose: Clip['pose'], i = 0.1, o = 0.12): Clip['pose'] {
  const s = spare(rig);
  idle.pose(s, 0);
  return (r, t) => {
    pose(r, t);
    const k = Math.max(i ? 1 - ease(0, i, t) : 0, o ? ease(1 - o, 1, t) : 0);
    if (k > 0) { r.blend(s, k); r.fk(); }
  };
}

function counter(idle: Clip, r: Rig, t: number) {
  idle.pose(r, 0); r.fk();
  shift(r, 0.01 * sin(t), -0.01, 0);
  lean(r, 0.2, -0.05); nod(r, 0.4);
  r.fk();
  arm(r, 0, 1, V(-0.2, STOVE.top + 0.1, -0.38), V(-0.7, -1, 0.3), V(0.4, -1, 0), V(0.4, -0.2, -1), 0.6);
}

const PAN = { x: 0.01, z: -0.54 };

function cook(src: Clip | undefined, idle: Clip): Clip['pose'] {
  return (r, t) => {
    const taste = bump(0.42, 0.56, 0.66, 0.8, t), after = bump(0.7, 0.78, 0.84, 0.95, t);
    if (src) { src.pose(r, track(t, 0, 0, 0.42, 0.5, 0.56, 0.66, 0.66, 0.78, 0.8, 0.92, 1, 1)); r.fk(); }
    else counter(idle, r, t);
    const left = r.at[hand(0)].clone(), kept = r.world[hand(0)].clone();
    const a = t * Math.PI * 2 * 5, stirK = 1 - taste;
    shift(r, 0.012 * Math.cos(a) * stirK, 0, 0.01 * Math.sin(a) * stirK);
    lean(r, 0.1 * taste + 0.03 * Math.sin(a) * stirK - 0.03 * after, 0.07 * Math.cos(a) * stirK - 0.08 * taste, 0.04 * Math.sin(a) * stirK);
    nod(r, 0.1 * taste + 0.05 * after * Math.abs(sin(t, 8)), -0.1 * taste + 0.05 * Math.cos(a) * stirK);
    r.rot(JAW, -0.15 * ease(0.7, 1, taste));
    r.fk();
    r.reach(upper(0), left, 0); r.setWorld(hand(0), kept); r.fk1(hand(0) + 1);
    const stir = V(-0.3, -0.6, -0.75).normalize(), sip = inHead(r, -0.6, 0.3, 0.75).normalize();
    const dir = stir.clone().lerp(sip, taste).add(V(-0.8 * Math.sin(Math.PI * taste), 0, 0)).normalize();
    const tip = V(PAN.x + 0.055 * Math.cos(a), STOVE.top + 0.04, PAN.z + 0.055 * Math.sin(a));
    const at = tip.addScaledVector(stir, -REACH.spoon);
    at.lerp(onHead(r, 0, -0.07, -0.13).addScaledVector(sip, -REACH.spoon), taste);
    const palm = V(-0.8, -0.3, 0.5).lerp(V(-0.3, -0.9, -0.3), taste);
    const side = new Vector3().crossVectors(dir, palm).normalize();
    hold(r, 1, at, dir.clone().add(side), dir.clone().sub(side), V(0.8, -1, 0.3).lerp(V(0.6, -1, 0), taste));
    r.fk();
  };
}

function chop(src: Clip | undefined, idle: Clip): Clip['pose'] {
  return (r, t) => {
    let fist: Vector3;
    if (src) { src.pose(r, t); r.fk(); fist = fistOf(r); }
    else { counter(idle, r, t); fist = V(0.12, STOVE.top + 0.1 + 0.06 * Math.abs(sin(t, 3)), -0.44); }
    fist.y = Math.max(fist.y, STOVE.top + 0.08);
    turnFist(r, 1, fist, V(0, 1, 0), V(-0.45, -0.2, -1), 0.7, true);
    r.fk();
  };
}

function reachTo(idle: Clip, at: Vector3, i = 0.35, o = 0.75): Clip['pose'] {
  return (r, t) => {
    idle.pose(r, 0); r.fk();
    const k = bump(0, i, o, 1, t);
    lean(r, 0.08 * k); nod(r, 0.15 * k); r.fk();
    hold(r, k, at, V(0, 1, 0), V(-0.2, 0, -1), V(0.8, -1, 0.3));
    r.fk();
  };
}

export const TAP = { up: 0.82, ahead: 0.64 };

function tap(src: Clip['pose']): Clip['pose'] {
  return (r, t) => {
    src(r, t); r.fk();
    const k = bump(0.05, 0.35, 0.62, 0.95, t), twist = bump(0.4, 0.48, 0.52, 0.6, t);
    shift(r, 0, -0.08 * k, -0.1 * k);
    lean(r, 0.4 * k, 0.15 * k); nod(r, 0.3 * k); r.fk();
    hold(r, k, V(0, TAP.up, -TAP.ahead), V(0.3 * twist, 1, 0), V(-0.2, -0.2, -1), V(0.8, -0.6, 0.4), 0.7);
    r.fk();
  };
}

function browse(idle: Clip): Clip['pose'] {
  return (r, t) => {
    idle.pose(r, 0); r.fk();
    lean(r, 0.12 + 0.02 * sin(t)); nod(r, 0.15, 0.2 * sin(t)); r.fk();
    akimbo(r, 0);
    hold(r, 1, V(0.12, 1.08, -0.4), V(0, 1, 0), V(-0.2, 0, -1), V(0.8, -1, 0.3), 0.3);
    r.fk();
  };
}

const atDoor = (pose: Clip['pose'], most: number): Clip['pose'] => (r, t) => {
  pose(r, t);
  const h = r.at[hand(1)], lim = -FRIDGE.door + most;
  if (h.z < lim) {
    const keep = r.world[hand(1)].clone();
    r.reach(upper(1), V(h.x, h.y, lim), 0);
    r.setWorld(hand(1), keep); r.fk1(hand(1) + 1);
  }
};

function openFridge(src: Clip['pose']): Clip['pose'] {
  return (r, t) => {
    src(r, t); r.fk();
    const grab = bump(0.1, 0.3, 0.62, 0.8, t), pull = bump(0.36, 0.5, 0.56, 0.7, t);
    lean(r, -0.06 * pull, -0.08 * pull); r.fk();
    hold(r, grab, V(0.2, 1.0, -FRIDGE.door + 0.08 + 0.02 * pull), V(0, 1, 0), V(-0.4, 0, -1), V(0.8, -1, 0.3), 0.7);
    r.fk();
  };
}

function closedFridge(idle: Clip): Clip['pose'] {
  return (r, t) => {
    idle.pose(r, 0); r.fk();
    const near = bump(0.02, 0.3, 0.58, 0.84, t), reach = bump(0.14, 0.38, 0.5, 0.7, t), look = bump(0.6, 0.76, 0.84, 1, t);
    shift(r, 0.02 * near, -0.03 * near, -0.08 * near);
    lean(r, 0.22 * near, 0.12 * near - 0.5 * look, 0.04 * near);
    nod(r, 0.3 * near + 0.28 * look, -0.2 * look + 0.08 * look * sin(t, 2));
    r.fk();
    arm(r, 0, near, V(-0.18, 1.15, -FRIDGE.door + 0.07), V(-0.8, -1, 0.3), V(0.8, -0.2, -0.6), V(0.3, 0.6, -0.8), 0.1);
    const inside = V(0.04, 1.05, -FRIDGE.door + 0.1), shown = onChest(r, 0.16, 0.06, -0.32);
    const fist = onHips(r, 0.22, -0.06, -0.08).lerp(shown, look).lerp(inside, reach);
    hold(r, ease(0.06, 0.2, t), fist, V(0, 0.3, -1).lerp(V(0, 1, 0), Math.max(reach, look)), V(-0.1, -1, -0.2).lerp(V(-0.3, 0, -1), reach).lerp(inChest(r, -0.8, 0.1, -0.6), look), V(0.6, -1, 0.4).lerp(inChest(r, 0.6, -1, 0.4), look), 0.4 + 0.3 * look);
    r.fk();
  };
}

const scan = (pose: Clip['pose']): Clip['pose'] => (r, t) => { pose(r, t); nod(r, 0.08 * sin(t, 2), 0.15 * sin(t)); r.fk(); };

function remote(r: Rig) {
  const fist = fistOf(r), dir = r.at[hand(1) + 1].clone().sub(r.at[hand(1)]).normalize();
  turnFist(r, 1, fist, V(1, 0.1, 0), dir, 0.6, true);
}

function aimRemote(r: Rig, aim: number) {
  const rest = r.at[thigh(1)].clone().lerp(r.at[shin(1)], 0.55).add(V(0.03, 0.1, 0));
  const out = V(r.at[HIPS].x + 0.2, r.at[HIPS].y + 0.4, r.at[HIPS].z - 0.45);
  const fist = rest.lerp(out, aim);
  hold(r, 1, fist, V(1, 0.1, 0), V(-0.05, mix(-0.15, 0.15, aim), -1), V(0.5, -1, 0.3), 0.6);
}

function tv(src: Clip | undefined, base: Clip, rig: Rig, seated: boolean): Clip['pose'] {
  const c = src ?? base, o = spare(rig);
  c.pose(o, 0); o.fk();
  const [y, z] = c.seat ?? [o.at[thigh(0)].y - 0.09, o.at[thigh(0)].z];
  const seat = seated ? V(0, 0.47 - y, -z - 0.15) : V(0, 0, 0);
  const low = fistOf(o).add(seat);
  return (r, t) => {
    const pass = (t * 2) % 1;
    const u = seated && t < 0.5 ? track(pass, 0, 0, 0.08, 0.25, 0.7, 0.8, 1, 1) : pass;
    c.pose(r, u); r.root.add(seat); r.fk();
    const laugh = seated ? bump(0.42, 0.47, 0.54, 0.6, t) : bump(0.58, 0.62, 0.67, 0.72, t);
    const side = seated ? bump(0.12, 0.3, 0.72, 0.9, t) : bump(0.06, 0.2, 0.72, 0.9, t);
    const glance = seated ? bump(0.6, 0.65, 0.7, 0.76, t) : bump(0.4, 0.45, 0.51, 0.57, t), down = bump(0.72, 0.77, 0.81, 0.87, t) * (seated ? 0 : 1);
    const sway = sin(t, 2);
    if (seated) shift(r, -0.03 * side, -0.02 * side, -0.03 * side);
    else shift(r, -0.04 * side + 0.02 * (1 - side), -0.01, 0);
    lean(r, (src || !seated ? 0 : -0.12) + (seated ? -0.2 * side + 0.04 * sin(t, 3) : 0) + (seated ? 0.1 : 0.05) * laugh + (seated ? 0.025 : 0.015) * laugh * sin(t, 40), 0.14 * side - 0.05 * (1 - side) + 0.08 * glance, -0.22 * side + 0.04 * (1 - side) + 0.04 * sway);
    nod(r, -(seated ? 0.12 : 0.06) * laugh + 0.02 * sin(t, 2) + 0.3 * down + 0.06 * side, 0.06 * sin(t) + 0.45 * glance - 0.15 * down, 0.08 * side);
    r.rot(JAW, -0.12 * laugh);
    r.fk();
    if (seated) {
      for (const s of [0, 1]) {
        const g = sx(s), k = s ? side : 0, keep = r.world[foot(s)].clone();
        const f = V(g * (0.17 + 0.05 * k), r.rest[foot(s)].y, -0.58 - 0.1 * k - (s ? 0 : 0.03));
        r.ik(thigh(s), shin(s), foot(s), f, V(g * 0.25, 1, -0.5), AHEAD);
        r.setWorld(foot(s), keep); r.fk1(toe(s));
      }
      arm(r, 0, side, onChest(r, -0.06, -0.08, -0.2), V(-1, -0.6, 0.3), inChest(r, 0.2, 0, 1), inChest(r, 1, -0.2, 0), 0.25);
    }
    if (!src) {
      const aim = bump(0.12, 0.2, 0.3, 0.38, t);
      const rest = seated ? r.at[thigh(1)].clone().lerp(r.at[shin(1)], 0.5).add(V(0.04, 0.12, 0)) : onHips(r, 0.2, 0.05, -0.22);
      hold(r, 1, rest.lerp(onChest(r, 0.15, 0.12, -0.42), aim), V(1, 0, 0), V(-0.1, 0.1 * aim - 0.3 * (1 - aim), -1), V(0.7, -1, 0.4), 0.6);
      if (!seated) akimbo(r, 0);
    } else if (t > 0.42) {
      const keep = r.world[hand(1)].clone(), off = fistOf(r).sub(r.at[hand(1)]);
      const to = low.clone().add(V(-0.03 * side, -0.02 * side, -0.03 * side));
      r.reach(upper(1), fistOf(r).lerp(to, ease(0.42, 0.5, t)).sub(off), 0);
      r.setWorld(hand(1), keep); r.fk1(hand(1) + 1);
    }
    if (seated) aimRemote(r, bump(0.03, 0.12, 0.24, 0.34, t)); else remote(r);
    r.fk();
  };
}

function shower(src: Clip, recorded: boolean): Clip['pose'] {
  return (r, t) => {
    src.pose(r, recorded ? t : 0); r.fk();
    const hair = Math.max(1 - ease(0.32, 0.46, t), ease(0.86, 1, t));
    const left = bump(0.34, 0.48, 0.58, 0.7, t), right = bump(0.6, 0.72, 0.8, 0.94, t);
    const scrub = sin(t, 10), scrub2 = sin(t, 10, 0.5), rub = sin(t, 8);
    shift(r, 0.02 * sin(t), -0.008, 0);
    lean(r, 0.06 * hair + 0.04 * (left + right), 0.12 * left - 0.12 * right, 0.03 * sin(t));
    nod(r, 0.22 * hair + 0.15 * (left + right), 0.35 * left - 0.35 * right, 0.04 * scrub * hair);
    r.fk();
    const across = (s: number) => onChest(r, -sx(s) * 0.04, 0.0, -0.32);
    const pose = (s: number, washAt?: Vector3) => {
      const g = sx(s), mine = s ? right : left, theirs = s ? left : right, k = s ? scrub2 : scrub;
      const scalp = onHead(r, g * 0.11, 0.03 + 0.02 * k, -0.04 + 0.03 * k);
      const at = onChest(r, g * 0.2, -0.05, -0.22).lerp(scalp, hair).lerp(across(s), mine);
      if (washAt) at.lerp(washAt, theirs);
      const elbow = V(g, -1, 0.2).lerp(V(g, 0, -0.5), hair).lerp(V(g, -0.8, 0), Math.max(mine, theirs));
      const palm = V(-g, 0, 0).lerp(inHead(r, -g, -0.3, 0), hair).lerp(V(0, 0.6, 0.8), mine).lerp(V(0, -1, 0.3), theirs);
      const point = V(0, -1, -0.2).lerp(inHead(r, -g * 0.3, 1, 0.3), hair).lerp(V(-g, 0, -0.2), mine).lerp(V(-g, -0.2, -0.3), theirs);
      arm(r, s, 1, at, elbow, palm, point, 0.25 + 0.15 * hair);
    };
    const along = (s: number) => r.at[fore(s)].clone().lerp(r.at[hand(s)], 0.45 + 0.3 * rub).add(V(-sx(s) * 0.07, 0.06, 0.03));
    pose(0); pose(1);
    const l = along(0), rr = along(1);
    pose(0, rr); pose(1, l);
    r.fk();
  };
}

function wardrobe(idle: Clip): Clip['pose'] {
  return (r, t) => {
    idle.pose(r, 0); r.fk();
    const settle = bump(0.04, 0.14, 0.2, 0.3, t), brush = bump(0.22, 0.32, 0.44, 0.54, t);
    const left = bump(0.46, 0.58, 0.64, 0.76, t), right = bump(0.68, 0.8, 0.86, 0.97, t);
    const show = Math.max(left, right), turn = 0.55 * left - 0.55 * right;
    r.local[HIPS].multiply(spin.setFromAxisAngle(UP, turn));
    shift(r, 0.03 * (left - right), -0.01, 0);
    for (const s of [0, 1]) addBend(r, clav(s), 0, 0, -sx(s) * 0.14 * settle);
    lean(r, -0.08 * settle + 0.05 * brush - 0.05 * show, 0.15 * (left - right), 0.04 * (left - right));
    nod(r, 0.35 * brush + 0.12 * show, -0.45 * (left - right));
    r.fk();
    for (const s of [0, 1]) {
      const g = sx(s);
      const stroke = ease(0.3, 0.46, t);
      const front = onChest(r, g * 0.13, mix(0.12, -0.12, stroke), -0.19);
      arm(r, s, brush, front, inChest(r, g, -1, 0.2), inChest(r, -g * 0.3, 0, 1), inChest(r, -g * 0.5, -1, -0.1), 0.1);
      const out = onHips(r, g * 0.36, 0.02, -0.12);
      arm(r, s, show, out, inChest(r, g, -0.6, 0.6), inChest(r, -g * 0.4, 0, -1), inChest(r, g * 0.3, -1, -0.2), 0.15);
    }
    r.fk();
  };
}
const spin = new Quaternion(), UP = V(0, 1, 0);

export function choreClips(list: readonly Clip[], rig: Rig, idle: Clip, sit: Clip): Clip[] {
  const get = (n: Chore) => list.find((c) => c.name === n);
  const raw = (n: Chore, or: Clip['pose']) => { const c = get(n); return c ? (r: Rig, t: number) => { c.pose(r, t); r.fk(); } : or; };
  const len = (n: Chore, or: number) => get(n)?.dur ?? or;
  const make = (name: Chore, dur: number, loop: boolean, pose: Clip['pose'], held?: Held, fade = loop ? 0.3 : 0.2, impact?: number): Clip =>
    ({ name, dur, loop, fade, held, impact, pose });
  const door = V(0.18, 1.0, -FRIDGE.door + 0.05);
  const sh = get('home_shower');
  return [
    make('home_cook', len('home_cook', 3), true, cook(get('home_cook'), idle), { item: 'spoon', side: 1 }),
    make('home_cook_chop', len('home_cook_chop', 2.4), true, chop(get('home_cook_chop'), idle), { item: 'knife', side: 1 }),
    make('home_shower_tap', len('home_shower_tap', 1.4), false, tap(raw('home_shower_tap', (r) => { idle.pose(r, 0); r.fk(); })), undefined, 0.2, 0.5),
    make('home_shower', len('home_shower', 4), true, sh ? raw('home_shower', sh.pose) : shower(idle, false), undefined, 1.1),
    make('home_fridge_open', len('home_fridge_open', 1.4), false, openFridge(raw('home_fridge_open', reachTo(idle, door))), undefined, 0.2, 0.45),
    make('home_fridge', len('home_fridge', 2.4), true, scan(raw('home_fridge', browse(idle)))),
    make('home_fridge_take', len('home_fridge_take', 1.4), false, atDoor(raw('home_fridge_take', reachTo(idle, V(0.05, 1.0, -0.62), 0.35, 0.5)), 0.12), { item: 'snack', side: 1, during: [0.36, Infinity] }, 0.2, 0.5),
    make('home_fridge_close', len('home_fridge_close', 1.1), false, atDoor(raw('home_fridge_close', reachTo(idle, door, 0.6, 0.75)), 0.12)),
    make('home_fridge_closed', 2.2, false, closedFridge(idle), { item: 'snack', side: 1, during: [0.46, Infinity] }, 0.2, 0.46),
    make('home_tv', len('home_tv', 3.6) * 2, true, tv(get('home_tv'), sit, rig, true), { item: 'remote', side: 1 }, 0.4),
    make('home_tv_stand', len('home_tv_stand', 3) * 2, true, tv(get('home_tv_stand'), idle, rig, false), { item: 'remote', side: 1 }),
    make('home_wardrobe', 3.2, false, between(idle, rig, wardrobe(idle), 0.08, 0.08)),
  ];
}

export function enterChore(r: Rig, from: Rig, to: Rig, name: string, k: number) {
  if (name !== 'home_shower' || k <= 0 || k >= 1) return;
  from.fk();
  for (const s of [0, 1]) {
    const v = Math.min(1, Math.max(0, s ? k / 0.85 : (k - 0.15) / 0.85)), u = mix(v, ease(0, 1, v), 0.4);
    const a = clav(s);
    for (let i = 0; i < 5; i++) r.local[a + i].slerpQuaternions(from.local[a + i], to.local[a + i], u);
    r.fk(a);
    const mid = Math.sin(Math.PI * u), h = r.at[hand(s)];
    const near = V(h.x * (1 - 0.2 * mid), h.y, mix(h.z, Math.max(h.z, r.at[CHEST].z - 0.2), 0.8 * mid));
    const keep = r.world[hand(s)].clone();
    r.reach(upper(s), near, 0);
    r.setWorld(hand(s), keep); r.fk1(hand(s) + 1);
  }
  r.fk();
}

export function fitChore(r: Rig, name: string, scale: number) {
  if (Math.abs(scale - 1) < 0.005) return;
  if (name === 'home_tv') {
    const h = r.at[HIPS].clone(), feet = [0, 1].map((s) => [r.at[foot(s)].clone(), r.world[foot(s)].clone()] as const);
    r.root.y += 0.47 / scale - 0.47; r.root.z += h.z / scale - h.z; r.fk();
    for (const s of [0, 1]) {
      const [f, keep] = feet[s];
      r.ik(thigh(s), shin(s), foot(s), V(f.x, f.y, f.z / scale), V(sx(s) * 0.25, 1, -0.5), AHEAD);
      r.setWorld(foot(s), keep); r.fk1(toe(s));
    }
    return;
  }
  if (!/^home_(cook|fridge|shower_tap)/.test(name)) return;
  for (const s of [0, 1]) {
    const h = r.at[hand(s)], k = ease(0.15, 0.3, -h.z);
    if (k <= 0) continue;
    const to = V(h.x, mix(h.y, h.y / scale, k), mix(h.z, h.z / scale, k)), keep = new Quaternion().copy(r.world[hand(s)]);
    r.reach(upper(s), to, 0);
    r.setWorld(hand(s), keep); r.fk1(hand(s) + 1);
  }
}
