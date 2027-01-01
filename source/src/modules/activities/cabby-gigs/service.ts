import { allows, peaceful } from '../../../core/peaceful.ts';
import { gigHidden, listingBlocked } from '../peaceful-gigs/block.ts';
import type { XZ } from '../../../core/data.ts';
import type { GameEvents } from '../../../core/types.ts';
import type { ActivitiesService, ActivityInfo, Medal } from '../api.ts';
import type { ActiveGig, Gig, GigEvent, GigFilter, GigRecord, GigsService, GigStats } from '../cabby-core/api.ts';
import type { GigBook, GigFacts } from '../cabby-core/parts.ts';
import { Signal } from '../cabby-core/store.ts';
import type { PackHost } from '../packs.ts';
import type { Activity, Plan } from '../plan.ts';
import { runOf } from '../play-real/justice/settle.ts';
import { describeGig, type Listed } from './describe.ts';
import { CATEGORIES, CATEGORY_NAMES, tradeOf } from './kinds.ts';
import { brief, Places } from './places.ts';
import { feature, matcher, scores, sortGigs, thin, varied } from './rank.ts';
import { readPlan, Sampler } from './sample.ts';

type Service = ActivitiesService & { readonly enRoute?: boolean };

export interface Options {
  now?: () => number;
  budget?: number;
}

const CACHE_MS = 1000;
const QUIET_MS = 4000;
const MOVED = 400;

interface Board { at: number; all: Gig[]; byId: Map<string, Gig>; best: Gig[]; views: Map<string, Gig[]>; sign: string }
interface Run { readonly approach?: boolean; readonly elapsed?: number; readonly plan?: { steps?: readonly unknown[] } }
interface Live { a: Listed; gig: Gig; t0: number; earned: number; run: Run | null }
interface Pending { live: Live; medal?: Medal; seconds: number }

const EMPTY: GigStats = { earned: 0, done: 0, seconds: 0, byCategory: {}, history: [] };
const shared = (a: Listed) => !!a.dynamic && !a.themed && !a.pack;
const slotOf = (a: Listed) => (shared(a) ? `kind:${a.kind}` : a.id);

