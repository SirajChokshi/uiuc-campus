import type { Gender } from '../../../characters/api.ts';
import type { XZ } from '../../../../core/data.ts';
import type { VehicleKind } from '../../../vehicles/api.ts';
import { wrapAngle } from '../../../../core/geo.ts';
import { dist, type Path } from '../../graph.ts';
import { SOLEMN, UNSUITABLE } from '../../landmarks.ts';
import { one, type Env } from '../../packs/encounters/common.ts';
import { add, between, clamp, destination, footRoute, fwd, keepOff, kerbAhead, kerbNear, line, reachable, right, runOut, standable, walkable, type Kerb } from '../../packs/encounters/layout.ts';
import { kit } from '../../plan.ts';
import { onward } from '../../play-fix/stranded/onward.ts';
import { GRIM } from '../../play-fix/stranded/company.ts';
import { kerbFor } from '../../play-world/road/early.ts';
import { inStreet } from '../../play-speed/roadside.ts';
import { CASES, fill, type Case, type Way } from './cases.ts';
import { breakdownAllowed } from '../../peaceful-encounters/stranded.ts';
import { roadsideCast } from '../roadside/people.ts';

export interface Spot { at: XZ; name: string; len: number; way?: Path;   drop?: XZ; hidden?: XZ }
export interface Breakdown { k: Kerb; c: Case; who: string; pal: string; genders?: [Gender, Gender]; kind: VehicleKind; spots: (Spot | null)[]; words: Record<string, string>; first: number }

export function switches(): Record<string, string> {
  const out: Record<string, string> = {};
  const q = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('stranded');
  for (const pair of q?.split(',') ?? []) { const [k, v] = pair.split(':'); if (k && v) out[k] = v; else if (k) out.case = k; }
  const w = (globalThis as { stranded?: Record<string, unknown> | string }).stranded;
  if (typeof w === 'string') out.case = w;
  else if (w && typeof w === 'object') for (const [k, v] of Object.entries(w)) out[k] = String(v);
  return out;
}

const decent = (n: string) => !!n && !GRIM.test(n) && !UNSUITABLE.test(n) && !SOLEMN.test(n) && !/child|elementary|daycare|preschool|funeral|hospital|school|church|bar\b|tavern|pub\b|tomb|crypt|chapel|temple|mosque|synagogue|catholic|newman|hillel|ministr|parish|nuclear|radiation|clinic|counsel|police|shelter|memorial/i.test(n);
const tidy = (n: string) => n.replace(/^University of Illinois /, '').replace(/\s*\(.*\)\s*$/, '');
export const away = (w: Way) => w.how !== 'bodge' && w.how !== 'coach' && w.how !== 'jump';

const RANGE: Partial<Record<Way['how'], [number, number]>> = { fetch: [35, 70], hunt: [25, 45], escort: [50, 90], summon: [45, 80] };

