import type { SquirrelState } from './api.ts';
import { OFFER_RADIUS } from './offer.ts';
import { barkAt, type Bark } from './bark.ts';
import { Census, MAP_SEED, cellRng, type Home } from './census.ts';
import type { Controls } from './pose.ts';
import { mayStartle, maySwat } from './peaceful-groups/calm.ts';

export interface Tree { id: string; x: number; y: number; z: number; trunk: number; height: number;   top: number; bark?: Bark | null }
export interface FootPath { x: number; z: number; dx: number; dz: number; width: number; road?: boolean }
export interface Mover { x: number; z: number; vx: number; vz: number; kind: 'player' | 'person' | 'bike' | 'car';   fx?: number; fz?: number; hw?: number; hl?: number }

export interface Habitat {
  ground(x: number, z: number): number;
  open(x: number, z: number): boolean;
  road?(x: number, z: number): boolean;
  soft(x: number, z: number): boolean;
  trees(x: number, z: number, r: number): Tree[];
  paths(x: number, z: number, r: number): FootPath[];
  bold(x: number, z: number): boolean;
  nearBold?(x: number, z: number, r: number): boolean;
  livable?(x: number, z: number): boolean;
  clear(ax: number, az: number, bx: number, bz: number): boolean;
  seen(x: number, y: number, z: number): boolean;
  trunk?(t: Tree): number;
}

export interface Cues {
  flick?(s: Squirrel, n: number, amp: number): void;
  dirt?(s: Squirrel): void;
  chatter?(s: Squirrel): void;
  beg?(s: Squirrel): void;
  fed?(s: Squirrel): void;
  land?(k: Snack): void;
  dodge?(s: Squirrel): void;
}

export interface Snack {
  x: number; y: number; z: number;
  fx: number; fy: number; fz: number; tx: number; ty: number; tz: number;
  t: number; dur: number; landed: boolean; age: number;
  gift: boolean; owner: Squirrel | null;
}

export interface Player { x: number; y: number; z: number; vx: number; vz: number; foot: boolean; yaw: number }

type Then = 'dodge' | 'any' | 'climb' | 'cross' | 'forage' | 'cache' | 'away' | 'eat';

export interface Temper {
  energy: number;
  greed: number;
  push: number;
  twitch: number;
  likes: 'dig' | 'groom' | 'climb' | 'forage' | 'look';
  tail: number;
}
export const SPAWN_R = 80, DROP_R = 100;
const SENSE = 40;

const TAU = Math.PI * 2;
const dist = (ax: number, az: number, bx: number, bz: number) => Math.hypot(ax - bx, az - bz);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const yawTo = (dx: number, dz: number) => Math.atan2(-dx, -dz);
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

export class Squirrel {
  readonly position = { x: 0, y: 0, z: 0 };
  readonly id: number; readonly bold: boolean; readonly kind: 'gray' | 'fox';
  readonly size: number; readonly tone: number; readonly nerve: number;
  readonly temper: Temper;
  cell = ''; ax = 0; az = 0; roam = 10;
  yaw = 0; speed = 0; turn = 0; spinRate = 0; steered = false; ready = 0;
  bend = 0; surge = 1; rise = 0;
  bout = 0; on = true; style = 0; leg = 0;
  seeks = -1; sought = 0; gapR = 1.5; nervous = 0; rising = false;
  state: SquirrelState = 'look';
  t = 0; age = 0;
  tx = 0; tz = 0; pace = 2; then: Then = 'any';
  burst = 0; pause = 0;
  tree: Tree | null = null; radius = 0.25; home: Tree | null = null;
  ang = 0; h = 0; spin = 1; goal = 2;
  bark = 0; climbDir = 0;
  hide = false;
  carry: Controls['food'] = 'none'; food = 1; fedWith = false;
  partner: Squirrel | null = null; leads = false;
  snack: Snack | null = null;
  wary = 0; patience = 0; slot = 0; upright = false; watch = false;
  alpha = 1; leaving = false; gone = false;
  look = 0; lookUp = 0; tilt = 0; lookIn = 0; flickIn = 2; dirtIn = 0; step = 0;
  fearX = 0; fearZ = 0; probed: Tree | null = null; base = 0.25;
  gx = NaN; gz = NaN; gy = NaN;
  owed = 0;

  constructor(id: number, bold: boolean, fox: boolean, r: () => number) {
    this.id = id; this.bold = bold; this.kind = fox ? 'fox' : 'gray';
    this.size = (fox ? 1.12 : 1.02) * (0.93 + r() * 0.14); this.tone = 0.88 + r() * 0.22; this.nerve = r();
    this.flickIn = 1 + r() * 5;
    const tastes: Temper['likes'][] = ['dig', 'groom', 'climb', 'forage', 'look'];
    this.temper = { energy: r(), greed: r(), push: r(), twitch: r(), likes: tastes[Math.floor(r() * tastes.length)], tail: (r() - 0.5) * 0.3 };
    this.lookIn = r() * 1.5;
  }
  get x() { return this.position.x; }
  get y() { return this.position.y; }
  get z() { return this.position.z; }
  get onTree() { return this.state === 'climb' || this.state === 'perch' || this.state === 'descend'; }
  get carrying() { return this.carry !== 'none'; }
}

const BUSY_CALM = new Set<SquirrelState>(['look', 'run', 'forage', 'dig', 'groom']);

export function alarmRadius(m: Mover, bold: boolean, nerve = 0.5) {
  const v = Math.hypot(m.vx, m.vz), n = 1.45 - 0.9 * nerve;
  switch (m.kind) {
    case 'player':
      if (bold) return v > 5.5 ? 1.3 + 2.4 * (1 - nerve * 0.7) : v > 1 ? 0.45 + 0.9 * (1 - nerve) : 0.3;
      return (v < 0.4 ? 1.6 : v < 2.5 ? 3.2 : v < 5.5 ? 6 : 9) * n;
    case 'person':
      if (bold) return v > 3 ? 1.2 * n : v > 0.4 ? 0.45 * n : 0.25;
      return (v < 0.4 ? 1 : v < 2.5 ? 2.6 : 5.5) * n;
    case 'bike':
      if (v < 1) return 0;
      return (bold ? 1.4 + v * 0.25 : 5 + v * 0.8) * n;
    case 'car':
      return v < 1.5 ? 0 : (bold ? 2.5 : 4) + v * 0.25;
    default: { const never: never = m.kind; return never; }
  }
}

export class Colony {
  list: Squirrel[] = [];
  snacks: Snack[] = [];
  player: Player = { x: 0, y: 0, z: 0, vx: 0, vz: 0, foot: true, yaw: 0 };
  movers: Mover[] = [];
  activity = 1;
  still = 0;
  playerBold = false;
  max: number;
  private H: Habitat; private r: () => number; cues: Cues;
  private nextId = 1;
  private fillIn = 0; private senseIn = 0; private fresh = true;
  private dodgeIn = 0; private crossIn = 6; private chaseIn = 8; private chatterIn = 0;
  private stop = 1; private cool = 0;
  census: Census; private now = 0;
  private lastX = 0; private lastZ = 0;

  constructor(h: Habitat, r: () => number, max: number, cues: Cues = {}) {
    this.H = h; this.r = r; this.max = max; this.cues = cues; this.census = new Census(h, MAP_SEED);
    this.crossIn = this.rr(30, 90); this.chaseIn = this.rr(30, 90);
  }
  private rr(a: number, b: number) { return a + (b - a) * this.r(); }
  private pick<T>(a: T[]): T { return a[Math.floor(this.r() * a.length)]; }

  reset() { this.fresh = true; this.fillIn = 0; this.still = 0; this.stop++; this.crossIn = this.rr(30, 90); }

  get pending() { return this.fresh; }
  visiting() { for (const s of this.list) if (s.state === 'beg' || s.state === 'approach' || s.state === 'fetch') return true; return false; }
  near(x: number, z: number, r: number) {
    return this.list.filter((s) => !s.gone && s.alpha > 0.3 && dist(s.x, s.z, x, z) <= r).sort((a, b) => dist(a.x, a.z, x, z) - dist(b.x, b.z, x, z));
  }

  beggar(): Squirrel | null {
    const p = this.player;
    if (!p.foot || this.snacks.some((k) => k.gift && !k.landed) || this.snacks.filter((k) => k.gift).length > 2) return null;
    let best: Squirrel | null = null, bd = OFFER_RADIUS;
    for (const s of this.list) {
      if (s.state !== 'beg') continue;
      const d = dist(s.x, s.z, p.x, p.z);
      if (d < bd && Math.abs(s.y - p.y) < 1.5) { bd = d; best = s; }
    }
    return best;
  }

