
import { yawForward } from '../../../core/geo.ts';
import { Bumper } from '../../player/move-copsteer/free.ts';
import { overlap } from '../driver.ts';
import { clamp, isStreet } from '../nav.ts';
import type { Handover } from './bumps.ts';
import { blocked, type Team } from '../nchase2/team.ts';
import { roomBeside, sides, type Ground, type Quarry, type Unit } from './pacer.ts';

export const BOX = { rest: [0, 0, 0, 12, 11, 10], brake: [0, 0, 0, 4.2, 4.6, 5] };

export const canBox = (level: number, speed: number, heavy: boolean) => level >= 3 && !heavy && speed > 7 && speed < 27;

export const boxFloor = (speed: number, level: number) => (speed < 15 + level ? 0 : Math.max(6, speed - 9 - level));

export interface BoxEvents { begin(u: Unit, free: number): void; broken(u: Unit): void }

interface Slot { u: Unit; side: number; check: number; tight: number }
interface Try { lead: Slot; wing: Slot | null; fx: number; fz: number; t: number; held: number; pace: number; floor: number; level: number; out: number; shove: number; warned: boolean; back: boolean; steer: number; lean: number }

export class Box<U extends Unit = Unit> {
  now: (Try & { lead: { u: U } }) | null = null;
  rest = 5;
  want = false;
  handover: Handover | null = null;
  team: Team | null = null;
  private bumper = new Bumper();
  private g: Ground;
  private ev: BoxEvents;
  constructor(g: Ground, ev: BoxEvents) { this.g = g; this.ev = ev; }

  get warned() { return !!this.now?.warned; }
  get pinned() { return !!this.now?.warned && this.now.pace < 3; }
  has(u: Unit) { return this.now ? this.now.lead.u === u || this.now.wing?.u === u : !!this.handover?.on && this.handover.holds(u); }
  reset() { if (this.handover?.on) this.handover.drop(); this.end(0); this.rest = 5; this.want = false; }

  private end(rest: number) {
    const n = this.now;
    if (!n) return;
    for (const s of [n.lead, n.wing]) if (s) { s.u.cutting = false; s.u.d.nimble = 1; s.u.repath = 0; s.u.d.setPath([]); s.u.d.recover(); }
    this.now = null; this.rest = rest;
  }
  private drop(broken: boolean) {
    const n = this.now!;
    if (broken && n.warned) { this.team?.dodged(n.lead.u, false); this.ev.broken(n.lead.u); }
    this.end(n.warned ? (this.team?.space(BOX.rest[n.level]) ?? BOX.rest[n.level]) * (broken ? 1 : 0.35) : 2);
  }

  start(q: Quarry, fx: number, fz: number, speed: number, level: number, heavy: boolean, units: U[], front: U | null, rng: () => number) {
    if (this.handover?.on) return false;
    if (this.now || (!this.want && (this.rest > 0 || !(canBox(level, speed, heavy) || this.team?.canBox(speed, heavy))))) return false;
    if (this.team) ({ fx, fz } = this.team.frame(q, fx, fz));
    const s = this.g.street(q.x, q.z);
    if (!s || !isStreet(s.edge.road) || Math.abs(s.dx * fx + s.dz * fz) < 0.9 || !this.g.roads.ahead(s, s.dx * fx + s.dz * fz > 0, 70)) return false;
    const al = (u: Unit) => (u.d.x - q.x) * fx + (u.d.z - q.z) * fz, lat = (u: Unit) => -(u.d.x - q.x) * fz + (u.d.z - q.z) * fx;
    const lined = (u: Unit) => { const [ux, uz] = yawForward(u.d.yaw); return ux * fx + uz * fz > 0.85 && u.d.speed > 5 && !u.d.shoved && Math.abs(lat(u)) < 8; };
    const behind = units.filter((u) => u !== front && lined(u) && al(u) < 3 && al(u) > -50).sort((a, b) => al(b) - al(a));
    const lead = front && lined(front) && al(front) > 6 && al(front) < 70 ? front : units.find((u) => lined(u) && al(u) > 6 && al(u) < 70) ?? behind.shift();
    if (!lead || (!behind.length && !this.want)) return false;
    const need = lead.d.hw + q.hw + 0.8, room = roomBeside(s, q.x, q.z, fx, fz, lead.d.hw);
    room.left -= 1.2; room.right += 1.2;
    const busy = this.g.bodies(lead).filter((b) => !b.peer && !units.concat(front ? [front] : []).some((u) => u.d.x === b.x && u.d.z === b.z));
    const jam = (off: number) => busy.some((b) => { const ox = b.x - q.x, oz = b.z - q.z, a = ox * fx + oz * fz; return a > -20 && a < 35 && Math.abs(-ox * fz + oz * fx - off) < b.hw + 1.2; });
    const T = this.team, open = sides(room, need).filter((k) => (T ? !blocked(lead.d, q, fx, fz, k * need, 20, busy) : !jam(k * need)));
    const ahead = al(lead) > 0;
    if ((!ahead && !open.length) || (T ? ahead && blocked(lead.d, q, fx, fz, 0, al(lead) + 15, busy) : jam(0))) return false;
    const lean = lat(lead), side = open.length > 1 ? (Math.abs(lean) > 1 ? Math.sign(lean) : rng() < 0.5 ? 1 : -1) : open[0] ?? (Math.sign(lean) || 1);
    const L = Math.max(3, level);
    this.want = false; T?.release(lead); if (behind[0]) T?.release(behind[0]);
    this.now = { lead: { u: lead, side, check: 0, tight: 0 }, wing: behind[0] ? { u: behind[0], side: open.includes(side) ? side : 0, check: 0.1, tight: 0 } : null,
      fx, fz, t: 0, held: 0, pace: speed, floor: boxFloor(speed, L), level: L, out: 0, shove: 0, warned: false, back: false, steer: 0, lean: 0 };
    return true;
  }

