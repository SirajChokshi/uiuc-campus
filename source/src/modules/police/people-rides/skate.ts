
import type { XZ } from '../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import type { Body } from '../driver.ts';
import { clamp, dist, isStreet, Path, smooth, type Edge, type Snap } from '../nav.ts';
import type { Chase, Force } from '../pursuit/api.ts';
import type { Cruiser, Officer } from '../tactics/host.ts';
import { RESPONSE } from '../wanted.ts';

const NAME = 'ride', RANK = 4;

export const SKATE = {
  first: [0, 0, 0, 3, 2, 2], every: [0, 0, 0, 8, 6, 5],
  rest: [0, 0, 0, 6, 5, 4],
  open: [0, 0, 0, 8, 6, 5],
  wear: [0, 0, 0, 0.55, 0.6, 0.65], more: 0.2,
  worth: [1, 1, 1, 2, 2.4, 2.5], dodge: [0, 0, 0, 0.22, 0.2, 0.18],
  lead: 50,
  clear: 2.2,
  fumble: 3,
  loosen: 0.12,
};

type Car = Cruiser & { crew?: number; idle?: number };
type Cop = Officer & { car?: Cruiser | null };
interface Desk extends Force { skater?: { rolling: boolean } }
interface Inner { scrambleOn?: boolean; hot?: number; breakAway?(): void }

interface Run {
  c: Car; way: Path; t: number;
  phase: 'pass' | 'come' | 'stop' | 'out';
  lane: number; half: number; stop: number; crew: Cop[]; out: number;
}

export interface Posts {
  post(o: Officer, at: XZ, way: Path, s: number): boolean;
  posted(o: Officer): boolean;
  count(): number;
  winding(): boolean;
}

const LINES = {
  pass: ['Going round the skater to get ahead!', 'I will pass {him} and cut {him} off.', 'Pulling ahead of the skateboarder.'],
  come: ['Coming in ahead of the skater.', 'I have {him} in front of me. Setting up here.', 'Heading {him} off up the street.'],
  out: ['Out of the car! Grab the skater!', 'On foot ahead of {him}. Stop that board!'],
};

export const wearFor = (level: number, hot: number) => Math.min(0.85, SKATE.wear[level] + SKATE.more * clamp((hot - 25) / 30, 0, 1));

export function passLane(lat: number, half: number, need: number) {
  const right = lat + need, left = lat - need;
  const r = right <= half + 1, l = left >= -half - 1;
  if (r && l) return half - right >= left + half ? right : left;
  return r ? right : l ? left : null;
}

export class SkatePress {
  readonly tally = { passes: 0, comes: 0, drops: 0, posts: 0, grabs: 0, dodges: 0, caught: 0 };
  run: Run | null = null;
  private c: Chase;
  private h: Desk;
  private posts: Posts;
  private t = 0;
  private next = 0;
  private beat = 0;
  private n = 0;
  rest = 0;
  private hold: { c: Officer; t: number } | null = null;
  private used = new WeakMap<Officer, number>();

  constructor(c: Chase, posts: Posts) { this.c = c; this.h = c.h as Desk; this.posts = posts; }

  private get P() { return this.c.ctx.services.player; }
  private get I() { return this.c.tac as unknown as Inner; }
  get on() {
    const c = this.c, p = this.P;
    return c.level >= 3 && p.mode === 'foot' && !!c.ctx.services.skate?.riding && !c.idle && !c.scripted;
  }
  private get live() { const h = this.h; return this.on && h.everSeen && !h.wanted.searching && !!this.I.scrambleOn; }
  get ready() { return this.rest <= 0 && !this.hold; }

  reset() { this.end(); this.t = this.next = this.beat = this.rest = 0; this.hold = null; this.used = new WeakMap(); }
  stand() { this.end(); }

