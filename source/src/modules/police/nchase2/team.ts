
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import { overlap, type Body, type Driver } from '../driver.ts';
import { clamp, isStreet, type Obstacles } from '../nav.ts';
import type { Box } from '../tactics/box.ts';
import type { Bumper } from '../tactics/bumps.ts';
import { roomBeside, sides, type Ground, type Quarry, type Unit } from '../tactics/pacer.ts';
import { clearWay } from './clearway.ts';

export const TEAM = { open: 14, from: [0, 0, 0, 60, 45, 30], cool: 40, dodge: [0, 0, 0, 1.2, 1, 0.6], space: 1.6, grip: 0.8, flank: 8, flankRest: 7, gap: 1.9 };

export interface Frame { fx: number; fz: number; road: boolean }

export function hold(d: Driver, dt: number, q: Quarry, fx: number, fz: number, A: number, L: number, speed: number, top: number, accel: number, edge = 12) {
  const ox = d.x - q.x, oz = d.z - q.z, al = ox * fx + oz * fz, lat = -ox * fz + oz * fx, abreast = d.hw + q.hw, nose = d.hl + q.hl;
  let want = speed + clamp((A - al) * 1.6, -10, edge);
  if (al < 0 && Math.abs(lat) < abreast + 0.4) { const gap = -al - nose - 1.5; want = Math.min(want, Math.max(0, speed + (gap > 0 ? Math.sqrt(14 * gap) : gap * 2))); }
  const look = clamp(6 + d.speed * 0.5, 7, 18), shift = clamp(L - lat, -look * 0.35, look * 0.35);
  d.steerAt(dt, q.x + fx * (al + look) - fz * (lat + shift), q.z + fz * (al + look) + fx * (lat + shift), clamp(want, 0, Math.max(top, speed + 6)), accel + 6, 12, 0.7);
}

export function blocked(d: Driver, q: Quarry, fx: number, fz: number, L: number, reach: number, bodies: readonly Body[], skip?: (b: Body) => boolean) {
  const ox = d.x - q.x, oz = d.z - q.z, al = ox * fx + oz * fz, lat = -ox * fz + oz * fx;
  for (const b of bodies) {
    if (b.peer || skip?.(b)) continue;
    const bx = b.x - q.x, bz = b.z - q.z, a = bx * fx + bz * fz, ahead = a - al;
    if (ahead < 0 || (a - b.hl > reach && b.hl >= 1)) continue;
    const rel = d.speed - (b.vx * fx + b.vz * fz);
    if (ahead - d.hl - b.hl > clamp(3 + rel * 0.9, 4, b.hl < 1 ? 12 : 20)) continue;
    if (Math.abs(-bx * fz + bz * fx - lat) > Math.abs(L - lat) + d.hw + b.hl + 1) continue;
    for (let k = 0; k <= ahead; k += 2) {
      const l = lat + (L - lat) * Math.min(1, k / 10);
      if (overlap(q.x + fx * (al + k) - fz * l, q.z + fz * (al + k) + fx * l, fx, fz, d.hw + 0.1, d.hl, b)) return true;
    }
  }
  return false;
}

export interface Roster<U> { wing: U | null; hold: number; rest: number; at: number;   swap?: U | null; swapped?(u: U): void }

interface Flank<U> { u: U; side: number; t: number; check: number; tight: number; fx: number; fz: number }
interface Slip<U> { u: U; t: number; idle: number; fx: number; fz: number; v: number }

export class Team<U extends Unit = Unit> {
  open = 0;
  hits = 0;
  flank: Flank<U> | null = null;
  roster: Roster<U> | null = null;
  rest = 3;
  readonly slips: Slip<U>[] = [];
  private g: Ground;

  private box: Box<U> | null = null;
  private bumper: Bumper | null = null;

  private obs?: Obstacles;

  constructor(g: Ground) { this.g = g; }

  clear(u: Unit) { return clearWay(u.d, this.g, this.g.bodies(u), this.obs); }

