import { Euler, Quaternion, Vector3 } from 'three/webgpu';
import type { Clip } from '../../anims.ts';
import { V, addBend, arm, bump, clamp, ease, inChest, inHead, mix, sin } from '../../motionfx/pose.ts';
import { CHEST, HEAD, HIPS, JAW, NECK, Rig, SPINE, foot, fore, shin, upper, sx, thigh } from '../../rig.ts';
import { hold } from './items.ts';

const BEDDING = 0.6, EDGE = 0.4;
const REST = 0.76 + 0.06;

const lean = (r: Rig, fwd: number, turn = 0, tilt = 0) => { addBend(r, SPINE, fwd * 0.5, turn * 0.5, tilt * 0.5); addBend(r, CHEST, fwd * 0.5, turn * 0.5, tilt * 0.5); };
const nod = (r: Rig, down: number, turn = 0, tilt = 0) => { addBend(r, NECK, down * 0.4, turn * 0.4, tilt * 0.4); addBend(r, HEAD, down * 0.6, turn * 0.6, tilt * 0.6); };
const mouthOf = (r: Rig, x = 0, y = 0, z = 0) => r.carry(HEAD, x, r.rest[HEAD].y - 0.04 + y, r.rest[HEAD].z - 0.1 + z);
const spare = (rig: Rig) => new Rig(rig.rest.flatMap((p) => p.toArray()));

const q = new Quaternion(), e = new Euler();
const FWD = V(0, 0, -1);
const inHips = (r: Rig, x: number, y: number, z: number) => V(x, y, z).applyQuaternion(r.world[HIPS]);
const atHips = (r: Rig, x: number, y: number, z: number) => r.carry(HIPS, x, r.rest[HIPS].y + y, r.rest[HIPS].z + z);

function leg(r: Rig, s: number, k: number, at: Vector3, pole: Vector3, footTurn: Quaternion) {
  if (k <= 0.001) return;
  const a = thigh(s), was = [0, 1, 2].map((i) => r.local[a + i].clone());
  r.ik(a, a + 1, a + 2, at, pole, FWD);
  r.setWorld(a + 2, r.world[a + 1].clone().multiply(footTurn));
  for (let i = 0; i < 3; i++) r.local[a + i].copy(was[i].slerp(r.local[a + i], k));
  r.fk(a);
}

function onBedding(r: Rig, s: number, out: number, back: number) {
  const side = inHips(r, sx(s), 0, 0); side.y = 0; side.normalize();
  const behind = inHips(r, 0, 0, 1); behind.y = 0; behind.normalize();
  const at = r.at[HIPS].clone().addScaledVector(side, out).addScaledVector(behind, back);
  at.y = BEDDING + 0.05; at.z = Math.max(at.z, EDGE + 0.08);
  return at;
}

function onLap(r: Rig, s: number, k: number, along = 0.6) {
  const at = r.at[thigh(s)].clone().lerp(r.at[shin(s)], along);
  at.add(inHips(r, sx(s) * 0.02, 0.08, -0.08));
  arm(r, s, k, at, inChest(r, sx(s) * 0.7, 0, 0.7), inHips(r, -sx(s) * 0.2, -0.5, 1), inHips(r, -sx(s) * 0.3, -1, -0.6), 0.2);
}

function prop(r: Rig, s: number, k: number, out = 0.3, back = 0.12) {
  const at = onBedding(r, s, out, back);
  const point = inHips(r, sx(s) * 0.3, 0, -1); point.y = -0.1;
  arm(r, s, k, at, inChest(r, sx(s) * 0.6, 0, 1), V(0, -1, 0), point, 0.1);
}

