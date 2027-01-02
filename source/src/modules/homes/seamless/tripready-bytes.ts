

import { signedOut, waitingPlayer } from '../../../core/signin.ts';
import { ANY, filesOf, missing, nextRun, onTripHint, shelfNow, type Shelf, type TripHint } from '../../../core/seamless/tripready-stash.ts';
import { slimShelf } from '../../../core/seamless/tripslim.ts';
import type { Ctx, Quality } from '../../../core/types.ts';
import { covered } from '../../../core/warmup.ts';
import { awaited, fetchedAhead } from '../homes-entry/awaited.ts';
import { homeRanks, type OrderedHome } from '../homes-entry/home-order.ts';
import { nextStock } from '../homes-entry/stock-order.ts';
import { Headings, YieldBudget } from '../homes-entry/stock-yield.ts';

const MB = 1e6;

export const STOCK = {
  after: 3,
  run: 2 * MB, lanes: 3, hurried: 6 * MB, hurriedLanes: 6,
  share: 0.7,
  restMost: 4000,
  quiet: 3,
  patience: 3000,
  busy: 6,
  most: 10000,
  crowded: 800,
  slow: 1.5 * MB,
  daily: 120 * MB,
  spare: 1000 * MB,
  hint: 20000,
  look: 500, retry: 30000,
};

const ALL: Record<Quality, boolean> = { low: false, medium: false, high: true, ultra: true };

export interface Link { saveData?: boolean; effectiveType?: string; type?: string }

export function allowance(c: Link | undefined, mobile: boolean, q: Quality): 'none' | 'own' | 'all' {
  if (q === 'low' || mobile || c?.saveData || c?.type === 'cellular' || /2g/.test(c?.effectiveType ?? '')) return 'none';
  return ALL[q] && c?.effectiveType !== '3g' ? 'all' : 'own';
}

export class Ledger {
  private store: Pick<Storage, 'getItem' | 'setItem'> | null;
  private day: () => string;
  private mine = { day: '', bytes: 0 };
  static KEY = 'commons-campus.home-bytes';
  constructor(store: Pick<Storage, 'getItem' | 'setItem'> | null, day = () => new Date().toISOString().slice(0, 10)) { this.store = store; this.day = day; }
  get spent() {
    const day = this.day();
    try { const v = JSON.parse(this.store?.getItem(Ledger.KEY) ?? 'null'); if (v?.day === day && v.bytes > 0) return Math.max(v.bytes, this.mine.day === day ? this.mine.bytes : 0); } catch {   }
    return this.mine.day === day ? this.mine.bytes : 0;
  }
  add(bytes: number) {
    this.mine = { day: this.day(), bytes: this.spent + bytes };
    try { this.store?.setItem(Ledger.KEY, JSON.stringify(this.mine)); } catch {   }
  }
}

export interface Stocked {
  id: string;
  path: string;
  extra: string[];
  taken(): boolean;
  awaited?(): boolean;
  away(): number;
  toward?(): boolean;
  fetched?(): boolean;
  ranks?(g: unknown): ReadonlyMap<string, number>;
}

export interface StockHost {
  shelf: Shelf;
  assets: { fetch(path: string): Promise<Response> };
  homes: Stocked[];
  last(): string | null;
  held(): boolean;
  calm(): boolean;
  may: 'none' | 'own' | 'all';
  ledger: Ledger;
  now(): number;
  sleep(ms: number): Promise<void>;
  free(): Promise<number>;
}

interface Entry { h: Stocked; files?: string[]; ranks?: ReadonlyMap<string, number>; tried: Set<string>; done: boolean; fails: number; again: number }

export class HomeStock {
  readonly stats = { bytes: 0, downloads: 0, rate: 0, own: '', now: '', at: {} as Record<string, number>, off: '' };
  private host: StockHost;
  private list: Entry[];
  private since: number;
  private until = -Infinity;
  private picked: string | null = null;
  private browsing = -Infinity;
  private waited = -1;
  private held = false;
  private probed = false;
  private wake: (() => void) | null = null;
  private running = false;
  private budget = new YieldBudget();

  constructor(host: StockHost) {
    this.host = host; this.since = host.now();
    this.list = host.homes.map((h) => ({ h, tried: new Set(), done: false, fails: 0, again: 0 }));
  }

  get own() { const l = this.host.last(); return (this.list.find((e) => e.h.id === l) ?? this.list[0])?.h.id ?? ''; }

  hint(to: TripHint) {
    if (this.host.may === 'none') return;
    if (!this.hurried) this.picked = null;
    this.until = this.host.now() + STOCK.hint; this.held = this.host.held();
    if (to === ANY) this.browsing = this.until;
    else if (typeof to === 'string' && this.list.some((e) => e.h.id === to)) this.picked = to;
    this.wake?.();
    void this.run();
  }