function footSpot(e: Env, k: Kerb, w: Way, other: Spot | null): Spot | null {
  const [lo, hi] = RANGE[w.how]!, S = e.sites, from = k.walk;
  const walk = (a: XZ, b: XZ) => footRoute(S, a, b, e.route && ((m, n) => e.route!(m, n, 'walk')));
  const fits = (p: XZ) => { const d = dist(p, from); return d >= lo && d <= hi && (!other || (dist(p, other.at) > 30 && Math.abs(wrapAngle(kit.yawTo(from, p) - kit.yawTo(from, other.at))) > 0.9)); };
  const make = (at: XZ, name: string): Spot | null => {
    const way = walk(from, at);
    if (way.length > hi * 1.5) return null;
    const spot: Spot = { at, name, len: way.length, way };
    if (w.how === 'hunt') {
      for (let i = 0; i < 16 && !spot.hidden; i++) {
        const q = add(at, fwd(e.rng() * 6.28), between(e.rng, 5, 11));
        if (standable(e, q, 1) && !inStreet(S, q) && reachable(S, at, q)) spot.hidden = q;
      }
      if (!spot.hidden) return null;
    }
    return spot;
  };
  const named: { at: XZ; name: string; rank: number }[] = [];
  if (w.how === 'escort') for (const s of S.data.transit?.stops ?? []) if (fits(s.at)) named.push({ at: s.at, name: `the ${tidy(s.name)} bus stop`, rank: 0 });
  if (w.how === 'fetch' || w.how === 'escort') for (const s of S.shops) if (fits(s.at) && decent(s.business.name)) named.push({ at: s.at, name: tidy(s.business.name), rank: w.how === 'fetch' && w.shop?.test(s.kind) ? 0 : 1 });
  if (w.how !== 'hunt') for (const s of S.buildingsAround(from, lo, hi, /./, 8)) if (fits(s.at) && decent(s.name) && s.name.length <= 32) named.push({ at: s.at, name: tidy(s.name), rank: 2 });
  const R = right(k.yaw), across = (p: XZ) => ((p[0] - k.center[0]) * R[0] + (p[1] - k.center[1]) * R[1] < 0 ? 1.5 : 0);
  const order = named.map((n) => ({ ...n, rank: n.rank + across(n.at) + e.rng() })).sort((a, b) => a.rank - b.rank);
  for (const n of order.slice(0, 4)) {
    const at = [3, 5, 0].map((r) => add(n.at, fwd(kit.yawTo(n.at, from)), r)).find((q) => standable(e, q, 0.8) && !inStreet(S, q));
    const spot = at && make(at, n.name);
    if (spot) return spot;
  }
  const flip = e.rng() < 0.5 ? 1 : -1;
  for (let i = 0; i < 16; i++) {
    const q = add(add(from, fwd(k.yaw), (i % 2 ? -flip : flip) * between(e.rng, lo + 3, hi - 3)), right(k.yaw), i < 8 ? 0.5 : 2);
    if (!fits(q) || !standable(e, q) || inStreet(S, q) || !reachable(S, from, q)) continue;
    const spot = make(q, '');
    if (spot) return spot;
  }
  return widerFoot(e, k, w, other, walk);
}

function widerFoot(e: Env, k: Kerb, w: Way, other: Spot | null, walk: (a: XZ, b: XZ) => Path): Spot | null {
  const [lo, hi] = RANGE[w.how]!, S = e.sites, from = k.walk, most = hi * 1.6;
  const stops = (S.data.transit?.stops ?? []).filter((t) => dist(t.at, from) < hi * 1.5);
  const open = (q: XZ, loose: boolean) => !inStreet(S, q) && (loose ? !S.blocked(q, 1) && !stops.some((t) => dist(t.at, q) < 4) : standable(e, q));
  const fits = (q: XZ, loose: boolean) => {
    const d = dist(q, from);
    if (d < lo * (loose ? 0.6 : 0.8) || d > hi * 1.25) return false;
    return !other || (dist(q, other.at) > (loose ? 18 : 25) && Math.abs(wrapAngle(kit.yawTo(from, q) - kit.yawTo(from, other.at))) > (loose ? 0.4 : 0.7));
  };
  const make = (at: XZ, way: Path, loose: boolean): Spot | null => {
    if (way.length > most) return null;
    const spot: Spot = { at, name: '', len: way.length, way };
    if (w.how !== 'hunt') return spot;
    for (let i = 0; i < 24; i++) {
      const q = add(at, fwd(e.rng() * 6.28), between(e.rng, i < 16 ? 5 : 3, i < 16 ? 11 : 7));
      if (open(q, loose) && reachable(S, at, q)) return { ...spot, hidden: q };
    }
    return null;
  };
  const g = S.graph('bike'), paths: Path[] = [];
  for (const turn of [0, Math.PI, Math.PI / 2, -Math.PI / 2]) {
    const raw = runOut(g, from, { len: hi, min: lo * 0.7, dir: fwd(k.yaw + turn), rng: e.rng, wiggle: 0.3 });
    if (raw && dist(raw.points[0].at, from) < 20) paths.push(keepOff(S, walkable(S, raw), from));
  }
  const a0 = e.rng() * 6.28;
  for (const loose of [false, true]) {
    for (const path of paths) for (const f of [0.8, 0.6, 1, 0.45]) {
      const at = Math.min(path.length, ((lo + hi) / 2) * f * 1.2), q = path.sample(at).at;
      if (!fits(q, loose) || !open(q, loose)) continue;
      const spot = make(q, reachable(S, from, q) ? line([from, q]) : kit.trim(path, 0, at), loose);
      if (spot) return spot;
    }
    let tries = 0;
    for (let i = 0; i < 36 && tries < 6; i++) {
      const q = add(from, fwd(a0 + i * 2.4), between(e.rng, lo * 0.8, hi));
      if (!fits(q, loose) || !open(q, loose)) continue;
      tries++;
      const way = walk(from, q);
      if (way.points.length < 3 && !reachable(S, from, q)) continue;
      const spot = make(q, way, loose);
      if (spot) return spot;
    }
  }
  return null;
}

