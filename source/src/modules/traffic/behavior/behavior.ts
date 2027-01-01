import { BIKE, type Edge, type Lane, type Move } from '../graph.ts';
import { pullingIn } from '../ntraffic2/beside.ts';
import { passDawdler } from '../nstuck/dawdler.ts';
import { clamp, sample } from '../path.ts';
import type { Agent, Body, Sim, Wait } from '../sim.ts';
import type { Ops } from './bridge.ts';
import { leeway, queueOf, runway, stripTaken } from './lane.ts';
import { Mood, type Act } from './mood.ts';
import { calmTemper } from '../peaceful-chase/temper.ts';
import { Parking } from './parking.ts';
import { alongside, swingClear } from '../ntraffic2/passing.ts';
import { aftermath, pickPersonality, traits, type Aftermath, type Personality } from './personality.ts';
import { recklessness } from './threat.ts';
import { mindFlank } from '../ntraffic2/flank.ts';
import { dropBack } from '../nstuck/cutin.ts';

import type { TrafficReaction as Feat } from '../api.ts';
import { keepCalm, rageAllowed } from '../peaceful-rage/rage.ts';

export type { Feat };
export type Cue = Feat | 'hornLong' | 'hornDouble' | 'skid' | 'angry' | 'scared';

interface Scene { x: number; y: number; z: number; until: number; r: number; slow: number; ref?: Body }

const P = sample(), Q = sample();
const ease = (u: number) => u * u * (3 - 2 * u);
const isMover = (b: Body) => b.kind === 'vehicle' || b.kind === 'crash';
const inCar = (p: Body | null): p is Body => p?.kind === 'vehicle' && p.hw > 0.6;

export class Behavior {
  sim: Sim;
  ops: Ops;
  rng: () => number;
  listen: ((cue: Cue, a: Agent) => void) | null = null;
  mayRage = true;
  stats: Partial<Record<Feat, number>> = {};
  scenes: Scene[] = [];
  rager: Agent | null = null;
  private rageAt = -99;
  player: Body | null = null;
  parking = new Parking(this);
  heat = 0;
  slip = 0;
  wrongWay = false;
  facing = { x: 0, z: 0 };
  private onRoad = false; private limit = 13; private across = 0; private roadAt = -9;
  private acc = 0; private slowAcc = 0;
  private list: Body[] = [];
  private near: Agent[] = [];
  private grab = (o: Agent) => { this.near.push(o); };
  private rested = new WeakMap<Body, { at: number; x: number; z: number }>();
  private lastBlast = -9;
  gap = Infinity; wait: Wait = 'none';

  constructor(sim: Sim, ops: Ops, rng?: () => number) {
    this.sim = sim; this.ops = ops;
    let h = -1;
    this.rng = rng ?? (() => {
      if (h === -1) h = (Math.floor(sim.rng() * 2147483647) ^ 0x2c1b3c6d) | 0;
      h = (h + 0x6d2b79f5) | 0;
      let t = Math.imul(h ^ (h >>> 15), 1 | h);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    });
  }

  cue(c: Feat, a: Agent) { this.stats[c] = (this.stats[c] ?? 0) + 1; this.listen?.(c, a); }
  private sound(c: Cue, a: Agent) { this.listen?.(c, a); }
  private around(x: number, z: number, r: number) { this.near.length = 0; this.sim.around(x, z, r, this.grab); return this.near; }


  dress(a: Agent, kind?: Personality) {
    if (a.mood?.curb) this.parking.drop(a, a.mood);
    const base = a.mood?.base ?? a.h, m = new Mood(traits(kind ?? pickPersonality(a.kind, this.rng()), this.rng, a.kind), base), t = m.t;
    a.h = { acc: base.acc * t.acc, dec: base.dec * t.dec, gap: base.gap * t.gap, headway: base.headway * t.headway, top: a.h.top };
    a.pace = t.pace; a.nerve = t.nerve;
    m.roll = this.rng();
    m.bias = Math.round((this.rng() - 0.5) * 36) / 100;
    m.nudgeGoal = m.bias; m.nudge = a.ox || a.oz ? 0 : m.bias;
    if (this.rager === a) this.rager = null;
    a.mood = m;
    return m;
  }

  undress(a: Agent) {
    const m = a.mood;
    if (!m) return;
    if (m.curb) this.parking.drop(a, m);
    if (this.rager === a) this.rager = null;
    a.h = { ...m.base, top: a.h.top };
    a.ox -= a.dz * m.nudge; a.oz += a.dx * m.nudge;
    a.mood = null;
  }

  hazard(a: Agent) { return !!a.mood && a.mood.hazards > this.sim.time; }

  dawdle(a: Agent) { return a.mood ? a.mood.t.lag : 0; }
  accept(a: Agent) { const m = a.mood; return !m ? 1 : m.act === 'rage' ? 0.6 : m.t.accept; }
  press(a: Agent) { const m = a.mood; return !m ? 1 : m.act === 'rage' ? 2.5 : a.v > 6 ? m.t.press : 1; }


  update(dt: number) {
    keepCalm(this);
    let pl: Body | null = null;
    for (let i = 0; i < this.sim.bodies.length; i++) { const b = this.sim.bodies[i]; if (b.player) { pl = b; break; } }
    this.player = pl;
    mindFlank(this.sim, pl);
    if (this.rager && (this.rager.dead || !this.rager.mood)) { this.rager = null; this.rageAt = this.sim.time; }
    if ((this.slowAcc -= dt) <= 0) {
      this.slowAcc = 0.5; this.survey();
      for (const a of this.parking.spots.keys()) if (a.dead) this.parking.spots.delete(a);
      if (pl && this.rager?.mood && Math.hypot(pl.x - this.rager.x, pl.z - this.rager.z) > 110) this.endRage(this.rager, this.rager.mood);
      this.parking.stage();
    }
    if ((this.acc += dt) < 0.06) return;
    const span = this.acc;
    this.acc = 0;
    if (pl?.kind === 'vehicle') this.watch(pl, span);
    else { this.heat = 0; this.wrongWay = false; if (pl?.kind === 'player') this.walkway(pl); }
  }

  incident(x: number, z: number, secs = 30, slow = 0.55, y = NaN, r = 16) {
    const now = this.sim.time;
    for (const s of this.scenes) if (Math.abs(s.x - x) < 15 && Math.abs(s.z - z) < 15) { s.until = Math.max(s.until, now + secs); s.slow = Math.min(s.slow, slow); return s; }
    const s: Scene = { x, y, z, until: now + secs, r, slow };
    if (this.scenes.length >= 6) this.scenes.shift();
    this.scenes.push(s);
    return s;
  }

  private survey() {
    const now = this.sim.time;
    if (this.scenes.length) this.scenes = this.scenes.filter((s) => s.until > now);
    for (const b of this.sim.bodies) {
      if (!isMover(b) || Math.abs(b.x - this.sim.focus.x) > 200 || Math.abs(b.z - this.sim.focus.z) > 200) continue;
      const still = b.vx * b.vx + b.vz * b.vz < 0.5;
      if (!still) { this.rested.delete(b); continue; }
      const r = this.rested.get(b);
      if (!r || Math.abs(r.x - b.x) + Math.abs(r.z - b.z) > 1) this.rested.set(b, { at: now, x: b.x, z: b.z });
      if (b.siren && !b.player && r && now - r.at > 3 && now - r.at < 60) { const s = this.incident(b.x, b.z, 1.5, 0.65, b.y, 14); s.ref = b; }
    }
    for (const s of this.scenes) if (s.ref) { s.x = s.ref.x; s.z = s.ref.z; }
  }

