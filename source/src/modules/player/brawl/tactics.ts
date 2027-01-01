import { FEINT, feintMove } from '../entry-tactics/feint.ts';
import { Turf } from '../entry-tactics/ground.ts';
import { Pack } from '../entry-tactics/pack.ts';
import { driftOf, gaitOf, rangeOf, type Gait } from '../entry-tactics/styles.ts';
import { clamp, wrap } from '../melee/rules.ts';
import type { Feet, Profile, Puppet } from './api.ts';
import type { Read } from './read.ts';

type Beat = 'hold' | 'arc' | 'in' | 'out';
const TAU = Math.PI * 2;
const slew = (v: number, to: number, by: number) => v + clamp(to - v, -by, by);
const BAIT = 0.75;

export class Tactics {
  private p: Profile; private read: Read; private gait: Gait;
  private feet: Feet = { keep: 1.5, drift: 0, pace: 1, ahead: 0 };
  private seed = 0;
  private clock = 0; private moved = -9;
  private me = { x: 0, y: 0, z: 0 };
  private seen = false; private vx = 0; private vz = 0;
  private dx = 0; private dz = -1;
  private x = 0; private z = 0;
  private beat: Beat = 'hold'; private left = 0; private way = 1; private usual = 0; private turned = 0;
  private stepping = false; private ahead = 0; private drift = 0;
  private chasing = false; private cut = 0; private pounce = false;
  private give = 0.6; private crowded = 0; private planted = false; private stuck = 0;
  private urge = 0; private sting = 0;
  private health = -1; private sore = 0; private mend = 0; private mendCool = 0; private mendAt = 0;
  private faked = -1; private fakeNext = false; private fakeCool = 2; private dodged = 0; private fooled = 0; private saved = 0.5; private rolled = 0; private patience = 0;
  private turf = new Turf(); private pack = new Pack();
  private right = 2; private leftward = 2; private stall = 0;
  private spread = 0; private flank = 0; private open = 0; private look = 0; private behind = 2;

  constructor(p: Profile, read: Read) { this.p = p; this.read = read; this.gait = gaitOf(p.style); }

  get feinting() { return this.faked >= 0; }
  get mending() { return this.mend > 0; }

  private rnd() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  tick(f: Puppet, dt: number) {
    if (!this.seed) this.seed = 1 + Math.floor(f.rng() * 4e9);
    this.clock += dt;
    this.mendCool -= dt; this.fakeCool -= dt; this.turned -= dt;
    this.sting = Math.max(0, this.sting - dt * 0.3);
    const g = f.g;
    if (this.health >= 0 && g.health < this.health) this.sore += (this.health - g.health) / g.maxHealth;
    this.health = g.health;
    this.sore = Math.max(0, this.sore - dt * 0.03);
    const s = f.sight;
    const want = Math.max(clamp((50 - s.stamina) / 30, 0, 1), clamp((60 - s.health) / 30, 0, 0.8), this.read.turtle * 0.5, this.sting);
    this.urge += (want - this.urge) * Math.min(1, dt * 3);
    this.turf.tick(dt); this.pack.tick(f, dt, this.read.earned);
    if (f.state !== 'circle' || !f.fights) { this.faked = -1; this.mend = 0; this.chasing = false; }
    else if (f.slipping || f.answering) this.faked = -1;
    if (f.state === 'down') { this.sore = 0; this.mendCool = Math.max(this.mendCool, 2); }
  }

