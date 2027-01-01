
import type { V3 } from '../../core/physics.ts';
import { coreNear } from './climb/staircore-spec.ts';
import { draws } from './hero-parts-plan.ts';
import { levelOf, locate, type HeroLevel, type HeroSpec } from './hero-spec.ts';
import { climbed, joins, offStair, onward, type HeroStair } from './hero-stairs.ts';
import { behindStair } from './climb/stair-hold.ts';

export const NEAR = 5, GONE = 8;
const TAKEN = 0.12;
const OVER = 0.05;

export interface WalkParts {
  holds(n: number, at?: [number, number]): boolean;
  walk(levels: readonly number[], hurry?: boolean, on?: number, both?: number, stairs?: readonly HeroStair[], p?: V3): void;
  readonly winged?: boolean;
  bars?(l: HeroLevel, a: V3, b: V3, to: HeroLevel): boolean;
}

export class StairWalk {
  private spec: HeroSpec; private parts: WalkParts;
  private near = new Set<HeroStair>();
  private first: HeroStair | null = null;
  private stray: HeroLevel | null = null;
  private on: HeroLevel | null = null;
  private asked: HeroStair | null = null;
  private strayed = { x: 0, z: 0 };
  private ends = new Map<number, [number, number]>();

  constructor(spec: HeroSpec, parts: WalkParts) { this.spec = spec; this.parts = parts; }

  reset() { this.near.clear(); this.first = this.asked = this.stray = this.on = null; }

  update(l: HeroLevel, p: V3) {
    if (this.on !== l) {
      this.stray = this.asked = null;
      this.on = l;
    }
    if (this.stray && (Math.hypot(p.x - this.strayed.x, p.z - this.strayed.z) > GONE || this.behind(l, this.stray, p))) this.stray = null;
    const ways: { k: HeroStair; to: number; rank: number; taken: boolean; end: [number, number] }[] = [];
    for (const k of this.spec.stairs) {
      const [from, to] = k.at.level === l.level ? [k.at, k.to] : [k.to, k.at];
      if (from.level !== l.level) { this.near.delete(k); continue; }
      const d = offStair(this.spec, k, p.x, p.z), up = climbed(k, l.level, p.y);
      if ((k !== this.asked || this.parts.holds(to.level, to.at)) && (d > (this.near.has(k) ? GONE : NEAR) || up < -1.5 || up > Math.abs(to.y - from.y) + 1.5)) { this.near.delete(k); continue; }
      this.near.add(k);
      const taken = up > TAKEN && d < 1;
      ways.push({ k, to: to.level, taken, end: to.at, rank: d + Math.hypot(p.x - from.at[0], p.z - from.at[1]) * 0.2 - (taken ? 20 : 0) - (k === this.first ? 1 : 0) - (k === this.asked && !this.parts.holds(to.level, to.at) ? 30 : 0) });
    }
    ways.sort((a, b) => a.rank - b.rank);
    if (this.asked && !this.near.has(this.asked)) this.asked = null;
    if (this.asked && this.behind(l, levelOf(this.spec, this.asked.at.level === l.level ? this.asked.to.level : this.asked.at.level)!, p)) this.asked = null;
    this.first = ways[0]?.k ?? null;
    const levels = [...new Set(ways.map((w) => w.to))];
    if (this.asked) {
      const n = this.asked.at.level === l.level ? this.asked.to.level : this.asked.at.level;
      if (levels.includes(n) && !this.parts.holds(n)) { levels.splice(levels.indexOf(n), 1); levels.unshift(n); }
    }
    if (this.stray) { if (levels.includes(this.stray.level)) levels.splice(levels.indexOf(this.stray.level), 1); levels.unshift(this.stray.level); }
    if (this.parts.winged) {
      this.ends = new Map();
      if (this.stray) this.ends.set(this.stray.level, [this.strayed.x, this.strayed.z]);
      for (const w of ways) if (!this.ends.has(w.to)) this.ends.set(w.to, w.end);
      this.parts.walk(levels, !!ways[0]?.taken || !!this.stray || (!!this.asked && !this.parts.holds(levels[0], this.ends.get(levels[0]))), l.level, 1, ways.map((w) => w.k), p);
      return;
    }
    const core = coreNear(this.spec, l.level, [p.x, p.z]);
    for (const n of core) if (!levels.includes(n)) levels.push(n);
    this.parts.walk(levels, !!ways[0]?.taken || !!this.stray || (!!this.asked && !this.parts.holds(levels[0])) || core.some((n) => !this.parts.holds(n)), l.level, core.length > 1 ? 2 : 1);
  }

