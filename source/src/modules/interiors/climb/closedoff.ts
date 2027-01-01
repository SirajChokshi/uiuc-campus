


import type { Building, Business, Entrance, XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout } from '../api.ts';
import { isWayIn } from '../gen/exitseat.ts';
import { deferWindows } from '../gen/rebuilt-windows.ts';
import { isGrand } from '../gen/stairs.ts';
import { fittingOf } from '../hero-site.ts';
import type { HeroSpec } from '../hero-spec.ts';
import { isCirculation, type Kind } from '../kinds.ts';
import type { Matcher } from '../match.ts';
import { isBackstage, type Door, type PRoom, type Plan } from '../plan.ts';
import { passageFrom } from '../threshold.ts';
import { PAIR, SINGLE, WIDE, beyond, edit, gap, other, seats, within, type Seat } from './closedoff-edit.ts';
import { BACK, BEDS, CORE, faults, fixed, groups, hostOf, isCommons, isHall, isLet, mayFront, mayHold, readFloor, said, type Edge, type Fault, type Floor, type Pick } from './closedoff-who.ts';
import { setLayer } from './closedoff-hook.ts';
import { rehouse, type Mover } from './closedoff-move.ts';
import { layPassage } from './closedoff-pass.ts';

interface Hosted { spec: HeroSpec; broken: boolean }
export interface Around {
  heroes?: { of(id: string): readonly Hosted[]; pick?(id: string, o: object, d: Entrance | undefined, near: () => undefined): Hosted | null };
  site?: { offers(t: { b: Building; e: Entrance }): boolean; laidOut?(t: { b: Building; e: Entrance }): boolean };
  near?: (x: number, z: number, r: number) => Iterable<Building>;
  pick?: Pick;
  shut?: (e: Entrance) => boolean;
  from?: object;
  match?: Matcher;
}

export interface Closed { at: XZ; who: string; from: string; fault: Fault | 'join'; how: 'shut' | 'moved' | 'door' | 'joined' | 'rehoused' | 'passage' }
const done = new WeakMap<Plan, Closed[]>();
export const watch: { see?: (P: Plan, F: Floor, list: Edge[]) => void; spent?: (ms: number) => void; off?: boolean } = {};
export const closedOn = (P: Plan) => done.get(P) ?? [];

const PASSAGE = /\b(?:entrance|entry|door|doorway|access|passage|way)\s+(?:from|via|through|to|into)\s/i;
const WET = new Set<Kind>(['restroom', 'bathroom']);
const label = (r: PRoom) => r.src.name || r.kind;

export function access(b: Building, generated: boolean, { heroes, site, near, shut, from }: Around) {
  const walled = (from as { interiors?: { walled?: { closed?(b: Building, e: Entrance): boolean } } } | undefined)?.interiors?.walled;
  const hosted = (heroes?.of(b.id) ?? []).filter((h) => !h.broken);
  const taken = (e: Entrance) => hosted.length > 0 && !!heroes?.pick?.(b.id, {}, e, () => undefined);
  const live = (e: Entrance) => !taken(e) && (!site || (site.offers({ b, e }) && (site.laidOut?.({ b, e }) ?? true))) && !shut?.(e) && !walled?.closed?.(b, e);
  let whole = hosted.length > 0;
  if (!whole && !generated && near) {
    whole = (b.entrances ?? []).some((e) => e?.at && PASSAGE.test(e.name ?? '') && !!passageFrom(b, e, near(e.at[0], e.at[1], 6)));
    if (!whole) for (const [x, z] of b.polygon[0].filter((_, i, l) => i % Math.max(1, Math.floor(l.length / 8)) === 0)) for (const o of near(x, z, 8)) {
      if (o.id !== b.id && o.entrances?.some((e) => e?.at && PASSAGE.test(e.name ?? '') && passageFrom(o, e, [b]) === b)) whole = true;
    }
  }
  const offered = hosted.length ? (b.entrances ?? []).filter((e) => e?.at && (!site || site.offers({ b, e }))) : [];
  const skip = hosted.some((h) => !h.spec.partial && !fittingOf(h.spec)?.only) || (offered.length > 0 && offered.every(taken));
  return { live, whole, skip, hosted };
}

const allowed = new WeakMap<InteriorLayout, { tenants: Business[]; around: Around }>();
const laid = new WeakMap<InteriorFloor, Closed[]>();

