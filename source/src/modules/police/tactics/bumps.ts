
import { yawForward } from '../../../core/geo.ts';
import { overlap } from '../driver.ts';
import { clamp, isStreet } from '../nav.ts';
import { blocked, hold, type Team } from '../nchase2/team.ts';
import { roomBeside, sides, type Ground, type Quarry, type Unit } from './pacer.ts';

export type Bump = 'ram' | 'pit';

export const BUMPS = [
  { rest: Infinity, twist: 0, warn: 1 }, { rest: Infinity, twist: 0, warn: 1 }, { rest: Infinity, twist: 0, warn: 1 },
  { rest: 11, twist: 0.8, warn: 1.1 }, { rest: 9, twist: 1.05, warn: 0.95 }, { rest: 7, twist: 1.3, warn: 0.85 },
];

export function chooseBump(level: number, roomy: boolean, heavy: boolean, speed: number, roll: number, last: Bump | null, can: (b: Bump) => boolean): Bump | null {
  if (level < 3 || heavy || speed < 10 || speed > 34) return null;
  const pit = roomy && can('pit') && speed < 30, ram = can('ram');
  if (!pit) return ram ? 'ram' : null;
  if (!ram) return 'pit';
  const odds = (level - 1) / 5 + (last === 'ram' ? 0.35 : last === 'pit' ? -0.35 : 0);
  return roll < odds ? 'pit' : 'ram';
}

type Phase = 'close' | 'hold' | 'strike' | 'back';
interface Try { u: Unit; kind: Bump; side: number; phase: Phase; t: number; p: number; check: number; tight: number; fx: number; fz: number; level: number }

export interface BumpEvents {
  begin(kind: Bump, u: Unit): void;
  hit(kind: Bump, u: Unit, spin: number): void;
  miss(kind: Bump, u: Unit): void;
}

export interface Handover {
  readonly on: boolean;
  readonly striker: Unit | null;
  holds(u: Unit): boolean;
  drop(): void;
}

export class Bumper {
  handover: Handover | null = null;
  now: Try | null = null;
  rest = 2;
  want: Bump | null = null;
  team: Team | null = null;
  private canRam = true;
  private last: Bump | null = null;
  private g: Ground;
  private ev: BumpEvents;
  private rng: () => number;

  constructor(g: Ground, ev: BumpEvents, rng: () => number) { this.g = g; this.ev = ev; this.rng = rng; }
  get unit() { return this.now?.u ?? (this.handover?.on ? this.handover.striker : null); }
  reset() { this.end(0); this.rest = 2; this.want = null; this.last = null; this.team?.reset(); }

  end(rest: number) {
    const n = this.now;
    if (!n) { if (rest > 0 && this.handover?.on) this.handover.drop(); return; }
    const u = n.u;
    u.cutting = false; u.d.nimble = 1; u.repath = 0; u.d.resume();
    this.now = null; this.rest = rest;
  }
  private after(n: Try, k = 1) { this.end((BUMPS[n.level].rest + this.rng() * 2) * k); }
  private miss(n: Try) { if (n.phase !== 'close') { this.team?.dodged(n.u); this.ev.miss(n.kind, n.u); } this.after(n, n.phase !== 'close' ? 0.8 : 0.2); }

  update(dt: number, valid: (u: Unit) => boolean) {
    this.rest -= dt;
    if (this.handover?.on) { if (this.now) this.end(0); return; }
    if (this.now && !valid(this.now.u)) this.end(2);
  }

