import type { XZ } from '../../../../../core/data.ts';
import { dist, type Path } from '../../../graph.ts';
import { clamp, hardness, mix, toward } from '../../../packs/jobs/rules.ts';
import { may } from '../../../peaceful-people/rules.ts';
import { ahead, dot, findCut, unit, type Course, type Cut, type Rng } from './route.ts';

export const SPRINT = 7.5;
export const RATTLED = 0.65, SPENT = 0.3;
export const EARSHOT = 16, LOST = 70, LOSE_IN = 7, LIMIT = 50;

export interface Box { at: XZ; yaw: number; hw: number; hl: number }
export interface Chaser { at: XZ; speed: number; car: boolean;   trying?: boolean;   dir?: XZ;   down?: boolean }
export interface Field {
  clear(a: XZ, b: XZ): boolean;
  open(a: XZ, b: XZ): boolean;
  cars(p: XZ): readonly Box[];
  replan(p: XZ, chaser: XZ, len: number, dir: XZ | undefined, used: Path): Course | null;
}

export type How = 'tackle' | 'cutoff' | 'cornered' | 'talked';
export type Beat =
  | { k: 'dodge'; side: number } | { k: 'stumble' } | { k: 'tired' } | { k: 'spent' } | { k: 'taunt' } | { k: 'go' }
  | { k: 'cut'; cut: Cut } | { k: 'cutgone' } | { k: 'ambush' } | { k: 'rerouted'; course: Course; why: 'stuck' | 'car' | 'more' }
  | { k: 'losing'; on: boolean } | { k: 'buzzed' } | { k: 'swerve' }
  | { k: 'caught'; how: How } | { k: 'escaped'; why: 'hideout' | 'lost' | 'car' };

export function inFrame(b: Box, p: XZ): XZ {
  const s = Math.sin(b.yaw), c = Math.cos(b.yaw), x = p[0] - b.at[0], z = p[1] - b.at[1];
  return [x * c - z * s, -(x * s + z * c)];
}
export const inBox = (b: Box, p: XZ, m: number) => { const [r, f] = inFrame(b, p); return Math.abs(r) < b.hw + m && Math.abs(f) < b.hl + m; };

export class Runner {
  p: XZ; dir: XZ; speed = 0; path: Path; s = 0;
  stamina = 1; t = 0;
    run = 0;
  lost = 0; cut: Cut | null = null;
  over: Beat | null = null;
  shouted = false; hailed = false; buzzed = false; tookCut = false;
  dodges: number;
  readonly k: number;
  private field: Field; private rng: Rng;
  private off = 0; private offTo = 0; private offFor = 0;
  private snag = 0; private mercy = 0; private hold = 0; private slow = 0; private surge = 0; private rest = 2;
  private tripAt: number; private tauntAt = 5; private look = 1; private cutRest = 3; private cuts = 0;
  private grace: number; private catchUp: number; private seated = 0; private left = false; private warned = false;
  private pinned = 0; private feel = 0; private stuck = 0; private mark: XZ; private markT = 0; private replans = 0; private more = 0; private swerved = -9;
  private told = 0; private gap = 0; private afoot = false; private floored = false; private cars: readonly Box[] = [];
  private out: Beat[] = [];
    total: number; private ran = 0;

  constructor(course: Course, field: Field, o: { level: number; rng: Rng; boss?: boolean; gap?: number }) {
    this.field = field; this.rng = o.rng; this.path = course.path; this.total = course.path.length;
    this.p = [...course.path.points[0].at]; this.mark = this.p;
    this.dir = unit(this.p, this.path.sample(3).at);
    this.k = clamp(hardness(o.level) + (o.boss ? 0.25 : 0));
    this.dodges = 2 + Math.round(this.k * 2);
    this.tripAt = 9 + this.rng() * 5;
    this.grace = 4 + Math.max(0, (o.gap ?? 0) - 25) / 9;
    this.catchUp = (o.gap ?? 0) > LOST - 20 ? Math.min(14, ((o.gap ?? 0) - 40) / 6) : 0;
  }

