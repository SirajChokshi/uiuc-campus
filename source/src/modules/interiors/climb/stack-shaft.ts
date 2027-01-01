
import type { XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout } from '../api.ts';
import { inPoly } from '../geom.ts';
import { backThrough, gap, levelOf, type HeroHop, type HeroSpec, type Place } from '../hero-spec.ts';
import { handover } from '../int-interiors/way-down.ts';
import { nearestFloor } from '../prepare.ts';
import { fittedOf, fitNow, liftOn, shaftOf } from './beside-plan.ts';
import { loneLift, rideEnd } from './stack-land.ts';
import { walksOf } from './walkstair-spec.ts';
import { generatedCore, hadShaft, recordedLinks, whenBuilt } from './stack-wells.ts';
import { doorShut } from './staircore-spec.ts';

const SHAFT = 2.5, MOVED = 5;
export const ASIDE = 12;
const OWN = 8, TWIN = 15;

export interface Bank { hops: HeroHop[]; at: XZ; authored: Map<number, Place>; left: Map<number, HeroHop>; cabs?: Set<number> }
export interface ShaftStop { level: number; at: XZ; own?: Place; hop?: HeroHop; end?: boolean }
interface Hosted { spec: HeroSpec; broken: boolean }
interface Cab { shaft: string; level: number; at: XZ; y: number; yaw: number }

const stem = (id: string) => id.replace(/[\W_]*(m|n|-)?\d+$/, '');
const arrives = (o: HeroHop, h: HeroHop) => !o.leave && o.to.level === h.at.level && gap(o.to.at, h.at.at) < 3;
const sameBank = (o: HeroHop, h: HeroHop) => o.kind === 'elevator' && (gap(o.at.at, h.at.at) < 3 || (stem(o.id) === stem(h.id) && gap(o.at.at, h.at.at) < 10) || arrives(o, h) || arrives(h, o));
const climbs = (k: HeroHop) => k.kind === 'elevator' && k.to.level !== k.at.level;
const apart = (o: HeroHop, h: HeroHop) => !!o.leave && !!h.leave && gap(o.to.at, h.to.at) > TWIN;

export function banksOf(spec: HeroSpec, cabs: readonly Cab[] = [], skip: (k: HeroHop) => boolean = () => false): Bank[] {
  const out: Bank[] = [], hops = spec.hops.filter((k) => climbs(k) && !skip(k));
  for (const h of hops) {
    const b = out.find((q) => q.hops.some((o) => sameBank(h, o)) && !q.hops.some((o) => apart(o, h)));
    if (b) b.hops.push(h); else out.push({ hops: [h], at: h.at.at, authored: new Map(), left: new Map() });
  }
  const cabbed = new Set<Bank>();
  for (const c of cabs) {
    const mates = cabs.filter((m) => m.shaft === c.shaft), off = (b: Bank) => Math.min(...mates.flatMap((m) => b.hops.map((k) => Math.min(gap(k.at.at, m.at), gap(k.to.at, m.at)))));
    let b = out.find((q) => gap(q.at, c.at) < 4) ?? out.filter((q) => !cabbed.has(q) && q.hops.some((k) => k.leave || mates.some((m) => (m.level === k.to.level && gap(k.to.at, m.at) < 4) || (m.level === k.at.level && gap(k.at.at, m.at) < 4))) && off(q) < TWIN).sort((p, q) => off(p) - off(q))[0];
    if (!b) out.push((b = { hops: [], at: c.at, authored: new Map(), left: new Map() }));
    cabbed.add(b);
    b.cabs = new Set(mates.map((m) => m.level));
    for (const m of mates) if (!b.authored.has(m.level)) b.authored.set(m.level, { at: [m.at[0] - Math.sin(m.yaw) * 0.8, m.at[1] - Math.cos(m.yaw) * 0.8], y: m.y, yaw: m.yaw, level: m.level });
  }
  const stops = (b: Bank) => new Set([...b.authored.keys(), ...b.hops.flatMap((k) => (k.leave ? [k.at.level] : [k.at.level, k.to.level]))]);
  const between = (a: Bank, b: Bank) => Math.min(...a.hops.flatMap((k) => [...b.hops.flatMap((o) => [gap(k.at.at, o.at.at), gap(k.to.at, o.to.at), gap(k.at.at, o.to.at)]), ...[...b.authored.values()].map((p) => gap(k.at.at, p.at))]));
  for (const b of [...out]) {
    if (cabbed.has(b) || !b.hops.every((k) => k.leave)) continue;
    const mine = stops(b);
    const to = [...cabbed].filter((c) => c.hops.length && ![...stops(c)].some((n) => mine.has(n)) && !c.hops.some((o) => b.hops.some((k) => apart(o, k))) && between(b, c) < TWIN).sort((p, q) => between(b, p) - between(b, q))[0];
    if (!to) continue;
    to.hops.push(...b.hops);
    out.splice(out.indexOf(b), 1);
  }
  for (const b of out) {
    for (const k of b.hops) if (!k.leave && !b.authored.has(k.to.level) && levelOf(spec, k.to.level)) b.authored.set(k.to.level, k.to);
    for (const k of b.hops) if (!b.authored.has(k.at.level)) b.authored.set(k.at.level, k.leave ? backThrough(k) : k.at);
    for (const k of b.hops) if (k.leave && !doorShut(k) && !b.left.has(k.to.level) && !(cabbed.has(b) && b.authored.has(k.to.level))) b.left.set(k.to.level, k);
  }
  return out;
}

