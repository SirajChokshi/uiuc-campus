import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../../../core/data.ts';
import type { Anim } from '../../../../characters/api.ts';
import type { Vehicle } from '../../../../vehicles/api.ts';
import type { Markers } from '../../../fx.ts';
import { dist, Path, type CoursePoint } from '../../../graph.ts';
import { BAD, GOOD, type Bar } from '../../../packs/jobs/panel.ts';
import type { Rng } from '../../../packs/jobs/roads.ts';
import { clamp, ease, mix } from '../../../packs/jobs/rules.ts';
import type { Figure } from '../../../packs/jobs/shift.ts';
import { kit } from '../../../plan.ts';
import type { Sites } from '../../../sites.ts';
import type { PilotHint } from '../../job.ts';
import { GOLD, MARSHAL, RIVALS, type Cast, type Float, type Host, type Mark, type Pickup, type Rail, type Result, type RivalFloat } from '../api.ts';
import type { Look, Move } from '../looks.ts';
import { clearance } from '../rail.ts';
import { onRoute, sideStreet, smooth } from '../route.ts';
import { tuning } from '../rules.ts';

export const PURPLE = RIVALS.shirt;
export const MAJOR = 'Kazoo drum major';
export const any = <T>(a: readonly T[], rng: Rng): T => a[Math.floor(rng() * a.length) % a.length];
export const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
export const tap = (h: Host, key: string, on = true) => (on && h.age % 0.8 < 0.15 ? [key] : []);
export const skip = (h: Host) => h.done({ score: 0, title: '', skip: true });

export function across(path: Path, s: number, p: XZ) {
  const q = onRoute(path, s);
  return (p[0] - q.at[0]) * Math.cos(q.yaw) - (p[1] - q.at[1]) * Math.sin(q.yaw);
}
export const lane = (path: Path, s: number) => clamp(path.sample(s).width / 2 - 1.9, 3.3, 4.2);


export const ceiling = (h: Host) => (h.forking ? h.halt + 155 : Math.min(h.path.length - 80, h.halt + 65));
export const halt = (h: Host) => h.halt - 5;
export const heldBack = (h: Host) => h.held;

export interface Entry { way: Path; j: number; side: number }

export function entry(sites: Sites, path: Path, lo: number, hi: number, rng: Rng, back = 32): Entry | null {
  if (hi < lo) return null;
  for (const k of [0.3, 0.7, 0, 1]) {
    const off = sideStreet(sites, path, mix(lo, hi, k), 130, rng);
    if (!off || off.length < back + 40) continue;
    const j = path.project(off.points[0].at).s + 12;
    if (j < lo || j > hi) continue;
    const side = across(path, j, off.sample(40).at) >= 0 ? 1 : -1;
    const pts: CoursePoint[] = [];
    for (let u = back + 12; u > 24; u -= 4) { const q = off.sample(u); pts.push({ at: q.at, width: q.width }); }
    for (let u = j + 14; u < Math.min(path.length - 2, j + 700); u += 5) { const q = path.sample(u); pts.push({ at: q.at, width: q.width }); }
    if (pts.length < 20) continue;
    return { way: smooth(new Path(pts), 3), j, side };
  }
  return null;
}

function exit(h: Host, s: number, from: XZ, reach = 140, look = 50): Path | null {
  const off = sideStreet(h.roads.sites, h.path, s + look, 180, h.rng) ?? sideStreet(h.roads.sites, h.path, s + look + 60, 180, h.rng);
  if (!off) return null;
  const j = h.path.project(off.points[0].at).s;
  if (j < s + 6 || j > s + reach) return null;
  const pts: CoursePoint[] = [{ at: from, width: 10 }];
  for (let u = s + 8; u < j - 4; u += 6) pts.push({ at: h.path.sample(u).at, width: 10 });
  return smooth(new Path([...pts, ...off.points]), 2);
}