  begin() { this.since = this.host.now(); void this.run(); }

  stored(id: string) {
    const e = this.list.find((q) => q.h.id === id);
    if (!e?.files) return null;
    const all = e.files.reduce((n, f) => n + this.host.shelf.size(f), 0);
    return all ? 1 - missing(this.host.shelf, e.files) / all : 1;
  }

  private get hurried() { return this.host.now() < this.until; }
  private get slow() { return this.stats.rate > 0 && this.stats.rate < STOCK.slow; }

  next(): Entry | undefined {
    const H = this.host, now = H.now(), own = this.own, fast = this.hurried;
    const others = H.may === 'all' && now < this.browsing && !this.slow && H.shelf.recent <= STOCK.crowded;
    const rank = (e: Entry) => (fast && e.h.id === this.picked ? -2 : e.h.id === own ? -1 : e.h.away());
    let best: Entry | undefined, low = Infinity;
    for (const e of this.list) {
      if (e.done || now < e.again || e.h.taken()) continue;
      const r = rank(e);
      if (r >= 0 && !others) continue;
      if (r < low) { low = r; best = e; }
    }
    return best;
  }

  private rest(ms: number) {
    return new Promise<void>((ok) => {
      const end = () => { if (this.wake === end) this.wake = null; ok(); };
      this.wake = end;
      void this.host.sleep(ms).then(end);
    });
  }

  private clear(e: Entry) {
    const H = this.host, busy = H.shelf.busy, now = H.now();
    if (this.list.some((o) => o !== e && o.h.awaited?.())) { this.waited = -1; this.budget.may(false, now); return false; }
    const toward = !e.h.toward?.() && this.list.some((o) => o !== e && !o.h.taken() && !o.done && !!o.h.toward?.() && !o.h.fetched?.());
    if (this.budget.may(toward, now)) { if (this.waited < 0) this.waited = now; return false; }
    if (busy <= STOCK.quiet && H.calm()) return true;
    if (this.waited < 0) this.waited = now;
    const long = now - this.waited;
    if (busy <= STOCK.quiet && long >= STOCK.patience * 2) return true;
    return e.h.id === this.own && ((busy <= STOCK.busy && long >= STOCK.patience) || long >= STOCK.most);
  }

  async run() {
    const H = this.host;
    if (this.running || this.stats.off) return;
    if (H.may === 'none') { this.stats.off = 'limited'; return; }
    this.running = true;
    try {
      if ((await H.free()) < STOCK.spare) { this.stats.off = 'storage'; return; }
      while (this.list.some((e) => !e.done)) {
        const held = H.held();
        if (held && !this.held) this.until = this.browsing = -Infinity;
        this.held = held;
        const e = this.next(), fast = this.hurried;
        this.stats.own = this.own; this.stats.now = e?.h.id ?? '';
        if (!e) {
          if (!this.list.some((q) => !q.done && q.again > H.now() && (q.h.id === this.own || (fast && q.h.id === this.picked)))) return;
          await this.rest(STOCK.look * 4); continue;
        }
        if (H.ledger.spent >= STOCK.daily) { this.stats.now = ''; return; }
        if (held) this.waited = -1;
        if (held || (!fast && (H.now() - this.since < STOCK.after * 1000 || !this.clear(e)))) { await this.rest(STOCK.look); continue; }
        if (!e.files) {
          try { e.files = await filesOf(this.reading(e), H.shelf, e.h.path, e.h.extra); } catch { this.failed(e); continue; }
          continue;
        }
        const run = fast && !e.ranks ? nextRun(H.shelf, e.files, STOCK.hurried, e.tried, STOCK.hurriedLanes) : fast ? nextStock(H.shelf, e.files, STOCK.hurried, e.tried, STOCK.hurriedLanes, e.ranks, false) : nextStock(H.shelf, e.files, STOCK.run, e.tried, STOCK.lanes, e.ranks, !e.h.toward?.());
        if (!run.files.length) {
          if (e.files.some((f) => !H.shelf.cached(f))) { this.failed(e); continue; }
          e.done = true; this.stats.at[e.h.id] = Math.round(H.now() - this.since);
          continue;
        }
        for (const f of run.files) e.tried.add(f);
        const t = H.now();
        const pause = (ms: number) => Math.min(STOCK.restMost, ms * (1 / STOCK.share - 1));
        if (!(await H.shelf.stash(run.files))) {
          if (!H.shelf.unready) { this.stats.off = 'storage'; return; }
          if (!this.probed) {
            this.probed = true;
            const small = e.files.filter((f) => !H.shelf.cached(f)).reduce((a, f) => (H.shelf.size(f) < H.shelf.size(a) ? f : a), run.files[0]);
            await H.assets.fetch(small).catch(() => null);
            e.tried.clear(); continue;
          }
          this.failed(e); continue;
        }
        this.waited = -1;
        const took = Math.max(1, H.now() - t), got = run.bytes - missing(H.shelf, run.files);
        if (!got) { this.failed(e); continue; }
        this.stats.bytes += got; this.stats.downloads++; H.ledger.add(got);
        if (got > 0.5 * MB) { const r = (got * 1000) / took; this.stats.rate = this.stats.rate ? this.stats.rate * 0.7 + r * 0.3 : r; }
        if (!this.hurried) await this.rest(pause(took));
      }
      this.stats.now = '';
    } catch (err) { console.warn('[homes]', err); this.stats.off = 'error'; } finally { this.running = false; }
  }