  lead(bumper: Bumper, box: Box<U>, obs?: Obstacles) {
    this.obs = obs;
    this.bumper = bumper; this.box = box;
    bumper.team = box.team = this as unknown as Team;
    return this;
  }
  private taken(u: U) { return this.bumper?.unit === u || !!this.box?.has(u); }

  reset() { this.drop(0); for (const s of this.slips) s.u.cutting = false; this.slips.length = 0; this.open = this.hits = this.age = this.cool = 0; this.rest = 3; }
  private cool = 0;
  private level = 3;
  has(u: Unit) { return this.flank?.u === u || this.slips.some((s) => s.u === u); }
  age = 0;
  get keen() { return this.open > 0 && this.hits >= 2 && this.cool <= 0 && this.age > TEAM.from[this.level]; }

  frame(q: Quarry, fx: number, fz: number): Frame {
    const s = this.g.street(q.x, q.z);
    if (!s || !isStreet(s.edge.road)) return { fx, fz, road: false };
    const k = s.dx * fx + s.dz * fz;
    return Math.abs(k) > 0.82 ? { fx: s.dx * Math.sign(k), fz: s.dz * Math.sign(k), road: true } : { fx, fz, road: false };
  }
  swerve(f: Frame, fx: number, fz: number, turn: number, warned: boolean) {
    if (!f.road) return turn;
    if (!warned) return 0;
    return f.fx * fx + f.fz * fz < 0.975 && turn > 0.6 ? 2 : 0;
  }
  yaw(f: Frame, yaw: number) { return f.road ? yawFromDir(f.fx, f.fz) : yaw; }

  sides(d: Driver, q: Quarry, fx: number, fz: number, spare = 0.6) {
    const s = this.g.street(q.x, q.z);
    if (!s || !isStreet(s.edge.road)) return [];
    const r = roomBeside(s, q.x, q.z, fx, fz, d.hw);
    r.left -= 1.2; r.right += 1.2;
    return sides(r, d.hw + q.hw + spare);
  }

  hit(level = this.level) {
    this.level = level;
    this.open = TEAM.open; this.hits = Math.min(3, this.hits + 1);
    if (this.box && this.keen) this.box.rest = Math.min(this.box.rest, 1.5);
  }
  dodged(u: U, slip = true) {
    this.open = 0; this.hits = 0;
    if (!slip || u.d.speed < 6) return;
    const [fx, fz] = yawForward(u.d.yaw);
    if (!this.slips.some((s) => s.u === u)) this.slips.push({ u, t: 0, idle: 0, fx, fz, v: u.d.speed });
  }
  bonus(level: number) { return TEAM.dodge[level] ?? 0; }

  again(rest: number) { return rest * 0.8; }
  canBox(speed: number, heavy: boolean) { return this.keen && !heavy && speed > 5 && speed < 34; }
  floor(base: number, speed: number, level: number) {
    if (this.keen) { this.cool = TEAM.cool; this.open = this.hits = 0; return 0; }
    return base || (speed > 11 + level ? 6 : 0);
  }
  space(rest: number) { return rest * TEAM.space; }
  grip(base: number) { return base * TEAM.grip; }

  tick(dt: number, valid: (u: U) => boolean, calm: boolean) {
    this.rest -= dt; this.age += dt; this.cool -= dt;
    if (this.open > 0 && (this.open -= dt) <= 0) { this.open = 0; this.hits = 0; }
    for (let i = this.slips.length - 1; i >= 0; i--) {
      const s = this.slips[i], taken = this.taken(s.u);
      if (taken || !valid(s.u) || (s.idle += dt) > 0.3) { if (!taken && s.t > 0) s.u.cutting = false; this.slips.splice(i, 1); }
    }
    if (this.flank && (!calm || !valid(this.flank.u))) this.drop(1.5);
  }

  release(u: Unit) { if (this.flank?.u === u) { this.flank = null; this.rest = 1; } }

  drop(rest = TEAM.flankRest) {
    const f = this.flank;
    if (!f) return;
    f.u.cutting = false; f.u.d.nimble = 1; f.u.repath = 0; f.u.d.resume();
    this.flank = null; this.rest = rest;
  }