export function toot(h: Host, p: XZ, volume = 0.7) {
  h.sfx('kazoo', volume, p);
}
export function puff(h: Host, p: XZ, color = PURPLE, count = 70, up = 3) {
  h.sh.burst('confetti', h.sh.s.ground(p, up), { count, scale: 1.5, color });
}
export function lob(h: Host, a: XZ, b: () => XZ, color = PURPLE) {
  for (let i = 1; i <= 4; i++) h.sh.later(i * 0.08, () => {
    const q = b(), k = i / 5;
    h.sh.burst('confetti', h.sh.s.ground([mix(a[0], q[0], k), mix(a[1], q[1], k)], 3.5 + Math.sin(k * Math.PI) * 2.5), { count: 22, scale: 1.2, color });
  });
}

export const foe = (hit?: () => void): Cast => ({ role: 'foe', name: RIVALS.short, judge: (o) => { if (o.byPlayer) hit?.(); return true; } });
export function player(h: Host, p: XZ, face: XZ, move: Move, hit?: () => void): Figure | null {
  const f = h.cast('prankster', p, kit.yawTo(p, face), 'idle', foe(hit));
  if (f && move === 'drum') h.looks.equip('band', f.ch);
  f?.play(h.looks.anim(move), 'cheer');
  return f;
}
export function dress(h: Host, look: Look, p: XZ, yaw = 0, spare?: Look): THREE.Object3D | null {
  const l = h.looks.has(look) ? look : spare && h.looks.has(spare) ? spare : null;
  return l ? h.dress(l, p, yaw, { kind: 'scenery', judge: () => true }) : null;
}


const MOVES: Move[] = ['kazoo', 'drum', 'megaphone'];
const crew = (h: Host) => (h.sh.low ? 2 : 3);

export class Kazoo {
  h: Host; r: RivalFloat; band: { f: Figure; move: Move }[] = [];
    s: number; joins: number;
  side: number; onRoute = false; gone = false;
    stun = 0;
    guard = 0;
    drag = 0.35;
    boxed = 0; blocking = false;
  private route: Path; private shell?: THREE.Object3D; private wobble = 0; private swerve = 0; private bumped = -9; private told = -9;

  constructor(h: Host, r: RivalFloat, joins: number, side: number) {
    this.h = h; this.r = r; this.joins = joins; this.side = side; this.route = h.path;
    this.s = h.path.project(r.at, Math.max(0, joins - 150), joins + 150).s;
    this.shell = r.shell;
    (r.riders ?? []).forEach((f, i) => { const move = MOVES[i % 3]; if (move === 'drum') h.looks.equip('band', f.ch); f.play(h.looks.anim(move), 'cheer'); this.band.push({ f, move }); });
  }

  static stage(h: Host, e: Entry | null, kerb: number, side = -1): Kazoo | null {
    if (e) { const r = h.rivalFloat(e.way, 0, crew(h)); return r && new Kazoo(h, r, e.j, e.side); }
    const r = h.rivalFloat(h.stretch(kerb, kerb + 700), 0, crew(h));
    if (!r) return null;
    r.park(side * lane(h.path, kerb));
    const k = new Kazoo(h, r, kerb, side); k.onRoute = true;
    return k;
  }
  static behind(h: Host, side = -1): Kazoo | null {
    const tail = Math.min(...h.floats.map((f) => f.s));
    for (const back of [75, 110, 150]) {
      const s = Math.max(0, Math.min(tail, h.pos) - back), p = h.on(s).at;
      if (h.seen(p) || s > tail - 15) continue;
      const k = Kazoo.stage(h, null, s, side);
      if (k) k.r.speed = 10;
      return k;
    }
    return null;
  }

  static bring(h: Host, k: Kazoo | null, most = 200): Kazoo | null {
    if (k && k.joins > h.lead.s + 15 && k.joins < h.lead.s + most) return k;
    const b = Kazoo.behind(h, k?.side ?? -1);
    if (!b) return k && k.joins > h.lead.s - 60 ? k : null;
    if (k) k.leave(true);
    return b;
  }

