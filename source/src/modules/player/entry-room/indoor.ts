import type { V3 } from '../../../core/physics.ts';
import type { Feet } from '../brawl/api.ts';
import { holdOf } from '../entry-struggle/control.ts';
import type { Dodge, Field, Part } from '../fray/api.ts';
import type { Foe } from '../melee/foe.ts';
import { clamp, wrap, yawOf, type Move } from '../melee/rules.ts';
import { elbows, mine, theirs } from './blows.ts';
import { dodge } from './dodge.ts';
import { FloorMap } from './map.ts';
import { bumped, drives, grouped, outer, stood } from './others.ts';
import { Probe } from './probe.ts';

const NARROW = 2.1;
const SNUG = 3;
const slew = (v: number, to: number, by: number) => v + clamp(to - v, -by, by);

interface Walker {
  f: Foe; n: number;
  k: number; look: number;
  direct: boolean;
  led: boolean;
  tx: number; tz: number; aim: number;
  v: number; shown: number;
  sx: number; sz: number; stall: number; stalls: number; freed: number; seen: number; rest: number; waited: number;
  queued: boolean; queue: number; spent: number;
  gate: V3 | null; gap: number;
  fore: Foe | null;
  shaken: number;
  eyes: V3;
  goal: V3 | null; invite: boolean; idle: number; seek: number; draw: number; cool: number; draws: number;
  feet: Feet; ahead: number; drift: number; steering: boolean;
  last: Move | null;
  snug: boolean; lean: number; leanAt: number;
  width: number; side: number; sideUntil: number;
}

const ours = (f: Foe | null | undefined): f is Foe => !!f && !!f.mind && !f.timid;

export class Indoor implements Part {
  private F: Field;
  private P: Probe;
  private map: FloorMap;
  private all = new Map<Foe, Walker>();
  private n = 0;
  private seed = 12345;
  private reach = 6;
  private clock = 0; private on = false; private relined = false; private many = false;
  private mineLast: Move | null = null;

  constructor(F: Field) { this.F = F; this.P = new Probe(F.ground); this.map = new FloorMap(this.P); }

  private rnd() { this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0; return this.seed / 4294967296; }
  private get me() { return this.F.player.position; }
  private get live() { return this.on && this.F.inside; }

  private of(f: Foe) {
    let w = this.all.get(f);
    if (!w) {
      const p = f.position;
      w = { f, n: this.n++, k: -1, look: 0, direct: true, led: false, tx: p.x, tz: p.z, aim: 0, v: 0, shown: 0, sx: p.x, sz: p.z, stall: 0, stalls: 0, freed: 0, seen: 0, rest: 0, waited: 0, queued: false, queue: 0, spent: 0, gate: null, gap: 0, fore: null, shaken: 0,
        eyes: { x: 0, y: 0, z: 0 }, goal: null, invite: false, idle: 0, seek: 0.2, draw: 0, cool: 0, draws: 0, feet: { keep: 1.5, drift: 0, pace: 1, ahead: 0 }, ahead: 0, drift: 0, steering: false, last: null, snug: false, lean: 0, leanAt: 0, width: 9, side: 0, sideUntil: 0 };
      this.all.set(f, w);
    }
    return w;
  }

  joined(f: Foe) {
    if (!this.F.inside) return;
    this.seed = (this.seed ^ Math.imul((f.body.id | 0) + 1 + this.n, 2654435761)) >>> 0;
    if (this.on && this.F.foes.every((o) => o === f)) this.off();
  }
  private off() { this.on = false; this.map.reset(); this.all.clear(); this.reach = 5.5; }

