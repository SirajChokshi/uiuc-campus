
import { wrapAngle, yawFromDir } from '../../../core/geo.ts';
import { hash2, rngFrom } from '../site.ts';
import type { Drive, Foot } from './pose.ts';
import { BREEDS, type Breed, type Kind } from './species.ts';

export type Ground = 'grass' | 'paved' | null;
export interface P { x: number; y: number; z: number }
export interface Perch extends P {
  yaw: number;
  beside?(o: number): Perch | null;
}
export interface Habitat {
  ground(x: number, z: number): number;
  cover(x: number, z: number): Ground;
  town(x: number, z: number): number;
  trees(x: number, z: number): number;
  ledge(x: number, z: number, r: number, rnd: () => number): Perch | null;
  clear(a: P, b: P): boolean;
  seen(x: number, y: number, z: number): boolean;
}
export interface Mover { x: number; z: number; speed: number }

const CELL = 32, SPAWN = 50, DROP = 68;
const HAUNTS: Record<'green' | 'bare' | 'town', [Kind, number][]> = {
  green: [['robin', 4.5], ['cardinal', 1.8], ['jay', 1.8], ['sparrow', 0.5], ['crow', 0.7]],
  bare: [['robin', 3], ['crow', 1.2], ['sparrow', 0.6]],
  town: [['sparrow', 3], ['pigeon', 2.4]],
};
const GROUPS = { green: 0.42, bare: 0.24, town: 0.42 };

export type State = 'ground' | 'fly' | 'perch';
interface Flight { a: P; b: P; c: P; d: P; len: number; s: number; t: number; end: State; perch?: Perch }
interface Group { kind: Kind; x: number; z: number; on: Ground; members: Bird[]; goal?: { at: P; end: State; perch?: Perch; t: number } }

export interface Bird {
  kind: Kind; x: number; y: number; z: number; yaw: number; state: State; alpha: number;
  readonly rigged: true;
  d: Drive; g: Group;
  wait: number; tx: number; tz: number; going: boolean; pace: number; calm: number; shy: number;
  look: number; lookT: number; peckT: number; pecks: number;
  alarm: number; held: number; from: { x: number; z: number };
  f?: Flight;
  planted: Foot[]; swing?: { k: number; i: number; from: Foot };
  leaving: boolean;
}

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v)), mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (v: number, to: number, k: number, dt: number) => v + (to - v) * Math.min(1, k * dt);
const gap = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const TAU = Math.PI * 2;

function bez(f: Flight, t: number, o: P) {
  const u = 1 - t, A = u * u * u, B = 3 * u * u * t, C = 3 * u * t * t, D = t * t * t;
  o.x = A * f.a.x + B * f.b.x + C * f.c.x + D * f.d.x; o.y = A * f.a.y + B * f.b.y + C * f.c.y + D * f.d.y; o.z = A * f.a.z + B * f.b.z + C * f.c.z + D * f.d.z;
  return o;
}
const sides = (b: Breed) => 0.26 * b.torso[0] * b.size;
const behind = (b: Breed) => (0.2 * b.torso[2] * Math.cos(b.stance) + 0.36 * b.torso[1] * Math.sin(b.stance) - 0.1) * b.size;

const tmp: P = { x: 0, y: 0, z: 0 }, aim: Foot = { x: 0, y: 0, z: 0 };

export class Flock {
  birds: Bird[] = [];
  private H: Habitat; private rnd: () => number; private seed: number;
  readonly max: number;
  onFlush?: (b: Bird) => void;
  private cells = new Set<string>();
  private timer = 0; private sense = 0; private fresh = true; private time = 0;
  private me: Mover = { x: 0, z: 0, speed: 0 };

  constructor(H: Habitat, rnd: () => number, max: number) {
    this.H = H; this.rnd = rnd; this.max = max; this.seed = Math.floor(rnd() * 1e6);
  }

  reset() { this.birds = []; this.cells.clear(); this.fresh = true; this.timer = 0; }
  private r(a: number, b: number) { return a + (b - a) * this.rnd(); }