export function allowPassages(L: InteriorLayout, b: Building, tenants: Business[] | undefined, skip: boolean, around: Around = {}) {
  try {
    if (skip || watch.off || !hostOf(L, b, tenants ?? []).host || access(b, false, around).skip) return;
    setLayer(passages);
    allowed.set(L, { tenants: tenants ?? [], around });
  } catch (err) { console.warn(`[interiors] could not prepare passages in ${b.id}`, err); }
}

export const passagesOn = (f: InteriorFloor) => laid.get(f) ?? [];

function passages(L: InteriorLayout, first: Plan, b: Building, ents: Entrance[], build: () => Plan): Plan {
  const A = allowed.get(L), f = first.floor;
  if (!A || laid.has(f)) return first;
  const out: Closed[] = [];
  laid.set(f, out);
  if (first.root < 0 || (f as { curated?: unknown }).curated) return first;
  const was = { rooms: f.rooms, openings: f.openings }, t0 = performance.now();
  const again = () => { deferWindows(L); return build(); };
  let P = first, keep = was;
  try {
    if (!mayHold(P, hostOf(L, b, A.tenants).lets)) return first;
    const { live, whole } = access(b, false, A.around);
    const tried = new Set<string>();
    for (let n = 0; n < 3; n++) {
      const F = readFloor(P, L, b, ents, A.tenants, false, live, A.around.pick);
      if (!F) break;
      const list = faults(P, L, F, A.tenants);
      if (!list.some((e) => e.fault === 'stray' || e.fault === 'between')) break;
      const found: Pocket[] = [];
      mend({ P, F, b, tenants: A.tenants, generated: false, match: A.around.match }, L, whole, found);
      const q = found.filter((x) => !tried.has(x.key)).sort((m, n) => m.rooms.length - n.rooms.length)[0];
      if (!q) break;
      tried.add(q.key);
      const got = layPassage(P, F, q.rooms, q.outer, q.e.d);
      if (!got) { n--; continue; }
      const next = again();
      if (!sound(P, next, got.id, got.from, got.to)) { Object.assign(f, keep); n--; continue; }
      out.push({ at: P.frame.toWorld(...q.e.d.at), who: F.units[q.e.u].name, from: label(P.rooms[q.e.o]), fault: q.e.fault, how: 'passage' });
      P = next; keep = { rooms: f.rooms, openings: f.openings };
    }
    watch.spent?.(performance.now() - t0);
    return P;
  } catch (err) { Object.assign(f, was); out.length = 0; console.warn(`[interiors] could not lay passages in ${b.id}`, err); return first; }
}

function sound(was: Plan, now: Plan, id: string, from: string, to: string) {
  const by = new Map(now.rooms.map((r) => [r.src.id, r])), way = by.get(id);
  if (!way?.reached || now.exits.length !== was.exits.length || now.links.length !== was.links.length) return false;
  const meets = new Set(way.doors.filter((d) => d.b >= 0).map((d) => now.rooms[d.a === way.i ? d.b : d.a].src.id));
  return meets.has(from) && meets.has(to) && was.rooms.every((r) => !r.reached || by.get(r.src.id)?.reached)
    && was.exits.every((e) => now.exits.some((x) => gap(x.door.at, e.door.at) < 1.5 && now.rooms[x.door.a].src.id === was.rooms[e.door.a].src.id));
}

interface Pocket { key: string; rooms: number[]; outer: Set<number>; e: Edge }

export function closeOff(P: Plan, L: InteriorLayout, b: Building, ents: Entrance[], tenants: Business[] | undefined, generated: boolean, around: Around = {}) {
  if (P.root < 0) return;
  try {
    const ts = tenants ?? [], h = hostOf(L, b, ts);
    if (!h.host || !mayHold(P, h.lets)) return;
    const A = access(b, generated, around);
    if (A.skip) return;
    const F = readFloor(P, L, b, ents, ts, generated, A.live, around.pick);
    if (!F) return;
    watch.see?.(P, F, faults(P, L, F, ts));
    if (watch.off) return;
    const t0 = performance.now();
    mend({ P, F, b, tenants: ts, generated, match: around.match }, L, A.whole);
    watch.spent?.(performance.now() - t0);
  } catch (err) { console.warn(`[interiors] could not close off the occupants of ${b.id}`, err); }
}

const widthFor = (r: PRoom) => (r.kind === 'elevator' ? [1.6, SINGLE] : r.kind === 'stairs' ? [WIDE, SINGLE] : r.area >= 80 ? [PAIR, WIDE, SINGLE] : r.area >= 30 ? [WIDE, SINGLE] : [SINGLE]);

