import type { XZ } from '../../../../../core/data.ts';
import { dist, type Path } from '../../../graph.ts';
import type { Rng } from '../../../packs/jobs/roads.ts';
import { clamp, ease, hardness, mix, toward } from '../../../packs/jobs/rules.ts';
import { herded } from '../../../play-fix/chase/herded.ts';
import type { DriveStyle } from '../api.ts';
import type { Driver, PaceIn, PilotHint, Routes, Scene, Tactics } from '../contract.ts';
import { wheelOf, type Wheel } from './driver.ts';
import { plans } from './plan.ts';
import { planner, type Chart, type Fork } from './routes.ts';
import { KNOWN, TRICK_CALLS, Voice, type Trick } from './voice.ts';

export interface TacticsOpts {
  style: DriveStyle; level: number; tricks: number; routes: Routes; rng: Rng; chaser: () => XZ; home: XZ;
    scene?: Scene;
}

interface Manner { top: number; skill: number; nerve: number;   press: number; open: number; tricks: [Trick, number][] }
const MANNER: Record<DriveStyle, Manner> = {
  straight: { top: 1.06, skill: 0.75, nerve: 0.95, press: 6, open: 4.5, tricks: [['boost', 4], ['brake', 2.5], ['feint', 1.5], ['swerve', 1]] },
  twisty: { top: 0.95, skill: 0.85, nerve: 1.1, press: 6.5, open: 4, tricks: [['swerve', 4], ['feint', 3.5], ['brake', 1.5], ['boost', 0.7]] },
  direct: { top: 1, skill: 0.8, nerve: 1, press: 6, open: 4.5, tricks: [['boost', 2.5], ['brake', 2], ['feint', 2], ['swerve', 2]] },
};

export const topPace = ({ style, level, scale }: Pick<PaceIn, 'style' | 'level' | 'scale'>) => {
  const v = mix(18, 22, hardness(level)) * (MANNER[style]?.top ?? 1) * scale;
  return v > 24 ? Math.min(32, 24 + (v - 24) * 0.6) : v;
};

export function fleePace(p: PaceIn) {
  const { level, gap, pace } = p, k = hardness(level), top = topPace(p);
  const kept = clamp(pace - mix(5, 3.5, k), Math.min(top, mix(11, 13, k)), top);
  const near = mix(top, top * 0.95, ease((gap - 15) / 20));
  return mix(near, Math.min(near, kept), ease((gap - 40) / 50));
}

interface Act { kind: Trick; t: number;   warn: number; len: number; side: number; fork: Fork | null; way: Path | null; done: boolean; gap0: number; o0: number; bit: boolean; at: XZ | null; v0: number; from: Path | null }

export class Cunning implements Tactics {
  readonly skill: number;
    act: Act | null = null;
    log: { trick: Trick; good: boolean }[] = [];
  private o: TacticsOpts; private m: Manner; private k: number; private C: Chart | null;
  private tricks: number; private next: number; private rest = 0; private last: Trick | null = null;
  private pressure = 0; private open = 0; private cool = 0; private shown = 0; private spins = 0; private grace = 0;
  private recent = new Set<number>(); private blocks: XZ[] = []; private voice: Voice | null | undefined;
  private check = 0; private rattle = 0; private gloat = 0;

  constructor(o: TacticsOpts) {
    this.o = o; this.m = MANNER[o.style] ?? MANNER.direct; this.k = hardness(o.level); this.C = planner(o.routes);
    this.skill = clamp(this.m.skill + mix(-0.1, 0.12, this.k));
    this.tricks = Math.max(0, Math.floor(o.tricks || 0));
    this.next = mix(9, 6, this.k) + o.rng() * 3;
  }

  pace(p: PaceIn) { return fleePace(p); }

  private say(w: Wheel) {
    if (this.voice === undefined) { const sc = this.o.scene; this.voice = sc ? new Voice(sc, w.v) : null; }
    return this.voice;
  }

