
import type { InteriorFloor, InteriorLayout } from '../api.ts';
import type { Seated } from '../ewperf/cause-seat.ts';
import { LEAST_CLEAR, LEAST_PITCH } from '../gen/fit-stack-mark.ts';
import { roomIn, type HeroHop, type HeroLevel, type HeroSpec } from '../hero-spec.ts';
import { normKind } from '../kinds.ts';
import { groundSamples } from '../prepare.ts';
import { fillOf, floorOf, withFill } from '../sc-fill/spec.ts';
import { coreLevel } from './staircore-level.ts';
import { coreDoor, coresOf } from './staircore-spec.ts';
import { walksOf } from './walkstair-spec.ts';

type Marked = InteriorFloor & { seated?: Seated };
type Obj = Record<string, unknown>;

const PITCH = 3.5;
const TIGHT = 2.2;
const MOST = 12;
const SLACK = 0.1;
const WELLS = 3.2;
const SLAB = 0.3;

const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const done = new WeakMap<InteriorLayout, Set<number>>();
const met = new WeakMap<InteriorLayout, Map<number, number>>();
const left = new WeakMap<InteriorLayout, Set<number>>();
const cored = new WeakMap<InteriorLayout, boolean>();
export const leftStreet = (L: InteriorLayout, level: number) => !!left.get(L)?.has(level);

export interface Told { y: number; walk: boolean }
const toldHops = new WeakMap<HeroHop, number>();
export const toldAt = (k: HeroHop) => toldHops.get(k);

export function toldOf(spec: HeroSpec, raw: unknown): Map<HeroHop, Told> {
  const out = new Map<HeroHop, Told>(), s = obj(raw), links = withFill(s).links, levels = Array.isArray(s.levels) ? s.levels.map(obj) : [];
  for (const w of walksOf(spec)) out.set(w.hop, { y: w.y, walk: true });
  if (!Array.isArray(links)) return out;
  links.forEach((q, i) => {
    const k = obj(q), a = obj(k.arrive);
    if (k.mode !== 'leave') return;
    const y = Array.isArray(a.at) && a.at.length === 3 ? a.at[1] : a.y;
    const id = (typeof k.id === 'string' && k.id) || `link${i}`, from = fin(k.from) ? k.from : k.level;
    const hop = spec.hops.find((h) => h.leave && h.id === id && (h.at.level === from || from === undefined) && h.to.level === (fin(k.to) ? k.to : h.at.level));
    if (!hop || !fin(y) || out.get(hop)?.walk) return;
    const own = Array.isArray(k.at) && k.at.length === 3 ? k.at[1] : fin(k.y) ? k.y : levels.find((l) => l.level === hop.at.level)?.y;
    if (!fin(own)) return;
    const rise = y - own, way = hop.to.level - floorOf(spec, hop.at.level);
    if (way ? rise * Math.sign(way) < 1 : Math.abs(rise) > 1) return;
    out.set(hop, { y: hop.at.y + rise, walk: false });
  });
  return out;
}

const same = (spec: HeroSpec, l: HeroLevel) => spec.hops.filter((k) => k.leave && k.at.level === l.level && k.to.level === floorOf(spec, l.level));
const isCore = (k: string | undefined) => /^(stairs|elevator)$/.test(normKind(k));

function shared(ys: number[]) {
  const near = (y: number) => ys.filter((v) => Math.abs(v - y) < 0.3).length;
  return ys.reduce((m, y) => (near(y) > near(m) ? y : m));
}

function untold(spec: HeroSpec, raw: unknown): Set<HeroHop> {
  const links = withFill(obj(raw)).links, out = new Set<HeroHop>();
  if (!Array.isArray(links)) return out;
  links.forEach((q, i) => {
    const k = obj(q);
    if (k.mode !== 'leave' || fin(k.y) || (Array.isArray(k.at) && k.at.length === 3)) return;
    const id = (typeof k.id === 'string' && k.id) || `link${i}`;
    for (const h of spec.hops) if (h.leave && h.id === id) out.add(h);
  });
  return out;
}

export function meetOf(spec: HeroSpec, l: HeroLevel, mute?: Set<HeroHop>, told?: Map<HeroHop, Told>): number {
  const doors = same(spec, l).filter((k) => k.id !== 'onward' || k.label);
  const ys = doors.map((k) => told?.get(k)?.y ?? (mute?.has(k) ? roomIn(l, k.at.at[0], k.at.at[1])?.spot.y ?? k.at.y : k.at.y));
  if (ys.length) return shared(ys);
  if (l.rooms.length && l.rooms.every((r) => isCore(r.room.kind))) return shared(l.rooms.map((r) => r.spot.y));
  return l.y;
}