  go(speed = 12) { this.r.cruise = speed; this.r.speed = Math.max(this.r.speed, speed * 0.6); return this; }
  emerge(lead: number) {
    const left = Math.max(1, dist(this.r.at, this.h.on(this.joins).at) + 8);
    const eta = (this.joins - lead - this.h.lead.s) / Math.max(5, this.h.lead.speed);
    this.r.cruise = clamp(left / Math.max(0.5, eta), 0, 15);
  }

  get at() { return this.r.at; }
  get d() { return dist(this.h.here, this.r.at); }
    get gap() { return this.s - this.h.lead.s; }
  get lane() { return this.side * lane(this.h.path, this.s); }

  private rock(dt: number) {
    if (!this.shell || this.wobble <= 0) return;
    this.wobble = Math.max(0, this.wobble - dt);
    this.shell.rotation.z = Math.sin(this.wobble * 22) * 0.05 * this.wobble;
  }
  play(a?: Anim) { for (const b of this.band) b.f.play(a ?? this.h.looks.anim(b.move), a ? 'idle' : 'cheer'); }
  flinch(a: Anim = 'startle') { for (const b of this.band) b.f.act(a); }

  track(dt: number) {
    const h = this.h, r = this.r;
    if (h.path !== this.route) { this.route = h.path; if (this.onRoute) { const side = r.side; r.follow(h.stretch(h.path.project(r.at).s, h.path.length)); r.side = side; } }
    const q = h.path.project(r.at, Math.max(0, this.s - 40), this.s + 60);
    this.s = q.s;
    if (!this.onRoute && q.d < 5 && q.s > this.joins + 4) { this.onRoute = true; r.side = this.lane; }
    this.rock(dt);
    this.stun = Math.max(0, this.stun - dt); this.guard = Math.max(0, this.guard - dt);
    this.swerve = Math.max(0, this.swerve - dt);
    const room = clearance(r.v, r.at, r.v.yaw, h.sh.ride);
    this.blocking = this.onRoute && room < 14 && Math.abs(across(h.path, h.pos, h.here) - across(h.path, this.s, r.at)) < 2.6;
    if (this.blocking) {
      this.boxed += dt;
      if (this.boxed > 0.5 && h.age - this.told > 6) { this.told = h.age; h.sh.panel.callout('Boxed in!', GOOD, 'Hold their lane', true); h.sh.sound('brake_squeal', 0.5, r.v.position); }
    } else this.boxed = Math.max(0, this.boxed - dt * 0.7);
  }

  roll(want: number, dodge = true) {
    const h = this.h, r = this.r;
    if (dodge && this.boxed > mix(3.6, 2.4, h.hard) && this.swerve <= 0 && !this.beside()) {
      this.side = -this.side; this.boxed = 0; this.swerve = 4;
      r.v.indicator = this.side > 0 ? 'right' : 'left';
      h.later(3, () => { r.v.indicator = null; });
      toot(h, r.at); h.sh.panel.callout('They’re swerving round you!', PURPLE, `Cut ${this.side > 0 ? 'right' : 'left'}`, true);
    }
    if (this.onRoute) r.side = this.lane;
    r.cruise = this.stun > 0 ? want * this.drag : this.swerve > 1.5 ? Math.max(want, 5) : want;
  }
  beside() { return this.h.floats.some((f) => !f.away && Math.abs(f.s - this.s) < 14); }

  mark(hit: () => void, o: Partial<Mark> = {}): Mark {
    const m: Mark = { at: () => this.r.at, r: 4.5, up: 3.2, weight: 2, label: 'Blast the kazoo float', live: () => !this.gone && this.guard <= 0, ...o, hit: () => { this.wobble = 0.8; this.flinch('flinch'); hit(); } };
    this.h.cannon.target(m);
    return m;
  }
  crash(o: Vehicle | undefined, bump?: () => void) {
    if (o !== this.r.v) return false;
    if (bump && this.h.age - this.bumped > 2.5) { this.bumped = this.h.age; this.wobble = 0.8; bump(); }
    return true;
  }

