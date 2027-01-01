import { Matrix4, Quaternion, Vector3, type Object3D } from 'three/webgpu';
import { crossesDoor } from '../../characters/animcarin/handoff.ts';
import type { Animator } from '../../characters/motion.ts';
import { addBend, arm, clamp, damp, ease, wrap } from '../../characters/motionfx/pose.ts';
import { CHEST, HEAD, HIPS, NB, NECK, Rig, SPINE, foot, fore, hand, thigh, toe, upper } from '../../characters/rig.ts';
import { stepsOff } from '../entry-cast/stepoff.ts';
import { SHUT_FROM, hands, lapsed, ownHands, poserReady, type Hands } from './grip.ts';

poserReady();

const W = NB * 8;
const TAKE = 0.2, DROP = 0.3, EASE = 0.22;
const STEP = 0.24;
const LETGO = 0.45;
const LUNGE = 0.36;

interface Kept {
  row: Float32Array; at: Matrix4; seen: Object3D | null; easing: number; cut: boolean; off: boolean;
  shift: Vector3; turn: number; lean: number;
  next: Object3D | null; stood: Vector3; hand: number; lunge: number; done: boolean;
}

const V = () => new Vector3();
const M = new Matrix4(), toRig = new Matrix4(), back = new Matrix4();
const goal = V(), out = V(), along = V(), tmp = V(), dir = V(), elbow = V(), palm = V(), point = V(), fwd = V(), sc = V(), pos = V(), wrist = V();
const feet = [V(), V()], soles = [new Quaternion(), new Quaternion()], q = new Quaternion();
let R: Rig, S: Rig;

function keptOf(h: Hands): Kept {
  return (h.kept ??= { row: new Float32Array(W), at: new Matrix4(), seen: null, easing: -1, cut: false, off: false, shift: V(), turn: 0, lean: 0, next: null, stood: V(), hand: -1, lunge: 0, done: false }) as Kept;
}

function find(o: Object3D, a: Animator): Hands | null {
  const e = o.matrixWorld.elements, afoot = !a.cur.clip.door && a.cur.clip.name !== 'drive';
  for (const h of hands) {
    if (h.grip) {
      if (h.body === o) return h;
      const k = h.exit && afoot ? (h.kept as Kept | null) : null;
      if (!k || h.u < 0.85) continue;
      if (k.next === o) return h;
      if (!k.next && Math.hypot(k.stood.x - e[12], k.stood.z - e[14]) < 0.5) { k.next = o; return h; }
      continue;
    }
    if (!afoot) continue;
    if (h.body === o) return h;
    if (h.at && (!h.body || !h.body.parent) && Math.abs(h.at.x - e[12]) < 0.25 && Math.abs(h.at.z - e[14]) < 0.25) { h.body = o; return h; }
  }
  return null;
}

export function beforeHands(o: Object3D, a: Animator): boolean {
  const was = a.leaving, off = stepsOff(o, a);
  if (!hands.length) return off;
  const h = find(o, a);
  if (!h?.grip) return off;
  if (h.exit) {
    const k = keptOf(h);
    if (o !== h.body || !was?.clip.door || a.cur.clip.door || a.cur.clip.name === 'drive') return off;
    a.cutIn();
    if (k.seen === o) k.easing = 0;
    return true;
  }
  if (a.cur.clip.name !== 'car_enter') return false;
  const k = keptOf(h);
  if (k.cut) return false;
  k.cut = true; ownHands(a, true);
  k.shift.set(0, 0, 0); k.turn = k.lean = 0;
  if (!crossesDoor(a.faded, a.cur)) return false;
  a.cutIn();
  if (k.seen === o) k.easing = 0;
  return true;
}

