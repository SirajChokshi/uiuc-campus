import { peaceful } from '../../../core/peaceful.ts';
import { gigIdBlocked } from '../peaceful-gigs/block.ts';
import type { Medal } from '../api.ts';
import type { GigCategory, GigRecord, GigStats } from '../cabby-core/api.ts';
import type { GigBook, Store } from '../cabby-core/parts.ts';
import { add, ALL, fit, hour, ident, isNum, isObj, list, own, parse, text, whole, writer } from '../cabby-ledger/clean.ts';

export const KEY = 'gigs.save';
export const HISTORY = 20, SAVED = 20;
const CATEGORIES: readonly GigCategory[] = ['delivery', 'moving', 'errand', 'driving', 'service', 'other'];
const MEDALS: readonly Medal[] = ['bronze', 'silver', 'gold'];
const ID = 100;

type Tally = { earned: number; done: number };

function clean(r: Partial<Record<keyof GigRecord, unknown>>): GigRecord {
  const g: GigRecord = {
    id: ident(r.id, ID), title: text(r.title, 72), category: CATEGORIES.includes(r.category as GigCategory) ? r.category as GigCategory : 'other',
    pay: whole(r.pay), seconds: whole(r.seconds), won: r.won === true, hour: hour(r.hour),
  };
  if (MEDALS.includes(r.medal as Medal)) g.medal = r.medal as Medal;
  return g;
}

const pack = (g: GigRecord) => [g.id, g.title, CATEGORIES.indexOf(g.category), g.pay, g.seconds, g.won ? 1 : 0, g.hour, g.medal ? MEDALS.indexOf(g.medal) + 1 : 0];
const unpack = (a: unknown[]): GigRecord => {
  const [id, title, category, pay, seconds, won, h, medal] = a;
  return clean({ id, title, category: isNum(category) ? CATEGORIES[category] : undefined, pay, seconds, won: won === 1, hour: h, medal: isNum(medal) ? MEDALS[medal - 1] : undefined });
};

export function createGigBook(store: Store): GigBook {
  const raw = store.get(KEY), write = writer(store, KEY, raw), o = parse(raw) ?? {};
  const by = new Map<GigCategory, Tally>(), sums = list(own(o, 'c'), CATEGORIES.length);
  CATEGORIES.forEach((c, i) => {
    const [e, d] = list(sums[i], 2), earned = whole(e, ALL), done = whole(d, ALL);
    if (earned || done) by.set(c, { earned, done });
  });
  const history = list(own(o, 'h'), HISTORY).filter((a): a is unknown[] => Array.isArray(a) && a.length >= 7).map(unpack);
  let saved: string[] = [];
  for (const v of list(own(o, 'm'), SAVED * 2)) {
    const id = ident(v, ID);
    if (id && !saved.includes(id) && saved.length < SAVED) saved.push(id);
  }
  const sum = (k: keyof Tally) => { let t = 0; for (const c of by.values()) t = add(t, c[k]); return t; };
  let earned = sum('earned'), done = sum('done'), seconds = whole(own(o, 't'), ALL);

  const save = () => write(fit(history, () => ({
    v: 1, t: seconds, c: CATEGORIES.map((c) => { const t = by.get(c); return t ? [t.earned, t.done] : 0; }), m: saved, h: history.map(pack),
  })));

  return {
    stats() {
      const byCategory: GigStats['byCategory'] = {};
      for (const c of CATEGORIES) { const t = by.get(c); if (t) byCategory[c] = { ...t }; }
      return { earned, done, seconds, byCategory, history: (peaceful() ? history.filter((g) => !gigIdBlocked(g.id, g.title)) : history).map((g) => ({ ...g })) };
    },
    record(r: GigRecord) {
      if (!isObj(r)) return;
      const g = clean(r);
      history.unshift(g);
      if (history.length > HISTORY) history.length = HISTORY;
      if (g.won) {
        const t = by.get(g.category) ?? { earned: 0, done: 0 };
        by.set(g.category, { earned: add(t.earned, g.pay), done: add(t.done, 1) });
        earned = sum('earned'); done = sum('done'); seconds = add(seconds, g.seconds);
      }
      save();
    },
    saved: () => (peaceful() ? saved.filter((id) => !gigIdBlocked(id)) : [...saved]),
    toggle(id) {
      if (!ident(id, ID) || gigIdBlocked(id)) return false;
      if (saved.includes(id)) { saved = saved.filter((q) => q !== id); save(); return false; }
      if (saved.length >= SAVED) return false;
      saved.push(id);
      save();
      return true;
    },
  };
}