  update(dt: number) {
    const c = this.c, h = this.h, T = c.tac;
    if (this.hold) {
      const o = this.hold.c, p = this.P.position;
      this.hold.t += dt;
      T.tackle.worn = 1;
      if (this.hold.t > 3 || o.state !== 'chase' || !h.cops.includes(o) || this.P.mode !== 'foot' || h.wanted.searching || dist(o.position.x, o.position.z, p.x, p.z) > 8) { T.tackle.worn = 0.7; this.hold = null; }
    }
    if (!this.live) { if (this.run) this.end(); return; }
    this.t += dt; this.rest -= dt;
    const F = T.footwork;
    if (F.off >= 0) {
      if (this.run) this.end();
      if (F.off > SKATE.fumble && c.speed > 4 && !this.hold) {
        if (this.I.breakAway) this.I.breakAway(); else c.lose({ blind: 4, lead: 0.35, shaken: true });
      }
      return;
    }
    if (this.run) this.watch(this.run, dt);
    if ((this.beat -= dt) > 0) return;
    this.beat = 0.25;
    if (!h.seen || c.speed < 5 || !c.allows('intercept')) return;
    this.recruit();
    if (!this.run && this.t >= Math.max(SKATE.first[c.level], this.next) && h.skater?.rolling) {
      this.next = this.t + (this.send() ? SKATE.every[c.level] : 1);
    }
  }

  grip(fill: number) { return this.hold ? 0.9 * RESPONSE[this.c.level].hold : fill; }

  hit(o: Officer) {
    const c = this.c, T = c.tac, K = T.tackle, p = this.P;
    this.tally.grabs++; this.rest = SKATE.rest[c.level] + 1;
    K.worn = Math.min(1, K.worn + wearFor(c.level, this.t));
    T.footwork.score *= 0.6; T.footwork.settle = 3;
    K.rest = Math.max(K.rest, 4);
    this.h.warnedArrest = true;
    if (K.worn > 0.92) {
      K.worn = 1; this.tally.caught++;
      this.hold = { c: o, t: 0 };
      c.ctx.services.skate?.dismount?.({ stop: true });
      void p.perform?.('stumble', 2, { hold: true });
      c.ctx.services.audio?.play('body_fall', { at: p.position, volume: 0.7 });
      c.ctx.input.rumble?.(0.5, 250);
      return;
    }
    c.ctx.input.rumble?.(0.4, 200);
    c.toast(K.worn + wearFor(c.level, this.t) > 0.92 ? 'Grabbed! One more and they have you' : 'They got a hand on you! Keep riding', 2.5);
  }

  dodged() {
    const c = this.c;
    this.tally.dodges++; this.rest = SKATE.rest[c.level];
    c.tac.tackle.rest = Math.max(c.tac.tackle.rest, 3);
    c.credit('Slipped past', SKATE.dodge[c.level]);
  }

  private say(k: keyof typeof LINES, u: Cruiser | Officer) { const l = LINES[k]; this.c.radio(l[this.n++ % l.length], u); }


  private recruit() {
    if (this.posts.count() >= 1 || this.rest > 2 || this.t < SKATE.open[this.c.level] - 2 || this.posts.winding()) return;
    const c = this.c, h = this.h, [x, z] = h.known, [vx, vz] = h.knownVel, sp = Math.hypot(vx, vz);
    if (sp < 5) return;
    const ux = vx / sp, uz = vz / sp;
    let best: Officer | null = null, bd = Infinity;
    for (const o of h.cops) {
      if (o.state !== 'chase' || this.posts.posted(o) || c.busy(o) || c.holder(o) || c.tac.feet.busy(o) || (this.used.get(o) ?? -1) > this.t) continue;
      const ox = o.position.x - x, oz = o.position.z - z, al = ox * ux + oz * uz, lat = Math.abs(ox * uz - oz * ux);
      if (al < sp * 2.2 || al > 70 || lat > Math.min(12, al * 0.35) || Math.abs(o.position.y - this.P.position.y) > 1.5) continue;
      if (al < bd && h.obs.clear(x, z, o.position.x, o.position.z, 0.3)) { bd = al; best = o; }
    }
    if (best) this.enlist(best, x, z, ux, uz);
  }

  private enlist(o: Officer, x: number, z: number, ux: number, uz: number) {
    const ox = o.position.x - x, oz = o.position.z - z, al = ox * ux + oz * uz, k = ox * uz - oz * ux >= 0 ? 1 : -1;
    const s = Math.max(al - 4, 10);
    let at: XZ = [x + ux * s + uz * 1.8 * k, z + uz * s - ux * 1.8 * k];
    if (!this.h.obs.free(at[0], at[1], 0.4)) at = [o.position.x, o.position.z];
    this.used.set(o, this.t + 12);
    const way = new Path([[x, z], [x + ux * (al + 20), z + uz * (al + 20)]]);
    if (!this.posts.post(o, at, way, s)) return false;
    this.c.tac.cordon?.lent?.add(o);
    this.tally.posts++;
    return true;
  }
  release(o: Officer) { this.c.tac.cordon?.lent?.delete(o); }


