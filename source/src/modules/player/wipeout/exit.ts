import { Vector3 } from 'three/webgpu';
import { yawForward } from '../../../core/geo.ts';
import { GROUP, groups, RAPIER, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Ragdoll, RagdollGate } from '../../characters/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { GlassShape } from './api.ts';
import { DRAG, skid, throwOut, topAt, type Mover } from './arc.ts';
import type { Throw } from './rules.ts';
import { onPane } from './shards.ts';

const FIXED = groups(GROUP.player, GROUP.static | GROUP.prop), FLOOR = groups(GROUP.player, GROUP.ground | GROUP.static | GROUP.prop);
const RAY = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
const heavy = (c: RAPIER.Collider) => { const b = c.parent(); return !b?.isDynamic() || b.mass() > 15; };

function aim(x: number, y: number, z: number, dx: number, dy: number, dz: number) {
  RAY.origin.x = x; RAY.origin.y = y; RAY.origin.z = z; RAY.dir.x = dx; RAY.dir.y = dy; RAY.dir.z = dz;
  return RAY;
}
function free(ctx: Ctx, x: number, y: number, z: number, dx: number, dy: number, dz: number, far: number, mask = FIXED) {
  if (far < 1e-3) return far;
  return ctx.physics.world.castRay(aim(x, y, z, dx, dy, dz), far, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, mask, undefined, undefined, heavy)?.timeOfImpact ?? far;
}
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

interface Tumble {
  ahead: number; right: number; carry: number; lift: number; roll: number; k: number; sill: number; half: number; shed: number; seed: number;
  link?: { free: boolean; open: boolean; hold(dt: number): void; knock(x: number, y: number, z: number, wx: number, wy: number, wz: number): void };
}

export interface Exit {
  gate: RagdollGate & { tumble: Tumble };
  at: Vector3; u: number;
  dx: number; dz: number; speed: number;
  turn: number; seconds: number;
  brake: number;
  reach: number;
  drag: Map<Vehicle, number>;
  carry: V3;
  shed: number;
  most: number;
  rng: () => number;
}

const motion = (v: Vehicle) => {
  const b = v.body?.isValid() && v.body.isDynamic() ? v.body.linvel() : null, [fx, fz] = yawForward(v.yaw);
  return b ? { x: b.x, z: b.z } : { x: fx * v.speed, z: fz * v.speed };
};
function deckOf(v: Vehicle): Mover['deck'] {
  if (v.kind === 'bus' || v.kind === 'truck' || v.kind === 'firetruck' || v.size.z > 7) return undefined;
  const H = v.size.y, seat = -(v.seat?.z ?? 0), long = v.kind === 'suv' || v.kind === 'van' || v.kind === 'hatchback' || v.kind === 'ambulance';
  return [Math.min(H * 0.62, (v.seat?.y ?? H * 0.35) + 0.45), seat + 0.55, long ? -v.size.z / 2 + 0.3 : seat - 1.25];
}
function moverOf(v: Vehicle, own = false): Mover {
  const m = motion(v), [fx, fz] = yawForward(v.yaw);
  return { x: v.position.x, y: v.position.y, z: v.position.z, fx, fz, hl: v.size.z / 2, hw: v.size.x / 2, top: v.size.y, vx: m.x, vz: m.z, own, deck: deckOf(v) };
}
const solid = (v: Vehicle, y: number) => v.size.x >= 1.2 && v.kind !== 'bike' && v.kind !== 'scooter' && Math.abs(v.position.y - y) < 5;
const loose = (v: Vehicle) => !!v.body?.isValid() && v.body.isDynamic() && v.driver === 'none' && v.size.z <= 7;

