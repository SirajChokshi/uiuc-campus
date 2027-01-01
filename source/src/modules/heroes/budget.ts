import type { AssetEntry } from '../../core/assets.ts';
import { readInset } from '../../core/insets.ts';
import { inShowcase } from '../../core/showcase-areas.ts';
import type { Quality } from '../../core/types.ts';
import type { HeroClearing, HeroDoor, HeroLamp, HeroSpec } from './api.ts';
import { afterMid, letGo, roomFor } from './blur/heroplan.ts';
import { lendReach, noteSight, sightBand } from './blur/heroplan-seen.ts';
import { Downloads, noteFiles, type SharedFile } from './downloads.ts';

export const GUIDE = [
  { triangles: 250000, calls: 30, mb: 96, big: 500000 },
  { triangles: 50000, calls: 12, mb: 24, big: 100000 },
  { triangles: 6000, calls: 4, mb: 4, big: 12000 },
];
export const COLLIDER_GUIDE = 15000;
const MAJOR = /stadium|union|state_farm|arena|krannert/;
export const ceiling = (tier: number, radius: number, id = '', show = false) => (radius > 90 || MAJOR.test(id) ? GUIDE[tier].big : show && tier === 0 ? SHOWCASE.triangles : GUIDE[tier].triangles);
export const showcase = (e: Pick<AssetEntry, 'extra'>) => e.extra?.priority === true;
const SHOWCASE = { triangles: 400000, download: 0.085, mb: 0.12, most: 2 };
export const tierOf = (k: number, n: number) => (k === n - 1 && n > 1 ? 2 : Math.min(k, 2));

export interface Budget {
  reach: number; triangles: number; calls: number; mb: number; loads: number;
    most: number;
    wait: number;
    download: number;
    sharp: number;
    ahead: number;
  owed?: Owed;
}
export interface Owed { few: number; within: number; most: number }
export const BUDGETS: Record<Quality, Budget> = {
  low: { reach: 0.4, triangles: 150000, calls: 100, mb: 64, loads: 2, most: 40000, wait: 0, download: 10, sharp: 0, ahead: 100 },
  medium: { reach: 0.7, triangles: 900000, calls: 200, mb: 128, loads: 3, most: Infinity, wait: 30000, download: 24, sharp: 0, ahead: 240, owed: { few: 1, within: 0, most: 1 } },
  high: { reach: 1, triangles: 2400000, calls: 320, mb: 304, loads: 4, most: Infinity, wait: 50000, download: 40, sharp: 512, ahead: Infinity, owed: { few: 3, within: 30, most: 4 } },
  ultra: { reach: 1.5, triangles: 3600000, calls: 450, mb: 450, loads: 4, most: Infinity, wait: 80000, download: 60, sharp: 1024, ahead: Infinity, owed: { few: 3, within: 30, most: 5 } },
};

export function releaseMB(e: AssetEntry) {
  const x = e.extra ?? {}, ok = (v: unknown) => (typeof v === 'number' && v > 0 ? v : 0);
  if (ok(x.release_bytes)) return ok(x.release_bytes) / 1e6;
  if (ok(x.rawBytes) && ok(e.bytes)) return ok(e.bytes) / 1e6;
  return (ok(e.bytes) * 0.4) / 1e6;
}
const stated = (l: object) => { const v = (l as { release_bytes?: unknown }).release_bytes; return typeof v === 'number' && v > 0 ? v / 1e6 : 0; };
const DEFAULT = [120, 450, 2500];

const MIB = 1048576;
export const NEAR = 60;
export const NEAR_HOLD = 1.15;
export const planCap = (b: Budget) => b.mb * (1 + (b.ahead === Infinity ? SHOWCASE.mb * SHOWCASE.most : 0));
export const RING = 300;
export const AHEAD = 70;
const SIGHTED = 0.8;
const ROOM = { ahead: 0.9, rest: 0.55, kept: 0.1 };
const DISTANT = { reach: 400, room: 0.85, spare: 0.8, few: 3, least: 1, keep: 1.1 };
const FIRST = 2;
const AREA_LEAD = 0.5;
const YIELD = 400;
const PER_TRI = [64, 80, 80];
const OWN = [0.85, 0.55, 1];
const SHARED = [8 * MIB, 1.3 * MIB];
const pooled = new Map<string, object>();
const poolKey = (k: string) => pooled.get(k) ?? pooled.set(k, {}).get(k)!;