function onDoor(h: Hands, v: Vector3, x: number, y: number, z: number) {
  const p = h.leaf.plan, t = p.side * Math.abs(p.angle) * h.leaf.open, c = Math.cos(t), n = Math.sin(t), dx = x - p.hx, dz = z - p.hz;
  return v.set(p.hx + c * dx + n * dz, y, p.hz - n * dx + c * dz).applyMatrix4(toRig);
}
function axes(h: Hands) {
  const p = h.leaf.plan, t = p.side * Math.abs(p.angle) * h.leaf.open, c = Math.cos(t), n = Math.sin(t);
  out.set(p.side * c, 0, -p.side * n).transformDirection(toRig);
  along.set(-n, 0, -c).transformDirection(toRig);
}

const reach = (r: Rig, s: number) => r.len(upper(s), fore(s)) + r.len(fore(s), hand(s));
function within(r: Rig, s: number, v: Vector3, most = 0.97) {
  const sh = r.at[upper(s)], L = reach(r, s) * most, d = tmp.subVectors(v, sh).length();
  if (d > L) v.copy(sh).addScaledVector(tmp, L / d);
  return v;
}
const heading = (r: Rig) => { fwd.set(0, 0, -1).applyQuaternion(r.world[CHEST]); return Math.atan2(-fwd.x, -fwd.z); };

export function poseHands(joints: ArrayLike<number>, o: Object3D, a: Animator, table: Float32Array, row: number, size: number, lift: number, turn: number, dt: number, live: Rig | null) {
  if (!hands.length) return;
  const h = find(o, a);
  if (!h) return;
  const name = a.cur.clip.name, g = h.grip;
  if (g && !h.exit && name !== 'car_enter') { ownHands(a, false); if (name !== 'drive') return; }
  if (h.exit && name === 'drive') return;
  if (!R) { R = new Rig(joints); S = new Rig(joints); }
  const k = keptOf(h), len = g?.len ?? 1.7;
  const real = clamp(g && name === 'car_enter' ? (dt * len) / a.cur.clip.dur : h.exit && name === 'car_exit' ? (dt * len) / a.cur.clip.dur : dt, 0, 0.1);
  size = size > 0 ? size : 1;
  M.makeRotationY(turn).scale(sc.setScalar(size)).setPosition(0, lift, 0).premultiply(o.matrixWorld);
  h.car.object.updateWorldMatrix(true, false);
  back.copy(M).invert();
  toRig.multiplyMatrices(back, h.car.object.matrixWorld);
  const r = R.read(table, row);
  let moved = false;

  if (g && k.easing >= 0) {
    const t = k.easing / EASE;
    k.easing += real;
    if (t >= 1) k.easing = -1;
    else {
      S.read(k.row, 0);
      back.multiply(k.at);
      pos.copy(S.at[HIPS]).applyMatrix4(back);
      if (pos.distanceTo(r.at[HIPS]) * size > 1) k.easing = -1;
      else {
        back.decompose(tmp, q, sc);
        S.root.copy(pos).sub(S.rest[HIPS]); S.local[HIPS].premultiply(q);
        r.copy(S.blend(r, ease(0, 1, t)).fk());
        moved = true;
      }
    }
  }

  if (h.exit) {
    if (poseOut(h, k, r, o, a, size, real)) {
      r.write(table, row * W);
      if (live && name !== 'car_exit') live.copy(r);
    } else if (moved) r.write(table, row * W);
    if (name === 'car_exit' && h.u > 0.85) { k.row.set(table.subarray(row * W, row * W + W)); k.at.copy(M); k.seen = o; }
    return;
  }

  const p = h.leaf.plan, side = p.side, s = side < 0 ? 1 : 0, H = h.leaf.handle, open = h.leaf.open;
  const u = g ? (name === 'drive' ? 1 : clamp(a.time / a.cur.clip.dur)) : 0;
  if (g) h.posed = true;
  axes(h);
  onDoor(h, goal, H.x, H.y, H.z);
  const L = reach(r, s), far = goal.distanceTo(r.at[upper(s)]) / L;

  let want: boolean;
  if (!g) want = !lapsed(h) && h.left < 0.55 && far < 2.4 && !open;
  else {
    if (!Number.isNaN(h.from) && (open > LETGO || far > 1.7 || u > 0.3)) k.off = true;
    if (g.over || u > 0.3) k.off = true;
    want = !k.off;
  }
  const take = g ? Math.min(TAKE, len * 0.12) : TAKE * 1.3;
  h.w = clamp(h.w + (want ? real / take : -real / (g ? Math.min(DROP, len * 0.2) : DROP)));
  if (h.w > 0.01) { pullOpen(h, k, r, s, ease(0, 1, h.w), size, real, far); moved = true; }
  else if (k.shift.lengthSq() > 0) { k.shift.set(0, 0, 0); k.turn = k.lean = 0; }

  if (g) {
    const c = g.keys[2], o2 = 1 - s;
    const close = !g.over && u > c - 0.12 && u < 1 ? ease(c - 0.12, c, u) * ease(0.04, 0.3, open) * (1 - ease(0.93, 1, u)) : 0;
    h.pull = close > h.pull ? Math.min(close, h.pull + real / 0.12) : Math.max(close, h.pull - real / 0.15);
    if (h.pull > 0.01) { pullShut(h, r, o2, ease(0, 1, h.pull)); moved = true; }
  }

  if (moved) {
    r.write(table, row * W);
    if (live && !g) live.copy(r);
  }
  if (!g) { k.row.set(table.subarray(row * W, row * W + W)); k.at.copy(M); k.seen = o; }
}

