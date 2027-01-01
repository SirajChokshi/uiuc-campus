import { grouped } from '../../slim/gather-tables.ts';

export type Held = 'drift' | 'oncoming' | 'air';
export type Skill = Held | 'nearMiss';

export interface Other { id: number; x: number; z: number; vx: number; vz: number; hw: number; hl: number;   driven: boolean; police?: boolean }
export interface Frame {
  x: number; z: number;
  vx: number; vz: number;
  fx: number; fz: number;
  hw: number; hl: number;
  slip: number;
  drift?: number;
  side?: number;
  air: boolean;
  upright: boolean;
  oncoming: boolean;
}

export interface Trick { skill: Skill; label: string; points: number;   amount: number }
export interface Result { banked: boolean; total: number; tricks: Trick[]; why?: string }

export const WINDOW = 4;
const HELD: Record<Held, { min: number; rate: number; grace: number; name: [string, string, string] }> = {
  drift: { min: 0.45, rate: 55, grace: 0.45, name: ['Drift', 'Great drift', 'Monster drift'] },
  oncoming: { min: 1.2, rate: 32, grace: 0.5, name: ['Oncoming', 'Wrong way', 'Living dangerously'] },
  air: { min: 0.45, rate: 260, grace: 0.05, name: ['Air', 'Big air', 'Hang time'] },
};
const GRADE: Record<Held, [number, number]> = { drift: [2.5, 5], oncoming: [4, 8], air: [0.9, 1.5] };
const TOUCH = 0.05;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const fmt = (n: number) => grouped(Math.round(n));

interface Run { t: number; gap: number; pts: number; amount: number; live: boolean; side: number; held: number; links: number }
interface Pass { along: number; gap: number; speed: number; closing: number; ahead: boolean; scored: number; side: number; passed: boolean }

export class Detector {
  private runs: Record<Held, Run> = { drift: this.blank(), oncoming: this.blank(), air: this.blank() };
  private passes = new Map<number, Pass>();
  private clock = 0;
  private quiet = 0;
  private lastParked = -9;
  private pending: (Trick & { at: number; side: number; id: number })[] = [];

  private blank(): Run { return { t: 0, gap: 0, pts: 0, amount: 0, live: false, side: 0, held: 0, links: 0 }; }

  reset(quiet = 0) {
    for (const k of Object.keys(this.runs) as Held[]) this.runs[k] = this.blank();
    this.passes.clear(); this.pending = []; this.quiet = quiet;
  }

  current(): Trick[] {
    const out: Trick[] = [];
    for (const k of ['drift', 'oncoming', 'air'] as Held[]) if (this.runs[k].live) out.push(this.trick(k));
    return out;
  }
  get busy() { return this.runs.drift.t > 0.2 || this.runs.oncoming.t > 0.5 || this.runs.air.t > 0.1 || this.pending.length > 0; }

  private trick(k: Held): Trick {
    const r = this.runs[k], [a, b] = GRADE[k];
    return { skill: k, label: r.links && r.t < b ? 'Linked drift' : HELD[k].name[r.t >= b ? 2 : r.t >= a ? 1 : 0], points: Math.round(r.pts), amount: r.amount };
  }
  flush(): Trick[] {
    const out = [...this.current(), ...this.pending.map(({ skill, label, points, amount }) => ({ skill, label, points, amount }))];
    this.reset();
    return out;
  }

  private hold(k: Held, on: boolean, dt: number, rate: number, amount: number, out: Trick[]) {
    const r = this.runs[k], h = HELD[k];
    if (on) {
      r.t += dt; r.gap = 0; r.pts += h.rate * rate * dt * (k === 'drift' ? Math.max(0.2, 1 - Math.max(0, r.t - 4) * 0.15) : 1); r.amount += amount;
      if (r.t >= h.min) r.live = true;
    } else if (r.t > 0 && (r.gap += dt) > h.grace) {
      if (r.live) out.push(this.trick(k));
      this.runs[k] = this.blank();
    }
  }

