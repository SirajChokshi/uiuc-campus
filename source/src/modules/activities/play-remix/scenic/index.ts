import { allowedVariants } from '../../peaceful-friendly/variants.ts';
import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import { dist } from '../../graph.ts';
import type { PackActivity, PackWorld } from '../../packs.ts';
import { pullUp, type PullUp } from '../../packs/roadtrips/routes.ts';
import { findSights, SCENIC, scenicTrip as original } from '../../packs/roadtrips/scenic.ts';
import { tripPlan, variants } from '../../packs/roadtrips/trip.ts';
import { recall } from '../../play-fix/roadtrips/outing.ts';
import { kit } from '../../plan.ts';
import { GUESTS } from '../../packs/roadtrips/voices.ts';
import { staged } from '../../play-world/trips/cast.ts';
import { awaitGuest, scenicWorld } from '../../play-world/trips/scenic.ts';
import { KINDS, type Kind, type SurpriseDef } from './api.ts';
import { PURPOSES } from './cast.ts';
import { closing } from './closing.ts';
import { lost } from './lost.ts';
import { pair } from './pair.ts';
import { greedy, layOuting, roadWays, type Forced } from './plan.ts';
import { rival } from './rival/index.ts';
import { Drive, lately } from './tour.ts';
import { scenicAllowed } from '../../peaceful-missions/intro-guard.ts';
import { orientWords } from '../../peaceful-missions/intro-words.ts';

export const SURPRISES: readonly SurpriseDef[] = [pair, closing, lost, rival];

let pending: Forced | null = null;
const isKind = (k: string): k is Kind => KINDS.includes(k as Kind);

export function parseKinds(q: string | null | undefined): Forced['kinds'] {
  const out = (q ?? '').split(',').flatMap((part) => { const [kind, variant] = part.split(':'); return isKind(kind) ? [{ kind, variant }] : []; });
  return out.length ? out : undefined;
}
function readForced(ctx: Ctx | undefined): Forced | null {
  if (pending) return pending;
  const p = ctx?.config?.params, kinds = parseKinds(p?.get('scenic')), purpose = p?.get('purpose') ?? undefined;
  return kinds || purpose ? { kinds, purpose, guest: p?.get('guest') ?? undefined } : null;
}
function expose(ctx: Ctx | undefined) {
  if (!ctx || typeof window === 'undefined') return;
  (window as unknown as { scenicDebug: unknown }).scenicDebug = {
    kinds: Object.fromEntries(scenicAllowed(SURPRISES).map((d) => [d.kind, allowedVariants('roadtrips-scenic', d.variants, (k) => `${d.kind}:${k}`)])),
    purposes: PURPOSES.map((p) => p.id),
    force(f: Forced | null) { pending = f; },
    start(kind?: string, o: { variant?: string; purpose?: string; guest?: string } = {}) {
      const A = ctx.services.activities;
      if (!A) return;
      if (A.active) A.abandon();
      pending = { kinds: parseKinds(kind && o.variant ? `${kind}:${o.variant}` : kind), purpose: o.purpose, guest: o.guest };
      A.start(SCENIC, { travel: true });
      setTimeout(() => { pending = null; }, 8000);
    },
  };
}

export function scenicTrip(w: PackWorld, avoid: XZ[]): PackActivity | null {
  const base = original(w, avoid);
  if (!base) return null;
  const sample = base.plan(base.at, -1, () => 0.5), car = sample?.vehicle;
  if (!car) return base;
  const { sites } = w, sights = findSights(w);
  const home: PullUp = pullUp(sites, sites.outsideVista(sites.spawn), 400, [...avoid, ...sights.slice(0, 3).map((q) => q.stop.center)]) ?? pullUp(sites, sites.spawn, 600)
    ?? { at: car.at, curb: base.at, yaw: car.yaw, oneway: false, center: car.at };
  const usable = sights.filter((q) => dist(q.stop.at, home.at) > 100);
  if (usable.length < 3) return base;
  expose(w.ctx);
  const surprises = scenicAllowed(SURPRISES);
  const variant = variants(), seen = recall(), way = roadWays(sites);
  let tries = 0;
  awaitGuest(w.ctx, SCENIC, sites, home, car, (h) => {
    const f = readForced(w.ctx), asked = PURPOSES.find((p) => p.id === f?.purpose)?.guest;
    return GUESTS.find((g) => g.name === asked) ?? GUESTS.find((g) => g.name.toLowerCase().includes((f?.guest ?? '\0').toLowerCase())) ?? GUESTS[(tries + h.completions(SCENIC)) % GUESTS.length];
  });
  return {
    ...base,
    description: orientWords('Every drive has a reason and a few surprises. Juggle two guests, beat closing time, chase down lost things and outdo a rival tour.'),
    plan(_f, n, rng) {
      const k = n < 0 ? 0 : variant(n, rng), forced = n < 0 ? null : readForced(w.ctx);
      const o = layOuting(usable, home.at, w.big, k, surprises, rng, forced ?? {}, n < 0 ? undefined : seen(rng, lately), n < 0 ? undefined : way);
      const len = greedy(home.at, o.sights.map((q) => q.stop.at), o.need);
      const reward = Math.min(380, kit.wage(len / kit.PACE.drive + o.need * 12));
      const world = n < 0 ? null : staged(w.ctx, (ctx, h, ahead) => { tries = Math.max(tries, n - h.completions(SCENIC) + 1); return scenicWorld(ctx, h, o, home, car, ahead); });
      return tripPlan({
        reward, text: o.partner ? `Pick up ${o.guest.name} and ${o.partner.name}` : `Pick up ${o.guest.name}`,
        vehicle: { ...car, room: o.partner ? { riders: 2, rear: true } : { riders: 1 } },
        script: { traffic: 0.3, ...(world ? { stage: world.stage } : {}) },
        make: (s, v) => (world?.open(s), Object.assign(new Drive(s, v, o, home, w.pc.lore, rng, w.big, surprises, !!forced?.kinds), { roads: way, spare: usable.filter((q) => !o.sights.includes(q)) })),
      });
    },
  };
}