  move(f: Puppet, side: number, dt: number): Feet {
    const G = this.gait, b = f.body.position, d = Math.max(f.dist, 0.05), s = f.sight;
    const fresh = this.clock - this.moved > 0.1;
    this.moved = this.clock;
    this.watch(f, dt, fresh);
    if (!this.usual) this.way = side;
    else if (side !== this.usual && this.stuck > 0) this.turn(-this.way);
    this.usual = side;

    const crowd = f.crowd > 1 ? f.arena?.others() : undefined, many = f.crowd > 1;
    const base = (many ? Math.max(2, rangeOf(this.p, G) + 0.5) : rangeOf(this.p, G)) + this.read.heavy * 0.2;
    const pace = driftOf(this.p, G);
    const away = this.vx * this.dx + this.vz * this.dz, across = -this.vx * this.dz + this.vz * this.dx;
    const walking = s.action === 'guard' || s.action === 'block';

    if (f.closing) {
      const went = Math.hypot(b.x - this.x, b.z - this.z) / dt;
      this.x = b.x; this.z = b.z;
      this.stall = !fresh && went < 0.6 ? this.stall + dt : 0;
      if (this.stall > 0.3 && d < 2.2) { this.stall = 0; f.reply(0); }
      if (this.chasing && !many && !this.read.earned && walking && away > 0.7 && d < 1.9) { this.chasing = false; f.reply(0); }
      this.faked = -1; this.mend = 0; this.ahead = this.drift = 0; this.left = 0;
      return this.out(base, 0, 0);
    }
    this.stall = 0;
    const owed = !!f.arena?.owed && f.arena.mark === f;
    if (f.exposed > 0 || owed) {
      this.faked = -1; this.mend = 0; this.left = 0; this.stepping = false; this.chasing = false;
      if (f.exposed <= 0) f.wait = Math.max(f.wait, 0.1);
      this.x = b.x; this.z = b.z;
      return this.glide(d, d > 2.1 ? Math.min(1.6, (d - 2) * 3) : 0, 0, dt);
    }
    if (fresh) { this.left = 0; this.stepping = false; this.look = 0; }
    if (this.clock - this.rolled > 1.2 && this.p.trick > 0 && this.fakeCool <= 0 && !this.fakeNext && this.faked < 0) {
      this.rolled = this.clock;
      const odds = (this.p.trick * G.guile * 1.6 + this.read.early * 0.4 + this.fooled) * (1 + this.saved);
      this.fakeNext = this.rnd() < Math.min(0.7, odds);
      this.saved = this.fakeNext ? 0 : Math.min(2, this.saved + 0.4);
      this.patience = 0.8;
    }
    if ((this.look -= dt) <= 0) {
      this.look = 0.25; this.turf.survey(f, this.me);
      this.behind = this.room(f, -this.dx, -this.dz, 1.6);
      this.right = this.turf.room(f, this.me, -this.dz, this.dx, 1.2, true);
      this.leftward = this.turf.room(f, this.me, this.dz, -this.dx, 1.2, true);
    }

    this.recover(f, base, d);
    if (this.mend <= 0 && walking && away > 0.7) {
      if (!this.chasing) { this.chasing = true; this.cut = this.cutoff(f, across); this.pounce = this.rnd() < 0.6 * G.urge; }
    } else if (!walking || away < 0.3 || this.mend > 0) this.chasing = false;
    if (this.chasing) this.faked = -1;
    else if (this.fake(f, d, dt, crowd)) {
      const lunge = this.faked < 0.18;
      return this.glide(lunge ? 1.1 : Math.max(1.2, Math.min(base, 1.5)), lunge ? 1.6 : 0, 0, dt);
    }

    let keep = base - 0.2 * this.urge * G.urge, lat = 0, top = 1.7, back = 1.5, lead = 0;
    if (walking && away < -0.6) this.crowded = 1.2;
    else this.crowded = Math.max(0, this.crowded - dt);
    const pressing = this.crowded > 0;
    this.give = clamp(this.give + (pressing ? Math.min(0, this.ahead) * dt : dt * 0.25), 0, 0.6);
    if (pressing && this.give <= 0) this.planted = true;
    else if (!pressing && this.give > 0.4) this.planted = false;

    if (this.mend > 0) {
      this.mend -= dt;
      keep = this.mendAt; lat = this.way * pace * 0.7; back = 1.8;
      f.wait = Math.max(f.wait, 0.25);
      if (this.planted || this.behind < 0.3) this.mend = Math.min(this.mend, 0.15);
      if (this.mend <= 0) { this.mend = 0; this.left = 0; }
    } else if (this.chasing) {
      keep = Math.min(base, many ? 1.8 : 1.25);
      lead = away; top = 3;
      lat = Math.abs(across) > 0.35 ? clamp(across * 1.2, -1.6, 1.6) : this.cut * 0.6;
      if (!many) { f.wait -= dt * 1.5 * G.urge; if (this.pounce && !this.read.earned && f.wait < 0.8 && d < 2.1) f.reply(0); }
    } else {
      if ((this.left -= dt) <= 0) this.next(f, across, walking);
      if (this.beat === 'in') keep -= G.step;
      else if (this.beat === 'out') keep += G.step;
      if (this.beat === 'arc') lat = this.way * pace * 1.15;
      else if (this.beat !== 'hold') lat = this.way * pace * 0.45;
      if (!many && f.wait < (this.fakeNext ? 0.6 : 0.35)) { keep = Math.min(keep, 1.4); lat *= 0.4; }
      if (this.urge > 0.2) f.wait -= dt * 0.6 * this.urge * G.urge * (1 - 0.7 * this.read.mash);
      if (this.planted) { back = 0; lat = this.way * pace * 1.2; }
      else if (pressing && away < 0) lead = away * 0.6;
    }
    if (crowd) {
      const sp = (walking && this.mend <= 0 && this.headOff(f, crowd)) || this.fan(f, crowd);
      if (sp || this.spread) lat = sp;
      else if (!this.chasing) lat *= 0.5;
    }
    if (f.guarding && this.mend <= 0) lat *= 0.5;
    if (this.behind < 0.3) { back = 0; if (!lat && d < keep && !crowd) lat = this.way * pace; }
    if (this.turf.astray && !this.chasing) keep = Math.min(keep, 1.3);
    if (Math.abs(b.y - this.me.y) > 0.45) keep = Math.min(keep, many ? 1.8 : 1.4);
    keep = clamp(keep, 1.1, many ? 2.6 : 2.8);
    lat = this.clear(lat, keep - d);

    const gap = d - keep;
    if (Math.abs(gap) > 0.14) this.stepping = true;
    else if (Math.abs(gap) < 0.04) this.stepping = false;
    let fwd = lead;
    if (this.stepping) fwd += Math.sign(gap) * Math.max(0.35, Math.abs(gap) * 3.5);
    fwd = clamp(fwd, -back, top);

    const meant = Math.hypot(this.ahead, this.drift), mx = this.dx * this.ahead - this.dz * this.drift, mz = this.dz * this.ahead + this.dx * this.drift;
    const went = meant > 0 ? ((b.x - this.x) * mx + (b.z - this.z) * mz) / meant / dt : 0;
    this.x = b.x; this.z = b.z;
    this.stuck = !fresh && meant > 0.5 && went < meant * 0.4 ? this.stuck + dt : Math.max(0, this.stuck - dt);
    if (this.stuck > 0.2) {
      this.stuck = 0;
      this.turf.bump(b, mx / meant, mz / meant);
      if (this.ahead < -0.3) this.turf.bump(b, -this.dx, -this.dz);
      if (Math.abs(this.drift) > 0.3) { const k = Math.sign(this.drift); this.turf.bump(b, -this.dz * k, this.dx * k); this.turn(-k); }
      if (this.spread) { this.spread = 0; this.open = 2.5; }
      this.look = 0; this.ahead *= 0.3; this.drift *= 0.3;
    }
    this.open -= dt;
    return this.glide(keep, fwd, lat, dt);
  }

