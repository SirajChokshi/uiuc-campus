import { Matrix4, Quaternion, Vector3 } from 'three';
import { GROUP, type Physics } from '../../../../core/physics.ts';
import type { Car } from '../../vehicle.ts';
import type { Cut } from './cut.ts';

export interface Moving {
  cut: Cut; car: Car;
  by: Car | null;
  at: Vector3; vel: Vector3; turn: Quaternion; spin: Vector3;
  ground: number; gx: number; gz: number;
  age: number; still: boolean; calm: number; down: boolean;
  up: Vector3; oneWay: boolean;
  bounce: number; drag: number; reach: number;
  outX: number; outZ: number;
}

const m4 = new Matrix4(), dq = new Quaternion(), r = new Vector3(), u = new Vector3(), w = new Vector3(), o = new Vector3(), dir = new Vector3();
const UP = new Vector3(0, 1, 0), DOWN = { x: 0, y: -1, z: 0 };
const STEP = 1 / 60;

export function groundAt(ph: Physics | undefined, x: number, y: number, z: number, or: number) {
  const g = ph?.raycast(o.set(x, y, z), DOWN, 4, GROUP.ground | GROUP.static);
  return g ? g.point.y : or;
}

export function drop(q: Moving) {
  const e = m4.makeRotationFromQuaternion(q.turn).elements, h = q.cut.hull;
  let low = 0;
  for (let i = 0; i < h.length; i += 3) { const y = e[1] * h[i] + e[5] * h[i + 1] + e[9] * h[i + 2]; if (y < low) low = y; }
  return -low;
}

export function advance(q: Moving, dt: number, ph: Physics | undefined) {
  const n = Math.max(1, Math.ceil(dt / STEP - 0.01)), h = Math.min(dt, 0.1) / n;
  for (let i = 0; i < n && !q.still; i++) step(q, h, ph);
}

function step(q: Moving, dt: number, ph: Physics | undefined) {
  const { at, vel, spin } = q;
  vel.y -= 9.8 * dt;
  const sp = Math.hypot(vel.x, vel.z);
  if (sp > 0.5 && ph) {
    dir.set(vel.x / sp, 0, vel.z / sp);
    const look = sp * dt + q.reach * 0.5;
    const hit = ph.raycast(o.set(at.x, Math.max(at.y, q.ground + 0.3), at.z), dir, look, GROUP.static);
    if (hit && hit.dist > 0 && Math.abs(hit.normal?.y ?? 0) < 0.6) {
      let nx = hit.normal?.x ?? -dir.x, nz = hit.normal?.z ?? -dir.z;
      const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
      const into = vel.x * nx + vel.z * nz;
      if (into < 0) { vel.x -= (1 + q.bounce) * into * nx; vel.z -= (1 + q.bounce) * into * nz; spin.y += into; }
    }
  }
  at.addScaledVector(vel, dt);
  const s = spin.length();
  if (s > 1e-4) q.turn.premultiply(dq.setFromAxisAngle(w.copy(spin).divideScalar(s), s * dt)).normalize();

  if ((at.x - q.gx) ** 2 + (at.z - q.gz) ** 2 > 0.5) {
    q.gx = at.x; q.gz = at.z;
    const g = groundAt(ph, at.x, Math.max(at.y, q.ground) + 0.6, at.z, q.ground);
    if (g - q.ground < 0.5) q.ground = g;
  }
  if (q.age < 1.5) escape(q, dt);

  const e = m4.makeRotationFromQuaternion(q.turn).elements, H = q.cut.hull;
  let low = Infinity, k = 0;
  for (let i = 0; i < H.length; i += 3) { const y = e[1] * H[i] + e[5] * H[i + 1] + e[9] * H[i + 2]; if (y < low) { low = y; k = i; } }
  const gap = at.y + low - q.ground;
  if (gap > 0.01) { q.down = false; q.calm = 0; return; }
  if (gap < 0) at.y -= gap;
  q.down = true;
  r.set(H[k], H[k + 1], H[k + 2]).applyQuaternion(q.turn);
  u.crossVectors(spin, r).add(vel);
  if (u.y < -1.2) {
    const inv = 1 / Math.max(0.02, (q.reach * q.reach) / 2.5), arm = r.x * r.x + r.z * r.z;
    const j = (-(1 + q.bounce) * u.y) / (1 + arm * inv);
    vel.y += j;
    spin.x -= r.z * j * inv * 0.7; spin.z += r.x * j * inv * 0.7;
    const keep = 0.72;
    vel.x *= keep; vel.z *= keep; spin.multiplyScalar(0.75);
    const lim = spin.length();
    if (lim > 16) spin.multiplyScalar(16 / lim);
    return;
  }
  if (vel.y < 0) vel.y = 0;
  const v = Math.hypot(vel.x, vel.z), f = v > 0 ? Math.max(0, v - q.drag * 9.8 * dt) / v : 0;
  vel.x *= f; vel.z *= f;
  const damp = Math.exp(-5 * dt);
  spin.x *= damp; spin.z *= damp; spin.y *= Math.exp(-3.5 * dt);

  u.copy(q.up).applyQuaternion(q.turn);
  const way = q.oneWay || u.y > -0.15 ? 1 : -1;
  w.set(0, way, 0);
  const off = u.angleTo(w);
  if (off > 1e-3) {
    r.crossVectors(u, w);
    if (r.lengthSq() < 1e-6) r.set(1, 0, 0);
    const rate = (2.5 + 5 * Math.min(1, q.age)) * Math.min(1, 0.3 + off);
    q.turn.premultiply(dq.setFromAxisAngle(r.normalize(), Math.min(off, rate * dt)));
  }
  if (v < 0.15 && off < 0.03 && Math.abs(spin.y) < 0.3) {
    if ((q.calm += dt) > 0.15 && !under(q)) { q.still = true; vel.set(0, 0, 0); spin.set(0, 0, 0); at.y = q.ground + drop(q); }
  } else q.calm = 0;
}