function gpuOf(l: object) {
  const v = (l as { gpu_bytes?: unknown }).gpu_bytes, ok = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : undefined);
  if (v && typeof v === 'object') { const o = v as { texture?: unknown; geometry?: unknown }; return { texture: ok(o.texture), geometry: ok(o.geometry) }; }
  return { texture: ok(v), geometry: undefined };
}
export type TexScale = (tier: number, far: boolean, shared?: boolean) => number;

export interface Level { level: number; tier: number; path: string; reach: number; tris: number; calls: number; mb: number;   dl: number;   images?: Map<object, number>;   spare?: boolean;   shared?: Map<SharedFile, number>;   fetched?: boolean }

export function levelsOf(e: AssetEntry, b: Budget, radius: number, say: (s: string) => void, scale?: TexScale): Level[] {
  const seen = new Set<number>();
  let lods = (Array.isArray(e.lods) ? e.lods : []).filter((l) => l && typeof l.path === 'string' && l.path && Number.isFinite(l.level))
    .sort((p, q) => p.level - q.level).filter((l) => !seen.has(l.level) && !!seen.add(l.level));
  if (!lods.length) lods = [{ level: 0, path: e.path }];
  const n = lods.length;
  const out: Level[] = [], total = releaseMB(e), share = (i: number) => (n === 1 ? 1 : i === 0 ? 0.8 : i === n - 1 ? 0.04 : 0.16 / Math.max(1, n - 2));
  const names = strs(e.extra?.sharedLibrary);
  let prev = 0;
  lods.forEach((l, i) => {
    const t = tierOf(i, n), g = GUIDE[t];
    const known = Number.isFinite(l.triangles) && l.triangles! > 0 ? l.triangles! : 0;
    const show = t === 0 && n > 1 && showcase(e);
    if (known > ceiling(t, radius, e.id, show) * 3 && i < n - 1) { say(`LOD ${l.level} has ${known} triangles, over 3x its guide, and is skipped`); return; }
    if ((known || g.triangles / 2) > b.most && i < n - 1) return;
    const tris = known || g.triangles / 2;
    const reach = Math.max(prev, (Number.isFinite(l.max_distance_m) && l.max_distance_m! > 0 ? l.max_distance_m! : DEFAULT[i === n - 1 ? 2 : t]) * Math.max(b.reach, i === n - 1 ? 0.6 : 0));
    prev = reach;
    const o: Level = { level: l.level, tier: t, path: l.path!, reach, tris, calls: Math.round(g.calls * [0.5, 0.6, 0.5][t]), mb: g.mb / 6, dl: stated(lods[i]) || total * share(i), ...(show && b.ahead === Infinity && { spare: true }) };
    noteSight(o, e, b);
    const gpu = gpuOf(l);
    if (gpu.texture !== undefined) {
      const far = out.length > 0 && out[out.length - 1].reach >= 40, k = (scale?.(t, far) ?? 1) / MIB;
      o.mb = (gpu.geometry ?? tris * PER_TRI[t]) / MIB + gpu.texture * k;
      if (t < 2 && names.length) {
        const each = (SHARED[t] * (scale?.(t, far, true) ?? 1)) / MIB;
        o.images = new Map(names.map((s) => [poolKey(`${t}|${s}`), each]));
      }
    } else if (scale && num(l.texels) && l.texels > 0) {
      const far = out.length > 0 && out[out.length - 1].reach >= 40;
      o.mb = (tris * 80 + l.texels * (16 / 3) * scale(t, far) * (names.length ? OWN[t] : 1)) / MIB;
    }
    out.push(o);
  });
  if (b.owed) noteFiles(out);
  return out;
}

export interface Candidate {
  x: number; z: number; radius: number; priority: number;
  levels: Level[];
  broken: Set<number>;
  d: number; want: number; shown: number;
  owed?: number;
}

export const isOwed = (c: Pick<Candidate, 'owed'>) => c.owed !== undefined && c.owed >= 0;

export function honour(list: readonly Candidate[]) {
  for (const c of list) {
    const k = c.owed;
    if (k !== undefined && k >= 0 && (c.want < 0 || c.want > k) && !c.broken.has(k)) c.want = k;
  }
}