  private reading(e: Entry) {
    const A = this.host.assets, ranks = e.h.ranks;
    if (!ranks) return A;
    return {
      fetch: async (path: string) => {
        const r = await A.fetch(path);
        if (!r.ok) return r;
        const g = await r.json();
        try { e.ranks = ranks(g); } catch { e.ranks = undefined; }
        return { ok: true, json: async () => g } as Response;
      },
    };
  }

  private failed(e: Entry) {
    e.tried.clear();
    if (++e.fails > 2) e.done = true; else e.again = this.host.now() + STOCK.retry;
  }
}

export class Calm {
  private last = 0; private usual = 0; private rough = -Infinity;
  frame(now: number) {
    const was = this.last, gap = now - was;
    this.last = now;
    if (!was || gap <= 0 || gap > 2000) return;
    if (!this.usual) this.usual = Math.min(gap, 50);
    if (gap > 100 && gap > this.usual * 3) this.rough = now;
    this.usual += (Math.min(gap, 100) - this.usual) * 0.05;
  }
  at(now: number) { return now - this.rough > 1000; }
}

interface Home extends OrderedHome {
  readonly entry: { path: string; lods?: { level: number; path?: string }[] };
  readonly spec: OrderedHome['spec'] & { origin: readonly number[] };
  readonly radius?: number;
  readonly model: unknown;
  readonly loading: boolean;
}

const frames = new WeakMap<object, (now: number) => void>();
export function stockFrame(ctx: object) { frames.get(ctx)?.(performance.now()); }

export function stockHomes(ctx: Ctx, homes: { id: string; home: Home; extra: string[] }[]) {
  const c = ctx.config, own = shelfNow(), shelf = own && slimShelf(own);
  if (!shelf || !homes.length || c.capture || c.params?.get('perf') === 'manual' || typeof navigator === 'undefined') return;
  const nav = navigator as Navigator & { connection?: Link };
  const mobile = /android|iphone|ipad|mobile/i.test(nav.userAgent) || (/mac/i.test(nav.userAgent) && nav.maxTouchPoints > 1);
  let store: Storage | null = null;
  try { store = localStorage; } catch {   }
  const S = ctx.services, calm = new Calm();
  const headings = new Headings();
  const stock = new HomeStock({
    shelf, assets: ctx.assets,
    homes: homes.map(({ id, home, extra }) => ({
      id, extra, path: home.entry.lods?.find((l) => l.path)?.path ?? home.entry.path,
      taken: () => !!home.model || home.loading,
      awaited: () => awaited(home),
      away: () => { const p = S.player?.position, o = home.spec.origin; return p ? Math.hypot(p.x - o[0], p.z - o[2]) : 0; },
      toward: headings.watch(ctx, home),
      fetched: () => fetchedAhead(home),
      ranks: (g) => homeRanks(home, g, { p: S.player?.position, extra }),
    })),
    last: () => S.homes?.last?.id ?? null,
    held: () => covered() || waitingPlayer() || signedOut() || !!S.homes?.busy || !!ctx.chunks?.settling || !!globalThis.document?.hidden || nav.onLine === false,
    calm: () => !!ctx.state?.paused || calm.at(performance.now()),
    may: allowance(nav.connection, mobile, c.quality),
    ledger: new Ledger(store),
    now: () => performance.now(),
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    free: async () => { try { const q = await nav.storage?.estimate?.(); return q?.quota ? q.quota - (q.usage ?? 0) : Infinity; } catch { return Infinity; } },
  });
  let begun = false;
  frames.set(ctx, (now) => {
    if (!begun && ctx.physics?.live !== false) { begun = true; stock.begin(); }
    calm.frame(now);
    headings.frame();
  });
  onTripHint(ctx, (to) => stock.hint(to));
}
