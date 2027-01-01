import type { MakeWay } from '../../../core/peaceful-vehicles.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../api.ts';
import { mayHarm } from './block.ts';
import { asides, passes, Wards, type Ward } from './people.ts';

interface V3 { x: number; y: number; z: number }
interface Car {
  alive: boolean; kinematic: boolean; driver: string; yaw: number; yawRate: number; speed: number; position: V3; size: V3;
  cur: V3; curQ: { x: number; y: number; z: number; w: number };
  spec: { w: number; h: number; l: number; brake: number; two?: boolean; joint?: number };
  ctl: { throttle: number; steer: number; brake: number };
  body: { linvel(): V3; angvel(): V3; setLinvel(v: V3, wake: boolean): void; setAngvel(v: V3, wake: boolean): void; translation(): V3; rotation(): { x: number; y: number; z: number; w: number }; isValid(): boolean } | null;
  chassis: { preVel: V3; speed?: number; state?: { airborne?: boolean } } | null;
  trailer?: { bend: number; joint: { z: number } } | null;
  snap?: boolean;
}
export interface Step { x: number; y: number; z: number; yaw: number; speed: number }
interface Nav { sameLevel?(a: number[], b: number[]): boolean }

const AHEAD = 0.9, SIDE = 0.12;
const ASK = 0.6;
const FAR = 120;
const JUMP = 8;

export const guardStats = { steps: 0, braked: 0, held: 0, railed: 0, falling: 0, asked: 0, ms: 0, worst: 0, people: 0 };

const near: Ward[] = [], vel = { x: 0, y: 0, z: 0 }, spin = { x: 0, y: 0, z: 0 };
const A = [0, 0, 0], B = [0, 0, 0];
const hit = { t: 0, nx: 0, nz: 0 };

export function sameLevel(ctx: { services: object }, x: number, y: number, z: number, h: number, w: Ward, grade = 0) {
  const dy = w.y - y;
  if (Math.abs(dy) < 0.8) return true;
  const run = Math.hypot(w.x - x, w.z - z), off = dy - grade * run;
  if (Math.abs(off) < 0.8) return true;
  if (off > h + 0.6 + run * 0.08 || off < -(w.h + 0.6) - run * 0.08) return false;
  const nav = (ctx.services as { nav3d?: Nav }).nav3d;
  if (nav?.sameLevel) {
    A[0] = x; A[1] = y; A[2] = z; B[0] = w.x; B[1] = w.y; B[2] = w.z;
    return nav.sameLevel(A, B);
  }
  return off < Math.max(1.6, h) + run * 0.03 && off > -1.8 - run * 0.03;
}

function enter(px: number, pz: number, mx: number, mz: number, hw: number, hl: number) {
  let t0 = 0, t1 = Infinity, axis = 0;
  if (Math.abs(mx) < 1e-6) { if (Math.abs(px) > hw) return false; } else {
    let a = (-hw - px) / mx, b = (hw - px) / mx;
    if (a > b) { const c = a; a = b; b = c; }
    if (a > t0) { t0 = a; axis = 1; }
    if (b < t1) t1 = b;
  }
  if (Math.abs(mz) < 1e-6) { if (Math.abs(pz) > hl) return false; } else {
    let a = (-hl - pz) / mz, b = (hl - pz) / mz;
    if (a > b) { const c = a; a = b; b = c; }
    if (a > t0) { t0 = a; axis = 2; }
    if (b < t1) t1 = b;
  }
  if (t0 > t1) return false;
  hit.t = t0;
  hit.nx = axis === 1 ? -Math.sign(mx) : 0;
  hit.nz = axis === 2 ? -Math.sign(mz) : 0;
  return true;
}

const tows: ((v: Vehicle, out: { x: number; z: number; yaw: number; hw: number; hl: number }) => boolean)[] = [];
const tow = { x: 0, z: 0, yaw: 0, hw: 0, hl: 0 };
export function extendTow(f: (v: Vehicle, out: typeof tow) => boolean) {
  tows.push(f);
  return () => { const i = tows.indexOf(f); if (i >= 0) tows.splice(i, 1); };
}

export class Guard {
  readonly wards = new Wards();
  private ctx: Ctx;
  private at = -1;
  private held = new WeakMap<object, number>();
  private kept = new WeakMap<object, { t: number; pace: number; lx: number; lz: number; path: Step[]; back?: boolean; ox: number; oz: number }>();
  private f = 0;
  private bend = 0;
  private waits = new WeakMap<object, { t: number; since: number; asked: number }>();