export function choose<T extends Candidate>(list: T[], x: number, z: number, b: Budget): T[] {
  const usable = (c: T, k: number) => {
    if (k < 0) return -1;
    for (let i = k; i < c.levels.length; i++) if (!c.broken.has(i)) return i;
    for (let i = k - 1; i >= 0; i--) if (!c.broken.has(i)) return i;
    return -1;
  };
  lendReach(list, true);
  const owes = b.owed !== undefined, near0 = new Set<T>(), had = new Set<T>();
  for (const c of list) {
    c.d = Math.max(0, Math.hypot(c.x - x, c.z - z) - c.radius);
    let k = c.levels.findIndex((l) => c.d <= l.reach);
    if (owes) {
      const was = isOwed(c);
      if (was && c.owed === usable(c, 0)) had.add(c);
      c.owed = -1;
      if (c.d <= (was ? NEAR * NEAR_HOLD : NEAR)) near0.add(c);
    }
    if (c.want >= 0 && (k < 0 || k > c.want) && c.d <= c.levels[c.want].reach * 1.15) k = c.want;
    if (near0.has(c) && c.levels.length > 1 && (k < 0 || k === c.levels.length - 1)) k = c.levels.length - 2;
    c.want = usable(c, k);
  }
  lendReach(list, false);
  const order = list.filter((c) => c.want >= 0).sort((p, q) => (p.d + 20) / p.priority - (q.d + 20) / q.priority);
  type Seat = { c: T; goal: number; at: number; end: number; mid: number; close: boolean };
  let tris = 0, calls = 0, mb = 0;
  const wire = new Downloads();
  const held = new Map<object, number>();
  let spared = 0;
  const hold = (l: Level, by: number) => {
    mb += by * l.mb;
    if (l.spare) spared += by;
    if (l.images) for (const [i, v] of l.images) {
      const n = (held.get(i) ?? 0) + by;
      if (n === by && by > 0) mb += v;
      if (n) held.set(i, n); else { held.delete(i); mb -= v; }
    }
  };
  const seats: Seat[] = order.map((c) => {
    const end = usable(c, c.levels.length - 1), l = c.levels[end];
    tris += l.tris; calls += l.calls; wire.hold(l, 1); hold(l, 1);
    const close = owes ? near0.has(c) : c.d <= (c.shown >= 0 && c.shown < end ? NEAR * NEAR_HOLD : NEAR);
    let mid = -1;
    for (let k = end - 1; k >= c.want && mid < 0; k--) if (!c.broken.has(k) && (c.levels[k].tier === 1 || close)) mid = k;
    return { c, goal: c.want, at: end, end, mid, close };
  });
  const near = afterMid<Seat>((short, credit) => { wire.mb -= credit; for (const s of short) grant(s, s.goal, false, roomFor(s, b)); wire.mb += credit; });
  const grant = (s: Seat, k: number, firm = false, room = 1, cap = 0, tight = false) => {
    near.before(s, k);
    if (k < 0 || k >= s.at) return false;
    const { c } = s, had = c.levels[s.at], l = c.levels[k], kept = c.shown >= 0 && c.shown <= k && !letGo(c, k) ? 1.1 : 1, was = mb;
    if (s.at < s.end) hold(had, -1);
    hold(l, 1);
    const t = tris - had.tris + l.tris, n = calls - had.calls + l.calls, before = wire.mb;
    wire.hold(had, -1); wire.hold(l, 1);
    const w = wire.mb;
    const more = Math.min(spared, SHOWCASE.most);
    if (mb > (cap || b.mb * (1 + SHOWCASE.mb * more) * (tight ? room + (kept > 1 ? ROOM.kept : 0) : kept > 1 ? 1 : room)) || (!firm && (t > b.triangles * kept || n > b.calls * kept || ((!owes || w > before + 1e-6) && w > b.download * (1 + SHOWCASE.download * more) * kept)))) {
      hold(l, -1);
      if (s.at < s.end) hold(had, 1);
      wire.hold(l, -1); wire.hold(had, 1); wire.mb = before;
      mb = was;
      return false;
    }
    tris = t; calls = n; s.at = k;
    return true;
  };
  const fill = (s: Seat, firm = false, room = 1, tight = false) => { for (let k = s.goal; k < s.at; k++) if (!s.c.broken.has(k) && grant(s, k, firm, room, 0, tight)) break; };
  const inside = new Set(seats.filter((s) => inShowcase(s.c.x, s.c.z, s.c.radius)));
  const rank = (s: Seat, k: number) => ((s.c.d + 20) / s.c.priority) * (s.c.shown >= 0 && s.c.shown <= k ? 0.85 : 1) * (inside.has(s) ? AREA_LEAD : 1);
  const first = seats.slice().sort((p, q) => p.c.d - q.c.d);
  const by = (k: (s: Seat) => number) => seats.slice().sort((p, q) => rank(p, k(p)) - rank(q, k(q)));
  const mids = by((s) => s.mid), on = (s: Seat) => s.c.shown >= 0 && s.c.shown < s.end;
  if (owes) {
    const beside = first.filter((s) => s.close), { few, within, most } = b.owed!;

    const lead = (s: Seat) => (s.c.d + 20) * (had.has(s.c) ? 0.85 : 1), deep = (s: Seat) => Math.hypot(s.c.x - x, s.c.z - z) / Math.max(1, s.c.radius);
    const due = beside.slice().sort((p, q) => lead(p) - lead(q) || deep(p) - deep(q))
      .filter((s, i) => i < few || (within > 0 && s.c.d <= within * (had.has(s.c) ? NEAR_HOLD : 1))).slice(0, most);
    const owed = new Set(due);
    for (const s of due) s.goal = usable(s.c, 0);
    for (const s of beside) if (s.mid >= 0 && s.c.levels[s.mid].tier === 1) grant(s, s.mid, true, 1, Infinity);
    const serve = (s: Seat, i: number) => {
      const room = i < FIRST || had.has(s.c) ? 1 : 0.97;
      for (let k = s.goal; k < s.at; k++) if (!s.c.broken.has(k) && grant(s, k, true, room)) break;
    };
    due.slice(0, FIRST).forEach(serve);
    for (const s of beside) grant(s, s.mid, true);
    first.slice(0, FIRST).forEach((s, i) => { if (!owed.has(s)) fill(s, i === 0 && !s.close); });
    if (due.length > FIRST) {
      for (const s of mids) if (!s.close && s.c.d <= RING * (on(s) ? 1.15 : 1)) grant(s, s.mid);
      due.slice(FIRST).forEach((s) => serve(s, FIRST));
    }
    for (const s of beside) s.c.owed = s.at;
  } else {
    for (const s of seats) if (s.close) grant(s, s.mid, true);
    first.slice(0, FIRST).forEach((s, i) => fill(s, i === 0));
  }
  near.arm(first, b);
  const later: Seat[] = [], beyond: Seat[] = [], ahead = owes && b.ahead === Infinity;
  for (const s of mids) {
    if (s.close || s.mid < 0 || s.c.d > b.ahead * (on(s) ? 1.15 : 1)) continue;
    if (ahead && s.c.d > RING * (on(s) ? 1.15 : 1)) { beyond.push(s); continue; }
    if (inside.size && !inside.has(s) && s.c.d > YIELD * (on(s) ? 1.5 : 1)) later.push(s); else grant(s, s.mid);
  }
  const goals = by((s) => s.goal);
  if (ahead) {
    let distant = 0;
    const far = (s: Seat, most: number) => { if (grant(s, s.mid, false, 1, b.mb * most)) distant++; };
    for (const s of beyond) if (on(s)) far(s, DISTANT.keep);
    for (const s of goals) {
      const held = s.c.shown >= 0 && s.c.shown <= s.goal ? 1.3 : 1;
      if (s.close) fill(s, false, 0.97);
      else if (s.c.d <= Math.max(AHEAD, SIGHTED * sightBand(s.c.levels[s.goal])) * held) fill(s, false, ROOM.ahead, true);
    }
    for (const s of beyond) if (s.c.d <= DISTANT.reach) far(s, DISTANT.room);
    const out = new Set(beyond);
    for (const s of goals) {
      if (!out.has(s)) fill(s, false, ROOM.rest, true);
      else if (s.c.levels[s.goal].tier === 0) grant(s, s.goal, false, ROOM.rest, 0, true);
    }
    for (const s of beyond) far(s, distant < DISTANT.few ? DISTANT.least : DISTANT.spare);
  } else {
    if (later.length) for (const s of goals) if (inside.has(s)) fill(s, false, 0.97);
    for (const s of later) grant(s, s.mid);
    for (const s of goals) fill(s, false, 0.97);
  }
  for (const s of seats) s.c.want = s.at;
  return order;
}