const rel = { along: 0, across: 0, fx: 0, fz: 0 };
function relate(q: Moving, c: Car) {
  const dx = q.at.x - c.position.x, dz = q.at.z - c.position.z;
  rel.fx = -Math.sin(c.yaw); rel.fz = -Math.cos(c.yaw);
  rel.along = dx * rel.fx + dz * rel.fz; rel.across = dz * rel.fx - dx * rel.fz;
  return rel;
}

function under(q: Moving) {
  if (q.age > 3) return false;
  for (let i = 0; i < 2; i++) {
    const c = i ? q.by : q.car;
    if (!c || c.alive === false) continue;
    const R = relate(q, c);
    if (Math.abs(R.along) < c.spec.l / 2 && Math.abs(R.across) < c.spec.w / 2) return true;
  }
  return false;
}

function escape(q: Moving, dt: number) {
  for (let i = 0; i < 2; i++) {
    const c = i ? q.by : q.car;
    if (!c) continue;
    const R = relate(q, c), hw = c.spec.w / 2 + 0.15, hl = c.spec.l / 2 + 0.1;
    if (Math.abs(R.across) > hw || Math.abs(R.along) > hl || q.at.y - c.position.y > c.spec.h * 0.75) continue;
    const push = 7 * dt, along = q.vel.x * q.outX + q.vel.z * q.outZ;
    if (along < 2.2) { q.vel.x += q.outX * push; q.vel.z += q.outZ * push; }
    return;
  }
}

export const cv = { x: 0, z: 0 };
export function velocityOf(c: Car) {
  if (c.body && !c.kinematic && c.body.isValid?.() !== false) { const l = c.body.linvel(); cv.x = l.x; cv.z = l.z; }
  else { const s = c.speed || 0; cv.x = -Math.sin(c.yaw) * s; cv.z = -Math.cos(c.yaw) * s; }
  return cv;
}

export function knock(q: Moving, cars: readonly Car[]) {
  if (q.at.y - q.ground > 1) return false;
  for (let i = 0; i < cars.length; i++) {
    const c = cars[i], sp = c.speed;
    if (sp < 1 && sp > -1) continue;
    const dx = q.at.x - c.position.x, dz = q.at.z - c.position.z, far = c.spec.l / 2 + q.reach + 0.5;
    if (dx > far || dx < -far || dz > far || dz < -far || c.spec.two || Math.abs(c.position.y - q.ground) > 1.5) continue;
    if (q.age < 1.2 && (c === q.car || c === q.by)) continue;
    const R = relate(q, c), pad = q.reach * 0.6;
    if (Math.abs(R.along) > c.spec.l / 2 + pad || Math.abs(R.across) > c.spec.w / 2 + pad) continue;
    const way = sp < 0 ? -1 : 1;
    if (R.along * way < -c.spec.l * 0.1) continue;
    const side = R.across < 0 ? -1 : 1, hit = Math.min(16, Math.abs(sp));
    const edge = Math.min(1, Math.abs(R.across) / (c.spec.w / 2));
    const ahead = hit * (1.05 - 0.45 * edge), aside = hit * (0.25 + 0.4 * edge);
    const vx = R.fx * way * ahead - R.fz * side * aside, vz = R.fz * way * ahead + R.fx * side * aside;
    if ((q.vel.x - vx) * R.fx * way + (q.vel.z - vz) * R.fz * way > -0.5) continue;
    q.vel.set(vx, Math.min(3.2, 0.5 + hit * 0.2), vz);
    q.at.y += 0.02;
    const l = Math.hypot(vx, vz) || 1, roll = Math.min(9, hit * 0.7) * (q.reach < 0.3 ? 1.4 : 0.6);
    q.spin.set((vz / l) * roll, side * way * (2 + hit * 0.5), (-vx / l) * roll);
    q.still = false; q.calm = 0; q.down = false;
    return true;
  }
  return false;
}
