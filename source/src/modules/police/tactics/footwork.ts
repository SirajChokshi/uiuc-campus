import { scufflesAllowed } from '../peaceful-scuffle/block.ts';

import { clamp, dist } from '../nav.ts';

export type Jink = 'cut' | 'duck' | 'vault' | 'dodge';
const WORTH: Record<Jink, number> = { cut: 0.8, duck: 2.5, vault: 3, dodge: 1.5 };
const DODGE_EASE = 0.5;
export const FOOT_SHAKE = [Infinity, Infinity, Infinity, 9, 13, 17];
export const BREATH_BONUS = 1.5;

export class Footwork {
  score = 0;
  off = -1;
  private yaw = NaN;
  private run = 0;
  private idle = 0;
  private hidden = 0;
  private cutAgo = 99;
  private rest = 0;
  open = false;
  private same = 0;
  private vaultAgo = 99;
  settle = 0;

  reset(carry = 0, level = 3) { this.same = 0; this.vaultAgo = 99; this.settle = 0; this.score = carry * this.need(level); this.off = -1; this.yaw = NaN; this.run = this.idle = this.hidden = 0; this.cutAgo = 99; this.rest = carry ? 3 : 0; this.open = false; }
  need(level: number) { return Number.isFinite(FOOT_SHAKE[level]) ? FOOT_SHAKE[level] : 12.6; }
  share(level: number) { return Number.isFinite(FOOT_SHAKE[level]) ? clamp(this.score / this.need(level), 0, 1) : 0; }

  gain(move: Jink, level: number): Jink | null {
    if (this.off >= 0 || this.rest > 0 || !Number.isFinite(FOOT_SHAKE[level])) return null;
    if ((move === 'vault' && this.vaultAgo < 3) || (move === 'cut' && this.settle > 0)) return null;
    if (move === 'vault') this.vaultAgo = 0;
    let worth = WORTH[move] + (move === 'dodge' && level === 3 ? DODGE_EASE : 0);
    if (move === 'cut') { if (!this.open) worth *= Math.max(0.4, 1 - this.same * 0.2); this.same++; } else this.same = 0;
    if (move === 'dodge') { this.settle = 2; if (this.cutAgo < 2) worth -= WORTH.cut; }
    if (move === 'cut') this.cutAgo = 0;
    this.score += worth * (this.open ? BREATH_BONUS : 1); this.idle = 0;
    if (this.score >= this.need(level) - 1e-6) this.off = 0;
    return move;
  }

  tumble(dt: number) {
    if (this.off >= 0) return;
    this.cutAgo += dt; this.vaultAgo += dt; this.rest -= dt; this.idle += dt;
    this.yaw = NaN; this.run = 0; this.hidden = 0; this.settle = Math.max(this.settle, 1);
  }

  tick(dt: number, level: number, vx: number, vz: number, seen: boolean): Jink | null {
    this.cutAgo += dt; this.vaultAgo += dt; this.settle = Math.max(0, this.settle - dt);
    if (this.off >= 0) { this.off += dt; return null; }
    this.rest -= dt; this.idle += dt;
    if (this.idle > 7) this.score = Math.max(0, this.score - dt * 0.25);
    const sp = Math.hypot(vx, vz);
    let move: Jink | null = null;
    if (seen) this.hidden = 0;
    else if (sp > 2) { const was = this.hidden; this.hidden += dt; if (was < 0.8 && this.hidden >= 0.8 && this.idle < 5) move = 'duck'; }
    if (sp > 3) {
      const yaw = Math.atan2(vx, vz);
      if (Number.isNaN(this.yaw)) this.yaw = yaw;
      this.run += sp * dt;
      const d = Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw));
      if (Math.abs(d) > 1.1) {
        if (this.run > 16) { this.run = 0; move ??= 'cut'; }
        this.yaw = yaw;
      } else this.yaw += d * Math.min(1, (sp * dt) / 25);
    }
    return move && this.gain(move, level);
  }
}

export const slipped = (off: number, gap: number, dark: number, speed: number, level: number) =>
  off > 1 && speed > 2 && ((dark >= 0.5 && gap > 5 + (level - 3) * 4) || (off > 4 + (level - 3) * 3 && gap > 15 + (level - 3) * 7));

export const BREATH = { first: [0, 0, 0, 12, 14, 18], every: [0, 0, 0, 18, 19, 24], lasts: [0, 0, 0, 8, 8, 7], hide: [0, 0, 0, 1.5, 2, 2.5], ready: [1, 1, 1, 0.5, 0.6, 0.7] };

export class Breather {
  left = NaN;
  on = false;
  private covert = 0;
  rng: () => number = () => 0.5;
  private vary(s: number) { return s * (0.8 + this.rng() * 0.4); }

  reset() { this.left = NaN; this.on = false; this.covert = 0; }
  end(level: number) { this.on = false; this.covert = 0; this.left = this.vary(BREATH.every[level] || BREATH.every[3]); }

