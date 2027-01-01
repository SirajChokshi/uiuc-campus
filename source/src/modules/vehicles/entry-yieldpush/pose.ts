import { Vector3, type Object3D } from 'three/webgpu';
import { SEATS } from '../../characters/anims.ts';
import { depth, restore, type Seated } from '../../characters/cabinfit/fit.ts';
import type { Occupant } from '../../characters/cabinfit/occupant.ts';
import type { CabinHold, CabinSpace } from '../../characters/cabinfit/types.ts';
import { Stage, W, arm, bend, bump, clamp, ease, facing, hipsAt, keys, leg, look, mix, place, rigs, spin, swing, torso, toward, turned, wrap } from '../../characters/climb/jack/stage.ts';
import type { Animator } from '../../characters/motion.ts';
import { CHEST, HEAD, HIPS, NECK, SPINE, clav, foot, sx, type Rig } from '../../characters/rig.ts';
import { noteStood } from '../entry-cover/stood.ts';
import { spot } from '../roadlife/state.ts';
import { STEPS } from './cues.ts';
import { climbing, crewsNow, eased, easingNow, mineNow, staged, sweep, type Ascent, type Crew, type Mine } from './climb.ts';

type Peek = { fit: Seated | null; hold: CabinHold | null };
interface Seen {
  fit: Seated | null; space: CabinSpace | null;
  from: Rig | null; fromK: number;
  last: Rig | null; lastK: number; turned: boolean;
  was?: Rig | null; wasK?: number;
  waitFrom: { x: number; z: number; yaw: number } | null;
  shown?: Rig; shownK?: number;
  mid?: Rig; midK?: number;
}

const S = new Stage();
let R: Rig, A: Rig, B: Rig, C: Rig, D: Rig;
let J: ArrayLike<number>;
const V = () => new Vector3();
const p0 = V(), p1 = V(), p2 = V(), pole = V(), elbow = V(), palm = V();
const feet = [V(), V()], soles = [0, 0];

const keep = (to: Rig | null, r: Rig) => (to ?? rigs(J, 1)[0]).copy(r).fk();
function recall(out: Rig, r: Rig, k: number) {
  out.copy(r); out.root.add(out.rest[0]).multiplyScalar(k / S.s).sub(out.rest[0]);
  return out.fk();
}

function seenBy(m: Ascent, cabin: Occupant | null): Seen {
  const q = (m.seen ??= { fit: null, space: null, from: null, fromK: 1, last: null, lastK: 1, turned: false, waitFrom: null }) as Seen;
  const peek = cabin as unknown as Peek | null;
  if (peek?.fit && peek.hold?.space) { q.fit = peek.fit; q.space = peek.hold.space; }
  return q;
}

function seated(r: Rig, m: Ascent, q: Seen, a: Animator, poses: Float32Array) {
  const s = m.cab.seat, f = q.fit;
  if (f) {
    restore(r, f);
    r.root.add(r.rest[0]); r.root.y -= SEATS.drive; r.root.multiplyScalar(f.k / S.s);
    r.root.add(S.v(p0, s.x, s.y, s.z)).sub(r.rest[0]);
    return r.fk();
  }
  r.read(poses, a.clip('drive')!.start);
  return place(r, S.u(s.x), S.u(s.y - SEATS.drive), S.u(s.z));
}

const standing = (r: Rig, a: Animator, poses: Float32Array, x: number, y: number, z: number, yaw: number) => place(r.read(poses, a.standing().start), S.u(x), S.u(y), S.u(z), yaw);

const TRUNK = [HIPS, SPINE, CHEST, NECK, HEAD, clav(0), clav(1)];
function body(r: Rig, a: Animator, poses: Float32Array, x: number, y: number, z: number, yaw: number, lean: number, twist = 0, tilt = 0) {
  r.read(poses, a.standing().start);
  for (const i of TRUNK) r.local[i].identity();
  hipsAt(r, x, y, z);
  spin(r, yaw);
  bend(r, HIPS, lean * 0.45, 0, tilt * 0.4);
  torso(r, lean * 0.55, twist, tilt * 0.6);
  look(r, -lean * 0.6);
  return r.fk();
}

