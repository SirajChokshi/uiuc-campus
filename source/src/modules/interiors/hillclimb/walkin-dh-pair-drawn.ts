
import type { Business, Entrance, XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import { nameMatch } from '../gen/storefronts.ts';
import { fittingOf, siteName } from '../hero-site.ts';
import type { HeroExit, HeroSpec } from '../hero-spec.ts';
import { ownersOf } from '../site-owner.ts';
import { asideOfExit, fixedSpot, pairing, replacedBy } from './walkin-dh-pair.ts';

export const BESIDE = 0.6;
export const SNAP = 0.6;
const SERVED = 3;
const HOUSING = /^(apartments?|residential|flats|housing|townhomes?|condos?|dorm)$/i;

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
interface Who { owners: string[]; names: string[]; housing: boolean }
const known = new WeakMap<HeroSpec, Who>();

function whoIs(ctx: Ctx, spec: HeroSpec): Who {
  let w = known.get(spec);
  if (w) return w;
  const e = ctx.assets?.get?.(spec.id), raw = (e?.extra?.interior ?? {}) as { kind?: unknown };
  w = { owners: ownersOf(e, spec.b, siteName(spec), !!fittingOf(spec)?.only, ctx.data?.businesses ?? []), names: [spec.layout.name, siteName(spec) ?? ''].filter(Boolean), housing: typeof raw.kind === 'string' && HOUSING.test(raw.kind) };
  known.set(spec, w);
  return w;
}

const called = (n: string | undefined, t: Business) => Math.max(nameMatch(n, t.name), nameMatch(n, t.brand)) >= 2;

export function lendsTo(ctx: Ctx, spec: HeroSpec, x: HeroExit, d: Entrance): ((at: XZ, shop?: Business) => boolean) | undefined {
  if (!pairing(spec)) return undefined;
  const F = fittingOf(spec), was = replacedBy(d);
  if (!F?.only || was === undefined) return undefined;
  const w = whoIs(ctx, spec);
  if (was && !w.housing) return undefined;
  return (at, shop) => {
    if (Math.abs(asideOfExit(x, at)) <= BESIDE) return true;
    if (shop && (w.owners.includes(shop.id) || [...w.names, d.name].some((n) => called(n, shop)))) return true;
    if (was && (!shop || called(was.name, shop) || (!was.name && gap(was.at, at) <= SERVED))) return true;
    if (w.housing || w.owners.length) return false;
    return !(spec.b.entrances ?? []).some((q) => q?.at && !F.taken.includes(q) && (shop && q.name ? called(q.name, shop) : gap(q.at, at) <= SERVED));
  };
}

export function spotFor(spec: HeroSpec, x: HeroExit) {
  const s = fixedSpot(spec, x);
  return s && !s.named ? s : undefined;
}

export function drawnAt<T extends { at: XZ; y?: number }>(all: readonly T[], at: XZ, y?: number): T | undefined {
  let best: T | undefined, low = Infinity;
  for (const c of all) {
    const g = gap(c.at, at), k = g + (y !== undefined && c.y !== undefined ? Math.abs(c.y - y) : 0);
    if (g <= SNAP && k < low) { low = k; best = c; }
  }
  return best;
}