  tick(dt: number) {
    const F = this.F;
    if (!F.inside || !F.ground?.floorAt || !F.foes.some(ours)) {
      if (this.on) this.off();
      return;
    }
    this.on = true;
    this.clock += dt;
    for (const f of this.all.keys()) if (f.ended) this.all.delete(f);
    let reach = 5.5, hurry = !this.map.live, seek: V3 | undefined;
    for (const f of F.foes) {
      if (!ours(f)) continue;
      const w = this.of(f), d = f.dist;
      if (d > 16) { w.k = -1; w.gate = null; w.queued = false; w.direct = true; continue; }
      reach = Math.max(reach, d + 3);
      if (!w.direct && !this.map.reaches(w.k)) { hurry = true; seek ??= f.position; if (!this.map.growing && this.map.live) this.reach = Math.min(20, Math.max(this.reach, reach) + 3); }
      w.rest -= dt; w.cool -= dt; w.spent -= dt; w.seek -= dt;
      if ((w.look -= dt) <= 0) { w.look = (this.F.foes.length > 1 ? 0.15 : 0.2) + (w.n % 3) * 0.02; this.survey(w); }
    }
    if (this.relined) { this.relined = false; this.line(); }
    if (this.map.live && reach < 8) this.reach = Math.max(5.5, this.reach - dt * 0.5);
    this.map.update(this.me, Math.max(reach, this.reach), Math.round((hurry ? 100 : 30) * clamp(dt * 60, 1, 1.5)), dt, seek);
    this.many = grouped(F);
    for (const w of this.all.values()) {
      if (w.f.g.sinceHit < 0.5 && bumped(w.f)) w.shaken = this.clock + 1.2;
      this.rein(w, dt);
    }
  }

  private survey(w: Walker) {
    const p = w.f.position, me = this.me, d = w.f.dist, M = this.map;
    w.k = M.near(p);
    if (d < 0.9) w.direct = true;
    else {
      const cut = Math.min(0.35, d * 0.3) / d, ex = me.x - (me.x - p.x) * cut, ez = me.z - (me.z - p.z) * cut;
      const level = Math.abs(me.y - p.y) < 0.4;
      w.direct = level ? this.P.wide(p.x, p.y, p.z, ex, me.y, ez, w.led ? 0.22 : 0.12) : M.reaches(w.k) ? M.length(w.k) < d * 1.5 + 0.5 && this.P.open(p.x, p.y, p.z, ex, me.y, ez) : true;
      if (!w.direct && level && (d < 1.8 || w.f.state === 'circle') && !w.led && this.P.open(p.x, p.y, p.z, ex, me.y, ez)) w.direct = true;
      if (w.direct && M.crosses(p.x, p.z, ex, ez)) w.direct = false;
    }
    w.width = 9;
    if (w.k >= 0 && d > 0.3 && this.F.foes.length > 1) {
      const [ux, uz] = this.heading(w);
      w.width = M.across(w.k, ux, uz);
    }
    this.gateOf(w);
    this.relined = true;
  }

  private heading(w: Walker): [number, number] {
    const p = w.f.position, me = this.me, M = this.map;
    let x = me.x, z = me.z;
    if (!w.direct && M.reaches(w.k)) { let k = w.k; for (let i = 0; i < 3 && M.step(k) >= 0; i++) k = M.step(k); x = M.x(k); z = M.z(k); }
    const l = Math.hypot(x - p.x, z - p.z) || 1;
    return [(x - p.x) / l, (z - p.z) / l];
  }


  private gateOf(w: Walker) {
    const M = this.map, p = w.f.position, me = this.me, d = w.f.dist;
    w.gate = null; w.gap = 0;
    if (this.F.foes.length < 2 || w.k < 0 || d > 10) return;
    if (w.width < NARROW) { w.gate = { x: p.x, y: p.y, z: p.z }; return; }
    const most = Math.min(d, 3);
    let k = w.k;
    for (let s = 0.3; s <= most; s += 0.3) {
      let ux: number, uz: number, at: number;
      if (w.direct || !M.reaches(w.k)) { ux = (me.x - p.x) / d; uz = (me.z - p.z) / d; at = M.index(p.x + ux * s, p.z + uz * s); }
      else {
        if (M.step(k) < 0) break;
        k = M.step(k); at = k;
        let e = k; for (let i = 0; i < 3 && M.step(e) >= 0; i++) e = M.step(e);
        const hx = M.x(e) - M.x(k), hz = M.z(e) - M.z(k), hl = Math.hypot(hx, hz);
        if (!hl) break;
        ux = hx / hl; uz = hz / hl;
      }
      if (at >= 0 && M.reaches(at) && M.across(at, ux, uz) < NARROW) { w.gate = { x: M.x(at), y: M.height(at), z: M.z(at) }; w.gap = s; return; }
    }
  }