  private restFor(b: Body) { const r = this.rested.get(b); return r ? this.sim.time - r.at : 0; }


  honkedAt() {
    const p = this.player, now = this.sim.time;
    if (!p || p.kind !== 'vehicle') return;
    for (const a of this.around(p.x, p.z, 25)) {
      const m = a.mood, rx = a.x - p.x, rz = a.z - p.z, lon = rx * p.dx + rz * p.dz;
      if (!m || m.curb || m.act === 'rage' || lon < 0 || lon > 20 || Math.abs(rz * p.dx - rx * p.dz) > 2.5 || a.dx * p.dx + a.dz * p.dz < 0.7) continue;
      m.lagUntil = 0; m.lagAt = now; a.react = Math.min(a.react, now);
      if (now > m.feelAt && now > a.honkAt && this.rng() < m.t.temper * 0.8) { m.feelAt = now + 10; m.grudge += 0.3; this.toot(m, m.t.temper > 0.85 ? 1 : 2, 0.7 + this.rng() * 0.6); }
      else if (a.v > 3 && m.t.kind === 'hurried') m.boost = now + 4;
    }
  }

  private watch(b: Body, dt: number) {
    const now = this.sim.time, speed = Math.hypot(b.vx, b.vz);
    if (now > this.roadAt) {
      this.roadAt = now + 0.4;
      const mx = speed > 2 ? b.vx / speed : b.dx, mz = speed > 2 ? b.vz / speed : b.dz;
      let best = Infinity, going = -Infinity, back = -Infinity, e0: Edge | null = null;
      for (const e of this.sim.g.edgesNear(b.x, b.z, 8)) {
        if (!e.lanes.length) continue;
        const q = e.center.project(b.x, b.z);
        if (q.dist > e.width / 2 + 1) continue;
        e.center.at(q.s, P);
        const c = P.dx * mx + P.dz * mz;
        if (q.dist < best) { best = q.dist; e0 = e; }
        if (c > 0.5 && (e.oneway || q.lat > -0.6)) going = Math.max(going, c);
        if (c < -0.6 && (e.oneway || q.lat < 0) && (e.oneway || -q.lat > 0.8)) back = Math.max(back, -c);
      }
      this.onRoad = !!e0;
      if (e0) {
        this.limit = e0.speed;
        const at = e0.center.project(b.x, b.z).s;
        e0.center.at(at, P);
        const midBlock = (at > 18 || !e0.from.group || e0.from.minor) && (e0.center.len - at > 18 || !e0.to.group || e0.to.minor);
        this.across = midBlock && going < 0.5 ? 1 - Math.abs(P.dx * mx + P.dz * mz) : 0;
        this.wrongWay = midBlock && speed > 6 && back > 0 && going < 0;
      } else { this.limit = 12; this.across = 0; this.wrongWay = false; }
    }
    const h = recklessness(speed, this.limit, this.slip, this.across, this.wrongWay);
    this.heat = h > this.heat ? h : Math.max(h, this.heat - dt * 0.4);
    const R = speed > 3 ? Math.min(110, 40 + speed * 2.6) : 45;
    const r = this.rager;
    if (r?.mood && !r.dead) this.chase(r, r.mood, b);
    for (const a of this.around(b.x, b.z, R)) {
      const m = a.mood;
      if (!m || !a.ambient || m.curb || m.act === 'rage' || Math.abs(a.y - (b.y ?? a.y)) > 4) continue;
      this.regard(a, m, b, speed, dt);
    }
  }

  private regard(a: Agent, m: Mood, b: Body, speed: number, dt: number) {
    const now = this.sim.time, rx = b.x - a.x, rz = b.z - a.z;
    const lon = rx * a.dx + rz * a.dz, straightLat = rz * a.dx - rx * a.dz;
    let fx = a.dx, fz = a.dz, lat = straightLat, bend = 0;
    if (lon > 6) {
      this.ops.ahead(a, lon, Q);
      fx = Q.dx; fz = Q.dz; bend = 1 - (fx * a.dx + fz * a.dz);
      lat = (b.z - Q.z) * fx - (b.x - Q.x) * fz - a.shift - a.glide - m.nudge;
    }
    const along = b.vx * fx + b.vz * fz, side = b.vz * fx - b.vx * fz, dv = along - a.v;
    const c = Math.abs(b.dx * fx + b.dz * fz), sn = Math.abs(b.dx * fz - b.dz * fx);
    const el = c * b.hl + sn * b.hw, ew = sn * b.hl + c * b.hw;
    const clearL = Math.abs(lon) - el - a.hl, clearW = Math.abs(lat) - ew - a.hw;

    if (lon < 0 && c > 0.8 && along > 0 && clearL < 45 && clearW < 0.4) {
      const tailgate = clearL < 7 + a.v * 0.4 && a.v > 3;
      const closing = dv > 7 && clearL < 12 + dv * 3 && speed > a.lane.edge.speed * 1.25;
      if (tailgate || closing) {
        m.pressed += dt * (closing ? 4 : 1);
        if (m.pressed > 1.6 - m.t.weave * 0.8 && now > m.yieldedAt + 8) { m.pressed = 0; m.yieldedAt = now; this.makeWay(a, m, closing); }
      } else if (m.pressed > 0) m.pressed = Math.max(0, m.pressed - dt);
    } else if (m.pressed > 0) m.pressed = Math.max(0, m.pressed - dt * 0.5);

    const rel = Math.hypot(dv, side), same = c > 0.8 && along > 1, head = c > 0.75 && along < -2;
    const close = head ? rel > 14 && (clearW < 0.35 || (this.heat > 0.7 && clearW < 1.5)) : clearW < (this.heat > 0.4 ? 1.5 : 0.9) && rel > 8 && (this.heat > 0.3 || clearW < 0.3);
    if (close && clearL < 1.5 && speed > 8) {
      const d = Math.max(0, clearL, clearW);
      if (d < m.miss) { m.miss = d; m.missHeat = clamp(0.25 + Math.max(0, 1 - d) * 0.5 + rel / 60, 0, 1); }
      m.missAt = now;
    } else if (same && lon > 0 && clearL < 3 + a.v * 0.35 && a.v > 6 && Math.abs(side) > 1.2 && side * lat < 0 && clearW < 0.3 && bend < 0.05 && runway(a, 40) > lon + 5) {
      if (m.miss > 0.6) { m.miss = 0.6; m.missHeat = clamp(0.3 + (1 - clearL / (3 + a.v * 0.35)) * 0.5, 0, 1); }
      m.missAt = now;
    } else if (m.miss < Infinity && ((same && lon > 0 && now - m.missAt > 0.6) || (lon < 0 && clearL > 3) || (now - m.missAt > 0.6 && (rel < 4 || now - m.missAt > 2.5 || (clearW > 5 && clearL < 6))))) {
      const h = clearL < 15 && clearW < 12 ? m.missHeat : 0;
      m.miss = Infinity;
      if (h > 0) this.wronged(a, h, false);
    }

    if (lon < -2 || speed < 2.5) {
      if (lon > 4 && speed <= 6) this.courtesy(a, m, b, lon, lat, c, el, ew, speed);
      return;
    }
    if (now <= m.coolAt || a.v < 1.5) return;
    const reach = 2.2 - m.t.nerve * 0.5;
    if (!same && !head) {
      if (bend < 0.02) this.crossing(a, m, lon, lat, along, side, el, ew, reach);
      return;
    }
    if (dv > -3) return;
    const t = Math.max(0, clearL) / -dv;
    if (t > reach) return;
    const drift = (t * 0.6 < 0.8 ? t * 0.6 : 0.8) * side * (Math.abs(side) > 1.2 ? 1 : 0);
    const ahead = head ? clearW : Math.min(clearW, Math.abs(lat + drift) - ew - a.hw);
    if (bend > (this.wrongWay ? 0.15 : 0.05) && t > 1) return;
    const oncoming = head && clearW < (this.wrongWay || this.heat > 0.3 ? 0.2 : -0.5) && rel > 10;
    const cutting = same && t < 1.4 && ((Math.abs(side) > 2.5 && clearW > -0.6 && ahead < -0.3) || (this.heat > 0.3 && dv < -12 && ahead < 0));
    if (oncoming || cutting) {
      const urgency = clamp(1.3 - t / reach, 0.2, 1);
      const to = lat + (cutting ? drift : 0);
      this.evade(a, m, Math.abs(to) < 0.25 ? 1 : to > 0 ? -1 : 1, urgency, clamp(urgency * (head ? 0.9 : 0.7) + 0.15, 0, 1));
      return;
    }
    if (this.heat > 0.35 && t < 1.2 && clearW < 2.2 - m.t.nerve + this.heat && rel > 9) {
      m.coolAt = now + 5;
      if (this.rng() > 0.3 + this.heat * 0.6 - m.t.nerve * 0.4) { if (this.rng() < m.t.temper * 0.4) this.toot(m, 0, t + 0.3); return; }
      this.begin(a, m, 'swerve', 1.6, Math.max(3, a.v * (0.55 + m.t.nerve * 0.3)));
      this.hardBrake(m, 3.5 + (1 - m.t.nerve) * 3, 0.5 + (1 - m.t.nerve) * 0.5, m.cap);
      this.nudge(a, m, lat > 0 ? -0.6 : 0.8, 1.8, 1);
      this.cue('dodge', a);
    }
  }