const nameable = (n: string) => n.length <= 32 && decent(n);

function driveSpot(e: Env, k: Kerb, w: Way, other: Spot | null): Spot | null {
  const haul = w.how === 'haul', [lo, hi, most] = haul ? [60, 110, 140] : [130, 230, 300], g = e.sites.graph('legal');
  const apart = (p: XZ) => !other || dist(p, other.drop!) > 60;
  const F = fwd(k.yaw), least = haul ? 70 : 80;
  const far = most * (haul ? 1.25 : 1.4), out = onward(g, k.lane, k.yaw, far + 60);
  const direct = (p: XZ, len: number) => len < dist(k.lane, p) * 2 + 60;
  const route = (a: XZ, b: XZ) => { const pts = e.route?.(a, b, 'drive'); return pts && pts.length > 1 ? line(pts) : g.route(a, b); };
  const home = (c: { lane: XZ; yaw: number; oneway?: boolean }) => {
    const way = onward(g, c.lane, c.yaw, most * 2.5)?.length(k.lane) ?? Infinity;
    if (way <= most * 1.3) return way;
    const len = Math.min(way, onward(g, c.lane, c.yaw + Math.PI, most * 2.5)?.length(k.lane) ?? Infinity);
    return Number.isFinite(len) || c.oneway ? len : route(c.lane, k.lane)?.length ?? Infinity;
  };
  const nameAt = (c: { curb: XZ; lane: XZ }) => { const near = destination(e, c.curb, 1, 60, /./); return near && nameable(near.name) && dist(near.at, c.curb) < 90 ? tidy(near.name) : e.sites.streetAt(c.lane) || 'the next corner'; };
  for (let i = 0; i < (haul ? 7 : 5); i++) {
    const from = i < 4 ? add(k.walk, F, haul ? 70 : 130) : k.walk;
    const to = destination(e, from, from === k.walk ? lo : haul ? 20 : 30, from === k.walk ? hi : haul ? 70 : 130, /^(dorm|academic|university|library|commercial|retail|cultur)/);
    if (!to) { if (from === k.walk) break; continue; }
    if (!nameable(to.name)) continue;
    const c = e.sites.curb(to.at, 100);
    if (!c || !apart(c.lane)) continue;
    const len = out ? out.length(c.lane) : route(k.lane, c.lane)?.length ?? Infinity;
    if (len < least || len > most || !direct(c.lane, len)) continue;
    const way = (out ? out.way(c.lane) : route(k.lane, c.lane)) ?? undefined;
    if (!way) continue;
    const spot: Spot = { at: c.curb, drop: c.lane, name: tidy(to.name), len, way };
    if (!haul) return spot;
    const back = home(c);
    if (back > most * 1.3) continue;
    spot.len = (len + back) / 2;
    return spot;
  }
  const mid = (lo + hi) / 2 + 15;
  const cands = (out?.between(least, far) ?? []).filter((q) => direct(q.at, q.len)).map((q) => ({ ...q, cost: Math.abs(q.len - mid) / mid + (q.len > most ? 1 : 0) - (q.dir[0] * F[0] + q.dir[1] * F[1]) * 0.3 + e.rng() * 0.4 })).sort((m, n) => m.cost - n.cost);
  let tried = 0, loose: Spot | null = null;
  for (const q of cands) {
    if (!apart(q.at)) continue;
    if (++tried > 16) break;
    const c = e.sites.curb(add(q.at, [-q.dir[1], q.dir[0]], 3), 20);
    if (!c || !apart(c.lane) || dist(c.lane, q.at) > 12) continue;
    const len = out!.length(c.lane), way = len >= least && len <= far ? out!.way(c.lane) : null;
    if (!way) continue;
    if (!haul) return { at: c.curb, drop: c.lane, name: nameAt(c), len, way };
    const back = home(c);
    if (back <= Math.max(most, len) * 1.3) return { at: c.curb, drop: c.lane, name: nameAt(c), len: (len + back) / 2, way };
    if (back <= most * 2.5 && (!loose || (len + back) / 2 < loose.len)) loose = { at: c.curb, drop: c.lane, name: nameAt(c), len: (len + back) / 2, way };
  }
  return loose;
}