function stride(out: Vector3, u: number, t0: number, t1: number, a: Vector3, b: Vector3, lift: number) {
  const k = ease(t0, t1, u), rise = b.y - a.y;
  out.lerpVectors(a, b, k);
  if (rise > 0.1) { const h = ease(t0, t0 + (t1 - t0) * 0.75, u); out.y = a.y + rise * h; const g = ease(t0 + (t1 - t0) * 0.2, t1, u); out.x = mix(a.x, b.x, g); out.z = mix(a.z, b.z, g); }
  out.y += Math.sin(Math.PI * k) * lift;
  return k;
}

const start = [V(), V()], g2 = V(), g3 = V();

function ascend(r: Rig, m: Ascent, q: Seen, seat: Rig, a: Animator, poses: Float32Array, u: number, x0: number, z0: number, yaw0: number, outward: boolean) {
  const c = m.cab, sd = c.side, k = S.s;
  const at = (o: Vector3, out: number, y: number, z: number) => o.set((sd * out) / k, y / k, z / k);
  const floor = q.space && Number.isFinite(q.space.floor) ? clamp(m.home.y + q.space.floor, c.seat.y - 0.5, c.seat.y - 0.25) : c.floor;
  let roof = c.roof;
  if (q.space && !q.space.open) { const t = depth(q.space.top, 0, 0); if (Number.isFinite(t)) roof = clamp(m.home.y + t, c.seat.y + 0.8, c.seat.y + 1.3); }
  const ankle = r.rest[foot(0)].y * k, tall = (r.rest[HIPS].y - 0.03) * k;
  const G = m.ground, P = c.panel, so = seat.at[HIPS].x * k * sd, sy = seat.at[HIPS].y * k, sz = seat.at[HIPS].z * k;
  const top = Math.min(floor + tall * 0.92, roof - 0.78);
  const inward = sd * Math.PI / 2, fore = sd < 0 ? 0 : 1, aft = 1 - fore;
  const L = c.line;
  const idle = standing(D, a, poses, x0, G, z0, yaw0);
  for (let s = 0; s < 2; s++) start[s].copy(idle.at[foot(s)]);
  const h0 = idle.at[HIPS].y * k, ho0 = idle.at[HIPS].x * k * sd, hz0 = idle.at[HIPS].z * k;

  let o: number, y: number, z: number, yaw: number, lean: number, hold: number, holdAft: number, sit: number, lookDown = 0, lookTurn = 0;
  const turnTo = (from: number, to: number, w: number) => from + wrap(to - from) * w;

  if (c.high) {
    const rung = G + (floor - G) * 0.45, base = P + 0.45, bz = L + 0.2, dn = !m.up;
    const face = inward * 0.9;
    o = keys(u, [0, ho0, 0.24, base, 0.36, P + 0.4, 0.54, P + 0.28, 0.72, P + 0.02, 0.85, mix(P, so, 0.62), 0.96, so]);
    y = keys(u, [0, h0, 0.24, G + tall * 0.95, 0.34, G + tall * 0.97, 0.54, rung + tall * 0.84, 0.72, top + 0.05, 0.85, top, 0.96, sy]);
    z = keys(u, [0, hz0, 0.24, bz, 0.54, L + 0.1, 0.72, L + 0.1, 0.86, sz - 0.05, 0.96, sz]);
    yaw = mix(turnTo(yaw0, face, ease(0, 0.24, u)), 0, ease(0.68, 0.95, u));
    lean = keys(u, [0, 0, 0.24, 0.12, 0.38, 0.3, 0.56, 0.3, 0.72, 0.6, 0.86, 0.48, 0.96, 0.1]);
    const f = feet[fore], b = feet[aft];
    at(g2, P + 0.1, rung + ankle, L - 0.1);
    at(g3, P - 0.2, floor + ankle, L - 0.2);
    const r0 = dn ? 0.56 : 0.62, r1 = dn ? 0.72 : 0.77;
    if (u < r0) {
      at(p2, base - 0.06, G + ankle, bz - 0.14);
      if (u < 0.22) soles[fore] = turnTo(yaw0, face, stride(f, u, 0.02, 0.17, start[fore], p2, 0.08));
      else { stride(f, u, 0.22, 0.35, p2, g2, 0.08); soles[fore] = face; }
    } else { soles[fore] = face * (1 - 0.6 * stride(f, u, r0, r1, g2, g3, 0.1)); if (u > 0.8) soles[fore] = face * 0.4 * (1 - stride(f, u, 0.8, 0.95, g3, seat.at[foot(fore)], 0.06)); }
    at(g2, base, G + ankle, bz + 0.12);
    at(g3, P - 0.14, floor + ankle, L + 0.18);
    const a0 = dn ? 0.38 : 0.4, a1 = dn ? 0.58 : 0.62;
    if (u < 0.37) soles[aft] = turnTo(yaw0, face, stride(b, u, 0.1, 0.26, start[aft], g2, 0.08));
    else if (u < 0.74) { stride(b, u, a0, a1, g2, g3, 0.06); soles[aft] = face; }
    else soles[aft] = face * (1 - stride(b, u, dn ? 0.74 : 0.75, 0.92, g3, seat.at[foot(aft)], 0.08));
    hold = bump(0.14, 0.28, 0.7, 0.84, u); holdAft = bump(0.18, 0.32, 0.68, 0.8, u);
    sit = ease(0.86, 1, u);
    lookDown = m.up ? -0.12 * bump(0.08, 0.22, 0.4, 0.55, u) : 0.3 * bump(0.2, 0.35, 0.6, 0.75, u);
    if (!m.up) lookTurn = -sd * 0.5 * bump(0.2, 0.35, 0.55, 0.7, u);
  } else if (!outward) {
    const face = inward * 0.62, base = P + 0.42;
    o = keys(u, [0, ho0, 0.24, base, 0.38, P + 0.34, 0.6, P + 0.08, 0.8, mix(P, so, 0.65), 0.95, so]);
    y = keys(u, [0, h0, 0.24, G + tall * 0.95, 0.36, G + tall * 0.98, 0.6, top + 0.06, 0.8, top, 0.95, sy]);
    z = keys(u, [0, hz0, 0.24, L + 0.3, 0.42, L + 0.16, 0.64, L + 0.04, 0.82, sz - 0.02, 0.95, sz]);
    yaw = mix(turnTo(yaw0, face, ease(0, 0.24, u)), 0, ease(0.54, 0.92, u));
    lean = keys(u, [0, 0, 0.24, 0.15, 0.42, 0.35, 0.62, 0.6, 0.82, 0.45, 0.95, 0.1]);
    const f = feet[fore], b = feet[aft];
    at(g2, base - 0.12, G + ankle, L + 0.18);
    at(g3, P - 0.2, floor + ankle, L - 0.12);
    if (u < 0.22) soles[fore] = turnTo(yaw0, face, stride(f, u, 0.02, 0.18, start[fore], g2, 0.08));
    else if (u < 0.66) { stride(f, u, 0.22, 0.38, g2, g3, 0.1); soles[fore] = face; }
    else soles[fore] = face * (1 - stride(f, u, 0.66, 0.9, g3, seat.at[foot(fore)], 0.08));
    at(g2, base + 0.1, G + ankle, L + 0.36);
    if (u < 0.42) soles[aft] = turnTo(yaw0, face, stride(b, u, 0.1, 0.28, start[aft], g2, 0.08));
    else soles[aft] = face * (1 - stride(b, u, 0.44, 0.86, g2, seat.at[foot(aft)], 0.14));
    hold = bump(0.16, 0.32, 0.6, 0.78, u); holdAft = 0.8 * bump(0.24, 0.38, 0.5, 0.64, u);
    sit = ease(0.82, 1, u);
  } else {
    const away = -inward * 0.8, base = P + 0.42;
    o = keys(u, [0, ho0, 0.22, base, 0.42, P + 0.22, 0.62, P - 0.06, 0.8, mix(P, so, 0.6), 0.95, so]);
    y = keys(u, [0, h0, 0.22, G + tall * 0.9, 0.4, G + tall, 0.62, top, 0.8, top - 0.04, 0.95, sy]);
    z = keys(u, [0, hz0, 0.22, L + 0.24, 0.44, L + 0.12, 0.66, L + 0.02, 0.82, sz - 0.02, 0.95, sz]);
    yaw = mix(turnTo(yaw0, away, ease(0, 0.22, u)), 0, ease(0.56, 0.92, u));
    lean = keys(u, [0, 0, 0.22, 0.25, 0.44, 0.3, 0.64, 0.55, 0.82, 0.4, 0.95, 0.1]);
    const f = feet[fore], b = feet[aft];
    at(g2, base + 0.12, G + ankle, L + 0.14);
    if (u < 0.32) soles[fore] = turnTo(yaw0, away, stride(f, u, 0.06, 0.22, start[fore], g2, 0.08));
    else soles[fore] = away * (1 - stride(f, u, 0.4, 0.82, g2, seat.at[foot(fore)], 0.14));
    at(g2, base - 0.04, G + ankle, L + 0.36);
    at(g3, P - 0.16, floor + ankle, L + 0.02);
    if (u < 0.18) soles[aft] = turnTo(yaw0, away, stride(b, u, 0, 0.16, start[aft], g2, 0.08));
    else if (u < 0.61) { stride(b, u, 0.22, 0.46, g2, g3, 0.1); soles[aft] = away; }
    else soles[aft] = away * (1 - stride(b, u, 0.61, 0.86, g3, seat.at[foot(aft)], 0.08));
    hold = 0; holdAft = bump(0.34, 0.5, 0.68, 0.82, u);
    sit = ease(0.82, 1, u);
    lookDown = 0.25 * bump(0.22, 0.38, 0.66, 0.8, u);
  }

  at(p0, o, y, z);
  body(r, a, poses, p0.x, p0.y, p0.z, yaw, lean, 0, 0);
  if (lookDown || lookTurn) { look(r, lookDown, lookTurn); r.fk(); }
  for (let s = 0; s < 2; s++) {
    turned(pole, sx(s) * 0.25, 0.15, -1, turnTo(yaw, soles[s], 0.5));
    leg(r, s, feet[s], soles[s], 0, pole);
    swing(r, s, 1, 0.25 + lean * 0.6, 0.12, 0.5, 0.15, 0.3);
  }
  const rail = c.high ? Math.min(roof - 0.35, Math.max(floor + 0.5, Math.min(floor + 0.95, y + 0.7))) : Math.min(roof - 0.35, Math.max(floor + 0.6, Math.min(floor + 0.8, y + 0.5)));
  if (hold > 0) {
    at(p1, P - 0.12, rail, Math.max(c.z0 + 0.08, L - 0.36));
    turned(elbow, sx(fore) * 0.6, -1, 0.2, yaw);
    arm(r, fore, hold, p1, elbow, 0.9, palm.set(-sd, 0, 0));
  }
  if (holdAft > 0) {
    at(p1, P - 0.04, rail, Math.min(c.z1 - 0.04, L + 0.42));
    turned(elbow, sx(aft) * 0.6, -1, 0.2, yaw);
    arm(r, aft, holdAft, p1, elbow, 0.9, palm.set(-sd, 0, 0));
  }
  r.fk();
  if (sit > 0) r.blend(seat, sit).fk();
  return r;
}