  get remaining() { return this.path.length - this.s; }
  get progress() { return clamp((this.ran + this.s) / Math.max(1, this.total)); }
  get escape() { return clamp(Math.max(this.lost / LOSE_IN, (this.progress - 0.7) / 0.3, (this.t - (LIMIT - 10)) / 10)); }
  get holding() { return this.hold > 0; }
  get winded() { return this.stamina <= SPENT; }
  get reach() { return this.stamina > 0.45 ? 2.4 : mix(4.4, 3.4, this.stamina / 0.45); }
  get canTackle() { return may('tackle') && !this.over && this.afoot && !this.floored && this.run > 3 && this.gap < this.reach && !(this.surge > 0 && this.gap > 2); }
  get canShout() { return !this.over && this.afoot && !this.floored && !this.shouted && this.winded && this.gap >= this.reach && this.gap < EARSHOT; }
  get canHail() { return !this.over && !this.afoot && !this.hailed && this.t > 1.5 && this.gap < 45; }

  pace(gap: number, chaser: number) {
    const fresh = mix(6.4, 6.9, this.k), tired = mix(5.2, 5.7, this.k);
    let v = mix(tired, fresh, clamp((this.stamina - 0.1) / 0.6));
    if (this.run < 5 && gap < 12) return 8.6;
    if (this.stamina > 0.35 && gap < 8 && (this.dodges <= 0 || this.rest > 0)) v = Math.max(v, Math.min(8.4, Math.max(7.6, chaser + 0.5)));
    if (gap > 22 && chaser > 3 && !this.cut) v = Math.min(v, gap > 34 ? 4.4 : 5.4);
    return v;
  }

  tackle() { if (this.canTackle) this.finish({ k: 'caught', how: 'tackle' }); return this.flush(); }
  shout() {
    if (!this.canShout) return false;
    this.shouted = true; this.finish({ k: 'caught', how: 'talked' });
    return true;
  }
  hail() { if (!this.canHail) return false; this.hailed = true; this.hold = 4; this.grace += 4; return true; }

  flush() { const o = this.out; this.out = []; return o; }
  private finish(b: Beat) { if (this.over) return; this.over = b; this.dropCut(); this.out.push(b); }
  private dropCut() { if (this.cut) { this.cut = null; this.out.push({ k: 'cutgone' }); } }