  private crossing(a: Agent, m: Mood, lon: number, lat: number, along: number, side: number, el: number, ew: number, reach: number) {
    if (Math.abs(side) < 6 || lat * side > 0 || Math.abs(side) < Math.abs(along) || a.v < 3) return;
    const wild = this.heat > 0.3 || Math.abs(side) > 16;
    if (!wild && (lon > 16 || (a.lane.src ? a.lane : a.plan[0])?.move?.turn === 'left')) return;
    const enter = Math.max(0, (Math.abs(lat) - ew - a.hw) / Math.abs(side)), leave = (Math.abs(lat) + ew + a.hw) / Math.abs(side);
    if (enter > (wild ? reach : 1)) return;
    const meet = lon + along * Math.min(enter, reach) - el - a.hl;
    if (meet < -a.hl || meet > 12 + a.v * 2.5) return;
    const arrive = meet / a.v;
    if (arrive > leave + 0.4 || arrive < enter - (a.hl * 2) / a.v - 0.3) return;
    this.evade(a, m, 0, clamp(1.2 - arrive / 2.5, 0.3, 1), wild ? 0.5 : -1);
  }

  evade(a: Agent, m: Mood, dir: number, urgency: number, grudge: number) {
    const now = this.sim.time, t = m.t, dull = t.kind === 'distracted' ? 1.5 : 0;
    m.coolAt = now + 2.5;
    m.next = null;
    this.begin(a, m, 'panic', 1.2 + (1 - t.nerve) * 1.5, 0);
    a.intend = null;
    const moved = dir !== 0 && this.dodge(a, m, dir, urgency);
    const stop = !moved || t.nerve < 0.35 || urgency > 0.85;
    m.cap = stop ? 0 : Math.max(4, a.v * 0.45);
    this.hardBrake(m, (moved ? 6.5 + urgency * 2.5 : 8.5) - dull, 0.9 + urgency * 0.8, moved ? Math.max(m.cap, Math.min(a.v, 4)) : 0);
    if (stop && t.nerve < 0.6) m.freeze = now + 1.2 + (1 - t.nerve) * 1.8;
    if (moved && stop) { m.cap = Math.max(0.6, Math.min(4, a.v)); m.until = Math.max(m.until, m.freeze); }
    if (a.v > 8) this.sound('skid', a);
    if (grudge > 0 && (m.miss === Infinity || grudge > m.missHeat)) { m.missHeat = grudge; m.miss = Math.min(m.miss, 0.5); m.missAt = now; }
    if (t.temper > 0.3 || urgency > 0.6) this.toot(m, t.temper > 0.6 ? 1 : 0, 0.25 + this.rng() * 0.4);
    this.cue(moved ? 'dodge' : 'panic', a);
  }

  startle(a: Agent) {
    const m = a.mood;
    if (!m || a.v < 4 || m.curb) return;
    this.begin(a, m, 'swerve', 1.5, Math.max(3, a.v * 0.5));
    this.hardBrake(m, 5, 0.7, m.cap);
  }

  private hardBrake(m: Mood, by: number, secs: number, floor: number) {
    m.brake = by; m.brakeUntil = this.sim.time + secs; m.floor = floor;
  }

  private begin(a: Agent, m: Mood, act: Act, secs: number, cap = Infinity) {
    if (m.act === 'rage' && act !== 'rage') return;
    m.act = act; m.until = this.sim.time + secs; m.cap = cap;
    if (act !== 'yield') { m.holdAt = Infinity; m.holdFor = null; }
    if (a.think < 0.1 && act === 'panic') a.think = 0.3;
  }

  private dodge(a: Agent, m: Mood, dir: number, urgency: number) {
    const l = a.lane, e = l.edge;
    if (a.passing || a.glide !== 0) return false;
    if (!l.src && !a.held.length && !e.internal && l.len - a.s > 10) {
      const to = e.lanes[l.index + dir];
      if (to && urgency > 0.4 && (!to.turns || to.turns.includes('through')) && runway(a, 40) > 25 && this.ops.moveTo(a, to, 0.7)) {
        this.ops.glide(a, a.glide, clamp(a.v * 1.1, 7, 18));
        a.blinkUntil = 0;
        return true;
      }
    }
    return this.nudge(a, m, dir * (1.6 + urgency), 2.6, 2) > 0.3;
  }

  private nudge(a: Agent, m: Mood, by: number, secs: number, fast: number) {
    const dir = Math.sign(by);
    let room = Math.min(Math.abs(by), leeway(a, dir, fast > 1));
    if (room < 0.12 || a.shift !== 0) return 0;
    const span = Math.max(10, a.v * 1.6);
    if (room > 0.5) {
      const others = this.agentsNear(a, span), near = this.ops.bodies(a.x, a.z, span + 30, this.list);
      while (room > 0.5 && stripTaken(a, dir * (room + 0.3), others, near, -4, span, this.player)) room -= 0.4;
    }
    m.nudgeGoal = dir * room; m.nudgeUntil = this.sim.time + secs; m.quick = fast > 1;
    return room;
  }

  private others: Agent[] = [];
  private grab2 = (o: Agent) => { this.others.push(o); };
  private agentsNear(a: Agent, r: number) { this.others.length = 0; this.sim.around(a.x, a.z, r + 15, this.grab2); return this.others; }


  private toot(m: Mood, style: 0 | 1 | 2, delay = 0, times = 1) {
    m.honks = times; m.honkAt = this.sim.time + delay; m.honkStyle = style;
  }

