import { Quaternion, Vector3, type Object3D } from 'three/webgpu';
import { SEATS, type Baked } from '../../characters/anims.ts';
import { depth, reflect, restore, type Seated } from '../../characters/cabinfit/fit.ts';
import type { Occupant } from '../../characters/cabinfit/occupant.ts';
import type { CabinHold } from '../../characters/cabinfit/types.ts';
import { Stage, W, arm, bend, bump, clamp, ease, facing, hipsAt, leg, look, mix, place, rigs, spin, swing, torso, toward, turned, wrap } from '../../characters/climb/jack/stage.ts';
import { cuesOf } from '../../characters/express/driver.ts';
import type { Animator } from '../../characters/motion.ts';
import { CHEST, HEAD, HIPS, NECK, SPINE, clav, foot, fore, hand, sx, thigh, upper, type Rig } from '../../characters/rig.ts';
import { alarmInto, alarming } from '../entry-alarm/pose.ts';
import { noteThief } from '../entry-seats/letgo.ts';
import { HANDOVER, homeYaw, takeover, type Takeover } from './takeover.ts';

const S = new Stage();
let R: Rig, A: Rig, B: Rig, C: Rig, M: Rig;
const V = () => new Vector3();
const rim = V(), p0 = V(), p1 = V(), tgt = V(), pole = V(), palm = V(), feet = [V(), V()];
const ys = [0, 0];
const soles = [new Quaternion(), new Quaternion()];
let q: Takeover, a: Animator, poses: Float32Array, sd: number, near: number, far: number;

const u = (m: number) => m / S.s;
const at = (out: Vector3, o: number, y: number, z: number) => out.set(u(sd * o), u(y), u(z));
const inward = (fwd = 0) => sd * (Math.PI / 2 - fwd);
const outward = (fwd = 0) => -sd * (Math.PI / 2 - fwd);
const lerpYaw = (x: number, y: number, k: number) => x + wrap(y - x) * k;

function clipAt(r: Rig, c: Baked, k: number, mirror = false) {
  const row = c.start + clamp(k) * c.frames;
  return mirror ? reflect(M.read(poses, row), r) : r.read(poses, row).fk();
}

function upright(r: Rig, h: Vector3, yaw: number, lean = 0, twist = 0, tilt = 0) {
  r.read(poses, a.standing().start);
  for (const i of [HIPS, SPINE, CHEST, NECK, HEAD, clav(0), clav(1)]) r.local[i].identity();
  hipsAt(r, h.x, h.y, h.z);
  spin(r, yaw);
  bend(r, HIPS, lean * 0.4, 0, tilt * 0.4);
  torso(r, lean * 0.6, twist, tilt * 0.6);
  look(r, -lean * 0.6, -twist * 0.5);
  return r.fk();
}
const stand = () => R.rest[HIPS].y - 0.03;
const ankle = () => R.rest[foot(0)].y;

