
import type { XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Interaction } from '../../../core/interactions.ts';
import type { MenuItem } from '../../hud/api.ts';
import type { FloorSurvey, InteriorFloor, InteriorLayout } from '../api.ts';
import { liftStops, noteStops } from '../fix/cores-lifts.ts';
import { offPavilionStair } from '../fix/onward-pavilions.ts';
import { comeOff } from '../gen/stairs.ts';
import { notePrompt, promptOf } from '../fix/leave-ids.ts';
import { returnLabel } from '../gameplay/floor-travel.ts';
import { backThrough, gap, levelOf, type HeroHop, type HeroSpec, type Place } from '../hero-spec.ts';
import { cabsOf, readStops } from '../int-interiors/elevator-ride.ts';
import { forgetBacks, noteBack } from '../hero-survey.ts';
import { endRides, handover, rideEnds } from '../int-interiors/way-down.ts';
import { floorLabel, type PLink, type Plan } from '../plan.ts';
import { fillOf } from '../sc-fill/spec.ts';
import { nearestFloor } from '../prepare.ts';
import { usualRides } from '../sc-fill/travel.ts';
import { noteLift, ridesHome, walksTo } from './stack-home.ts';
import { coreStand } from './staircore-plan.ts';
import { liftOn as liftOnFloor, shaftOf } from './beside-plan.ts';
import { aligned } from './stack-align.ts';
import { clearLowered } from './stack-clear.ts';
import { floorStop, levelStop } from './stack-label.ts';
import { rideEnd } from './stack-land.ts';
import { isBeyond, noteBeyond, setBeyond } from './stack-lift.ts';
import { ASIDE, bankAt, banksOf, joins, loneStops, shaftStops, type Bank, type ShaftStop } from './stack-shaft.ts';
import { hostShaftEnds, nearStops, nearerEnd } from './stack-near.ts';
import { holdLifts, isRecorded, keepLifts, rejoin, twinSpot } from './stack-wells.ts';
import { coreDoor, doorShut } from './staircore-spec.ts';
import { offWells, standOf, wellFor, wellsOn } from './walkstair-plan.ts';

const REACH = 2;
const TWIN = 15;
const RADIUS = 2.3;

interface Hosted { spec: HeroSpec; broken: boolean; e?: { extra?: Record<string, unknown> } }
interface Ready { b: { id: string; baseY?: number }; L: InteriorLayout; units: { level: number }[] }
interface Live { plan: Plan; y: number; off: (() => void)[]; info: { survey?: FloorSurvey }; R: Ready }
interface Spot { at: XZ; y: number; yaw: number }
interface Service {
  heroes?: { of(id: string): readonly Hosted[]; host(id: string, k?: HeroHop): Hosted | null; inward?(k: HeroHop): unknown; values?(): Iterable<Hosted> };
  live: Live | null;
  hero?: Hosted | null;
  homesIn?: Map<string, unknown>;
  ready?(id: string): Promise<Ready>;
  travel?(level: number, o: { at?: XZ; yaw?: number; link?: { kind: string; at: XZ } }): Promise<void>;
  arrive?(l: Live, s: Spot): Promise<void>;
  spot?(l: Live, p: XZ, yaw: number): Spot;
  site?: { far?: { visit?: { spec: HeroSpec } | null } };
  wire?(l: Live): void;
  returns?(l: Live, landed?: HeroHop): void;
  free(): boolean;
  go(fn: () => Promise<unknown>, sound?: string): void;
  serial<T>(fn: () => Promise<T>): Promise<T>;
  enterHero(h: Hosted, o: object, via: Place): Promise<boolean>;
}

const labelOf = (q: Interaction) => (typeof q.label === 'string' ? q.label : q.label());
const spotOf = (q: Interaction): XZ | null => { const a = typeof q.at === 'function' ? q.at() : q.at; return a ? [a.x, a.z] : null; };
const SIGHT = 8;

export function twinOf(hops: readonly HeroHop[], at: XZ): HeroHop | undefined {
  let best: HeroHop | undefined, d = TWIN;
  for (const k of hops) {
    if (!k.leave || k.kind !== 'elevator' || k.to.level === k.at.level) continue;
    const e = Math.min(gap(k.at.at, at), gap(k.to.at, at));
    if (e < d) { d = e; best = k; }
  }
  return best;
}

export function waysBack(hops: readonly HeroHop[], L: InteriorLayout, level: number, here: XZ): HeroHop[] {
  const f = L.floors.find((q) => q.level === level), own = hops.filter((k) => k.leave && nearestFloor(L, k.to.level) === f);
  return (own.length ? own : hops.filter((k) => k.leave)).slice().sort((a, b) => gap(a.to.at, here) - gap(b.to.at, here));
}