  tick(dt: number, c: Chaser): Beat[] {
    if (this.over || dt <= 0) return this.flush();
    this.t += dt;
    const gap = (this.gap = dist(this.p, c.at));
    this.afoot = !c.car; this.chaser = c.at; this.floored = !!c.down;
    this.hold -= dt; this.slow -= dt; this.surge -= dt; this.rest -= dt; this.offFor -= dt;
    if (this.offFor <= 0) this.offTo = 0;
    if ((this.feel -= dt) <= 0) { this.feel = 0.25; this.cars = this.field.cars(this.p); this.sense(c, gap, 0.25); if (this.over) return this.flush(); }

    let want: number;
    if (c.car) {
      this.seated += dt;
      const waiting = this.seated < this.grace;
      want = waiting ? (gap < 16 ? 6.5 : 2.2) : 6.6;
      if (!waiting && !this.left) { this.left = true; this.out.push({ k: 'go' }); }
      if (waiting && this.t > this.tauntAt && gap > 10) { this.tauntAt = this.t + 6; this.out.push({ k: 'taunt' }); }
      this.stamina = Math.max(0.75, this.stamina - dt / 80);
    } else {
      if (this.hold > 0 && (gap < 11 || this.run > 0.8)) this.hold = 0;
      this.run += dt; this.seated = Math.max(this.seated, this.grace - 2);
      this.snag = c.trying && c.speed < 2 ? this.snag + dt : Math.max(0, this.snag - dt * 0.5);
      want = this.pace(gap, c.speed);
      if (this.snag > 0.8 && this.mercy < 6 && gap > 10) { this.mercy += dt; want = Math.min(want, 2.5); }
      const press = gap < 16 ? 1.25 : gap < 30 ? 1 : 0.6;
      this.stamina = Math.max(0, this.stamina - (dt * press) / mix(30, 36, this.k));
      if (this.told === 0 && this.stamina <= RATTLED) { this.told = 1; this.out.push({ k: 'tired' }); }
      if (this.told === 1 && this.winded) { this.told = 2; this.out.push({ k: 'spent' }); }
      if (gap < 6 && this.dodges > 0 && this.rest <= 0 && this.stamina > 0.2 && this.run > 2.5 && this.slow <= 0 && !this.tookCut && !this.front(c.at)) this.dodge(c);
      else if (this.run > this.tripAt && gap > 13 && gap < 35 && this.surge <= 0 && !this.tookCut) { this.tripAt = this.run + 12 + this.rng() * 6; this.slow = 0.9; this.out.push({ k: 'stumble' }); }
      else if (this.t > this.tauntAt && gap > 8 && gap < 25 && this.stamina > 0.5) { this.tauntAt = this.t + 8; this.out.push({ k: 'taunt' }); }
      if (gap < 1.5 && this.run > 3 && !this.floored) { this.finish({ k: 'caught', how: this.front(c.at) && this.run > 4 ? 'cutoff' : may('tackle') ? 'tackle' : 'cornered' }); return this.flush(); }
    }
    if (this.surge > 0) want = Math.max(want, 9.2);
    if (this.slow > 0) want = Math.min(want, 3);
    if (!c.car && this.catchUp > 0) { this.catchUp = gap < LOST - 20 ? 0 : this.catchUp - dt; if (this.catchUp > 0) want = Math.min(want, 2.5); }
    if (this.hold > 0) want = 0;
    this.move(dt, want);

    const free = c.car ? this.seated > this.grace : this.catchUp <= 0;
    this.lost = free && gap > LOST ? this.lost + dt : Math.max(0, this.lost - dt * 1.5);
    if (this.lost > 0.5 && !this.warned) { this.warned = true; this.out.push({ k: 'losing', on: true }); }
    if (this.lost <= 0 && this.warned) { this.warned = false; this.out.push({ k: 'losing', on: false }); }
    if (this.lost >= LOSE_IN) this.finish({ k: 'escaped', why: c.car ? 'car' : 'lost' });
    else if (this.t > LIMIT) this.finish(!c.car && gap < 12 ? { k: 'caught', how: 'cornered' } : { k: 'escaped', why: c.car ? 'car' : 'lost' });
    else if (this.path.length - this.s < 1.5) {
      const pressing = !c.car && gap < 20;
      if (pressing && this.more < 2 && this.t < LIMIT - 8 && this.reroute(c.at, 70, this.dir, 'more')) this.more++;
      else if (!c.car && gap < 10) this.finish({ k: 'caught', how: 'cornered' });
      else this.finish({ k: 'escaped', why: c.car ? 'car' : 'hideout' });
    }
    return this.flush();
  }

  front(q: XZ) { return dot(unit(this.p, q), this.dir) > 0.5; }

  private dodge(c: Chaser) {
    const r: XZ = [-this.dir[1], this.dir[0]], rel: XZ = [c.at[0] - this.p[0], c.at[1] - this.p[1]];
    const first = Math.abs(dot(rel, r)) > 0.4 ? -Math.sign(dot(rel, r)) : this.rng() < 0.5 ? 1 : -1;
    this.rest = 4;
    for (const side of [first, -first]) {
      const base = this.path.sample(this.s + 5), to = ahead(base.at, [-base.dz, base.dx], side * 2.4);
      if (!this.free(this.p, to)) continue;
      this.dodges--; this.offTo = side * 2.4; this.offFor = 1.4; this.surge = 2.8;
      this.stamina = Math.max(0, this.stamina - 0.07);
      this.out.push({ k: 'dodge', side });
      return;
    }
  }