function plant(out: Vector3, s: number, x: number, g: number, z: number, yaw: number, wide = 0.12, fwd = 0) {
  turned(out, sx(s) * wide, 0, -fwd, yaw);
  out.x += x; out.z += z; out.y = g + ankle();
  return out;
}
function stride(s: number, f0: Vector3, f1: Vector3, t0: number, t1: number, t: number, lift = 0.08) {
  const k = clamp((t - t0) / (t1 - t0)), e = k * k * (3 - 2 * k), f = feet[s];
  const up = f1.y > f0.y + 0.15, down = f1.y < f0.y - 0.15;
  const ky = up ? ease(0, 0.65, k) : down ? ease(0.3, 1, k) : e, kx = up ? ease(0.2, 1, k) : down ? ease(0, 0.7, k) : e;
  f.set(mix(f0.x, f1.x, kx), mix(f0.y, f1.y, ky) + Math.sin(Math.PI * k) * lift, mix(f0.z, f1.z, kx));
  return e;
}
function legs(r: Rig, y0: number, y1: number, most = 0.15) {
  const L = (r.len(thigh(0), thigh(0) + 1) + r.len(thigh(0) + 1, foot(0))) * 0.98;
  let sink = 0;
  for (let s = 0; s < 2; s++) {
    p1.subVectors(r.at[thigh(s)], feet[s]);
    const flat = p1.x * p1.x + p1.z * p1.z;
    sink = Math.max(sink, p1.y - Math.sqrt(Math.max(0, L * L - flat)));
  }
  if (sink > 0) { r.root.y -= Math.min(sink, most); r.fk(); }
  leg(r, 0, feet[0], y0 - sx(0) * 0.12); leg(r, 1, feet[1], y1 - sx(1) * 0.12);
}
function beside(r: Rig, out: Vector3, x: number, y: number, z: number) { return turned(out, x, y, z, facing(r, CHEST)).add(r.at[CHEST]); }
function reachTo(r: Rig, s: number, w: number, to: Vector3, grip = 0.8, face?: Vector3) {
  arm(r, s, w, to, turned(pole, sx(s) * 0.55, -1, 0.3, facing(r, CHEST)), grip, face);
}
function watch(r: Rig, x: number, z: number, w: number, most = 1.1) {
  if (w <= 0.002) return;
  const H = r.at[HEAD];
  look(r, 0, clamp(wrap(toward(x - H.x, z - H.z) - facing(r, HEAD)), -most, most) * w);
  r.fk();
}
function handsUp(r: Rig, w: number, low: number) {
  if (w <= 0.002) return;
  const yaw = facing(r, CHEST);
  for (let s = 0; s < 2; s++) reachTo(r, s, w, beside(r, tgt, sx(s) * mix(0.34, 0.28, low), mix(0.4, 0.22, low), -0.2), -0.3, turned(palm, 0, 0, -1, yaw));
}
function duck(r: Rig) {
  const c = q.space;
  if (!c || c.open) return;
  const H = r.at[HEAD], inside = 1 - ease(q.p.x - 0.3, q.p.x + 0.1, Math.abs(H.x * S.s));
  const roof = depth(c.top, 0, 0.1);
  if (inside <= 0 || !Number.isFinite(roof)) return;
  const by = clamp((H.y + 0.18) * S.s - (q.seat.y + roof), 0, 0.35) * inside;
  if (by > 0.002) { r.root.y -= u(by); r.fk(); }
}


function seated(r: Rig) {
  const f = q.fit;
  if (f) {
    restore(r, f);
    r.root.add(r.rest[0]); r.root.y -= SEATS.drive; r.root.multiplyScalar(f.k / S.s);
    r.root.add(p0.set(u(q.seat.x), u(q.seat.y), u(q.seat.z))).sub(r.rest[0]);
    return r.fk();
  }
  r.read(poses, a.clip('drive')!.start);
  return place(r, u(q.seat.x), u(q.seat.y - SEATS.drive), u(q.seat.z));
}

const perchO = () => (q.afoot ? q.foot.under + 0.42 : Math.max(q.p.x, q.foot.o) + 0.22);
const onTread = (z: number) => clamp(z, q.foot.z0 + 0.08, Math.max(q.foot.z0 + 0.08, q.foot.z1 - 0.08));
const stanceZ = () => Math.max((q.foot.z0 + q.foot.z1) / 2, Math.min(q.seat.z + 0.4, q.foot.z1 - 0.2));
const perchZ = () => (q.afoot ? Math.max(q.p.z1 + 0.08, q.touch.z + 0.55) : stanceZ() + 0.1);
const treadO = () => q.foot.o + 0.1;

