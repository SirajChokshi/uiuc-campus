import { Quaternion, Vector3, type Object3D } from 'three/webgpu';
import { Stage, W, bend, clamp, ease, facing, wrap } from '../../characters/climb/jack/stage.ts';
import type { Animator } from '../../characters/motion.ts';
import { CHEST, HEAD, NECK, Rig, SPINE, clav, fore, hand, sx, upper } from '../../characters/rig.ts';
import { mine, mineReady, type Mine } from './mine.ts';

mineReady();

const LETGO = 0.5;
const SLACK = 0.12;

interface Kept { w: number; off: boolean; pull: number; done: boolean; side: number; turn: number; lean: number; tilt: number; seen: number }

const S = new Stage();
let R: Rig;
const V = () => new Vector3();
const goal = V(), wrist = V(), out = V(), dir = V(), tmp = V(), edge = V(), aim = V(), hq = new Quaternion();

function onDoor(m: Mine, v: Vector3, x: number, y: number, z: number) {
  const p = m.leaf.plan, t = p.side * Math.abs(p.angle) * m.leaf.open, c = Math.cos(t), n = Math.sin(t), dx = x - p.hx, dz = z - p.hz;
  return S.v(v, p.hx + c * dx + n * dz, y, p.hz - n * dx + c * dz);
}
function nearest(m: Mine, v: Vector3, at: Vector3, lo: number, hi: number, inset: number, y: number) {
  const p = m.leaf.plan, t = p.side * Math.abs(p.angle) * m.leaf.open, len = p.z1 - p.z0;
  const z = p.hz + Math.sin(t) * (at.x * S.s - p.hx) + Math.cos(t) * (at.z * S.s - p.hz);
  return onDoor(m, v, p.side * (p.x - inset), y, clamp(z, p.z0 + len * lo, p.z0 + len * hi));
}
const reach = (r: Rig, s: number) => r.len(upper(s), fore(s)) + r.len(fore(s), hand(s));
const toward = (k: number, want: boolean, up: number, down: number, dt: number) => clamp(k + (want ? dt / up : -dt / down));

function stretch(k: Kept, r: Rig, s: number, w: number, dt: number, most: number, hold: boolean, seat = 0) {
  const sh = r.at[upper(s)], L = reach(r, s) * 0.95, face = facing(r, CHEST);
  if (hold) {
    const f = k.turn === 0 && k.lean === 0 ? 1 : 1 - Math.exp(-16 * dt);
    const yaw = clamp(wrap(Math.atan2(-(goal.x - sh.x), -(goal.z - sh.z)) - face), -1.2, 1.2);
    const need = clamp(((goal.distanceTo(sh) - L * 0.85) * S.s) / 0.4, 0, 1) * most;
    if (seat) {
      k.turn += (-seat * 0.5 - k.turn) * f;
      k.lean += (need * 0.6 - k.lean) * f;
      k.tilt += (seat * need * 0.8 - k.tilt) * f;
    } else {
      k.turn += (yaw - k.turn) * f;
      k.lean += (need * Math.max(0.2, Math.cos(yaw)) - k.lean) * f;
      k.tilt += (-need * Math.sin(yaw) - k.tilt) * f;
    }
  }
  bend(r, SPINE, k.lean * 0.55 * w, k.turn * 0.3 * w, k.tilt * 0.55 * w);
  bend(r, CHEST, k.lean * 0.45 * w, k.turn * 0.3 * w, k.tilt * 0.45 * w);
  bend(r, NECK, 0.03 * w, k.turn * 0.15 * w);
  bend(r, HEAD, 0.06 * w, k.turn * 0.15 * w);
  bend(r, clav(s), 0, sx(s) * 0.3 * w * clamp((goal.distanceTo(sh) / L - 0.7) / 0.4));
  r.fk();
  dir.subVectors(goal, sh).normalize();
  wrist.copy(goal).addScaledVector(dir, -0.08 / S.s);
  const gap = (wrist.distanceTo(sh) - L) * S.s;
  if (gap > 0) wrist.copy(sh).addScaledVector(dir, L);
  return gap;
}
function hold(r: Rig, s: number, w: number) {
  hq.copy(r.world[hand(s)]);
  r.reach(upper(s), aim.lerpVectors(r.at[hand(s)], wrist, w), -0.05);
  r.turnTo(hand(s), hq);
  r.grip(s, 0.5);
  r.fk();
}