  private street(x: number, z: number) { return this.h.roads.snap(x, z, 14, (e: Edge) => isStreet(e.road) && this.h.roads.comp(e) === this.h.roads.main); }

  private way(s: Snap, fwd: boolean, len: number) {
    const G = this.h.roads, e = G.ahead(s, fwd, len) ?? G.ahead(s, fwd, len * 0.6) ?? G.ahead(s, fwd, len, true);
    if (!e) return null;
    const pts = G.route(s, e);
    if (pts.length < 2) return null;
    const w = new Path(pts);
    return w.len > 40 ? w : null;
  }

  private send() {
    const c = this.c, h = this.h, [x, z] = h.known, [vx, vz] = h.knownVel, sp = Math.hypot(vx, vz);
    if (sp < 5.5) return false;
    if (h.cops.length >= h.q.cops - 1 && !this.room(x, z)) return false;
    const s = this.street(x, z);
    if (!s) return false;
    const ux = vx / sp, uz = vz / sp, dot = s.dx * ux + s.dz * uz;
    if (Math.abs(dot) < 0.7) return false;
    const way = this.way(s, dot > 0, 220);
    if (!way) return false;
    const free = (h.cars as Car[]).filter((o) => o.mode === 'chase' && (o.crew ?? 1) > 0 && !c.busy(o) && !c.holder(o) && o.v.health > 0 && o.d.stuck < 2);
    for (const o of free) {
      const q = way.project(o.d.x, o.d.z, 0, way.len);
      if (q.d < 8 && q.s > sp * 4 + 10 && q.s < 200) {
        const [fx, fz] = yawForward(o.d.yaw), m = way.at(q.s), same = fx * m.dx + fz * m.dz;
        if (same < -0.5) return this.come(o, way, Math.max(SKATE.lead, Math.min(q.s - 10, sp * 5)));
      }
    }
    const tail = free.map((o) => ({ o, al: (o.d.x - x) * ux + (o.d.z - z) * uz, lat: Math.abs((o.d.x - x) * uz - (o.d.z - z) * ux) }))
      .filter(({ o, al, lat }) => { const [fx, fz] = yawForward(o.d.yaw); return al < -6 && al > -50 && lat < 10 && fx * ux + fz * uz > 0.8; })
      .sort((a, b) => b.al - a.al)[0];
    if (tail && way.len > 130 && this.pass(tail.o, way, s, x, z)) return true;
    for (const o of free) {
      const q = way.at(Math.min(way.len, sp * 6));
      if (dist(o.d.x, o.d.z, q.x, q.z) < 90 && (o.d.x - x) * ux + (o.d.z - z) * uz > 20 && this.come(o, way, Math.min(way.len, sp * 6))) return true;
    }
    return this.call(way, s, dot > 0, sp);
  }

  private room(x: number, z: number) {
    const h = this.h, sc = this.c.tac.screen;
    const lag = h.cops.filter((o) => o.state !== 'hold' && dist(o.position.x, o.position.z, x, z) > 60 && !sc.shows(o) && !this.c.holder(o));
    for (const o of lag.slice(0, 2)) h.dropCop(o);
    return h.cops.length < h.q.cops - 1;
  }

  private take(o: Car, way: Path, phase: Run['phase'], lane: number, half: number, stop: number) {
    if (!this.c.claim(o, NAME, RANK)) return false;
    o.cutting = false;
    this.run = { c: o, way, t: 0, phase, lane, half, stop, crew: [], out: 0 };
    if (phase === 'pass') this.tally.passes++; else this.tally.comes++;
    this.say(phase === 'pass' ? 'pass' : 'come', o);
    this.c.ctx.events.emit('police:moment', { kind: 'cutoff', at: [o.d.x, o.d.z], text: 'Cruiser getting ahead' });
    this.c.teach('skate-press', 'A cruiser is getting ahead of you! Turn off or dodge its crew', 3.5);
    return true;
  }

  private pass(o: Car, way: Path, s: Snap, x: number, z: number) {
    const a = this.street(o.d.x, o.d.z);
    if (!a) return false;
    const [fx, fz] = yawForward(o.d.yaw), w = this.way(a, a.dx * fx + a.dz * fz > 0, 260);
    if (!w) return false;
    const q = w.project(x, z, 0, 80), m = w.at(q.s);
    if (q.d > 12) return false;
    const half = Math.max(1.5, s.edge.road.width / 2 - o.d.hw + 0.3), lat = -(x - m.x) * m.dz + (z - m.z) * m.dx;
    const lane = passLane(lat, half, o.d.hw + SKATE.clear);
    if (lane === null || !this.take(o, way, 'pass', lane, half, 0)) return false;
    o.d.setPath(smooth(w.pts, 8));
    return true;
  }