function pullOpen(h: Hands, k: Kept, r: Rig, s: number, w: number, size: number, dt: number, far: number) {
  const sh = r.at[upper(s)], L = reach(r, s) * 0.95, hip = r.at[HIPS];
  dir.subVectors(goal, sh).normalize();
  point.copy(dir).addScaledVector(along, 0.5).normalize();
  wrist.copy(goal).addScaledVector(out, 0.035 / size).addScaledVector(point, -0.075 / size);

  const toward = clamp(wrap(Math.atan2(-(goal.x - hip.x), -(goal.z - hip.z)) - heading(r)), -1, 1);
  const lean = clamp((far - 0.85) * 0.45, 0.04, 0.24);
  const f = k.turn === 0 && k.lean === 0 ? 1 : damp(18, dt);
  k.turn += (toward - k.turn) * f; k.lean += (lean - k.lean) * f;
  addBend(r, SPINE, k.lean * 0.55 * w, k.turn * 0.3 * w);
  addBend(r, CHEST, k.lean * 0.45 * w, k.turn * 0.35 * w);
  addBend(r, NECK, 0.1 * w, k.turn * 0.15 * w);
  addBend(r, HEAD, 0.12 * w, k.turn * 0.2 * w);
  r.fk();

  tmp.subVectors(wrist, sh);
  const short = clamp(tmp.length() - L, 0, (h.grip ? STEP : 0.08) / size);
  tmp.y = 0;
  if (tmp.lengthSq() > 1e-6) tmp.normalize().multiplyScalar(short * 1.5).clampLength(0, (h.grip ? STEP : 0.08) / size);
  k.shift.lerp(tmp, f === 1 ? 1 : damp(16, dt));
  if (k.shift.lengthSq() > 1e-5) {
    for (let i = 0; i < 2; i++) { feet[i].copy(r.at[foot(i)]); soles[i].copy(r.world[foot(i)]); }
    r.root.addScaledVector(k.shift, w); r.root.y -= k.shift.length() * 0.15 * w; r.fk();
    for (let i = 0; i < 2; i++) { r.reach(thigh(i), feet[i], 0.03); r.turnTo(foot(i), soles[i]); r.fk1(toe(i)); }
  }

  const gap = wrist.distanceTo(sh) - L;
  within(r, s, wrist);
  elbow.set((s ? 0.7 : -0.7), -1, 0.5).applyQuaternion(r.world[CHEST]);
  palm.copy(out).negate(); palm.y -= 0.6; palm.normalize();
  arm(r, s, w, wrist, elbow, palm, point, 0.6);
  if (h.w > 0.85 && gap * size < 0.12) h.held += dt;
}

