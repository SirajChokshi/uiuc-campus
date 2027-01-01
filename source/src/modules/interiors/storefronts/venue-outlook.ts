

import type { AssetEntry } from '../../../core/assets.ts';
import { yawForward } from '../../../core/geo.ts';
import { outlook } from '../../../core/outlook.ts';
import type { Ctx } from '../../../core/types.ts';
import { sealedNow } from '../hero-open.ts';
import type { HeroLevel, HeroSpec } from '../hero-spec.ts';
import { Life, type Budget } from '../int-interiors/street-life.ts';
import { atStreet, frontOf, type Front, type Opening } from '../int-interiors/street-view.ts';
import { airyRooms, isVenue } from './venue.ts';

type Spec = Pick<HeroSpec, 'levels'> & Partial<Pick<HeroSpec, 'layout' | 'b'>>;

const RISE = 8;

export const wider = (b: Budget): Budget => ({
  cars: Math.round(b.cars * 1.5), parked: b.parked * 2, people: Math.round(b.people * 1.5), bodies: b.bodies,
  carReach: b.carReach, walkReach: b.walkReach,
});

const taken = new WeakMap<object, Map<HeroLevel, Front | null>>();

export function venueLevels(e: AssetEntry | undefined, spec: Spec, usual: Set<number> | null): Set<number> | null {
  if (usual && !usual.size) return usual;
  const wells = (e?.extra?.interior as { skywells?: unknown } | undefined)?.skywells;
  if ((Array.isArray(wells) ? wells.length : wells) || !isVenue(e, spec as HeroSpec) || airyRooms(e, spec).size) return usual;
  taken.set(spec, new Map());
  return new Set();
}

export function venueFront(spec: HeroSpec, l: HeroLevel): Front | null {
  if (sealedNow(l)) return null;
  const front = frontOf(spec, l);
  if (front || atStreet(spec, l) || l.sunken) return front;
  const ground = spec.levels.find((q) => !q.sunken) ?? spec.levels[0];
  if (l.y - ground.y > RISE) return null;
  const openings: Opening[] = [];
  for (const w of spec.windows ?? []) if (w.n && w.level === l.level) openings.push({ x: w.at[0], z: w.at[1], nx: -w.n[0], nz: -w.n[1], half: w.w / 2 });
  for (const x of spec.exits ?? []) if (x.at.level === l.level) { const [nx, nz] = yawForward(x.at.yaw); openings.push({ x: x.at.at[0], z: x.at.at[1], nx, nz, half: x.width / 2 }); }
  return openings.length ? { level: l, openings } : null;
}

class VenueLife extends Life {
  readonly trees = true;
  constructor(ctx: Ctx, front: Front) {
    super(ctx, front);
    (this as { budget: Budget }).budget = wider(this.budget);
  }
}

let now: VenueLife | null = null;

export function keepVenueStreet(ctx: Ctx | undefined, spec: HeroSpec, l: HeroLevel): boolean {
  const fronts = taken.get(spec);
  if (!fronts) return false;
  let front: Front | null = null;
  if (ctx?.camera?.matrixWorld && outlook.thin && !sealedNow(l)) {
    front = fronts.get(l) ?? null;
    if (!fronts.has(l)) fronts.set(l, (front = venueFront(spec, l)));
  }
  if (front && now && outlook.life === now && now.ctx === ctx) {
    if (now.front !== front) { now.turn(front); now.choose(); }
    return true;
  }
  outlook.life?.stop(); outlook.life = now = null;
  if (!front) return true;
  now = outlook.life = new VenueLife(ctx!, front);
  outlook.still = false;
  now.choose();
  return true;
}