function mend(M: Mover, L: InteriorLayout, whole: boolean, probe?: Pocket[]) {
  const { P, F, tenants } = M, R = P.rooms, { of, units } = F, report: Closed[] = [];
  const note = (d: Door, u: number, o: number, fault: Closed['fault'], how: Closed['how']) => report.push({ at: P.frame.toWorld(d.at[0], d.at[1]), who: units[u].name, from: label(R[o]), fault, how });
  const linked = new Set(P.links.map((l) => l.room));
  const core = (i: number) => CORE.has(R[i].kind);
  const bed = (i: number) => !!R[i].src.unit || BEDS.has(R[i].kind);

  units.forEach((u, k) => {
    if (!u.venue || u.rooms.length < 2) return;
    for (let n = 0; n < 6; n++) {
      const g = groups(P, (i) => of[i] === k);
      const list: Seat[] = [];
      for (const i of u.rooms) for (const w of R[i].walls) {
        const o = other(w, i);
        if (o < i || of[o] !== k || g(o) === g(i) || !R[i].reached || !R[o].reached) continue;
        const A = R[i], B = R[o];
        if (fixed(A) || fixed(B) || [A, B].some((r) => r.kind === 'mechanical' || linked.has(r.i))) continue;
        const back = [A, B].filter((r) => BACK.has(r.kind)).length;
        if (back === 2 && [A, B].some((r) => WET.has(r.kind))) continue;
        const open = !back && ![A, B].some((r) => /private|patio|outdoor/i.test(said(r)) || r.kind === 'meeting' || r.kind === 'office' || r.kind === 'clinic');
        const s = Math.min(w.len, 8) - back * 10 - ([A, B].some((r) => WET.has(r.kind)) ? 10 : 0);
        const into = A.area <= B.area ? i : o;
        list.push(...(open && w.len >= 4.5 ? seats(P, w, into, [3, 2.4], 'open', s) : seats(P, w, into, widthFor(R[into]), 'door', s)));
      }
      if (probe) break;
      let made: Door | undefined;
      if (!list.sort((p, q) => q.s - p.s).slice(0, 6).some((q) => edit(P, (E) => !!(made = E.put(q))))) break;
      note(made!, k, made!.b, 'join', 'joined');
    }
  });

  const round = (part: number[], ok: (i: number) => boolean, strict = true): Seat[] => {
    const inside = new Set(part), out: Seat[] = [];
    const plain = part.some((i) => !core(i) && !BACK.has(R[i].kind) && !bed(i));
    for (const i of part) {
      const A = R[i];
      if (fixed(A) || isGrand(A) || (core(i) && A.doors.length > 1)) continue;
      for (const w of A.walls) {
        const o = other(w, i);
        if (o < 0 || inside.has(o) || !R[o].reached || !ok(o)) continue;
        const B = R[o];
        if (fixed(B) || core(o) || WET.has(B.kind) || B.kind === 'garage' || bed(o) && !(A.src.unit && A.src.unit === B.src.unit)) continue;
        let s = Math.min(w.len, 6);
        if (of[i] >= 0 && of[i] === of[o]) s += 40 - (BACK.has(B.kind) ? 8 : 0);
        else if (of[o] >= 0) continue;
        else if (isHall(F, B)) s += 30;
        else if (core(i) || bed(i) || of[i] >= 0 && !(units[of[i]].venue && isCommons(F, B))) continue;
        else if (isCommons(F, B) && !isLet(A)) s += 15;
        else if (!strict && of[i] < 0 && !isLet(A) && !isLet(B) && !B.src.tenant && (B.kind === 'open_office' || B.kind === 'library' || (A.kind === 'lab' && B.kind === 'lab'))) s += 5;
        else continue;
        if (plain && (core(i) || BACK.has(A.kind) || bed(i))) s -= 15;
        if (of[i] >= 0 && BACK.has(A.kind)) s -= 15;
        if (isCirculation(A.kind)) s += 8;
        out.push(...seats(P, w, i, widthFor(A), 'door', s));
      }
    }
    return out.sort((p, q) => q.s - p.s);
  };

  const served = F.ways.filter((w) => isWayIn(w.e));
  const hostWay = (i: number) => served.some((w) => w.room === i && of[i] < 0 && w.x.door.a === i && !isBackstage(R[i].kind) && !/garage|parking|rear|back|service|loading/i.test(w.e.name ?? '') && gap(w.e.at, P.frame.toWorld(...w.x.door.at)) < 15);
  const ownWay = (i: number) => of[i] >= 0 && units[of[i]].ways.some((w) => w.room === i && isWayIn(w.e) && !isBackstage(R[i].kind));
  const stands = (part: Set<number>) => [...part].find((i) => hostWay(i) || ownWay(i));

  const close = (e: Edge, split: boolean): Closed['how'] | null => {
    const gone = [e.d], { s, o } = e;
    const shut = (E: { shut(d: Door): boolean }) => gone.every((d) => E.shut(d));
    const g = groups(P, () => true, (d) => gone.includes(d));
    if (g(s) === g(o)) return !probe && edit(P, shut) ? 'shut' : null;
    const near = beyond(P, gone, s);
    if (near.has(o)) return null;
    const mine = [...near].filter((i) => R[i].reached), theirs = R.filter((r) => r.reached && g(r.i) === g(o) && !near.has(r.i)).map((r) => r.i);
    const far = new Set(theirs);
    for (const strict of [true, false]) {
      const list = [...round(mine, (i) => far.has(i), strict), ...round(theirs, (i) => near.has(i), strict)].sort((p, q) => q.s - p.s).slice(0, 8);
      if (probe ? list.length > 0 : list.some((q) => edit(P, (E) => shut(E) && !!E.put(q)))) return 'moved';
    }
    if (split && !whole && F.host !== 'hotel') {
      const a = stands(near), c = stands(far);
      const penned = (i: number) => R[i].walls.every((w) => { const q = other(w, i); return q < 0 || of[q] === of[s]; });
      const lost = [...near].some((i) => (linked.has(i) && !core(i)) || (of[i] < 0 && (isHall(F, R[i]) || (core(i) && !penned(i)))));
      if (a !== undefined && c !== undefined && !lost && (probe || edit(P, shut, [a, c]))) return 'shut';
    }
    const weight = (part: number[]) => part.reduce((n, i) => n + (isHall(F, R[i]) ? 50 : 0) + (linked.has(i) ? 100 : 0) + (served.some((w) => w.room === i) ? 100 : 0) + 1, 0);
    const [pocket, gate] = weight(mine) < weight(theirs) ? [mine, o] : [theirs, s];
    if (probe) {
      const spare = of[gate] >= 0 && !units[of[gate]].venue && pocket.every((i) => of[i] < 0 && (isLet(R[i]) || BACK.has(R[i].kind)) && !R[i].src.name);
      if (!spare) probe.push({ key: R[pocket[0]].src.id, rooms: pocket, outer: new Set(pocket === mine ? theirs : mine), e });
      return null;
    }
    if (pocket.some((i) => linked.has(i) || served.some((w) => w.room === i))) return null;
    return rehouse(M, pocket, gate) ? 'rehoused' : null;
  };

  const list = faults(P, L, F, tenants);
  for (const e of list) {
    if ((e.fault !== 'stray' && e.fault !== 'between') || !P.doors.includes(e.d) || of[e.s] === of[e.o]) continue;
    const from = label(R[e.o]);
    const how = close(e, units[e.u].street);
    if (how) { note(e.d, e.u, e.o, e.fault, how); report[report.length - 1].from = from; }
  }
  if (probe) return;
  units.forEach((u, k) => {
    if (!mayFront(P, L, F, u, tenants)) return;
    const mine = faults(P, L, F, tenants).filter((e) => e.u === k);
    const fronts = mine.filter((e) => e.fault === 'front' || e.fault === 'spare');
    if (!fronts.length) return;
    const all = P.doors.filter((d) => d.b >= 0 && d.kind !== 'window' && (of[d.a] === k) !== (of[d.b] === k));
    if (!whole && F.host !== 'hotel' && !mine.some((e) => e.fault === 'between') && all.length === fronts.length && !all.some((d) => fixed(R[d.a]) || fixed(R[d.b]))) {
      const e = fronts[0], gone = fronts.map((q) => q.d);
      const near = beyond(P, gone, e.s), far = beyond(P, gone, e.o);
      const a = stands(near), c = stands(far);
      if (!near.has(e.o) && a !== undefined && c !== undefined && [...near].every((i) => of[i] === k) && edit(P, (E) => gone.every((d) => E.shut(d)), [a, c])) {
        for (const q of fronts) note(q.d, k, q.o, q.fault, 'shut');
        return;
      }
    }
    for (const e of fronts) {
      if (e.fault === 'spare') { if (edit(P, (E) => E.shut(e.d))) note(e.d, k, e.o, e.fault, 'shut'); continue; }
      if (e.d.kind !== 'open' || R[e.o].src.space) continue;
      if (within(P, e.d, e.s).slice(0, 5).some((q) => edit(P, (E) => E.shut(e.d) && !!E.put(q)))) note(e.d, k, e.o, e.fault, 'door');
    }
  });
  if (report.length) done.set(P, report);
}
