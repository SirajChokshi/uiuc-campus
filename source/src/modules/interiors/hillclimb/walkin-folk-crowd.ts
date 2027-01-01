
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { economize } from '../../characters/crowds/thrift.ts';
import { DETAIL } from '../../indoorlife/audience.ts';
import type { Figure, HeroCrowd, Lively } from '../hero-crowd.ts';
import type { HeroLevel, HeroSpec } from '../hero-spec.ts';
import { due, isNight } from '../int-interiors/after-dark.ts';
import type { HallAudience } from '../int-interiors/hall-audience.ts';
import { standingAt, swap } from './walkin-folk-stand.ts';

export interface Turn { at: V3; place(): void;   rank: number }

interface One extends Figure { f: Floor; at: V3; d: number }
interface Floor { l: HeroLevel; all: One[]; on: One[]; away: One[]; quota: number }
type Crowd = { ctx: HeroCrowd['ctx']; floors: HeroCrowd['floors']; last: HeroCrowd['last']; fresh: HeroCrowd['fresh']; busy: HeroCrowd['busy']; lively: HeroCrowd['lively']; roster: HeroCrowd['roster']; } & {
  come(f: Floor, o: One): void; spawn(o: One): void; go(f: Floor, o: One): void; tell(l: HeroLevel, fresh: boolean): void; mark(me: V3): void;
  arrive(): void; open: HeroCrowd['open']; settle(l: HeroLevel): void; reset(): void; keep: HeroCrowd['keep']; regroup: HeroCrowd['regroup'];
};
type Schedule = { night: boolean };

export function seenFrom(s: HeroSpec, l: HeroLevel) {
  const i = s.levels.indexOf(l);
  return (q: HeroLevel) => q === l || (l.sees ? l.sees.includes(q.level) : Math.abs(s.levels.indexOf(q) - i) <= 1 && (q.sealed === l.sealed || !q.sealed || s.stairs.some((k) => (k.at.level === q.level && k.to.level === l.level) || (k.at.level === l.level && k.to.level === q.level))));
}

export interface Hands {
  placing(fn: () => void): void;
}

export class EarlyCrowd {
  private c: Crowd;
  private spec: HeroSpec;
  private ctx: Ctx;
  private hands: Hands;
  readonly closers: Map<number, () => void>;
  private waiting = new Map<One, () => void>();
  private level: HeroLevel | null = null;
  private night = false;

  constructor(ctx: Ctx, crowd: HeroCrowd, spec: HeroSpec, hands: Hands, closers = new Map<number, () => void>()) { this.closers = closers; this.ctx = ctx; this.c = crowd as unknown as Crowd; this.spec = spec; this.hands = hands; }

  get count() { let n = 0; for (const f of (this.c.floors as unknown as Map<number, Floor>).values()) n += f.on.length; return n; }
  get figures(): Figure[] { return [...(this.c.floors as unknown as Map<number, Floor>).values()].flatMap((f) => f.on); }
  get lively() { return this.c.lively as Lively | null; }
  private get schedule() { return this.c.roster as unknown as Schedule | null; }
  get stale() { return !!this.schedule && isNight(this.ctx.services.env) !== this.night; }

  private choose(at: V3, fn: () => void): Turn[] {
    const c = this.c, turns: Turn[] = [];
    const undo = [swap(c, 'come', (f: Floor, o: One) => {
      const mark = () => { this.waiting.delete(o); };
      this.waiting.set(o, mark); o.off = mark; f.on.push(o);
      turns.push({ at: { x: o.at.x, y: o.p.y, z: o.at.z }, rank: 0, place: () => this.place(o) });
    }), swap(c, 'tell', () => {})];
    try { standingAt(c, at, fn); } finally { for (const u of undo) u(); }
    return turns;
  }
  private place(o: One) {
    if (!this.waiting.has(o) || o.off !== this.waiting.get(o)) { this.waiting.delete(o); return; }
    this.waiting.delete(o);
    if (this.c.keep && !this.c.keep(o.p)) { this.c.go(o.f, o); return; }
    this.hands.placing(() => this.c.spawn(o));
  }

  open(l: HeroLevel, at: V3): Turn[] {
    const c = this.c, sees = seenFrom(this.spec, l);
    this.level = l; this.night = isNight(this.ctx.services.env);
    return this.choose(at, () => {
      c.arrive();
      c.regroup(l, false);
      for (const q of this.spec.levels) if (sees(q)) this.closers.set(q.level, c.open(q, l, sees));
      c.settle(l);
    });
  }
  again(at: V3): Turn[] {
    const l = this.level;
    if (!l) return [];
    this.night = isNight(this.ctx.services.env);
    return this.choose(at, () => {
      this.c.arrive();
      this.c.regroup(l, false);
      for (const f of (this.c.floors as unknown as Map<number, Floor>).values()) for (const o of [...f.on]) if (!due(o.p.when, this.night)) this.c.go(f, o);
      this.c.settle(l);
    });
  }

