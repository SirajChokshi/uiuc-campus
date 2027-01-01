import type { XZ } from '../../../../core/data.ts';
import { dist } from '../../graph.ts';
import type { Rng, Roads } from '../../packs/jobs/roads.ts';
import type { Advice, CallDef } from './api.ts';
import { Rounds, type Body, type Plan, type World } from './rounds.ts';

const toward = (a: XZ, b: XZ, d: number): XZ => { const l = dist(a, b); return l <= d ? [b[0], b[1]] : [a[0] + ((b[0] - a[0]) / l) * d, a[1] + ((b[1] - a[1]) / l) * d]; };

class Dot implements Body {
  p: XZ; yaw = 0; held = false; gone = false; fig = null;
  private goal?: () => XZ; private speed = 0; private arrive?: () => void;
  constructor(p: XZ) { this.p = [...p]; }
  get moving() { return !!this.goal; }
  play() {} act() {} face() {}
  walk(to: XZ | (() => XZ), speed: number, arrive?: () => void) { this.goal = typeof to === 'function' ? to : () => to; this.speed = Math.min(4.6, Math.max(0.8, speed)); this.arrive = arrive; }
  follow(path: readonly XZ[], speed: number, arrive?: () => void) { const go = (i: number): void => { if (i >= path.length) arrive?.(); else this.walk(path[i], speed, () => go(i + 1)); }; go(0); }
  stop() { this.goal = undefined; this.arrive = undefined; }
  board(done: () => void) { this.stop(); this.gone = true; done(); }
  dismiss() { this.stop(); this.gone = true; }
  tick(dt: number) {
    if (!this.goal) return;
    const g = this.goal();
    this.p = toward(this.p, g, this.speed * dt);
    if (dist(this.p, g) < 0.2) { const f = this.arrive; this.stop(); f?.(); }
  }
}

export interface Style {
  bold?: boolean;
    pace?: number;
    strain?: number;
    crashEvery?: number;
    drive?: (r: Rounds) => Advice | null;
  limit?: number;
}

export class Bench {
  r: Rounds; car: XZ; foot: XZ | null = null; time: number;
  said: string[] = []; told: string[] = []; paid = 0; marks = 0;
  outcome: { won: boolean; score: number; why?: string } | null = null;
  private dots: Dot[] = [];

  constructor(plan: Plan, roads: Roads, level: number, rng: Rng, defs: Record<string, CallDef>, from: XZ) {
    this.car = [...from]; this.time = plan.time;
    const b = this;
    const w: World = {
      sh: null, me: () => this.foot ?? this.car, car: () => this.car, yaw: () => 0, driving: () => !this.foot,
      get time() { return b.time; }, set time(t: number) { b.time = t; },
      unseen: () => true,
      body: (at) => { const d = new Dot(at); this.dots.push(d); return d; },
      alight() {}, prop() {}, sound() {}, pop() {},
      mark: () => { this.marks++; let on = true; return () => { if (on) { on = false; this.marks--; } }; },
      say: (who, t) => { this.said.push(`${who}: ${t}`); }, chat: (who, t) => { this.said.push(`${who}: ${t}`); return true; },
      tell: (t, n) => { this.told.push(n ? `${t} (${n})` : t); },
      award: (s) => { this.paid += s; },
      fail: (why) => { this.outcome = { won: false, score: 0, why }; },
      won: (score) => { this.outcome = { won: true, score }; },
    };
    this.r = new Rounds(w, plan, roads, level, rng, defs);
    this.r.start();
  }

  step(dt: number, speed = 0, strain = 0) {
    this.time -= dt;
    for (const d of this.dots) if (!d.gone) d.tick(dt);
    this.r.feel.speed = speed; this.r.feel.strain = strain;
    this.r.tick(dt);
    if (!this.outcome && this.time <= 0) { this.outcome = { won: false, score: 0, why: 'timeout' }; this.r.stop(); }
  }

  play(o: Style = {}) {
    const r = this.r, dt = 0.1, pace = o.pace ?? 11;
    r.bold = !!o.bold; r.refresh();
    let drove = 0, pressed = 0;
    while (!this.outcome && r.t < (o.limit ?? 1500)) {
      r.piloted = !o.drive;
      const a: Advice & { press?: boolean } = o.drive?.(r) ?? r.advise();
      if (a.press && r.t - pressed > 1) { pressed = r.t; r.act()?.run(); }
      let speed = 0;
      if (a.walk) { this.foot ??= [...this.car]; this.foot = toward(this.foot, a.walk, 5 * dt); }
      else if (a.wait) {   }
      else if (this.foot) { this.foot = toward(this.foot, this.car, 5 * dt); if (dist(this.foot, this.car) < 3) this.foot = null; }
      else if (a.to && dist(this.car, a.to) > 2) {
        speed = Math.min(pace, a.cruise ?? 99);
        this.car = toward(this.car, a.to, (speed / 1.3) * dt);
        if (o.crashEvery && (drove += dt) > o.crashEvery) { drove = 0; r.crash(9); }
      }
      this.step(dt, speed, speed ? o.strain ?? 0.3 : 0);
    }
    return this.outcome ?? { won: false, score: 0, why: 'stuck' };
  }
}