function walk(r: Rig, m: Ascent, a: Animator, poses: Float32Array, w: number, ax: number, az: number, ayaw: number, bx: number, bz: number, byaw: number, steps = 2) {
  const k = S.s, G = m.ground, ankle = r.rest[foot(0)].y, tall = r.rest[HIPS].y - 0.03;
  const e = w * 0.5 + 0.5 * ease(0, 1, w), x = mix(ax, bx, e), z = mix(az, bz, e);
  const yaw = ayaw + wrap(byaw - ayaw) * ease(0, 0.8, w);
  const moving = bump(0, 0.2, 0.8, 1, w);
  const lead = (bx - ax) * Math.cos(ayaw) - (bz - az) * Math.sin(ayaw) > 0 ? 1 : 0;
  body(r, a, poses, x / k, G / k + tall - 0.05 * moving + 0.015 * Math.sin(w * steps * Math.PI * 2) * moving, z / k, yaw, 0.12 * moving);
  for (let s = 0; s < 2; s++) {
    const i = s === lead ? 0 : 1, n = steps, span = 1 / n;
    let t = 0, lift = 0, prev = 0;
    for (let j = i; j < n; j += 2) {
      const to = j >= n - 2 ? 1 : Math.min(1, (j + 1.5) / n), q = ease(j * span, (j + 1) * span, w);
      if (q <= 0) break;
      t = mix(prev, to, q); lift = Math.sin(Math.PI * q) * 0.09; prev = to;
    }
    const fy = ayaw + wrap(byaw - ayaw) * ease(0, 0.8, t);
    turned(feet[s], sx(s) * 0.12, 0, 0, fy);
    feet[s].x += mix(ax, bx, t) / k; feet[s].z += mix(az, bz, t) / k; feet[s].y = G / k + ankle + lift;
    leg(r, s, feet[s], fy);
    swing(r, s, 1, 0.1 + 0.3 * moving * Math.sin(w * n * Math.PI + s * Math.PI), 0.1, 0.35, 0.15, 0.3);
  }
  return r.fk();
}