  get free() { return this.now ? -this.now.lead.side : 0; }

  update(dt: number, q: Quarry | null, fx: number, fz: number, speed: number, boosting: boolean, valid: (u: U) => boolean, steer = 0) {
    this.rest -= dt;
    if (this.handover?.on) { this.end(0); return Infinity; }
    const n = this.now;
    if (!n) return Infinity;
    if (!q || !valid(n.lead.u)) { this.drop(false); return Infinity; }
    if (n.wing && !valid(n.wing.u as U)) { n.wing.u.cutting = false; n.wing.u.d.nimble = 1; n.wing = null; }
    n.t += dt;
    if (this.team && speed > 4) { const f = this.team.frame(q, fx, fz); if (f.road && f.fx * n.fx + f.fz * n.fz > 0.9) { n.fx = fx = f.fx; n.fz = fz = f.fz; } }
    const d = n.lead.u.d, nose = d.hl + q.hl, ox = d.x - q.x, oz = d.z - q.z, al = ox * n.fx + oz * n.fz, lat = -ox * n.fz + oz * n.fx;
    const dot = fx * n.fx + fz * n.fz;
    if (!n.warned) {
      if (speed > 4 && dot < 0.9) { this.drop(false); return Infinity; }
      if (al > nose + 1 && al < nose + 9) { n.warned = true; n.pace = speed; n.floor = this.team ? this.team.floor(boxFloor(speed, n.level), speed, n.level) : boxFloor(speed, n.level); this.ev.begin(n.lead.u, this.free); }
      else if (n.t > 7) this.drop(false);
      return Infinity;
    }
    n.held += dt;
    const abreast = d.hw + q.hw;
    n.steer = clamp(n.steer + (steer * this.free > 0.5 && n.pace >= 3 ? dt : -dt * 0.8), 0, 2);
    n.lean += ((n.steer > 0.25 ? this.free * 1.2 : 0) - n.lean) * Math.min(1, dt * 4);
    n.shove = boosting ? n.shove + dt : Math.max(0, n.shove - dt * 0.5);
    n.out = Math.abs(lat) > abreast + 1.5 || al < -1 ? n.out + dt : 0;
    if (n.shove > 0.7 || n.steer > (this.team?.grip(0.75 + (n.level - 3) * 0.1) ?? 0.75 + (n.level - 3) * 0.1) || n.out > 0.6 || (speed > 6 && Math.abs(dot) < 0.75)) { this.drop(true); return Infinity; }
    if (n.held > (n.floor > 0 ? 5.5 : 14)) { this.drop(false); return Infinity; }
    if (n.held > 1 - (n.level - 3) * 0.15) n.pace = Math.max(n.floor, n.pace - BOX.brake[n.level] * dt);
    else n.pace = Math.max(n.floor, speed);
    return n.held > 1 - (n.level - 3) * 0.15 && Math.abs(lat) < abreast + 1.5 && al > -1 && al < nose + 8 ? n.pace : Infinity;
  }

