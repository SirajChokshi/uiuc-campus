


import type { Ctx, Quality } from '../types.ts';
import { measureOn, type Footprint } from './walkin-budget-size.ts';

export { footprint, measureTree, Tally, type Footprint } from './walkin-budget-size.ts';

const MiB = 1 << 20;

export type Level = 'spare' | 'idle' | 'ahead' | 'near' | 'now';
export type Urgency = Level | number;
export type Size = number | (Partial<Footprint> & { bytes: number });
export type Key = string;
export type Evict = () => unknown;

export const RANK: Record<Level, number> = { spare: 0.1, idle: 0.3, ahead: 0.5, near: 0.8, now: 1 };
const rankOf = (u: Urgency) => (typeof u === 'number' ? (Number.isFinite(u) ? Math.min(1, Math.max(0, u)) : RANK.idle) : RANK[u] ?? RANK.idle);

export const CAPS: Record<Quality, { cap: number; burst: number }> = {
  low: { cap: 128 * MiB, burst: 96 * MiB },
  medium: { cap: 256 * MiB, burst: 192 * MiB },
  high: { cap: 448 * MiB, burst: 384 * MiB },
  ultra: { cap: 512 * MiB, burst: 512 * MiB },
};
const GAME: Record<Quality, [number, number, number, number]> = { low: [1800, 2300, 1200, 1600], medium: [2000, 2500, 1800, 2300], high: [2400, 3000, 2800, 3400], ultra: [2800, 3500, 4000, 4700] };

const FLOOR = 0.4;
const FULL = 0.9, EASED = 0.8;
const BURST_FOR = 20000, LOOK = 1000;

export interface Outer {
  pressure(): number;
  claim?(bytes: number, must: boolean): (() => void) | null;
}

interface Hold { key: Key; bytes: number; cpu: number; gpu: number; burst: number; until: number; loading: boolean; rank: number; at: number; evict: Evict | null; auto: boolean; end?: () => void }

const clean = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0);
const sizeOf = (s: Size) => {
  if (typeof s === 'number') { const n = clean(s); return { bytes: n, cpu: 0, gpu: n, burst: 0 }; }
  const cpu = clean(s?.cpu ?? 0), gpu = clean(s?.gpu ?? 0), bytes = clean(s?.bytes ?? 0) || cpu + gpu;
  return { bytes, cpu, gpu: cpu + gpu > 0 ? gpu : bytes, burst: clean((s?.peak ?? 0) - bytes) };
};
const share = (r: number) => (r < 0.2 ? 0.5 : r < 0.4 ? 0.8 : 1);

export interface Options { cap?: number; burst?: number; outer?: Outer; now?: () => number }

export class WalkBudget {
  readonly base: number;
  readonly burstCap: number;
  readonly counts = { admitted: 0, refused: 0, evicted: 0, freed: 0, errors: 0 };
  private holds = new Map<Key, Hold>();
  private outer: Outer | undefined;
  private clock: () => number;
  private strain = 0;
  private pressed = false;
  private full = false;
  private looked = -Infinity;
  private order = 0;
  private granted: { rank: number; bytes: number; at: number; end?: () => void } | null = null;

  constructor(quality: Quality, o: Options = {}) {
    const c = CAPS[quality] ?? CAPS.high;
    this.base = o.cap ?? c.cap; this.burstCap = o.burst ?? c.burst;
    this.outer = o.outer; this.clock = o.now ?? (() => performance.now());
  }

  follow(outer: Outer) { this.outer = outer; this.looked = -Infinity; }

  get cap() { return this.base * (1 - (1 - FLOOR) * this.strain); }

  private used() { let n = 0; for (const h of this.holds.values()) if (h.rank < 1) n += h.bytes; return n; }
  private bursting() {
    let n = 0; const t = this.clock();
    for (const h of this.holds.values()) if (h.burst) { if (t < h.until) n += h.burst; else this.calm(h); }
    return n;
  }
  private calm(h: Hold) { h.burst = 0; h.end?.(); h.end = undefined; }