function cross(r: Rig, by: number, all: number, tilt: number) {
  if (!by) return;
  const mid = Math.sin(Math.PI * clamp(Math.abs(by) / (all || 1)));
  r.root.x += by / S.s; r.root.y += 0.08 * mid;
  torso(r, 0.3 * mid, 0, tilt * mid);
  r.fk();
}

function poseCrew(c: Crew, q: Seen, a: Animator, poses: Float32Array) {
  const seat = seated(A, c, q, a, poses), sd = c.cab.side;
  if (!c.first) {
    const by = c.home.x - c.cab.seat.x, u = by ? clamp(c.u / STEPS) : c.u;
    ascend(B, c, q, seat, a, poses, u, c.stand.x, c.stand.z, 0, !c.up && !c.cab.high);
    if (by) cross(B, by * ease(0.7, 0.98, c.u), Math.abs(by), -sd * 0.15);
    const w = ease(0, 0.1, u);
    if (w < 1) B.copy(standing(C, a, poses, c.stand.x, c.ground, c.stand.z, 0).blend(B, w)).fk();
    return R.copy(B).fk();
  }
  const landYaw = c.cab.high ? sd * 0.9 : -sd * 0.9;
  if (c.off <= 0) {
    const by = c.home.x - c.cab.seat.x;
    ascend(B, c, q, seat, a, poses, by ? clamp(c.u / STEPS) : c.u, c.land.x, c.land.z, landYaw, !c.cab.high);
    if (by) cross(B, by * (0.4 * clamp((c.u - 0.7) / 0.3) + 0.6 * ease(0.7, 1, c.u)), Math.abs(by), -sd * 0.15);
    return R.copy(B).fk();
  }
  walk(B, c, a, poses, c.off, c.land.x, c.land.z, landYaw, c.stand.x, c.stand.z, c.yaw, 4);
  if (c.off < 0.25) { ascend(C, c, q, seat, a, poses, 0, c.land.x, c.land.z, landYaw, !c.cab.high); B.copy(C.blend(B, ease(0, 0.25, c.off))).fk(); }
  const end = ease(0.7, 1, c.off), e = c.off * 0.5 + 0.5 * ease(0, 1, c.off);
  if (end > 0) B.blend(standing(C, a, poses, mix(c.land.x, c.stand.x, e), c.ground, mix(c.land.z, c.stand.z, e), c.yaw), end).fk();
  return R.copy(B).fk();
}