export function makeGigs(h: PackHost, book: GigBook, o: Options = {}): GigsService {
  const ctx = h.ctx, S = ctx.services, A = S.activities as Service;
  const sig = new Signal<GigEvent>();
  const now = o.now ?? (() => performance.now());
  const places = new Places(h.sites);
  const clockNow = () => (Number.isFinite(ctx.time) ? ctx.time : now() / 1000);

  let board: Board | null = null, stale = true, listeners = 0;
  let starts = 0, live: Live | null = null, pending: Pending | null = null, accepting: Gig | null = null;
  let told = '', toldAt = -Infinity, queued = false, justEnded = false;

  const here = (): XZ => { const p = h.here ?? h.sites?.spawn ?? [0, 0]; return [p[0], p[1]]; };
  const running = (): Listed | null => (A.active !== undefined ? A.active : h.active) ?? null;
  const enRoute = () => {
    if (A.enRoute !== undefined) return !!A.enRoute;
    const a = running();
    if (!a || a.dynamic) return false;
    const r: Run | null = runOf(ctx);
    return r && typeof r.approach === 'boolean' ? r.approach : /^Head to the (meeting point|starting grid)$/.test(A.objective?.text ?? '');
  };
  const busy = () => !!running() && !enRoute();

  const sampler = new Sampler((a) => (a.dynamic ? here() : a.at), () => { stale = true; change(true); }, now, o.budget ?? 3);

  const known = new Map<string, Listed>();
  const find = (id: string): Listed | undefined => {
    let a = known.get(id);
    if (!a) {
      for (const q of h.activities ?? []) known.set(q.id, q);
      a = known.get(id) ?? (A.list ?? []).find((q) => q.id === id);
      if (a) known.set(id, a);
    }
    return a;
  };
  const slot = (id: string) => { const a = find(id); return a ? slotOf(a) : id; };

  const stats = (): GigStats => book.stats() ?? EMPTY;
  const savedIds = (): string[] => (book.saved() ?? []).filter((id) => { const a = peaceful() ? find(id) : undefined; return !gigHidden(a); });

  function refusal(): string {
    if (allows('police') && (S.police?.level ?? 0) > 0) return 'Lose the police first';
    if (S.transit?.riding) return 'Get off the bus first';
    return '';
  }
  function facts(): GigFacts {
    const r = h.reputation ?? A.reputation;
    return { here: here(), hour: h.hour ?? 12, level: r?.level ?? 1, payBonus: r?.payBonus ?? 0, driving: h.car?.kind, busy: busy() };
  }
  const scaleOf = (a: Listed) => (a.kind === 'delivery' && h.eco?.has?.('tips') ? 1.25 : 1);
  function describe(a: Listed, f: GigFacts, why: string, inside?: string): Gig | null {
    const scale = scaleOf(a);
    const g = describeGig(a, f, { places, sample: sampler.get(a.id), scale, refusal: why, inside });
    if (g && !why && running()?.id === a.id) g.blocked = 'In progress';
    return g;
  }
  const insideName = () => (h.indoors ? S.interiors?.inside?.building?.name || undefined : undefined);

  function build(): Board {
    const t = now();
    if (board && !stale && t - board.at < CACHE_MS) return board;
    stale = false;
    const list = ((A.list ?? []) as readonly Listed[]).filter((a) => !!tradeOf(a));
    for (const a of list) known.set(a.id, a);
    const f = facts();
    const far = (a: Listed) => (a.dynamic ? 0 : Math.hypot(a.at[0] - f.here[0], a.at[1] - f.here[1]));
    for (const a of list) if (a.dynamic && tradeOf(a)?.local && sampler.moved(a as Activity, MOVED)) sampler.forget(a.id);
    const missing = list.filter((a) => !sampler.get(a.id));
    if (missing.length) sampler.want((missing.sort((a, b) => far(a) - far(b))) as Activity[]);

    const why = refusal(), inside = insideName();
    const all: Gig[] = [], byId = new Map<string, Gig>(), tried = new Map<string, number>();
    for (const a of list) {
      const g = describe(a, f, why, inside);
      if (!g) continue;
      all.push(g); byId.set(g.id, g);
      tried.set(g.kind, Math.max(tried.get(g.kind) ?? 0, g.completions));
    }
    const saved = new Set(savedIds().map(slot));
    const kept = thin(all, (g) => saved.has(slot(g.id)));
    const score = scores(kept, { history: stats().history ?? [], driving: f.driving, hour: f.hour, tried, suggested: A.suggestion?.id });
    const best = feature(varied(kept, score));
    const sign = `${why}|${f.busy}|${f.level}|${best.map((g) => `${g.id}:${g.pay}:${g.title}`).sort().join(',')}`;
    board = { at: t, all, byId, best, views: new Map(), sign };
    if (told && sign !== told) change(false);
    else if (!told) told = sign;
    return board;
  }

  function change(urgent: boolean) {
    if (!listeners || queued) return;
    if (!urgent && now() - toldAt < QUIET_MS) return;
    queued = true;
    queueMicrotask(() => {
      queued = false;
      toldAt = now();
      told = board && !stale ? board.sign : '';
      sig.emit({ type: 'changed' });
    });
  }

  function view(b: Board, filter: GigFilter = {}): Gig[] {
    const { category, sort = 'best' } = filter, query = (filter.query ?? '').trim().toLowerCase();
    const key = `${category ?? ''}|${sort}|${query}`;
    let v = b.views.get(key);
    if (!v) {
      const match = matcher(query);
      let list: Gig[];
      if (match) {
        const order = new Map(b.best.map((g, i) => [g.id, i]));
        list = thin(b.all.filter((g) => (!category || g.category === category) && match(g)))
          .sort((x, y) => (order.get(x.id) ?? 1e6) - (order.get(y.id) ?? 1e6) || x.distance - y.distance);
      } else list = category ? b.best.filter((g) => g.category === category) : b.best;
      b.views.set(key, (v = sortGigs(list, sort)));
    }
    return v.slice();
  }

  function get(id: string): Gig | undefined {
    const b = build(), g = b.byId.get(id);
    if (g) return g;
    const a = find(id);
    return a && shared(a) ? b.all.find((q) => q.kind === a.kind && slot(q.id) === slotOf(a)) : undefined;
  }

   
  function actual(a: Listed, gig: Gig, run: Run | null): Gig {
    if (!a.dynamic || !run?.plan?.steps) return gig;
    const s = readPlan(run.plan as Plan, here()), out = { ...gig };
    if (shared(a) && a.kind === 'delivery' && s.site) { out.client = s.site.name; out.where = brief(s.site.name); }
    if (tradeOf(a)?.local && s.pay > 0) {
      const base = Math.round(s.pay * scaleOf(a));
      out.pay = base + Math.round(base * (facts().payBonus || 0));
    }
    return out;
  }

  function begin(a: Listed, quiet = false) {
    settle();
    stale = true;
    starts++;
    if (!tradeOf(a)) { live = null; change(true); return; }
    known.set(a.id, a);
    let gig = accepting?.id === a.id ? accepting : board?.byId.get(a.id);
    if (!gig) {
      sampler.take(a as Activity);
      gig = describe(a, { ...facts(), busy: false }, '', insideName()) ?? undefined;
    }
    if (!gig) return;
    const { blocked: _, featured: __, ...clean } = gig;
    const run: Run | null = runOf(ctx);
    live = { a, gig: actual(a, clean, run), t0: clockNow(), earned: 0, run };
    if (!quiet) sig.emit({ type: 'started', gig: live.gig });
  }

  function record(l: Live, won: boolean, pay: number, seconds: number, medal?: Medal) {
    const r: GigRecord = { id: l.gig.id, title: l.gig.title, category: l.gig.category, pay: Math.max(0, Math.round(pay || 0)), seconds: Math.max(0, Math.round(seconds || 0)), ...(medal ? { medal } : {}), won, hour: h.hour ?? 12 };
    stale = true;
    try { book.record(r); } catch (e) { console.warn('[gigs] record', e); }
    justEnded = true;
    queueMicrotask(() => { justEnded = false; });
    sig.emit({ type: 'ended', gig: l.gig, record: r });
  }

  function settle() {
    const p = pending;
    if (!p) return;
    pending = null;
    record(p.live, true, p.live.gig.pay, p.seconds, p.medal);
  }

  function end(e: GameEvents['activity:end']) {
    stale = true;
    const l = live;
    if (!l || l.a.id !== e.activity?.id) { change(true); return; }
    live = null;
    const seconds = typeof l.run?.elapsed === 'number' ? l.run.elapsed : clockNow() - l.t0;
    if (e.success) {
      const p = (pending = { live: l, medal: e.medal, seconds });
      queueMicrotask(() => { if (pending === p) settle(); });
      return;
    }
    if (e.cause === 'swapped' || l.run?.approach) { if (!accepting) change(true); return; }
    record(l, false, l.earned, seconds);
  }

  function result(e: GameEvents['activity:result']) {
    const p = pending;
    if (!p || p.live.a.id !== e.activity?.id) return;
    pending = null;
    record(p.live, true, e.pay, Number.isFinite(e.time) ? e.time : p.seconds, e.medal ?? p.medal);
  }

  const ev = ctx.events;
  ev?.on('activity:start', (e) => begin(e.activity));
  ev?.on('activity:end', end);
  ev?.on('activity:result', result);
  ev?.on('activity:tip', (e) => { if (live && e.activity?.id === live.a.id) live.earned += e.tip || 0; });
  ev?.on('money:change', (e) => { if (live && e.delta > 0 && e.reason === live.a.name) live.earned += e.delta; });
  ev?.on('activity:levelup', () => { stale = true; if (!justEnded) change(true); });
  ev?.on('shop:purchase', () => { stale = true; });
  let chased = (S.police?.level ?? 0) > 0;
  ev?.on('police:level', (e) => { const c = e.level > 0; if (c !== chased) { chased = c; stale = true; change(true); } });

  function current(): Live | null {
    const a = running();
    if (!a) return null;
    if (live?.a.id !== a.id) {
      if (!tradeOf(a)) return null;
      begin(a, true);
    }
    return live;
  }


  return {
    list: (filter) => view(build(), filter),
    get,
    categories() {
      const b = build();
      return CATEGORIES.map((id) => ({ id, name: CATEGORY_NAMES[id], count: b.best.filter((g) => g.category === id).length })).filter((c) => c.count > 0);
    },
    accept(id, opts) {
      settle();
      stale = true;
      const g = get(id);
      if (!g || listingBlocked(g) || busy() || refusal()) return false;
      const cur = running();
      if (cur?.id === g.id && !opts?.travel) return false;
      const before = starts;
      accepting = g;
      try { A.start(g.id, opts); } finally { accepting = null; stale = true; }
      const a = running();
      if (a?.id !== g.id || (cur?.id === g.id && starts === before)) return false;
      if (live?.a.id !== g.id) { accepting = g; begin(a); accepting = null; }
      return true;
    },
    active(): ActiveGig | null {
      const l = current();
      return l ? { gig: l.gig, objective: A.objective ?? null, elapsed: Math.max(0, clockNow() - l.t0), enRoute: enRoute() } : null;
    },
    quit() { if (current()) A.abandon(); },
    stats,
    saved() {
      const out: Gig[] = [];
      for (const id of savedIds()) { const g = get(id); if (g && !out.includes(g)) out.push(g); }
      return out;
    },
    toggleSaved(id) {
      if (gigHidden(find(id))) return false;
      const k = slot(id), had = savedIds().filter((q) => slot(q) === k);
      let on = false;
      if (had.length) for (const q of had) book.toggle(q);
      else if (get(id) || (find(id) && tradeOf(find(id)!))) on = book.toggle(id);
      else return false;
      stale = true;
      change(true);
      return on;
    },
    subscribe(fn) {
      listeners++;
      const off = sig.on(fn);
      let gone = false;
      return () => { if (!gone) { gone = true; listeners--; off(); } };
    },
    isGig: (a: ActivityInfo) => !!tradeOf(a),
  };
}