  private come(o: Car, way: Path, s: number) {
    const q = way.at(s);
    if (!this.c.claim(o, NAME, RANK)) return false;
    if (!this.h.routeTo(o, q.x, q.z, false) || !o.d.path || o.d.offroad) { this.c.free(o, NAME); o.repath = 0; return false; }
    const sp = Math.max(6, this.c.speed);
    if (o.d.remaining / 18 > s / sp - 2) { this.c.free(o, NAME); o.repath = 0; return false; }
    return this.take(o, way, 'come', 0, 3, s);
  }

  private call(way: Path, s: Snap, fwd: boolean, sp: number) {
    const c = this.c, h = this.h, p = this.P.position, V = c.ctx.services.vehicles;
    const pack = h.cars.filter((o) => o.v.health > 0 && (o.mode === 'chase' || o.mode === 'parked' || o.mode === 'search'));
    const cap = Math.min([0, 1, 2, 3, 3, 4][c.level], h.q.cars);
    const spare = pack.length < cap ? null : pack.filter((o) => !c.holder(o) && !c.busy(o) && dist(o.d.x, o.d.z, p.x, p.z) > 70 && !h.inView(o.d.x, o.d.z))
      .sort((a, b) => dist(b.d.x, b.d.z, p.x, p.z) - dist(a.d.x, a.d.z, p.x, p.z))[0];
    if (pack.length >= cap && !spare) return false;
    const at = Math.min(way.len, sp * 6.5);
    for (const len of [at + 50, at + 80, at + 120, 300]) {
      const q = h.roads.ahead(s, fwd, len, true);
      if (!q || q.edge.road.tunnel || q.edge.road.bridge || !isStreet(q.edge.road)) continue;
      const d = dist(q.x, q.z, p.x, p.z);
      if (d < 90 || (d < 290 && h.inView(q.x, q.z)) || !h.obs.inBounds(q.x, q.z, 10) || V.near(q.x, q.z, 12).length) continue;
      const k = q.fwd ? -1 : 1, o = h.makeCar(q.x, q.z, yawFromDir(q.dx * k, q.dz * k), 'chase') as Car | null;
      if (!o) return false;
      h.enlist(o); o.d.speed = 14;
      if (!this.come(o, way, at)) { h.dropCar(o, true); continue; }
      if (spare) h.dropCar(spare, true);
      return true;
    }
    return false;
  }

  private watch(r: Run, dt: number) {
    const c = this.c, h = this.h, o = r.c, d = o.d, [x, z] = h.known;
    r.t += dt;
    if (o.mode !== 'chase' || c.holder(o) !== NAME || o.v.health <= 0 || r.t > 20 || d.stuck > 3) return this.end();
    const sp = Math.hypot(...h.knownVel), ux = h.knownVel[0] / (sp || 1), uz = h.knownVel[1] / (sp || 1);
    const al = (d.x - x) * ux + (d.z - z) * uz;
    if (r.phase !== 'out') c.marks.push({ kind: 'cutoff', at: r.phase === 'come' ? [r.way.at(r.stop).x, r.way.at(r.stop).z] : [d.x, d.z], label: 'Cruiser getting ahead' });
    if (r.phase === 'out') {
      r.out += dt;
      if (r.out > 8 || (r.out > 2 && al < -15) || (r.out > 3 && !r.crew.some((q) => this.posts.posted(q)))) this.end();
      return;
    }
    if (h.seen && r.t > 1.5) {
      const q = r.way.project(x, z, 0, r.way.len), m = r.way.at(q.s + 3);
      if (q.d > 14 || (sp > 4 && m.dx * ux + m.dz * uz < 0.3) || (!h.skater?.rolling && r.t > 3)) {
        if (dist(d.x, d.z, x, z) < 60 && r.phase !== 'pass') c.credit('Dodged the cutoff', 0.12);
        return this.end();
      }
    }
    if (r.phase === 'pass') {
      const v = Math.max(0, d.speed), T = v / 11, gain = (v * T) / 2 - sp * T;
      if ((al > 8 && al + gain > SKATE.lead) || (al > 25 && d.remaining < 15)) r.phase = 'stop';
      else if (r.t > 12 || (d.remaining < 5 && al < 25)) return this.end();
    } else if (r.phase === 'come') {
      if (al < sp * 2.5 && r.t > 1) return this.end();
      if (d.arrived || d.remaining < 6 || (al < sp * 4.5 && al > 0)) r.phase = 'stop';
    }
    if (r.phase === 'stop' && Math.abs(d.speed) < 0.6) {
      if (al < sp * 2.2) return this.end();
      this.unload(r, x, z, ux, uz);
    }
  }