  private honk(a: Agent, m: Mood) {
    const now = this.sim.time;
    a.honkAt = now + 2;
    if (m.honkStyle && this.listen && now - this.lastBlast > 0.7) { this.lastBlast = now; this.sound(m.honkStyle === 1 ? 'hornLong' : 'hornDouble', a); }
    else this.sim.host.honk(a);
  }

  private canRage(a: Agent) {
    const p = this.player, now = this.sim.time;
    if (!this.mayRage || this.rager || now - this.rageAt < 45 || !inCar(p) || a.hl > 3.2) return false;
    const rx = p.x - a.x, rz = p.z - a.z, lon = rx * a.dx + rz * a.dz;
    const passing = lon > -20 && p.vx * a.dx + p.vz * a.dz > a.v + 3;
    return (lon > -3 || passing) && Math.hypot(rx, rz) < 70 && p.dx * a.dx + p.dz * a.dz > 0.3 && Math.hypot(p.vx, p.vz) < 38;
  }

  wronged(a: Agent, heat: number, crash: boolean, force?: Aftermath) {
    const m = a.mood, now = this.sim.time;
    if (!m) return;
    m.grudge = Math.min(1.5, m.grudge + heat);
    if (now < m.feelAt && !force && !crash) return;
    m.feelAt = now + 8;
    if (!crash) {
      this.cue('nearMiss', a);
      if (m.t.temper > 0.3 && m.honks === 0 && a.honkAt < now + 0.5) this.toot(m, m.t.temper > 0.6 ? 1 : 0, 0.3 + this.rng() * 0.5, m.t.temper > 0.8 ? 2 : 1);
    }
    const k = force ?? aftermath(m.t, clamp(heat * 0.7 + m.grudge * 0.4, 0, 1), this.rng(), this.canRage(a));
    m.next = k; m.nextAt = now + (crash ? 0 : 0.4 + this.rng() * 0.6);
  }

  private respond(a: Agent, m: Mood, k: Aftermath): void {
    const now = this.sim.time, free = this.canHalt(a);
    switch (k) {
      case 'rage': {
        const p = this.player;
        if (this.mayRage && inCar(p) && (p.x - a.x) * a.dx + (p.z - a.z) * a.dz < -2) {
          if (now < m.feelAt + 4 && Math.hypot(p.x - a.x, p.z - a.z) < 30) { m.next = 'rage'; m.nextAt = now + 0.5; return; }
          return this.respond(a, m, 'carryOn');
        }
        if (this.mayRage && this.startRage(a, m)) return;
        return this.respond(a, m, 'stop');
      }
      case 'stop':
        if (!free) return this.respond(a, m, 'carryOn');
        this.begin(a, m, 'shaken', 2.5 + this.rng() * 2.5, 0);
        m.freeze = m.until;
        this.sound(m.t.temper > 0.5 ? 'angry' : 'scared', a);
        this.cue('stop', a);
        return;
      case 'hazard':
        if (!free) { m.hazards = now + 4; this.cue('hazard', a); return; }
        this.begin(a, m, 'hazards', 5 + this.rng() * 4, 0);
        m.hazards = m.until + 0.5;
        this.nudge(a, m, 2, m.until - now, 1);
        this.sound(m.t.temper > 0.5 ? 'angry' : 'scared', a);
        this.cue('hazard', a);
        return;
      case 'carryOn':
        if (m.t.temper > 0.55) this.sound('angry', a);
        this.cue('carryOn', a);
        return;
      default: { const never: never = k; return never; }
    }
  }

  private canHalt(a: Agent) {
    return !a.lane.src && !a.held.length && !a.lane.edge.internal && !a.lane.edge.roundabout && !a.passing && this.ops.sinceJunction(a) > 6 && runway(a, 30) > 12;
  }


  startRage(a: Agent, m: Mood) {
    if (this.rager || m.curb || !inCar(this.player)) return false;
    const now = this.sim.time;
    if (!rageAllowed()) return false;
    this.rager = a; this.rageAt = now;
    this.begin(a, m, 'rage', 14 + this.rng() * 8);
    m.freeze = 0; m.hazards = 0; m.brakeUntil = 0; m.rageFrom = now; m.lostAt = 0; m.rerouteAt = 0; m.nudgeUntil = 0;
    a.h = { ...m.base, top: a.h.top, acc: m.base.acc * 2.2, dec: m.base.dec * 1.5, gap: 2, headway: 0.5 };
    this.toot(m, 1, 0.1);
    this.sound('angry', a);
    this.cue('rage', a);
    return true;
  }

  endRage(a: Agent, m: Mood) {
    if (m.act !== 'rage') return;
    const t = m.t;
    a.h = { acc: m.base.acc * t.acc, dec: m.base.dec * t.dec, gap: m.base.gap * t.gap, headway: m.base.headway * t.headway, top: a.h.top };
    m.act = 'none'; m.cap = Infinity; m.grudge = 0; m.feelAt = this.sim.time + 60; m.honks = 0;
    if (this.rager === a) this.rager = null;
    this.rageAt = this.sim.time;
    if (!a.lane.src && !a.held.length) { a.plan = []; this.ops.extend(a); }
    this.cue('calm', a);
  }

  private chase(a: Agent, m: Mood, b: Body) {
    const now = this.sim.time, rx = b.x - a.x, rz = b.z - a.z, d = Math.hypot(rx, rz), lon = rx * a.dx + rz * a.dz;
    if (lon < -12 || d > 90 || !this.onRoad) m.lostAt ||= now; else m.lostAt = 0;
    if ((m.lostAt && now - m.lostAt > 3.5) || !this.mayRage || (a.still > 4 && !a.atLight && a.wait !== 'yield')) { this.endRage(a, m); return; }
    if (now > a.honkAt && d < 40 && now > m.rageFrom + 2) { this.toot(m, this.rng() < 0.5 ? 1 : 2); a.honkAt = now + 3; }
    if (now < m.rerouteAt || a.lane.src || a.held.length) return;
    m.rerouteAt = now + 0.6;
    const e = a.lane.edge;
    if (e.lanes.length > 1 && a.glide === 0 && lon > 2 && lon < 40 && b.dx * a.dx + b.dz * a.dz > 0.8 && now - a.changedAt > 1.5) {
      const lat = (rz * a.dx - rx * a.dz);
      const to = Math.abs(lat) > e.laneW * 0.65 ? e.lanes[a.lane.index + Math.sign(lat)] : undefined;
      if (to && lon > 8 && this.ops.moveTo(a, to, 0.9)) { a.blinkUntil = 0; return; }
    }
    if (a.lane.len - a.s > 12 && this.strays(a, b)) {
      const was = a.plan;
      a.plan = [];
      this.ops.extend(a);
      if (!a.plan.length) a.plan = was;
    }
  }

  private strays(a: Agent, b: Body) {
    for (const k of [0, 1]) {
      const tx = b.x + b.vx * k, tz = b.z + b.vz * k;
      if (a.lane.path.project(tx, tz).dist > 9 && !a.plan.some((l) => l.path.project(tx, tz).dist < 9)) return true;
    }
    return false;
  }

  steer(a: Agent, mv: Move, l: Lane) {
    const m = a.mood, p = this.player;
    if (!m || m.act !== 'rage' || !p) return 1;
    if (mv.turn === 'uturn') return 0.01;
    const e = mv.to, tx = p.x + p.vx * 1.5, tz = p.z + p.vz * 1.5;
    let best = e.center.project(tx, tz).dist;
    if (e.center.len < 40) for (const q of e.moves) if (q.turn === 'straight') best = Math.min(best, q.to.center.project(tx, tz).dist);
    l.dst!.path.at(0, P);
    const dx = tx - P.x, dz = tz - P.z, d = Math.hypot(dx, dz) || 1, aim = (e.outX * dx + e.outZ * dz) / d;
    return (1000 / (1 + (best / 8) ** 2)) * (1.2 + aim) ** 2 + 1e-3;
  }