  rest(f: Puppet, wait: number) {
    const G = this.gait;
    if (f.went === 'hit') this.sting = 0.5;
    this.pack.went();
    this.left = 0;
    if (this.rnd() < 0.6) this.way = -this.way;
    const w = wait * G.rest * (1 - 0.4 * this.urge * Math.min(1.2, G.urge) * (1 - 0.7 * this.read.mash));
    return this.fakeNext ? Math.max(w, 0.4) : w;
  }

  private out(keep: number, ahead: number, drift: number) {
    const o = this.feet; o.keep = keep; o.ahead = ahead; o.drift = drift; o.pace = 1;
    return o;
  }
  private glide(keep: number, ahead: number, drift: number, dt: number) {
    this.ahead = slew(this.ahead, ahead, 9 * dt);
    this.drift = slew(this.drift, drift, 5 * dt);
    return this.out(keep, this.ahead, this.drift);
  }
  private turn(way: number) { this.way = way; this.turned = 1.2; }
  private room(f: Puppet, x: number, z: number, len: number) { return this.turf.room(f, this.me, x, z, len); }

  private clear(lat: number, gap: number) {
    if (!lat) return 0;
    const k = Math.sign(lat), here = k > 0 ? this.right : this.leftward, there = k > 0 ? this.leftward : this.right;
    if (here >= 0.8) return lat;
    if (here > 0.3) return lat * 0.6;
    if (this.spread || this.flank) { this.spread = this.flank = 0; this.open = 2.5; return 0; }
    if (there < 0.8 || this.chasing) return 0;
    if (this.turned > 0 && this.way === k) return 0;
    this.turn(-k);
    return gap > 0.3 || this.beat !== 'hold' ? -lat : 0;
  }