function driver(r: Rig) {
  const t = q.t, T = q.T, fight = q.view.struggle, sway = q.view.sway * fight;
  const seat = seated(A), px = u(sd * perchO()), pz = u(perchZ());
  const see = ease(0.05, 0.35, t);
  const hold = q.forced ? ease(T.grab - 0.15, T.hold, t) : 0;
  const pull = hold * (0.1 + 0.07 * sway);
  for (let s = 0; s < 2; s++) { feet[s].copy(seat.at[foot(s)]); soles[s].copy(seat.world[foot(s)]); }
  const wheel = rim.copy(seat.at[hand(far)]);
  seat.root.x += sd * u(pull); seat.root.z += u(pull * 0.3);
  spin(seat, -sd * (0.1 * see + 0.35 * hold));
  torso(seat, 0.1 * hold - 0.05 * see * (1 - hold), -sd * (0.15 * see + 0.25 * hold), sd * (0.2 * hold + 0.12 * sway));
  seat.fk();
  for (let s = 0; s < 2; s++) { seat.reach(thigh(s), feet[s], 0); seat.turnTo(foot(s), soles[s]); }
  watch(seat, px, pz, see);
  if (q.afoot) { look(seat, 0.25 * see); seat.fk(); }
  if (q.forced) {
    reachTo(seat, far, hold, wheel, 1);
    const sh = seat.at[upper(near)];
    tgt.set(px - sh.x, u(q.foot.y + 1.3) - sh.y, pz - sh.z);
    const L = seat.len(upper(near), fore(near)) + seat.len(fore(near), hand(near));
    tgt.setLength(clamp(tgt.length() * 0.55, L * 0.6, L * 0.92) * (1 + 0.1 * sway)).add(sh);
    reachTo(seat, near, hold, tgt, 0.5);
  } else if (!sullen()) handsUp(seat, ease(T.open + 0.05, T.grab, t), 1);
  duck(seat);
  r.copy(seat).fk();
  if (t > T.down) descend(r, t);
  q.hold.copy(r.at[fore(near)]).lerp(r.at[hand(near)], 0.6).multiplyScalar(S.s);
  q.held = true;
}

const f0 = V(), f1 = V(), hip = V(), start = [V(), V()], downs = [V(), V()], onStep = V();

const sullen = () => q.afoot && q.view.plan.angry;

function slideOut(H: Vector3, k: number, tx: number, tz: number, end: number, face: number, lead: number) {
  const edge = q.foot.under, lip = u(sd * (edge - 0.08)), low = H.y - 0.06;
  const shuffle = ease(0, 0.45, k), off = ease(0.45, 0.95, k), fall = clamp((k - 0.55) / 0.45);
  hip.x = mix(mix(H.x, lip, shuffle), tx, off);
  hip.z = mix(H.z, tz, ease(0, 0.5, k));
  hip.y = mix(H.y, low, shuffle) + (end - low) * fall * (0.25 + 0.75 * fall);
  for (let s = 0; s < 2; s++) {
    const d = s === lead ? 0 : 0.08;
    plant(onStep, s, u(sd * (edge + 0.26 + (s === lead ? 0.05 : 0))), low - 0.5 - ankle(), tz, face, 0.14);
    if (k < 0.5) stride(s, start[s], onStep, d, 0.4 + d, k, 0.12);
    else {
      const f = feet[s].lerpVectors(onStep, downs[s], ease(0.5, 0.95, k));
      f.y = Math.max(downs[s].y, mix(onStep.y + hip.y - low, downs[s].y, ease(0.6, 0.92 + d * 0.5, k)));
    }
  }
  return 0.12 * shuffle + 0.25 * bump(0.35, 0.6, 0.75, 1, k) - 0.02 * fall;
}

function overSill(f: Vector3, k: number) {
  const edge = Math.max(q.p.x, q.foot.o), sill = u(q.seat.y - 0.4) + ankle();
  const inside = (1 - ease(edge, edge + 0.25, f.x * S.s * sd)) * k;
  if (f.y < sill) f.y = mix(f.y, sill, inside);
}