  private send(w: Wheel, path: Path | null, final = false) {
    const { lean, push, slam, signal, opening } = w;
    w.go(path, final ? { final: true } : undefined);
    w.chased = true; w.style = this.o.style; w.blocks = this.blocks; w.nerve = this.m.nerve;
    Object.assign(w, { lean, push, slam, signal, opening });
  }

  tick(dt: number, d: Driver, p: PaceIn): string | null {
    const w = wheelOf(d);
    this.rest -= dt;
    if (!w) return this.plain(d);
    w.since = 0;
    if (!w.chased) { w.chased = true; w.style = this.o.style; w.blocks = this.blocks; w.nerve = this.m.nerve; this.spins = w.spins; }
    if (w.spins !== this.spins) {
      this.spins = w.spins; this.end(w); this.open = 0; this.pressure = 0; this.grace = 5; this.next = Math.max(this.next, p.t + 6); this.shown = 0;
    }
    this.grace -= dt; this.cool -= dt; this.rattle -= dt; this.gloat -= dt;
    this.keepWay(w, dt);
    if (d.speed <= 5.01 && !w.ctx.services.vehicles?.current && w.ctx.services.vehicles) { this.end(w); return null; }

    const f = w.foe, behind = f ? w.ls - f.s : Infinity, sp = w.v.speed;
    const lull = (this.o.scene?.chase?.boost ?? 1) < 0.8;
    if (lull && this.act) { if (!this.act.done) this.tricks++; this.end(w); this.next = Math.max(this.next, p.t + 4); }
    if (lull) this.open = 0;
    const top = topPace(p);
    let want = d.speed;
    if (this.grace > 0 || p.t < 4) want = Math.max(want, top);
    else if (this.open <= 0 && f && behind > 0 && behind < 20) want = Math.max(want, Math.min(top * 1.08, f.v + 1));

    if (this.open > 0) {
      this.open -= dt;
      if (behind < -4 || p.gap > 40) this.open = 0;
      if (this.open <= 0) { this.open = 0; this.cool = mix(3, 6, this.k); this.pressure = 0; }
    } else if (!lull && !this.act && this.grace <= 0 && this.cool <= 0) {
      this.pressure = p.gap < 24 && behind > -2 ? this.pressure + dt : Math.max(0, this.pressure - dt * 0.5);
      const need = this.m.press * mix(0.7, 1.3, this.k) * mix(0.6, 1, clamp(p.integrity));
      if (this.pressure > need && w.line && w.line.clearAhead(w.ls, 80) > 55) this.opening(mix(1.2, 0.8, this.k));
    }
    w.opening = this.open;
    if (this.open > 0 && f) {
      const slot = behind - 2.6, cruise = Math.max(12, top * 0.85);
      const floor = Math.abs(f.o - w.lo) < 1.2 && f.v < sp + 1 ? top * 0.85 : top * 0.72;
      want = slot > 1.5 ? clamp(Math.min(cruise, f.v - clamp(slot * 0.4, 1.5, 3.5)), Math.max(11.5, floor), top) : clamp(Math.max(cruise * 0.95, f.v + slot * 0.5), 11.5, top);
    }

    let told: string | null = null;
    if (this.act) want = this.play(w, this.act, dt, want, p, top);
    else if (!lull && this.tricks > 0 && p.t > this.next && this.grace <= 0 && !w.recovering && sp > 9 && p.gap < 45 && this.open <= 0) {
      const a = this.pick(w, p);
      if (a) { this.act = a; this.tricks--; this.last = a.kind; this.next = p.t + mix(16, 11, this.k) + this.o.rng() * 4; told = this.tell(w, a); }
      else this.next = p.t + 1;
    }
    if (this.rattle > 0) want *= 0.9;
    else if (this.gloat > 0 && !this.act) want = Math.max(want, top * 1.1);
    this.shown = !this.shown || w.slam ? want : toward(this.shown, want, (want > this.shown ? 8 : lull ? 14 : 5) * dt);
    d.speed = this.shown;
    return told;
  }