  private sense(c: Chaser, gap: number, dt: number) {
    if (c.car) {
      this.dropCut();
      const closing = c.speed > 4 && c.dir && dot(c.dir, unit(c.at, this.p)) > 0.6;
      if (closing && gap < 16) {
        if (!this.buzzed && this.t > 5 && gap < 9 && c.speed > 6) { this.buzzed = true; this.out.push({ k: 'buzzed' }); }
        if (this.t - this.swerved > 5) {
          this.swerved = this.t; this.hold = 0;
          const r: XZ = [-c.dir![1], c.dir![0]], side = dot(r, unit(c.at, this.p)) >= 0 ? 1 : -1;
          this.reroute(c.at, Math.max(60, this.path.length - this.s), [r[0] * side, r[1] * side], 'car');
          this.surge = 1.5; this.out.push({ k: 'swerve' });
        }
      }
      return;
    }
    if (this.run < 6 && gap < 14 && this.replans < 2 && this.t - this.swerved > 2 && this.front(c.at)) {
      this.swerved = this.t; this.replans++;
      if (this.reroute(c.at, Math.max(120, this.remaining), unit(c.at, this.p), 'stuck')) { this.surge = 1.5; return; }
    }
    if (gap < 9 && this.run > 3) {
      const away = unit(c.at, this.p), a0 = Math.atan2(away[1], away[0]);
      let ways = 0;
      for (const da of [0, 0.8, -0.8, 1.5, -1.5]) if (this.free(this.p, ahead(this.p, [Math.cos(a0 + da), Math.sin(a0 + da)], 4))) ways++;
      const on = this.path.project(c.at, this.s, this.s + 14), blocked = on.s > this.s + 1 && on.d < 3.5 && this.front(c.at);
      this.pinned = ways <= 1 || (blocked && this.run > 5) ? this.pinned + dt : Math.max(0, this.pinned - dt);
      if (this.pinned >= (blocked ? 0.5 : 1)) { this.finish({ k: 'caught', how: blocked ? 'cutoff' : 'cornered' }); return; }
    } else this.pinned = 0;

    if (this.cut) {
      if (!this.tookCut && dist(c.at, this.cut.at) < 5 && this.cut.s > this.s + 3) { this.tookCut = true; this.out.push({ k: 'ambush' }); }
      if (this.tookCut) {
        if (gap < 18) { this.finish({ k: 'caught', how: 'cutoff' }); return; }
        if (dist(c.at, this.cut.at) > 14 && !this.front(c.at)) { this.tookCut = false; this.dropCut(); this.cutRest = this.run + 5; }
      } else if (this.cut.s < this.s + 6) { this.dropCut(); this.cutRest = this.run + 5; }
    } else if (this.run > this.cutRest && this.cuts < 2 && gap > 6 && gap < 35 && (this.look -= dt) <= 0) {
      this.look = 0.75;
      const cut = findCut(this.path, this.s, c.at, SPRINT * 0.92, Math.max(5, this.pace(gap, c.speed)), (a, b) => this.field.open(a, b));
      if (cut) { this.cut = cut; this.cuts++; this.out.push({ k: 'cut', cut }); }
    }
  }

  private reroute(chaser: XZ, len: number, dir: XZ | undefined, why: 'stuck' | 'car' | 'more') {
    const n = this.field.replan(this.p, chaser, len, dir, this.path);
    if (!n || n.path.length < 15) return false;
    this.adopt(n);
    this.out.push({ k: 'rerouted', course: n, why });
    return true;
  }
  adopt(n: Course) {
    this.dropCut(); this.tookCut = false;
    this.ran += this.s; this.path = n.path; this.s = n.path.project(this.p, 0, 10).s;
    this.total = this.ran + n.path.length; this.off = this.offTo = 0;
  }
  mend(path: Path) {
    const cut = this.cut;
    this.path = path; this.s = path.project(this.p, 0, Math.min(path.length, 60)).s; this.total = this.ran + path.length;
    if (cut) { const q = path.project(cut.at); if (q.d < 4) cut.s = q.s; else { this.tookCut = false; this.dropCut(); } }
  }

  private free(a: XZ, b: XZ) {
    if (!this.field.clear(a, b)) return false;
    for (const box of this.cars) if (inBox(box, b, 0.35) && !inBox(box, a, 0.35)) return false;
    return true;
  }