export function withStop(items: MenuItem[], levels: number[], level: number, stop: MenuItem): MenuItem[] {
  const i = levels.findIndex((n) => n < level), out = items.slice();
  out.splice(i < 0 ? out.length : i, 0, stop);
  return out;
}

export const backNear = (spots: readonly XZ[], here: XZ) => spots.some((s) => gap(s, here) <= REACH);

function recording<T>(ctx: Ctx, fn: () => T): { r: T; added: Interaction[]; offs: Map<Interaction, () => void> } {
  const I = ctx.interactions, had = Object.hasOwn(I, 'add'), add = I.add, added: Interaction[] = [], offs = new Map<Interaction, () => void>();
  I.add = (q) => { added.push(q); const off = add.call(I, q); offs.set(q, off); return off; };
  try { return { r: fn(), added, offs }; } finally { if (had) I.add = add; else delete (I as Partial<typeof I>).add; }
}

export function hostReturns(ctx: Ctx, svc: object) {
  returnsOf(ctx, svc);
  hostShaftEnds(ctx, svc);
}

function returnsOf(ctx: Ctx, svc: object) {
  const I = svc as Service;
  if (!I.returns || !I.heroes || !ctx.interactions) return;
  const returns = I.returns.bind(I), wire = I.wire?.bind(I);
  const home = (h: Hosted, k: HeroHop) => I.go(() => I.serial(() => I.enterHero(h, {}, backThrough(k))), k.kind === 'elevator' ? 'elevator_ding' : 'door_metal');

  const offer = (l: Live, h: Hosted, k: HeroHop, at: XZ, priority: number) => {
    const to = backThrough(k), label = returnLabel(h.spec, ctx.assets?.get(h.spec.id), k, to, l.plan.floor.level);
    noteBack(l.info.survey, h as unknown as Parameters<typeof noteBack>[1], { at, radius: RADIUS, label, to });
    const q: Interaction = notePrompt({ label, at: { x: at[0], y: l.y, z: at[1] }, radius: RADIUS, priority, enabled: () => I.live === l && I.free(), run: () => home(h, k) }, k);
    l.off.push(ctx.interactions.add(q));
    if (priority < 1) l.off.push(ctx.interactions.add({ ...q, action: 'vehicle' }));
  };

  let riding = false;
  endRides((hosts, L, from, f, ride) => (riding && ride.kind === 'elevator' ? null : nearerEnd(rideEnd(hosts, L, from, f, ride, (k) => !!I.heroes!.inward?.(k)), hosts, L, f, ride)));
  const cabsIn = (h: Hosted) => { const c = cabsOf(h.spec); return c.length ? c : readStops(h.e?.extra?.interior, h.spec); };
  const banks = (h: Hosted) => banksOf(h.spec, cabsIn(h).map((c) => ({ shaft: c.shaft, level: c.level, at: [c.x, c.z] as XZ, y: c.y, yaw: c.yaw })), (k) => !!I.heroes!.inward?.(k));
  const joined = (h: Hosted | null | undefined, R: Ready) => !!h?.spec.partial && !h.broken && !R.units.length && !fillOf(h.spec) && !!I.travel;
  const liftOn = (P: Plan, at: XZ, reach = 6) => {
    let best: PLink | undefined, d = reach;
    for (const k of P.links) if (k.kind === 'elevator') {
      const e = gap(P.frame.toWorld(...k.at), at);
      if (e < d) { d = e; best = k; }
    }
    return best;
  };
  const stepOut = async (l: Live, at: XZ, reach = 6) => {
    const k = liftOn(l.plan, at, reach);
    if (!k || !I.arrive || !I.spot) return;
    const s = offPavilionStair(l.plan, k, comeOff(l.plan, k));
    await I.arrive(l, I.spot(l, s.at, s.yaw));
  };
  const shaft = (h: Hosted, R: Ready, b: Bank, from?: { level: number; at: XZ; served?: number[] }) => {
    const hosts = I.heroes!.of(R.b.id).filter((q) => !q.broken && q.spec.partial);
    if (!I.homesIn?.has(R.b.id)) holdLifts(R.L, hosts);
    for (const f of R.L.floors) if (isRecorded(f) && !levelOf(h.spec, f.level)) rejoin(R.L, f, hosts, true);
    if (!I.homesIn?.has(R.b.id)) keepLifts(R.L, hosts);
    if (from && !joins(h, hosts, R.L, b, from)) return null;
    const out = shaftStops(h, hosts, R.L, b, from, I.homesIn?.has(R.b.id) ? ASIDE : undefined), came = cameFrom.get(b);
    if (!came) return out;
    for (const [level, at] of came) if (!out.some((s) => s.level === level)) out.push({ level, at });
    return out.sort((p, q) => q.level - p.level);
  };

  const lifter = (id: string) => I.heroes!.host(id) ?? I.heroes!.of(id).find((e) => !e.broken && e.spec.partial && banksKept(e).length > 0) ?? null;
  const cameFrom = new WeakMap<Bank, Map<number, XZ>>();
  const layouts = new Map<string, Ready>(), asked = new Set<string>();
  const rides = new WeakMap<Bank, Map<string, HeroHop>>(), kept = new WeakMap<HeroSpec, { n: number; b: Bank[] }>();
  const banksKept = (h: Hosted) => {
    const n = h.spec.hops.length + cabsIn(h).length, had = kept.get(h.spec);
    if (had?.n === n) return had.b;
    const b = banks(h);
    kept.set(h.spec, { n, b });
    return b;
  };
  const prepare = (spec: HeroSpec) => {
    if (!I.ready || !spec.partial || fillOf(spec) || asked.has(spec.b.id)) return;
    asked.add(spec.b.id);
    I.ready(spec.b.id).then((q) => { layouts.set(spec.b.id, q); }, () => {}).finally(() => asked.delete(spec.b.id));
  };
  setBeyond(prepare, (spec, level, at) => {
    const h = lifter(spec.b.id);
    if (!h || h.spec !== spec || !spec.partial || fillOf(spec) || !I.ready || !I.travel) return [];
    const R = layouts.get(spec.b.id);
    if (!R) { prepare(spec); return []; }
    if (!joined(h, R)) return [];
    const b = bankAt(banksKept(h), at), own = b?.authored.get(level);
    if (!b || !own) return [];
    let made = rides.get(b);
    if (!made) rides.set(b, (made = new Map()));
    const all = shaft(h, R, b) ?? [];
    const others = b.cabs?.size ? all.filter((s) => s.own && s.level !== level).map((s) => {
      const key = `${level}:${s.level}`, ride = made!.get(key) ?? { id: `shaft:${level}:${s.level}`, kind: 'elevator' as const, label: '', at: own, to: s.own!, leave: false, exact: true };
      made!.set(key, ride);
      return { level: s.level, y: s.own!.y, label: floorLabel(levelOf(spec, s.level)!.floor), ride };
    }) : [];
    return [...others, ...all.filter((s) => !s.own && s.level !== level && (s.hop || cameFrom.get(b)?.has(s.level) || joins(h, I.heroes!.of(R.b.id), R.L, b, { level: s.level, at: s.at }))).map((s) => {
      const f = nearestFloor(R.L, s.level), y = (R.b.baseY ?? 0) + f.y, key = `${level}:${s.level}`;
      let ride = s.hop ?? made!.get(key);
      if (!ride) made!.set(key, (ride = noteBeyond({ id: `shaft:${level}:${s.level}`, kind: 'elevator', label: '', at: own, to: { at: s.at, y, yaw: own.yaw, level: s.level }, leave: true, exact: false })));
      return { level: s.level, y, label: s.hop ? levelStop(spec, s.hop) : floorStop(spec, s.level, floorLabel(f)), ride };
    })];
  });

  I.returns = (l, landed) => {
    layouts.set(l.R.b.id, l.R);
    const rode = isBeyond(landed);
    if (landed?.kind === 'elevator' && landed.leave && landed.at.level !== landed.to.level && (rode || joined(lifter(l.R.b.id), l.R))) void stepOut(l, landed.to.at, rode ? 6 : TWIN);
    const { added, offs } = recording(ctx, () => returns(l, rode ? undefined : landed));
    const h = I.heroes!.host(l.R.b.id, landed);
    if (!h?.spec.partial || (!landed && I.site?.far?.visit?.spec === h.spec)) return;
    const P = l.plan, hops = h.spec.hops.filter((k) => k.leave && !doorShut(k) && !I.heroes!.inward?.(k)), p = ctx.services.player.position, here: XZ = [p.x, p.z];
    const ways = waysBack(hops, l.R.L, P.floor.level, here);
    if (!ways.length) return;
    const backs = added.filter((q) => !!promptOf(q) || /^Back to/.test(labelOf(q)));
    const home = new Set(hops.map((k) => nearestFloor(l.R.L, k.to.level).level)), own = home.has(P.floor.level);
    const homeward = ridesHome(P, l.R.L, here, home, (k, n) => !!rideEnds(I.heroes!.of(l.R.b.id), l.R.L, P.floor.level, nearestFloor(l.R.L, n), { kind: k.kind, at: P.frame.toWorld(...k.at) }));
    const filled = !usualRides(l.R.L, P.floor.level);
    if (!own && homeward && !filled) {
      for (const q of backs.splice(0)) offs.get(q)?.();
      forgetBacks(l.info.survey);
    }
    let seen = false;
    for (const k of ways) {
      const at = twinSpot(P, k);
      if (!at) continue;
      const label = returnLabel(h.spec, ctx.assets?.get(h.spec.id), k, backThrough(k), P.floor.level);
      const q = backs.find((e) => promptOf(e) === k.id) ?? backs.find((e) => !promptOf(e) && labelOf(e) === label);
      if (!q) { offer(l, h, k, at, 1); backs.push(notePrompt({ label, at: { x: at[0], y: l.y, z: at[1] }, run() {} }, k)); }
      else {
        q.at = { x: at[0], y: l.y, z: at[1] };
        l.off.push(ctx.interactions.add({ ...q, action: 'vehicle', priority: 0.5 }));
        noteBack(l.info.survey, h as unknown as Parameters<typeof noteBack>[1], { at, radius: RADIUS, label, to: backThrough(k) });
      }
      if (gap(at, here) < SIGHT) seen = true;
    }
    const spots = backs.map(spotOf).filter((s): s is XZ => !!s);
    const walked = !!landed && wellsOn(P.floor).some((w) => w.id === landed.id);
    if (walked || rode || seen || coreDoor(landed) || backNear(spots, here) || homeward) return;
    const doors = hops.filter((k) => nearestFloor(l.R.L, k.to.level) === P.floor).flatMap((k) => {
      const core = coreStand(P, k), w = wellFor(P.floor, k);
      return core ? [P.frame.toWorld(...core)] : w ? [standOf(w)] : [];
    });
    if (walksTo(P, here, [...spots, ...doors])) return;
    const q = P.frame.toLocal(...here), s = offWells(P, q), at = P.frame.toWorld(...s);
    offer(l, h, landed && hops.includes(landed) ? landed : ways[0], at, 0.5);
  };

  const rideTo = (l: Live, h: Hosted, s: ShaftStop, from: { level: number; at: XZ }) => {
    if (s.end) {
      const b = bankAt(banksKept(h), s.own?.at ?? rideEnd([h], l.R.L, from.level, nearestFloor(l.R.L, s.level), { kind: 'elevator', at: s.at })?.to.at ?? s.at);
      if (b) cameFrom.set(b, (cameFrom.get(b) ?? new Map<number, XZ>()).set(from.level, liftOnFloor(l.plan.floor, from.at)));
    }
    if (s.own) { const to = s.own; I.go(() => I.serial(() => I.enterHero(h, {}, to)), 'elevator_ding'); return; }
    I.go(() => I.serial(async () => {
      if (I.live !== l) return;
      if (!I.homesIn?.has(l.R.b.id)) keepLifts(l.R.L, I.heroes!.of(l.R.b.id).filter((e) => !e.broken && e.spec.partial));
      const f = nearestFloor(l.R.L, s.level);
      if (!s.end && !s.hop) {
        riding = true;
        try { await I.travel!(s.level, { link: { kind: 'elevator', at: s.at } }); } finally { riding = false; }
        return;
      }
      riding = true;
      try { await I.travel!(f.level, { link: { kind: 'elevator', at: s.at } }); } finally { riding = false; }
      if (I.live && I.live !== l) await stepOut(I.live, s.at);
    }), 'elevator_ding');
  };

  if (!wire) return;
  I.wire = (l) => {
    if (joined(lifter(l.R.b.id), l.R) && !I.homesIn?.has(l.R.b.id)) holdLifts(l.R.L, I.heroes!.of(l.R.b.id).filter((e) => !e.broken && e.spec.partial));
    const { added } = recording(ctx, () => wire(l));
    if (aligned(l.R.L)) clearLowered(ctx, l);
    const h = lifter(l.R.b.id);
    if (!h?.spec.partial || l.R.units.length) return;
    const hops = h.spec.hops.filter((k) => k.leave && !I.heroes!.inward?.(k)), P = l.plan, L = l.R.L;
    const here = P.floor.level, all = joined(h, l.R) ? banksKept(h) : [];
    if (joined(h, l.R)) layouts.set(l.R.b.id, l.R);
    for (const k of P.links) {
      if (k.kind !== 'elevator') continue;
      const at = P.frame.toWorld(...k.spot);
      const q = added.find((e) => { const s = spotOf(e); return labelOf(e) === 'Take elevator' && !!s && gap(s, at) < 0.01; });
      if (!q) continue;
      const twin = twinOf(hops, P.frame.toWorld(...k.at));
      const served = [...liftStops(L, P, k, !!I.homesIn?.has(l.R.b.id))].map((i) => L.floors[i].level).sort((a, b) => b - a);
      const from = { level: here, at: shaftOf(P.floor, P.frame.toWorld(...k.at)), served }, bank = bankAt(all, from.at, here, I.homesIn?.has(l.R.b.id) ? ASIDE : undefined) ?? bankAt(all, from.at, undefined, ASIDE);
      const free = joined(h, l.R) && I.site?.far?.visit?.spec !== h.spec, joinedTo = bank && free ? shaft(h, l.R, bank, from) : null;
      const lone = () => nearStops(L, from, loneStops(I.heroes!.of(l.R.b.id).filter((e) => !e.broken), L, from));
      const whole = joinedTo ?? (free && !twin ? lone() : null);
      if (whole) {
        const stops = () => {
          let now = (joinedTo && bank ? shaft(h, l.R, bank, from) : null) ?? lone();
          const end = now.find((s) => s.end);
          if (end) {
            const to = rideEnd([h], L, here, nearestFloor(L, end.level), { kind: 'elevator', at: end.at }), b = to && bankAt(banksKept(h), to.to.at);
            if (b) now = [...now.filter((s) => !s.end), ...(shaft(h, l.R, b) ?? []).filter((s) => s.level !== here && s.own).map((s) => ({ ...s, end: true }))].sort((p, q) => q.level - p.level);
          }
          const levels = now.filter((s) => s.level !== here).map((s) => s.level);
          noteStops(k, levels);
          const w = l.info.survey?.ways.find((e) => e.kind === 'elevator' && gap(e.land, at) < 0.01);
          if (w) w.stops = levels;
          return now;
        };
        const open = () => ctx.services.hud.menu('Elevator', stops().map((s): MenuItem => {
          const f = L.floors.find((e) => e.level === s.level);
          const label = s.own || (joinedTo && bank?.authored.has(s.level)) ? floorLabel(levelOf(h.spec, s.level)!.floor) : s.hop || (joinedTo && bank?.left.has(s.level)) ? levelStop(h.spec, (s.hop ?? bank!.left.get(s.level))!) : floorStop(h.spec, s.level, floorLabel(f ?? ({ level: s.level } as InteriorFloor)));
          return s.level === here ? { label, detail: 'You are here', disabled: true, run: () => {} } : { label, run: () => rideTo(l, h, s, from) };
        }));
        stops();
        noteLift(k, () => {
          const now = stops().filter((s) => s.level !== here);
          return { levels: now.map((s) => s.level), inside: now.some((s) => !!s.own || !!s.end) };
        });
        const first = q.run;
        for (const e of added) if (e.run === first) e.run = open;
        continue;
      }
      const back = twin && !served.includes(twin.at.level) && reaches(l, k, twin, served, h) ? twin : undefined;
      noteLift(k, () => ({ levels: served, inside: !!back }));
      const run = q.run;
      q.run = () => {
        const hud = ctx.services.hud, menu = hud?.menu;
        if (!hud || !menu) return run();
        hud.menu = (t, items, ...rest) => {
          if (items.length !== served.length) return menu.call(hud, t, items, ...rest);
          const named = items.map((it, i) => ({ ...it, label: floorStop(h.spec, served[i], it.label) }));
          if (!back) return menu.call(hud, t, named, ...rest);
          const stop: MenuItem = { label: floorLabel(levelOf(h.spec, back.at.level)?.floor ?? { level: back.at.level } as Parameters<typeof floorLabel>[0]), run: () => home(h, back) };
          return menu.call(hud, t, withStop(named, served, back.at.level, stop), ...rest);
        };
        try { run(); } finally { hud.menu = menu; }
      };
    }
  };
}

function reaches(l: Live, k: PLink, twin: HeroHop, served: number[], h: Hosted) {
  const L = l.R.L, f = L.floors.find((q) => q.level === twin.at.level), here = l.plan.floor.level;
  if (!f) return true;
  const i = L.floors.indexOf(f), d = here < f.level ? -1 : 1;
  let j = i + d;
  while (L.floors[j] && !served.includes(L.floors[j].level) && levelOf(h.spec, L.floors[j].level)) j += d;
  return !!L.floors[j] && served.includes(L.floors[j].level) && !!handover([h], L, here, f, { kind: 'elevator', at: l.plan.frame.toWorld(...k.at) });
}