export interface Idle { key: unknown; mb: number; since: number; d: number }
export function evict<T extends Idle>(idle: T[], used: number, cap: number, now: number, all = false): T[] {
  const out: T[] = [];
  let left = used;
  for (const i of idle.slice().sort((p, q) => p.since - q.since || q.d - p.d)) {
    if (all || left > cap || now - i.since > 20 || i.d > 800) { out.push(i); left -= i.mb; }
  }
  return out;
}

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const vec = (v: unknown, n: number) => Array.isArray(v) && v.length >= n && v.slice(0, n).every(num);
const strs = (v: unknown) => (Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string' && !!s) : typeof v === 'string' && v ? [v] : []);
const list = <T>(v: unknown, name: string, ok: (q: T) => boolean, say: (s: string) => void): T[] | undefined => {
  if (v === undefined || v === null) return undefined;
  if (!Array.isArray(v)) { say(`${name} is not a list`); return undefined; }
  const out = v.filter((q): q is T => !!q && typeof q === 'object' && ok(q));
  if (out.length < v.length) say(`${name}: ${v.length - out.length} malformed entries ignored`);
  return out;
};
export const isDoor = (d: HeroDoor) => vec(d.at, 2);
export const isLamp = (l: HeroLamp) => vec(l.at, 3);

export function readSpec(raw: unknown, say: (s: string) => void): HeroSpec | null {
  const r = raw as HeroSpec | undefined;
  if (!r || typeof r !== 'object') { say('no extra.hero'); return null; }
  if (!vec(r.origin, 3)) { say('origin missing or malformed'); return null; }
  const s: HeroSpec = { origin: [r.origin[0], r.origin[1], r.origin[2]], buildings: strs(r.buildings) };
  if (typeof r.landmark === 'string' && r.landmark) s.landmark = r.landmark;
  if (r.standalone === true) s.standalone = true;
  if (r.inset !== undefined && r.inset !== null) {
    const inset = readInset(r.inset, say);
    if (!inset) return null;
    if (s.buildings!.length) say('an inset replaces no whole building; `buildings` ignored');
    s.inset = inset; s.buildings = []; s.standalone = true; delete s.landmark;
  }
  if (num(r.radius) && r.radius > 0) s.radius = r.radius;
  if (r.collision === 'own' || r.collision === 'keep') s.collision = r.collision;
  else if (r.collision !== undefined) say(`unknown collision ${JSON.stringify(r.collision)}`);
  if (r.ownsStorefronts === true) s.ownsStorefronts = true; else if (r.ownsStorefronts) s.ownsStorefronts = strs(r.ownsStorefronts);
  const lamps = list<HeroLamp>(r.lamps, 'lamps', isLamp, say); if (lamps) s.lamps = lamps;
  const doors = list<HeroDoor>(r.doors, 'doors', isDoor, say); if (doors) s.doors = doors;
  if (r.replaceDoors === true) s.replaceDoors = true;
  if (r.windows === false) s.windows = false;
  else if (r.windows && typeof r.windows === 'object') {
    const w = r.windows;
    s.windows = { ...(num(w.lit) && { lit: Math.min(1, Math.max(0, w.lit)) }), ...(typeof w.color === 'string' && { color: w.color }), ...(num(w.intensity) && w.intensity >= 0 && { intensity: w.intensity }),
      ...(vec(w.cell, 2) && w.cell![0] > 0.3 && w.cell![1] > 0.3 && { cell: w.cell }), ...(w.auto === true && { auto: true }) };
  }
  if (r.shadow === 'lod' || r.shadow === 'self' || r.shadow === 'none' || r.shadow === 'auto') s.shadow = r.shadow;
  const hide = strs(r.hide); if (hide.length) s.hide = hide;
  const clear = list<HeroClearing>(r.clear, 'clear', (c) => (Array.isArray(c.polygon) && c.polygon.length >= 3 && c.polygon.every((p) => vec(p, 2))) || (vec(c.at, 2) && num(c.radius) && c.radius > 0), say);
  if (clear) s.clear = clear;
  if (num(r.priority) && r.priority > 0) s.priority = Math.min(5, Math.max(0.2, r.priority));
  return s;
}