  step(f: Frame, others: readonly Other[], dt: number): Trick[] {
    this.clock += dt;
    const out: Trick[] = [];
    if (this.quiet > 0) { this.quiet -= dt; return out; }
    if (!f.upright) { if (this.runs.air.t) this.runs.air = this.blank(); return out; }
    const sp = Math.hypot(f.vx, f.vz), fwd = f.vx * f.fx + f.vz * f.fz, ang = Math.abs(f.slip);
    const was = this.runs.drift.t > 0;
    const sliding = f.drift === undefined ? ang > (was ? 0.14 : 0.2) : f.drift > 0.4 ? ang > (was ? 0.08 : 0.12) : ang > (was ? 0.2 : 0.28);
    const drift = !f.air && sliding && sp > (was ? 6 : f.drift === undefined ? 8 : 7) && fwd > 2 && ang < 1.3;
    this.hold('drift', drift, dt, clamp(sp / 16, 0.5, 1.6) * clamp(0.6 + ang, 0.7, 1.3), sp * dt, out);
    if (drift && f.side) {
      const r = this.runs.drift;
      if (f.side === r.side) r.held += dt;
      else if (ang > 0.18) { if (r.side && r.held > 0.4 && r.links++ < 4) r.pts += 40; r.side = f.side; r.held = 0; }
    }
    this.hold('oncoming', f.oncoming && !f.air && fwd > 12, dt, clamp(sp / 20, 0.6, 1.6), sp * dt, out);
    if (this.runs.air.t > 4) { this.runs.air = this.blank(); this.quiet = 2; return out; }
    this.hold('air', f.air && (sp > 7 || this.runs.air.t > 0), dt, 1, dt, out);
    if (sp > 11 && fwd > 8 && !f.air) this.scan(f, others, sp);
    else if (this.passes.size) for (const [id, p] of this.passes) if (this.clock - p.scored > 20) this.passes.delete(id);
    for (let i = this.pending.length - 1; i >= 0; i--) if (this.clock - this.pending[i].at > 0.2) {
      const { skill, label, points, amount } = this.pending[i];
      out.push({ skill, label, points, amount });
      this.pending.splice(i, 1);
    }
    return out;
  }

  private scan(f: Frame, others: readonly Other[], sp: number) {
    const ux = f.vx / sp, uz = f.vz / sp;
    for (const o of others) {
      const dx = o.x - f.x, dz = o.z - f.z, along = dx * ux + dz * uz, side = dz * ux - dx * uz;
      const os = Math.hypot(o.vx, o.vz), c = os > 1 ? Math.abs((o.vx * ux + o.vz * uz) / os) : 1, q = Math.sqrt(Math.max(0, 1 - c * c));
      let p = this.passes.get(o.id);
      const reach = f.hl + o.hl * c + o.hw * q;
      const moving = o.driven && os > 2;
      if (!p) {
        if (along < 0 || along > reach + 30) continue;
        p = { along, gap: Infinity, speed: 0, closing: 0, ahead: along > reach * 0.6, scored: -99, side: 0, passed: false };
        this.passes.set(o.id, p);
      }
      if (along > reach + 6) { p.ahead = true; p.gap = Infinity; p.passed = false; }
      if (Math.abs(along) < reach + 0.5 && !p.passed) {
        const wide = o.hw * c + o.hl * q;
        const gap = Math.abs(side) - f.hw - wide;
        if (gap < p.gap) { p.gap = gap; p.speed = sp; p.closing = sp - (o.vx * ux + o.vz * uz); p.side = Math.sign(side); }
      }
      if (p.along > -reach * 0.5 && along <= -reach * 0.5 && !p.passed) {
        p.passed = true;
        const limit = moving ? 1.8 : 0.75;
        if (p.gap <= TOUCH && p.ahead) p.scored = this.clock;
        const ok = p.ahead && p.gap < limit && p.gap > TOUCH && this.clock - p.scored > 20 && !o.police
          && (moving ? sp > 12 && p.closing > 6 : sp > 20 && this.clock - this.lastParked > 12);
        if (ok) {
          p.scored = this.clock;
          if (!moving) this.lastParked = this.clock;
          const close = clamp(1 - p.gap / limit, 0, 1), very = moving && p.gap < 0.5;
          const pts = moving ? (70 + 60 * close) * clamp(p.closing / 22, 0.9, 1.6) : 40;
          const head = moving && o.vx * ux + o.vz * uz < -4;
          const twin = moving ? this.pending.find((q) => q.side === -p.side && q.amount < 2 && this.clock - q.at < 0.2 && q.label !== 'Close shave') : undefined;
          if (twin) { twin.label = 'Threaded the needle'; twin.points = Math.round((twin.points + pts) * 1.3); twin.amount = 2; twin.side = 0; }
          else this.pending.push({ skill: 'nearMiss', label: !moving ? 'Close shave' : very ? 'Inch to spare' : head ? 'Oncoming pass' : 'Near miss', points: Math.round(pts), amount: 1, at: this.clock, side: p.side, id: o.id });
        }
      }
      p.along = along;
    }
    if (this.passes.size > 40) for (const [id, p] of this.passes) if (this.clock - p.scored > 20 && !others.some((o) => o.id === id)) this.passes.delete(id);
  }
}