  open(to: HeroLevel, p?: V3) {
    if (!this.parts.winged) return this.parts.holds(to.level);
    return this.parts.holds(to.level, p ? [p.x, p.z] : this.ends.get(to.level));
  }

  ask(to: HeroLevel, p: V3) {
    if (!this.on) return;
    const l = this.on, k = this.spec.stairs.find((q) => joins(q, l.level, to.level) && offStair(this.spec, q, p.x, p.z) < GONE);
    if (this.behind(l, to, p)) return;
    if (k) this.stray = null;
    if (k) { this.asked = k; this.near.add(k); } else { this.stray = to; this.strayed = { x: p.x, z: p.z }; }
    this.update(l, p);
  }

  private ahead(l: HeroLevel, b: V3): HeroLevel {
    const { l: to, r } = locate(this.spec, b.x, b.y, b.z, l);
    if (to.y >= l.y || !r || b.y < r.y + r.h - OVER) return to;
    const joined = this.spec.stairs.some((k) => joins(k, l.level, to.level) && offStair(this.spec, k, b.x, b.z) < 0.5);
    return joined ? to : l;
  }

  behind(l: HeroLevel, to: HeroLevel, p: V3) { return behindStair(this.spec, l.level, to.level, to.y, l.y, p); }

  bars(l: HeroLevel, a: V3, b: V3) {
    if (this.parts.winged) {
      if (!this.open(l, a) || onward(this.spec, l.level, b)) return false;
      const to = this.ahead(l, b);
      if (this.parts.bars?.(l, a, b, to)) return true;
      for (const k of this.spec.stairs) {
        if (k.at.level !== l.level && k.to.level !== l.level) continue;
        const end = k.at.level === l.level ? k.to : k.at, far = levelOf(this.spec, end.level)!;
        if (this.parts.holds(far.level, end.at) || offStair(this.spec, k, b.x, b.z) > 0.5) continue;
        const up = climbed(k, l.level, b.y);
        if (up <= TAKEN || up > Math.abs(k.to.y - k.at.y) + 0.3 || up <= climbed(k, l.level, a.y) + 1e-3) continue;
        return !!this.parts.bars?.(l, a, { x: end.at[0], y: end.y, z: end.at[1] }, far);
      }
      return false;
    }
    if (!this.open(l) || onward(this.spec, l.level, b)) return false;
    const to = locate(this.spec, b.x, b.y, b.z, l).l;
    if (to !== l && !this.open(to) && !this.behind(l, to, b)) {
      const here = locate(this.spec, a.x, a.y, a.z, l).l;
      if (here !== to) { this.ask(to, a); return true; }
    }
    for (const k of this.spec.stairs) {
      if (k.at.level !== l.level && k.to.level !== l.level) continue;
      const far = levelOf(this.spec, k.at.level === l.level ? k.to.level : k.at.level)!;
      if (this.open(far) || !draws(this.spec, l, far) || offStair(this.spec, k, b.x, b.z) > 0.5) continue;
      const up = climbed(k, l.level, b.y);
      if (up <= TAKEN || up > Math.abs(k.to.y - k.at.y) + 0.3 || up <= climbed(k, l.level, a.y) + 1e-3 || this.behind(l, far, b)) continue;
      this.ask(far, a);
      return true;
    }
    return false;
  }
}