  private line() {
    const list = [...this.all.values()].filter((w) => w.gate && w.f.up && w.f.fights);
    const rank = (w: Walker) => (w.gap === 0 ? 0 : 10) + w.f.dist - (w.queued ? 0 : 0.6) - (w.f.attacking || w.f.closing ? 5 : 0) - (w.spent > 0 ? 20 : 0);
    list.sort((a, b) => rank(a) - rank(b) || a.n - b.n);
    const going: Walker[] = [];
    for (const w of this.all.values()) if (!list.includes(w)) { w.queued = false; w.queue = 0; }
    for (const w of list) {
      const p = w.f.position, g = w.gate!;
      let wait = false;
      w.fore = null;
      if (w.spent <= 0 && w.f.dist > 1.3 && !w.f.attacking && !w.f.closing && w.f.exposed <= 0) for (const o of going) {
        const q = o.f.position, h = o.gate!, od = Math.hypot(q.x - p.x, q.z - p.z), between = Math.hypot(g.x - h.x, g.z - h.z);
        if (w.gap === 0) {
          if (od < (w.queued ? 2.6 : 1.7) && o.f.dist < w.f.dist - 0.3 && this.before(w, q, w.queued ? 1.1 : 0.9)) { wait = true; w.fore = o.f; break; }
          continue;
        }
        if (between > 2 || Math.abs(g.y - h.y) > 1) continue;
        const hold = o.gap === 0 && o.f.dist < 1.6 ? 1.3 : 2.3;
        if (w.gap < hold + (w.queued ? 0.5 : 0) && (o.gap > 0 || between < 1.2 || this.before(w, q, 0.7))) wait = true;
        if (wait) break;
      }
      if (!wait && w.spent <= 0 && w.gap > 0 && w.gap < 1.6 && !w.f.attacking && !w.f.closing) for (const o of this.F.foes) {
        if (o !== w.f && o.up && o.dist < w.f.dist && Math.hypot(o.position.x - g.x, o.position.z - g.z) < (w.queued ? 1.2 : 1) && this.before(w, o.position, 0.6)) { wait = true; break; }
      }
      w.queued = wait;
      if (!wait) { w.queue = 0; going.push(w); }
    }
  }

  private before(w: Walker, q: V3, half: number) {
    const p = w.f.position, me = this.me, d = w.f.dist || 1, ux = (me.x - p.x) / d, uz = (me.z - p.z) / d, ox = q.x - p.x, oz = q.z - p.z, along = ox * ux + oz * uz;
    return along > 0 && along < d && Math.abs(oz * ux - ox * uz) < half;
  }