  private opening(k = 1) { this.open = this.m.open * k; this.pressure = 0; }

  private plain(d: Driver) {
    if (!d.final && this.rest <= 0 && (d.state !== 'drive' || d.arrived || (d.routed && d.left < 120))) {
      this.rest = 3;
      const way = this.o.routes.escape(d.at, d.v.yaw, this.o.chaser(), this.o.style, 700, this.o.rng, { toward: this.o.home });
      if (way || d.state !== 'drive' || d.arrived) d.go(way);
    }
    return null;
  }

  private keepWay(w: Wheel, dt: number) {
    const o = this.o, C = this.C;
    if ((this.check -= dt) <= 0) {
      this.check = 1;
      const sp = w.path && C?.spanAt(w.path, w.s);
      if (sp) { this.recent.add(C!.net.legs[sp.leg].pair); if (this.recent.size > 30) this.recent.delete(this.recent.values().next().value!); }
      const f = w.foe;
      if (C && f && !w.final && !this.act && this.rest <= 0 && f.s - w.ls > 12 && f.s - w.ls < 60 && w.path) {
        this.rest = 5;
        const fork = C.forks(w.path, w.s + 15, w.s + (f.s - w.ls)).find((q) => q.side);
        const way = fork && C.branch(w.path, w.s, fork, o.chaser(), o.style, o.rng, { toward: o.home, avoid: this.blocks });
        if (way) this.send(w, way);
      }
    }
    if (w.final || this.rest > 0 || this.act?.way) return;
    if (w.state !== 'drive' || w.arrived || !w.routed || w.left < 160) {
      this.rest = 2;
      const from = o.chaser();
      let way = w.path && C && w.routed ? C.extend(w.path, w.s, from, o.style, 700, o.rng, { toward: o.home, avoid: this.blocks, recent: this.recent }) : null;
      way ??= o.routes.escape(w.at, w.v.yaw, from, o.style, 700, o.rng, { toward: o.home, avoid: this.blocks[this.blocks.length - 1] });
      if (way || w.state !== 'drive' || w.arrived) this.send(w, way);
    }
  }


  private pick(w: Wheel, p: PaceIn): Act | null {
    const opts = this.m.tricks.filter(([t]) => t !== this.last || this.m.tricks.length === 1).map(([t, n]) => ({ t, r: -Math.log(1 - this.o.rng() * 0.999) / n })).sort((a, b) => a.r - b.r);
    for (const { t } of opts) { const a = this.begin(w, t, p); if (a) return a; }
    return null;
  }

  force(t: Trick, d: Driver, p: PaceIn) {
    const w = wheelOf(d), a = w && this.begin(w, t, p);
    if (!a || !w) return false;
    this.act = a; this.last = t;
    if (this.tell(w, a)) this.say(w)?.announce(t);
    return true;
  }

  private fork(w: Wheel, lo: number, hi: number): { fork: Fork; way: Path } | null {
    const C = this.C;
    if (!C || !w.path || !plans.has(w.path) || herded(this.o.scene, w)) return null;
    const list = C.forks(w.path, w.s + lo, w.s + hi).filter((f) => f.side);
    for (const fork of list.slice(0, 2)) {
      const way = C.branch(w.path, w.s, fork, this.o.chaser(), this.o.style, this.o.rng, { toward: this.o.home, avoid: this.blocks, to: w.final ? w.goal ?? undefined : undefined });
      if (way && (!w.final || way.length < w.left + 180)) return { fork, way };
    }
    return null;
  }