function descend(r: Rig, t: number) {
  const T = q.T, k = clamp((t - T.down) / (T.land - T.down)), w = clamp((t - T.land) / (T.done - T.land));
  const H = r.at[HIPS], g = u(q.ground), stepY = u(q.foot.y), top = stand();
  const tx = u(q.touch.x), tz = u(q.touch.z), lx = u(q.land.x), lz = u(q.land.z), lg = u(q.landY);
  const edge = Math.max(q.p.x, q.foot.o), sx0 = u(sd * (edge + 0.22));
  const home = homeYaw(q), face0 = q.forced ? outward(-0.3) : outward(0.1);
  const lead = near, trail = far, yaw0 = facing(r);
  for (let s = 0; s < 2; s++) { start[s].copy(r.at[foot(s)]); plant(downs[s], s, tx, g, tz, face0, 0.15, s === lead ? 0.08 : -0.05); }
  const low = q.forced ? 0.28 : q.afoot ? 0.2 : 0.12;
  if (w <= 0) {
    const yaw = lerpYaw(yaw0, face0, ease(0, q.afoot ? 0.45 : 0.6, k));
    let lean: number, tilt = 0;
    if (q.afoot) lean = slideOut(H, k, tx, tz, g + top - low, face0, lead);
    else if (q.forced) {
      const out = ease(0, 0.9, k), fall = clamp((k - 0.25) / 0.75);
      hip.set(mix(H.x, tx, out), mix(H.y + 0.05, g + top - low, fall * fall), mix(H.z, tz, out));
      lean = 0.45 * Math.sin(Math.PI * k) + 0.25 * k;
      tilt = 0.2 * sd * Math.sin(Math.PI * k);
      stride(lead, start[lead], downs[lead], 0, 0.9, k, 0.1);
      stride(trail, start[trail], downs[trail], 0.1, 1, k, 0.1);
    } else {
      const mid = clamp(stepY + top - 0.18, H.y - 0.3, H.y);
      plant(onStep, lead, u(sd * (q.foot.o - 0.02)), stepY, u(onTread(q.touch.z + 0.1)), face0, 0);
      hip.x = k < 0.5 ? mix(H.x, sx0, ease(0, 0.5, k)) : mix(sx0, tx, ease(0.5, 1, k));
      hip.z = mix(H.z, tz, ease(0, 0.6, k));
      hip.y = k < 0.5 ? mix(H.y, mid, ease(0.1, 0.5, k)) : mix(mid, g + top - low, ease(0.5, 1, k));
      lean = 0.35 * Math.sin(Math.PI * k) + 0.1 * k;
      if (k < 0.6) stride(lead, start[lead], onStep, 0, 0.45, k, 0.1); else stride(lead, onStep, downs[lead], 0.68, 1, k, 0.05);
      stride(trail, start[trail], downs[trail], 0.15, 0.85, k, 0.1);
    }
    for (let s = 0; s < 2; s++) overSill(feet[s], 1 - ease(0.2, 0.45, k));
    upright(B, hip, yaw, lean, 0, tilt);
    legs(B, yaw, yaw);
    if (q.afoot) {
      const brace = bump(0.1, 0.35, 0.5, 0.7, k), fling = bump(0.55, 0.75, 0.85, 1, k);
      for (let s = 0; s < 2; s++) {
        swing(B, s, fling, 0.5, 0.55, 0.4, 0.2, -0.1);
        reachTo(B, s, brace, beside(B, tgt, sx(s) * 0.3, -0.42, -0.08), 0.3);
      }
      if (!sullen()) handsUp(B, Math.max(1 - ease(0, 0.25, k), ease(0.8, 1, k)), 1 - ease(0.3, 0.8, k));
    } else if (q.forced) {
      swing(B, far, 1, 0.9, 0.6, 0.6, 0.2, -0.2);
      swing(B, near, 1, 0.9, 0.5, 0.4, 0.2, 0.2);
    } else {
      handsUp(B, 1, 1 - ease(0.3, 0.8, k));
    }
    duck(B);
    r.blend(B, ease(0, q.forced ? 0.8 : 0.4, k)).fk();
    return;
  }
  place(C.read(poses, a.standing().start), lx, lg, lz, home);
  const rec = q.forced ? a.clip('jack_stumble') : undefined;
  if (rec) {
    const tr = travelOf(rec), len = Math.hypot(tr.x, tr.z) || 1, e = 1 - (1 - w) ** 1.3;
    clipAt(B, rec, e);
    const by = Math.hypot(lx - tx, lz - tz) / len;
    B.root.x += B.at[HIPS].x * (by - 1); B.root.z += B.at[HIPS].z * (by - 1);
    place(B, tx, mix(g, lg, e), tz, toward(lx - tx, lz - tz) - toward(tr.x, tr.z));
    spin(B, wrap(lerpYaw(face0, home, ease(0, 0.8, w)) - facing(B)));
    for (let s = 0; s < 2; s++) { feet[s].copy(B.at[foot(s)]); soles[s].copy(B.world[foot(s)]); }
    const dip = 1 - ease(0, 0.5, w);
    B.root.y -= low * 0.8 * dip;
    torso(B, 0.25 * dip - 0.2 * bump(0.1, 0.35, 0.5, 0.9, w));
    B.fk();
    for (let s = 0; s < 2; s++) { B.reach(thigh(s), feet[s], 0.03); B.turnTo(foot(s), soles[s]); }
    if (w < 0.3) {
      hip.set(tx, g + top - low, tz);
      feet[0].copy(downs[0]); feet[1].copy(downs[1]);
      upright(A, hip, face0, 0.25);
      legs(A, face0, face0);
      swing(A, far, 1, 0.9, 0.6, 0.6, 0.2, -0.2);
      swing(A, near, 1, 0.9, 0.5, 0.4, 0.2, 0.2);
      A.blend(B, ease(0, 0.3, w)); B.copy(A);
    }
    r.copy(B).blend(C, ease(0.65, 1, w)).fk();
    return;
  }
  const gone = (m: number) => (q.forced ? 1 - (1 - m) ** 1.5 : ease(0, 1, m) * 0.6 + m * 0.4);
  const path = (m: number, o: Vector3) => o.set(mix(tx, lx, gone(m)), mix(g, lg, gone(m)), mix(tz, lz, gone(m)));
  const turn = (m: number) => lerpYaw(face0, home, ease(0.05, 0.85, m));
  const yaw = turn(w);
  path(w, hip);
  hip.y += top - low * (1 - ease(0, 0.6, w)) - 0.05 * Math.sin(Math.PI * w);
  const n = 3, span = 0.95 / n;
  for (let s = 0; s < 2; s++) {
    let i = s === trail ? 0 : 1;
    while (i + 2 < n && w >= (i + 2) * span) i += 2;
    const spotAt = (j: number, o: Vector3) => {
      if (j < 0) { o.copy(downs[s]); return face0; }
      const m = j >= n - 2 ? 1 : 0.6;
      path(m, p0); plant(o, s, p0.x, p0.y, p0.z, turn(m), 0.13);
      return turn(m);
    };
    const ya = spotAt(i - 2, f0), yb = spotAt(i, f1);
    ys[s] = lerpYaw(ya, yb, stride(s, f0, f1, i * span, Math.min(0.95, (i + 1.6) * span), w, 0.08));
  }
  const reel = q.forced ? bump(0, 0.2, 0.4, 0.9, w) : 0;
  const lean = q.forced ? 0.25 * (1 - ease(0, 0.3, w)) - 0.25 * reel : 0.1 * (1 - w);
  upright(B, hip, yaw, lean, 0.2 * Math.sin(w * 9) * reel, 0.15 * Math.sin(w * 7) * reel);
  legs(B, ys[0], ys[1]);
  if (q.forced) {
    const off = 1 - ease(0.6, 0.95, w);
    swing(B, far, off, 0.9 - 0.3 * w, 0.6, 0.6, 0.2, -0.2);
    swing(B, near, off, 0.9, 0.5, 0.4, 0.2, 0.2);
  } else if (!sullen()) handsUp(B, 1 - ease(0.3, 1, w), 0);
  r.copy(B).blend(C, ease(0.7, 1, w)).fk();
}