  pick(q: Quarry, fx: number, fz: number, speed: number, units: U[]) {
    if (this.flank || this.rest > 0 || speed < 9) return false;
    const f = this.frame(q, fx, fz);
    if (!f.road) return false;
    let best: U | null = null, top = -45;
    const R = this.roster;
    for (const only of R ? [R.wing, R.swap] : [undefined]) {
      if (best || only === null) continue;
      for (const u of units) {
        if (only && u !== only) continue;
        const ox = u.d.x - q.x, oz = u.d.z - q.z, al = ox * f.fx + oz * f.fz, [ux, uz] = yawForward(u.d.yaw);
        if (al > top && al < 2 && Math.abs(-ox * f.fz + oz * f.fx) < 8 && ux * f.fx + uz * f.fz > 0.85 && u.d.speed > 6 && !u.d.shoved && !this.has(u)) { top = al; best = u; }
      }
    }
    if (!best) { this.rest = 0.8; return false; }
    const d = best.d, need = d.hw + q.hw + TEAM.gap, lean = -(d.x - q.x) * f.fz + (d.z - q.z) * f.fx, busy = this.g.bodies(best);
    const open = this.sides(d, q, f.fx, f.fz, 1.2).filter((k) => !blocked(d, q, f.fx, f.fz, k * need, 15, busy));
    if (!open.length) { this.rest = 1; return false; }
    const side = open.length > 1 && Math.abs(lean) > 1 ? Math.sign(lean) : open[0];
    this.flank = { u: best, side, t: 0, check: 0.2, tight: 0, fx: f.fx, fz: f.fz };
    if (R && best !== R.wing) { R.wing = best; R.swap = null; R.swapped?.(best); }
    return true;
  }

  drive(u: U, dt: number, q: Quarry, fx: number, fz: number, speed: number, top: number, accel: number) {
    if (this.taken(u)) return false;
    const d = u.d, i = this.slips.findIndex((s) => s.u === u);
    if (i >= 0) {
      const s = this.slips[i];
      s.t += dt; s.idle = 0;
      if (s.t > 2 || d.shoved || !this.clear(u) || (d.x - q.x) * fx + (d.z - q.z) * fz > -2) { this.slips.splice(i, 1); u.cutting = false; u.repath = 0; d.resume(); return false; }
      u.cutting = true;
      d.steerAt(dt, d.x + s.fx * 12, d.z + s.fz * 12, Math.max(3, Math.min(s.v, speed) * 0.4), 4, 11);
      return true;
    }
    const f = this.flank;
    if (!f || f.u !== u) return false;
    f.t += dt;
    const ox = d.x - q.x, oz = d.z - q.z, al = ox * f.fx + oz * f.fz, lat = -ox * f.fz + oz * f.fx, [ux, uz] = yawForward(d.yaw);
    const R = this.roster, span = R ? R.hold : TEAM.flank;
    if (R && R.wing !== u) { this.drop(1); return false; }
    if (f.t > span || speed < 6 || d.shoved || al < -60 || Math.abs(lat) > 12 || ux * f.fx + uz * f.fz < 0.7 || fx * f.fx + fz * f.fz < 0.75) { this.drop(f.t > span ? R?.rest ?? TEAM.flankRest : 1.5); return false; }
    const L = f.side * (d.hw + q.hw + TEAM.gap);
    if ((f.check -= dt) <= 0) {
      f.check = 0.2;
      const r = this.frame(q, f.fx, f.fz);
      if (!r.road) { this.drop(1); return false; }
      f.fx = r.fx; f.fz = r.fz;
      f.tight = this.sides(d, q, f.fx, f.fz, 0).includes(f.side) ? 0 : f.tight + 1;
      if (f.tight > 3 || (this.obs && !clearWay(d, this.g, [], this.obs, false)) || blocked(d, q, f.fx, f.fz, L, 12, this.g.bodies(u))) { this.drop(1.5); return false; }
    }
    u.cutting = true; d.nimble = 1.3;
    hold(d, dt, q, f.fx, f.fz, R?.at ?? -4, Math.abs(lat) < d.hw + q.hw + 0.8 && al > -(d.hl + q.hl) ? L + f.side : L, speed, top, accel);
    return true;
  }
}