function poseMine(m: Mine, q: Seen, a: Animator, poses: Float32Array) {
  const k = S.s, sd = m.cab.side, far = !!m.way;
  if (m.s.phase === 'walk') {
    if (m.s.progress > -0.3) { q.from = keep(q.from, R); q.fromK = k; }
    return false;
  }
  if (m.s.phase !== 'clip') { if (!q.last || m.up) return false; recall(R, q.last, q.lastK); return true; }
  if (m.prior && !q.from) {
    const o = m.prior as Seen, r = o.shown ?? o.last;
    if (r) { q.from = keep(null, r); q.fromK = o.shown ? o.shownK! : o.lastK; }
    m.prior = undefined;
  }
  if (m.up && !q.from && !q.turned && m.u < 0.1) { q.from = keep(q.from, R); q.fromK = k; }
  const seat = seated(A, m, q, a, poses);
  let u = m.u, across = m.across;
  if (far && !m.up) {
    across = (m.home.x - m.cab.seat.x) * ease(0.7, 0.98, u);
    u = clamp(u / STEPS);
  }
  let x0 = m.stand.x, z0 = m.stand.z, yaw0 = 0;
  if (m.wait) {
    if (!q.waitFrom) { const f = q.from ? recall(C, q.from, q.fromK) : R; q.waitFrom = { x: f.at[HIPS].x * k, z: f.at[HIPS].z * k, yaw: facing(f) }; }
    const f = q.waitFrom, look0 = toward(sd * m.cab.panel - m.wait.x, m.cab.line - m.wait.z);
    x0 = m.wait.x; z0 = m.wait.z; yaw0 = look0;
    const w = clamp(m.waited / 0.4);
    if (u <= 0) {
      walk(B, m, a, poses, w, f.x, f.z, f.yaw, x0, z0, yaw0, 2);
      if (q.from && w < 0.4) B.copy(recall(C, q.from, q.fromK).blend(B, ease(0, 0.4, w))).fk();
      const rest = ease(0.7, 1, w);
      if (rest > 0) { ascend(C, m, q, seat, a, poses, 0, x0, z0, yaw0, false); B.blend(C, rest).fk(); }
      return done(q, m, B);
    }
  }
  ascend(B, m, q, seat, a, poses, u, x0, z0, yaw0, !m.up && !m.cab.high);
  if (!m.wait) {
    const w = ease(0, 0.12, u);
    if (w < 1) {
      if (m.up && q.from) recall(C, q.from, q.fromK); else standing(C, a, poses, x0, m.ground, z0, 0);
      B.copy(C.blend(B, w)).fk();
    }
  }
  if (across) cross(B, across, Math.abs(m.home.x - m.cab.seat.x), -sd * 0.15);
  return done(q, m, B);
}