export function poseMine(joints: ArrayLike<number>, o: Object3D, a: Animator, table: Float32Array, row: number, turn: number) {
  const m = mine();
  if (!m) return;
  const entering = m.seq.entering, over = !Number.isNaN(m.after);
  if (o !== m.body && !(entering && over && o === m.car.rider?.object)) return;
  if (entering && over && o === m.body) return;
  const size = a.size > 0 ? a.size : 1;
  R ??= new Rig(joints);
  S.set(m.car.object, o, size, a.pivot * (1 - size), turn);
  const r = S.take(R.read(table, row)), p = m.leaf.plan, H = m.leaf.handle, open = m.leaf.open / (m.top || 1);
  const k = (m.kept ??= { w: 0, off: false, pull: 0, done: false, side: -1, turn: 0, lean: 0, tilt: 0, seen: m.t }) as Kept;
  const dt = clamp(m.t - k.seen, 0, 0.1); k.seen = m.t;
  m.posed = true;
  const t = p.side * Math.abs(p.angle) * m.leaf.open;
  out.set(p.side * Math.cos(t), 0, -p.side * Math.sin(t));
  const outer = p.side < 0 ? 0 : 1, opening = !Number.isNaN(m.from), closing = !Number.isNaN(m.back);
  const name = a.cur.clip.name, u = m.u;
  let moved = false;

  if (!k.off || k.w > 0) {
    const s = entering ? 1 - outer : outer, sh = r.at[upper(s)];
    if (entering) onDoor(m, goal, H.x, H.y, H.z).addScaledVector(out, 0.03 / size);
    else nearest(m, goal, sh, 0.4, 0.85, 0.14, H.y + 0.03);
    const far = goal.distanceTo(sh) / reach(r, s);
    if (m.rushed || over || (opening && (open > LETGO || far > 1.8 || m.t - m.from > m.span))) k.off = true;
    const want = !k.off && (!entering || opening || (u > -0.45 && far < 2.6));
    k.w = toward(k.w, want, entering ? 0.14 : 0.09, 0.22, dt);
    if (k.w > 0.01) {
      const w = ease(0, 1, k.w), gap = stretch(k, r, s, w, dt, entering ? 0.45 : 0.3, !k.off, entering ? 0 : p.side);
      hold(r, s, w);
      if (k.w > 0.8 && gap < SLACK) m.held += dt;
      moved = true;
    } else if (k.off) k.turn = k.lean = k.tilt = 0;
  }

  if (k.off && !(entering && m.across) && (entering ? u > 0.6 || over : u > 0.62 || over)) {
    if (k.side < 0) {
      onDoor(m, edge, p.side * p.x, H.y + 0.08, p.z1 - 0.1);
      k.side = entering ? outer : r.at[upper(0)].distanceTo(edge) < r.at[upper(1)].distanceTo(edge) ? 0 : 1;
      if (!entering) {
        const o2 = m.seq.outside, away = Math.hypot(edge.x * size - o2.x, edge.z * size - o2.z);
        if (away > 1.5 || o2.z < edge.z * size) m.shuts = false;
      }
    }
    const s = k.side, sh = r.at[upper(s)];
    const press = closing ? 1 - ease(0.3, 0.75, open) : 0;
    if (entering) nearest(m, goal, sh, 0.25, 0.8, 0.16, H.y + 0.02);
    else {
      onDoor(m, goal, p.side * p.x, H.y + 0.08, p.z1 - 0.1);
      nearest(m, tmp, sh, 0.5, 0.95, 0, H.y + 0.08);
      goal.lerp(tmp, 0.6 + 0.4 * press).addScaledVector(out, (0.03 + 0.04 * press) / size);
    }
    const far = goal.distanceTo(sh) / reach(r, s);
    const walking = !entering && over && name !== 'car_exit' && a.moving;
    if (m.rushed || !m.shuts || walking || (closing && (open < 0.15 || (far > 1.7 && m.t - m.back > 0.12)))) k.done = true;
    if (walking && !closing) m.shuts = false;
    k.pull = toward(k.pull, !k.done, entering ? 0.16 : 0.2, 0.22, dt);
    if (k.pull > 0.01) {
      const w = ease(0, 1, k.pull), gap = stretch(k, r, s, w, dt, entering ? 0.45 : 0.6, !k.done, entering ? p.side : 0);
      hold(r, s, w);
      if (k.pull > 0.8 && gap < SLACK * 1.5) m.touched += dt;
      moved = true;
    }
  }
  if (!entering && closing && m.leaf.open > 0.02 && k.pull < 0.5) for (let s = 0; s < 2; s++) {
    const H0 = r.at[hand(s)], room = 0.22;
    nearest(m, edge, H0, 0, 1, 0, clamp(H0.y * size, H.y - 0.4, H.y + 0.5));
    tmp.subVectors(H0, edge);
    const d = tmp.length() * size;
    if (d >= room || d < 1e-3) continue;
    const give = ((room - d) / size) * ease(0.02, 0.15, m.leaf.open) * (1 - k.pull * 2);
    wrist.copy(H0).addScaledVector(tmp.normalize(), give);
    hold(r, s, 1);
    moved = true;
  }
  if (moved) S.put(r).write(table, row * W);
}
