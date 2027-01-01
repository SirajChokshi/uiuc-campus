import type { VehicleKind } from '../../../vehicles/api.ts';
import { clearLeavers, tickLeavers } from '../../nrace/farewell.ts';
import { tendDash, watchDashes } from '../../play-world/racing/dash.ts';
import { keepGrid, tendGrids, venueOf, type Venue } from '../../play-world/racing/grid.ts';
import { definePack, leanings, type PackWorld } from '../../packs.ts';
import { kit, type Activity, type Plan } from '../../plan.ts';
import { handRoles } from '../../play-uniforms/gender.ts';
import { rngFrom } from '../../sites.ts';
import { watchCooldown, tickCooldown } from '../../nrace/cooldown.ts';
import { baseForm, makeTrack, racePlan, type RaceSpec } from './race.ts';
import { ageRematch, dropRematch, takesRematch } from './rematch.ts';
import { ageResults, hideResults } from './results.ts';
import { DRIVERS, pickField, RIDERS, type Racer } from './roster.ts';

const RIVALS = 3;
type Tier = Pick<RaceSpec, 'ratio' | 'spread' | 'band' | 'duel'>;

export const TIERS: Record<'car' | 'bike', Tier[]> = {
  car: [
    { ratio: 1.25, spread: 0.12, band: 0.9 },
    { ratio: 1.17, spread: 0.08, band: 0, duel: { push: 0.21, ease: 0.08, pack: 0.14 } },
    { ratio: 0.978, spread: 0.1, band: 0, duel: { push: 0.03, ease: 0, pack: 0.2 } },
  ],
  bike: [
    { ratio: 1.2, spread: 0.12, band: 0.9 },
    { ratio: 1.02, spread: 0.07, band: 0, duel: { push: 0.15, ease: 0.1, pack: 0.14, chase: 0.7 } },
    { ratio: 0.9, spread: 0.09, band: 0, duel: { push: 0.06, ease: 0, pack: 0.18, chase: 0.7 } },
  ],
};

const LEVEL = [
  'Easy: a relaxed field.',
  'Medium: a quick field.',
  'Hard: only the quickest beat the leader.',
];
const LEAN = [8, 0, -10];
const MIXED: VehicleKind[] = ['sports', 'hatchback', 'sedan'];
const field = (bike: boolean, tier: number, seed: number): Racer[] =>
  pickField(bike ? RIDERS : DRIVERS, RIVALS, tier * 5 + seed).map((r, i) => (bike ? r : { ...r, kind: tier ? 'sports' : MIXED[i] }));

const venues: [string, Venue][] = [];

function upgrade(list: Activity[], { sites }: PackWorld) {
  venues.length = 0;
  for (const a of list) {
    if ((a.kind !== 'street_race' && a.kind !== 'bike_race') || a.pack) continue;
    const stock = a.plan, bike = a.kind === 'bike_race';
    const base = stock(a.at, 0, rngFrom(a.id));
    if (!base?.course || !base.vehicle) continue;
    const tier = Math.min(2, Math.max(0, Number(/(\d+)$/.exec(a.id)?.[1] ?? 0)));
    const tune = TIERS[bike ? 'bike' : 'car'][tier];
    const track = makeTrack(sites, base.course, bike);
    const purse = base.reward + (base.bonus ?? kit.five(base.reward * 0.5));
    a.reward = purse;
    a.description = describe(a.description, LEVEL[tier], tier === 2 ? `Hold Shift on the straights to ${bike ? 'sprint' : 'boost'}.` : bike ? 'Hold Shift to sprint.' : tier ? 'Hold Shift to boost.' : '');
    leanings.set(a.id, LEAN[tier]);
    const last = track.lap(baseForm(track, base.vehicle.kind)) * tune.ratio * (1 + tune.spread);
    const time = Math.ceil(Math.max(last * [1.6, 1.4, 1.3][tier] + 10, track.length / (bike ? 6.2 : 14.5) + 12));
    const spec = (p: Plan, n: number, again: boolean): RaceSpec => ({
      rematch: true, again,
      course: p.course!, track: p.course === base.course ? track : undefined, bike, ...tune, field: field(bike, tier, Math.max(0, n)),
      purse, time, vehicle: p.vehicle!.kind, color: p.vehicle!.color, steps: p.steps, finale: p.finale,
    });
    let raced = 0;
    venues.push([a.id, venueOf(track, bike, field(bike, tier, 0))]);
    a.plan = (from, n, rng) => {
      const p = stock(from, n, rng);
      if (!p?.course || !p.vehicle) return p;
      const again = takesRematch(a.id);
      if (!again) raced = n;
      return racePlan(sites, spec(p, raced, again));
    };
  }
}

function describe(text: string, level: string, hint: string) {
  const tail = `${level} Prize money goes by finishing place.${hint ? ` ${hint}` : ''}`;
  const out = text.replace(/of checkpoints/, `against ${RIVALS} rivals`).replace(/(An easy first run\. |Fast ghost\. )?(Hold Shift to pedal harder\. )?Beat the ghost for a bonus\./, tail);
  return out.includes(tail) ? out : `${out} ${tail}`;
}

export default definePack({
  patch: upgrade,
  setup(h) {
    const { ctx } = h;
    handRoles(ctx.services?.pedestrians);
    watchCooldown(ctx); watchDashes(h);
    ctx.events.on('activity:start', () => { hideResults(); dropRematch(); clearLeavers(); });
  },
  update(dt, host) {
    for (const [id, v] of venues.splice(0)) keepGrid(host, id, v);
    tickCooldown(dt); tendGrids(dt); tendDash(dt, host);
    ageResults(dt); ageRematch(dt, host); tickLeavers(dt);
  },
});