  paintLane(fx: Markers) {
    if (!this.onRoute) return;
    const pts: XZ[] = [], from = Math.floor(this.s / 5) * 5 + 5;
    for (let u = from; u < from + 35; u += 5) pts.push(this.h.on(u, this.lane).at);
    fx.guide(pts, this.blocking ? GOOD : PURPLE, 1.6, from);
  }

  pilot(keys: string[], block = false): PilotHint {
    const h = this.h;
    if (!this.onRoute) return h.drive(h.on(this.joins + 10, -this.lane * 0.5).at, { cruise: 16, keys });
    const off = across(h.path, h.pos, h.here);
    if (Math.abs(off) > 12 || h.pos < this.s - 120) return h.drive(this.at, { keep: 18, cruise: 18, keys });
    const gap = h.pos - this.s, want = block ? 13 : -16;
    let side = block ? this.lane : -this.side * 3;
    if (block && gap < 8) side = -this.side * 2.6;
    if (block && gap > want + 6) return { goal: h.here, stop: true, keys };
    const cruise = clamp(this.r.speed + (want - gap) * 0.8 + (block && gap < 8 ? 8 : 0), 0, 20);
    if (cruise < 1.5) return Math.abs(off) < 2.5 && !block ? cruiseTo(h, side, 5, keys) : { goal: h.here, stop: true, keys };
    return cruiseTo(h, side, cruise, keys);
  }

  leave(beaten: boolean) {
    if (this.gone) return;
    this.gone = true;
    const h = this.h, r = this.r;
    r.yields = true; r.v.indicator = beaten ? 'hazard' : null;
    this.play(beaten ? 'cower' : 'cheer');
    if (beaten && this.h.age > 3) r.battered?.(true);
    if (beaten) h.sh.later(2.5, () => this.play('hands_on_hips'));
    const speed = beaten ? 11 : 14;
    if (!this.onRoute && r.s < 8) { r.cruise = 0; return; }
    const s = h.path.project(r.at).s, tail = Math.min(...h.floats.map((f) => f.s));
    const way = s > h.lead.s - 5 || !this.onRoute ? exit(h, Math.max(s, this.onRoute ? s : this.joins), r.at, beaten ? 150 : 200) : null;
    if (way && (this.onRoute || s > this.joins)) { r.follow(way); r.cruise = speed; return; }
    if (!this.onRoute) { r.cruise = speed; r.side = this.lane; this.later(speed); return; }
    const far = s < tail - 8 ? null : exit(h, s, r.at, 320, 220);
    if (far) { r.follow(far); r.cruise = speed; return; }
    const stop = s < tail - 8 ? s + 6 : s + (beaten ? 40 : 80);
    const end = Math.min(stop, Math.max(s + 8, ceiling(h) + 40), h.path.length - 4);
    r.follow(h.stretch(s, Math.max(s + 6, end)));
    r.side = this.side * clamp(h.path.sample(end).width / 2 - 1.4, 3.3, 5.5);
    r.cruise = Math.min(speed, 10);
  }
  private later(speed: number) {
    this.h.sh.later(6, () => {
      const s = this.h.path.project(this.r.at).s;
      if (s < this.joins) return;
      this.r.follow(exit(this.h, s, this.r.at, 200) ?? this.h.stretch(s, Math.min(this.h.path.length - 2, s + 60)));
      this.r.side = this.side * 3.4; this.r.cruise = speed;
    });
  }
}

export function cruiseTo(h: Host, side: number, cruise: number, keys: string[], to = h.pos + 70, stop = false): PilotHint {
  const pts: XZ[] = [];
  for (let u = h.pos + 7; u < Math.min(to, h.path.length - 1); u += 5) {
    let o = side;
    const f = h.floats.find((c) => !c.away && Math.abs(c.s - u) < 12);
    if (f) { const c = across(h.path, f.s, f.at); if (Math.abs(o - c) < 2.9) o = c + (o >= c ? 2.9 : -2.9); }
    pts.push(h.on(u, o).at);
  }
  if (pts.length < 2) return { goal: h.here, stop: true, keys };
  return { goal: pts[pts.length - 1], path: pts, cruise, stop, keys };
}