const travels = new WeakMap<Baked, { x: number; z: number }>();
function travelOf(c: Baked) {
  let h = travels.get(c);
  if (!h) { M.read(poses, c.start + c.frames); travels.set(c, (h = { x: M.at[HIPS].x, z: M.at[HIPS].z })); }
  return h;
}


function swung(out: Vector3, open: number) {
  const p = q.p, H = q.leaf.handle, ang = p.side * Math.abs(p.angle) * open, c = Math.cos(ang), n = Math.sin(ang);
  const dx = H.x + sd * 0.06 - p.hx, dz = H.z - p.hz;
  return out.set(u(p.hx + c * dx + n * dz), u(H.y), u(p.hz - n * dx + c * dz));
}

function thief(r: Rig) {
  const t = q.t, T = q.T, F = q.from!, H = q.stance!, fight = q.view.struggle, sway = q.view.sway * fight;
  const g = u(q.ground), stepY = q.afoot ? g : u(q.foot.y), top = stand();
  const x0 = u(F.x), z0 = u(F.z), xo = u(sd * perchO()), zo = u(perchZ()), xw = u(q.post.x), zw = u(q.post.z), xh = u(H.x), zh = u(H.z);
  const toSeat = toward(u(q.seat.x) - xo, u(q.seat.z) - zo);
  const up0 = 0.02, up1 = q.afoot ? 0.34 : 0.44;
  const off0 = q.forced ? T.down + 0.02 : T.grab - (q.afoot ? 0.15 : 0.05), off1 = off0 + (q.afoot ? 0.5 : 0.44);
  const go0 = Math.max(off1, T.free - 0.42), go1 = T.free;
  const waitYaw = toward(u(q.touch.x) - xw, u(q.touch.z) - zw);
  const grab = q.forced ? ease(T.grab - 0.18, T.grab, t) : 0;
  const lean0 = q.forced ? 0.12 + 0.25 * grab - 0.2 * sway : 0.1;
  const back = u(0.06 * sway);
  const dirx = -Math.sin(toSeat), dirz = -Math.cos(toSeat);

  const kU = ease(q.afoot ? up0 : up0 + 0.08, up1, t), kD = ease(off0, off1, t), kG = ease(go0, go1, t);
  let yaw = lerpYaw(F.yaw, toSeat, ease(0, 0.3, t));
  yaw = lerpYaw(yaw, waitYaw, kD);
  yaw = lerpYaw(yaw, H.yaw, kG);
  hip.set(mix(mix(mix(x0, xo - dirx * back, kU), xw, kD), xh, kG), 0, mix(mix(mix(z0, zo - dirz * back, kU), zw, kD), zh, kG));
  const base = q.afoot ? g - 0.04 * Math.sin(Math.PI * kD) : mix(mix(g, stepY - 0.06, ease(up0 + 0.14, up1 + 0.04, t)), g, ease(off0 + 0.1, off1, t));
  hip.y = mix(base + top, u(H.y), kG) - (q.afoot ? 0 : 0.08) * bump(off1 - 0.08, off1, off1 + 0.04, off1 + 0.2, t) - 0.05 * Math.sin(Math.PI * kG);

  const lead = near, trail = far;
  for (let s = 0; s < 2; s++) {
    const onTop = q.afoot ? plant(start[s], s, xo, g, zo, toSeat, 0.13) : plant(start[s], s, u(sd * treadO()), stepY, u(stanceZ() + (s === lead ? -0.12 : 0.12)), toSeat, 0);
    const waited = plant(downs[s], s, xw, g, zw, waitYaw, 0.14), homed = onStep.set(u(H.feet[s].x), u(H.feet[s].y), u(H.feet[s].z));
    const d = s === lead ? 0 : 0.12, foot0 = q.afoot ? toSeat : inward(0.35);
    if (q.afoot && t < off0) ys[s] = lerpYaw(F.yaw, foot0, stride(s, plant(f0, s, x0, g, z0, F.yaw), onTop, up0 + d, up0 + d + 0.22, t, 0.06));
    else if (q.afoot && t < go0) ys[s] = lerpYaw(foot0, waitYaw, stride(s, onTop, waited, off0 + 0.16 - d * 1.33, off1 - d, t, 0.07));
    else if (t < off0) ys[s] = lerpYaw(F.yaw, foot0, stride(s, plant(f0, s, x0, g, z0, F.yaw), onTop, up0 + d, up0 + d + 0.3, t));
    else if (t < go0) ys[s] = lerpYaw(foot0, waitYaw, stride(s, onTop, waited, off0 + 0.08 - d * 0.66, off1 - d * 0.5, t, 0.06));
    else ys[s] = lerpYaw(waitYaw, H.turn[s], stride(s, waited, homed, go0 + d, go0 + d + 0.28, t));
  }
  const tug = q.forced ? bump(T.down, T.down + 0.15, T.down + 0.25, T.land, t) : 0;
  const lean = (q.afoot ? -0.08 * (1 - kG) : lean0 * kU * (1 - kD)) - 0.25 * tug + 0.1 * Math.sin(Math.PI * kG);
  upright(B, hip, yaw, lean, 0.1 * Math.sin(q.view.held * 9) * fight);
  legs(B, ys[0], ys[1], 0.15 * (1 - bump(off0 - 0.1, off0, off1, off1 + 0.15, t)) * (1 - kG));

  if (q.afoot) beckon(t, off0, go0, go1);
  else {
    const opener = q.leaf.handle.z > stanceZ() ? trail : lead;
    const door = bump(0.05, T.open + 0.02, T.open + 0.04, T.wide + 0.05, t), sh = B.at[upper(opener)];
    swung(tgt, 0.2 * ease(T.open, T.wide, t));
    turned(p0, 0, 0, -1, yaw);
    const ahead = (tgt.x - sh.x) * p0.x + (tgt.z - sh.z) * p0.z, push = Math.max(0, 0.3 - ahead);
    tgt.x += p0.x * push; tgt.z += p0.z * push; tgt.y = Math.min(tgt.y, sh.y + 0.1);
    reachTo(B, opener, door, beside(B, p1, sx(opener) * 0.22, -0.3, -0.2).lerp(tgt, door), 0.9);
    if (q.forced && q.held) {
      const on = bump(T.grab - 0.2, T.grab + 0.05, T.down + 0.15, T.down + 0.42, t);
      tgt.set(u(q.hold.x), u(q.hold.y), u(q.hold.z));
      reachTo(B, lead, opener === lead ? on * ease(T.grab - 0.15, T.hold, t) : on, tgt, 1);
      tgt.y -= 0.08; tgt.x -= sd * 0.1;
      reachTo(B, trail, on * ease(T.grab - 0.12, T.hold + 0.02, t), tgt, 1);
    } else if (!q.forced) {
      const wave = ease(off0, off1 + 0.2, t);
      reachTo(B, lead, bump(T.grab - 0.05, T.grab + 0.25, go0 - 0.35, go0, t), beside(B, tgt, sx(lead) * mix(0.15, 0.45, wave), 0.1, -0.42), 0);
    }
  }
  if (q.held) watch(B, u(q.hold.x), u(q.hold.z), bump(0.1, 0.3, go0, go1, t), 1);
  B.fk();
  const w = ease(0, 0.12, t) * (q.back < 0 ? 1 - 0.6 * ease(go0 + 0.15, go1, t) : 0.4 * (1 - ease(0, HANDOVER, q.back)));
  if (w < 1) r.blend(B, w).fk(); else r.copy(B).fk();
}