  private watch(f: Puppet, dt: number, fresh: boolean) {
    const b = f.body.position, m = f.arena?.me, me = this.me;
    const x = m ? m.x : b.x - Math.sin(f.body.yaw) * f.dist, z = m ? m.z : b.z - Math.cos(f.body.yaw) * f.dist;
    if (this.seen && !fresh && dt > 0) {
      const k = Math.min(1, dt * 10);
      this.vx += (clamp((x - me.x) / dt, -5, 5) - this.vx) * k;
      this.vz += (clamp((z - me.z) / dt, -5, 5) - this.vz) * k;
    } else { this.vx = this.vz = 0; this.ahead = this.drift = 0; this.x = b.x; this.z = b.z; }
    me.x = x; me.y = m ? m.y : b.y; me.z = z; this.seen = true;
    const d = Math.hypot(x - b.x, z - b.z) || 1;
    this.dx = (x - b.x) / d; this.dz = (z - b.z) / d;
  }

  private next(f: Puppet, across: number, walking: boolean) {
    const G = this.gait, was = this.beat;
    this.left = G.beat[0] + (G.beat[1] - G.beat[0]) * this.rnd();
    if (this.turned <= 0) {
      const way = this.purpose(f, walking ? across : 0);
      if (way !== this.way) this.turn(way);
    }
    const arc = G.arc * (was === 'arc' ? 0.5 : 1), bob = G.bob * (was === 'in' || was === 'out' ? 0.4 : 1), hold = was === 'hold' ? 0 : G.hold;
    const r = this.rnd() * (arc + bob + hold);
    if (r < arc) this.beat = 'arc';
    else if (r < arc + bob) this.beat = was === 'in' ? 'out' : was === 'out' ? 'in' : this.rnd() < 0.45 + this.urge * 0.4 ? 'in' : 'out';
    else { this.beat = 'hold'; this.left *= 0.7; }
    if (this.beat === 'out' && (this.behind < 0.8 || this.crowded > 0)) this.beat = 'arc';
  }

  private purpose(f: Puppet, across: number) {
    if (Math.abs(across) > 0.4 && (across > 0 ? this.right : this.leftward) >= 0.8) return across > 0 ? 1 : -1;
    const rx = -this.dz, rz = this.dx;
    let score = this.way * 0.5;
    score -= clamp(this.read.side, -1, 1) * 0.8;
    if (f.room) {
      const right = Math.min(this.right, this.room(f, rx, rz, 1.6)), left = Math.min(this.leftward, this.room(f, -rx, -rz, 1.6));
      if (right < 0.8 && left > right) return -1;
      if (left < 0.8 && right > left) return 1;
      score += (this.trap(f, -1) - this.trap(f, 1)) * 0.6;
    }
    if (this.rnd() < 0.3) score -= this.way;
    return score >= 0 ? 1 : -1;
  }
  private trap(f: Puppet, way: number) {
    const a = way * 0.8, c = Math.cos(a), s = Math.sin(a);
    const x = this.dx * c - this.dz * s, z = this.dx * s + this.dz * c;
    return f.room!(this.me, x, z, 3.2);
  }
  private cutoff(f: Puppet, across: number) {
    if (Math.abs(across) > 0.35) return Math.sign(across);
    if (!f.room) return this.way;
    const diff = this.trap(f, 1) - this.trap(f, -1);
    return Math.abs(diff) > 0.3 ? Math.sign(diff) : this.way;
  }

