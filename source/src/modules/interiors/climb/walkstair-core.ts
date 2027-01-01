
import { edgeDist, inPoly } from '../geom.ts';
import type { HeroSpec } from '../hero-spec.ts';
import { isCapDoor } from './staircore-cap.ts';
import { coreDoor, coresOf, type StairCore } from './staircore-spec.ts';
import { pairOf } from './walkstair-ahead.ts';
import { stairGap, type WalkStair } from './walkstair-spec.ts';

type P = { x: number; y: number; z: number };
const IN = 5, OUT = 9;
const AT = 0.4, LEFT = 0.6;
const MID = 0.3;
const TURN = 0.35;
const JUMP = 1.5;

const off = (c: StairCore, p: P) => (inPoly(c.outline, p.x, p.z) ? 0 : edgeDist(c.outline, p.x, p.z));

export interface CoreFloors {
  first: WalkStair;
  next?: WalkStair;
  doors: WalkStair[];
  gap(w: WalkStair): number;
}

export class Climb {
  dir: 1 | -1 = 1;
  private y = NaN;
  private last = NaN;
  private core: StairCore | null = null;
  private at: WalkStair | null = null;
  private first: WalkStair | null = null;

  follow(y: number) {
    if (!Number.isFinite(this.last) || Math.abs(y - this.last) > JUMP) { this.y = this.last = y; return; }
    this.last = y;
    if ((y - this.y) * this.dir > 0) this.y = y;
    else if (Math.abs(y - this.y) > TURN) { this.dir = this.dir > 0 ? -1 : 1; this.y = y; }
  }

  reset() { this.dir = 1; this.y = this.last = NaN; this.core = this.at = this.first = null; }

  floors(spec: HeroSpec, list: readonly WalkStair[], p: P, on: WalkStair | null = null): CoreFloors | null {
    this.follow(p.y);
    const core = coresOf(spec).map((c) => ({ c, d: off(c, p) })).filter(({ c, d }) => d < (c === this.core ? OUT : IN) && p.y > c.lo - (c === this.core ? 6 : 1) && p.y < c.hi + (c === this.core ? 5 : 0))
      .sort((a, b) => a.d - b.d)[0];
    const doors: WalkStair[] = [];
    if (core) for (const w of list) if (coreDoor(w.hop)?.core === core.c && !doors.some((q) => q.hop.to.level === w.hop.to.level)) doors.push(w);
    if (!core || !doors.length) { this.core = null; return null; }
    doors.sort((a, b) => a.y - b.y);
    for (const w of list) {
      if (w.level || !core.c.levels.includes(w.hop.at.level) || doors.some((q) => q.hop.to.level === w.hop.to.level)) continue;
      if (off(core.c, { x: w.hop.at.at[0], y: 0, z: w.hop.at.at[1] }) > 1.5) continue;
      if (w.up && w.hop.at.y >= doors[doors.length - 1].y - AT) doors.push(w);
      else if (!w.up && w.hop.at.y <= doors[0].y + AT) doors.unshift(w);
    }
    const gap = (w: WalkStair) => (w === on ? 0 : core.d + Math.abs(w.hop.at.y - p.y) * 1.5);
    if (on) {
      if (!doors.includes(on)) { this.core = this.at = null; return null; }
      this.core = core.c; this.at = this.first = on;
      const i = doors.indexOf(on);
      return { first: on, next: pairOf(on, list) ?? doors[i - 1] ?? doors[i + 1], doors, gap };
    }
    const nearest = Math.min(...doors.map(gap));
    const held = core.c === this.core ? 1 : 0;
    const cap = list.some((w) => isCapDoor(w.hop) && !doors.some((q) => q.hop.to.level === w.hop.to.level) && Math.abs(w.y - p.y) < LEFT && stairGap(w, p) < nearest && stairGap(w, p) < 8);
    if (cap || list.some((w) => !coreDoor(w.hop) && !doors.includes(w) && stairGap(w, p) + 1 + held < nearest && stairGap(w, p) < 4 - held)) { this.core = this.at = null; return null; }
    this.core = core.c;
    if (doors.length === 1) return { first: doors[0], next: pairOf(doors[0], list), doors, gap };
    const at = doors.findIndex((w) => Math.abs(w.hop.at.y - p.y) < (w === this.at ? LEFT : AT));
    this.at = doors[at] ?? null;
    if (at >= 0) this.first = doors[at];
    if (at >= 0) return { first: doors[at], next: pairOf(doors[at], list) ?? doors[at + this.dir] ?? doors[at - this.dir], doors, gap };
    const up = doors.findIndex((w) => w.hop.at.y > p.y);
    if (up === 0) return { first: doors[0], next: doors[1], doors, gap };
    if (up < 0) return { first: doors[doors.length - 1], next: doors[doors.length - 2], doors, gap };
    const a = doors[up - 1], b = doors[up], lower = p.y - a.hop.at.y < b.hop.at.y - p.y + (this.first === a ? MID : this.first === b ? -MID : 0);
    this.first = lower ? a : b;
    return { first: lower ? a : b, next: lower ? b : a, doors, gap };
  }
}