  private makeWay(a: Agent, m: Mood, rushing: boolean) {
    const l = a.lane, e = l.edge, t = m.t;
    if (l.src || a.held.length || a.passing || a.glide !== 0 || m.act !== 'none') return;
    if (t.kind === 'aggressive' && !rushing) {
      if (this.rng() < 0.5) { this.hardBrake(m, 4, 0.45, a.v * 0.6); this.toot(m, 0, 0.5); }
      return;
    }
    if (e.lanes.length > 1 && runway(a, 40) > 25) {
      const out = a.plan.find((q) => q.src && q.move!.turn !== 'straight');
      for (const dir of [1, -1]) {
        const to = e.lanes[l.index + dir];
        if (!to || (to.turns && !to.turns.includes('through')) || (to.funnel && l.len - a.s < 80)) continue;
        if (out && (out.move!.turn === 'right') !== (dir > 0)) continue;
        if (this.ops.askLane(a, to, 1)) { this.begin(a, m, 'makeWay', 3); this.cue('makeWay', a); return; }
      }
    }
    if (rushing && this.canHalt(a) && this.nudge(a, m, 1.8, 3.5, 1) > 0.6) {
      this.begin(a, m, 'makeWay', 2.5, Math.max(4, a.v * 0.6));
      this.cue('makeWay', a);
    } else if (!rushing && t.kind === 'hurried') { m.boost = this.sim.time + 5; }
  }

  private courtesy(a: Agent, m: Mood, b: Body, lon: number, lat: number, c: number, el: number, ew: number, speed: number) {
    const now = this.sim.time;
    if (m.act !== 'none' || now - m.yieldedAt < 25 || a.lane.src || a.held.length || lon < 12 || lon > 20 + a.v * 2 || a.v < 2 || a.v > 17) return;
    if (lon - el - a.hl < (a.v * a.v) / 5) return;
    const nose = b.dz * a.dx - b.dx * a.dz, gapW = Math.abs(lat) - ew - a.hw;
    const merging = Math.abs(c) > 0.6 ? speed > 0.6 && nose * lat < -0.15 && gapW < 1.6 && gapW > -0.8 : c < 0.6 && nose * lat < 0 && gapW > -0.5 && gapW < 2.6;
    if (!merging) return;
    m.yieldedAt = now;
    if (m.t.temper > 0.5 || m.roll > (a.lane.edge.rank >= 5 ? 0.35 : 0.75)) return;
    this.giveWay(a, m, b, lon - el - a.hl - 4);
  }

  private giveWay(a: Agent, m: Mood, who: Body | Agent, at: number) {
    const now = this.sim.time;
    this.begin(a, m, 'yield', 7);
    m.holdAt = Math.max(0, at); m.holdFor = who; m.holdFrom = now; m.yieldedAt = now;
    this.cue('yield', a);
  }

  private walkway(b: Body) {
    const now = this.sim.time, sp = Math.hypot(b.vx, b.vz);
    if (sp > 2.5) return;
    for (const a of this.around(b.x, b.z, 50)) {
      const m = a.mood, cw = a.lane.crossings;
      if (!m || !cw || a.lane.src || m.act !== 'none' || now - m.yieldedAt < 30 || a.v < 3 || a.lane.edge.rank >= 6) continue;
      for (const cs of cw) {
        const d = cs - a.s - a.hl;
        if (d < 10 || d > 45 || d < (a.v * a.v) / 5) continue;
        a.lane.path.at(cs, P);
        const rx = b.x - P.x, rz = b.z - P.z, lon = rx * P.dx + rz * P.dz, lat = rz * P.dx - rx * P.dz, off = Math.abs(lat + a.lane.lat) - a.lane.edge.width / 2;
        if (Math.abs(lon) > 2.5 || off < -0.5 || off > 2) continue;
        const face = (this.facing.z * P.dx - this.facing.x * P.dz) * -Math.sign(lat);
        if (face < 0.7) continue;
        m.yieldedAt = now;
        if (m.roll > 0.85 - m.t.temper * 0.6) break;
        this.giveWay(a, m, b, d - 3);
        m.footX = b.x; m.footZ = b.z;
        break;
      }
    }
  }

  private keepGiving(a: Agent, m: Mood) {
    const who = m.holdFor!, now = this.sim.time, held = now - m.holdFrom;
    const rx = who.x - a.x, rz = who.z - a.z, lon = rx * a.dx + rz * a.dz, lat = Math.abs(rz * a.dx - rx * a.dz);
    if (lon < 0 || a.lane.src || held > 6.5) return false;
    if ('mood' in who) return !who.dead && !!who.intend && queueOf(who.lane) !== queueOf(a.lane);
    if (who.kind === 'player') {
      const walked = Math.hypot(who.x - m.footX, who.z - m.footZ);
      return who === this.player && (walked < 1 ? held < 3 : walked < 9 && Math.hypot(who.vx, who.vz) > 0.2);
    }
    if (who !== this.player) return false;
    const into = lat < 1.3 && who.vx * a.dx + who.vz * a.dz > 2;
    return !into && (Math.hypot(who.vx, who.vz) > 0.3 || held < 4.5 || (a.still < 1.2 && Math.hypot(who.vx, who.vz) <= 0.3)) && lat < 12;
  }

  private letIn(a: Agent, m: Mood) {
    const l = a.lane, ls = l.edge.lanes, now = this.sim.time;
    if (now - m.yieldedAt < 10 || a.v < 3 || ls.length < 2) return;
    for (let k = l.index - 1; k <= l.index + 1; k += 2) {
      const n = ls[k];
      if (!n) continue;
      for (const o of queueOf(n)) {
        if (o.intend !== l) continue;
        const d = (o.s / n.len) * l.len - a.s;
        if (d > a.hl + o.hl + 1 && d < 25 && m.t.temper < 0.6) { m.yieldedAt = now; this.begin(a, m, 'makeWay', 1.8, Math.max(2, Math.min(a.v, o.v) - 1.5)); this.cue('merge', a); return; }
      }
    }
  }