export type How = 'blast' | 'block' | 'hype' | 'bump';
const HOW: Record<How, string> = { blast: 'Blasted back with confetti', block: 'Blocked their line', hype: 'Out-hyped them', bump: 'Shoved off the road' };

export interface Words { won: string; wonSay: string; lost: string; lostSay: string }

export class Tug {
  h: Host; v: number; label: string;
    t = 0;
  by: Record<How, number> = { blast: 0, block: 0, hype: 0, bump: 0 };
  hurt = 0; over = false;
    rallied = false; private last = false; private bank = 0;
    glow = 0;
  get busy() { return this.h.busy; }
  private cheered = -9; private crate?: Pickup; private supplied = 0;
    get refill() { return this.crate && !this.crate.taken && this.h.cannon.ammo <= 2 ? this.crate.at : undefined; }
    wind = 0; private windFor = 0; private strike?: () => void; private next = 6;

  constructor(h: Host, label: string, start = 0.5) {
    this.h = h; this.label = label;
    this.v = clamp(start + h.standing * 0.06, 0.2, 0.8);
  }
  get how(): How { return (Object.keys(this.by) as How[]).reduce((a, b) => (this.by[b] > this.by[a] ? b : a)); }
  get note() { return HOW[this.how]; }

  push(d: number, how?: How) {
    if (this.over || this.v >= 1 || this.v <= 0) return;
    if (d > 0 && how) { this.by[how] += d; d *= mix(1, 0.85, this.h.hard); }
    this.move(d);
  }
  private move(d: number) {
    if (this.over || this.v >= 1 || this.v <= 0) return;
    if (d < 0) d *= mix(1, 1.2, this.h.hard) * (this.busy ? 0.75 : 1);
    this.v = clamp(this.v + d);
    if ((!this.rallied || this.last) && this.v > 0.92) { this.bank += this.v - 0.92; this.v = 0.92; }
    if (this.v > 0.995) this.v = 1; else if (this.v < 0.005) this.v = 0;
  }
  blast(d: number) { this.push(d, 'blast'); }
  earn(d: number, how: How) {
    this.by[how] += d; d *= mix(1, 0.85, this.h.hard);
    this.move(d * 0.35); this.glow = Math.min(0.3, this.glow + d * 0.65);
  }
  flow(dt: number, rate = 0.065) {
    if (this.glow <= 0 || this.last) return;
    const d = Math.min(this.glow, rate * dt); this.glow -= d; this.move(d);
  }
  hype(d: number, wait = 1.6) {
    const h = this.h;
    if (h.age - this.cheered < wait) return false;
    this.cheered = h.age; this.push(d, 'hype');
    h.cheer(); h.sh.sound('cheer', 0.6); h.sh.sound('bowl_roar', 0.3);
    puff(h, h.here, GOLD, 60, 2.5);
    return true;
  }
  ready(wait = 1.6) { return this.h.age - this.cheered >= wait; }

  damage(f: Float, a: number, why: string, most = 0.45) {
    const d = Math.min(a, most - this.hurt);
    if (f.out || d <= 0.01) return;
    this.hurt += d; this.h.hurt(f, d, why);
  }

  volley(dt: number, on: boolean, every: number, len: number, warn: () => void, strike: () => void) {
    if (this.wind > 0) {
      this.wind -= dt;
      if (this.wind <= 0) { this.wind = 0; this.next = every; this.last = false; const s = this.strike; this.strike = undefined; s?.(); }
      return;
    }
    if (!on || (this.next -= dt) > 0) return;
    this.wind = this.windFor = len; this.strike = strike; warn();
  }
  comeback(len: number, warn: () => void, strike: () => void, at = 0.72, grit = 2) {
    if (this.rallied || this.v < at || this.over) return false;
    this.rallied = this.last = true; this.grit = grit; this.bank = 0; this.v = Math.min(this.v, 0.8);
    this.h.sfx('kazooFanfare'); this.wind = this.windFor = len; this.strike = () => { this.bank = 0; this.glow = 0; strike(); }; warn();
    return true;
  }
  get winding() { return this.wind > 0 ? 1 - this.wind / this.windFor : 0; }
    grit = 0;
  get fighting() { return this.last; }
  stop(text = 'Solo spoiled!', rest = 7) {
    if (this.wind <= 0) return false;
    if (this.last && --this.grit > 0) { this.wind = Math.max(this.wind, 2); this.h.sh.panel.callout('Keep pushing!', GOOD, '', true); this.h.sh.sound('select', 0.6); return true; }
    this.wind = 0; this.strike = undefined; this.next = rest;
    if (this.last) { this.last = false; this.v = clamp(this.v + Math.min(0.08, this.bank)); this.bank = 0; }
    this.h.sh.panel.callout(text, GOOD, '', true); this.h.sh.sound('checkpoint', 0.5);
    return true;
  }