export function bankAt(banks: readonly Bank[], at: XZ, level?: number, reach = OWN): Bank | undefined {
  let best: Bank | undefined, d = Infinity;
  for (const b of banks) {
    const away = level !== undefined && b.left.size > 0;
    let e = !away && gap(b.at, at) < reach ? gap(b.at, at) : Infinity;
    for (const p of b.authored.values()) if (gap(p.at, at) < reach && (!away || b.cabs?.has(p.level))) e = Math.min(e, gap(p.at, at));
    for (const k of b.hops) {
      if (!k.leave) continue;
      const t = away ? gap(k.to.at, at) : Math.min(gap(k.at.at, at), gap(k.to.at, at));
      if (t < TWIN) e = Math.min(e, t - (k.to.level === level ? 3 : 0));
    }
    if (e < d) { d = e; best = b; }
  }
  return best;
}

const links = (f: InteriorFloor | undefined, now = false) => (f ? [...(f.links ?? []), ...(now ? [] : recordedLinks(f))].filter((k) => k?.kind === 'elevator' && k.at) : []);
const linkAt = (f: InteriorFloor | undefined, at: XZ, now = false, reach = SHAFT) => links(f, now).filter((k) => gap(k.at, at) < reach).sort((a, b) => gap(a.at, at) - gap(b.at, at))[0];

const builtOn = new WeakMap<InteriorFloor, readonly XZ[]>();
const noteBuilt = (f: InteriorFloor, built: readonly XZ[]) => { builtOn.set(f, built); };
whenBuilt(noteBuilt);
const builtAt = (f: InteriorFloor, at: XZ, ok: (b: XZ) => boolean) => builtOn.get(f)?.filter((b) => gap(b, at) < MOVED && ok(b)).sort((a, b) => gap(a, at) - gap(b, at))[0];

function stands(L: InteriorLayout, i: number, at: XZ): XZ | undefined {
  const f = L.floors[i];
  fitNow(f);
  const o = liftOn(f, at);
  if (builtOn.has(f)) return builtAt(f, o, (q) => gap(shaftOf(f, q), at) < MOVED) ?? builtAt(f, o, () => true);
  if (o !== at) return o;
  const k = linkAt(f, at, true, MOVED) ?? linkAt(L.floors[i - 1], at, true, MOVED);
  if (k && hadShaft(f, at) && !generatedCore(L, f, k.at, 'elevator') && fittedOf(f)) {
    const m = [...links(f, true), ...links(L.floors[i - 1], true)].filter((e) => gap(e.at, at) < MOVED && !hadShaft(f, e.at, 0.01)).sort((e, g) => gap(e.at, at) - gap(g.at, at))[0];
    return m?.at;
  }
  return k?.at;
}

function nearLift(L: InteriorLayout, i: number, at: XZ): XZ | undefined {
  const f = L.floors[i], all = builtOn.get(f) ?? [...links(f, true), ...links(L.floors[i - 1], true)].map((k) => liftOn(f, k.at));
  return all.filter((q) => gap(q, at) < TWIN).sort((p, q) => gap(p, at) - gap(q, at))[0];
}