  private begin(w: Wheel, kind: Trick, p: PaceIn): Act | null {
    const L = w.line, f = w.foe;
    if (!L || !f) return null;
    const sp = w.v.speed, behind = w.ls - f.s, i = L.i(w.ls + 15), run = L.clearAhead(w.ls, 150);
    if (behind < 3) return null;
    const warn = mix(1.1, 0.75, this.k);
    const a: Act = { kind, t: 0, warn, len: 0, side: 1, fork: null, way: null, done: false, gap0: p.gap, o0: f.o, bit: false, at: null, v0: sp, from: w.path };
    const lo = Math.max(28, sp * 1.8), hi = lo + 22;
    switch (kind) {
      case 'boost':
        if (run < 110 || p.gap > 35) return null;
        a.warn = 0.5; a.len = 4; return a;
      case 'brake':
        if (run < 70 || behind > 18 || behind < 6.5 || Math.abs(f.o - w.lo) > 1.8 || sp < 12) return null;
        a.len = 1.1; return a;
      case 'swerve': {
        const b = this.fork(w, lo, hi);
        if (!b) return null;
        Object.assign(a, b, { at: b.fork.at, side: b.fork.side, len: 8 });
        a.warn = Math.max(0.6, (b.fork.s - w.s) / sp - 1.2);
        return a;
      }
      case 'feint': {
        const b = this.fork(w, lo, hi);
        if (b) {
          Object.assign(a, b, { at: b.fork.at, side: -b.fork.side, len: 8 });
          a.warn = Math.max(0.8, (b.fork.s - w.s) / sp - 1.3);
          return a;
        }
        if (run < 80 || L.whi[i] - L.wlo[i] < 3.5 || behind > 30) return null;
        a.side = w.lo - L.wlo[i] > L.whi[i] - w.lo ? -1 : 1; a.warn = 1.3; a.len = 1.8; return a;
      }
      default: { const never: never = kind; return never; }
    }
  }

  private tell(w: Wheel, a: Act): string | null {
    const v = this.say(w);
    v?.taunt(a.kind, this.o.rng());
    if (a.kind === 'boost') v?.smoke(10);
    if (KNOWN.has(a.kind) || !v) return a.kind;
    v.announce(a.kind);
    return null;
  }

  private play(w: Wheel, a: Act, dt: number, want: number, p: PaceIn, top: number): number {
    a.t += dt;
    const f = w.foe, v = this.say(w), sp = w.v.speed;
    if (!a.done && (a.t > 5 || (a.at && (w.path !== a.from || herded(this.o.scene, w))))) { this.end(w); this.tricks++; this.next = p.t + 3; return want; }
    const toFork = a.at && w.path ? w.path.project(a.at, Math.max(0, w.s - 20), w.s + 150).s - w.s : 0;
    const go = a.done || (a.at ? toFork < Math.max(20, sp * 1.2) : a.t >= a.warn);
    if (go && !a.done) {
      a.done = true; a.warn = a.t; a.gap0 = p.gap; a.v0 = sp;
      if (a.way) { this.send(w, a.way, w.final); a.way = null; }
      if (a.kind !== 'boost') { v?.sound(a.kind === 'brake' ? 'screech' : 'tire_chirp', 0.6); v?.smoke(6); }
    }
    const t = a.t - a.warn;
    switch (a.kind) {
      case 'boost':
        w.push = 1.7;
        if (!go) return want;
        if (t > a.len || (w.line && w.line.clearAhead(w.ls, 40) < 25)) { this.judge(w, a, p.gap < a.gap0 + 18); return want; }
        return Math.min(33, top * mix(1.22, 1.3, this.k));
      case 'brake':
        if (!go) { w.slam = Math.floor(a.t * 8) % 2 === 0; return w.slam ? Math.max(0, sp - 1.5) : want; }
        if (f && w.ls - f.s < 5.5 && Math.abs(f.o - w.lo) < 1.6) a.bit = true;
        w.slam = t < a.len;
        if (t > a.len + 0.8) { this.judge(w, a, !a.bit); return want; }
        return w.slam ? Math.max(7, a.v0 * 0.5) : want;
      case 'swerve':
        w.signal = t < 2 || !go ? (a.side > 0 ? 'right' : 'left') : null;
        if (!go) return want;
        w.nerve = this.m.nerve * 1.12; w.push = 1.3;
        if (t > 4) { this.judge(w, a, p.gap < Math.max(28, a.gap0 + 10)); return want; }
        return want;
      case 'feint':
        if (!go) {
          w.signal = a.side > 0 ? 'right' : 'left'; w.lean = a.side * 4;
          if (f && (f.o - a.o0) * a.side > 1.6) a.bit = true;
          return want * 0.95;
        }
        w.signal = null;
        if (a.at) {
          w.lean = 0; w.nerve = this.m.nerve * 1.12; w.push = 1.3;
          if (t > 4) { this.judge(w, a, !a.bit && p.gap < Math.max(32, a.gap0 + 14)); return want; }
          return want;
        }
        w.lean = -a.side * 4; w.push = 1.4;
        if (t > a.len) { this.judge(w, a, !a.bit && p.gap < a.gap0 + 10); return want; }
        return top * 1.1;
      default: { const never: never = a.kind; return never; }
    }
  }

