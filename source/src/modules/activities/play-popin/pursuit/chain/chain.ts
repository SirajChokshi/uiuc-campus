import { NO_CHAIN } from '../../../peaceful-missions/jobs/patrol.ts';
import { jobAllowed } from '../../../peaceful-missions/jobs/variants.ts';
import type { XZ } from '../../../../../core/data.ts';
import type { Appearance } from '../../../../characters/api.ts';
import type { VehicleKind } from '../../../../vehicles/api.ts';
import type { Rng } from '../../../packs/jobs/roads.ts';
import { clamp, driveTime, hardness, mix } from '../../../packs/jobs/rules.ts';
import { pick } from '../../../sites.ts';
import type { CaseKind, DriveStyle, Reach, StopHow } from '../api.ts';
import type { Atlas, CaseSpec, Chain, Ledger, Outcome, Persona, Place, Slot } from '../contract.ts';
import { bare, BOSSES, CAST, DISPATCH, PAINTS, schemeOf, traits } from './cast.ts';
import { callFor, SIGNOFF } from './dispatch.ts';
import { bandOf, driveBetween, REACH, reachOf, suits } from './places.ts';

interface Info { title: string; style: DriveStyle; pace: number; toughness: number; bails: number; tip: string; cars: VehicleKind[];   par: number }
export const INFO: Record<CaseKind, Info> = {
  speeder: { title: 'Speeder', style: 'straight', pace: 1.12, toughness: 1, bails: 0, tip: 'A show-off. Beat them to their finish line or spin them out', cars: ['sports', 'sedan'], par: 50 },
  dodger: { title: 'Dodger', style: 'twisty', pace: 0.95, toughness: 0.9, bails: 1, tip: 'Skittish. Creep up slowly, then corner them in the side streets', cars: ['hatchback'], par: 60 },
  getaway: { title: 'Getaway', style: 'direct', pace: 1, toughness: 1, bails: 0.3, tip: 'Chase them, or beat them to their hideout', cars: ['van', 'pickup'], par: 60 },
  split: { title: 'Accomplices', style: 'twisty', pace: 1, toughness: 0.9, bails: 0.3, tip: 'Pick one: the loot or the lookout', cars: ['sedan', 'hatchback'], par: 60 },
  stakeout: { title: 'Stakeout', style: 'direct', pace: 1.05, toughness: 1, bails: 0.4, tip: 'Stay back and follow them to the meetup', cars: ['sedan', 'suv'], par: 110 },
  sting: { title: 'Sting', style: 'direct', pace: 1.05, toughness: 1, bails: 0.4, tip: 'Lie in wait and spring the trap as they arrive', cars: ['van', 'suv'], par: 80 },
  finale: { title: 'Ringleader', style: 'direct', pace: 1.08, toughness: 1.6, bails: 1, tip: 'Everything you’ve learned, all at once. Bring down the boss', cars: ['suv', 'sports'], par: 170 },
};

export const caseCount = (level: number) => (level <= 4 ? 3 : 4);
export const backupCount = (level: number) => (level <= 4 ? 1 : 2);

const ROTATION: [CaseKind, CaseKind, CaseKind][] = [
  ['speeder', 'stakeout', 'split'], ['dodger', 'sting', 'getaway'], ['getaway', 'split', 'stakeout'],
  ['speeder', 'sting', 'dodger'], ['dodger', 'split', 'sting'], ['getaway', 'stakeout', 'speeder'],
];
const SPREAD: Reach[][] = [['near', 'mid', 'far'], ['near', 'far', 'mid'], ['mid', 'near', 'far'], ['mid', 'far', 'near'], ['far', 'near', 'mid']];
const SPREAD4: Reach[][] = [['near', 'mid', 'far', 'mid'], ['near', 'far', 'mid', 'near'], ['mid', 'near', 'far', 'mid'], ['far', 'near', 'mid', 'far'], ['mid', 'far', 'near', 'mid']];

export function lineup(level: number, turn: number, rng: Rng): Slot[] {
  const n = Math.max(0, Math.floor(turn)), [open, plot, twist] = ROTATION[n % ROTATION.length];
  if (caseCount(level) === 3) {
    const r = SPREAD[n % SPREAD.length];
    return [{ kind: open, reach: r[0] }, { kind: plot, reach: r[1] }, { kind: 'finale', reach: r[2] }];
  }
  const r = SPREAD4[n % SPREAD4.length], [a, b] = rng() < 0.5 ? [plot, twist] : [twist, plot];
  return [{ kind: open, reach: r[0] }, { kind: a, reach: r[1] }, { kind: b, reach: r[2] }, { kind: 'finale', reach: r[3] }];
}