function settle(r: Rig, k: number, breath = 0, legs = k) {
  if (k <= 0 && legs <= 0) return;
  const b = Math.sin(breath * Math.PI * 2);
  lean(r, (0.1 + 0.02 * b) * k);
  nod(r, 0.2 * k, (-0.35 + 0.08 * b) * k);
  r.fk();
  const belly = r.carry(CHEST, 0.06, r.rest[CHEST].y - 0.1, r.rest[CHEST].z - 0.18 - 0.008 * b);
  arm(r, 1, k, belly, inChest(r, 1, -0.3, 0.5), inChest(r, 0, 0, 1), inChest(r, -1, -0.4, 0), 0.15);
  const side = atHips(r, -0.27, -0.02, 0.02); side.y = BEDDING + 0.06;
  arm(r, 0, k, side, inChest(r, -1, 0, 0.3), inChest(r, 0.6, 0, -0.8), inChest(r, 0, -1, 0), 0.25);
  const loose = (s: number) => q.setFromEuler(e.set(-0.7, -sx(s) * 0.5, 0, 'YXZ'));
  const bent = atHips(r, -0.16, -0.74, 0.0); bent.y = BEDDING + 0.08;
  leg(r, 0, legs, bent, inHips(r, -0.45, 0, -1), loose(0));
  const straight = atHips(r, 0.13, -0.95, 0.02); straight.y = BEDDING + 0.07;
  leg(r, 1, legs, straight, inHips(r, 0.2, 0, -1), loose(1));
}

function plant(r: Rig, s: number, k: number, x: number, z: number) {
  const sh = r.at[upper(s)], at = V(x, BEDDING + 0.06, z);
  const d = V(at.x - sh.x, 0, at.z - sh.z), l = d.length();
  if (l > 0.32) { at.x = sh.x + (d.x / l) * 0.32; at.z = sh.z + (d.z / l) * 0.32; }
  const out = inChest(r, sx(s), 0, 0); out.y = 0.8;
  const inward = V(sh.x - at.x, 0, sh.z - at.z).normalize();
  arm(r, s, k, at, out, inward.clone().multiplyScalar(0.8).setY(-0.6), V(sx(s) * 0.4, -0.1, -1), 0.1);
}

const flow = (a: number, b: number, t: number, soft = 0.4) => { const v = clamp((t - a) / (b - a)); return mix(v, ease(0, 1, v), soft); };

function bedKeys(c: Clip, rest: Clip, rig: Rig, stand: number, sit: number) {
  const [up, edge, down] = [spare(rig), spare(rig), spare(rig)];
  c.pose(up, stand); c.pose(edge, sit); rest.pose(down, 0);
  up.fk(); edge.fk(); down.fk();
  return { up, edge, down };
}

function bedBody(r: Rig, K: ReturnType<typeof bedKeys>, sit: number, lie: number, legs: (s: number) => number) {
  r.copy(K.up).blend(K.edge, sit).blend(K.down, lie);
  const mid = Math.sin(Math.PI * lie), onto = Math.sin(Math.PI * sit) * (1 - lie);
  r.root.y -= 0.015 * ease(0.7, 1, sit) * (1 - ease(0, 0.3, lie));
  r.local[HIPS].multiply(q.setFromEuler(e.set(0.06 * mid, -0.15 * mid, -0.08 * mid, 'YXZ')));
  r.fk();
  lean(r, 0.14 * mid + 0.1 * onto, -0.1 * mid, 0.08 * mid);
  nod(r, 0.12 * mid - 0.08 * onto, -0.3 * mid);
  r.fk();
  for (const s of [0, 1]) {
    const g = sx(s), k = legs(s), rise = flow(0, 0.7, k, 0.3), round = flow(0, 1, k, 0.3);
    const h = r.at[HIPS], ang = (Math.PI / 2) * round;
    const floor = K.up.at[foot(s)].clone().lerp(K.edge.at[foot(s)], sit);
    const start = h.z - floor.z, far = mix(start, 0.78, flow(0.1, 1, k, 0.3));
    const side = mix(g * (floor.x - h.x), 0.12, round);
    const at = V(h.x - Math.sin(ang) * far + Math.cos(ang) * g * side, mix(floor.y, BEDDING + 0.1, rise), h.z - Math.cos(ang) * far - Math.sin(ang) * g * side);
    const turn = new Quaternion().setFromEuler(e.set(mix(0, -0.5, rise), 0, 0, 'YXZ'));
    leg(r, s, 1, at, V(g * 0.2 * (1 - round) - 0.5 * round, mix(0.3, 1, rise), -mix(1, 0.1, round)), turn);
    r.setWorld(foot(s), q.copy(K.up.world[foot(s)]).slerp(r.world[foot(s)], ease(0, 0.4, k)));
    r.fk1(foot(s) + 1);
  }
}