function beckon(t: number, off0: number, go0: number, go1: number) {
  const T = q.T, sh = B.at[upper(near)], w = bump(0.05, T.open, go0 - 0.3, go0, t);
  swung(tgt, 0.2 * ease(T.open, T.wide, t));
  tgt.y = Math.min(tgt.y, sh.y + 0.4);
  const sweep = 0.5 - 0.5 * Math.cos(clamp((t - off0 - 0.25) / 0.7) * Math.PI * 4), call = ease(off0, off0 + 0.3, t);
  tgt.lerp(beside(B, p0, sx(near) * mix(0.2, 0.48, sweep), mix(0.45, 0.02, sweep), mix(-0.4, -0.25, sweep)), call);
  reachTo(B, near, w, beside(B, p1, sx(near) * 0.22, -0.3, -0.2).lerp(tgt, w), mix(0.9, 0.2, call));
  if (q.held) look(B, -clamp((u(q.hold.y) - B.at[HEAD].y) * 0.6, -0.1, 0.45) * bump(0.1, 0.35, go0, go1, t));
}

function noteStance(r: Rig, k: number) {
  const H = (q.stance ??= { x: 0, y: 0, z: 0, yaw: 0, feet: [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }], turn: [0, 0] });
  const put = (o: { x: number; y: number; z: number }, p: Vector3) => { o.x = p.x * k; o.y = p.y * k; o.z = p.z * k; };
  put(H, r.at[HIPS]); H.yaw = facing(r);
  for (let s = 0; s < 2; s++) { put(H.feet[s], r.at[foot(s)]); H.turn[s] = facing(r, foot(s)); }
}