export function planExit(ctx: Ctx, car: Vehicle, struck: Vehicle | undefined, shape: GlassShape, seat: Readonly<V3>, how: Throw, side: number, rng: () => number): Exit | null {
  const [a, b, c, d] = shape.corners, low = (a[1] + b[1]) / 2, roof = (c[1] + d[1]) / 2, tall = roof - low;
  const left = (a[0] + d[0]) / 2, right = (b[0] + c[0]) / 2, inset = clamp((right - left) / 2 - 0.01, 0, 0.4);
  const across = clamp(seat.x, left + inset, right - inset), u = clamp((across - left) / (right - left || 1), 0.1, 0.9);
  const deck = low - 0.04, y = low + clamp(tall * 0.5, Math.min(0.2, tall * 0.5), 0.4);
  const fore = -onPane(shape, u, (y - low) / (tall || 1), new Vector3()).z, top = -(c[2] + d[2]) / 2, sill = -(a[2] + b[2]) / 2;
  car.object.updateWorldMatrix(true, false);
  const at = car.object.localToWorld(new Vector3(across, y, -fore)), [fx, fz] = yawForward(car.yaw);
  const room = free(ctx, at.x, at.y, at.z, fx, 0, fz, 8);
  if (free(ctx, at.x, at.y, at.z, 0, 1, 0, 0.9) < 0.9) return null;
  if (room < 0.5) return null;
  const own = motion(car), had = Math.max(0, own.x * fx + own.z * fz);

  const carry = room < 8 && had < 9 ? 0 : had > 10 ? 10 + (had - 10) * 0.6 : had;
  const lost = how.before ? Math.max(0, how.before.x * fx + how.before.z * fz - (carry ? had : 0)) : how.jolt;
  const rolling = clamp(carry / 16, 0, 1);
  const speed = carry > 0 ? clamp(Math.min(how.speed, 4 + lost * 0.25) - carry * 0.12, 6.5, 12) : how.speed;
  const lift = how.lift * (1 - rolling * 0.55);

  const movers: Mover[] = [], drag = new Map<Vehicle, number>(), glass = ctx.services.spareGlass;
  for (const v of ctx.services.vehicles?.near(at.x + fx * 6, at.z + fz * 6, 24) ?? []) if (solid(v, car.position.y)) movers.push(moverOf(v, v === car));
  if (struck && solid(struck, car.position.y) && !movers.some((m) => m.x === struck.position.x && m.z === struck.position.z)) movers.push(moverOf(struck));
  for (const v of [car, struck]) {
    if (!v || !(v === car ? !!v.body?.isDynamic() : loose(v))) continue;
    const m = motion(v);
    drag.set(v, Math.max(DRAG, glass?.holding?.(v) || Math.min(18, Math.hypot(m.x, m.z) / 1.25)));
  }
  const F = throwOut({ x: at.x, y: at.y, z: at.z, ground: car.position.y, fx, fz, carry, speed, lift, skew: how.skew ?? 0, movers, room: (x, y0, z, dx, dy, dz, far) => free(ctx, x, y0, z, dx, dy, dz, far), floor: (x, y0, z) => y0 - free(ctx, x, y0, z, 0, -1, 0, 12, FLOOR), prefer: side }, rng);
  if (!F) return null;
  const sp = Math.hypot(F.vx, F.vz), dx = F.vx / sp, dz = F.vz / sp, w = how.spin * (0.8 + 0.4 * rng());
  const tumble: Tumble = { ahead: F.ahead, right: -F.left, carry, lift: F.vy, roll: w, k: how.k, sill, half: (right - left) / 2, shed: -F.shed, seed: rng() };
  const gate = {
    car, fore, top, side: across, y, deck, roof: roof + 0.02, clear: clamp(Math.max(0.3, sill - fore), -0.2, 0.6), pace: F.ahead,
    vel: { x: F.vx, y: F.vy, z: F.vz }, slow: 0, spin: { x: dz * w, y: 0, z: -dx * w }, tumble,
  };
  return { gate, at, u, dx, dz, speed: sp, turn: F.turn, seconds: F.seconds, reach: F.reach, brake: skid(sp), drag, carry: { x: fx * carry, y: 0, z: fz * carry }, shed: F.shed, most: how.most, rng };
}

export class Escort {
  private ctx: Ctx; private E: Exit; private t = 0;
  private pace = new Map<Vehicle, number>();
  private v = { x: 0, y: 0, z: 0 };
  private was = { x: 0, y: 0, z: 0 };
  private face = { nx: 0, nz: 0, far: 0, car: null as Vehicle | null };
  private quiet = 0; private knocks = 0;
  private lean = new Map<Vehicle, number>();
  private lying = 0;
  constructor(ctx: Ctx, E: Exit) { this.ctx = ctx; this.E = E; }

  private knock(d: Ragdoll, x: number, y: number, z: number, wx = 0, wy = 0, wz = 0) {
    const L = this.E.gate.tumble.link;
    if (L) L.knock(x, y, z, wx, wy, wz); else d.push(x, y, z);
  }