  follow(at: V3): Turn[] {
    const l = this.level;
    return l ? this.choose(at, () => this.c.regroup(l)) : [];
  }

  finish() { for (const o of [...this.waiting.keys()]) this.place(o); }

  handOver(me: V3) {
    const c = this.c;
    c.mark(me); c.fresh = false;
    const undo = swap(c, 'arrive', () => {});
    return () => { undo(); c.fresh = false; c.mark(me); };
  }
  takeBack(l: HeroLevel) {
    const kept = [...this.closers];
    this.closers.clear();
    this.level = l; this.night = this.schedule?.night ?? isNight(this.ctx.services.env);
    const undo = swap(this.c, 'reset', () => {});
    return () => { undo(); for (const [k, f] of kept) this.closers.set(k, f); };
  }

  clear() {
    for (const f of this.closers.values()) f();
    this.closers.clear(); this.waiting.clear();
    this.c.reset();
  }
}

interface Sitter { at: [number, number]; y: number; off: (() => void) | null }
type Rows = { done: () => void };
type Hall = { ctx: HallAudience['ctx']; last: HallAudience['last']; fresh: HallAudience['fresh']; night: HallAudience['night']; hour: HallAudience['hour']; rows: HallAudience['rows']; open: HallAudience['open']; on: HallAudience['on'] } & {
  come(s: Sitter): void; drop(s: Sitter): void; choose(now: boolean): void; arrive(): void; settle(l: HeroLevel, seen: (q: HeroLevel) => boolean): void; reset(): void;
};

const marks = new WeakSet<() => void>();
const hooked = new WeakSet<Hall>();
function hook(h: Hall) {
  if (hooked.has(h)) return;
  hooked.add(h);
  const drop = h.drop.bind(h);
  h.drop = (s) => {
    if (s.off && marks.has(s.off)) { s.off(); s.off = null; (h.on as unknown as Set<Sitter>).delete(s); return; }
    drop(s);
  };
}

export class EarlyHall {
  private h: Hall; private ctx: Ctx; private spec: HeroSpec; private hands: Hands;
  private waiting = new Map<Sitter, () => void>();
  private thrift = false;

  constructor(ctx: Ctx, hall: HallAudience, spec: HeroSpec, hands: Hands) {
    this.ctx = ctx; this.h = hall as unknown as Hall; this.spec = spec; this.hands = hands;
    hook(this.h);
  }
  private get rows() { return this.h.rows as unknown as Rows | null; }
  get count() { return this.h.on.size; }
  get stale() { return this.h.open.size > 0 && isNight(this.ctx.services.env) !== this.h.night; }

  private choose(at: V3, fn: () => void): Turn[] {
    const h = this.h, come = h.come.bind(h), turns: Turn[] = [];
    const undo = swap(h, 'come', (s: Sitter) => {
      if (s.off) return;
      const mark = () => { this.waiting.delete(s); };
      marks.add(mark);
      this.waiting.set(s, mark); s.off = mark;
      (h.on as unknown as Set<Sitter>).add(s);
      turns.push({ at: { x: s.at[0], y: s.y, z: s.at[1] }, rank: 1, place: () => this.place(s, come) });
    });
    this.come = come;
    try { standingAt(h, at, fn); } finally { undo(); }
    return turns;
  }
  private come: ((s: Sitter) => void) | null = null;
  private place(s: Sitter, come: (s: Sitter) => void) {
    if (!this.waiting.has(s) || s.off !== this.waiting.get(s)) { this.waiting.delete(s); return; }
    this.waiting.delete(s); s.off = null;
    (this.h.on as unknown as Set<Sitter>).delete(s);
    this.hands.placing(() => come(s));
    if (!this.inside) this.ease(false); else this.thrift = !!this.rows;
  }
  private inside = false;
  private ease(on: boolean) {
    const r = this.rows;
    if (!r) { this.thrift = false; return; }
    if (on) { if (!this.thrift) { r.done = economize(DETAIL); this.thrift = true; } }
    else { r.done(); r.done = () => {}; this.thrift = false; }
  }

  open(l: HeroLevel, at: V3) { this.inside = false; return this.choose(at, () => { this.h.arrive(); this.h.settle(l, seenFrom(this.spec, l)); }); }
  again(at: V3) { return this.choose(at, () => this.h.choose(true)); }
  follow(l: HeroLevel, at: V3) { return this.choose(at, () => this.h.settle(l, seenFrom(this.spec, l))); }
  finish() { if (this.come) for (const s of [...this.waiting.keys()]) this.place(s, this.come); }

  handOver(me: V3) {
    const h = this.h;
    this.inside = true; this.ease(true);
    h.last = { x: me.x, y: me.y, z: me.z }; h.fresh = false; h.hour = this.ctx.services.env?.time ?? 12;
    return swap(h, 'arrive', () => {});
  }
  takeBack() { this.inside = false; this.ease(false); return swap(this.h, 'reset', () => {}); }
  clear() { this.h.reset(); this.waiting.clear(); this.thrift = false; }
}