  update(dt: number, p: Player = this.player) {
    if (dt <= 0) return;
    Object.assign(this.player, p);
    const pl = this.player, v = Math.hypot(pl.vx, pl.vz);
    if (dist(pl.x, pl.z, this.lastX, this.lastZ) > 30) this.reset();
    this.lastX = pl.x; this.lastZ = pl.z;
    const was = this.still;
    this.still = v < 0.6 && pl.foot ? this.still + dt : v > 2 ? 0 : Math.max(0, this.still - dt);
    if (was > 1 && this.still === 0) this.stop++;
    this.now += dt; this.cool -= dt;
    this.chatterIn -= dt;
    if ((this.fillIn -= dt) <= 0) { this.fillIn = 0.8; this.populate(); }
    if ((this.senseIn -= dt) <= 0) { this.senseIn = 0.15; this.sense(); this.court(); }
    if ((this.dodgeIn -= dt) <= 0) { this.dodgeIn = 0.05; if (this.list.length) for (const m of this.movers) if (m.kind === 'car' || m.kind === 'bike') this.evade(m); }
    this.direct(dt);
    this.feed(dt);
    let gone = false;
    for (let i = 0; i < this.list.length; i++) {
      const s = this.list[i];
      s.owed += dt;
      if (s.cell !== '' && s.speed === 0 && s.owed < 0.25) {
        const far = dist(s.x, s.z, pl.x, pl.z);
        if (far > 65 || (far > 30 && s.owed < 0.1)) { gone ||= s.gone; continue; }
      }
      this.tick(s, s.owed); s.owed = 0;
      gone ||= s.gone;
    }
    if (this.list.length > 1 && this.close) this.space(dt);
    if (this.movers.length) this.keepClear();
    if (gone) this.list = this.list.filter((s) => { if (s.gone) this.drop(s); return !s.gone; });
  }

  clear() { for (const s of this.list) this.drop(s); this.list = []; this.snacks = []; this.reset(); }


  private populate() {
    const p = this.player, H = this.H, fresh = this.fresh;
    this.fresh = false;
    this.playerBold = H.bold(p.x, p.z);
    let have = 0;
    for (const s of this.list) {
      const d = dist(s.x, s.z, p.x, p.z);
      if (d > (fresh ? SPAWN_R : DROP_R)) { s.gone = true; continue; }
      if (this.activity <= 0 && !s.leaving) { s.leaving = true; if (!s.onTree && s.state !== 'flee') this.shelter(s); }
      else if (this.activity > 0) { s.hide = s.leaving = false; }
      have++;
    }
    if (this.activity <= 0 || have >= this.max) return;
    for (const h of this.census.near(p.x, p.z, SPAWN_R)) {
      if (have >= this.max) break;
      if (this.activity < 1 && (h.seed % 100) / 100 > this.activity) continue;
      if (this.list.some((s) => s.cell === h.key && !s.gone)) continue;
      if (this.settle(h, fresh)) have++;
    }
  }

  private settle(h: Home, fresh: boolean) {
    const p = this.player, H = this.H, t = h.tree;
    for (let tries = 0; tries < 4; tries++) {
      const a = this.rr(0, TAU), o = this.rr(0, h.roam * 0.5);
      const x = tries < 3 ? h.x + Math.cos(a) * o : h.x, z = tries < 3 ? h.z + Math.sin(a) * o : h.z, dp = dist(x, z, p.x, p.z);
      if (dp < (h.bold ? 4 : 8) || !H.open(x, z) || !H.soft(x, z) || H.road?.(x, z)) continue;
      const y = H.ground(x, z);
      if (!fresh && (dp < 25 || (dp < this.sight && H.seen(x, y + 0.1, z)))) return false;
      const own = cellRng(h.seed, 3, 5);
      const s = new Squirrel(this.nextId++, h.bold, !h.bold && own() < 0.3, own);
      s.cell = h.key; s.ax = h.x; s.az = h.z; s.roam = h.roam;
      s.home = t; s.position.x = x; s.position.y = y; s.position.z = z; s.yaw = this.rr(-Math.PI, Math.PI);
      const q = this.r();
      if (q < 0.06 && t.top > 1.6 && dist(t.x, t.z, x, z) < 12 && (fresh || dp > this.sight || !H.seen(t.x, t.y + 2, t.z))) this.mount(s, t, this.rr(t.top * 0.5, t.top), a);
      else {
        if (q < 0.4) this.enter(s, 'forage', this.rr(1, 7));
        else if (q < 0.62) { s.carry = 'paws'; s.food = this.rr(0.6, 1); this.enter(s, 'eat', this.rr(2, 12)); }
        else if (q < 0.74) this.enter(s, 'dig', this.rr(1, 3.5));
        else if (q < 0.8) this.enter(s, 'groom', this.rr(1, 4));
        else { this.enter(s, 'look', this.rr(0.3, 3.5)); s.upright = this.r() < 0.35; }
        s.age = this.rr(0, 3); s.bout = this.rr(0.1, 2); s.on = this.r() < 0.7;
      }
      this.list.push(s);
      return true;
    }
    return false;
  }
  sight = 70;

  private loiter(s: Squirrel) { return (1.2 + 1.3 * s.temper.energy) * this.rr(0.8, 1.3); }

  private enter(s: Squirrel, st: SquirrelState, t: number) {
    s.ready = s.state === 'eat' || s.state === 'groom' || (s.upright && s.speed < 0.2 && (s.state === 'look' || s.state === 'beg')) ? 0.13 : 0;
    s.state = st; s.t = t; s.age = 0; s.step = 0; s.pause = 0; s.upright = false; s.watch = false;
    s.burst = this.skew(0.25, 1.4); s.bend = 0; s.surge = this.rr(0.85, 1.15); s.rise = this.rr(0.2, 0.8);
    s.bout = this.rr(0.4, 1.6); s.on = true; s.style = Math.floor(this.r() * 3); s.leg = this.rr(0.8, 1.25);
  }
  private skew(a: number, b: number) { const u = this.r(); return a + (b - a) * u * u; }
  private bouts(s: Squirrel, dt: number, on0: number, on1: number, off0: number, off1: number) {
    if ((s.bout -= dt) > 0) return false;
    s.on = !s.on;
    s.bout = s.on ? this.rr(on0, on1) * (0.8 + 0.4 * s.temper.energy) : this.skew(off0, off1) * (1.3 - 0.6 * s.temper.twitch);
    return true;
  }

  private drop(s: Squirrel) {
    if (s.snack) { s.snack.owner = null; s.snack = null; }
    if (s.partner) { const o = s.partner; s.partner = null; o.partner = null; if (o.state === 'chase') this.enter(o, 'look', 1); }
  }
  private interrupt(s: Squirrel) {
    this.drop(s);
    if (s.carry === 'paws') s.carry = 'mouth';
  }