function pullShut(h: Hands, r: Rig, s: number, w: number) {
  const p = h.leaf.plan, H = h.leaf.handle;
  addBend(r, SPINE, 0.04 * w, -p.side * 0.16 * w, p.side * 0.08 * w);
  addBend(r, CHEST, 0.03 * w, -p.side * 0.18 * w, p.side * 0.06 * w);
  addBend(r, NECK, 0.02 * w, -p.side * 0.2 * w);
  r.fk();
  onDoor(h, goal, p.side * (p.x - 0.13), H.y + 0.02, p.z0 + (p.z1 - p.z0) * 0.55);
  within(r, s, goal, 0.95);
  elbow.set((s ? 0.6 : -0.6), -1, 0.4).applyQuaternion(r.world[CHEST]);
  palm.copy(out); palm.y -= 0.3; palm.normalize();
  point.subVectors(goal, r.at[upper(s)]).normalize();
  arm(r, s, w, goal, elbow, palm, point, 0.6);
}

const here = V(), inv = new Matrix4(), UP = new Vector3(0, 1, 0);

function nearest(h: Hands, v: Vector3, at: Vector3, lo: number, hi: number, inset: number, y: number) {
  const p = h.leaf.plan, t = p.side * Math.abs(p.angle) * h.leaf.open;
  here.copy(at).applyMatrix4(inv);
  const z = p.hz + Math.sin(t) * (here.x - p.hx) + Math.cos(t) * (here.z - p.hz), len = p.z1 - p.z0;
  return onDoor(h, v, p.side * (p.x - inset), y, clamp(z, p.z0 + len * lo, p.z0 + len * hi));
}