export interface Ask {
  base: number;
  held: Map<number, number>;
  joined: Set<number>;
  told: Map<number, Told>;
  cores?: Map<number, number>;
  grade?: Map<number, number>;
  doors: Map<number, number[]>;
  fixed: Set<number>;
  seated?: Set<number>;
  generated: boolean;
  ground?: (x: number, z: number) => number;
}

export const aligned = (L: InteriorLayout) => done.has(L);

export function alignStack(L: InteriorLayout, ask: Ask): number {
  const F = L.floors as Marked[], n = F.length;
  if (!n || done.has(L)) return 0;
  const fixed = new Set([...ask.doors.keys(), ...ask.fixed]), level = new Map<number, number>();
  const moved = new Set<number>();
  done.set(L, fixed); met.set(L, level); left.set(L, moved); cored.set(L, !!ask.cores?.size || [...ask.told.values()].some((t) => t.walk));
  const { base, grade } = ask, was = F.map((f) => f.y);
  const g = Math.max(0, F.findIndex((f) => !f.basement));
  const rec = (i: number) => grade?.get(F[i].level);

  const step: number[] = [];
  for (let i = 0; i + 1 < n; i++) {
    const a = rec(i), c = rec(i + 1);
    if (F[i].basement && was[i + 1] - was[i] < 1) step.push(a !== undefined && c !== undefined && c - a >= 1 ? Math.min(12, Math.max(LEAST_PITCH, c - a)) : Math.max(PITCH, Math.min(6, F[i].height)));
    else step.push(Math.max(0, was[i + 1] - was[i]));
  }
  const nat = was.slice();
  for (let i = g - 1; i >= 0; i--) nat[i] = nat[i + 1] - step[i];
  const least = step.map((s, i) => Math.min(F[i].basement ? TIGHT : LEAST_PITCH, s));
  const rise = (a: number, c: number) => { let r = 0; for (let i = a; i < c; i++) r += least[i]; return r; };

  const pins = new Map<number, number>();
  const agrees = (i: number, y: number) => [...pins].every(([k, v]) => (k < i ? y - v : v - y) >= rise(Math.min(i, k), Math.max(i, k)) - 0.01);
  const pin = (i: number, y: number) => { if (!pins.has(i) && agrees(i, y)) pins.set(i, y); };
  const kept = (i: number, y: number) => {
    const D = ask.doors.get(F[i].level);
    if (!D?.length) return y;
    const most = (d: number) => Math.abs(d - base - was[i]) + SLACK;
    const lo = Math.max(...D.map((d) => d - base - most(d))), hi = Math.min(...D.map((d) => d - base + most(d)));
    return Math.min(hi, Math.max(lo, y));
  };
  const fits = (i: number, y: number) => Math.abs(y - nat[i]) <= MOST;
  const order = F.map((_, i) => i);

  for (const i of order) { const t = ask.told.get(F[i].level); if (t?.walk && (fits(i, t.y - base) || Math.abs(t.y - base - was[i]) <= MOST)) pin(i, t.y - base); }
  for (const i of order) { const c = ask.cores?.get(F[i].level); if (c !== undefined && (fits(i, c - base) || Math.abs(c - base - was[i]) <= MOST)) pin(i, c - base); }
  for (const i of order) if (ask.fixed.has(F[i].level) && !ask.seated?.has(F[i].level)) pin(i, was[i]);
  const held = order.filter((i) => ask.held.has(F[i].level) && fits(i, ask.held.get(F[i].level)! - base)).sort((a, b) => Math.abs(a - g) - Math.abs(b - g));
  for (const i of held.filter((i) => ask.joined.has(F[i].level))) {
    const l = F[i].level, y = ask.held.get(l)! - base, street = ask.seated?.has(l) ? was[i] : ask.doors.get(l)?.length ? kept(i, y) : y;
    pin(i, y);
    if (pins.get(i) !== y) continue;
    level.set(l, y);
    fixed.delete(l);
    if (Math.abs(street - y) > 0.005) moved.add(l);
  }
  for (const i of order) if (ask.seated?.has(F[i].level) && ask.fixed.has(F[i].level)) pin(i, was[i]);
  for (const i of [...order].sort((a, b) => Math.abs(a - g) - Math.abs(b - g))) {
    const l = F[i].level;
    if (!ask.doors.get(l)?.length || pins.has(i)) continue;
    const want = ask.told.get(l)?.y ?? ask.held.get(l);
    const y = kept(i, want === undefined ? nat[i] : want - base);
    pin(i, fits(i, y) ? y : was[i]);
  }
  for (const i of order) { const t = ask.told.get(F[i].level); if (t && fits(i, t.y - base)) pin(i, t.y - base); }
  for (const i of held) pin(i, ask.held.get(F[i].level)! - base);
  for (const i of held) {
    if (pins.has(i) || !F[i].basement) continue;
    let y = ask.held.get(F[i].level)! - base;
    for (const [k, v] of pins) y = k < i ? Math.max(y, v + rise(k, i)) : Math.min(y, v - rise(i, k));
    pin(i, y);
  }
  if (!pins.size) pin(g, was[g]);

  const keys = [...pins.keys()].sort((a, b) => a - b), to = nat.slice();
  for (const [k, y] of pins) to[k] = y;
  const low = keys[0], high = keys[keys.length - 1];
  for (let i = low - 1; i >= 0; i--) to[i] = to[i + 1] - step[i];
  for (let i = high + 1; i < n; i++) to[i] = to[i - 1] + step[i - 1];
  for (let m = 0; m + 1 < keys.length; m++) {
    const a = keys[m], c = keys[m + 1], room = to[c] - to[a] - rise(a, c);
    let spare = 0;
    for (let i = a; i < c; i++) spare += step[i] - least[i];
    for (let i = a; i < c - 1; i++) to[i + 1] = to[i] + least[i] + (spare > 0.01 ? (room * (step[i] - least[i])) / spare : room / (c - a));
  }
  for (let i = n - 1; i > high; i--) {
    const lid = F[i].stack?.lid, roof = lid === undefined ? Infinity : Math.max(was[i], lid - Math.min(F[i].height, LEAST_CLEAR));
    const cap = Math.min(roof, i < n - 1 ? to[i + 1] - least[i] : Infinity);
    if (to[i] > cap) to[i] = Math.max(cap, to[high] + rise(high, i));
  }
  for (let i = high + 1; i < n; i++) to[i] = Math.max(to[i], to[i - 1] + least[i - 1]);

  let top = -Infinity;
  if (ask.ground) for (const f of F) {
    for (const [x, z] of groundSamples(f.rooms.filter((r) => r.kind !== 'void' && r.polygon?.[0]?.length).map((r) => r.polygon))) top = Math.max(top, ask.ground(x, z));
  }
  let count = 0;
  F.forEach((f, i) => {
    const by = to[i] - was[i], next = i + 1 < n ? to[i + 1] - to[i] : Infinity;
    const shifted = Math.abs(by) > 0.005 || (i + 1 < n && Math.abs(to[i + 1] - was[i + 1]) > 0.005);
    if (!shifted) return;
    if (Math.abs(by) > 0.005) count++;
    f.y = to[i];
    const full = !ask.generated && !f.stack?.fitted && i + 1 < n && Math.abs(step[i] - f.height) < 0.05;
    if (full && (f.basement || Math.abs(next - f.height) >= 0.05)) f.height -= SLAB;
    const lid = f.stack && by > 0 ? Math.max(f.stack.lid - f.y, Math.min(f.height, LEAST_CLEAR)) : Infinity;
    const room = Math.min(i + 1 < n && next >= least[i] - 0.01 ? next - 0.2 : Infinity, lid);
    if (f.height > room) {
      f.height = Math.max(LEAST_CLEAR, room);
      if (f.stack) f.stack = { ...f.stack, fitted: true };
    }
    if (f.stack && f.stack.lid < f.y + f.height) f.stack = { ...f.stack, lid: f.y + f.height };
    if (Math.abs(by) <= 0.005) return;
    const y = base + f.y, sunk = !!f.basement || by < 0;
    f.seated = { by: (f.seated?.by ?? 0) + by, top: Number.isFinite(top) ? top : f.seated?.top ?? y, low: !!f.seated?.low || (sunk && y < top + WELLS) };
  });
  return count;
}

