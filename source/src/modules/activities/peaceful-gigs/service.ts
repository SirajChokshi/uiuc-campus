import { peaceful } from '../../../core/peaceful.ts';
import type { GigsService } from '../cabby-core/api.ts';
import { gigHidden, gigIdBlocked, listingBlocked } from './index.ts';

const wrapped = new WeakMap<GigsService, GigsService>();

export function peacefulService(g: GigsService): GigsService {
  if (!peaceful()) return g;
  const had = wrapped.get(g);
  if (had) return had;
  const ok = (q: Parameters<typeof listingBlocked>[0]) => !listingBlocked(q);
  const out: GigsService = {
    list: (f) => g.list(f).filter(ok),
    get(id) { const q = g.get(id); return q && ok(q) ? q : undefined; },
    categories() {
      const all = g.list(), kept = all.filter(ok), cats = g.categories();
      if (kept.length === all.length) return cats;
      return cats.map((c) => ({ ...c, count: kept.filter((q) => q.category === c.id).length })).filter((c) => c.count > 0);
    },
    accept: (id, o) => !!out.get(id) && g.accept(id, o),
    active() { const a = g.active(); return a && ok(a.gig) ? a : null; },
    quit: () => g.quit(),
    stats() { const s = g.stats(); return { ...s, history: s.history.filter((r) => !gigIdBlocked(r.id, r.title)) }; },
    saved: () => g.saved().filter(ok),
    toggleSaved: (id) => !gigIdBlocked(id) && (!!out.get(id) || g.saved().some((q) => q.id === id && ok(q))) && g.toggleSaved(id),
    subscribe: (fn) => g.subscribe((e) => { if (e.type === 'changed' || ok(e.gig)) fn(e); }),
    isGig: (a) => !gigHidden(a) && g.isGig(a),
    get opener() { return g.opener; },
    set opener(f) { g.opener = f; },
  };
  wrapped.set(g, out);
  wrapped.set(out, out);
  return out;
}
