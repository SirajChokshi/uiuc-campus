import type { PartMaker } from './walkin-api.ts';
import { budgetFor, estimate, measure, type Footprint, type Level } from './walkin-budget.ts';

const EVERY = 0.5;
const DRIVING = 3;

const make: PartMaker = (w) => {
  const { ctx, owner } = w, b = budgetFor(ctx), q = ctx.config.quality;
  const known = new Map<string, { load: string | null; cost: Footprint; rank: Level; lent: boolean }>();
  (w as { budget?: unknown }).budget = b;
  let wait = 0;
  return {
    tick(dt) {
      if ((wait -= dt) > 0) return;
      wait = EVERY;
      const v = ctx.services.player?.vehicle;
      if (v && Math.abs(v.speed) > DRIVING && !known.size) return;
      const live = new Set<string>();
      for (const h of owner.heroes.values()) {
        if (!h.loading) continue;
        const id = h.spec.id, load = h.got ?? null, tag = load ? load.group.uuid : null;
        live.add(id);
        const spare = h === owner.hero ? null : w.ahead?.spareAs?.(h) ?? null, rank: Level = h === owner.hero ? 'now' : spare ?? 'near';
        const k = known.get(id);
        if (load) b.settled(id);
        if (k && k.load === tag && k.rank === rank && b.has(id)) continue;
        const cost = k && k.load === tag ? k.cost : load ? measure(load) : estimate(h.e, h.spec, q);
        known.set(id, { load: tag, cost, rank, lent: !!spare });
        if (spare) b.hold(id, cost, () => w.ahead.surrender?.(h) ?? false, rank);
        else { if (k?.lent) b.drop(id); b.note(id, cost, rank); }
      }
      for (const [id, k] of known) if (!live.has(id)) { known.delete(id); if (k.lent) b.drop(id); else b.forget(id); }
      b.tick();
    },
  };
};

export default make;