  constructor(ctx: Ctx) { this.ctx = ctx; }

  frame() {
    const t = this.ctx.time;
    if (t === this.at) return;
    this.at = t;
    const t0 = performance.now(), p = this.ctx.services.player?.position;
    asides.step?.(t);
    if (p) this.wards.gather(this.ctx, p.x, p.z);
    guardStats.people = this.wards.n;
    guardStats.ms = guardStats.ms * 0.95 + (this.f + performance.now() - t0) * 0.05;
    guardStats.worst = Math.max(guardStats.worst * 0.99, this.f);
    this.f = 0;
  }

  private walksIn(c: Car, x: number, z: number) {
    const hw = c.spec.w / 2, hl = c.spec.l / 2, r = hl + 2, list = this.wards.find(x - r, z - r, x + r, z + r, near);
    const fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw);
    for (let i = 0; i < list.length; i++) {
      const w = list[i];
      if (w.kind !== 'mission' || w.boards || w.vx * w.vx + w.vz * w.vz < 0.1 || passes(c as unknown as Vehicle, w)) continue;
      const ox = w.x + w.vx * 0.4 - x, oz = w.z + w.vz * 0.4 - z;
      if (Math.abs(ox * fx + oz * fz) < hl + w.r + 0.2 && Math.abs(oz * fx - ox * fz) < hw + w.r + 0.2) return true;
    }
    return false;
  }

  private wait(c: Car, x: number, y: number, z: number, fx: number, fz: number, ux: number, uz: number) {
    const t = this.ctx.time;
    let k = this.waits.get(c);
    if (!k) this.waits.set(c, (k = { t, since: t, asked: -9 }));
    if (t - k.t > 0.4) k.since = t;
    if (t - k.since < ASK && this.walksIn(c, x, z)) k.since = t - ASK;
    k.t = t;
    if (t - k.since < ASK || t - k.asked < 0.5) return;
    k.asked = t;
    const S = this.ctx.services as unknown as { pedestrians?: { makeWay?: MakeWay }; vehicles?: { near(x: number, z: number, r: number): Vehicle[] } };
    const ask = S.pedestrians?.makeWay;
    if (!ask) return;
    const hw = c.spec.w / 2, hl = c.spec.l / 2, r = hl + 8;
    const list = this.wards.find(x - r, z - r, x + r, z + r, near);
    let n = 0;
    asides.by = c; asides.ux = ux; asides.uz = uz;
    for (let i = 0; i < list.length && n < 8; i++) {
      const w = list[i];
      if (w.kind !== 'pedestrian' && w.kind !== 'actor' && w.kind !== 'mission' && w.kind !== 'character') continue;
      if (w.boards || passes(c as unknown as Vehicle, w)) continue;
      const ox = w.x - x, oz = w.z - z, ahead = ox * ux + oz * uz, lat = oz * ux - ox * uz;
      const el = Math.abs(fx * ux + fz * uz) * hl + Math.abs(fx * uz - fz * ux) * hw, ew = Math.abs(fx * ux + fz * uz) * hw + Math.abs(fx * uz - fz * ux) * hl;
      if (ahead < -el || ahead > el + 7 || Math.abs(lat) > ew + w.r + 0.6 || !sameLevel(this.ctx, x, y, z, c.spec.h, w)) continue;
      const side = Math.abs(lat) < 0.1 ? (i % 2 ? 1 : -1) : Math.sign(lat), room = ew + w.r + 0.9;
      const ax = x + ux * ahead - uz * side * room, az = z + uz * ahead + ux * side * room;
      const bx = x + ux * ahead + uz * side * room, bz = z + uz * ahead - ux * side * room;
      const px = w.x, pz = w.z;
      if (ask(w.ref, ax, az, bx, bz, () => !S.vehicles?.near(px, pz, 8).some((v) => Math.hypot(v.position.x - px, v.position.z - pz) < v.size.z / 2 + 2.5))) { n++; guardStats.asked++; }
    }
    asides.by = null;
  }

  holds(v: object) { return this.ctx.time - (this.held.get(v) ?? -9) < 0.2; }

  guard = (v: Vehicle, dt: number) => {
    if (mayHarm()) return;
    const c = v as unknown as Car;
    if (!c.alive || !c.chassis || !c.body?.isValid()) return;
    this.frame();
    if (!this.wards.n) return;
    const t0 = performance.now();
    this.step(c, dt);
    this.f += performance.now() - t0;
  };

  private room(c: Car, x: number, y: number, z: number, fx: number, fz: number, hw: number, hl: number, ux: number, uz: number, speed: number, turn: number, reach: number, grade: number) {
    const ex = x + ux * reach, ez = z + uz * reach, pad = hw + hl + 2 + Math.min(8, Math.abs(turn) * reach);
    const list = this.wards.find(Math.min(x, ex) - pad, Math.min(z, ez) - pad, Math.max(x, ex) + pad, Math.max(z, ez) + pad, near);
    let best = Infinity;
    if (!list.length) return best;
    const curved = Math.abs(turn) > 0.05 && speed > 1;
    const n = curved ? 4 : 1, seg = reach / n;
    for (let i = 0; i < list.length; i++) {
      const w = list[i];
      if (passes(c as unknown as Vehicle, w)) continue;
      let bx = x, bz = z, dx = ux, dz = uz, gx = fx, gz = fz, gone = 0;
      const rot = curved ? Math.max(-0.8, Math.min(0.8, (turn * seg) / speed)) : 0, cs = Math.cos(rot), sn = Math.sin(rot);
      for (let k = 0; k < n && gone < best; k++) {
        const t = gone / Math.max(speed, 2);
        const ox = w.x + w.vx * Math.min(t, 1) - bx, oz = w.z + w.vz * Math.min(t, 1) - bz;
        const px = oz * gx - ox * gz, pz = ox * gx + oz * gz;
        const mx = -(dz * gx - dx * gz), mz = -(dx * gx + dz * gz);
        const ew = hw + w.r + SIDE, el = hl + w.r + SIDE;
        if (Math.abs(px) < ew && Math.abs(pz) < el) {
          const sx = ew - Math.abs(px), sz = el - Math.abs(pz);
          const into = sx < sz ? mx * Math.sign(px) < -0.1 : mz * Math.sign(pz) < -0.1;
          const over = Math.abs(px) < hw + w.r && Math.abs(pz) < hl + w.r && px * mx + pz * mz < 0;
          if (into || over || k > 0) {
            if (sameLevel(this.ctx, x, y, z, c.spec.h, w, grade)) best = Math.min(best, gone);
          }
          break;
        }
        if (enter(px, pz, mx, mz, ew, el) && hit.t <= seg) {
          if (sameLevel(this.ctx, x, y, z, c.spec.h, w, grade)) best = Math.min(best, gone + hit.t);
          break;
        }
        if (k === 0 && w.vx * w.vx + w.vz * w.vz > 0.5 && Math.abs(w.vz * ux - w.vx * uz) > 0.6) {
          const ahead = ox * ux + oz * uz;
          if (ahead > 0 && ahead < reach) {
            const s = Math.min(1.2, ahead / Math.max(speed, 2));
            const qx = ox + w.vx * s, qz = oz + w.vz * s;
            const rx = qz * gx - qx * gz, rz = qx * gx + qz * gz;
            if (enter(rx, rz, mx, mz, ew, el) && hit.t <= reach && sameLevel(this.ctx, x, y, z, c.spec.h, w, grade)) best = Math.min(best, hit.t);
          }
        }
        bx += dx * seg; bz += dz * seg; gone += seg;
        const tx = dx * cs + dz * sn; dz = dz * cs - dx * sn; dx = tx;
        const hx = gx * cs + gz * sn; gz = gz * cs - gx * sn; gx = hx;
      }
    }
    return best;
  }

  private reach(c: Car, x: number, y: number, z: number, fx: number, fz: number, ux: number, uz: number, speed: number, turn: number, reach: number, grade: number) {
    const hw = c.spec.w / 2, hl = c.spec.l / 2, T = c.trailer;
    let best: number;
    if (T) {
      const J = T.joint.z, fl = (hl + J) / 2, rl = (hl - J) / 2, mid = (hl - J) / 2;
      best = this.room(c, x + fx * mid, y, z + fz * mid, fx, fz, hw, fl, ux, uz, speed, turn, reach, grade);
      const cs = Math.cos(T.bend), sn = Math.sin(T.bend), rx = fx * cs + fz * sn, rz = fz * cs - fx * sn;
      best = Math.min(best, this.room(c, x - fx * J - rx * rl, y, z - fz * J - rz * rl, rx, rz, hw, rl, ux, uz, speed, turn, reach, grade));
    } else best = this.room(c, x, y, z, fx, fz, hw, hl, ux, uz, speed, turn, reach, grade);
    for (let i = 0; i < tows.length; i++) if (tows[i](c as unknown as Vehicle, tow)) {
      best = Math.min(best, this.room(c, tow.x, y, tow.z, -Math.sin(tow.yaw), -Math.cos(tow.yaw), tow.hw, tow.hl, ux, uz, speed, turn, reach, grade));
    }
    return best;
  }

  private step(c: Car, dt: number) {
    const b = c.body!, l = b.linvel(), p = b.translation(), q = b.rotation(), w = b.angvel();
    const speed = Math.hypot(l.x, l.z), air = !!c.chassis!.state?.airborne || l.y < -3;
    const asks = c.ctl.throttle;
    if (speed < 0.05 && Math.abs(w.y) < 0.05 && !asks && !air) {
      if (c.driver !== 'none' && this.walksIn(c, p.x, p.z)) this.wait(c, p.x, p.y, p.z, -Math.sin(c.yaw), -Math.cos(c.yaw), -Math.sin(c.yaw), -Math.cos(c.yaw));
      return;
    }
    guardStats.steps++;
    let fx = -2 * (q.x * q.z + q.w * q.y), fz = -(1 - 2 * (q.x * q.x + q.y * q.y));
    const fy = 2 * (q.w * q.x - q.y * q.z), fl = Math.hypot(fx, fz) || 1;
    fx /= fl; fz /= fl;
    const ux = speed > 0.05 ? l.x / speed : fx * Math.sign(asks || 1), uz = speed > 0.05 ? l.z / speed : fz * Math.sign(asks || 1);
    const brake = Math.max(5, Math.min(14, c.spec.brake * 0.9));
    const reach = Math.min(FAR, 2 + AHEAD + (speed * speed) / (2 * brake) + speed * 0.3);
    const grade = air ? 0 : (fy / fl) * (ux * fx + uz * fz);
    vel.x = l.x; vel.y = l.y; vel.z = l.z;
    let changed = false;
    const gap = this.reach(c, p.x, p.y, p.z, fx, fz, ux, uz, speed, w.y, reach, grade);
    if (gap < Infinity) {
      const cap = Math.min(Math.sqrt(2 * brake * Math.max(0, gap - AHEAD)), Math.max(0, gap - 0.2) / (2 * dt));
      if (speed > cap) {
        const k = cap / speed;
        vel.x *= k; vel.z *= k;
        if (!air && vel.y > 0) vel.y *= k;
        changed = true;
        guardStats.braked++;
        this.held.set(c, this.ctx.time);
      }
      if (gap < 4 && speed < 3 && c.driver !== 'none' && (asks || c.driver === 'ai')) this.wait(c, p.x, p.y, p.z, fx, fz, ux, uz);
    }
    if (air && l.y < 0 && this.fall(c, p, fx, fz, l.y)) changed = true;
    if (Math.abs(w.y) > 0.05 && this.swings(c, p, fx, fz, w.y)) {
      spin.x = w.x; spin.y = 0; spin.z = w.z;
      b.setAngvel(spin, true);
      guardStats.held++;
    }
    if (!changed) return;
    b.setLinvel(vel, true);
    const pre = c.chassis!.preVel;
    pre.x = vel.x; pre.y = vel.y; pre.z = vel.z;
  }

  private fall(c: Car, p: V3, fx: number, fz: number, vy: number) {
    const hw = c.spec.w / 2, hl = c.spec.l / 2, r = hw + hl + 3;
    const list = this.wards.find(p.x - r, p.z - r, p.x + r, p.z + r, near);
    for (let i = 0; i < list.length; i++) {
      const w = list[i];
      if (passes(c as unknown as Vehicle, w)) continue;
      const drop = p.y - w.y - w.h;
      if (drop < -1 || drop > 8) continue;
      const t = Math.max(0.05, (vy + Math.sqrt(vy * vy + 19.6 * Math.max(0, drop))) / 9.8);
      const ox = w.x + (w.vx - vel.x) * t - p.x, oz = w.z + (w.vz - vel.z) * t - p.z;
      const px = oz * fx - ox * fz, pz = ox * fx + oz * fz;
      const sx = hw + w.r + 0.5 - Math.abs(px), sz = hl + w.r + 0.5 - Math.abs(pz);
      if (sx <= 0 || sz <= 0) continue;
      const floor = this.ctx.services.world?.groundY(p.x, p.z, p.y + 0.5);
      if (floor !== undefined && floor > w.y + w.h + 0.5) continue;
      if (sx < sz) {
        const k = -Math.sign(px || 1) * Math.min(8, sx / t);
        vel.x -= fz * k; vel.z += fx * k;
      } else {
        const k = -Math.sign(pz || 1) * Math.min(8, sz / t);
        vel.x += fx * k; vel.z += fz * k;
      }
      if (drop < 0.3) vel.y = Math.max(vel.y, -0.5);
      guardStats.falling++;
      return true;
    }
    return false;
  }

  private swings(c: Car, p: V3, fx: number, fz: number, rate: number) {
    const hw = c.spec.w / 2, hl = c.spec.l / 2, r = hw + hl + 1;
    const list = this.wards.find(p.x - r, p.z - r, p.x + r, p.z + r, near);
    if (!list.length) return false;
    const a = rate * 0.1, cs = Math.cos(a), sn = Math.sin(a), gx = fx * cs + fz * sn, gz = fz * cs - fx * sn;
    for (let i = 0; i < list.length; i++) {
      const w = list[i];
      if (passes(c as unknown as Vehicle, w)) continue;
      const ox = w.x - p.x, oz = w.z - p.z;
      const ew = hw + w.r + SIDE, el = hl + w.r + SIDE;
      const now = Math.max(Math.abs(oz * fx - ox * fz) - ew, Math.abs(ox * fx + oz * fz) - el);
      const next = Math.max(Math.abs(oz * gx - ox * gz) - ew, Math.abs(ox * gx + oz * gz) - el);
      if (next < 0 && next < now - 1e-3 && sameLevel(this.ctx, p.x, p.y, p.z, c.spec.h, w)) return true;
    }
    return false;
  }

  rail(v: Vehicle, to: Step) {
    if (mayHarm()) return false;
    const c = v as unknown as Car, p = c.position;
    let k = this.kept.get(c);
    const lx = k?.lx ?? p.x, lz = k?.lz ?? p.z;
    const moved = Math.hypot(to.x - lx, to.z - lz);
    if (moved > JUMP || (!k && moved < 1e-4)) { this.kept.delete(c); return false; }
    this.frame();
    if (!k && !this.wards.n) return false;
    const t0 = performance.now();
    if (k) {
      if (!k.back && (to.x - k.lx) * (k.lx - p.x) + (to.z - k.lz) * (k.lz - p.z) < 0) { k.back = true; k.ox = k.lx; k.oz = k.lz; k.pace = 0; }
      else if (k.back && (to.x - k.lx) * (k.lx - p.x) + (to.z - k.lz) * (k.lz - p.z) > 0) k.back = false;
      k.lx = to.x; k.lz = to.z;
      const last = k.path[k.path.length - 1];
      if (k.path.length < 60 && (!last || Math.hypot(to.x - last.x, to.z - last.z) > 1.5)) k.path.push({ ...to });
    }
    if (k?.back) {
      k.path.length = 0;
      const go = Math.min(moved, 6 * Math.max(1 / 60, Math.min(0.1, this.ctx.time - k.t)));
      const f = moved > 1e-4 ? go / moved : 0;
      const ux = (to.x - k.ox) * f, uz = (to.z - k.oz) * f;
      k.ox = to.x; k.oz = to.z;
      const fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw);
      const gap = go > 1e-4 ? this.reach(c, p.x, p.y, p.z, fx, fz, ux / go, uz / go, 3, 0, go + 1, 0) : 1;
      const m = gap < go + 0.2 ? 0 : 1;
      to.x = p.x + ux * m; to.y = p.y; to.z = p.z + uz * m; to.yaw = c.yaw; to.speed *= m;
      k.t = this.ctx.time;
      return true;
    }
    const aim = k?.path[0] ?? to;
    const dx = aim.x - p.x, dz = aim.z - p.z, d = Math.hypot(dx, dz);
    const dt = Math.max(1 / 60, Math.min(0.1, this.ctx.time - (k?.t ?? this.ctx.time - 1 / 30)));
    const sp = Math.abs(to.speed), pace = k ? Math.min(Math.max(sp + 3, 5), k.pace + 5 * dt) : sp;
    let go = k ? Math.min(d, pace * dt) : d;
    if (d > 1e-4) {
      const ux = dx / d, uz = dz / d, fx = -Math.sin(aim.yaw), fz = -Math.cos(aim.yaw);
      const brake = Math.max(5, Math.min(12, c.spec.brake * 0.8));
      const reach = Math.min(FAR, go + 2 + AHEAD + (pace * pace) / (2 * brake));
      this.bend = Math.max(-1, Math.min(1, (Math.atan2(Math.sin(aim.yaw - c.yaw), Math.cos(aim.yaw - c.yaw)) * pace) / d));
      const gap = this.ahead(c, p, k, aim, ux, uz, d, pace, reach);
      if (gap < Infinity) {
        const cap = Math.sqrt(2 * brake * Math.max(0, gap - AHEAD));
        if (cap * dt < go) {
          go = Math.min(cap * dt, Math.max(0, gap - 0.2));
          guardStats.railed++;
          this.held.set(c, this.ctx.time);
        }
        if (gap < 4 && pace < 3) this.wait(c, p.x, p.y, p.z, fx, fz, ux, uz);
      }
    }
    this.f += performance.now() - t0;
    if (!k && go >= d - 1e-5) return false;
    if (!k) this.kept.set(c, (k = { t: this.ctx.time, pace: 0, lx: to.x, lz: to.z, path: [{ ...to }], ox: to.x, oz: to.z }));
    const f = d > 1e-4 ? go / d : 1;
    const tx = p.x + dx * f, ty = p.y + (aim.y - p.y) * f, tz = p.z + dz * f;
    const turn = Math.atan2(Math.sin(aim.yaw - c.yaw), Math.cos(aim.yaw - c.yaw));
    to.yaw = c.yaw + turn * Math.min(1, f * 2);
    to.speed = (Math.sign(to.speed) || 1) * (go / dt);
    to.x = tx; to.y = ty; to.z = tz;
    k.t = this.ctx.time; k.pace = f >= 1 && go < pace * dt ? pace : go / dt;
    if (f >= 1) {
      k.path.shift();
      if (!k.path.length && Math.hypot(k.lx - tx, k.lz - tz) < 0.2) this.kept.delete(c);
    }
    return true;
  }

  private ahead(c: Car, p: V3, k: { path: Step[] } | undefined, aim: Step, ux: number, uz: number, d: number, pace: number, reach: number) {
    const more = !!k && k.path.length > 1;
    let gap = this.reach(c, p.x, p.y, p.z, -Math.sin(aim.yaw), -Math.cos(aim.yaw), ux, uz, pace, k ? 0 : this.bend, more ? Math.min(reach, d) : reach, (aim.y - p.y) / d);
    if (!more || gap < Infinity) return gap;
    let gone = d;
    for (let i = 1; i < k.path.length && gone < reach; i++) {
      const a = k.path[i - 1], b = k.path[i], l = Math.hypot(b.x - a.x, b.z - a.z);
      if (l < 1e-3) continue;
      const g = this.reach(c, a.x, a.y, a.z, -Math.sin(b.yaw), -Math.cos(b.yaw), (b.x - a.x) / l, (b.z - a.z) / l, pace, 0, Math.min(l, reach - gone), (b.y - a.y) / l);
      if (g < Infinity) { gap = gone + g; break; }
      gone += l;
    }
    return gap;
  }

  occupied(v: Vehicle, x: number, y: number, z: number, yaw: number) {
    if (mayHarm()) return false;
    this.frame();
    const c = v as unknown as Car, hw = c.spec.w / 2, hl = c.spec.l / 2, r = hw + hl + 1;
    const list = this.wards.find(x - r, z - r, x + r, z + r, near), fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    for (let i = 0; i < list.length; i++) {
      const w = list[i];
      if (passes(v, w)) continue;
      const ox = w.x - x, oz = w.z - z;
      if (Math.abs(oz * fx - ox * fz) < hw + w.r + SIDE && Math.abs(ox * fx + oz * fz) < hl + w.r + SIDE && sameLevel(this.ctx, x, y, z, c.spec.h, w)) return true;
    }
    return false;
  }
}