  private move(dt: number, want: number) {
    this.speed = toward(this.speed, want, (want > this.speed ? 14 : 16) * dt);
    if (this.speed < 0.05) { this.mark = this.p; this.markT = 0; return; }
    const step = this.speed * dt;
    const here = this.path.project(this.p, Math.max(0, this.s - 2), this.s + 6);
    this.s = Math.max(this.s, here.s);
    if (here.d > 3 + Math.abs(this.off)) this.s = here.s;
    this.off = toward(this.off, this.offTo, 4.5 * dt);
    const q = this.path.sample(this.s + 1.6 + Math.abs(this.off) * 0.5);
    let goal: XZ = this.off ? [q.at[0] - q.dz * this.off, q.at[1] + q.dx * this.off] : q.at;
    if (this.off && !this.free(this.p, goal)) { goal = q.at; this.offTo = 0; this.off = toward(this.off, 0, 6 * dt); }
    let d = unit(this.p, goal);
    d = this.round(d);
    const next = ahead(this.p, d, Math.min(step, Math.max(0.02, dist(this.p, goal)) + 0.05));
    let moved = false;
    if (this.free(this.p, next)) { this.p = next; moved = true; }
    else {
      const a0 = Math.atan2(d[1], d[0]);
      for (const da of [0.5, -0.5, 1, -1, 1.5, -1.5]) {
        const e: XZ = [Math.cos(a0 + da), Math.sin(a0 + da)], n = ahead(this.p, e, step);
        if (this.free(this.p, n)) { this.p = n; d = e; moved = true; break; }
      }
    }
    if (moved) { const u = Math.min(1, dt * 10); this.dir = unit([0, 0], [this.dir[0] + (d[0] - this.dir[0]) * u, this.dir[1] + (d[1] - this.dir[1]) * u]); }
    if ((this.markT += dt) > 1) {
      const crept = dist(this.mark, this.p) < Math.min(1.2, want * 0.4);
      this.mark = this.p; this.markT = 0;
      this.stuck = crept ? this.stuck + 1 : 0;
      if (crept) {
        if (this.replans < 4 && this.reroute(this.chaser, Math.max(50, this.path.length - this.s), undefined, 'stuck')) this.replans++;
        else if (this.stuck >= 2) this.finish(this.afoot ? { k: 'caught', how: 'cornered' } : { k: 'escaped', why: 'car' });
      }
    }
  }
  private chaser: XZ = [0, 0];

  private round(d: XZ): XZ {
    for (const b of this.cars) {
      if (dist(b.at, this.p) > b.hl + 5) continue;
      const inside = inBox(b, this.p, 0.3);
      if (inside) {
        const [r, f] = inFrame(b, this.p), s = Math.sin(b.yaw), c = Math.cos(b.yaw);
        const pr = b.hw + 0.3 - Math.abs(r), pf = b.hl + 0.3 - Math.abs(f);
        const out: XZ = pr < pf ? [c * Math.sign(r || 1), -s * Math.sign(r || 1)] : [-s * Math.sign(f || 1), -c * Math.sign(f || 1)];
        return unit([0, 0], [d[0] * 0.4 + out[0], d[1] * 0.4 + out[1]]);
      }
      if (this.via && dist(this.via.b, b.at) < 1) {
        if (dist(this.p, this.via.at) > 0.4 && (this.via.t -= 1) > 0) return unit(this.p, this.via.at);
        this.via = null;
      }
      if (![0.5, 1.2, 2].some((m) => inBox(b, ahead(this.p, d, m), 0.5))) continue;
      const s = Math.sin(b.yaw), c = Math.cos(b.yaw), on = this.path.sample(this.s + b.hl * 2 + 4).at;
      let best: XZ | null = null, cost = Infinity;
      for (const [i, j] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const r = i * (b.hw + 0.9), f = j * (b.hl + 0.9), q: XZ = [b.at[0] + r * c - f * s, b.at[1] - r * s - f * c], l = dist(this.p, q);
        if (l < 0.8) continue;
        let hit = false;
        for (let m = 0.3; m < l && !hit; m += 0.4) hit = inBox(b, ahead(this.p, unit(this.p, q), m), 0.4);
        if (hit || !this.field.clear(this.p, q)) continue;
        const k = l + dist(q, on) + (dot(unit(this.p, q), this.dir) < -0.3 ? 6 : 0);
        if (k < cost) { cost = k; best = q; }
      }
      if (best) { this.via = { b: b.at, at: best, t: 240 }; return unit(this.p, best); }
    }
    return d;
  }
  private via: { b: XZ; at: XZ; t: number } | null = null;
}