function recorded(L: InteriorLayout, i: number, at: XZ, own: (level: number) => boolean) {
  const out = new Map<number, XZ>([[i, at]]);
  for (const d of [1, -1]) {
    let q = at;
    for (let j = i; ; j += d) {
      const n = L.floors[j + d];
      const low = L.floors[d > 0 ? j : j - 1];
      const k = n && (linkAt(low, q, true) ?? linkAt(low, q, !own(n.level) && !own(L.floors[j].level)) ?? linkAt(low, q, true, MOVED));
      if (!k) break;
      q = k.at;
      out.set(j + d, q);
    }
  }
  return out;
}

const authored = (spec: HeroSpec, level: number) => !!levelOf(spec, level)?.rooms.some((r) => !/stair/i.test(r.room.kind) && r.room.kind !== 'void');
function passedBy(spec: HeroSpec, b: Bank, f: InteriorFloor, at: XZ) {
  const own = [...b.authored.keys()];
  if (own.includes(f.level) || f.level < Math.min(...own) || f.level > Math.max(...own) || !authored(spec, f.level)) return false;
  if (!b.cabs?.size || !hadShaft(f, at)) return true;
  return !!levelOf(spec, f.level)!.rooms.some((r) => inPoly(r.room.polygon, at[0], at[1]) && !/stair/i.test(r.room.kind));
}
const walksOnto = (spec: HeroSpec, level: number) => walksOf(spec).some((w) => w.hop.to.level === level);
function servedFrom(L: InteriorLayout, b: Bank) {
  const out = new Set<number>();
  for (const [n, k] of b.left) for (const j of recorded(L, L.floors.indexOf(nearestFloor(L, n)), k.to.at, () => false).keys()) out.add(L.floors[j].level);
  return out;
}
const offered = new WeakMap<Bank, Map<number, XZ>>();


export function shaftStops(h: Hosted, hosts: readonly Hosted[], L: InteriorLayout, b: Bank, from?: { level: number; at: XZ; served?: readonly number[] }, reach = OWN): ShaftStop[] {
  const spec = h.spec, out = new Map<number, ShaftStop>();
  const shaft = new Map<number, XZ>(), had = offered.get(b) ?? new Map<number, XZ>();
  offered.set(b, had);
  const follow = (i: number, at: XZ) => { for (const [j, q] of recorded(L, i, at, (n) => !!levelOf(spec, n))) if (!shaft.has(j)) shaft.set(j, q); };
  if (from) follow(L.floors.findIndex((f) => f.level === from.level), from.at);
  for (const [n, at] of had) { const j = L.floors.findIndex((f) => f.level === n); if (j >= 0) follow(j, shaftOf(L.floors[j], at)); }
  if (!from || !b.left.size) for (const [n, k] of b.left) follow(L.floors.indexOf(nearestFloor(L, n)), k.to.at);
  for (const n of b.cabs ?? []) {
    const i = L.floors.findIndex((f) => f.level === n), at = b.authored.get(n)!.at;
    const k = i < 0 ? undefined : linkAt(L.floors[i], at, false, OWN) ?? linkAt(L.floors[i - 1], at, false, OWN);
    if (k) follow(i, k.at);
  }
  if (!from || !b.left.size) L.floors.forEach((f, i) => {
    if (shaft.has(i)) return;
    const k = [...links(f), ...links(L.floors[i - 1])].filter((q) => gap(q.at, b.at) < reach).sort((m, n) => gap(m.at, b.at) - gap(n.at, b.at))[0];
    if (k) follow(i, k.at);
  });
  for (const n of from?.served ?? []) { const j = L.floors.findIndex((f) => f.level === n); if (j >= 0 && !shaft.has(j)) shaft.set(j, from!.at); }
  for (const [n, at] of had) { const j = L.floors.findIndex((f) => f.level === n); if (j >= 0 && !shaft.has(j)) shaft.set(j, shaftOf(L.floors[j], at)); }
  if (from) out.set(from.level, { level: from.level, at: from.at });
  for (const [n, own] of b.authored) {
    if (out.has(n)) continue;
    const j = L.floors.findIndex((f) => f.level === n), at = shaft.get(j), q = from && at && loneLift(L, L.floors[j], at) ? stands(L, j, at) : undefined;
    out.set(n, q ? { level: n, at: q } : { level: n, at: own.at, own });
  }
  for (const [n, k] of b.left) if (!out.has(n)) {
    const j = L.floors.findIndex((f) => f.level === n), q = j < 0 ? undefined : stands(L, j, shaft.get(j) ?? k.to.at) ?? stands(L, j, k.to.at) ?? nearLift(L, j, k.to.at);
    out.set(n, { level: n, at: q ?? k.to.at, hop: k });
  }
  const ref = [...b.authored.keys()][0] ?? 0;
  for (const [i, at] of shaft) {
    const f = L.floors[i];
    if (!f || out.has(f.level)) continue;
    if (!had.has(f.level) && passedBy(spec, b, f, at)) continue;
    if (b.left.size && !b.cabs?.size && !from?.served?.includes(f.level) && !had.has(f.level) && !walksOnto(spec, f.level) && !servedFrom(L, b).has(f.level)) continue;
    const was = had.get(f.level), kept = was && (builtOn.get(f)?.find((q) => gap(q, was) < 1) ?? (builtOn.has(f) ? stands(L, i, shaftOf(f, was)) : was));
    const q = stands(L, i, at) ?? kept;
    if (!q || (!kept && rideEnd(hosts, L, ref === f.level ? f.level + 1 : ref, f, { kind: 'elevator', at: q }))) continue;
    out.set(f.level, { level: f.level, at: q });
    if (!was || !kept) had.set(f.level, q);
  }
  if (from && !b.authored.has(from.level) && !had.has(from.level)) had.set(from.level, from.at);
  return [...out.values()].sort((p, q) => q.level - p.level);
}