function note(m: Mine, r: Rig) {
  const d = (m.drawn = { x: r.at[HIPS].x * S.s, z: r.at[HIPS].z * S.s, yaw: facing(r) });
  noteStood(m.cab.v, { ...spot(m.cab.v, d.x, m.ground, d.z), yaw: m.cab.v.yaw + d.yaw }, m.ctx.time);
}

function done(q: Seen, m: Mine, r: Rig) {
  if (q.turned) {
    const w = ease(0, 0.25, m.age);
    if (w < 1 && q.last) { r.copy(recall(C, q.last, q.lastK).blend(r, w)).fk(); q.mid = keep(q.mid ?? null, r); q.midK = S.s; R.copy(r).fk(); return true; }
    q.turned = false; q.mid = undefined;
  }
  q.last = keep(q.last, r); q.lastK = S.s;
  R.copy(r).fk();
  return true;
}

export function cabPose(fitted: boolean, b: Object3D, a: Animator, joints: ArrayLike<number>, poses: Float32Array, out: Float32Array, row: number, turn: number, cabin: Occupant | null, dist: number) {
  if (!climbing()) return fitted;
  sweep();
  const m = mineNow(), e = easingNow();
  if (e) {
    const w = 1 - ease(0, 0.25, e.m.ctx.time - e.at), q = e.m.seen as Seen;
    if (w <= 0 || !q.last || !e.m.cab.v.alive || e.m.ctx.services.player?.vehicle) eased();
    else if (b === e.m.body) {
      const size = a.size > 0 ? a.size : 1;
      S.set(e.m.cab.v.object, b, size, a.pivot * (1 - size), fitted ? 0 : turn);
      S.take(R.read(out, row));
      recall(C, q.last, q.lastK);
      const go = 1 - w;
      C.root.x += (R.at[HIPS].x - C.at[HIPS].x) * go; C.root.z += (R.at[HIPS].z - C.at[HIPS].z) * go;
      R.blend(C, w).fk(); note(e.m, R);
      q.shown = keep(q.shown ?? null, R); q.shownK = S.s;
      S.put(R).write(out, row * W);
      return true;
    }
  }
  let who: Ascent | null = m && m.body === b ? m : null;
  if (!who) for (const c of crewsNow()) if (c.body === b && !c.d.a && c.d.climb === c.k && !staged(c)) { who = c; break; }
  if (!who || dist > 40 || !who.cab.v.alive) return fitted;
  if (!R) { J = joints; [R, A, B, C, D] = rigs(joints, 5); }
  const size = a.size > 0 ? a.size : 1;
  S.set(who.cab.v.object, b, size, a.pivot * (1 - size), fitted ? 0 : turn);
  S.take(R.read(out, row));
  const q = seenBy(who, cabin);
  if (who === m && m.again) {
    m.again = false; q.turned = !!q.last; q.from = null;
    if (q.mid) { q.last = keep(q.last, q.mid); q.lastK = q.midK!; q.mid = undefined; }
  }
  if (who === m) { if (!poseMine(m, q, a, poses)) return fitted; if (m.u < 0.1) note(m, R); }
  else poseCrew(who as Crew, q, a, poses);
  S.put(R).write(out, row * W);
  return true;
}