  strays(f: Foe, dt: number) {
    if (!this.live || !ours(f)) return false;
    const w = this.of(f), M = this.map, p = f.position, d = f.dist;
    if (this.many) this.rein(w, dt);
    if (!f.fights || d > 16 || w.rest > 0 || f.answering || f.closing || f.exposed > 0 || stood(this.F, f) || (f.arena.owed && f.arena.mark === f)) return this.drop(w);
    if (w.queued) {
      const most = f.body.officer ? 1 : w.fore ? 4 : 3;
      if ((w.queue += dt) > most) { w.queued = false; w.queue = 0; w.spent = w.fore ? 5 : 3; w.fore = null; return this.drop(w); }
      this.settle(w, 1);
      this.hold(w, dt);
      return true;
    }
    if (w.direct && !w.led && d > 1.6 && (f.state === 'approach' || (d > 2.4 && this.F.foes.length === 1 && !f.body.officer && f.t > 1 && !w.goal && !f.mind!.tactics.mending))) {
      if (Math.hypot(p.x - w.sx, p.z - w.sz) > 0.3 || this.clock - w.seen > 0.2) { w.sx = p.x; w.sz = p.z; w.stall = 0; }
      else if ((w.stall += dt) > (f.state === 'approach' ? 0.6 : 1.6) && M.reaches(w.k)) {
        w.stall = 0;
        M.bar(p.x + ((this.me.x - p.x) / d) * 0.7, p.z + ((this.me.z - p.z) / d) * 0.7, 0.6);
        w.direct = false; w.look = 0.1;
      }
    }
    w.seen = this.clock;
    if (w.direct && w.led && f.state === 'approach' && d > (this.many ? 3.4 : 2.2) && !f.body.approach) { w.tx = this.me.x; w.tz = this.me.z; w.aim = 1; }
    else if (w.direct) return this.drop(w);
    if (!M.reaches(w.k)) {
      w.k = M.near(p);
      if (!M.reaches(w.k)) {
        if (f.state === 'approach' && M.live && M.growing && (w.waited += dt) < 0.5) { this.hold(w, dt); return true; }
        return this.drop(w);
      }
    }
    if (!w.led) {
      if (f.state === 'circle') {
        const len = M.length(w.k);
        if (d < 1.2 || len > 9 || this.clock < w.shaken || (outer(this.F, f) && len > d + 1.5 && this.P.ray(p.x, p.y + 1.3, p.z, this.me.x, this.me.y + 1.3, this.me.z))) return false;
        f.set('approach');
      }
      w.led = true; w.aim = 0; w.stall = 0; w.sx = p.x; w.sz = p.z; w.waited = 0;
      w.v = Math.max(w.v, 3);
    }
    if (!w.direct && (w.aim -= dt) <= 0) { w.aim = 0.12; w.k = M.near(p); if (!M.reaches(w.k)) return this.drop(w); this.steer(w); }
    let dx = w.tx - p.x, dz = w.tz - p.z;
    const l = Math.hypot(dx, dz);
    if (l < 0.15) { w.aim = 0; if (l < 0.02) return this.drop(w); }
    dx /= l; dz /= l;
    if (f.body.shuns?.(p.x + dx * 0.4, p.z + dz * 0.4)) { w.rest = 2; return this.drop(w); }

    if (Math.hypot(p.x - w.sx, p.z - w.sz) > 0.3) { w.sx = p.x; w.sz = p.z; w.stall = 0; if ((w.freed += 0.3) > 2) { w.freed = 0; w.stalls = 0; } }
    else if ((w.stall += dt) > 0.45) {
      w.stall = 0; w.aim = 0;
      M.bar(p.x + dx * 0.6, p.z + dz * 0.6, 0.5); w.direct = false; w.look = 0.1;
      if (++w.stalls > 4) { w.stalls = 0; w.rest = 2.5; return this.drop(w); }
    }
    const top = d > 5 ? 4.8 : 3.4, bend = Math.abs(wrap(yawOf(dx, dz) - f.body.yaw));
    w.v = slew(w.v, top * (bend > 1.8 ? 0.7 : 1), 16 * dt);
    let vx = dx * w.v, vz = dz * w.v;
    for (const o of this.F.foes) {
      if (o === f || !o.up) continue;
      const ox = p.x - o.position.x, oz = p.z - o.position.z, od = Math.hypot(ox, oz);
      if (od < 0.9 && od > 0.01) { vx += (ox / od) * (0.9 - od) * 3; vz += (oz / od) * (0.9 - od) * 3; }
    }
    this.face(f, yawOf(dx, dz), 9, dt);
    const ox = p.x, oz = p.z;
    f.walk(vx, vz, dt);
    const v = Math.hypot(p.x - ox, p.z - oz) / dt;
    w.shown += (v - w.shown) * Math.min(1, dt * 10);
    f.doll.stance = 'none'; this.watch(w);
    f.body.play(w.shown > 2.4 ? 'run' : 'walk', w.shown);
    return true;
  }