  private look(force = false) {
    const t = this.clock();
    if (!force && t - this.looked < LOOK) return;
    this.looked = t;
    let p = 0;
    try { p = clean(this.outer?.pressure() ?? 0); } catch { this.counts.errors++; }
    this.strain = Math.min(1, p);
    this.pressed = this.strain > 0;
  }

  tight() {
    this.tick();
    let n = 0;
    for (const h of this.holds.values()) if (h.rank < 1 && (!h.evict || h.rank >= RANK.ahead)) n += h.bytes;
    const f = n / this.cap;
    if (f > FULL) this.full = true; else if (f < EASED) this.full = false;
    return this.pressed || this.full;
  }

  private victims(below: number) {
    return [...this.holds.values()].filter((h) => h.evict && h.rank < below && h.rank < 1).sort((a, b) => a.rank - b.rank || a.at - b.at);
  }

  private evict(h: Hold) {
    if (this.holds.get(h.key) !== h || !h.evict) return false;
    this.holds.delete(h.key);
    let ok = true;
    try { ok = h.evict() !== false; } catch (e) { this.counts.errors++; console.warn('[walkin] evicting failed', e); }
    if (!ok) { if (!this.holds.has(h.key)) this.holds.set(h.key, h); return false; }
    this.calm(h);
    this.counts.evicted++; this.counts.freed += h.bytes;
    return true;
  }

  room(urgency: Urgency = 'ahead') {
    const r = rankOf(urgency);
    if (r >= 1) return Infinity;
    this.look();
    if (this.pressed && r < RANK.near) return 0;
    let free = this.cap * share(r) - this.used();
    for (const h of this.victims(r)) free += h.bytes;
    return Math.max(0, free);
  }

  admit(bytes: Size, urgency: Urgency = 'ahead', key?: Key): boolean {
    this.unclaim();
    this.tick();
    const r = rankOf(urgency), s = sizeOf(bytes);
    if (r >= 1) {
      this.granted = { rank: r, bytes: s.bytes, at: this.clock(), end: this.claim(s, true) ?? undefined };
      this.counts.admitted++;
      return true;
    }
    const no = () => { this.counts.refused++; return false; };
    const near = r >= RANK.near;
    if (this.pressed && !near) return no();
    const mine = key === undefined ? undefined : this.holds.get(key), going = this.bursting() - (mine?.burst ?? 0);
    if (s.burst && going > 0 && going + s.burst > this.burstCap * (1 - 0.5 * this.strain)) return no();
    const limit = this.cap * share(r), used = this.used() - (mine && mine.rank < 1 ? mine.bytes : 0);
    if (used + s.bytes > limit) {
      const list = this.victims(r).filter((h) => h !== mine), can = list.reduce((n, h) => n + h.bytes, 0);
      const alone = near && !this.pressed && used - can <= 0;
      if (used - can + s.bytes > limit && !alone) return no();
      let left = used;
      for (const h of list) { if (left + s.bytes <= limit) break; if (this.evict(h)) left -= h.bytes; }
      if (left + s.bytes > limit && !(alone && left <= 0)) return no();
    }
    const end = this.claim(s, near);
    if (end === null && !near) return no();
    this.granted = { rank: r, bytes: s.bytes, at: this.clock(), end: end ?? undefined };
    this.counts.admitted++;
    return true;
  }

  private claim(s: { bytes: number; burst: number }, must: boolean) {
    if (!this.outer?.claim || !s.burst) return undefined;
    try { return this.outer.claim(s.bytes + s.burst, must); } catch { this.counts.errors++; return undefined; }
  }
  private unclaim() { this.granted?.end?.(); this.granted = null; }