export function asksOf(specs: HeroSpec[], raw: (s: HeroSpec) => unknown, inward: (k: HeroHop) => boolean): Pick<Ask, 'held' | 'joined' | 'told' | 'cores'> {
  const held = new Map<number, number>(), joined = new Set<number>(), told = new Map<number, Told>(), cores = new Map<number, number>();
  for (const s of specs) {
    const r = raw(s), T = toldOf(s, r), fill = fillOf(s), mute = untold(s, r);
    for (const [k, t] of T) toldHops.set(k, t.y);
    for (const l of s.levels) {
      const n = floorOf(s, l.level), joins = same(s, l).some((k) => (k.id !== 'onward' || k.label) && !inward(k));
      if (held.has(n) && (joined.has(n) || !joins)) continue;
      held.set(n, meetOf(s, l, mute, T));
      if (joins) joined.add(n);
    }
    for (const [k, t] of T) {
      if (inward(k) || (fill && !fill.floors.includes(k.to.level))) continue;
      const had = told.get(k.to.level);
      if (!had || (t.walk && !had.walk)) told.set(k.to.level, t);
    }
  }
  for (const s of specs) for (const k of s.hops) if (coreDoor(k) && !cores.has(k.to.level)) cores.set(k.to.level, k.at.y);
  if (cores.size) for (const s of specs) for (const c of coresOf(s)) for (const n of c.levels) {
    const to = floorOf(s, n), y = cores.has(to) ? undefined : coreLevel(specs, to);
    if (y !== undefined) cores.set(to, y);
  }
  return { held, joined, told, cores };
}
export const joinedLevels = (L: InteriorLayout) => !!met.get(L)?.size || !!cored.get(L);