  update(dt: number, me: Mover, active: boolean, people: () => Mover[]) {
    Object.assign(this.me, me);
    this.time += dt;
    if ((this.timer -= dt) <= 0) { this.timer = 1; this.populate(active); }
    if ((this.sense -= dt) <= 0) {
      this.sense = 0.25;
      if (this.birds.length) {
        for (const b of this.birds) if (b.state === 'ground' && gap(b, me) < b.shy * (1 + Math.min(1.5, Math.max(0, me.speed - 2) * 0.25))) this.flush(b, me.x, me.z);
        for (const p of people()) if (p.speed > 0.6) for (const b of this.birds) if (b.state === 'ground' && gap(b, p) < b.shy * 0.45) this.flush(b, p.x, p.z);
      }
    }
    for (const b of this.birds) this.live(b, dt);
    if (this.birds.some((b) => b.leaving && b.alpha <= 0)) this.birds = this.birds.filter((b) => { if (b.leaving && b.alpha <= 0) { b.g.members.splice(b.g.members.indexOf(b), 1); return false; } return true; });
  }


  private populate(active: boolean) {
    const { x, z } = this.me;
    for (const b of this.birds) if (!active || (gap(b, this.me) > DROP && !(b.f && gap(b.f.d, this.me) < SPAWN))) b.leaving = true;
    if (!active) return;
    for (const c of this.cells) { const [i, j] = c.split(',').map(Number); if (Math.hypot((i + 0.5) * CELL - x, (j + 0.5) * CELL - z) > DROP + CELL) this.cells.delete(c); }
    const first = this.fresh;
    this.fresh = false;
    for (let i = Math.floor((x - SPAWN) / CELL); i <= Math.floor((x + SPAWN) / CELL); i++) for (let j = Math.floor((z - SPAWN) / CELL); j <= Math.floor((z + SPAWN) / CELL); j++) {
      const key = `${i},${j}`;
      if (this.cells.has(key) || hash2(i, j, this.seed + 1) > GROUPS.green) continue;
      if (Math.hypot((i + 0.5) * CELL - x, (j + 0.5) * CELL - z) > SPAWN + CELL * 0.5) continue;
      this.cells.add(key);
      this.settle(i, j, key, first);
    }
  }

  private settle(i: number, j: number, key: string, first: boolean) {
    const R = rngFrom(Math.floor(hash2(i, j, this.seed) * 2 ** 31)), roll = hash2(i, j, this.seed + 1);
    for (let n = 0; n < 10; n++) {
      const cx = (i + R()) * CELL, cz = (j + R()) * CELL;
      const on = this.H.cover(cx, cz);
      if (!on) continue;
      const town = this.H.town(cx, cz) > 0.5, where = town ? 'town' : on === 'paved' ? null : this.H.trees(cx, cz) >= 2 ? 'green' : 'bare';
      if (!where) continue;
      if (roll > GROUPS[where]) return;
      const list = HAUNTS[where];
      let pick = R() * list.reduce((s, l) => s + l[1], 0), kind = list[0][0];
      for (const [k, w] of list) if ((pick -= w) <= 0) { kind = k; break; }
      const B = BREEDS[kind], d = Math.hypot(cx - this.me.x, cz - this.me.z);
      if (d > SPAWN) { this.cells.delete(key); return; }
      if (d < (first ? 8 : 30)) return;
      const count = Math.min(this.max - this.birds.length, B.group[0] + Math.floor(R() * (B.group[1] - B.group[0] + 1)));
      const g: Group = { kind, x: cx, z: cz, on, members: [] };
      const arrive = !first && this.H.seen(cx, this.H.ground(cx, cz), cz);
      for (let m = 0; m < count; m++) {
        const a = R() * TAU, s = m ? 0.6 + R() * (B.gait === 'run' ? 4 : 1.6) : 0, bx = cx + Math.cos(a) * s, bz = cz + Math.sin(a) * s;
        if (this.H.cover(bx, bz) !== on) continue;
        const b = this.add(g, bx, bz);
        if (arrive) {
          const spot = { x: bx, y: b.y, z: bz }, u = (bx - this.me.x) / d, w = (bz - this.me.z) / d, sx = bx + u * 26 + this.r(-6, 6), sz = bz + w * 26 + this.r(-6, 6);
          const from = { x: sx, y: this.H.ground(sx, sz) + 9, z: sz };
          const f = this.path(from, spot, 'ground');
          if (!f) { this.birds.pop(); g.members.pop(); continue; }
          Object.assign(b, from); this.launch(b, f); b.d.air = 1; b.d.flap = 1;
        }
      }
      return;
    }
  }