  start(q: Quarry, fx: number, fz: number, speed: number, yaw: number, level: number, heavy: boolean, units: Unit[], can: (b: Bump) => boolean) {
    if (this.handover?.on) return false;
    if (this.now || (this.rest > 0 && !this.want) || (level < 3 && !this.want)) return false;
    if (this.team) { const f = this.team.frame(q, fx, fz); fx = f.fx; fz = f.fz; yaw = this.team.yaw(f, yaw); }
    const [hx, hz] = yawForward(yaw);
    if (hx * fx + hz * fz < 0.9) return false;
    const s = this.g.street(q.x, q.z);
    if (!s || !isStreet(s.edge.road) || Math.abs(s.dx * fx + s.dz * fz) < 0.9) return false;
    let best: Unit | null = null, top = -55;
    for (const u of units) {
      const ox = u.d.x - q.x, oz = u.d.z - q.z, al = ox * fx + oz * fz, lat = -ox * fz + oz * fx, [ux, uz] = yawForward(u.d.yaw);
      if (al > top && al < (this.team && Math.abs(lat) > 2.2 ? 0 : -4) && Math.abs(lat) < 7 && ux * fx + uz * fz > 0.8 && u.d.speed > 6 && !u.d.shoved) { top = al; best = u; }
    }
    if (!best || !this.g.roads.ahead(s, s.dx * fx + s.dz * fz > 0, 40)) return false;
    const u = best, need = u.d.hw + q.hw + 0.9, busy = this.g.bodies(u);
    const room = roomBeside(s, q.x, q.z, fx, fz, u.d.hw);
    room.left -= 1.2; room.right += 1.2;
    const open = sides(room, u.d.hw + q.hw + 0.4).filter((k) => !busy.some((b) => {
      const ox = b.x - q.x, oz = b.z - q.z, a = ox * fx + oz * fz;
      return !b.peer && a > top && a < 25 && Math.abs(-ox * fz + oz * fx - k * need) < b.hw + 1.2;
    }));
    if (busy.some((b) => b.hl < 1 && Math.abs(-(b.x - q.x) * fz + (b.z - q.z) * fx) < 4 && (b.x - q.x) * fx + (b.z - q.z) * fz > top && (b.x - q.x) * fx + (b.z - q.z) * fz < 30)) return false;
    this.canRam = !this.want && can('ram');
    const L = Math.max(3, level), kind = this.want ?? (this.team && top > -4 && open.length && can('pit') ? chooseBump(level, true, heavy, speed, 0, null, can) : null) ?? chooseBump(level, open.length > 0, heavy, speed, this.rng(), this.last, can);
    if (!kind || (kind === 'pit' && !open.length)) return false;
    this.want = null; this.last = kind; this.team?.release(u);
    const lean = -(u.d.x - q.x) * fz + (u.d.z - q.z) * fx;
    const side = kind === 'ram' ? 0 : open.length > 1 && Math.abs(lean) > 0.8 ? Math.sign(lean) : open[0];
    this.now = { u, kind, side, phase: 'close', t: 0, p: 0, check: 0, tight: 0, fx, fz, level: L };
    return true;
  }