export function holdAligned(L: InteriorLayout) {
  const level = met.get(L);
  if (!level) return () => {};
  const held = L.floors.map((f) => ({ f, y: f.y, height: f.height, stack: f.stack, seated: (f as Marked).seated }));
  return () => {
    let moved = false;
    for (const h of held) {
      if (Math.abs(h.f.y - h.y) < 0.005) continue;
      moved = true;
      const f = h.f as Marked;
      f.y = h.y; f.height = h.height;
      if (h.stack) f.stack = h.stack; else delete f.stack;
      if (f.seated) f.seated = { ...f.seated, by: h.seated?.by ?? 0, low: !!h.seated?.low || !!f.basement || f.seated.low };
      if (level.has(f.level)) left.get(L)?.add(f.level);
    }
    return moved;
  };
}

export function keepDoors(L: InteriorLayout, base: number, keep: Set<number>) {
  const level = met.get(L);
  if (!level?.size) return;
  const F = L.floors as Marked[], held = done.get(L)!, to = F.map((f) => f.y);
  const stays = F.map((f) => keep.has(f.level) || held.has(f.level));
  F.forEach((f, i) => {
    const y = level.get(f.level);
    if (y === undefined || stays[i]) return;
    if (F.some((q, j) => stays[j] && (j < i ? y - to[j] : to[j] - y) < TIGHT * Math.abs(j - i) - 0.01)) return;
    to[i] = y; stays[i] = true;
  });
  if (to.every((y, i) => Math.abs(y - F[i].y) < 0.005)) return;
  for (let i = 1; i < F.length; i++) if (!stays[i]) to[i] = Math.max(to[i], to[i - 1] + TIGHT);
  for (let i = F.length - 2; i >= 0; i--) if (!stays[i]) to[i] = Math.min(to[i], to[i + 1] - TIGHT);
  F.forEach((f, i) => {
    const by = to[i] - f.y, next = i + 1 < F.length ? to[i + 1] - to[i] : Infinity;
    if (next >= TIGHT - 0.01 && f.height > next - 0.2) f.height = Math.max(LEAST_CLEAR, next - 0.2);
    if (Math.abs(by) < 0.005) return;
    f.y = to[i];
    if (f.stack && f.stack.lid < f.y + f.height) f.stack = { ...f.stack, lid: f.y + f.height };
    if (f.seated || f.basement || by < 0) f.seated = { by: (f.seated?.by ?? 0) + by, top: f.seated?.top ?? base + f.y + WELLS, low: !!f.seated?.low || !!f.basement || by < 0 };
  });
}

export function lowerBasements(L: InteriorLayout, base: number, keep: Set<number>) {
  const held = done.get(L);
  if (!held) return;
  const F = L.floors as Marked[];
  for (let i = F.length - 2; i >= 0; i--) {
    const f = F[i], up = F[i + 1];
    if (!f.basement || keep.has(f.level) || held.has(f.level) || up.y - f.y >= 1) continue;
    const by = up.y - PITCH - f.y;
    f.y += by;
    if (f.height > PITCH - 0.2) f.height = PITCH - 0.2;
    f.seated = { by: (f.seated?.by ?? 0) + by, top: f.seated?.top ?? up.seated?.top ?? base + up.y, low: true };
  }
}