  private drop(w: Walker) { if (!w.steering) w.ahead = 0; w.led = false; w.v = 0; w.shown = 0; return false; }
  private watch(w: Walker) { const me = this.me; w.eyes.x = me.x; w.eyes.y = me.y + 1.55; w.eyes.z = me.z; w.f.doll.look = w.eyes; }
  private face(f: Foe, to: number, rate: number, dt: number) {
    const d = wrap(to - f.body.yaw), m = Math.min(Math.abs(d), (Math.abs(d) * rate + 1) * dt);
    f.body.yaw = wrap(f.body.yaw + Math.sign(d) * m);
  }
  private hold(w: Walker, dt: number) {
    const f = w.f, p = f.position, me = this.me;
    if (w.led || w.steering) w.ahead = 0;
    w.led = false; w.v = w.shown = 0; w.steering = false;
    const d = f.dist || 1, o = w.fore;
    let v = 0;
    if (w.queued && o) {
      const gap = Math.hypot(o.position.x - p.x, o.position.z - p.z);
      v = gap < 1.1 && d < 3 ? -1 : gap > 1.7 && d > 2.2 && w.direct ? 1.2 : 0;
    }
    w.ahead = slew(w.ahead, v, 8 * dt);
    f.walk(((me.x - p.x) / d) * w.ahead, ((me.z - p.z) / d) * w.ahead, dt);
    this.face(f, yawOf(me.x - p.x, me.z - p.z), 7, dt);
    this.watch(w);
    if (w.queued) { f.doll.stance = f.guarding ? 'block' : 'guard'; f.body.play('guard', 0); }
    else { f.doll.stance = 'none'; f.body.play('idle', 0); }
  }

  private steer(w: Walker) {
    const M = this.map, p = w.f.position, me = this.me;
    let k = M.step(w.k);
    if (k < 0) { w.tx = me.x; w.tz = me.z; return; }
    let best = k; const first = k;
    for (let i = 0; i < 14 && M.step(k) >= 0; i++) {
      k = M.step(k);
      const x = M.x(k), z = M.z(k);
      if (M.joins(p.x, p.z, x, z)) best = k;
      else if (i > 3 && best !== k && Math.hypot(x - M.x(best), z - M.z(best)) > 1.2) break;
    }
    if (best !== first && !this.P.wide(p.x, p.y, p.z, M.x(best), M.height(best), M.z(best), 0.2)) {
      let k2 = first, ok = first;
      for (let i = 0; i < 14 && k2 !== best && k2 >= 0; i++) {
        k2 = M.step(k2);
        if (k2 < 0 || !this.P.open(p.x, p.y, p.z, M.x(k2), M.height(k2), M.z(k2))) break;
        if (i % 2 === 1 || k2 === best) { if (!this.P.wide(p.x, p.y, p.z, M.x(k2), M.height(k2), M.z(k2), 0.16)) break; ok = k2; }
      }
      best = ok;
    }
    if (M.step(best) < 0) { w.tx = me.x; w.tz = me.z; } else { w.tx = M.x(best); w.tz = M.z(best); }
  }


  private find(w: Walker, back: boolean): V3 | null {
    const M = this.map, p = w.f.position, me = this.me, d = w.f.dist || 1;
    if (w.k < 0 || M.root < 0) return null;
    const here = M.breadth(w.k), mine = M.breadth(M.root);
    if (Math.min(here, mine) >= SNUG) return null;
    const air = M.air(w.k);
    let best = -1, top = 0;
    M.around(w.k, 5, (k, walked) => {
      const r = M.room(k);
      if (r < 0.85 || Math.abs(M.height(k) - p.y) > 0.4) return;
      const x = M.x(k), z = M.z(k), dm = Math.hypot(x - me.x, z - me.z), dp = Math.hypot(x - p.x, z - p.z);
      if (dm < 1.2 || dm > (back ? 4.2 : 2.5) || dp < 0.7 || walked > dp * 1.6 + 0.8) return;
      const cos = ((x - me.x) * (p.x - me.x) + (z - me.z) * (p.z - me.z)) / (dm * d);
      if (cos < (back ? 0 : -0.3)) return;
      const s = Math.min(r, 2) * 1.5 - dp * 0.25 - Math.max(0, dm - 2.4) * 0.4 + cos * 0.3;
      if (s > top && (M.breadth(k) > here + 0.9 || M.air(k) > air + 0.35)) { top = s; best = k; }
    });
    if (best < 0 || w.f.body.shuns?.(M.x(best), M.z(best))) return null;
    return { x: M.x(best), y: M.height(best), z: M.z(best) };
  }

  private lean(w: Walker, dx: number, dz: number) {
    const M = this.map, p = w.f.position;
    const at = (s: number) => { const x = p.x - dz * s, z = p.z + dx * s; return M.joins(p.x, p.z, x, z) ? M.air(M.index(x, z)) : 0; };
    const r = at(0.9), l = at(-0.9);
    return Math.abs(r - l) < 0.3 ? 0 : r > l ? 1 : -1;
  }