export function joins(h: Hosted, hosts: readonly Hosted[], L: InteriorLayout, b: Bank, from: { level: number; at: XZ }) {
  const had = offered.get(b)?.get(from.level);
  if (b.left.has(from.level) || (had && gap(shaftOf(nearestFloor(L, from.level), had), from.at) < TWIN)) return true;
  const i = L.floors.findIndex((f) => f.level === from.level), shaft = recorded(L, i, from.at, (n) => !!levelOf(h.spec, n));
  const own = [...b.authored.keys()];
  if (i >= 0 && passedBy(h.spec, b, L.floors[i], from.at)) return false;
  if (own.includes(from.level)) return true;
  for (const j of shaft.keys()) if (b.authored.has(L.floors[j].level)) return true;
  const ends = [...shaft.keys()].map((j) => L.floors[j].level);
  return own.some((n) => {
    const k = L.floors.findIndex((f) => f.level === n);
    return k >= 0 && (shaft.has(k + 1) || shaft.has(k - 1)) && !!handover(hosts, L, ends[0] ?? from.level, L.floors[k], { kind: 'elevator', at: from.at });
  });
}

const loners = new WeakMap<InteriorLayout, Map<number, XZ>[]>();

export function loneStops(hosts: readonly Hosted[], L: InteriorLayout, from: { level: number; at: XZ; served: readonly number[] }): ShaftStop[] {
  const i = L.floors.findIndex((f) => f.level === from.level), out = new Map<number, ShaftStop>([[from.level, { level: from.level, at: from.at }]]);
  const shaft = recorded(L, i, from.at, () => true);
  const list = loners.get(L) ?? [];
  loners.set(L, list);
  let had = list.find((m) => { const q = m.get(from.level); return !!q && gap(q, from.at) < MOVED; });
  if (!had) list.push((had = new Map()));
  for (const [j, q] of [...shaft]) if (!had.has(L.floors[j].level)) for (const [n, r] of recorded(L, j, q, () => true)) if (!shaft.has(n)) shaft.set(n, r);
  for (const [n, q] of had) for (const [j, r] of recorded(L, L.floors.findIndex((f) => f.level === n), shaftOf(L.floors.find((f) => f.level === n), q), () => true)) if (!shaft.has(j)) shaft.set(j, r);
  for (const n of from.served) { const j = L.floors.findIndex((f) => f.level === n); if (!shaft.has(j)) shaft.set(j, from.at); }
  for (const [n, q] of had) { const j = L.floors.findIndex((f) => f.level === n); if (!shaft.has(j)) shaft.set(j, q); }
  had.set(from.level, from.at);
  for (const [j, at] of shaft) {
    const f = L.floors[j];
    if (!f || out.has(f.level)) continue;
    const q = stands(L, j, at);
    if (!q) continue;
    if (rideEnd(hosts, L, from.level, f, { kind: 'elevator', at: q })) continue;
    out.set(f.level, { level: f.level, at: q });
    had.set(f.level, q);
  }
  if (out.size === 1) for (const n of from.served) if (!out.has(n) && rideEnd(hosts, L, from.level, nearestFloor(L, n), { kind: 'elevator', at: from.at })) out.set(n, { level: n, at: from.at, end: true });
  return [...out.values()].sort((p, q) => q.level - p.level);
}