  place(kind: Kind, x: number, z: number, yaw?: number) { return this.add({ kind, x, z, on: this.H.cover(x, z) ?? 'grass', members: [] }, x, z, yaw); }

  private add(g: Group, x: number, z: number, yaw = this.r(0, TAU)): Bird {
    const B = BREEDS[g.kind], y = this.H.ground(x, z);
    const b: Bird = {
      kind: g.kind, x, y, z, yaw, state: 'ground', alpha: 0, rigged: true, g,
      d: { yaw, air: 0, pitch: 0, roll: 0, beat: this.rnd(), flap: 0, flare: 0, step: 0, move: 0, peck: 0, look: 0, tilt: 0, flick: 0, scale: this.r(0.93, 1.07), feet: [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }] },
      wait: this.r(0.2, 3), tx: x, tz: z, going: false, pace: B.pace * this.r(0.85, 1.15), calm: this.r(30, 120), shy: B.shy * this.r(0.8, 1.25),
      look: 0, lookT: 0, peckT: 0, pecks: 0, alarm: -1, held: 0, from: { x: 0, z: 0 }, planted: [], leaving: false,
    };
    g.members.push(b); this.birds.push(b); this.plant(b);
    return b;
  }


  private home(b: Bird, i: number, ahead = 0, out: Foot = { x: 0, y: 0, z: 0 }) {
    const B = BREEDS[b.kind], s = sides(B) * (i ? -1 : 1), c = Math.cos(b.yaw), sn = Math.sin(b.yaw), z = behind(B) - ahead;
    out.x = b.x + s * c + z * sn; out.z = b.z - s * sn + z * c; out.y = 0;
    return out;
  }
  private plant(b: Bird) { b.planted = [this.home(b, 0), this.home(b, 1)]; b.swing = undefined; }

  private gait(b: Bird, B: Breed) {
    const d = b.d, hop = B.gait === 'hop', per = hop ? 1 : 2, half = B.stride / per;
    if (b.going) {
      const k = Math.floor(d.step * per);
      if (b.swing?.k !== k) { if (b.swing) this.land(b, B); b.swing = { k, i: hop ? 0 : k & 1, from: { ...b.planted[hop ? 0 : k & 1] } }; }
    } else if (b.swing) this.land(b, B);
    const c = Math.cos(b.yaw), s = Math.sin(b.yaw), w = b.swing, t = (d.step * per) % 1;
    for (let i = 0; i < 2; i++) {
      let f = b.planted[i];
      const o = d.feet[i];
      let lift = 0;
      if (w && (hop || w.i === i)) {
        f = this.home(b, i, hop ? 0 : half * (1.5 - t), aim);
        if (!hop) { f.x = mix(w.from.x, f.x, t); f.z = mix(w.from.z, f.z, t); }
        lift = Math.sin(t * Math.PI) * (hop ? 0.3 : 0.2) * B.size * B.leg[0];
      }
      const dx = f.x - b.x, dz = f.z - b.z;
      let lx = dx * c - dz * s, lz = dx * s + dz * c;
      const hx = sides(B) * (i ? -1 : 1), hz = behind(B), most = Math.max(B.stride * 0.5, B.size * B.leg[0]), l = Math.hypot(lx - hx, lz - hz);
      if (l > most && f !== aim) {
        lx = hx + ((lx - hx) * most) / l; lz = hz + ((lz - hz) * most) / l;
        f.x = b.x + lx * c + lz * s; f.z = b.z - lx * s + lz * c;
      }
      o.x = lx; o.y = lift; o.z = lz;
    }
  }
  private land(b: Bird, B: Breed) {
    if (B.gait === 'hop' || !b.going) { this.home(b, 0, 0, b.planted[0]); this.home(b, 1, 0, b.planted[1]); }
    else this.home(b, b.swing!.i, B.stride * 0.25, b.planted[b.swing!.i]);
    b.swing = undefined;
  }

  private live(b: Bird, dt: number) {
    const B = BREEDS[b.kind], d = b.d;
    b.alpha = clamp(b.alpha + (b.leaving ? -dt : dt * 1.5));
    if (dt <= 0) return;
    switch (b.state) {
      case 'ground': this.forage(b, B, dt); break;
      case 'perch': this.roost(b, B, dt); break;
      case 'fly': this.fly(b, B, dt); break;
      default: { const never: never = b.state; void never; }
    }
    d.yaw = b.yaw;
  }

  private idle(b: Bird, B: Breed, dt: number) {
    const d = b.d;
    d.air = ease(d.air, 0, 10, dt); d.flap = ease(d.flap, 0, 8, dt); d.flare = ease(d.flare, 0, 8, dt); d.roll = ease(d.roll, 0, 8, dt);
    if ((b.lookT -= dt) <= 0) { b.lookT = this.r(0.3, 1.8); b.look = this.rnd() < 0.3 ? 0 : this.r(-1.05, 1.05); d.tilt = this.r(-0.3, 0.3); if (this.rnd() < 0.2) d.flick = 1; }
    d.look = ease(d.look, b.going || b.pecks ? 0 : b.look, 18, dt);
    d.flick = ease(d.flick, 0, 5, dt);
    let peck = 0;
    if (b.pecks > 0) {
      const rate = B.gait === 'walk' ? 2.2 : B.gait === 'run' ? 1.6 : 3.2;
      b.peckT += dt * rate;
      if (b.peckT >= 1) { b.peckT = 0; b.pecks--; }
      peck = Math.sin(Math.min(1, b.peckT * 1.3) * Math.PI);
    }
    d.peck = ease(d.peck, peck, 20, dt);
  }

  private forage(b: Bird, B: Breed, dt: number) {
    const d = b.d;
    if (b.alarm >= 0 && (b.alarm -= dt) < 0) { b.alarm = -1; if (this.takeOff(b, b.from.x, b.from.z, true)) return; b.held = this.time + 2; }
    b.calm -= dt;
    let moved = 0;
    if (b.going) {
      const dx = b.tx - b.x, dz = b.tz - b.z, l = Math.hypot(dx, dz), err = wrapAngle(yawFromDir(dx, dz) - b.yaw);
      b.yaw += clamp(err, -9 * dt, 9 * dt);
      if (Math.abs(err) < 0.5) {
        moved = Math.min(l, b.pace * dt);
        if (l > 1e-4) { b.x += (dx / l) * moved; b.z += (dz / l) * moved; }
        b.y = this.H.ground(b.x, b.z);
        d.step += moved / B.stride;
        if (l - moved < 0.005) {
          b.going = false; b.wait = this.r(0.5, B.gait === 'run' ? 2.5 : 4); d.step = Math.ceil(d.step - 0.1);
          if (this.rnd() < 0.7) { b.pecks = 1 + Math.floor(this.rnd() * 3); b.peckT = 0; }
        }
      }
    } else if ((b.wait -= dt) <= 0 && b.pecks <= 0) {
      b.wait = this.r(1, 4);
      if (b.calm < 0 && gap(b, this.me) > 10) { b.calm = this.r(40, 140); if (this.takeOff(b, b.x, b.z, false)) return; }
      if (this.rnd() < 0.3) { b.pecks = 1 + Math.floor(this.rnd() * 3); b.peckT = 0; }
      else this.wander(b, B);
    }
    d.move = ease(d.move, moved > 0 ? 1 : 0, 12, dt);
    this.gait(b, B);
    this.idle(b, B, dt);
  }

  walk(b: Bird, x: number, z: number) { b.tx = x; b.tz = z; b.going = true; b.pecks = 0; }

  private wander(b: Bird, B: Breed) {
    const hop = B.gait === 'hop', a = this.r(0, TAU);
    let l = this.r(B.roam[0], B.roam[1]);
    if (hop) l = B.stride * Math.max(1, Math.round(l / B.stride));
    let dx = Math.cos(a), dz = Math.sin(a);
    const off = Math.hypot(b.g.x - b.x, b.g.z - b.z);
    if (off > 4) { dx = mix(dx, (b.g.x - b.x) / off, 0.7); dz = mix(dz, (b.g.z - b.z) / off, 0.7); const n = Math.hypot(dx, dz) || 1; dx /= n; dz /= n; }
    const tx = b.x + dx * l, tz = b.z + dz * l;
    if (this.H.cover(tx, tz) !== b.g.on || this.H.cover(b.x + dx * l * 0.5, b.z + dz * l * 0.5) !== b.g.on) return;
    if (Math.hypot(tx - this.me.x, tz - this.me.z) < b.shy + 1) return;
    if (!this.H.clear({ x: b.x, y: b.y + 0.2, z: b.z }, { x: tx + dx * 0.2, y: this.H.ground(tx, tz) + 0.2, z: tz + dz * 0.2 })) return;
    this.walk(b, tx, tz);
  }


  startle(x: number, z: number, r: number) { for (const b of this.birds) if (b.state === 'ground' && Math.hypot(b.x - x, b.z - z) < r) this.flush(b, x, z); }

  private flush(b: Bird, x: number, z: number) {
    if (b.alarm >= 0 || this.time < b.held) return;
    b.from = { x, z }; b.alarm = this.r(0.05, 0.4);
    for (const o of b.g.members) if (o !== b && o.state === 'ground' && o.alarm < 0 && gap(o, b) < 8) { o.alarm = b.alarm + this.r(0.05, 0.6); o.from = b.from; }
  }

  private takeOff(b: Bird, fx: number, fz: number, scared: boolean) {
    const B = BREEDS[b.kind], g = b.g;
    let goal = scared && g.members.length > 1 && g.goal && this.time - g.goal.t < 3 && Math.hypot(g.goal.at.x - fx, g.goal.at.z - fz) > 12 ? g.goal : undefined;
    for (let n = 0; n < 6; n++) {
      let at: P, end: State = 'ground', perch: Perch | undefined;
      if (goal) {
        end = goal.end; perch = goal.perch;
        const o = g.members.indexOf(b) * 0.6 + 0.3;
        goal = undefined;
        if (perch) {
          perch = perch.beside?.(o) ?? undefined;
          if (!perch) continue;
          at = perch;
        } else { const s = this.spot(g.goal!.at.x, g.goal!.at.z, 1.5); if (!s) continue; at = s; }
      } else if (this.rnd() < B.roofs) {
        perch = this.H.ledge(b.x, b.z, 40, this.rnd) ?? undefined;
        if (!perch || gap(perch, b) < 8 || Math.hypot(perch.x - fx, perch.z - fz) < 10 || gap(perch, this.me) > 55) continue;
        at = perch; end = 'perch';
      } else {
        const away = Math.atan2(b.z - fz, b.x - fx), s = this.landing(b, scared ? away : this.r(0, TAU), scared ? 1.1 + n * 0.4 : Math.PI, 16, 38, 14, n < 3 ? g.on : null);
        if (!s) continue;
        at = s;
      }
      const f = this.path({ x: b.x, y: b.y, z: b.z }, at, end, perch);
      if (!f) continue;
      if (!g.goal || this.time - g.goal.t >= 3) g.goal = { at, end, perch, t: this.time };
      if (end === 'ground') { g.x = at.x; g.z = at.z; g.on = this.H.cover(at.x, at.z) ?? g.on; }
      this.launch(b, f);
      if (scared) this.onFlush?.(b);
      return true;
    }
    return false;
  }

  private landing(b: Bird, a: number, spread: number, lo: number, hi: number, safe: number, on: Ground): P | null {
    for (let i = 0; i < 14; i++) {
      const h = a + this.r(-spread, spread), l = this.r(lo, hi), x = b.x + Math.cos(h) * l, z = b.z + Math.sin(h) * l, d = Math.hypot(x - this.me.x, z - this.me.z);
      if (d < safe || d > 52) continue;
      const s = this.spot(x, z, 0, on);
      if (s) return s;
    }
    return null;
  }

  private spot(x: number, z: number, r: number, on?: Ground): P | null {
    x += this.r(-r, r); z += this.r(-r, r);
    const c = this.H.cover(x, z);
    return c && (!on || c === on) ? { x, y: this.H.ground(x, z), z } : null;
  }

  private path(a: P, d: P, end: State, perch?: Perch, away?: number): Flight | null {
    const D = gap(a, d);
    if (D < 6) return null;
    const ux = (d.x - a.x) / D, uz = (d.z - a.z) / D, up = Math.max(d.y - a.y, 0), side = this.rnd() < 0.5 ? -1 : 1;
    const rising = a.y - this.H.ground(a.x, a.z);
    for (const sg of [side, -side]) {
      const bow = sg * D * this.r(0.28, 0.42), crest = Math.max(a.y, d.y) + clamp(D * this.r(0.1, 0.18), 2.5, 6.5);
      const b: P = { x: a.x + (ux * 0.25 - uz * bow / D) * D, y: rising > 2 ? crest : Math.max(crest, a.y + up * 0.8 + 3), z: a.z + (uz * 0.25 + ux * bow / D) * D };
      const c: P = { x: d.x + (-ux * 0.3 - uz * (bow / D) * 0.8) * D, y: crest - (perch ? -1.5 : 0.5), z: d.z + (-uz * 0.3 + ux * (bow / D) * 0.8) * D };
      if (perch) { c.x = d.x - Math.sin(perch.yaw) * Math.min(8, D * 0.3); c.z = d.z - Math.cos(perch.yaw) * Math.min(8, D * 0.3); c.y = d.y + 3; }
      if (away !== undefined) { b.x = mix(b.x, a.x - Math.sin(away) * 8, 0.6); b.z = mix(b.z, a.z - Math.cos(away) * 8, 0.6); b.y = a.y + 1.5; }
      const f: Flight = { a, b, c, d: { x: d.x, y: d.y, z: d.z }, len: 0, s: 0, t: 0, end, perch };
      let prev: P = { x: a.x, y: a.y + 0.4, z: a.z }, ok = true, off = 0;
      const L = Math.hypot(D, d.y - a.y), cx = (d.x - a.x) / L, cy = (d.y - a.y) / L, cz = (d.z - a.z) / L;
      for (let i = 1; i <= 8 && ok; i++) {
        bez(f, i / 8, tmp);
        const ox = tmp.x - a.x, oy = tmp.y - a.y, oz = tmp.z - a.z, along = ox * cx + oy * cy + oz * cz;
        off = Math.max(off, Math.hypot(ox - cx * along, oy - cy * along, oz - cz * along));
        const q = { x: tmp.x, y: tmp.y + 0.4, z: tmp.z }, g = this.H.ground(q.x, q.z);
        ok = q.y > g + 0.2 && this.H.clear(prev, q);
        prev = q;
      }
      if (!ok || off < L * 0.08) continue;
      for (let i = 1, px = a.x, py = a.y, pz = a.z; i <= 16; i++) { bez(f, i / 16, tmp); f.len += Math.hypot(tmp.x - px, tmp.y - py, tmp.z - pz); px = tmp.x; py = tmp.y; pz = tmp.z; }
      return f;
    }
    return null;
  }

  private launch(b: Bird, f: Flight) {
    b.f = f; b.state = 'fly'; b.going = false; b.pecks = 0; b.swing = undefined; b.alarm = -1; b.look = 0; b.d.move = 0; b.d.tilt = 0;
    b.yaw = yawFromDir(f.b.x - f.a.x, f.b.z - f.a.z);
  }

  private fly(b: Bird, B: Breed, dt: number) {
    const f = b.f!, d = b.d;
    f.t += dt;
    const left = (1 - f.s) * f.len, v = B.air * mix(0.45, 1, clamp(f.t / 1.2)) * mix(0.3, 1, clamp(left / 7));
    f.s = Math.min(1, f.s + (v * dt) / f.len);
    bez(f, f.s, tmp);
    let y = tmp.y;
    const cycle = (f.t * (B.bound < 1 ? 1.7 : 0.45) + d.scale * 7) % 1, burst = f.t < 0.9 || left < 6 || f.d.y > f.a.y + 4 && f.s < 0.6 || cycle < (B.bound < 1 ? B.bound : 0.65);
    if (B.bound < 0.7) y += Math.sin(cycle * TAU) * 0.12 * Math.sin(f.s * Math.PI);
    const dx = tmp.x - b.x, dy = y - b.y, dz = tmp.z - b.z, h = Math.hypot(dx, dz);
    if (h > 1e-4) {
      const err = wrapAngle(yawFromDir(dx, dz) - b.yaw);
      b.yaw += clamp(err, -6 * dt, 6 * dt);
      d.roll = ease(d.roll, clamp(-err * 6, -0.7, 0.7), 5, dt);
      d.pitch = ease(d.pitch, clamp(Math.atan2(dy, h) * 0.7, -0.5, 0.6) * (burst ? 1 : 0.3), 6, dt);
    }
    b.x = tmp.x; b.y = y; b.z = tmp.z;
    d.air = ease(d.air, 1, 12, dt);
    d.flap = ease(d.flap, burst ? 1 : B.bound < 0.7 ? 0 : 0.4, 10, dt);
    d.flare = ease(d.flare, clamp(1 - left / 3.5), 8, dt);
    const rate = Math.min(B.beat, 9) * (f.t < 0.6 ? 1.15 : 1);
    if (burst) d.beat += dt * rate; else if (d.flap > 0.2 && B.bound >= 0.7) d.beat = ease(d.beat, Math.round(d.beat), 6, dt); else d.beat += dt * rate * 0.5;
    d.look = ease(d.look, 0, 8, dt); d.peck = ease(d.peck, 0, 10, dt);
    if (f.s >= 1) {
      b.x = f.d.x; b.y = f.d.y; b.z = f.d.z; b.state = f.end; b.f = undefined;
      b.wait = this.r(1, 3); b.calm = this.r(f.end === 'perch' ? 12 : 50, f.end === 'perch' ? 40 : 150);
      if (f.perch) b.tx = f.perch.yaw;
      this.plant(b); this.gait(b, B);
    }
  }

  private roost(b: Bird, B: Breed, dt: number) {
    b.yaw += clamp(wrapAngle(b.tx - b.yaw), -3 * dt, 3 * dt);
    this.plant(b); this.gait(b, B);
    this.idle(b, B, dt);
    if ((b.calm -= dt) > 0) return;
    b.calm = this.r(5, 15);
    if (this.rnd() < 0.5) return;
    for (let n = 0; n < 4; n++) {
      const s = this.landing(b, Math.atan2(-Math.cos(b.tx), -Math.sin(b.tx)), 1.3, 12, 35, 12, null);
      if (!s) return;
      const f = this.path({ x: b.x, y: b.y, z: b.z }, s, 'ground', undefined, b.tx);
      if (f) { b.g.x = s.x; b.g.z = s.z; b.g.on = this.H.cover(s.x, s.z) ?? b.g.on; this.launch(b, f); return; }
    }
  }
}