  private unload(r: Run, x: number, z: number, ux: number, uz: number) {
    const c = this.c, h = this.h, o = r.c;
    if (h.cops.length >= h.q.cops - 1) this.room(x, z);
    h.park(o);
    r.crew = (h.cops as Cop[]).filter((q) => q.car === o && q.state === 'chase');
    for (const q of r.crew) q.car = null;
    o.mode = 'chase';
    r.phase = 'out'; r.out = 0;
    if (!r.crew.length) return this.end();
    this.tally.drops++;
    this.say('out', r.crew[0]);
    c.ctx.events.emit('police:moment', { kind: 'dropoff', at: [o.d.x, o.d.z], text: 'Officers out ahead' });
    const first = r.crew.slice().sort((a, b) => dist(a.position.x, a.position.z, x, z) - dist(b.position.x, b.position.z, x, z))[0];
    this.enlist(first, x, z, ux, uz);
  }

  private end() {
    const r = this.run;
    if (!r) return;
    this.run = null;
    const o = r.c, h = this.h;
    this.c.free(o, NAME);
    o.repath = 0; o.cutting = false;
    if (r.phase === 'out') {
      if (h.cars.includes(o) && (o.mode === 'chase' || o.mode === 'search')) {
        for (const q of r.crew) if (h.cops.includes(q) && !q.car) q.car = o;
        o.mode = 'parked'; o.idle = 0; o.age = 0;
      }
    } else o.d.setPath([]);
    this.next = Math.max(this.next, this.t + 2);
  }

  steer(o: Cruiser, dt: number) {
    const r = this.run;
    if (!r || r.c !== o) return false;
    const d = o.d, h = this.h, R = RESPONSE[this.c.level];
    if (r.phase === 'out') { d.halt(dt, 10); return true; }
    if (r.phase === 'stop') { d.halt(dt, 11); return true; }
    const p = this.P, sp = this.c.speed;
    let bodies: Body[] = h.bodies(o, true);
    if (r.phase === 'come') {
      const g = h.roadGoal(o, Math.min(R.speed, 26), 0);
      g.accel = Math.max(R.accel, 8);
      d.update(dt, g, bodies);
      return true;
    }
    const path = d.path;
    if (!path) { this.end(); return false; }
    const q = path.project(p.position.x, p.position.z, Math.max(0, d.s - 10), 100), m = path.at(q.s);
    const lat = -(p.position.x - m.x) * m.dz + (p.position.z - m.z) * m.dx, al = d.s - q.s;
    const need = d.hw + SKATE.clear;
    if (al >= d.hl + 4) r.lane = clamp(lat + (r.lane >= lat ? 1 : -1) * need, -r.half, r.half);
    else if (Math.abs(r.lane - lat) < need - 0.3) {
      const lane = passLane(lat, r.half, need);
      if (lane === null) { if (al < -d.hl) { this.end(); return false; } }
      else r.lane = lane;
    }
    bodies = bodies.map((b) => (b.x === p.position.x && b.z === p.position.z ? { ...b, stop: false, hw: 0.6, hl: 0.8, gap: 4 } : b.peer ? { ...b, peer: false } : b));
    let want = Math.min(R.speed, sp + (al < d.hl + 2 ? 10 : 15));
    const [fx, fz] = yawForward(d.yaw), ox = p.position.x - d.x, oz = p.position.z - d.z, ahead = ox * fx + oz * fz, side = Math.abs(-ox * fz + oz * fx);
    if (ahead > 0 && side < d.hw + 1.4) { const gap = ahead - d.hl - 4; want = Math.min(want, Math.max(0, sp + (gap > 0 ? Math.sqrt(10 * gap) : gap * 2))); }
    d.update(dt, { speed: want, stopShort: 0, urgent: true, accel: R.accel + 4, grip: 15, left: Math.min(-r.half, r.lane), right: Math.max(r.half, r.lane), lane: r.lane, squeeze: 1 }, bodies);
    return true;
  }
}