  feet(f: Foe, g: Feet | null, dt: number) {
    if (!this.live || !g || !ours(f)) return g;
    const w = this.of(f), p = f.position, me = this.me, d = Math.max(f.dist, 0.05), T = f.mind!.tactics;
    const dx = (me.x - p.x) / d, dz = (me.z - p.z) / d;
    const pace = g.pace || 1, base = g.ahead !== undefined ? g.ahead * pace : clamp((d - g.keep) * 3, -1.6, 2) * pace;
    const owed = f.exposed > 0 || (!!f.arena.owed && f.arena.mark === f);
    this.rein(w, dt);
    if (f.closing || owed || T.feinting || w.k < 0 || stood(this.F, f)) { w.steering = false; if (owed || f.closing) this.settle(w, 1); return g; }

    let fwd = base, lat = g.drift, on = false;
    const [wx, wz, ws] = this.F.wish(), toward = ws > 0 ? -(wx * dx + wz * dz) : 0;
    if (this.many && !f.body.officer && (d > 1.6 || (Math.hypot(base, lat) < 0.6 && this.inWay(w))) && this.followed(w)) {
      this.settle(w, 1);
      fwd = d > 1.6 ? 1.8 : 0; lat = d < 2.4 ? this.aside(w, dx, dz, lat) * 1.4 : 0; on = true;
    } else if (this.many || f.body.officer || this.clock < w.shaken) {
      this.settle(w, 1);
    } else if (!T.mending) {
      if (!w.goal && w.cool <= 0 && w.seek <= 0 && toward > -0.3 && this.F.melee.action !== 'attack') {
        w.seek = 0.4;
        w.snug = Math.min(this.map.breadth(w.k), this.map.breadth(this.map.root)) < SNUG;

        w.invite = toward > 0.5 || (w.draws === 0 && f.scripted);
        w.goal = this.find(w, w.invite);
        if (!w.goal && w.invite) { w.invite = false; w.goal = this.find(w, false); }
        if (w.goal) { w.draw = w.invite ? (w.draws ? 1.6 : 1.5) : 1.6; w.idle = 0; if (w.invite) w.draws++; }
      }
      if (w.goal) {
        const gx = w.goal.x - p.x, gz = w.goal.z - p.z, gl = Math.hypot(gx, gz), far = Math.hypot(w.goal.x - me.x, w.goal.z - me.z);
        w.draw -= toward > 0.5 ? dt * 0.35 : dt;
        const swung = this.F.melee.action === 'attack';
        if (gl < 0.3 || w.draw <= 0 || w.idle > 0.45 || far > 4.5 || toward < -0.5 || swung) this.settle(w, gl < 0.3 || swung ? 2 : w.idle > 0.45 ? 5 : 3);
        else {
          const sp = clamp(gl * 3, 0.9, 1.9), ux = (gx / gl) * sp, uz = (gz / gl) * sp;
          fwd = ux * dx + uz * dz; lat = -ux * dz + uz * dx;
          const most = w.invite ? (toward > 0.5 ? 2.4 : 2.5) : Math.max(1.9, Math.min(2.3, g.keep + 0.3));
          if (fwd < 0 && d > most - 0.4) fwd *= clamp((most - d) / 0.4, 0, 1);
          if (fwd > 0 && d < 1.25) fwd = Math.min(fwd, (d - 1.15) * 3);
          if (d > most + 0.2) fwd = Math.max(fwd, (d - most) * 3);
          w.idle = Math.hypot(fwd, lat) < 0.6 ? w.idle + dt : Math.max(0, w.idle - dt);
          on = true;
        }
      }
      if (!on && w.snug) {
        if (this.clock > w.leanAt) { w.leanAt = this.clock + 0.6; w.lean = this.lean(w, dx, dz); }
        if (w.lean && lat * w.lean < 0) { lat = -lat; on = true; }
      }
    } else this.settle(w, 1);
    if (!on && !w.steering) return g;
    if (on) {
      const M = this.map, k = M.index(p.x, p.z);
      const ok = (x: number, z: number) => { const m = M.index(p.x + x * 0.4, p.z + z * 0.4); return m === k || (m >= 0 && M.joins(p.x, p.z, p.x + x * 0.4, p.z + z * 0.4)); };
      if (fwd < 0 && !ok(-dx, -dz)) fwd = 0;
      if (lat && !ok(-dz * Math.sign(lat), dx * Math.sign(lat))) lat = 0;
    }
    if (!w.steering) { w.steering = true; w.ahead = base; w.drift = g.drift; }
    w.ahead = slew(w.ahead, fwd, 10 * dt); w.drift = slew(w.drift, lat, 9 * dt);
    if (!on && Math.abs(w.ahead - base) < 0.05 && Math.abs(w.drift - lat) < 0.05) { w.steering = false; return g; }
    const o = w.feet; o.keep = g.keep; o.ahead = w.ahead; o.drift = w.drift; o.pace = 1;
    return o;
  }
  private followed(w: Walker) {
    for (const o of this.all.values()) if (o !== w && o.queued && !o.fore && o.f.dist > w.f.dist && Math.hypot(o.f.position.x - w.f.position.x, o.f.position.z - w.f.position.z) < 3.5) return true;
    return false;
  }
  private inWay(w: Walker) {
    for (const o of this.all.values()) if (o !== w && o.queued && this.before(o, w.f.position, 0.9)) return true;
    return false;
  }
  private aside(w: Walker, dx: number, dz: number, lean: number) {
    if (w.side && this.clock < w.sideUntil) return w.side;
    const p = w.f.position, r = this.P.free(p, -dz, dx, 2, 0.7), l = this.P.free(p, dz, -dx, 2, 0.7);
    w.side = Math.max(r, l) < 0.6 ? 0 : r + lean * 0.5 >= l ? 1 : -1; w.sideUntil = this.clock + 1.5;
    return w.side;
  }
  private settle(w: Walker, cool: number) { if (w.goal) { w.goal = null; w.cool = cool; } }