  private judge(w: Wheel, a: Act, good: boolean) {
    this.end(w);
    this.log.push({ trick: a.kind, good });
    const words: Record<Trick, [string, string]> = { boost: ['Kept up!', 'Shaken off'], swerve: ['Right on them!', 'They gained ground'], feint: ['Saw through it!', 'Fell for the fake'], brake: ['Dodged it!', 'Brake-checked'] };
    this.say(w)?.judged(a.kind, good, words[a.kind][good ? 0 : 1], good ? 'They’re rattled. Move in!' : TRICK_CALLS[a.kind][1]);
    if (good) { this.rattle = 3; this.opening(1.3); this.cool = 0; }
    else { this.grace = this.gloat = 3; this.pressure = 0; }
  }

  private end(w: Wheel) { this.act = null; w.clearLevers(); w.nerve = this.m.nerve; }

  pilot(bold: boolean): PilotHint | null {
    const a = this.act;
    if (!a) return null;
    if (a.kind === 'brake') return bold ? null : { keep: 22 };
    return bold && a.done ? { keep: 60 } : null;
  }


  evade(d: Driver, block: XZ): boolean {
    const w = wheelOf(d), C = this.C, o = this.o;
    if (!w || !C || !d.path || d.state !== 'drive') return false;
    const pr = d.path.project(block, d.s, d.s + 600);
    if (pr.d > 20) return true;
    const sp = Math.max(0, d.v.speed), ahead = pr.s - d.s;
    if (ahead < 18) return false;
    const avoid = [...this.blocks, block];
    let way: Path | null = null;
    const need = Math.max(8, (sp * sp - 100) / 16);
    if (w.final && w.goal) {
      const q = C.snapOn(d.path, d.s);
      way = C.onward(d.at, d.v.yaw, w.goal, o.style, { avoid, start: q });
      if (way && way.length > d.left * 2 + 400) way = null;
    } else {
      way = C.extend(d.path, d.s, o.chaser(), o.style, 650, o.rng, { toward: o.home, avoid, recent: this.recent });
      if (way && way.length < 150) way = null;
    }
    if (way) {
      let s = 5;
      while (s < ahead && d.path.project(way.sample(s).at, d.s, pr.s + 20).d < 4) s += 5;
      if (s < need) way = null;
    }
    if (!way && sp < 9 && this.skill > 0.8 && ahead > 25 && dist(o.chaser(), d.at) > 40) {
      const back = d.v.yaw + Math.PI;
      way = w.final && w.goal ? C.onward(d.at, back, w.goal, o.style, { avoid, uturn: 2000 }) : o.routes.escape(d.at, back, block, o.style, 600, o.rng, { toward: o.home, avoid: block });
    }
    if (!way || way.project(block).d < 18) return false;
    this.blocks.push(block);
    if (this.blocks.length > 3) this.blocks.shift();
    this.end(w);
    this.send(w, way, w.final);
    return true;
  }
}

export function tacticsFor(o: TacticsOpts): Tactics { return new Cunning(o); }