function poseOut(h: Hands, k: Kept, r: Rig, o: Object3D, a: Animator, size: number, dt: number): boolean {
  const g = h.grip!, p = h.leaf.plan, H = h.leaf.handle, open = h.leaf.open, len = g.len, climbing = a.cur.clip.name === 'car_exit';
  if (k.next && o === h.body) dt = 0;
  h.posed = true;
  inv.copy(toRig).invert();
  axes(h);
  const u = h.u, quick = len < 1;
  let moved = false;
  if (climbing) k.stood.copy(r.at[HIPS]).applyMatrix4(M);

  const s = p.side < 0 ? 0 : 1, L = reach(r, s);
  if (climbing && u < 0.6) {
    nearest(h, goal, r.at[upper(s)], 0.45, 0.85, 0.14, H.y + 0.03);
    const far = goal.distanceTo(r.at[upper(s)]) / L;
    if (g.over || (!Number.isNaN(h.from) && (open > 0.6 || far > 1.6 || u > h.wide))) k.off = true;
    h.w = clamp(h.w + (k.off ? -dt / (quick ? 0.12 : 0.25) : dt / (quick ? 0.05 : Math.min(0.18, len * 0.12))));
    if (h.w > 0.01) {
      const w = ease(0, 1, h.w);
      addBend(r, SPINE, 0.06 * w, -p.side * 0.16 * w, p.side * 0.1 * w);
      addBend(r, CHEST, 0.05 * w, -p.side * 0.18 * w, p.side * 0.08 * w);
      addBend(r, NECK, 0.02 * w, -p.side * 0.25 * w);
      r.fk();
      const gap = goal.distanceTo(r.at[upper(s)]) - L;
      within(r, s, goal);
      elbow.set(s ? 0.5 : -0.5, -1, 0.3).applyQuaternion(r.world[CHEST]);
      palm.copy(out); palm.y -= 0.2; palm.normalize();
      point.copy(along); point.y += 0.3; point.normalize();
      arm(r, s, w, goal, elbow, palm, point, 0.15);
      if (h.w > 0.85 && gap * size < 0.12) h.held += dt;
      moved = true;
    }
  }

  if (u < SHUT_FROM) return moved;
  const edge = onDoor(h, goal, p.side * p.x, H.y + 0.08, p.z1 - 0.08);
  if (k.hand < 0) {
    if (!h.shuts) return moved;
    here.copy(r.at[HIPS]).applyMatrix4(inv);
    const t = p.side * Math.abs(p.angle) * open, c = Math.cos(t), n = Math.sin(t), dz = p.z1 - p.hz;
    const ex = p.hx + n * dz, ez = p.hz + c * dz, away = Math.hypot(ex - here.x, ez - here.z);
    if (open < 0.5 || away > 1.45 || here.z < ez || Math.abs(here.x) < p.x) {
      if (u > SHUT_FROM + 0.1 || open < 0.5) h.shuts = false;
      return moved;
    }
    k.hand = r.at[upper(0)].distanceTo(edge) < r.at[upper(1)].distanceTo(edge) ? 0 : 1;
  }
  const b = k.hand, B = reach(r, b);
  const press = Number.isNaN(h.back) ? 0 : 1 - ease(0.35, 0.75, open);
  nearest(h, wrist, r.at[upper(b)], 0.55, 0.92, 0, H.y + 0.08);
  goal.lerp(wrist, press).addScaledVector(out, (0.02 + 0.05 * press) / size);
  const far = goal.distanceTo(r.at[upper(b)]) / B;
  const closing = !Number.isNaN(h.back);
  if (g.over || (closing && (open < 0.12 || far > 2.3)) || (!climbing && a.moving && a.speed > 2.6) || (!h.shuts && !closing) || !Number.isNaN(h.ended)) k.done = true;
  h.pull = clamp(h.pull + (k.done ? -dt / 0.3 : dt / 0.24));
  if (h.pull <= 0.01) return moved;
  const w = ease(0, 1, h.pull), hip = r.at[HIPS], sh = r.at[upper(b)];

  const need = clamp((goal.distanceTo(sh) - B * 0.85) * size - 0.1, 0, LUNGE);
  if (!k.done) k.lunge += ((closing ? Math.min(need, k.lunge) : need) - k.lunge) * damp(12, dt);
  const toward = clamp(wrap(Math.atan2(-(goal.x - hip.x), -(goal.z - hip.z)) - heading(r)), -0.9, 0.9);
  k.turn += (toward - k.turn) * damp(14, dt);
  dir.subVectors(goal, hip).transformDirection(inv); dir.y = 0;
  if (dir.lengthSq() > 1e-6 && !k.done) k.shift.lerp(dir.normalize(), k.shift.lengthSq() ? damp(10, dt) : 1);
  dir.copy(k.shift).transformDirection(toRig);
  for (let i = 0; i < 2; i++) { feet[i].copy(r.at[foot(i)]); soles[i].copy(r.world[foot(i)]); }
  const by = (k.lunge / size) * w;
  r.root.addScaledVector(dir, by); r.root.y -= by * 0.18;
  addBend(r, SPINE, 0.14 * w, k.turn * 0.3 * w);
  addBend(r, CHEST, 0.1 * w, k.turn * 0.3 * w);
  addBend(r, NECK, 0.05 * w, k.turn * 0.15 * w);
  addBend(r, HEAD, 0.08 * w, k.turn * 0.15 * w);
  r.fk();
  feet[b].addScaledVector(dir, by * 1.15).addScaledVector(UP, Math.sin(Math.PI * w) * 0.06 * clamp(k.lunge / 0.2));
  for (let i = 0; i < 2; i++) { r.reach(thigh(i), feet[i], 0.05); r.turnTo(foot(i), soles[i]); r.fk1(toe(i)); }

  const gap = goal.distanceTo(sh) - B;
  within(r, b, goal);
  elbow.set(b ? 0.6 : -0.6, -1, 0.4).applyQuaternion(r.world[CHEST]);
  palm.copy(out).negate().lerp(tmp.copy(along).negate(), 0.5 * (1 - press)).normalize();
  point.subVectors(goal, sh).normalize(); point.y += 0.4; point.normalize();
  arm(r, b, w, goal, elbow, palm, point, 0.45 - 0.35 * press);
  if (h.pull > 0.85 && gap * size < 0.15) h.touched += dt;
  return true;
}