function phases(p: number): [number, number] {
  const m = 0.34, w = 0.08;
  const a = p <= m - w ? p : p >= m + w ? m : m - w + (p - m + w) - ((p - m + w) ** 2) / (4 * w);
  return [a / m, (p - a) / (1 - m)];
}

export function lieDown(c: Clip, rest: Clip, rig: Rig): Clip['pose'] {
  const K = bedKeys(c, rest, rig, 0, 0.45);
  return (r, t) => {
    const p = flow(0, 1, t, 0.25), [sit, lie] = phases(p);
    bedBody(r, K, sit, lie, (s) => { const lag = s ? 0 : 0.1; return clamp((p - 0.26 - lag) / (0.7 - lag)); });
    const sat = ease(0.04, 0.3, t);
    onLap(r, 0, sat, 0.55);
    onLap(r, 1, sat, 0.55);
    plant(r, 1, ease(0.12, 0.38, t), 0.34, 0.62);
    prop(r, 0, ease(0.3, 0.55, t), 0.3, 0.18);
    settle(r, ease(0.62, 1, t), 0, ease(0.6, 1, t));
    r.fk();
  };
}

export function lie(c: Clip): Clip['pose'] {
  return (r, t) => { c.pose(r, t); r.fk(); settle(r, 1, t); r.fk(); };
}

export function getUp(c: Clip, rest: Clip, rig: Rig): Clip['pose'] {
  const K = bedKeys(c, rest, rig, 1, 0.48);
  return (r, t) => {
    const p = 1 - flow(0, 1, t, 0.25), [sit, lie] = phases(p);
    bedBody(r, K, sit, lie, (s) => { const lag = s ? 0.08 : 0; return clamp((p - 0.34 + lag) / (0.62 + lag)); });
    const sat = bump(0.02, 0.2, 0.7, 0.95, t);
    onLap(r, 0, sat, mix(0.4, 0.75, ease(0.3, 0.7, t)));
    onLap(r, 1, sat, mix(0.55, 0.75, ease(0.4, 0.7, t)));
    plant(r, 1, bump(0.02, 0.2, 0.42, 0.66, t), 0.3, 0.6);
    settle(r, 1 - ease(0, 0.3, t), 0, 1 - ease(0, 0.22, t));
    r.fk();
  };
}

export const SNACK_OUT: [number, number] = [0.1, 0.88];

function sway(r: Rig, x: number, y: number, z: number) {
  const feet = [0, 1].map((s) => [r.at[foot(s)].clone(), r.world[foot(s)].clone()] as const);
  r.root.x += x; r.root.y += y; r.root.z += z;
  r.fk();
  for (const s of [0, 1]) { r.reach(thigh(s), feet[s][0], 0.05); r.setWorld(foot(s), feet[s][1]); r.fk1(foot(s) + 1); }
}