  drive(u: Unit, dt: number, q: Quarry, fx: number, fz: number, speed: number, turn: number, top: number, accel: number) {
    const n = this.now, d = u.d;
    if (!n || n.u !== u) return false;
    if (this.team) { const f = this.team.frame(q, fx, fz); turn = this.team.swerve(f, fx, fz, turn, n.phase !== 'close'); fx = f.fx; fz = f.fz; }
    n.t += dt; n.p += dt;
    u.cutting = true;
    if (n.phase === 'back' && this.team) {
      const f = this.team.frame(q, n.fx, n.fz);
      if (n.p > 0.8 || !f.road || !this.team.clear(u)) { this.end(this.team.again(BUMPS[n.level].rest)); return false; }
      hold(d, dt, q, f.fx, f.fz, -(d.hl + q.hl + 2.5), n.side * (d.hw + q.hw + 1.2), speed, top, accel);
      return true;
    }
    if (n.phase === 'back') {
      d.steerAt(dt, d.x + n.fx * 10, d.z + n.fz * 10, n.kind === 'ram' ? 6 : 4, 4, 8);
      if (n.p > 1.3) this.after(n);
      return true;
    }
    const ox = d.x - q.x, oz = d.z - q.z, al = ox * fx + oz * fz, lat = -ox * fz + oz * fx, [ux, uz] = yawForward(d.yaw);
    const abreast = d.hw + q.hw, nose = d.hl + q.hl, K = BUMPS[n.level];
    if (d.shoved) { this.after(n); return false; }
    if (turn > 1 || speed < 6 || al < -60 || al > 1 || Math.abs(lat) > 12 || ux * fx + uz * fz < 0.6 || n.t > 8 || (n.phase !== 'close' && fx * n.fx + fz * n.fz < 0.93)) { this.miss(n); return false; }
    d.nimble = 1.5;

    if ((n.check -= dt) <= 0 && n.phase !== 'strike') {
      n.check = 0.15;
      const ax = q.x + fx * 10, az = q.z + fz * 10, s = this.g.street(ax, az);
      if (!s) { this.miss(n); return false; }
      if (n.side) {
        const r = roomBeside(s, ax, az, fx, fz, d.hw);
        n.tight = (n.side > 0 ? r.right : -r.left) + 1.8 < abreast ? n.tight + 1 : 0;
      }
      if (this.team) {
        const L0 = n.side * (abreast + 0.9), busy = this.g.bodies(u), reach = n.side ? 4 : 0;
        if (n.tight > 3 || blocked(d, q, fx, fz, L0, reach, busy)) {
          const other = -n.side;
          if (n.phase === 'close' && n.side && al < -nose && this.team.sides(d, q, fx, fz).includes(other) && !blocked(d, q, fx, fz, -L0, 4, busy)) { n.side = other; n.tight = 0; }
          else if (n.phase === 'close' && n.side && al < -nose - 1 && this.canRam && !blocked(d, q, fx, fz, 0, 0, busy)) { n.kind = this.last = 'ram'; n.side = 0; n.tight = 0; }
          else { this.miss(n); return false; }
        }
      } else {
        const jam = this.g.bodies(u).some((b) => {
          const bx = b.x - d.x, bz = b.z - d.z, a = bx * fx + bz * fz, rel = d.speed - (b.vx * fx + b.vz * fz);
          if (a < 0 || b.peer || Math.abs(-bx * fz + bz * fx) > d.hw + b.hl + 0.5 || a - d.hl - b.hl > clamp(4 + rel, 5, b.hl < 1 ? 14 : 22)) return false;
          for (let k = 0; k <= a; k += 2.5) if (overlap(d.x + fx * k, d.z + fz * k, fx, fz, d.hw + 0.2, d.hl, b)) return true;
          return false;
        });
        if (jam || n.tight > 3) { this.miss(n); return false; }
      }
    }
    if (n.phase === 'close') { n.fx = fx; n.fz = fz; }
    const go = (p: Phase) => { n.phase = p; n.p = 0; };
    const strike = n.phase === 'strike';
    let A: number, L: number;
    if (n.kind === 'ram') { A = strike ? 0 : -(nose + 3.5); L = 0; }
    else { A = -(nose - 1.4) + (strike ? 0.6 : 0); L = n.side * (abreast + (strike ? -1 : 0.9)); }

    if (n.phase === 'close') {
      if (Math.abs(al - A) < (n.kind === 'ram' ? 2.5 : 1.8) && Math.abs(lat - L) < 1.4) { go('hold'); this.ev.begin(n.kind, u); }
      else if (n.t > 5) { this.miss(n); return false; }
    } else if (n.phase === 'hold') {
      if (Math.abs(al - A) > 9) { this.miss(n); return false; }
      if (n.p > K.warn) go('strike');
    } else {
      const touch = n.kind === 'ram' ? al > -(nose + 0.45) && Math.abs(lat) < abreast : Math.abs(lat) < abreast + 0.55 && al > -(nose + 0.6) && al < 0.5;
      if (touch) {
        this.ev.hit(n.kind, u, n.kind === 'pit' ? -n.side : 0);
        d.speed = Math.min(d.speed, speed * (this.team ? 1 : 0.85)); this.team?.hit(n.level);
        go('back');
        return true;
      }
      if (n.p > 1.4) { this.miss(n); return false; }
    }

    let want = speed + clamp((A - al) * 1.8, -6, 10 + n.level * 1.5);
    if (strike) { if (n.kind === 'ram') want = speed + 6 + n.level; }
    else if (Math.abs(lat) < abreast + 0.4) { const gap = -al - nose - 1.5; want = Math.min(want, Math.max(0, speed + (gap > 0 ? Math.sqrt(14 * gap) : gap * 2))); }
    const lunge = strike && n.kind === 'pit';
    const look = clamp((lunge ? 3.5 : 6) + d.speed * (lunge ? 0.15 : 0.5), 5, 18), lim = look * (lunge ? 0.7 : 0.4), shift = clamp(L - lat, -lim, lim);
    d.steerAt(dt, q.x + fx * (al + look) - fz * (lat + shift), q.z + fz * (al + look) + fx * (lat + shift), Math.min(want, Math.max(top, speed + 6)), accel + 6, 12, 0.75);
    return true;
  }
}