  private me: Mover = { x: 0, z: 0, vx: 0, vz: 0, kind: 'player' };
  private sense() {
    const p = this.player, M = this.movers, L = this.list;
    this.me.x = p.x; this.me.z = p.z; this.me.vx = p.vx; this.me.vz = p.vz;
    this.close = false;
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) if (Math.abs(L[i].x - L[j].x) < 2 && Math.abs(L[i].z - L[j].z) < 2) this.close = true;
    for (const s of L) {
      if (s.onTree || s.state === 'flee' || s.gone) continue;
      let hit: Mover | null = null, hd = Infinity;
      for (let i = -1; i < M.length; i++) {
        const m = i < 0 ? this.me : M[i];
        const lim = m.kind === 'person' ? 16 : SENSE;
        if (Math.abs(m.x - s.x) > lim || Math.abs(m.z - s.z) > lim) continue;
        if (i < 0 && (!p.foot || Math.abs(p.y - s.y) >= 2 || ((s.state === 'beg' || s.state === 'fetch') && Math.hypot(p.vx, p.vz) < 1))) continue;
        if (i >= 0 && Math.abs(s.x - p.x) + Math.abs(s.z - p.z) > 100) continue;
        const R = alarmRadius(m, s.bold, s.nerve);
        if (R <= 0) continue;
        const d = dist(s.x, s.z, m.x, m.z);
        if (d > R * 2 + 6) continue;
        const v = Math.hypot(m.vx, m.vz);
        let near = d;
        if (v > 2) {
          const ahead = Math.min(v * 0.6, 8), ux = m.vx / v, uz = m.vz / v, along = clamp((s.x - m.x) * ux + (s.z - m.z) * uz, 0, ahead);
          near = Math.min(d, dist(s.x, s.z, m.x + ux * along, m.z + uz * along) + (s.bold ? 0.3 : R * 0.3));
        }
        if (near < R && near < hd) { hd = near; hit = m; }
        else if ((m.kind === 'player' || (m.kind === 'person' && !s.bold)) && d < (s.bold ? (s.nerve < 0.5 ? 3 + s.nerve * 4 : 0) : m.kind === 'person' ? (s.nerve < 0.9 || s.temper.twitch > 0.5 ? 4 : 0) : Math.max(4, R * (1.5 + 0.8 * s.temper.twitch))) && v > 0.4 && s.nervous <= this.now && (s.state === 'forage' || s.state === 'dig' || (s.state === 'look' && !s.watch) || (!s.bold && (s.state === 'eat' || s.state === 'groom' || (s.state === 'run' && s.then === 'any'))))) {
          s.nervous = this.now + (s.bold ? 30 : m.kind === 'person' ? this.rr(3, 6) : this.rr(3, 7));
          if (s.carry === 'paws') s.carry = 'mouth';
          this.alert(s, m.x, m.z);
        }
      }
      if (hit) this.scare(s, hit);
    }
  }

  private alert(s: Squirrel, x: number, z: number) {
    this.enter(s, 'look', this.rr(1.2, 3.5)); s.upright = this.r() < 0.75; s.watch = true; s.fearX = x; s.fearZ = z;
    if (this.r() < 0.4 + s.temper.twitch * 0.6) this.cues.flick?.(s, 2 + Math.floor(this.r() * 3), this.rr(0.6, 1.1));
  }

  private scare(s: Squirrel, m: Mover) {
    s.fearX = m.x; s.fearZ = m.z;
    const v = Math.hypot(m.vx, m.vz);
    const hop = m.kind === 'player' && v < 5.5 && s.wary <= 0 && s.nerve > 0.55;
    if ((s.bold && m.kind !== 'car') || (m.kind === 'person' && v < 2.5) || hop) {
      this.interrupt(s);
      let ax = s.x - m.x, az = s.z - m.z; const d = Math.hypot(ax, az) || 1; ax /= d; az /= d;
      if (v > 1) { const side = (ax * -m.vz + az * m.vx) / v >= 0 ? 1 : -1; ax = ax * 0.4 - (m.vz / v) * side; az = az * 0.4 + (m.vx / v) * side; }
      const L = (m.kind === 'bike' ? 3 : s.bold ? 1.3 + v * 0.2 + (1 - s.nerve) : 3) * this.rr(0.85, 1.3);
      for (const da of [0, 0.7, -0.7, 1.4, -1.4]) {
        const c = Math.cos(da), sn = Math.sin(da), l = Math.hypot(ax, az) || 1, x = s.x + ((ax * c - az * sn) / l) * L, z = s.z + ((ax * sn + az * c) / l) * L;
        if (this.reach(s, x, z)) { this.go(s, 'flee', x, z, this.rr(2.6, 3.6), 'away'); s.wary = Math.max(s.wary, s.bold ? 1.5 : 6); return; }
      }
    }
    this.flee(s, m.x, m.z);
  }

  swat(x: number, z: number) {
    if (!maySwat()) return;
    for (const s of this.list) {
      if (s.gone || s.onTree) continue;
      const d = dist(s.x, s.z, x, z);
      if (d > (s.bold ? 5 : 10) || (s.state === 'flee' && s.age < 0.8)) continue;
      s.fearX = x; s.fearZ = z;
      if (s.bold) {
        const a = Math.atan2(s.z - z, s.x - x) + this.rr(-0.4, 0.4);
        if (this.dart(s, Math.cos(a), Math.sin(a), 3.5, 5)) { s.wary = 12; this.cues.dodge?.(s); continue; }
      }
      this.flee(s, x, z); this.cues.dodge?.(s);
    }
  }

  private dart(s: Squirrel, ux: number, uz: number, len: number, pace: number, sideways = false) {
    for (const da of sideways ? [0, 0.4, -0.4, Math.PI, 0.9, -0.9] : [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8]) for (const k of [1, 0.6]) {
      const c = Math.cos(da), n = Math.sin(da), x = s.x + (ux * c - uz * n) * len * k, z = s.z + (ux * n + uz * c) * len * k;
      if (!this.reach(s, x, z, true)) continue;
      this.interrupt(s); this.go(s, 'flee', x, z, pace, 'dodge');
      s.speed = Math.max(s.speed, pace * 0.7);
      return true;
    }
    return false;
  }

  private evade(m: Mover) {
    const v = Math.hypot(m.vx, m.vz);
    if (v < 0.4) return;
    const ux = m.vx / v, uz = m.vz / v, hw = m.hw ?? (m.kind === 'car' ? 1 : 0.4), hl = m.hl ?? (m.kind === 'car' ? 2.3 : 0.9);
    const look = Math.max(2.5, v * 1.3), lane = hw + (m.kind === 'car' ? 1.2 : 0.7);
    for (const s of this.list) {
      if (s.gone || s.onTree) continue;
      const dx = s.x - m.x, dz = s.z - m.z;
      if (Math.abs(dx) > look + hl + lane || Math.abs(dz) > look + hl + lane) continue;
      const along = dx * ux + dz * uz, side = dx * -uz + dz * ux;
      if (along < -hl || along > hl + look || Math.abs(side) > lane) continue;
      const sg = Math.abs(side) < 0.05 ? (s.id % 2 ? 1 : -1) : Math.sign(side), out = lane - Math.abs(side) + 1;
      const left = Math.max(0.15, (along - hl - 0.4) / v), pace = clamp((out + 0.3) / left, 4, 12);
      if (s.state === 'flee' && s.then === 'dodge') {
        const gs = (s.tx - m.x) * -uz + (s.tz - m.z) * ux;
        if (Math.abs(gs) > lane * 0.8) { s.pace = Math.max(s.pace, pace); s.speed = Math.max(s.speed, pace * 0.8); continue; }
      }
      s.fearX = m.x; s.fearZ = m.z;
      if (this.dart(s, -uz * sg, ux * sg, out + 0.6, pace, true)) { s.wary = Math.max(s.wary, 4); this.cues.dodge?.(s); }
    }
  }

   
  private close = false;
  private space(dt: number) {
    const L = this.list, gap = 0.24;
    for (let i = 0; i < L.length; i++) {
      const a = L[i];
      if (a.onTree) continue;
      for (let j = i + 1; j < L.length; j++) {
        const b = L[j], dx = b.x - a.x, dz = b.z - a.z;
        if (Math.abs(dx) > gap || Math.abs(dz) > gap || b.onTree || a.state === 'fetch' || b.state === 'fetch') continue;
        const d = Math.hypot(dx, dz) || 0.01;
        if (d >= gap) continue;
        const k = ((gap - d) * Math.min(1, dt * 5)) / d / 2;
        this.nudge(a, dx * -k, dz * -k); this.nudge(b, dx * k, dz * k);
      }
    }
  }

  private nudge(s: Squirrel, dx: number, dz: number) {
    const x = s.x + dx, z = s.z + dz;
    if (this.H.open(x, z)) { s.position.x = x; s.position.z = z; }
  }

  private keepClear() {
    for (const m of this.movers) {
      if ((m.kind !== 'car' && m.kind !== 'bike') || m.fx === undefined) continue;
      const fx = m.fx, fz = m.fz!, hw = (m.hw ?? 1) + 0.25, hl = (m.hl ?? 2) + 0.25;
      for (const s of this.list) {
        if (s.onTree) continue;
        const dx = s.x - m.x, dz = s.z - m.z, along = dx * fx + dz * fz, side = dx * -fz + dz * fx;
        if (Math.abs(along) > hl || Math.abs(side) > hw) continue;
        const push = (side >= 0 ? hw : -hw) - side;
        s.position.x += -fz * push; s.position.z += fx * push; s.position.y = this.H.ground(s.x, s.z);
      }
    }
  }

  startle(x: number, z: number, r: number) {
    if (!mayStartle()) return;
    for (const s of this.list) {
      if (s.onTree || s.state === 'flee') continue;
      const d = dist(s.x, s.z, x, z);
      if (d < (s.bold ? r * 0.4 : r)) this.flee(s, x, z);
    }
  }

  private refuge(s: Squirrel, fx: number, fz: number): Tree | null {
    let best: Tree | null = null, bs = Infinity;
    const ax = s.x - fx, az = s.z - fz, al = Math.hypot(ax, az) || 1;
    const cands = this.H.trees(s.x, s.z, 30).filter((t) => t.top > 1.4 && t.trunk > 0.08);
    for (const t of cands) {
      const dx = t.x - s.x, dz = t.z - s.z, d = Math.hypot(dx, dz) || 1, dot = (dx * ax + dz * az) / (d * al);
      const busy = this.list.some((o) => o !== s && o.tree?.id === t.id);
      const score = d + (al > 0.5 ? (1 - dot) * 6 : 0) + (busy ? 8 : 0);
      if (score < bs && this.reachTree(s, t)) { bs = score; best = t; }
    }
    return best;
  }

  private chatter(s: Squirrel) { if (this.chatterIn <= 0) { this.chatterIn = 4; this.cues.chatter?.(s); } }

  private flee(s: Squirrel, fx: number, fz: number) {
    this.interrupt(s);
    s.fearX = fx; s.fearZ = fz; s.wary = this.rr(7, 16);
    if (!s.bold && this.r() < 0.3) this.chatter(s);
    const t = this.refuge(s, fx, fz);
    if (t) { s.tree = t; this.go(s, 'flee', t.x, t.z, this.rr(4.5, 5.5), 'climb'); return; }
    const a = Math.atan2(s.z - fz, s.x - fx);
    for (const da of [0, 0.6, -0.6, 1.2, -1.2]) {
      const x = s.x + Math.cos(a + da) * 8, z = s.z + Math.sin(a + da) * 8;
      if (this.reach(s, x, z)) { this.go(s, 'flee', x, z, 4.5, 'away'); return; }
    }
    this.alert(s, fx, fz);
  }

  private shelter(s: Squirrel) {
    this.interrupt(s);
    const t = this.refuge(s, s.x, s.z);
    if (t) { s.tree = t; this.go(s, 'run', t.x, t.z, 3, 'climb'); }
  }


  private court() {
    const p = this.player;
    if (!this.playerBold || !p.foot || this.still < 1 || this.cool > 0 || !this.list.length) return;
    for (const s of this.list) if (s.state === 'approach' || s.state === 'beg' || s.state === 'fetch') return;
    for (const s of this.list) {
      if (!s.bold || s.wary > 0 || s.carrying || !BUSY_CALM.has(s.state) || s.state === 'groom' || Math.abs(s.y - p.y) > 1.5) continue;
      const d = dist(s.x, s.z, p.x, p.z) || 1, reachOut = 18 + 10 * s.temper.greed;
      if (d > reachOut) continue;
      if (s.sought !== this.stop) {
        s.sought = this.stop;
        const g = s.temper.greed, chance = (0.35 + 0.6 * g * g + 0.15 * s.nerve) * (1.2 - (0.6 * d) / reachOut);
        s.seeks = this.r() < chance ? (g > 0.85 ? 2 : 8) + this.rr(0, 16) * (1.1 - 0.5 * g) : Infinity;
      }
      if (this.still < s.seeks) continue;
      if (!this.invite(s)) s.seeks = Infinity;
      else return;
    }
  }

  invite(s: Squirrel) {
    const p = this.player, d = dist(s.x, s.z, p.x, p.z) || 1;
    if (!this.reach(s, p.x + ((s.x - p.x) / d) * 1.2, p.z + ((s.z - p.z) / d) * 1.2)) return false;
    const from = wrap(yawTo(s.x - p.x, s.z - p.z) - p.yaw);
    s.slot = p.yaw + (from < 0 ? -1 : 1) * clamp(Math.abs(from), 0.6, 1.3);
    s.patience = this.rr(12, 30) * (0.7 + 0.5 * s.temper.greed); s.gapR = 1.9 - 0.7 * s.nerve + this.rr(-0.1, 0.15);
    s.sought = this.stop; s.seeks = Infinity;
    this.cool = this.rr(120, 240);
    this.interrupt(s);
    this.enter(s, 'approach', 26 + d * 0.5);
    return true;
  }

  private begSpot(s: Squirrel, r: number): [number, number] {
    const p = this.player, a = s.slot;
    return [p.x - Math.sin(a) * r, p.z - Math.cos(a) * r];
  }

  toss(f: { x: number; y: number; z: number }, to: { x: number; z: number }, gift = true, delay = 0, to1: Squirrel | null = null) {
    const ty = this.H.ground(to.x, to.z), d = dist(f.x, f.z, to.x, to.z);
    const k: Snack = { x: f.x, y: f.y, z: f.z, fx: f.x, fy: f.y, fz: f.z, tx: to.x, ty, tz: to.z, t: -delay, dur: clamp(0.3 + d * 0.18, 0.35, 0.9), landed: false, age: 0, gift, owner: null };
    this.snacks.push(k);
    if (to1) { k.owner = to1; to1.snack = k; this.enter(to1, 'fetch', 12); }
    return k;
  }

  aim(s: Squirrel) {
    const p = this.player, d = dist(s.x, s.z, p.x, p.z) || 1, k = clamp(d * 0.68, 0.6, 1.6);
    return { x: p.x + ((s.x - p.x) / d) * Math.min(k, d * 0.8), z: p.z + ((s.z - p.z) / d) * Math.min(k, d * 0.8) };
  }

  private feed(dt: number) {
    if (!this.snacks.length) return;
    for (const k of this.snacks) {
      k.t += dt;
      if (!k.landed) {
        if (k.t < 0) continue;
        const u = Math.min(1, k.t / k.dur);
        k.x = k.fx + (k.tx - k.fx) * u; k.z = k.fz + (k.tz - k.fz) * u; k.y = k.fy + (k.ty - k.fy) * u + Math.sin(u * Math.PI) * 0.35;
        if (u >= 1) { k.landed = true; k.y = k.ty; this.cues.land?.(k); }
      }
      k.age += dt;
      if (!k.owner && k.t > 0.15) {
        for (const s of this.near(k.tx, k.tz, 12)) {
          const keen = s.state === 'beg' || s.state === 'approach' || ((s.bold || !k.gift) && BUSY_CALM.has(s.state)) || (!s.bold && BUSY_CALM.has(s.state) && dist(s.x, s.z, this.player.x, this.player.z) > 6 && dist(k.tx, k.tz, this.player.x, this.player.z) > 5);
          if (!keen || s.carrying || s.leaving || !this.reach(s, k.tx, k.tz)) continue;
          k.owner = s; s.snack = k; this.enter(s, 'fetch', 12); break;
        }
      }
    }
    this.snacks = this.snacks.filter((k) => {
      if (k.t < 1e8 && k.age < 45) return true;
      if (k.owner) { k.owner.snack = null; if (k.owner.state === 'fetch') this.enter(k.owner, 'look', 1); }
      return false;
    });
  }


  private direct(dt: number) {
    if ((this.crossIn -= dt) <= 0) { this.crossIn = this.startCross() ? this.skew(60, 180) : this.rr(5, 12); }
    if ((this.chaseIn -= dt) <= 0) { this.chaseIn = this.startChase() ? this.skew(40, 150) : this.rr(4, 10); }
  }

  private free(s: Squirrel) { return (s.state === 'look' || s.state === 'forage' || (s.state === 'run' && s.then === 'any')) && !s.leaving && s.alpha >= 1; }

  stage(x: number, z: number, yaw: number, state: SquirrelState, t = 30, o: { carry?: Controls['food']; tree?: Tree; h?: number } = {}) {
    const s = new Squirrel(this.nextId++, this.H.bold(x, z), false, this.r);
    s.position.x = x; s.position.z = z; s.position.y = this.H.ground(x, z); s.yaw = yaw; s.wary = 1e3; s.carry = o.carry ?? 'none';
    if (o.tree) { this.mount(s, o.tree, o.h ?? 1, yaw); s.spin = 1; s.goal = Math.max(o.tree.top, 3); }
    this.enter(s, state, t); s.upright = true; s.patience = t; s.leg = 1; s.bend = 0; s.surge = 1;
    this.list.push(s);
    return s;
  }

  startCross() {
    const p = this.player, fx = p.x - Math.sin(p.yaw) * 10, fz = p.z - Math.cos(p.yaw) * 10;
    const paths = this.H.paths(fx, fz, 18);
    if (!paths.length) return false;
    const cands = this.near(fx, fz, 26).filter((s) => this.free(s) && dist(s.x, s.z, p.x, p.z) > 5);
    for (const s of cands.slice(0, 5)) {
      const q = paths.reduce((a, b) => (dist(b.x, b.z, s.x, s.z) < dist(a.x, a.z, s.x, s.z) ? b : a));
      if (dist(q.x, q.z, s.x, s.z) > 16) continue;
      let nx = -q.dz, nz = q.dx;
      if ((s.x - q.x) * nx + (s.z - q.z) * nz > 0) { nx = -nx; nz = -nz; }
      if (q.road && (this.r() < 0.6 || this.movers.some((m) => (m.kind === 'car' || m.kind === 'bike') && dist(m.x, m.z, q.x, q.z) < 25))) continue;
      const over = q.width / 2 + this.rr(2, 5), skew = this.rr(-3, 3), x = q.x + nx * over + q.dx * skew, z = q.z + nz * over + q.dz * skew;
      if ((s.cell && (dist(x, z, s.ax, s.az) > s.roam + 8 || !this.apart(s, x, z))) || dist(x, z, p.x, p.z) < (s.bold ? 1.5 : 6) || this.H.road?.(x, z) || !this.reach(s, x, z, true)) continue;
      this.interrupt(s);
      this.go(s, 'cross', x, z, q.road ? this.rr(4.4, 5.4) : this.rr(2.8, 4.6), 'cross');
      return true;
    }
    return false;
  }

  startChase() {
    const p = this.player, cands = this.near(p.x, p.z, 35).filter((s) => this.free(s) && !s.carrying);
    let pair: [Squirrel, Squirrel] | null = null, best = -Infinity;
    for (const a of cands) for (const b of cands) {
      const d = dist(a.x, a.z, b.x, b.z), score = (b.temper.push - a.temper.push) * 6 - d + this.r() * 4;
      if (a === b || d > 12 || d < 0.5 || score < best || !this.reach(a, b.x, b.z)) continue;
      best = score; pair = [a, b];
    }
    if (pair) {
      const [a, b] = pair, T = this.rr(3.5, 8);
      this.enter(a, 'chase', T); this.enter(b, 'chase', T);
      a.partner = b; b.partner = a; a.leads = true; b.leads = false;
      a.tx = a.x; a.tz = a.z; a.home = this.H.trees(a.x, a.z, 12)[0] ?? a.home;
      this.chatter(b);
      return true;
    }
    return false;
  }


  private reach(s: Squirrel, x: number, z: number, roads = false) {
    const H = this.H, avoid = !roads && H.road && !H.road(s.x, s.z);
    if (!H.open(x, z)) return false;
    const d = dist(s.x, s.z, x, z), n = Math.ceil(d / 1.5);
    let prev = s.y;
    for (let i = 1; i <= n; i++) {
      const u = i / n, px = s.x + (x - s.x) * u, pz = s.z + (z - s.z) * u, y = H.ground(px, pz);
      if (!H.open(px, pz) || Math.abs(y - prev) > 0.6 || (avoid && H.road!(px, pz))) return false;
      prev = y;
    }
    return H.clear(s.x, s.z, x, z);
  }

  private reachTree(s: Squirrel, t: Tree) {
    const d = dist(t.x, t.z, s.x, s.z), k = Math.max(t.trunk, 0.5) + 0.6;
    return d < k + 0.3 || this.reach(s, t.x + ((s.x - t.x) / d) * k, t.z + ((s.z - t.z) / d) * k);
  }

  private go(s: Squirrel, st: SquirrelState, x: number, z: number, pace: number, then: Then) {
    this.enter(s, st, 10 + dist(s.x, s.z, x, z) / Math.max(0.5, pace) * 3);
    s.bend = this.rr(-0.2, 0.2);
    s.tx = x; s.tz = z; s.pace = pace; s.then = then;
    if (then !== 'climb') s.tree = null;
  }

  private move(s: Squirrel, x: number, z: number, pace: number, dt: number, stop = 0.08, through = false) {
    const dx = x - s.x, dz = z - s.z, d = Math.hypot(dx, dz);
    if (d <= stop) { if (!through) this.halt(s, dt); return true; }
    const dodge = s.state === 'flee' && s.then === 'dodge';
    if (dodge) {
      this.face(s, yawTo(dx, dz), dt, 25, 28);
      s.speed += clamp(pace - s.speed, -16 * dt, 40 * dt);
      const l = Math.min(d - stop * 0.5, s.speed * dt);
      s.position.x += (dx / d) * l; s.position.z += (dz / d) * l;
      return d - l <= stop;
    }
    if (s.ready > 0) { s.ready -= s.state === 'flee' ? 1 : dt; return false; }
    const left = d - stop, urgent = s.state === 'flee' || s.state === 'chase';
    const aim = yawTo(dx, dz) + s.bend * clamp((left - 0.8) / 3, 0, 1);
    const err = Math.abs(this.steer(s, aim, dt, urgent ? 16 : (10 + Math.max(0, 1.5 - left) * 6), urgent ? 20 : left < 1 ? 16 : 11));
    const facing = clamp(1.25 - err, 0, 1) * (s.speed < 0.3 && err > 0.7 ? 0 : 1);
    const brake = through ? 1 : clamp(Math.sqrt(2 * 7 * Math.max(0, left - 0.02)) + 0.25, 0.25, pace) / Math.max(pace, 0.01);
    const want = pace * (urgent ? clamp(1.5 - err * 0.8, 0, 1) : facing) * Math.min(1, brake);
    s.speed += clamp(want - s.speed, -14 * dt, (urgent ? 16 : 9 + 4 * s.temper.energy) * dt);
    const stepLen = Math.min(left + stop * 0.4, s.speed * dt);
    let mx = -Math.sin(s.yaw), mz = -Math.cos(s.yaw);
    let nx = s.x + mx * stepLen, nz = s.z + mz * stepLen;
    if (!this.H.open(nx, nz)) {
      mx = dx / d; mz = dz / d; nx = s.x + mx * stepLen; nz = s.z + mz * stepLen;
      if (!this.H.open(nx, nz)) { s.speed = 0; s.t = Math.min(s.t, 0); return true; }
    }
    s.position.x = nx; s.position.z = nz;
    return dist(nx, nz, x, z) <= stop;
  }

  private face(s: Squirrel, yaw: number, dt: number, rate = 8, max = 16) {
    const err = wrap(yaw - s.yaw), st = clamp(err * Math.min(1, rate * dt), -max * dt, max * dt);
    s.yaw = wrap(s.yaw + st); s.turn = s.spinRate = st / dt;
    return err;
  }

  private steer(s: Squirrel, yaw: number, dt: number, rate = 6, max = 9) {
    const err = wrap(yaw - s.yaw);
    s.spinRate += (clamp(err * rate, -max, max) - s.spinRate) * (1 - Math.exp(-dt * (s.state === 'flee' || s.state === 'chase' ? 30 : 16)));
    let st = s.spinRate * dt;
    if (Math.sign(st) === Math.sign(err) && Math.abs(st) > Math.abs(err)) st = err;
    s.yaw = wrap(s.yaw + st); s.turn = st / dt; s.steered = true;
    return err;
  }

  private halt(s: Squirrel, dt: number) {
    if (s.speed <= 0) return;
    s.speed = Math.max(0, s.speed - (s.speed > 1 ? 18 : 10) * dt);
    if (s.speed < 0.12 || s.onTree) { s.speed = 0; return; }
    const x = s.x - Math.sin(s.yaw) * s.speed * dt, z = s.z - Math.cos(s.yaw) * s.speed * dt;
    if (this.H.open(x, z)) { s.position.x = x; s.position.z = z; } else s.speed = 0;
  }

  private room(s: Squirrel, x: number, z: number) {
    if (!s.cell) return true;
    const d = dist(x, z, s.ax, s.az);
    if (d > s.roam + 2 && d > dist(s.x, s.z, s.ax, s.az) - 2) return false;
    return this.apart(s, x, z);
  }
  private apart(s: Squirrel, x: number, z: number) {
    for (const o of this.list) if (o !== s && o.cell && dist(x, z, o.x, o.z) < 8) return false;
    return true;
  }

  private spot(s: Squirrel, cx: number, cz: number, r0: number, r1: number, soft = true, loose = false): [number, number] | null {
    const p = this.player;
    for (let i = 0; i < 6; i++) {
      const a = this.rr(0, TAU), d = this.rr(r0, r1), x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
      if (dist(x, z, p.x, p.z) < (s.bold || loose ? 1.5 : 5) || !(loose ? this.apart(s, x, z) : this.room(s, x, z))) continue;
      if (soft && !this.H.soft(x, z)) continue;
      if (this.reach(s, x, z)) return [x, z];
    }
    return null;
  }

  private mount(s: Squirrel, t: Tree, h: number, ang: number) {
    s.tree = t; s.radius = s.base = this.H.trunk?.(t) ?? t.trunk; s.h = h = Math.min(h, t.top); s.ang = ang; s.spin = this.r() < 0.5 ? 1 : -1;
    s.probed = t; s.goal = h; s.hide = false; s.bark = 1; s.climbDir = (Math.PI - 0.45) * -s.spin;
    this.enter(s, 'perch', this.skew(2, 9)); s.style = this.r() < 0.5 ? 5 : 6;
    this.onTrunk(s);
  }

  private cut = { x: 0, z: 0, r: 0 };
  private onTrunk(s: Squirrel) {
    const t = s.tree!, c = Math.cos(s.ang), n = Math.sin(s.ang), B = this.cut;
    if (t.bark) { barkAt(t.bark, s.h, s.ang, B); s.radius = B.r; } else { B.x = B.z = 0; s.radius = s.base; }
    const r = s.radius - 0.005;
    s.position.x = t.x + B.x + c * r; s.position.z = t.z + B.z + n * r;
    const g = this.H.ground(s.x, s.z);
    s.position.y = Math.max(g, t.y + s.h);
    s.yaw = yawTo(c, n);
  }

  private climb(s: Squirrel, urgent: boolean) {
    const t = s.tree!;
    if (s.carry === 'paws') s.carry = 'mouth';
    this.mount(s, t, 0.15, Math.atan2(s.z - t.z, s.x - t.x));
    s.bark = 0; s.climbDir = 0;
    this.enter(s, 'climb', 15);
    s.goal = urgent ? this.rr(Math.min(1.8, t.top), t.top) : this.rr(Math.min(1.2, t.top), t.top);
    s.hide = s.leaving;
    s.pace = (urgent ? this.rr(2.4, 3.2) : this.rr(1.5, 2.5) * (0.85 + 0.3 * s.temper.energy));
    s.style = urgent ? 9 : Math.floor(this.r() * 3);
    if (s.hide) s.goal = t.top + 1;
  }


  private decide(s: Squirrel) {
    const H = this.H, soft = H.soft(s.x, s.z), r = this.r(), T = s.temper;
    if (s.leaving) { this.shelter(s); if (s.state === 'run') return; }
    if (s.carry !== 'none') {
      if (s.step === 0 && r < 0.35 + 0.4 * T.greed) { s.carry = 'paws'; this.enter(s, 'eat', this.rr(4, 13)); return; }
      const q = this.spot(s, s.x, s.z, 1.5, 7);
      s.carry = 'mouth';
      if (q) { this.go(s, 'run', q[0], q[1], this.rr(1.8, 3.2), 'cache'); return; }
      s.carry = 'paws'; this.enter(s, 'eat', 5); return;
    }
    if (!soft) {
      const q = this.spot(s, s.x, s.z, 2, 8) ?? (s.cell ? this.spot(s, s.ax, s.az, 0, s.roam, true, true) ?? this.spot(s, s.x, s.z, 4, 16, true, true) : null);
      if (q) { this.go(s, 'run', q[0], q[1], this.rr(2.2, 3.2), 'any'); return; }
    }
    const rest = 1.3 - 0.6 * T.energy, like = (k: Temper['likes']) => (T.likes === k ? 1.8 : 0.8);
    let w = r;
    if ((w -= soft ? 0.36 * like('forage') : 0) < 0) { this.enter(s, 'forage', this.rr(3, 8) * rest); return; }
    if ((w -= soft ? 0.11 * like('dig') : 0) < 0) { this.enter(s, 'dig', this.rr(1.6, 4)); return; }
    if ((w -= 0.07 * like('groom')) < 0 && s.wary < 3) { this.enter(s, 'groom', this.rr(2.5, 6)); return; }
    if ((w -= 0.1 * like('look')) < 0 && !s.upright) { this.enter(s, 'look', this.rr(1.5, 4)); s.upright = true; s.bout = this.rr(0.5, 1.5); return; }
    if ((w -= 0.07 * like('climb')) < 0) {
      const t = s.home && dist(s.home.x, s.home.z, s.x, s.z) < 14 && s.home.top > 1.4 ? s.home : this.refuge(s, s.x, s.z);
      if (t && !this.list.some((o) => o.tree?.id === t.id) && (!s.cell || (dist(t.x, t.z, s.ax, s.az) < s.roam + 6 && this.apart(s, t.x, t.z)))) {
        if (this.reachTree(s, t)) { s.tree = t; this.go(s, 'run', t.x, t.z, this.rr(1.8, 3.2), 'climb'); return; }
      }
    }
    const home = s.cell ? { x: s.ax, z: s.az } : s.home && dist(s.home.x, s.home.z, s.x, s.z) < 30 ? s.home : null;
    const leash = s.cell ? s.roam : 10, u = this.r();
    let q = !home || (u < 0.75 && dist(home.x, home.z, s.x, s.z) < leash) ? this.spot(s, s.x, s.z, 1.2, 3 + 3.5 * T.energy) : null;
    q ??= home && this.spot(s, home.x, home.z, 0.5, leash);
    if (!s.cell && (u > 0.93 || !q)) {
      const others = H.trees(s.x, s.z, 22).filter((t) => t.id !== s.home?.id && t.height > 4 && dist(t.x, t.z, this.player.x, this.player.z) < SPAWN_R);
      if (others.length) { const t = this.pick(others); const o = this.spot(s, t.x, t.z, 1.5, 5); if (o) { s.home = t; q = o; } }
    }
    if (q) this.go(s, 'run', q[0], q[1], this.loiter(s) * (dist(q[0], q[1], s.x, s.z) > 7 ? 1.25 : 1), this.r() < 0.5 ? 'forage' : 'any');
    else this.enter(s, 'look', this.rr(1, 3));
  }

  private arrive(s: Squirrel) {
    if (s.then === 'climb') s.speed = 0;
    switch (s.then) {
      case 'climb': if (s.tree && dist(s.x, s.z, s.tree.x, s.tree.z) < s.tree.trunk + 1) this.climb(s, s.state === 'flee'); else this.enter(s, 'look', 1); return;
      case 'cache': this.enter(s, 'cache', 4.5 * s.leg + 0.6); return;
      case 'forage': this.enter(s, 'forage', this.rr(3, 8)); return;
      case 'cross': this.enter(s, 'look', this.skew(0.5, 3)); s.upright = this.r() < 0.5; return;
      case 'dodge': case 'away': {
        const t = s.then === 'dodge' && !s.bold && this.r() < 0.6 ? this.refuge(s, s.fearX, s.fearZ) : null;
        if (t) { s.tree = t; this.go(s, 'flee', t.x, t.z, 5, 'climb'); return; } const x = s.fearX, z = s.fearZ; this.alert(s, x, z); s.upright = !s.bold || this.r() < 0.5; if (s.bold) s.t = this.rr(0.6, 1.8); return; }
      case 'eat': if (s.carry !== 'none') { s.carry = 'paws'; this.enter(s, 'eat', this.rr(6, 12)); return; } this.enter(s, 'look', 0.5); return;
      case 'any': this.enter(s, 'look', this.skew(0.4, 3.6) * (1.4 - 0.8 * s.temper.energy)); s.upright = this.r() < (s.temper.likes === 'look' ? 0.5 : 0.22); return;
      default: { const never: never = s.then; void never; }
    }
  }

  private pausing(s: Squirrel, dt: number, chance = 0.6) {
    const T = s.temper;
    if (s.pause > 0) {
      s.pause -= dt; this.halt(s, dt);
      if (s.pause <= 0) { s.burst = this.skew(0.3, 1.8) * (0.75 + 0.5 * T.energy); s.surge = this.rr(0.7, 1.3); s.bend = clamp(-s.bend * 0.6 + this.rr(-0.2, 0.2), -0.25, 0.25); s.on = false; }
      return true;
    }
    if ((s.burst -= dt) <= 0) {
      s.burst = this.skew(0.35, 1.8);
      if (this.r() < chance) {
        s.pause = this.skew(0.25, 2.2) * (1.25 - 0.5 * T.energy);
        s.on = this.r() < 0.3; s.lookIn = 0; s.rising = s.pause > 0.8;
        if (this.r() < 0.15 + 0.25 * T.twitch) this.cues.flick?.(s, 1 + Math.floor(this.r() * 2), this.rr(0.4, 0.9));
      } else s.surge = this.rr(0.8, 1.2);
    }
    return false;
  }

  private tick(s: Squirrel, dt: number) {
    if (s.gone) return;
    s.t -= dt; s.age += dt; s.wary -= dt; s.turn = 0;
    if (!s.steered) s.spinRate = 0;
    s.steered = false;
    const T = s.temper;
    const p = this.player;
    if (!s.hide || s.state !== 'climb' || s.h <= s.tree!.top) s.alpha = Math.min(1, s.alpha + dt * 1.5);
    if (s.leaving && !s.onTree && (s.then !== 'climb' || s.state !== 'run')) { s.alpha -= dt * 2.5; if (s.alpha <= 0) { s.gone = true; return; } }
    if ((s.lookIn -= dt) <= 0) {
      s.lookIn = this.skew(0.3, 3) * (1.4 - 0.8 * T.twitch);
      s.look = this.r() < 0.25 ? this.rr(-0.15, 0.15) : this.r() < 0.5 ? clamp(s.look + this.rr(-0.4, 0.4), -1.1, 1.1) : (s.look > 0 ? -1 : 1) * this.rr(0.4, 1.15);
      s.lookUp = this.rr(-0.15, 0.3); s.tilt = this.r() < 0.35 ? this.rr(-0.35, 0.35) : 0;
    }
    if ((s.flickIn -= dt) <= 0) {
      s.flickIn = this.skew(1.5, 14) * (1.5 - T.twitch);
      if (s.state === 'look' || s.state === 'beg' || s.state === 'perch' || s.state === 'eat' || s.state === 'forage') this.cues.flick?.(s, 1 + Math.floor(this.r() * (2 + 3 * T.twitch)), s.state === 'eat' || s.state === 'forage' ? this.rr(0.25, 0.5) : this.rr(0.5, 1.1));
    }
    const toPlayer = dist(s.x, s.z, p.x, p.z);

    switch (s.state) {
      case 'look':
        this.halt(s, dt);
        if (this.bouts(s, dt, 0.8, 2.5, 0.6, 2.5)) s.rise = this.rr(0.1, 0.9);
        if (s.watch) {
          const e = wrap(yawTo(s.fearX - s.x, s.fearZ - s.z) - s.yaw);
          if (Math.abs(e) > 1.1 && !s.upright) this.steer(s, s.yaw + e - Math.sign(e) * 0.6, dt, 5, 6);
          s.look = clamp(e, -1.3, 1.3);
        }
        if (s.t <= 0) this.decide(s);
        break;
      case 'forage':
        if ((s.burst -= dt) <= 0 || (s.step === 0 && s.age > 0.05)) {
          const k = s.step === 0 ? 0.3 : this.r();
          s.burst = this.skew(0.4, 2.4); s.step = k < 0.15 + 0.15 * T.twitch ? 3 : 1;
          if (k > 0.62 - 0.2 * T.energy) {
            const a = s.yaw + this.rr(-1, 1), l = this.rr(0.25, 0.9), nx = s.x - Math.sin(a) * l, nz = s.z - Math.cos(a) * l;
            if (this.H.soft(nx, nz) && this.reach(s, nx, nz) && (s.bold || dist(nx, nz, p.x, p.z) > 4) && this.room(s, nx, nz)) { s.fearX = nx; s.fearZ = nz; s.step = 2; s.pace = this.rr(0.6, 1.1); s.burst = 2; }
          } else if (k > 0.5 && s.step === 1) { s.tx = s.yaw + this.rr(-0.9, 0.9); s.step = 4; }
        }
        if (s.step === 2 && s.t > 0) {
          if (this.move(s, s.fearX, s.fearZ, s.pace, dt, 0.05)) { s.step = 1; s.burst = this.skew(0.5, 2); }
          break;
        }
        this.halt(s, dt);
        if (s.step === 4) this.steer(s, s.tx, dt, 4, 4);
        if (s.t <= 0) {
          const r = this.r();
          if (r < 0.32 && this.H.soft(s.x, s.z)) this.enter(s, 'dig', this.rr(1.5, 3.6));
          else if (r < 0.6) { s.carry = 'paws'; s.food = this.rr(0.7, 1); this.enter(s, 'eat', this.rr(4, 11)); }
          else if (r < 0.8) { s.carry = 'mouth'; s.food = 1; s.step = 1; this.decide(s); }
          else this.decide(s);
        }
        break;
      case 'dig':
        this.halt(s, dt);
        this.bouts(s, dt, 0.5, 1.6, 0.25, 0.9);
        if (s.on && (s.dirtIn -= dt) <= 0) { s.dirtIn = this.rr(0.22, 0.4); this.cues.dirt?.(s); }
        if (s.t <= 0) {
          if (this.r() < 0.7) { s.carry = 'paws'; s.food = this.rr(0.8, 1.05); this.enter(s, 'eat', this.rr(4, 12)); }
          else this.enter(s, 'look', this.skew(0.4, 2));
        }
        break;
      case 'cache': {
        this.halt(s, dt);
        const c = s.age / s.leg;
        if (c > 2 && s.carry !== 'none') { s.carry = 'none'; s.fedWith = false; s.food = 1; }
        if ((c < 1.6 || (c > 2.4 && c < 3.8)) && (s.dirtIn -= dt) <= 0) { s.dirtIn = this.rr(0.28, 0.45); this.cues.dirt?.(s); }
        if (s.t <= 0) { this.enter(s, 'look', this.skew(0.5, 2.5)); if (this.r() < 0.6) this.cues.flick?.(s, 2, 0.7); }
        break;
      }
      case 'eat':
        this.halt(s, dt);
        if (s.carry === 'mouth' && s.age > 0.3) s.carry = 'paws';
        if (s.step === 0) { s.step = 1; s.bout = this.rr(1.5, 4); }
        this.bouts(s, dt, 1.5, 5, 0.5, 1.8);
        if (s.age > 3 && s.on) s.food = Math.max(0.45, s.food - dt * 0.07);
        if (s.t <= 0) {
          if (s.fedWith && this.r() < 0.5) { s.carry = 'mouth'; s.step = 1; this.decide(s); }
          else {
            s.carry = 'none'; s.fedWith = false; s.food = 1;
            if (this.r() < 0.3) this.enter(s, 'groom', this.rr(1.5, 4)); else this.enter(s, 'look', this.skew(0.4, 2));
          }
        }
        break;
      case 'groom':
        this.halt(s, dt);
        if (this.bouts(s, dt, 0.8, 2.2, 0.2, 0.6) && s.on) s.style = (s.style + 1 + Math.floor(this.r() * 2)) % 3;
        if (s.t <= 0) this.enter(s, 'look', this.skew(0.4, 1.8));
        break;
      case 'run': case 'cross': case 'flee': {
        const stop = s.then === 'climb' && s.tree ? this.trunkOf(s, dt) + 0.12 : 0.1;
        const left = dist(s.x, s.z, s.tx, s.tz);
        const calm = s.state === 'run' && !s.leaving && s.pace < 3.8;
        const rhythm = s.pause > 0 ? 1 : calm && left > 0.9 ? (s.then === 'cache' ? 0.35 : 0.8 - 0.25 * T.energy + 0.15 * T.twitch) : s.state === 'cross' && left > 0.8 && s.style > 0 && !this.H.soft(s.x, s.z) ? 0.6 : 0;
        if (rhythm && this.pausing(s, dt, rhythm)) break;
        if (s.state === 'flee' || s.then === 'climb') s.bend *= 0.97;
        if (this.move(s, s.tx, s.tz, s.pace * (calm ? s.surge : 1), dt, stop, s.then === 'climb') || s.t <= 0) this.arrive(s);
        break;
      }
      case 'chase': {
        const o = s.partner;
        if (!o) { this.enter(s, 'look', 1); break; }
        if (s.leads) {
          if (dist(s.x, s.z, s.tx, s.tz) < 0.5 ) {
            const c = s.home && dist(s.home.x, s.home.z, s.x, s.z) < 15 ? s.home : { x: (s.x + o.x) / 2, z: (s.z + o.z) / 2 };
            const q = this.spot(s, c.x, c.z, 2.5, 6, false);
            if (q) { s.tx = q[0]; s.tz = q[1]; } else s.t = 0;
          }
          if (s.step === 0 && s.age < 3.5 && dist(s.x, s.z, o.x, o.z) > 1.6) { this.halt(s, dt); this.steer(s, yawTo(o.x - s.x, o.z - s.z), dt, 8, 10); }
          else { s.step = 1; this.move(s, s.tx, s.tz, 3.8 * s.surge, dt, 0.3, true); }
        } else this.move(s, o.x, o.z, clamp(2 + dist(s.x, s.z, o.x, o.z) * 2, 2, 4.6 + o.temper.push * 0.5), dt, 0.45, true);
        if (s.t <= 0 || o.t <= 0) {
          this.drop(s);
          const t = s.home && s.home.top > 1.4 && dist(s.home.x, s.home.z, s.x, s.z) < 10 ? s.home : this.refuge(s, o.x, o.z);
          if (t && this.r() < 0.7 && this.reachTree(s, t)) { s.tree = t; this.go(s, 'run', t.x, t.z, 4, 'climb'); }
          else this.enter(s, 'look', this.rr(0.8, 2.2));
          const q = this.spot(o, o.x, o.z, 2, 5);
          if (q) this.go(o, 'run', q[0], q[1], 2.5, 'any');
          this.cues.flick?.(o, 3, 1);
        }
        break;
      }
      case 'approach': {
        const [gx, gz] = this.begSpot(s, s.gapR);
        if (!p.foot || toPlayer > 34 || Math.hypot(p.vx, p.vz) > 3 || s.t <= 0) { s.wary = 8; this.enter(s, 'look', 1); break; }
        if (toPlayer < 1.1 || dist(gx, gz, s.x, s.z) < 0.3 || (toPlayer < s.gapR + 0.5 && s.age > 14)) { this.enter(s, 'beg', s.patience); s.upright = true; this.cues.beg?.(s); break; }
        const close = toPlayer < 5;
        if ((close || s.pause > 0 || (toPlayer < 9 && s.nerve < 0.6)) && this.pausing(s, dt, close ? 0.9 : 0.5)) { s.upright = s.rising && s.pause > 0.1 && (s.on || s.style === 0); break; }
        s.upright = false;
        const ok = this.H.open(gx, gz);
        const tx = ok ? gx : p.x + ((s.x - p.x) / toPlayer) * 1.3, tz = ok ? gz : p.z + ((s.z - p.z) / toPlayer) * 1.3;
        const rel = wrap(yawTo(s.x - p.x, s.z - p.z) - s.slot);
        if (close && Math.abs(rel) > 0.9) { const a = yawTo(s.x - p.x, s.z - p.z) - Math.sign(rel) * 0.8; this.move(s, p.x - Math.sin(a) * 1.8, p.z - Math.cos(a) * 1.8, 1.6, dt, 0.05, true); break; }
        this.move(s, tx, tz, (close ? 1.1 + 0.6 * s.nerve : 2.4 + 1.4 * T.greed) * s.surge, dt, 0.05);
        if (s.t <= 0) { s.wary = 8; this.enter(s, 'look', 1); }
        break;
      }
      case 'beg': {
        this.halt(s, dt); s.upright = true;
        if (this.bouts(s, dt, 1.5, 5, 0.7, 2.5)) { s.rise = this.rr(0.5, 1); s.style = Math.floor(this.r() * 3); }
        const e = wrap(yawTo(p.x - s.x, p.z - s.z) - s.yaw);
        if (Math.abs(e) > 0.45 || Math.abs(s.spinRate) > 0.8) this.steer(s, s.yaw + e, dt, 5, 5);
        s.patience -= dt;
        if (!p.foot || s.patience <= 0 || toPlayer > 6) { s.wary = this.rr(60, 120); this.enter(s, 'look', this.rr(0.4, 1.2)); break; }
        if (toPlayer > 2.6 && s.age > 2) { const keep = s.patience; this.enter(s, 'approach', 10); s.patience = keep; break; }
        break;
      }
      case 'fetch': {
        const k = s.snack;
        if (!k) { this.enter(s, 'look', 0.5); break; }
        const d = dist(s.x, s.z, k.tx, k.tz);
        if (s.age < 0.45 - 0.3 * T.greed) { this.halt(s, dt); this.steer(s, yawTo(k.tx - s.x, k.tz - s.z), dt, 10, 12); break; }
        if (d > (s.step > 0 ? 0.32 : 0.24)) {
          this.move(s, k.tx, k.tz, 2.4, dt, 0.17);
          if (s.t <= 0) { this.drop(s); s.wary = 5; this.enter(s, 'look', 1); }
          break;
        }
        s.speed = 0; s.step = Math.max(s.step, 0.001);
        this.steer(s, yawTo(k.tx - s.x, k.tz - s.z), dt, 10, 12);
        if (!k.landed) break;
        s.step += dt;
        if (s.step > 0.3) {
          k.t = 1e9; k.owner = null; s.snack = null;
          s.carry = 'paws'; s.food = 1.1; s.fedWith = k.gift; s.wary = this.rr(15, 30);
          if (k.gift) {
            this.cues.fed?.(s); this.still = Math.max(this.still, 2); this.cool = Math.max(this.cool, this.rr(120, 240));
          }
          const q = this.r() < 0.35 ? this.spot(s, s.x, s.z, 1.2, 2.5, false) : null;
          if (q) { s.carry = 'mouth'; this.go(s, 'run', q[0], q[1], 2.5, 'eat'); }
          else this.enter(s, 'eat', this.rr(7, 11));
        }
        break;
      }
      case 'climb': case 'descend': case 'perch': this.trunkTick(s, dt); break;
      default: { const never: never = s.state; void never; }
    }
    if (!s.onTree) {
      s.bark = Math.max(0, s.bark - dt * 6);
      if (s.gx !== s.x || s.gz !== s.z) { s.gx = s.x; s.gz = s.z; s.gy = this.H.ground(s.x, s.z); }
      const g = s.gy;
      s.position.y = Math.abs(g - s.y) > 1 || Math.abs(g - s.y) < 0.02 ? g : s.y + (g - s.y) * Math.min(1, dt * 25);
    }
  }

  private trunkOf(s: Squirrel, dt: number) {
    if (s.probed !== s.tree || (s.tree!.bark === null && (s.step -= dt) <= 0)) { s.probed = s.tree; s.step = 0.25; s.radius = s.base = this.H.trunk?.(s.tree!) ?? s.tree!.trunk; }
    return s.base;
  }

  private trunkTick(s: Squirrel, dt: number) {
    const t = s.tree!;
    if (t.bark === null && (s.step -= dt) <= 0) { s.step = 0.4; s.base = this.H.trunk?.(t) ?? s.base; if (s.goal > t.top && !s.hide) s.goal = t.top; }
    const circ = Math.max(0.15, s.radius);
    s.bark = Math.min(1, s.bark + dt * 5);
    const slant = clamp(circ * 1.8, 0.25, 0.6) * (0.6 + 0.5 * s.rise);
    if (s.state === 'perch') {
      s.speed = 0;
      const p = this.player, threat = (s.bold ? 0 : dist(t.x, t.z, p.x, p.z) < 3.5);
      const hiding = threat || (s.wary > 5 && dist(t.x, t.z, s.fearX, s.fearZ) < 8 && s.age < 4);
      if (hiding) {
        const away = Math.atan2(t.z - (threat ? p.z : s.fearZ), t.x - (threat ? p.x : s.fearX)) + 1.0 * s.spin, e = wrap(away - s.ang);
        if (Math.abs(e) > 0.15) { const st = clamp(e, -2.5 * dt, 2.5 * dt), dir = Math.sign(e) * Math.PI / 2; s.climbDir += clamp(wrap(dir - s.climbDir), -9 * dt, 9 * dt); if (Math.abs(wrap(dir - s.climbDir)) < 0.6) { s.ang += st; s.speed = Math.abs(st / dt) * circ; } s.style = 6; }
        if (threat) s.t = Math.max(s.t, 2);
      }
      if (s.style === 6 && s.speed === 0 && s.age > s.rise * 2) {
        const rest = (Math.PI - 0.2 - 0.5 * s.rise) * (s.spin > 0 ? -1 : 1);
        s.climbDir += wrap(rest - s.climbDir) * Math.min(1, dt * 5);
      }
      if (s.leaving) { this.enter(s, 'climb', 10); s.hide = true; s.goal = t.top + 1; s.pace = 2.4; }
      else if (s.t <= 0) {
        if (t.top - s.h > 0.6 && this.r() < 0.2) { this.enter(s, 'climb', 15); s.goal = this.rr(s.h + 0.4, t.top); s.pace = this.rr(1.4, 2.4); }
        else { this.enter(s, 'descend', 30); s.pace = this.rr(1.2, 2.2); s.goal = s.h > 1.4 && this.r() < 0.4 ? this.rr(0.8, s.h - 0.4) : -1; }
      }
      this.onTrunk(s);
      return;
    }
    const up = s.state === 'climb';
    const dir = up ? slant * s.spin : s.spin * -(Math.PI - slant);
    s.climbDir += wrap(dir - s.climbDir) * Math.min(1, dt * 8);
    if (!s.hide && s.style !== 9 && s.age > 0.3 && (s.pause > 0 || up || s.h > 0.4) && this.pausing(s, dt, 0.4 + 0.3 * s.temper.twitch)) { this.onTrunk(s); return; }
    if (!up && s.goal > 0 && s.h < s.goal) {
      s.goal = -1; s.pause = this.rr(1.2, 3.5); s.on = true;
      if (this.r() < 0.5) this.cues.flick?.(s, 2, 0.7);
    }
    if (Math.abs(wrap(dir - s.climbDir)) < 1) s.speed += clamp(s.pace * s.surge - s.speed, -10 * dt, 9 * dt);
    s.h += Math.cos(s.climbDir) * s.speed * dt;
    s.ang += (Math.sin(s.climbDir) * s.speed * dt) / circ;
    if (up && s.hide) {
      if (s.h > t.top) s.alpha = Math.max(0, 1 - (s.h - t.top) / 0.8);
      if (s.alpha <= 0) { s.gone = true; return; }
    }
    if (up && s.h >= s.goal) { const fled = s.style === 9; s.speed = 0; this.enter(s, 'perch', fled ? this.skew(4, 14) : this.skew(2, 8)); s.style = this.r() < 0.45 ? 5 : 6; if (fled || this.r() < 0.5) this.cues.flick?.(s, 2 + Math.floor(this.r() * 3), 0.9); }
    if (!up && s.h <= 0.12) {
      const c = Math.cos(s.ang), n = Math.sin(s.ang), x = s.x + c * 0.2, z = s.z + n * 0.2;
      if (!this.H.open(x + c, z + n) && s.t > 3) { s.h = 0.12; s.ang += s.spin * 3 * dt; s.climbDir = (s.spin * Math.PI) / 2; }
      else {
        s.position.x = x; s.position.z = z; s.position.y = this.H.ground(x, z); s.yaw = yawTo(c, n); s.tree = null; s.speed = 0;
        const l = this.rr(1, 4); if (this.reach(s, x + c * l, z + n * l)) this.go(s, 'run', x + c * l, z + n * l, this.loiter(s) + 0.4, 'any'); else this.enter(s, 'look', this.rr(0.5, 1.5));
        return;
      }
    }
    this.onTrunk(s);
  }

  controls(s: Squirrel, c: Controls) {
    c.speed = s.speed; c.turn = s.onTree ? 0 : s.turn;
    const T = s.temper;
    c.sit = c.tall = c.sniff = c.dig = c.eat = c.groom = 0; c.crouch = 0.4; c.tailUp = 0.6; c.climb = s.bark; c.curve = s.onTree ? Math.max(0.15, s.radius) : c.curve; if (s.onTree) c.slant = s.climbDir;
    c.lookYaw = s.speed > 0.3 ? 0 : s.look; c.lookPitch = s.speed > 0.3 ? 0 : s.lookUp;
    c.food = s.carry; c.tilt = 0; c.style = s.style; c.tempo = 0.85 + 0.3 * T.energy; c.frozen = 0;
    const p = this.player;
    switch (s.state) {
      case 'look': c.tilt = s.tilt * 0.6; c.sit = s.upright ? 1 : 0; c.tailUp = s.watch ? 0.8 : 0.55; c.tall = s.watch ? 0.3 + 0.5 * s.rise : s.upright ? s.rise * 0.7 : 0; c.crouch = 0.25 + 0.35 * T.twitch; break;
      case 'run': case 'cross': case 'chase': c.crouch = 0.3; c.lookYaw *= 0.7; c.tailUp = 0.5; if (s.pause > 0) { c.crouch = 0.5; c.tilt = s.tilt * 0.5; if (s.pause > 0.1 && s.rising && s.on && s.state === 'run') c.sit = 1; } break;
      case 'flee': c.crouch = 0; c.tailUp = 0.4; break;
      case 'forage':
        if (s.step === 3) { c.crouch = 0.5; c.lookPitch = 0.1; c.tilt = s.tilt; } else { c.sniff = 1; c.lookYaw *= 0.5; c.lookPitch = 0; }
        c.tailUp = 0.45; c.crouch = 0.5; break;
      case 'dig': c.dig = s.on ? 1 : 0; c.sniff = s.on ? 0 : s.style ? 0.7 : 0; c.lookYaw = !s.on && !s.style ? s.look : 0; c.lookPitch = s.on ? 0.15 : 0.05; c.tailUp = 0.8; break;
      case 'cache': { const g = s.age / s.leg, dig = g < 1.6 || (g > 2.4 && g < 3.8); c.dig = dig ? (g > 2 ? 0.7 : 1) : 0; c.sniff = dig ? 0 : g < 3.8 ? 1 : 0; c.tailUp = 0.75; if (g < 3.8) { c.lookYaw = 0; c.lookPitch = g >= 1.6 && !dig ? -0.3 : 0.1; } break; }
      case 'eat':
        c.sit = 1; c.eat = (s.carry === 'paws' ? 1 : 0.6) * (s.on ? 1 : 0.35);
        if (s.on) { c.lookYaw *= 0.25; c.lookPitch = 0; } else { c.lookPitch = 0.3 + s.lookUp * 0.5; c.tall = 0.3; c.tilt = s.tilt * 0.5; }
        break;
      case 'groom':
        c.sit = 1; c.groom = s.on ? 1 : 0.5; c.lookPitch = 0;
        c.lookYaw = s.style === 1 ? (s.nerve < 0.5 ? 1.3 : -1.3) : 0; if (s.style === 1) c.groom *= 0.7;
        break;
      case 'approach': case 'beg': {
        const d = Math.max(0.5, dist(s.x, s.z, p.x, p.z));
        c.sit = s.upright ? 1 : 0; c.crouch = 0.5; c.tailUp = 0.7;
        if (s.speed < 0.3) { c.lookYaw = clamp(wrap(yawTo(p.x - s.x, p.z - s.z) - s.yaw), -1.2, 1.2); c.lookPitch = clamp(Math.atan2(1.0, d), 0, 0.6); }
        if (s.state === 'beg') { c.tilt = s.tilt; c.tall = s.on ? s.rise : 0.2; if (!s.on && s.style === 0) { c.sit = 0; c.lookPitch = 0.3; } }
        break;
      }
      case 'fetch': c.tailUp = 0.5; if (s.speed < 0.3 && s.snack?.landed && dist(s.x, s.z, s.snack.x, s.snack.z) < 0.3) { c.sniff = 1; c.lookYaw = 0; } break;
      case 'climb': case 'descend': c.crouch = 0; c.lookYaw *= 0.6; break;
      case 'perch': c.tilt = s.tilt; c.crouch = 0.1; c.lookPitch = 0.35 + s.lookUp; if (s.style === 5) { c.frozen = 1; c.lookYaw = 0; c.tilt = 0; c.lookPitch = 0.2; } break;
      default: { const never: never = s.state; void never; }
    }
    c.tailUp = clamp(c.tailUp + T.tail, 0.1, 1);
  }
}