export function eat(c: Clip): Clip['pose'] {
  return (r, t) => {
    c.pose(r, t); r.fk();
    const out = bump(0.1, 0.26, 0.74, 0.88, t);
    const bite = Math.max(bump(0.2, 0.33, 0.38, 0.5, t), bump(0.52, 0.63, 0.68, 0.8, t));
    const chew = Math.max(bump(0.4, 0.45, 0.52, 0.57, t), bump(0.72, 0.78, 0.9, 1, t));
    const reach = bump(0, 0.08, 0.9, 1, t);
    sway(r, -0.035 * out + 0.01 * sin(t, 2) * out, -0.01 * out, 0.01 * chew);
    lean(r, 0.08 * bite - 0.04 * chew, -0.1 * bite - 0.04 * (1 - out) * reach + 0.08 * chew, 0.05 * out);
    nod(r, 0.16 * (1 - bite) * out + 0.08 * bite + 0.02 * chew * sin(t, 6), -0.1 * (1 - bite) * out + 0.15 * chew);
    r.rot(JAW, -0.2 * ease(0.6, 1, bite) - 0.07 * chew * Math.abs(sin(t, 6)));
    r.fk();
    const pocket = atHips(r, 0.22, -0.06, -0.08);
    const low = r.carry(CHEST, 0.1, r.rest[CHEST].y - 0.02, r.rest[CHEST].z - 0.3);
    const thumb = V(-0.2, 1, -0.2).lerp(inHead(r, -0.35, 0.75, 0.55), bite).normalize();
    const tip = mouthOf(r, 0.01, -0.01, -0.02);
    const atMouth = tip.addScaledVector(thumb, -0.11);
    const fist = pocket.lerp(low, out).lerp(atMouth, bite);
    fist.z -= 0.04 * Math.sin(Math.PI * out) + 0.02 * Math.sin(Math.PI * bite);
    const fingers = V(-0.1, -1, -0.2).lerp(V(-0.8, 0.1, -0.6), out).lerp(inHead(r, -1, -0.2, -0.2), bite);
    hold(r, reach, fist, V(0, 0.3, -1).lerp(thumb, out), fingers, V(0.5, -1, 0.5), 0.3 + 0.4 * out);
    const loose = bump(0.08, 0.3, 0.72, 0.95, t), swing = sin(t, 2) * loose;
    addBend(r, upper(0), -(0.12 * loose + 0.08 * swing), 0, -0.06 * loose);
    addBend(r, fore(0), -(0.25 * loose + 0.12 * bite));
    r.fk();
  };
}

export function onDesk(r: Rig, s: number, at: Vector3, palm: Vector3, point: Vector3, grip: number) {
  const sh = r.at[upper(s)], elbow = V(sx(s) * 0.26, REST + 0.16, -0.06);
  arm(r, s, 1, at, elbow.sub(sh), palm, point, grip);
}

export function study(c: Clip, rig: Rig): Clip['pose'] {
  const o = spare(rig);
  c.pose(o, 0); o.fk();
  const [y, z] = c.seat ?? [o.at[thigh(0)].y - 0.09, o.at[thigh(0)].z];
  const shift = new Vector3(0, 0.45 - y, -z);
  return (r, t) => {
    const u = (t * 2) % 1;
    c.pose(r, u); r.root.add(shift); r.fk();
    const write = Math.max(bump(0, 0.06, 0.13, 0.19, t), bump(0.3, 0.36, 0.55, 0.62, t));
    const read = bump(0.14, 0.22, 0.28, 0.36, t);
    const think = bump(0.6, 0.7, 0.84, 0.96, t), tap = think * Math.abs(sin(t, 10));
    const up = Math.max(read, think);
    lean(r, -0.14 + 0.08 * write - 0.1 * read - 0.12 * think + 0.03 * sin(t, 2), -0.1 * write + 0.08 * read + 0.1 * think, 0.05 * sin(t, 1) - 0.05 * write);
    nod(r, 0.02 + 0.08 * write - 0.22 * up + 0.04 * sin(t, 3), 0.14 * sin(t, 3) * (1 - write) * (1 - think) - 0.1 * write + 0.25 * think, 0.06 * up);
    r.fk();
    const near = -0.27;
    onDesk(r, 0, V(-0.14 + 0.02 * write, REST, near + 0.015 * sin(t, 2) + 0.02 * up), V(0.15, -1, 0), V(0.35, -0.02, -1), 0.2);
    const stroke = write * sin(t, 24), line = write * (0.5 - 0.5 * Math.cos(t * Math.PI * 12));
    const at = V(0.1 - 0.03 * write + 0.06 * line + 0.012 * stroke + 0.02 * read, REST + 0.01 * write + 0.008 * Math.abs(stroke) + 0.02 * tap, near + 0.02 * up);
    onDesk(r, 1, at, V(-0.15 - 0.5 * write, -1, 0), V(-0.35, -0.02, -1), 0.2 + 0.4 * write);
    r.fk();
  };
}