  private look(x: number, y: number, z: number, vx: number, vy: number, vz: number) {
    const ctx = this.ctx, L = this.E.gate.tumble.link, sp = Math.hypot(vx, vz), F = this.face;
    F.nx = F.nz = 0; F.car = null;
    let open = sp > 2;
    if (sp > 0.5) {
      const dx = vx / sp, dz = vz / sp, far = 0.9 + sp * 0.05;
      for (const up of [0, 0.4, -0.2]) {
        const h = ctx.physics.world.castRayAndGetNormal(aim(x, y + up, z, dx, 0, dz), far, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, FIXED, undefined, undefined, heavy);
        if (!h) continue;
        open = false;
        const l = Math.hypot(h.normal.x, h.normal.z);
        if (l > 0.5 && !F.nx && !F.nz) { F.far = h.timeOfImpact; const s = (h.normal.x * dx + h.normal.z * dz > 0 ? -1 : 1) / l; F.nx = h.normal.x * s; F.nz = h.normal.z * s; }
        break;
      }
      if (open && free(ctx, x, y, z, 0, -1, 0, 1, FLOOR) < 0.6) open = false;
      for (const w of ctx.services.vehicles?.near(x, z, 12) ?? []) {
        if (w === this.E.gate.car || !solid(w, y)) continue;
        const m = moverOf(w), rx = vx - m.vx, rz = vz - m.vz;
        for (let i = 0; i <= 2; i++) {
          const top = topAt(m, x + rx * 0.05 * i, z + rz * 0.05 * i, 0.6);
          if (top === -Infinity || y + Math.min(0, vy) * 0.05 * i > top + 0.6) continue;
          open = false;
          if (!F.car && !F.nx && !F.nz) this.meet(m, w, x, z);
          break;
        }
      }
    }
    if (L) L.open = open;
  }

  private meet(m: Mover, w: Vehicle, x: number, z: number) {
    const px = x - m.x, pz = z - m.z, f = px * m.fx + pz * m.fz, s = pz * m.fx - px * m.fz, F = this.face;
    F.car = w; F.far = Math.max(Math.abs(f) - m.hl, Math.abs(s) - m.hw);
    if (Math.abs(f) - m.hl > Math.abs(s) - m.hw) { const k = Math.sign(f) || 1; F.nx = m.fx * k; F.nz = m.fz * k; }
    else { const k = Math.sign(s) || 1; F.nx = -m.fz * k; F.nz = m.fx * k; }
  }

  step(d: Ragdoll, dt: number) {
    this.t += dt; this.quiet -= dt;
    const E = this.E, L = E.gate.tumble.link, c = d.centre, u = d.velocity, F = this.face, was = this.was;
    this.slow(d, dt);
    if (d.settled) return;
    if (L && !L.free) this.look(c.x, c.y, c.z, u.x, u.y, u.z);
    else {
      L?.hold(dt);
      const lost = Math.hypot(was.x - u.x, was.z - u.z);
      if (this.quiet <= 0 && this.knocks < 3 && (F.nx || F.nz) && ((d.hit && d.hit.against !== 'ground') || (lost > 2.5 && F.far < 0.6))) this.struck(d, lost);
      else if (d.hit?.against === 'ground' || (d.hit?.first && d.hit.against === 'car')) {
        const m = d.hit.against === 'car' && F.car ? motion(F.car) : { x: 0, z: 0 }, rx = u.x - m.x, rz = u.z - m.z, sp = Math.hypot(rx, rz);
        if (sp > 5 && this.quiet <= 0) {
          this.quiet = 0.25;
          const cut = clamp(0.12 + Math.max(0, -was.y) * 0.04 + sp * 0.008, 0.15, 0.45), w = Math.min(8, sp * 0.7) / sp;
          this.knock(d, -rx * cut, 0, -rz * cut, rz * w, (E.rng() - 0.5) * 5, -rx * w);
        }
      }
      this.look(c.x, c.y, c.z, u.x, u.y, u.z);
      this.clear(d, dt);
    }
    was.x = u.x; was.y = u.y; was.z = u.z;
  }

  private struck(d: Ragdoll, lost: number) {
    const E = this.E, F = this.face, was = this.was, u = d.velocity, m = F.car ? motion(F.car) : { x: 0, z: 0 };
    const into = -((was.x - m.x) * F.nx + (was.z - m.z) * F.nz), blow = Math.max(into, lost);
    if (blow < 3) return;
    this.quiet = 0.35; this.knocks++;
    const low = F.car && deckOf(F.car);
    if (F.car && low && d.centre.y > F.car.position.y + low[0] - 0.1) {
      const rx = was.x - m.x, rz = was.z - m.z, sp = Math.hypot(rx, rz) || 1, keep = 0.5 + 0.15 * E.rng();
      const gap = clamp(F.car.position.y + F.car.size.y + 0.2 - d.centre.y, 0, 0.8), w = clamp(sp * 0.8, 4, 9) / sp;
      this.knock(d, m.x + rx * keep - u.x, Math.max(0, Math.sqrt(26 * gap) + 0.5 - u.y), m.z + rz * keep - u.z, rz * w, (E.rng() - 0.5) * 6, -rx * w);
      return;
    }
    const tx = -F.nz, tz = F.nx, along = (was.x - m.x) * tx + (was.z - m.z) * tz;
    const [fx, fz] = yawForward(E.gate.car.yaw), mine = (tx * fz - tz * fx) * E.shed;
    const s = Math.abs(along) > 3 && Math.abs(along) > blow * 0.4 ? Math.sign(along) : Math.abs(mine) > 0.3 ? Math.sign(mine) : E.rng() < 0.5 ? -1 : 1;
    const now = ((u.x - m.x) * tx + (u.z - m.z) * tz) * s, off = (u.x - m.x) * F.nx + (u.z - m.z) * F.nz;
    const side = Math.max(0, clamp(blow * 0.35, 2, 4.5) - now) * s, back = Math.max(0, Math.min(1.8, blow * 0.12) - off);
    const up = Math.max(0, clamp(blow * 0.2, 1, 3) - u.y);
    const w = clamp(blow * 0.7, 3, 9);
    this.knock(d, tx * side + F.nx * back, up, tz * side + F.nz * back, -F.nz * w * 0.6 + tz * s * w * 0.6, s * w * 0.6, F.nx * w * 0.6 - tx * s * w * 0.6);
  }