  supply(need = 2, near?: XZ) {
    const h = this.h;
    if (h.cannon.ammo > need || (this.crate && !this.crate.taken) || this.supplied >= 2) return;
    const f = h.lead, s = Math.min(h.path.length - 10, Math.max(f.s, h.pos) + 32);
    const side = across(h.path, h.pos, h.here) > 0 ? 1.5 : -1.5;
    const c = (this.crate = h.crate(near ?? h.on(s, side).at)); this.supplied++;
    const o = c.o, a = h.sh.s.ground(f.at, 3), b = o.position.clone();
    h.sh.stage.animate(0.9, (k) => { const u = ease(k); o.position.set(mix(a.x, b.x, u), mix(a.y, b.y, u) + Math.sin(u * Math.PI) * 4, mix(a.z, b.z, u)); o.scale.setScalar(0.3 + 0.7 * u); });
    h.sh.panel.callout('Refill incoming', GOOD, 'Our crew tossed out more confetti', true);
  }

  bar(extra?: string, flash?: string): Bar {
    const us = Math.round(this.v * 100);
    return { label: this.label, value: this.v, color: this.v >= 0.5 ? GOLD : '#a66bff', urgent: !!flash || this.v < 0.25, text: flash ?? extra ?? `Us ${us}–${100 - us} Kazoos` };
  }

  verdict(limit: number) {
    if (this.v >= 0.999) return 1;
    if (this.v <= 0.001) return -1;
    return this.t > limit ? (this.v >= 0.5 ? 1 : -1) : 0;
  }

  settle(won: boolean, w: Words, edge: number, note?: string, more: Partial<Result> = {}) {
    if (this.over) return;
    this.over = true;
    const h = this.h, k = clamp(edge), swing = mix(0.2, 0.4, k);
    h.shift(won ? swing : -swing); h.sfx(won ? 'kazooSad' : 'kazooFanfare');
    if (won) h.done({ score: mix(0.6, 1, k), title: w.won, note: note ?? this.note, spirit: mix(0.08, 0.14, k), say: [MARSHAL, w.wonSay], tags: ['rival-beaten'], ...more });
    else h.done({ score: mix(0.3, 0.05, k), title: w.lost, note: note ?? 'The kazoos pull ahead', spirit: -mix(0.14, 0.22, k), say: [MARSHAL, w.lostSay], tags: ['rival-ahead'], ...more });
  }
  edge(par: number, limit: number) { return clamp(1 - (this.t - par) / Math.max(1, limit - par) - this.hurt); }
}

export function warn(h: Host, text: string, note: string) {
  h.sh.panel.callout(text, BAD, note, true); h.sh.sound('whistle', 0.7);
}

export function announce(h: Host, title: string, note: string, line: string, taunt: string) {
  const before = h.history.filter((q) => q.id === 'rival').at(-1);
  h.sh.alarm(title, note, 'notify'); h.sfx('kazooFanfare');
  h.sh.say(MARSHAL, line);
  h.sh.also(MAJOR, !before ? taunt : before.score >= 0.35 ? `Rematch! ${taunt}` : `Back for more humiliation? ${taunt}`);
}

export const pace = (h: Host) => tuning(h.level).speed;