export class Combo {
  tricks: Trick[] = [];
  left = 0;
  private seen = new Map<Skill, number>();

  get on() { return this.tricks.length > 0; }

  multiplier(live: readonly Trick[] = []) {
    const kinds = new Set<Skill>();
    let m = 0;
    for (const t of [...this.tricks, ...live]) { m += kinds.has(t.skill) ? 0.5 : 1; kinds.add(t.skill); }
    return clamp(Math.floor(m * 2) / 2, 1, 5);
  }
  worth(t: Trick) { return Math.round(t.points * Math.max(0.4, 1 - 0.12 * Math.max(0, (this.seen.get(t.skill) ?? 0) - (this.seen.size > 1 ? 1 : 0)))); }
  base(live: readonly Trick[] = []) { return this.tricks.reduce((s, t) => s + t.points, 0) + live.reduce((s, t) => s + this.worth(t), 0); }
  total(live: readonly Trick[] = []) { return Math.round(this.base(live) * this.multiplier(live)); }

  add(t: Trick) {
    const c = { ...t, points: this.worth(t) };
    this.tricks.push(c);
    this.seen.set(t.skill, (this.seen.get(t.skill) ?? 0) + 1);
    this.left = WINDOW;
    return c;
  }
  step(dt: number, busy: boolean): Result | null {
    if (busy) { this.left = WINDOW; return null; }
    if (!this.on) return null;
    this.left -= dt;
    return this.left <= 0 ? this.end(true) : null;
  }
  end(banked: boolean, why?: string): Result | null {
    if (!this.on) { this.clear(); return null; }
    const r: Result = { banked, total: this.total(), tricks: this.tricks, why };
    this.clear();
    return r;
  }
  clear() { this.tricks = []; this.left = 0; this.seen.clear(); }
}

export class Purse {
  static RATE = 60;
  static PER_CHAIN = 20;
  static CAP = 60;
  static REFILL = 0.4;
  left = Purse.CAP;
  tick(dt: number) { this.left = Math.min(Purse.CAP, this.left + dt * Purse.REFILL); }
  static price(total: number, boost = 1) { return Math.min(Math.round(Purse.PER_CHAIN * boost), Math.floor((total / Purse.RATE) * boost)); }
  take(total: number, boost = 1) {
    const v = Math.max(0, Math.min(Purse.price(total, boost), Math.floor(this.left)));
    this.left -= v;
    return v;
  }
}

export interface Bests { chain: number; drift: number; oncoming: number; air: number; nearMiss: number; points: number }
export const noBests = (): Bests => ({ chain: 0, drift: 0, oncoming: 0, air: 0, nearMiss: 0, points: 0 });

export function record(b: Bests, r: Result) {
  if (!r.banked) return false;
  const beat = b.chain > 0 && r.total > b.chain;
  b.chain = Math.max(b.chain, r.total);
  b.points += r.total;
  for (const t of r.tricks) {
    if (t.skill === 'nearMiss') b.nearMiss += t.amount;
    else b[t.skill] = Math.max(b[t.skill], Math.round(t.amount * (t.skill === 'air' ? 100 : 1)) / (t.skill === 'air' ? 100 : 1));
  }
  return beat;
}

const RANKS: [number, string][] = [[0, 'Learner'], [2000, 'Cruiser'], [8000, 'Street regular'], [25000, 'Ace'], [75000, 'Campus legend']];
export const rank = (points: number) => [...RANKS].reverse().find(([n]) => points >= n)![1];
export const nextRank = (points: number) => RANKS.find(([n]) => points < n);