export const edgeOf = (l: Ledger) => clamp(l.leads - l.alarms - l.escapes, -3, 4);

const ORDER: Reach[] = ['near', 'mid', 'far'];
const PLOT = (k: CaseKind) => k === 'stakeout' || k === 'sting';

export function bend(slot: Slot, slots: readonly Slot[], l: Ledger): Slot {
  if (!l.results.length) return slot;
  const edge = edgeOf(l), free = (k: CaseKind) => !slots.some((s) => s.kind === k);
  let { kind } = slot;
  if (kind !== 'finale') {
    if (edge >= 2 && !PLOT(kind)) kind = (['sting', 'stakeout'] as CaseKind[]).find(free) ?? kind;
    else if (edge <= -1 && PLOT(kind)) kind = (['getaway', 'split', 'dodger', 'speeder'] as CaseKind[]).find(free) ?? kind;
  }
  return { kind, reach: slot.reach };
}

export function lean(reach: Reach, edge: number): Reach | [number, number] {
  const [lo, hi] = REACH[reach], mid = (lo + hi) / 2;
  return edge >= 1 ? [lo, mid] : edge <= -1 ? [mid, hi] : reach;
}

const STYLE: Record<StopHow, number> = { pit: 1, pin: 1, box: 1, wreck: 0.72, roadblock: 0.9, backup: 0.8, ambush: 1, trap: 1, caught: 1, foot: 0.95 };

export function caseScore(o: Outcome, seconds: number, par = 50) {
  if (!o.caught) return clamp(0.2 + (o.bonus ?? 0) * 0.3, 0.1, 0.3);
  const quick = clamp(1 - (seconds - par) / (par * 1.5), 0.3, 1);
  const b = clamp(o.bonus ?? 0, -0.5, 0.5);
  return clamp(0.25 + 0.4 * STYLE[o.how ?? 'caught'] + 0.22 * quick + (b < 0 ? b * 1.5 : b), 0.35, 1);
}

export const parOf = (s: CaseSpec, o: Outcome) => s.distance / 11 + INFO[s.kind].par * mix(1.15, 0.95, hardness(s.level)) + (o.how === 'foot' && s.kind !== 'finale' ? 25 : 0);

export const allowance = (count: number, l: Ledger) => (count >= 4 && l.leads - l.alarms >= 2 ? 2 : 1);

export interface Thread { edge: number;   before: CaseKind[];   grudge: boolean; spare: number }
const threads = new WeakMap<CaseSpec, Thread>();
export const threadOf = (s: CaseSpec, l: Ledger): Thread => threads.get(s) ?? { edge: edgeOf(l), before: l.results.map((r) => r.kind), grudge: false, spare: s.index < s.count - 1 ? allowance(s.count, l) - l.escapes : 0 };