  private slow(d: Ragdoll, dt: number) {
    if (this.t <= 0.05 || this.t > 3) return;
    for (const [w, braking] of this.E.drag) {
      if (!loose(w)) continue;
      const b = w.body!, l = b.linvel(), s = Math.hypot(l.x, l.z);
      if (s < 0.5) continue;
      const gap = ((d.centre.x - w.position.x) * l.x + (d.centre.z - w.position.z) * l.z) / s - w.size.z / 2;
      const near = d.landed && d.centre.y - w.position.y < 0.8 && gap > -1 && gap < 2 + s * 0.6;
      const most = Math.max(0, Math.min(s + 1, this.pace.get(w) ?? s) - (near ? Math.max(braking, 24) : braking) * dt);
      this.pace.set(w, most);
      if (s <= most) continue;
      const k = most / s;
      this.v.x = l.x * k; this.v.y = l.y; this.v.z = l.z * k;
      b.setLinvel(this.v, false);
    }
  }

  private clear(d: Ragdoll, dt: number) {
    const c = d.centre, u = d.velocity, late = this.t > this.E.most - 1.1;
    if (!d.landed && !late) return;
    for (const w of this.ctx.services.vehicles?.near(c.x, c.z, 10) ?? []) {
      if (!solid(w, c.y)) continue;
      const m = moverOf(w), px = c.x - m.x, pz = c.z - m.z, f = px * m.fx + pz * m.fz, s = pz * m.fx - px * m.fz, h = c.y - m.y;
      const inside = Math.abs(f) < m.hl + 0.15 && Math.abs(s) < m.hw + 0.15;
      const resting = inside && d.landed && (this.lean.has(w) || Math.hypot(u.x - m.vx, u.z - m.vz) < 4.5) && (this.lying += dt) > 0.15;
      if (inside && h < m.top + 0.8 && (late || h < 0.5 || resting)) {
        const end = w !== this.E.gate.car && m.hl - Math.abs(f) < m.hw - Math.abs(s) - 0.4;
        let k = this.lean.get(w);
        if (k === undefined) this.lean.set(w, (k = end ? Math.sign(f) || 1 : w === this.E.gate.car ? -this.E.shed : Math.sign(s) || 1));
        const ox = (end ? m.fx : -m.fz) * k, oz = (end ? m.fz : m.fx) * k, has = (u.x - m.vx) * ox + (u.z - m.vz) * oz;
        if (has < 4) { const add = Math.min(4 - has, 30 * dt); d.push(ox * add, 0, oz * add); }
        return;
      }
      const ws = Math.hypot(m.vx, m.vz);
      if (ws < 2 || h > 1) continue;
      const ax = m.vx / ws, az = m.vz / ws, rx = -az, rz = ax;
      const wide = Math.abs(m.hw * (-m.fz * rx + m.fx * rz)) + Math.abs(m.hl * (m.fx * rx + m.fz * rz)) + 0.5;
      const off = px * rx + pz * rz, gap = px * ax + pz * az - (Math.abs(m.hl * (m.fx * ax + m.fz * az)) + Math.abs(m.hw * (-m.fz * ax + m.fx * az)));
      const closing = ws - (u.x * ax + u.z * az);
      if (Math.abs(off) > wide || closing < 1 || gap > 0.6 + closing * 0.35 || gap < -1) continue;
      let k = this.lean.get(w);
      if (k === undefined) this.lean.set(w, (k = off >= 0 ? 1 : -1));
      const has = (u.x * rx + u.z * rz) * k;
      if (has < 4) { const add = Math.min(4 - has, 16 * dt) * k; d.push(rx * add, 0, rz * add); }
      return;
    }
  }
}
