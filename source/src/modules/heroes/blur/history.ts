
import type { HeroIncident, HeroWhy } from '../api.ts';
import type { Candidate } from '../budget.ts';
import { ideal, lodOf, short, type Watched } from './recover.ts';

export const HISTORY = {
  key: 'commons-campus.heroes-history',
  size: 20,
  reach: 60,
  after: 15,
  save: 10,
  text: 200,
};

type Store = Pick<Storage, 'getItem' | 'setItem'>;
const cut = (s: unknown) => String(s).slice(0, HISTORY.text);

export interface Source<H> {
  seen(h: H): number;
  why(h: H): HeroWhy;
  backend(): string;
}

export function coarse(h: Candidate, seen: number) {
  const end = h.levels.length - 1;
  if (h.d > HISTORY.reach) return false;
  if (seen < 0 || short(seen, h.want) || (end > 0 && seen === end)) return true;
  if (h.broken.size) for (const k of h.broken) if (k < seen) return true;
  return false;
}

export class History<H extends Watched> {
  private list: HeroIncident[] = [];
  private since = new Map<H, number>();
  private errors = new WeakMap<H, string>();
  private last = -Infinity;
  private saved = -Infinity;
  private unsaved = false;
  private readonly store: () => Store | undefined;

  constructor(store: () => Store | undefined = () => globalThis.localStorage) {
    this.store = store;
    try {
      const old: unknown = JSON.parse(store()?.getItem(HISTORY.key) ?? '[]');
      if (Array.isArray(old)) this.list = old.slice(-HISTORY.size);
    } catch {   }
  }

  error(h: H, k: number, why: string) { this.errors.set(h, cut(`LOD ${lodOf(h, k)}: ${why}`)); }

  tick(list: readonly H[], now: number, from: Source<H>) {
    if (now - this.last < 1) return;
    if (now - this.last > 10) this.since.clear();
    this.last = now;
    for (const h of list) {
      const seen = from.seen(h);
      if (h.hidden || seen !== h.shown || !coarse(h, seen) || (h.want < 0 && !h.broken.size)) { if (this.since.size) this.since.delete(h); continue; }
      const t = this.since.get(h);
      if (t === undefined) { this.since.set(h, now); continue; }
      if (now - t < HISTORY.after) continue;
      this.since.set(h, Infinity);
      this.add(h, now, from);
    }
    if (this.unsaved && now - this.saved >= HISTORY.save) this.flush(now);
  }

  private add(h: H, now: number, from: Source<H>) {
    const errs = (globalThis as { game?: { errors?: unknown } }).game?.errors;
    const all = Array.isArray(errs) ? errs : [];
    this.list.push({
      time: new Date().toISOString(), age: Math.round(now), hero: h.id, d: Math.round(h.d),
      shown: lodOf(h, h.shown), want: lodOf(h, h.want), ideal: lodOf(h, ideal(h)),
      why: from.why(h), stuck: short(h.shown, h.want), error: this.errors.get(h) ?? null,
      errors: all.length, lastErrors: all.slice(-3).map(cut), backend: from.backend(),
    });
    if (this.list.length > HISTORY.size) this.list.splice(0, this.list.length - HISTORY.size);
    this.unsaved = true;
  }

  flush(now = this.last) {
    if (!this.unsaved) return;
    this.unsaved = false; this.saved = now;
    try { this.store()?.setItem(HISTORY.key, JSON.stringify(this.list)); } catch {   }
  }

  all() { return this.list.slice(); }
}
