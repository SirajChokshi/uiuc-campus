import type { XZ } from '../../../../core/data.ts';
import { dist, type Path } from '../../graph.ts';
import type { Hint, Run, Runner } from './contract.ts';
import { BLOCK, brakeFor, clamp, givesUp } from './rules.ts';

export const COOL = '#4fc3ff';

export function offTrail(from: XZ, route: Path, upto: number, p: XZ) {
  const b = route.sample(0).at, dx = b[0] - from[0], dz = b[1] - from[1];
  const k = clamp(((p[0] - from[0]) * dx + (p[1] - from[1]) * dz) / (dx * dx + dz * dz || 1));
  return Math.min(Math.hypot(p[0] - from[0] - dx * k, p[1] - from[1] - dz * k), route.project(p, 0, upto).d);
}

export function forkOn(via: Path, route: Path, upto: number) {
  const from = via.sample(0).at;
  for (let s = 10; s < via.length; s += 5) if (offTrail(from, route, upto, via.sample(s).at) > 12) return s;
  return via.length / 2;
}

export function onVia(via: Path, route: Path, upto: number, fork: number, me: XZ) {
  const on = via.project(me);
  return on.d < 30 && on.s > fork + 30 && offTrail(via.sample(0).at, route, upto, me) > 35;
}

export interface AmbushOpts {
    via?: Path;
  label?: string;
    committed?(): void;
    waiting?(): void;
    missed?(): void;
}

export class Ambush {
  state: 'open' | 'going' | 'waiting' | 'done' | 'missed' = 'open';
  readonly at: XZ;
  private run: Run; private r: Runner; private o: AmbushOpts;
  private route: Path; private s: number;
  private offs: (() => void)[] = [];
  private check = 0; private held = 0; private stalled = 0; private waited = 0; private mark = 0;
  private first: Path; private half: number; private fork = 0; private unturn: (() => void) | null = null; private sent = '';

  constructor(run: Run, r: Runner, at: XZ, o: AmbushOpts = {}) {
    this.run = run; this.r = r; this.at = at; this.o = o;
    this.route = r.path!; this.s = this.route.project(at).s;
    this.offs.push(run.mark(at, { label: o.label ?? 'Cut them off here', color: COOL, icon: 'shield', ring: 5 }));
    this.first = this.route; this.half = this.s * 0.5;
    if (o.via) {
      this.fork = forkOn(o.via, this.route, this.half);
      this.offs.push(run.trail(o.via, COOL));
      if (o.via.length - this.fork > 80) {
        const off = run.mark(o.via.sample(this.fork + 25).at, { label: 'Shortcut', color: COOL, icon: 'dash', mapOnly: true });
        this.unturn = off; this.offs.push(off);
      }
    }
  }

  get live() { return this.state === 'open' || this.state === 'going' || this.state === 'waiting'; }
  get togo() { return this.s - this.r.s; }

  pace(base = 13) {
    if (this.state === 'waiting') return 14;
    if (this.state !== 'going' || !this.o.via) return null;
    const via = this.o.via, left = via.length - via.project(this.run.me).s;
    const eta = left / 14 + 6;
    return clamp(this.togo / eta, base * 0.7, base * 1.3);
  }

  commit() {
    if (this.state !== 'open') return;
    this.state = 'going'; this.unturn?.(); this.unturn = null;
    this.o.committed?.();
  }

  private won() { this.close('done'); this.r.stop('block'); }

  tick(dt: number) {
    if (!this.live) return;
    const { r, run } = this;
    if (!r.chasing) { this.close('missed'); return; }
    const holding = this.state === 'waiting' && dist(run.me, this.at) < BLOCK.radius * 2.5;
    if (r.path !== this.route) {
      const q = r.path?.project(this.at);
      if (!r.path || !q || q.d > 12) { if (holding) this.won(); else this.miss(); return; }
      this.route = r.path; this.s = q.s; this.mark = r.s;
    }
    if (holding) {
      if (r.s > this.mark + 4 || this.togo < 40) { this.mark = r.s; this.stalled = 0; }
      else if ((this.stalled += dt) > 5) { this.won(); return; }
      if ((this.waited += dt) > 9 && this.togo < 160) { this.won(); return; }
    }
    const me = run.me, far = dist(me, this.at);
    if (this.state !== 'waiting') {
      if (far < BLOCK.radius && this.togo > BLOCK.lead && run.driving) {
        this.commit();
        this.state = 'waiting'; this.mark = r.s; this.stalled = 0; this.waited = 0;
        run.s.eco.cue('checkpoint', 0.6);
        this.sent = run.s?.step?.text ?? '';
        this.o.waiting?.();
        return;
      }
      if (this.togo < 15) { this.miss(); return; }
      if (this.state === 'open' && this.o.via && (this.check -= dt) <= 0) {
        this.check = 0.5;
        if (onVia(this.o.via, this.first, this.half, this.fork, me)) this.commit();
      }
      return;
    }
    if (far > BLOCK.radius * 2.5) { this.state = 'going'; r.cap = Infinity; this.held = 0; if (this.sent) run.goal(this.sent, this.at); return; }
    const q = this.route.project(me, Math.max(0, r.s - 10), this.s + 60), ahead = q.s - r.s;
    if (ahead < -6) { this.miss(); return; }
    r.cap = brakeFor(ahead);
    const mine = run.s.car?.speed ?? 0;
    this.held = run.driving && givesUp(ahead, q.d, r.v.speed, mine) ? this.held + dt : 0;
    if (this.held > 0.6) this.won();
  }

  hint(): Hint | null {
    if (!this.live) return null;
    return this.state === 'waiting' ? { wait: true } : { to: this.at, stop: true, via: this.o.via };
  }

  close(how: 'done' | 'missed' = 'missed') {
    if (!this.live) return;
    this.state = how; this.r.cap = Infinity;
    for (const f of this.offs.splice(0)) f();
  }
  private miss() { this.close('missed'); this.o.missed?.(); }
}
