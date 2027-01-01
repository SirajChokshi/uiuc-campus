import type { V3 } from '../../../../core/physics.ts';
import type { CastGrip } from '../../../pedestrians/api.ts';

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const yawOf = (dx: number, dz: number) => Math.atan2(-dx, -dz);
const TURNS = [0, 0.5, -0.5, 1, -1, 1.5, -1.5, 2.1, -2.1];

type Phase = 'held' | 'flee' | 'cower' | 'calm' | 'home' | 'settle';

export class Aftermath {
  readonly g: CastGrip;
  phase: Phase = 'held';
  returns: boolean;
  gone = false;
  private t = 0; private len = 0;
  private v = 0; private hx = 0; private hz = 0;
  private think = 0; private stuck = 0;
  private trail: number[] = [];
  private side: number;
  private rng: () => number;

  constructor(g: CastGrip, returns: boolean, rng: () => number) {
    this.g = g; this.returns = returns; this.rng = rng; this.side = rng() < 0.5 ? 1 : -1;
    this.trail.push(g.home.x, g.home.z);
  }
  private get called() { return this.gone || this.g.jumped; }
  private get p() { return this.g.ped.position; }
  private to(ph: Phase, len = 0) {
    this.phase = ph; this.t = 0; this.len = len; this.think = 0; this.stuck = 0;
    if (ph === 'flee') this.g.show('flee'); else if (ph === 'home') { this.g.show('walk'); this.v = Math.min(this.v, 1.6); }
    else if (ph !== 'held') { this.v = 0; this.g.show('wait'); this.g.move(0, 0, 1 / 60); this.g.play(ph === 'cower' ? 'cower' : 'idle', 0); }
  }
  mark() {
    if (this.phase === 'home' || this.phase === 'settle') return;
    const T = this.trail, n = T.length, p = this.p;
    if (Math.hypot(p.x - T[n - 2], p.z - T[n - 1]) > 1.2) T.push(p.x, p.z);
  }
  hold() { if (this.phase === 'home' || this.phase === 'settle') this.trail.push(this.p.x, this.p.z); this.phase = 'held'; this.v = 0; }

  begin(how: 'flee' | 'leave', me: V3) {
    if (how === 'flee') {
      this.to('flee', 2.6 + this.rng() * 1.2);
      if (!this.choose(me)) this.to('cower', 2);
      return true;
    }
    return this.back(0.6);
  }
  private back(wait: number) {
    if (!this.returns || this.called || this.g.recalled) return false;
    const h = this.g.home, p = this.p;
    if (Math.hypot(h.x - p.x, h.z - p.z) < 0.25 && !this.g.seated) { this.to('settle', 0.8); return true; }
    this.to(wait > 0 ? 'calm' : 'home', wait);
    return true;
  }

  private choose(me: V3) {
    const p = this.p, away = Math.atan2(p.z - me.z, p.x - me.x);
    for (const len of [5, 2.5]) for (const k of TURNS) {
      const a = away + k * this.side, dx = Math.cos(a), dz = Math.sin(a);
      if (this.g.open(p.x + dx * len, p.z + dz * len)) { this.hx = dx; this.hz = dz; this.think = 0.5; return true; }
    }
    return false;
  }
  private turn(to: number, rate: number, dt: number) {
    const d = wrap(to - this.g.yaw), m = rate * dt;
    this.g.yaw = wrap(this.g.yaw + Math.max(-m, Math.min(m, d)));
    return Math.abs(d);
  }
  private go(dx: number, dz: number, want: number, dt: number) {
    const p = this.p, x = p.x, z = p.z;
    this.v += Math.max(-12 * dt, Math.min(9 * dt, want - this.v));
    this.turn(yawOf(dx, dz), 9, dt);
    this.g.move(dx * this.v, dz * this.v, dt);
    const got = Math.hypot(p.x - x, p.z - z) / dt;
    this.stuck = this.t > 0.3 && got < want * 0.3 ? this.stuck + dt : Math.max(0, this.stuck - dt);
    this.g.play(got < 0.25 ? 'idle' : got > 2.4 ? 'run' : 'walk', got);
  }

  update(dt: number, me: V3): boolean {
    if (dt <= 0) return true;
    const g = this.g, p = this.p, d = Math.hypot(p.x - me.x, p.z - me.z);
    this.t += dt;
    switch (this.phase) {
      case 'held': return true;
      case 'flee':
        if (this.t > this.len && (d > 7 || this.t > this.len + 3)) return this.back(1.5);
        if (d > 16 || (this.called && this.t > 1.2)) return this.back(1.2);
        if ((this.think -= dt) <= 0 || this.stuck > 0.3) {
          if (this.stuck > 0.3) { this.side = -this.side; this.stuck = 0; }
          if (!this.choose(me)) { this.to('cower', 1.8); return true; }
        }
        this.go(this.hx, this.hz, 4.6, dt);
        return true;
      case 'cower': case 'calm':
        if (this.called && this.t > 0.5) return false;
        if (this.phase === 'calm') this.turn(yawOf(me.x - p.x, me.z - p.z), 4, dt);
        if (this.t < this.len || (d < 2.5 && this.t < this.len + 4)) return true;
        return this.back(0);
      case 'home': {
        if (this.called || g.recalled) return false;
        const h = g.home, T = this.trail, left = Math.hypot(h.x - p.x, h.z - p.z);
        const taken = Math.hypot(h.x - me.x, h.z - me.z) < 0.9 && !g.seated;
        if (left < (g.seated ? 0.08 : taken ? 1.3 : 0.2) || this.stuck > 2 || this.t > 40) {
          if (g.seated && left < 0.5) { p.x = h.x; p.y = h.y; p.z = h.z; }
          this.to('settle', 1);
          return true;
        }
        if ((this.think -= dt) <= 0) {
          this.think = 0.6;
          if (left < 20 && g.open(h.x, h.z)) T.length = 2;
          else for (let i = 2; i < T.length - 2; i += 2) if (g.open(T[i], T[i + 1])) { T.length = i + 2; break; }
        }
        while (T.length > 2 && Math.hypot(T[T.length - 2] - p.x, T[T.length - 1] - p.z) < 0.6) T.length -= 2;
        const dx = T[T.length - 2] - p.x, dz = T[T.length - 1] - p.z, l = Math.hypot(dx, dz) || 1;
        this.go(dx / l, dz / l, Math.min(left > 9 ? 2.8 : 1.7, 0.5 + left * 2), dt);
        return true;
      }
      case 'settle':
        if (g.seated) { p.y = g.home.y; }
        return this.turn(g.homeYaw, 5, dt) > 0.05 && this.t < this.len && !this.called;
      default: { const never: never = this.phase; return never; }
    }
  }
}