type Peek = { fit: Seated | null; hold: CabinHold | null };

export function truckPose(fitted: boolean, body: Object3D, an: Animator, joints: ArrayLike<number>, table: Float32Array, out: Float32Array, row: number, turn: number, cabin: Occupant | null, dist: number) {
  const Q = takeover();
  if (!Q || dist > 40) return false;
  const P = Q.ctx.services.player;
  const mine = body === Q.k.c.object;
  if (mine ? !!Q.d.a || Q.d.climb !== Q.k : body !== P.character?.object || !Q.going || Q.left || Q.back >= HANDOVER) return false;
  if (!an.clip('drive')) return false;
  if (!R) [R, A, B, C, M] = rigs(joints, 5);
  q = Q; a = an; poses = table; sd = Q.side; near = sd < 0 ? 0 : 1; far = 1 - near;
  const size = an.size > 0 ? an.size : 1, peek = cabin as unknown as Peek | null;
  if (mine && peek?.fit && peek.hold?.space) { Q.fit = peek.fit; Q.space = peek.hold.space; }
  S.set(Q.v.object, body, size, an.pivot * (1 - size), fitted ? 0 : turn);
  S.take(R.read(out, row));
  let face: string | undefined;
  if (mine) {
    driver(R);
    face = Q.forced ? 'jack_stumble' : sullen() ? 'jack_angry' : 'jack_fear';
    if (alarming()) face = alarmInto(R, body, { j: Q.view, who: 'driver', a: an, poses: table, s: size, t: Q.view.t, seat: Q.seat, land: Q.land, ground: Q.ground, door: Q.p, shoulder: Q.hold, chest: Q.hold }, cabin) ?? face;
  } else {
    Q.from ??= { x: R.at[HIPS].x * size, z: R.at[HIPS].z * size, yaw: facing(R) };
    if (Q.back < 0 || !Q.stance) noteStance(R, size);
    thief(R);
    face = Q.t < Q.T.free ? 'jack_pull' : undefined;
    if (Q.back < 0) noteThief(R, Q.view, size);
  }
  const c = cuesOf(an);
  c.pose = face; c.posed = 0.2;
  S.put(R).write(out, row * W);
  return true;
}
