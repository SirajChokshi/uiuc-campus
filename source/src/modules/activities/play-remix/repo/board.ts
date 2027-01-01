import { pickupBlocked } from '../../peaceful-gigs/pickups.ts';
import type { XZ } from '../../../../core/data.ts';
import type { VehicleKind } from '../../../vehicles/api.ts';
import { dist } from '../../graph.ts';
import { CATALOG, lower, PAINTS } from '../../packs/garage/ledger.ts';
import type { Lot } from '../../packs/garage/lots.ts';
import { kit } from '../../plan.ts';
import { pick, rngFrom, type Sites } from '../../sites.ts';
import type { Brief, Client, GigDef, Offer, Rng } from './contract.ts';
import type { Forced } from './debug.ts';
import { atlasFor } from './places.ts';
import { hardness, payFor } from './rules.ts';
import { drawNamed } from '../persona.ts';
import { houseGender, owner, ownerNamer, recastOffer } from './people.ts';
export { OWNERS } from './people.ts';



export interface Posted { def: GigDef; offer: Offer; reward: number; seed: string }
export interface Posting { offers: Posted[]; lot: Lot; hard: number }

export interface Ask { sites: Sites; lots: Lot[]; defs: readonly GigDef[]; from: XZ; n: number; rng: Rng; driving?: boolean; forced?: Forced[] | null; recent?: readonly string[] }

export const pairs = (n: number) => n > 0 && n % 3 === 2;

export function post(a: Ask): Posting | null {
  const { sites, rng, n } = a;
  const inside = sites.solidAt(...a.from), from = (inside && sites.building(inside)?.at) || a.from;
  const lot = kit.nearest(a.lots, from)[0], atlas = atlasFor(sites, lot, n < 0), hard = hardness(n);
  const owners = new Set<string>();
  const brief = (taken: XZ[], variant?: string, again?: () => number, want?: string): Brief => {
    const rng = again ?? a.rng;
    const drawn = drawNamed(ownerNamer, rng(), { role: 'owner' }, owners), name = want ?? drawn.name;
    owners.add(name);
    const client: Client = owner(name, { ...kit.student(rng) });
    return {
      atlas, sites, from, lot, hard, driving: !!a.driving, rng, variant, client, taken,
      car(kinds?: readonly VehicleKind[]) {
        const pool = kinds ? CATALOG.filter((m) => kinds.includes(m.kind)) : CATALOG, m = pick(pool.length ? pool : CATALOG, rng), [paintName, paint] = pick(PAINTS, rng);
        return { kind: m.kind, name: lower(m.name), paint, paintName };
      },
    };
  };
  const make = (def: GigDef, taken: XZ[], variant?: string): Posted | null => {
    if (pickupBlocked(def.kind, variant)) return null;
    let offer: Offer | null = null;
    const draws: number[] = [], had = [...owners], record = () => { const r = rng(); draws.push(r); return r; };
    try {
      const b = brief(taken, variant, record);
      offer = def.plan(b);
      const need = offer && houseGender(offer.place.name);
      if (offer && need) {
        if (need === b.client.look.gender) offer.client = owner(b.client.name, b.client.look, offer.place.name);
        else {
          let i = 0;
          const again = () => (i < draws.length ? draws[i++] : record());
          const { name } = drawNamed(ownerNamer, draws[0], { role: 'owner', gender: need }, new Set(had));
          const c = brief(taken, variant, again, name);
          c.client = owner(name, c.client.look, offer.place.name);
          offer = def.plan(c) ?? offer;
          owners.clear(); for (const n of had) owners.add(n); owners.add(name);
        }
      }
      if (offer) recastOffer(offer);
    } catch (e) { console.warn(`[activities] pickup ${def.kind}`, e); }
    if (!offer || pickupBlocked(offer.kind, offer.variant, `${offer.title}. ${offer.pitch}. ${offer.intro}`)) return null;
    return { def, offer, reward: payFor(atlas.drive(offer.place.lane, lot.at), offer.work, offer.rate ?? 1), seed: `${offer.kind}:${Math.floor(rng() * 1e9)}` };
  };

  if (a.forced?.length) {
    const offers: Posted[] = [];
    for (const f of a.forced) {
      const def = a.defs.find((d) => d.kind === f.kind), p = def && make(def, offers.map((o) => o.offer.place.lane), f.variant);
      if (p) offers.push(p);
    }
    if (offers.length) return { offers, lot, hard };
  }

  const recent = a.recent ?? [];
  const order = a.defs.map((d) => {
    const ago = recent.indexOf(d.kind), w = (d.weight ?? 1) * (ago === 1 ? 0.25 : 1);
    return { d, k: Math.pow(rng(), 1 / Math.max(0.001, w)) - (ago === 0 ? 1 : 0) };
  }).sort((x, y) => y.k - x.k).map((x) => x.d);
  const offers: Posted[] = [];
  for (const d of order) { const p = make(d, []); if (p) { offers.push(p); break; } }
  if (!offers.length) return null;
  if (pairs(n) && (a.driving || !offers[0].def.wheels)) {
    const one = offers[0], rest = order.filter((d) => d !== one.def && (a.driving || !d.wheels)).sort((x, y) => Number(x.focus === one.def.focus) - Number(y.focus === one.def.focus));
    for (const d of rest.slice(0, 3)) {
      const p = make(d, [one.offer.place.lane]);
      if (!p || !apart(from, one.offer.place.lane, p.offer.place.lane)) continue;
      const bold = p.offer.work + (p.offer.rate ?? 1) * 100 > one.offer.work + (one.offer.rate ?? 1) * 100 ? p : one;
      const easy = bold === p ? one : p;
      bold.reward = kit.five(Math.max(bold.reward * 1.15, easy.reward * 1.25));
      offers.push(p);
      break;
    }
  }
  return { offers, lot, hard };
}

export function apart(from: XZ, a: XZ, b: XZ) {
  const da = dist(from, a) || 1, db = dist(from, b) || 1;
  return dist(a, b) > 110 && ((a[0] - from[0]) * (b[0] - from[0]) + (a[1] - from[1]) * (b[1] - from[1])) / (da * db) < 0.6;
}

export const seedOf = (p: Posted) => rngFrom(p.seed);