  private barred(w: Walker) {
    return !w.direct && w.f.dist > 1.3 && w.rest <= 0 && this.map.reaches(w.k) && this.map.length(w.k) <= 9;
  }
  private held(w: Walker) {
    const f = w.f;
    if (w.queued || (w.goal && w.draw > 0 && (w.invite || w.draw > 0.8) && f.g.sinceHit > 0.8)) return true;
    if (w.width < NARROW && f.dist > 1.6 && w.spent <= 0) for (const o of this.F.foes) {
      if (o !== f && o.up && o.dist <= f.dist - 0.4 && this.before(w, o.position, 0.6)) return true;
    }
    return false;
  }
  private rein(w: Walker, dt: number) {
    const f = w.f;
    if (f.state !== 'circle' || f.closing || (f.wait > 0.3 && !f.answering)) return;
    const barred = this.barred(w);
    if (f.answering && (barred || w.queued)) f.unsettle();
    if (barred || this.held(w)) f.wait = Math.max(f.wait, 0.1 + dt * 3);
  }

  turn(f: Foe, counter: boolean) {
    if (!this.live || !ours(f)) return undefined;
    const w = this.all.get(f);
    if (!w) return undefined;
    if (this.barred(w) || w.queued || (!counter && this.held(w))) { f.wait = Math.max(f.wait, 0.15); return false; }
    return undefined;
  }

  choose(f: Foe, m: Move, counter: boolean) {
    if (!this.live || !ours(f)) return m;
    const w = this.of(f);
    w.goal = null; w.cool = Math.max(w.cool, 0.5); w.draws = Math.max(w.draws, 1);
    if (f.body.officer || holdOf(m)) return m;
    const out = Math.abs(m.across) < 0.3 ? m : theirs(m, elbows(this.P, f.position, this.me, m.zone === 'body'), w.last, counter, this.rnd());
    w.last = out;
    return out;
  }

  blow(f: Foe | null, m: Move, counter: boolean) {
    if (!this.live || !ours(f)) return m;
    const out = Math.abs(m.across) < 0.3 || drives(this.F, f, m, counter) ? m : mine(m, elbows(this.P, this.me, f.position, m.zone === 'body'), this.mineLast, this.rnd());
    this.mineLast = out;
    return out;
  }

  dodge(D: Dodge) { return this.live && ours(D.f) ? dodge(this.F, this.P, this.map, D) : D; }
}