  private fan(f: Puppet, crowd: readonly Puppet[]) {
    if (this.open > 0) return (this.spread = this.flank = 0);
    const me = this.me, b = f.body.position, mine = Math.atan2(b.x - me.x, b.z - me.z);
    let n = 0, ccw = TAU, cw = TAU;
    for (const o of crowd) {
      if (o === f || o.dist > 5) continue;
      n++;
      let a = wrap(Math.atan2(o.body.position.x - me.x, o.body.position.z - me.z) - mine);
      if (Math.abs(a) < 1e-3) a = o.body.id > f.body.id ? 1e-3 : -1e-3;
      if (a > 0) ccw = Math.min(ccw, a); else cw = Math.min(cw, -a);
    }
    if (!n) return (this.spread = 0);
    const want = Math.min(1.9, (TAU / (n + 1)) * 0.8);
    const push = Math.max(0, want - cw) - Math.max(0, want - ccw);
    if (!this.spread && Math.abs(push) > 0.3) this.spread = Math.sign(push);
    else if (this.spread && push * this.spread < 0.08) this.spread = 0;
    if (this.spread) return this.spread * clamp(0.6 + Math.abs(push) * 1.2, 0.6, 1.6);
    const yaw = f.arena?.facing;
    if (yaw === undefined) return 0;
    const off = wrap(Math.atan2(-Math.sin(yaw), -Math.cos(yaw)) - mine), k = Math.sign(off);
    if (Math.abs(off) > 2.2 && (k > 0 ? ccw : cw) > want + 0.3) this.flank = k;
    else if (Math.abs(off) < 1.8 || (this.flank > 0 ? ccw : cw) < want) this.flank = 0;
    return this.flank * 0.9;
  }

  private headOff(f: Puppet, crowd: readonly Puppet[]) {
    if (this.open > 0 || Math.hypot(this.vx, this.vz) < 0.8) return 0;
    const me = this.me, to = Math.atan2(this.vx, this.vz), off = (o: Puppet) => wrap(to - Math.atan2(o.body.position.x - me.x, o.body.position.z - me.z));
    const a = off(f);
    if (Math.abs(a) < 0.25 || Math.abs(a) > 2) return 0;
    for (const o of crowd) if (o !== f && o.dist < 5 && Math.abs(off(o)) < Math.abs(a)) return 0;
    return Math.sign(a) * 1.6;
  }

  private recover(f: Puppet, base: number, d: number) {
    if (this.mend > 0 || this.mendCool > 0 || this.faked >= 0 || f.g.sinceHit > 2) return;
    const G = this.gait, low = f.g.health < f.g.maxHealth * 0.4;
    if (this.sore < (low ? 0.1 : 0.2) / G.wary || this.behind < 0.8) return;
    this.mend = 0.9 + 0.4 * G.wary; this.mendCool = 9 / G.wary; this.sore = 0;
    this.mendAt = Math.min(2.7, Math.max(base, Math.min(d, base + 0.2)) + 0.75);
    this.give = 0.6; this.planted = false; this.fakeNext = false; this.chasing = false;
    f.cover = Math.max(f.cover, this.mend); f.guarding = true;
  }

  private fake(f: Puppet, d: number, dt: number, crowd: readonly Puppet[] | undefined) {
    const s = f.sight;
    if (this.faked < 0) {
      if (!this.fakeNext || this.mend > 0 || f.wait > 0.5) return false;
      if (d > 2.3 || s.action !== 'guard' || f.t < 0.2 || s.sinceDodge < 0.8 || crowd?.some((o) => o !== f && (o.closing || o.incoming >= 0))) {
        if (s.action !== 'block' && (this.patience -= dt) > 0) f.wait = Math.max(f.wait, 0.1);
        else if (!crowd) { this.fakeNext = false; this.saved = 1; }
        return false;
      }
      this.fakeNext = false; this.faked = 0; f.cover = 0; f.guarding = false; this.fakeCool = 4 + this.rnd() * 2; this.dodged = s.sinceDodge;
      f.show(feintMove(this.rnd() < 0.4));
    } else this.faked += dt;
    f.wait = Math.max(f.wait, 0.1);
    if (s.sinceDodge < this.dodged) {
      this.faked = -1; this.fooled = Math.min(0.2, this.fooled + 0.1);
      if (d < 2.5) f.reply(Math.max(0.05, this.p.tier.window + 0.12 - this.p.tier.floor - s.sinceDodge));
      f.wait = 0.4;
      return false;
    }
    this.dodged = s.sinceDodge;
    if (s.action === 'attack' || this.faked >= BAIT) {
      const done = this.faked >= FEINT;
      this.faked = -1;
      if (done) this.fooled = Math.max(-0.1, this.fooled - 0.05);
      f.wait = done && this.rnd() < 0.25 ? 0.5 : 0;
      return false;
    }
    return true;
  }
}