  hold(key: Key, bytes: Size, evict: Evict | null, urgency?: Urgency) {
    const s = sizeOf(bytes), was = this.holds.get(key), now = this.clock();
    const g = this.granted && this.granted.bytes === s.bytes && now - this.granted.at < LOOK ? this.granted : null;
    if (g) this.granted = null;
    const rank = urgency !== undefined ? rankOf(urgency) : g ? g.rank : was && !was.auto ? was.rank : RANK.idle;
    const h: Hold = { key, ...s, until: now + BURST_FOR, loading: s.burst > 0, rank, at: was && was.rank === rank ? was.at : ++this.order, evict: evict ?? null, auto: false, end: g?.end };
    if (was) {
      if (h.loading && was.loading) { h.until = was.until; if (!h.end) { h.end = was.end; was.end = undefined; } }
      this.calm(was);
    }
    if (now >= h.until) h.burst = 0;
    if (!h.burst) this.calm(h);
    this.holds.set(key, h);
    this.trim();
  }

  drop(key: Key) {
    const h = this.holds.get(key);
    if (!h) return;
    this.calm(h); this.holds.delete(key);
  }

  has(key: Key) { return this.holds.has(key); }

  note(key: Key, bytes: Size, urgency: Urgency) {
    const was = this.holds.get(key);
    if (was && !was.auto) return;
    const s = sizeOf(bytes);
    const now = this.clock(), until = was?.loading ? was.until : now + BURST_FOR;
    this.holds.set(key, { key, ...s, burst: now < until ? s.burst : 0, until, loading: s.burst > 0, rank: rankOf(urgency), at: was?.at ?? ++this.order, evict: null, auto: true });
  }
  settled(key: Key) { const h = this.holds.get(key); if (h?.burst) this.calm(h); }
  forget(key: Key) { if (this.holds.get(key)?.auto) this.holds.delete(key); }

  private trim() {
    let used = this.used();
    const cap = this.cap;
    if (used <= cap) return;
    for (const h of this.victims(RANK.near)) { if (used <= cap) break; if (this.evict(h)) used -= h.bytes; }
  }

  tick() {
    const t = this.clock();
    if (this.granted && t - this.granted.at >= LOOK) this.unclaim();
    if (t - this.looked < LOOK) return;
    this.look(true);
    this.bursting();
    if (this.pressed) for (const h of this.victims(this.strain >= 1 ? RANK.near : RANK.ahead)) this.evict(h);
    this.trim();
  }

  shed(want: number, below: number, from = 0) {
    let got = 0;
    for (const h of this.victims(Math.min(below, RANK.near))) {
      if (got >= want) break;
      if (h.rank >= from && this.evict(h)) got += h.bytes;
    }
    return got;
  }

  held() {
    let cpu = 0, gpu = 0;
    for (const h of this.holds.values()) { cpu += h.cpu; gpu += h.gpu; }
    return { cpu, gpu };
  }

  stats() {
    const mb = (n: number) => Math.round(n / MiB);
    return {
      capMB: mb(this.cap), usedMB: mb(this.used()), burstMB: mb(this.bursting()), strain: +this.strain.toFixed(2), tight: this.tight(),
      ...this.counts, freedMB: mb(this.counts.freed),
      holds: [...this.holds.values()].map((h) => ({ key: h.key, mb: mb(h.bytes), rank: h.rank, pinned: !h.evict, ...(h.auto && { auto: true }) })),
    };
  }
}

function gauge(ctx: Ctx): Outer {
  const [cs, ch, gs, gh] = GAME[ctx.config?.quality] ?? GAME.high;
  const over = (n: number, soft: number, hard: number) => (n > soft * MiB ? Math.max(0.01, (n / MiB - soft) / (hard - soft)) : 0);
  const heaps: number[] = [];
  return {
    pressure() {
      heaps.push((performance as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? 0);
      if (heaps.length > 5) heaps.shift();
      const heap = Math.min(...heaps);
      const gpu = (ctx.renderer as { info?: { memory?: { total?: number } } } | undefined)?.info?.memory?.total ?? 0;
      return Math.max(over(heap, cs, ch), over(gpu, gs, gh));
    },
  };
}

const budgets = new WeakMap<object, WalkBudget>();

export function budgetFor(ctx: Ctx): WalkBudget {
  let b = budgets.get(ctx);
  if (b) return b;
  measureOn(ctx.renderer);
  budgets.set(ctx, (b = new WalkBudget(ctx.config?.quality ?? 'high', { outer: gauge(ctx) })));
  return b;
}