  drive(a: Agent, m: Mood, span: number, v0: number) {
    const now = this.sim.time, ds = a.v * span;
    this.gap = Infinity; this.wait = 'none';
    if (m.curb) return this.parking.drive(a, m, m.curb, v0);
    if (m.honks > 0 && now >= m.honkAt) { m.honks--; m.honkAt = now + 1.1 + this.rng() * 0.8; this.honk(a, m); }
    if (m.next && now >= m.nextAt) {
      const k = m.next;
      if (!((k === 'stop' || k === 'hazard') && !this.canHalt(a) && now - m.nextAt < 4 && a.v > 1)) { m.next = null; this.respond(a, m, k); }
    }
    if (m.act !== 'none' && now > m.until) {
      if (m.act === 'rage') this.endRage(a, m); else { m.act = 'none'; m.cap = Infinity; m.holdAt = Infinity; m.holdFor = null; }
    }
    switch (m.act) {
      case 'rage':
        if (!inCar(this.player)) this.endRage(a, m);
        else {
          const p = this.player, lon = (p.x - a.x) * a.dx + (p.z - a.z) * a.dz;
          if (lon < 4 && lon > -10 && p.dx * a.dx + p.dz * a.dz > 0.7) v0 = Math.min(v0, Math.max(3, p.vx * a.dx + p.vz * a.dz + lon * 0.5));
        }
        break;
      case 'yield':
        m.holdAt -= ds;
        if (!this.keepGiving(a, m)) { m.act = 'none'; m.holdAt = Infinity; m.holdFor = null; break; }
        this.gap = Math.max(0, m.holdAt); this.wait = (m.holdFor as Body).kind === 'player' ? 'ped' : 'yield';
        break;
      case 'gawk':
        m.slowAt -= ds;
        if (m.slowAt < -8) { m.act = 'none'; m.slowTo = Infinity; break; }
        v0 = Math.min(v0, Math.sqrt(m.slowTo * m.slowTo + 3 * Math.max(0, m.slowAt)));
        break;
      case 'overtake':
        if (!a.passing && m.sweepLen === 0) m.act = 'none';
        break;
      case 'shaken': case 'hazards': case 'panic':
        if (a.lane.src && a.lane.group && (m.act !== 'panic' || now - (m.coolAt - 2.5) > 1)) { m.cap = Math.max(m.cap, 5); m.freeze = 0; }
        if (m.act !== 'panic' && a.lane.len - a.s < 3) m.until = 0;
        break;
      case 'swerve': case 'makeWay': case 'park': case 'parked': case 'pullOut': case 'none': break;
      default: { const never: never = m.act; return never; }
    }
    if (m.boost > now) v0 *= 1.15;
    if (m.cap < v0) {
      if (m.cap > 0.5) v0 = m.cap;
      else if (m.act === 'shaken' || m.act === 'hazards') { v0 = a.v > 0.6 ? Math.max(0.6, a.v - 6) : 0; if (a.v <= 0.6) this.wait = 'held'; }
      else { v0 = 0; this.wait = 'held'; }
    }
    if (m.freeze > now && !(m.quick && a.v > 0.2 && now < m.brakeUntil && m.floor > 0)) { v0 = a.v > 1 && now > m.brakeUntil ? Math.max(0.6, a.v - 6) : 0; this.wait = 'held'; }
    if (m.rolling) v0 = this.passCap(a, m, v0);
    if (a.v < 0.4 && a.still > 2.5) m.waiting = true;
    else if (a.v > 2) m.waiting = false;
    return v0;
  }

  accel(a: Agent, m: Mood, ac: number, acc: number) {
    const now = this.sim.time;
    if (m.curb?.phase === 'in') return this.parking.accel(a, m.curb, ac);
    if (a.blocker?.player && this.gap === Infinity) ac = dropBack(a, ac, now);
    if (now < m.brakeUntil && a.v > m.floor) ac = Math.min(ac, -m.brake);
    else if (a.v > 0.6 && ((m.cap === 0 && (m.act === 'shaken' || m.act === 'hazards')) || m.freeze > now)) ac = Math.min(ac, m.act === 'hazards' ? -2.8 : -4);
    if (m.waiting && ac > 0.4 && a.wait === 'queue' && m.t.lag > 0.25) {
      m.waiting = false;
      if (now - m.lagAt > 20) { m.lagAt = now; m.lagUntil = now + m.t.lag * 1.3; }
    }
    if (now < m.lagUntil && a.v < 0.5) ac = Math.min(ac, -2);
    return Math.min(ac, acc);
  }

  sway(a: Agent, m: Mood, ds: number, dt: number) {
    if (m.nudgeGoal !== m.bias && this.sim.time > m.nudgeUntil) { m.nudgeGoal = m.bias; m.quick = false; }
    m.steer = this.slide(a, m, ds, dt);
    m.wide = Math.abs(m.nudge) > 0.6;
  }

  private slide(a: Agent, m: Mood, ds: number, dt: number) {
    let steer = 0;
    if (m.sweepLen > 0) {
      if (a.shiftGoal !== m.sweepTo) m.sweepLen = 0;
      else {
        m.sweepAt = Math.min(1, m.sweepAt + ds / m.sweepLen);
        const u = m.sweepAt, by = m.sweepTo - m.sweepFrom;
        a.shift = u >= 1 ? m.sweepTo : m.sweepFrom + by * ease(u);
        steer -= clamp(Math.atan((by * 6 * u * (1 - u)) / m.sweepLen), -0.4, 0.4);
        if (u >= 1) m.sweepLen = 0;
      }
    }
    const diff = m.nudgeGoal - m.nudge;
    if (diff === 0 && m.nudgeV === 0) return steer;
    const top = Math.min(m.quick ? 3.4 : 1.0, a.v * (m.quick ? 0.5 : 0.22)), jerk = (m.quick ? 14 : 2.5) * dt;
    const want = Math.sign(diff) * Math.min(top, Math.sqrt((m.quick ? 8 : 2.4) * Math.abs(diff)));
    m.nudgeV += clamp(want - m.nudgeV, -jerk, jerk);
    if (a.v < 0.2) m.nudgeV = 0;
    const by = m.nudgeV * dt;
    if ((Math.abs(by) >= Math.abs(diff) && by * diff > 0) || (Math.abs(diff) < 0.01 && Math.abs(m.nudgeV) < 0.2)) { m.nudge = m.nudgeGoal; m.nudgeV = 0; }
    else m.nudge += by;
    return steer - clamp(Math.atan2(m.nudgeV, Math.max(a.v, 3)), -0.3, 0.3);
  }

  sweep(a: Agent, m: Mood, to: number, len: number) {
    m.sweepFrom = a.shift; m.sweepTo = to; m.sweepAt = 0; m.sweepLen = Math.max(3, len);
    a.shiftGoal = to; a.shiftV = 0;
  }


  private passCap(a: Agent, m: Mood, v0: number) {
    const b = a.passing;
    if (!b) { m.rolling = false; return v0; }
    const rx = b.x - a.x, rz = b.z - a.z, lon = rx * a.dx + rz * a.dz;
    const bv = Math.max(0, b.vx * a.dx + b.vz * a.dz);
    v0 = swingClear(a, m, b, v0);
    if (m.sweepLen > 0) {
      const left = lon - b.hl - a.hl - 0.5, rest = Math.abs(m.sweepTo - a.shift);
      if ((rest > 0.5 && left < rest * 1.5) || a.still > 0.5) { m.sweepLen = 0; return Math.min(v0, 2.5); }
      v0 = Math.min(v0, bv + clamp(4 + (left - rest * 2) * 0.6, 3, 14));
    }
    return Math.min(v0, 12 + Math.abs(b.vx * a.dx + b.vz * a.dz) * 2);
  }

  private obstacle(a: Agent, b: Body) {
    if (!isMover(b) || b.vx * b.vx + b.vz * b.vz > 0.6 || (b.siren && this.restFor(b) < 5)) return false;
    if (b.kind === 'crash') return this.restFor(b) > 2.5 || !this.rested.has(b);
    if (b.dwelling) return true;
    if (b.ai) return false;
    return this.restFor(b) > (b.player ? 3 + (1 - a.nerve) * 3 + (this.mayRage ? 0 : 4) : 1.5);
  }