let recent: string[] = [];
export const played = (id: string) => { recent = [id, ...recent.filter((r) => r !== id)].slice(0, 2); };

const poolFor = (e: Env) => CASES.filter((c) => !!c.drive === (e.mode === 'car') && breakdownAllowed(c));
export const forced = (e: Env, sw = switches()) => { const pool = poolFor(e); return pool.find((c) => c.id === sw.case) ?? pool.find((c) => c.ways.some((w) => w.id === sw.way)); };

export function layOut(e: Env, sw = switches()): Breakdown | null {
  const drive = e.mode === 'car';
  const k = kerbFor(e, () => (drive ? kerbAhead(e, 70, 130) : kerbNear(e, 20, 70)));
  if (!k) return null;
  const pool = poolFor(e), want = forced(e, sw);
  const order = pool.map((c) => ({ c, r: e.rng() + (recent.includes(c.id) ? 2 : 0) })).sort((a, b) => a.r - b.r).map((o) => o.c);
  for (const c of want ? [want] : order.slice(0, drive ? 2 : 3)) {
    const spots: (Spot | null)[] = [];
    let ok = true;
    for (const w of c.ways) {
      const other = spots.find((s) => s) ?? null, s = !away(w) ? null : drive ? driveSpot(e, k, w, other) : footSpot(e, k, w, other);
      if (away(w) && !s) { ok = false; break; }
      spots.push(s);
    }
    if (!ok) continue;
    const [a, z] = roadsideCast(e.rng, ['driver', 'friend']), who = a.name, pal = z.name, main = spots.find((s) => s)!;
    const first = c.ways.findIndex((w) => w.id === sw.way);
    return { k, c, who, pal, genders: [a.gender, z.gender], kind: one<VehicleKind>(['hatchback', 'sedan', 'pickup', 'suv'], e.rng), spots, words: wordsFor(c.ways[spots.indexOf(main)], main, who, pal), first: first >= 0 ? first : e.rng() < 0.5 ? 0 : 1 };
  }
  return null;
}

function wordsFor(w: Way, main: Spot, who: string, pal: string): Record<string, string> {
  const p = w.how === 'escort' || w.how === 'lift' || w.how === 'haul' ? main.name || 'the corner' : main.name ? `by ${main.name}` : 'down the street';
  return { w: who, f: pal, p };
}
export function wordsOf(b: Breakdown, i: number): Record<string, string> {
  const s = b.spots[i];
  return s ? { ...b.words, p: s.name || 'the corner' } : b.words;
}
export const say = (b: Breakdown, i: number, t: string) => fill(t, wordsOf(b, i));

export function parFor(w: Way, s: Spot | null) {
  const len = s?.len ?? 0, run = (m: number) => m / 5.5, ride = (m: number) => m / 9;
  switch (w.how) {
    case 'bodge': return 18;
    case 'coach': return 16;
    case 'fetch': return run(len * 2) + 10;
    case 'hunt': return run(len * 2) + 16;
    case 'escort': return len / 4 + 8;
    case 'summon': return run(len) + len / 5 + 8;
    case 'jump': return 20;
    case 'haul': return ride(len * 2) + 12;
    case 'lift': return ride(len) + 14;
    default: { const never: never = w; return never; }
  }
}
export const payFor = (w: Way, s: Spot | null) => kit.wage(Math.max(30, parFor(w, s)) + (w.how === 'lift' ? 8 : w.how === 'haul' ? 22 : 0));

export function scoreFor(misses: number, took: number, par: number) {
  const late = clamp((took - par) / par, 0, 1);
  return clamp(0.95 - misses * 0.18 - late * 0.6, 0.25, 1);
}
export const tipFor = (tip: number, score: number) => (score >= 0.8 ? tip : score < 0.5 ? 0 : Math.round((tip * (score - 0.45)) / 0.4));

export const DWELL = 0.7;
export const SETTLE = 1.5;

export function setOff(o: { off: number; moved: number; along: number; gained: number }) {
  if (o.off > 45) return true;
  if (o.moved < 10) return false;
  return o.moved > 30 || (o.off > 16 && (o.along > 12 || o.gained > 8));
}