  drive(u: Unit, dt: number, q: Quarry, speed: number, top: number, accel: number) {
    const n = this.now;
    if (!n || !this.has(u)) return false;
    const lead = n.lead.u === u, s: Slot = lead ? n.lead : n.wing!, d = u.d, { fx, fz } = n;
    const ox = d.x - q.x, oz = d.z - q.z, al = ox * fx + oz * fz, lat = -ox * fz + oz * fx, abreast = d.hw + q.hw, nose = d.hl + q.hl;
    u.cutting = true; d.nimble = 1.5;
    const quit = () => { if (lead) this.drop(false); else { u.cutting = false; d.nimble = 1; u.repath = 0; d.setPath([]); n.wing = null; } return false; };
    if ((s.check -= dt) <= 0) {
      s.check = 0.15;
      const mate = (b: { x: number; z: number }) => [n.lead.u.d, n.wing?.u.d].some((o) => o && o.x === b.x && o.z === b.z);
      const jam = this.team && !(lead && n.warned) ? blocked(d, q, fx, fz, al < nose ? (Math.sign(lat) || s.side) * (abreast + 1) : 0, lead ? Math.max(al, nose) + 12 : 6, this.g.bodies(u), mate) : this.g.bodies(u).some((b) => {
        const bx = b.x - d.x, bz = b.z - d.z, a = bx * fx + bz * fz, rel = d.speed - (b.vx * fx + b.vz * fz);
        if (a < 0 || b.peer || [n.lead.u.d, n.wing?.u.d].some((o) => o && o.x === b.x && o.z === b.z)) return false;
        if (a - d.hl - b.hl > clamp(3 + rel * 0.8, 3, 18) || Math.abs(-bx * fz + bz * fx) > d.hw + b.hl) return false;
        for (let k = 0; k <= a; k += 2.5) if (overlap(d.x + fx * k, d.z + fz * k, fx, fz, d.hw, d.hl, b)) return true;
        return false;
      });
      if (lead) n.back = jam && n.warned && n.floor === 0;
      if (jam && !(lead && n.back) && (lead || speed > 1)) return quit();
      if (al < nose && s.side) {
        const r = this.g.street(d.x + fx * 10, d.z + fz * 10);
        if (!r && d.speed > 8 && ++s.tight > 3 && !n.warned) return quit();
      }
    }
    let A: number, L: number;
    if (lead) { A = nose + (n.warned ? 0.6 : 4); L = al < nose + (n.warned ? -1.2 : 0.8) ? (Math.sign(lat) || s.side) * (abreast + 1) : n.warned ? 0 : s.side * 0.3; }
    else { A = s.side ? -0.5 : -(nose + 1.2); L = s.side * (abreast + 0.8); }
    let want = (lead && n.warned ? Math.min(speed, n.pace) : speed) + clamp((A - al) * 1.6, -12, 12 + n.level);
    if (lead && n.warned) want = al > nose + 2 ? Math.max(n.pace - 4, Math.min(want, speed)) : al < nose + 0.3 ? Math.max(n.pace, speed) + 1 : Math.max(n.pace, speed - 1.5);
    if (lead && n.warned && n.held > 1 - (n.level - 3) * 0.15 && al > nose - 1.2 && Math.abs(lat) < abreast) want = this.bumper.want(dt, speed, al - nose, BOX.brake[n.level], n.floor);
    else if (lead) this.bumper.reset();
    if (!(lead && n.warned) && al < 0 && Math.abs(lat) < abreast + 0.3) { const gap = -al - nose - 1; want = Math.min(want, Math.max(0, speed + (gap > 0 ? Math.sqrt(12 * gap) : gap * 2))); }
    if (!lead) {
      const o = n.lead.u.d, gap = (o.x - d.x) * fx + (o.z - d.z) * fz - d.hl - o.hl - 1.5;
      if (gap > -d.hl && Math.abs((o.z - d.z) * fx - (o.x - d.x) * fz) < d.hw + o.hw + 0.6) want = Math.min(want, Math.max(0, o.speed + (gap > 0 ? Math.sqrt(12 * gap) : gap * 2)));
    }
    if (lead && n.back) want = 0;
    if (lead && n.warned && al > nose * 0.7) {
      const off = clamp(n.lean - lat, -1, 1) * Math.min(1, Math.abs(n.lean - lat) * 2) * 2.6 * dt;
      d.x -= fz * off; d.z += fx * off;
    }
    const look = clamp(6 + d.speed * 0.5, 7, 18), lim = look * (lead && n.warned && al > nose * 0.7 ? 0.12 : 0.35), shift = clamp(L + (lead && n.warned ? n.lean : 0) - lat, -lim, lim);
    d.steerAt(dt, q.x + fx * (al + look) - fz * (lat + shift), q.z + fz * (al + look) + fx * (lat + shift), clamp(want, 0, Math.max(top, speed + 6)), accel + 6, 12, 0.7);
    return true;
  }
}