  tick(dt: number, level: number, able: boolean) {
    if (Number.isNaN(this.left)) this.left = this.vary(BREATH.first[level]);
    this.left -= dt;
    if (this.on) { if (this.left <= 0) this.end(level); return false; }
    if (this.left > 0) return false;
    if (!able) { this.left = 1; return false; }
    this.on = true; this.left = BREATH.lasts[level]; this.covert = 0;
    return true;
  }

  covered(dt: number, level: number, hidden: boolean, share: number, speed: number) {
    const ready = share >= BREATH.ready[level];
    this.covert = this.on && hidden && ready ? this.covert + (speed > 2 ? dt : 0) : Math.max(0, this.covert - dt * 2);
    return this.covert >= BREATH.hide[level];
  }
}

interface Diver { position: { x: number; y: number; z: number }; state: string }
type Phase = 'wind' | 'dive' | 'hold';
export interface TackleEvents<C> { wind(c: C): void; hit(c: C): void; miss(c: C): void }

export const TACKLE = {
  rest: [0, 0, 0, 10, 9, 7.5], wind: [0, 0, 0, 0.95, 0.9, 0.85],
  wear: [0, 0, 0, 0.5, 0.55, 0.6], due: [0, 0, 0, 34, 34, 34],
};
const HARDEST = 0.85;
const DIVE = 0.5;

export class Tackle<C extends Diver = Diver> {
  now: { c: C; phase: Phase; t: number; level: number; dx: number; dz: number; hx: number; hz: number; pace: number } | null = null;
  rest = 8;
  worn = 0;
  private close = 0;
  private ev: TackleEvents<C>;
  constructor(ev: TackleEvents<C>) { this.ev = ev; }
  reset() { this.now = null; this.rest = 8; this.worn = this.close = 0; }
  get coming() { return !!this.now && this.now.phase !== 'hold'; }
  get holding() { return this.now?.phase === 'hold'; }

  private end(k = 1) { if (this.now) this.rest = TACKLE.rest[this.now.level] * k; this.now = null; this.close = 0; }
  cancel() { if (this.now) this.end(0.5); }
  spare() { if (this.coming) { this.now = null; this.rest = 1; } }

  update(dt: number, level: number, ready: boolean, near: C | null, gap: number, x: number, z: number, vx: number, vz: number, aloft: boolean, later: number, ok: (c: C) => boolean) {
    if (!scufflesAllowed()) { this.reset(); return; }
    this.rest -= dt;
    if (!this.now) this.worn = Math.max(0, this.worn - dt / 120);
    const n = this.now, sp = Math.hypot(vx, vz), keen = clamp((later - (TACKLE.due[level] || 30)) / 22, 0, 1);
    if (!n) {
      this.close = near && gap < 7 + keen * 3 ? this.close + dt : Math.max(0, this.close - dt * 0.5);
      if (ready && near && this.rest <= keen * 5 && this.close > 3 && gap < 5 + keen * 3 && sp > 2.5 && !aloft) {
        this.now = { c: near, phase: 'wind', t: 0, level, dx: 0, dz: 0, hx: vx / sp, hz: vz / sp, pace: 0 };
        this.ev.wind(near);
      }
      return;
    }
    n.t += dt;
    const o = n.c.position, d = dist(o.x, o.z, x, z);
    if (!ok(n.c)) return this.end(0.5);
    if (n.phase === 'wind' && n.t < TACKLE.wind[n.level] - 0.35 && sp > 2.5 && (vx * n.hx + vz * n.hz) / sp > 0.64) { n.hx = vx / sp; n.hz = vz / sp; }
    const jinked = sp > 2.5 && (vx * n.hx + vz * n.hz) / sp < 0.75;
    if (n.phase === 'wind') {
      if (d > 13 || n.t > 2.5 || (!ready && n.t > 1)) return this.end(0.4);
      if (n.t < TACKLE.wind[n.level] || (d > 5 && !jinked && !aloft)) return;
      n.phase = 'dive'; n.t = 0;
      const tx = x + vx * 0.3 - o.x, tz = z + vz * 0.3 - o.z, l = Math.hypot(tx, tz) || 1;
      n.dx = tx / l; n.dz = tz / l;
      n.pace = clamp(l / 0.3, 8, 16);
      return;
    }
    if (n.phase === 'dive') {
      const lat = Math.abs(-(x - o.x) * n.dz + (z - o.z) * n.dx);
      if (!aloft && !jinked && lat < 2 && d < 2.3) {
        n.phase = 'hold'; n.t = 0;
        this.worn = Math.min(1, this.worn + Math.min(HARDEST, TACKLE.wear[n.level] + keen * 0.4));
        if (this.worn > 0.92) this.worn = 1;
        this.ev.hit(n.c);
      } else if (n.t > DIVE || ((aloft || jinked) && n.t > 0.25)) { this.ev.miss(n.c); this.end(0.7); }
      return;
    }
    if (n.t > (this.worn >= 1 ? 3 : 1.3) || d > 6) { if (this.worn >= 1) this.worn = 0.7; this.end(); }
  }
}

export function tumbling(down: boolean | undefined, K: Pick<Tackle, 'spare'>, F: Footwork, dt: number) {
  if (!down) return false;
  K.spare(); F.tumble(dt);
  return true;
}