export function makeChain(atlas: Atlas, level: number, turn: number, rng: Rng, home: XZ, only?: CaseKind[]): Chain {
  if (!jobAllowed('jobs-pursuit')) return NO_CHAIN;
  const fixed = !!only?.length, n = Math.max(0, Math.floor(turn));
  const slots: Slot[] = fixed ? only!.map((kind, i) => ({ kind, reach: i ? ORDER[i % 2] : 'near' })) : lineup(level, turn, rng);
  const used: Place[] = [], cast = new Set<string>(), paints = new Set<string>(), played: CaseSpec[] = [];
  const boss = BOSSES[n % BOSSES.length];
  const k = hardness(level);

  const draw = (kind: CaseKind): Persona => {
    const fresh = CAST.filter((c) => !cast.has(c.name)), pool = fresh.length ? fresh : CAST;
    const fit = pool.filter((c) => traits(c).roles?.includes(kind));
    const from = fit.length ? fit : pool, lead = from.filter((c) => traits(c).roles?.[0] === kind);
    const list = lead.length ? lead : from;
    const who = list[(n + Math.floor(rng() * list.length)) % list.length];
    cast.add(who.name);
    return who;
  };
  const actor = (who: Persona, kind: CaseKind, car?: VehicleKind, paint?: string) => {
    const t = traits(who);
    let color = paint ?? t.paint ?? pick(PAINTS, rng);
    if (paints.has(color)) color = PAINTS.find((c) => !paints.has(c)) ?? color;
    paints.add(color);
    const look: Appearance = { seed: [...who.name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 1e6, 7), outfit: 'casual', shirt: color, backpack: false };
    const own = t.car && (INFO[kind].cars.includes(t.car) || !['speeder', 'dodger'].includes(kind)) ? t.car : undefined;
    return { who, car: car ?? own ?? pick(INFO[kind].cars, rng), color, look };
  };

  return {
    slots, backup: backupCount(level),
    next(i, from, l) {
      if (!slots[i]) return null;
      const want = fixed ? slots[i] : bend(slots[i], slots, l);
      const { kind } = want, info = INFO[kind], isBoss = kind === 'finale';
      const edge = l.results.length || l.leads || l.alarms ? edgeOf(l) : 0;
      let place = atlas.pick(kind, from, lean(want.reach, edge), rng, used, home), asked = want.reach;
      if (place && edge && !suits(atlas, place, kind)) place = atlas.pick(kind, from, want.reach, rng, used, home) ?? place;
      if (!place) return null;
      if (atlas.big && !suits(atlas, place, kind)) for (const r of ORDER) {
        if (r === want.reach || Math.abs(ORDER.indexOf(r) - ORDER.indexOf(want.reach)) > 1) continue;
        const alt = atlas.pick(kind, from, r, rng, used, home);
        if (alt && suits(atlas, alt, kind)) {
          const j = slots.findIndex((q, m) => m > i && q.reach === r);
          if (j > i) slots[j] = { ...slots[j], reach: want.reach };
          place = alt; asked = r; break;
        }
      }
      used.push(place);
      const distance = driveBetween(atlas, from, place.stop.center), [lo, hi] = bandOf(atlas, asked);
      const reach = distance >= lo && distance <= hi ? asked : reachOf(atlas, distance);
      slots[i] = { kind, reach };

      const lost = l.results.map((r, j) => (r.caught ? undefined : played[j])).filter((s): s is CaseSpec => !!s).at(-1);
      const main = isBoss ? actor(boss.who, kind, boss.car, boss.paint) : actor(draw(kind), kind);
      const partner = actor(isBoss && lost ? lost.who : draw(kind === 'finale' ? 'split' : kind), isBoss ? 'split' : kind, isBoss && lost ? lost.car : undefined);
      const ramp = slots.length > 1 ? i / (slots.length - 1) : 0;
      const spare = i < slots.length - 1 ? allowance(slots.length, l) - l.escapes : 0;
      const up = Math.max(0, edge), down = Math.max(0, -edge);
      const base = isBoss ? 2 + (level >= 6 ? 1 : 0) : (level >= 4 ? 1 : 0) + (level >= 8 ? 1 : 0) + (i > 0 && level >= 2 ? 1 : 0);
      const spec: CaseSpec = {
        ...main, partner, kind, index: i, count: slots.length, level, reach, title: info.title, tip: info.tip, place, distance,
        dispatch: callFor(kind, main.who, place.name, place.setting, reach, n + i + Math.floor(rng() * 3), { edge, escaped: lost?.who.name ?? '', left: spare }, boss),
        time: Math.round(driveTime(distance, level, 8, 10, 40) + up * 5 - down * 3 + (kind === 'sting' || kind === 'stakeout' ? 10 : 0)),
        style: info.style,
        pace: info.pace * (1 + 0.04 * ramp) * (1 - 0.025 * up + 0.03 * down),
        toughness: info.toughness * mix(0.9, 1.2, k) * (1 + 0.08 * ramp) * (1 - (isBoss ? 0.1 : 0.06) * edge),
        worn: Math.min(up, 3) * (isBoss ? 0.1 : 0.08),
        bails: rng() < info.bails + (info.bails > 0 && info.bails < 1 ? 0.15 * down - 0.1 * up : 0),
        tricks: clamp(base + (down >= 1 ? 1 : 0) + (isBoss && down >= 2 ? 1 : 0) - (up >= 2 ? 1 : 0), 0, 4),
      };
      played[i] = spec;
      threads.set(spec, { edge, before: l.results.map((r) => r.kind), grudge: isBoss && !!lost, spare });
      return spec;
    },
    forgives: (s, l) => s.index < s.count - 1 && l.escapes < allowance(s.count, l),
    score: (s: CaseSpec, o, t) => caseScore(o, t, parOf(s, o)),
    closing(l: Ledger, last) {
      const got = l.results.filter((r) => r.caught).length, all = got === l.results.length;
      const parts = [l.results.length > 1 ? (all ? `All ${got} caught` : `${got} of ${l.results.length} caught`) : `${bare(last.who.name)} caught`];
      if (l.leads) parts.push(`${l.leads} lead${l.leads > 1 ? 's' : ''}`);
      if (last.kind !== 'finale') return { note: parts.join(' · '), finale: [DISPATCH, SIGNOFF[n % SIGNOFF.length]] };
      const edge = edgeOf(l);
      return { note: parts.join(' · '), finale: [bare(last.who.name), edge >= 2 ? schemeOf(last.who).beaten : last.who.yield] };
    },
  };
}