  private swerve(a: Agent, m: Mood, b: Body, prefer = 0): boolean {
    const l = a.lane, e = l.edge;
    if (a.passing || a.glide !== 0 || a.ox !== 0 || a.oz !== 0 || a.shift !== 0 || l.src || a.held.length || e.internal || e.roundabout) return false;
    this.ops.ahead(a, 0, P);
    const rx = b.x - P.x, rz = b.z - P.z, fwd = rx * P.dx + rz * P.dz;
    if (fwd < a.hl + 3) return false;
    this.ops.ahead(a, fwd, P);
    const c = Math.abs(b.dx * P.dx + b.dz * P.dz), sn = Math.abs(b.dx * P.dz - b.dz * P.dx);
    if (P.dx * a.dx + P.dz * a.dz < 0.97) return false;
    const qx = b.x - P.x, qz = b.z - P.z, lat = qz * P.dx - qx * P.dz, hw = sn * b.hl + c * b.hw, hl = c * b.hl + sn * b.hw;
    if (runway(a, 80) < fwd + hl + 16) return false;
    const room = fwd - hl - a.hl;
    const fits = (s: number) => Math.abs(l.lat + s) < e.width / 2 - a.hw + 0.1 && Math.abs(s) > 0.2;
    const left = lat - hw - a.hw - 0.8, right = lat + hw + a.hw + 0.8;
    const sides = prefer > 0 || (Math.abs(right) < Math.abs(left) - 0.8 && !prefer) ? [right, left] : [left, right];
    for (const s of sides) {
      if (!fits(s) || (prefer && Math.sign(s) !== Math.sign(prefer))) continue;
      const oncoming = !e.oneway && l.lat + s < a.hw;
      if (s > 0 && e.bike && !e.bike.shared && l.lat + s + a.hw > e.bike.lat - 0.6) continue;
      if (room < Math.abs(s) * 2.2) continue;
      if (!this.ops.sideClear(a, s, Math.max(fwd + hl + 12, 20) + (oncoming ? 25 : 0), b)) continue;
      a.passing = b; a.intend = null;
      m.rolling = true;
      m.nudgeGoal = m.bias; m.nudgeUntil = 0;
      this.sweep(a, m, s, Math.min(room - 0.5, clamp(Math.abs(s) * 7, 8, 26)));
      if (Math.abs(s) > 1 && m.roll <= m.t.signals + 0.2) { a.blink = s < 0 ? 'left' : 'right'; a.blinkUntil = this.sim.time + 2.5; }
      this.begin(a, m, 'overtake', 30);
      this.cue('overtake', a);
      return true;
    }
    return false;
  }

  private anticipate(a: Agent, m: Mood, raw: number): boolean {
    if (a.v < 1 || a.queued || m.act !== 'none') return false;
    const o = a.leader;
    if (o && o.passing && raw < 40 && !o.trip) {
      const b = o.passing;
      if (isMover(b) && b.vx * b.vx + b.vz * b.vz < 0.6 && this.sim.bodies.includes(b)) return this.swerve(a, m, b, Math.sign(o.shiftGoal));
      return false;
    }
    const b = a.blocker;
    if (!b || a.scanGap > Math.min(50, 22 + a.v * 2.5) || raw < a.scanGap || !this.obstacle(a, b)) return false;
    const ls = a.lane.edge.lanes;
    if (ls.length > 1 && !a.lane.src) {
      for (const to of [ls[a.lane.index - 1], ls[a.lane.index + 1]]) {
        if (to && (!to.turns || to.turns.includes('through')) && this.ops.laneFree(a, to, 1.1) && !this.blockedAhead(a, to)) {
          if (a.scanGap > 25 ? this.ops.askLane(a, to, 1.1) : this.ops.moveTo(a, to, 1)) { this.cue('overtake', a); return true; }
        }
      }
    }
    return this.swerve(a, m, b);
  }

  private blockedAhead(a: Agent, to: Lane) {
    to.path.at((a.s / a.lane.len) * to.len, P);
    return stripOn(P, this.ops.bodies(a.x + a.dx * 25, a.z + a.dz * 25, 40, this.list), a.hw + 0.2, -6, 50);
  }

  private passRider(a: Agent, m: Mood, raw: number) {
    const o = a.leader, l = a.lane, e = l.edge;
    if (!o || o.cls !== BIKE || pullingIn(o) || raw > 25 || o.v < 2.5 || o.lane.edge !== e || m.t.weave < 0.3 || this.rng() > m.t.weave * 0.4) return false;
    const s = o.lane.lat - l.lat - o.hw - a.hw - 1.1;
    if (Math.abs(l.lat + s) > e.width / 2 - a.hw || runway(a, 130) < 110 || a.glide !== 0 || a.ox !== 0 || a.shift !== 0) return false;
    if (queueOf(l)[queueOf(l).indexOf(o) - 1]?.s - o.s < 50) return false;
    if (!this.ops.sideClear(a, s, 90, null)) return false;
    a.passing = { x: o.x + o.dx * o.v * 4, z: o.z + o.dz * o.v * 4, vx: o.dx * o.v, vz: o.dz * o.v, hl: o.hl, hw: o.hw, dx: o.dx, dz: o.dz, kind: 'vehicle', ref: o };
    m.rolling = true; m.rider = o;
    this.sweep(a, m, s, clamp(raw - 1, 6, 16));
    a.blink = 'left'; a.blinkUntil = this.sim.time + 2;
    this.begin(a, m, 'overtake', 30);
    this.cue('overtake', a);
    return true;
  }

  private carryPast(a: Agent, m: Mood) {
    let b = a.passing!;
    const o = m.rider;
    if (o) {
      if (o.dead) { b.x = a.x - a.dx * 50; b.z = a.z - a.dz * 50; }
      else { b.x = o.x; b.z = o.z; b.vx = o.dx * o.v; b.vz = o.dz * o.v; }
    }
    const l = a.lane, lon = (b.x - a.x) * a.dx + (b.z - a.z) * a.dz, q = queueOf(l);
    const back = a.hl + b.hl + 3;
    let done = lon < -back && !q.some((k) => k !== a && Math.abs(k.s - a.s) < k.hl + a.hl + 3);
    if (!done && !o && lon > b.hl + a.hl + 4) {
      const gone = b.vx * b.vx + b.vz * b.vz > 9 || !this.sim.bodies.includes(b);
      const time = lon - b.hl - a.hl > 10;
      let threat = false;
      if (time && Math.abs(a.shiftGoal) > 1.2) {
        this.ops.ahead(a, 0, P);
        const fx = P.dx, fz = P.dz, px = P.x, pz = P.z;
        threat = this.agentsNear(a, 90).some((k) => {
          if (k.dx * fx + k.dz * fz > -0.6 || k.v < 1) return false;
          const rx = k.x - px, rz = k.z - pz, d = rx * fx + rz * fz;
          return d > 0 && d < lon + k.v * 4 && Math.abs(rz * fx - rx * fz - a.shiftGoal) < k.hw + a.hw + 0.3;
        });
      }
      done = gone || threat;
    }
    if (!done && !o && lon < 2 && lon > -back - 6) {
      for (const k of this.ops.bodies(a.x + a.dx * 10, a.z + a.dz * 10, 25, this.list)) {
        if (k === b || !isMover(k) || k.ai || k.vx * k.vx + k.vz * k.vz > 0.6) continue;
        this.ops.ahead(a, 10, P);
        const rx = k.x - P.x, rz = k.z - P.z, d = rx * P.dx + rz * P.dz + 10, w = rz * P.dx - rx * P.dz;
        const c = Math.abs(k.dx * P.dx + k.dz * P.dz), sn = Math.abs(k.dx * P.dz - k.dz * P.dx), ew = sn * k.hl + c * k.hw;
        if (d > lon + 2 && d - lon < 18 && Math.abs(w) < a.hw + ew && Math.abs(w - a.shiftGoal) > a.hw + ew + 0.3 && runway(a, 60) > d + 16) { a.passing = b = k; return; }
      }
    }
    if (a.still > 8 && !alongside(a, this.sim.bodies) && !q.some((k) => k !== a && Math.abs(k.s - a.s) < k.hl + a.hl + 2)) done = true;
    if ((l.src && l.group && !l.edge.from.minor) || (runway(a, 20) < 8 && lon < 0 && !alongside(a, this.sim.bodies) && !q.some((k) => k !== a && Math.abs(k.s - a.s) < k.hl + a.hl + 1))) done = true;
    if (!done) return;
    a.passing = null; m.rolling = false; m.rider = null;
    q.sort((x, y) => y.s - x.s);
    if (Math.abs(a.shift) > 0.2 && a.v > 2) this.sweep(a, m, 0, clamp(a.v * 1.8, 8, 22) * clamp(Math.abs(a.shift) / 2.5, 0.6, 1));
    else { a.shiftGoal = 0; m.sweepLen = 0; }
  }


  decide(a: Agent, m: Mood, raw: number): boolean {
    const now = this.sim.time, l = a.lane, e = l.edge;
    if (m.curb) return true;
    if (m.rolling && a.passing) { this.carryPast(a, m); return true; }
    m.rolling = false; m.rider = null;
    if (a.passing && a.stuck < 25 && alongside(a, this.sim.bodies)) return true;
    if (a.passing || a.pull > now || a.push > 0 || a.halt > now) return false;
    if (m.grudge > 0 && now > m.feelAt) m.grudge = Math.max(0, m.grudge - 0.02);
    if (m.act === 'shaken' || m.act === 'hazards' || m.act === 'panic' || m.act === 'yield') return a.still < 12;
    if (l.src || a.held.length) {
      if (this.scenes.length && m.act === 'none' && !l.group) this.gawk(a, m);
      return false;
    }
    if (this.scenes.length && m.act === 'none') this.gawk(a, m);
    if (a.intend) {
      if (m.t.signals < 1 && (a.id * 0.618 + Math.floor(now / 10) * 0.377) % 1 > m.t.signals) a.blinkUntil = 0;
      return false;
    }
    if (m.sweepLen === 0 && (this.anticipate(a, m, raw) || this.passRider(a, m, raw))) return true;
    if (this.parking.usable && raw > 30 && this.parking.consider(a, m)) return true;
    const b = a.blocker;
    if (b && (b.player || b.kind === 'player') && a.still > 1.2 && m.t.temper > 0.6 && now > a.honkAt && (a.wait === 'ped' || a.wait === 'blocked')) {
      this.toot(m, m.t.temper > 0.85 ? 1 : 2); a.honkAt = now + 6;
    }
    if (m.act === 'rage') return a.stuck < 12;
    if (e.lanes.length > 1 && l.len - a.s > 6) {
      this.letIn(a, m);
      if (m.sweepLen === 0 && passDawdler(this.sim, this.ops, a, m, raw)) return true;
      if (m.sweepLen === 0 && this.chooseLane(a, m, raw)) return a.stuck < 12;
    }
    return false;
  }

  private gawk(a: Agent, m: Mood) {
    for (const s of this.scenes) {
      const rx = s.x - a.x, rz = s.z - a.z, lon = rx * a.dx + rz * a.dz;
      if (lon < 8 || lon > 55 || Math.abs(rz * a.dx - rx * a.dz) > s.r || Math.abs(s.y - a.y) > 4 || a.v < 4) continue;
      if (s === m.gawked || (s.ref && a.blocker === s.ref)) continue;
      m.gawked = s;
      if (m.roll > 0.85 - m.t.weave * 0.5) continue;
      this.begin(a, m, 'gawk', 12);
      m.slowAt = lon - 8; m.slowTo = Math.max(4, this.ops.cruise(a, a.lane.edge) * (s.slow + 0.15 * m.roll));
      this.cue('gawk', a);
      return;
    }
  }

  private frontD = 0;
  private front(a: Agent, to: Lane) {
    const s = (a.s / a.lane.len) * to.len, q = queueOf(to);
    for (let j = q.length - 1; j >= 0; j--) if (q[j].s > s && q[j] !== a) { this.frontD = q[j].s - s; return q[j]; }
    this.frontD = Infinity;
    return null;
  }

  private open(to: Lane | undefined): to is Lane { return !!to && (!to.turns || to.turns.includes('through')) && !to.converge; }

  private chooseLane(a: Agent, m: Mood, raw: number): boolean {
    const now = this.sim.time, l = a.lane, e = l.edge, ls = e.lanes, t = m.t, o = a.leader;
    if (a.glide !== 0 || now - a.changedAt < 9 - t.weave * 5 || m.act !== 'none' || !this.open(l)) return false;
    const run = runway(a, 150), v0 = this.ops.cruise(a, e);

    if (o && o.v < 2.5 && raw < 60 && raw > 6 && o.lane.edge === e && (o.atLight || o.wait === 'queue' || o.wait === 'red') && run < 150) {
      if (this.rng() > 0.15 + t.weave * 0.4) return false;
      let best: Lane | null = null, gain = 14 - t.weave * 5;
      for (const k of [l.index - 1, l.index + 1]) {
        const to = ls[k];
        if (!this.open(to) || (a.plan[0]?.move && !this.sim.g.link(to, a.plan[0].move).legal)) continue;
        this.front(a, to);
        const g = Math.min(this.frontD, l.len - a.s) - raw - a.hl * 2;
        if (g > gain) { gain = g; best = to; }
      }
      return !!best && this.ops.askLane(a, best, 1);
    }
    if (run < 70 || a.v < 5) return false;

    if (o && !o.lane.src && o.lane.edge === e && raw < 25 + a.v * 2.2 && o.v > 3 && o.acc > -1.5) {
      const lead = this.ops.cruise(o, e);
      const deficit = v0 - Math.max(lead, o.v * 0.95);
      if (deficit > 3.6 - t.weave * 2.2 && this.rng() < 0.1 + t.weave * 0.6) {
        for (const k of t.weave > 0.75 ? [l.index - 1, l.index + 1] : [l.index - 1]) {
          const to = ls[k];
          if (!this.open(to) || to.funnel) continue;
          const f = this.front(a, to);
          if (f && this.frontD < 90 && f.v < v0 * 0.92) continue;
          if (this.ops.askLane(a, to, 1.8 - t.weave * 0.6)) return true;
        }
      }
      return false;
    }
    if (o && raw < 40) return false;

    const right = ls[l.index + 1], left = ls[l.index - 1];
    if (t.side > 0 && this.open(right) && !right.funnel && e.rank >= 5 && this.rng() < t.side * 0.05) {
      const f = this.front(a, right);
      if ((!f || this.frontD > 110) && !right.agents.some((k) => k.s < (a.s / l.len) * right.len && a.s - k.s < 40)) return this.ops.askLane(a, right, 2);
    } else if (t.side < -0.4 && this.open(left) && !left.funnel && l.index === ls.length - 1 && run > 120 && this.rng() < 0.02) {
      const f = this.front(a, left);
      if (!f || this.frontD > 100) return this.ops.askLane(a, left, 1.8);
    }
    return false;
  }
}

function stripOn(p: { x: number; z: number; dx: number; dz: number }, list: Body[], hw: number, from: number, to: number) {
  for (const b of list) {
    if (!isMover(b)) continue;
    const rx = b.x - p.x, rz = b.z - p.z, d = rx * p.dx + rz * p.dz;
    if (d > from && d < to && Math.abs(rz * p.dx - rx * p.dz) < hw + b.hw && b.vx * b.vx + b.vz * b.vz < 4) return true;
  }
  return false;
}

calmTemper(Behavior.prototype);
