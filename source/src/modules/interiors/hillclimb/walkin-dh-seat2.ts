
import type { HeroLevel, HeroSpec } from '../hero-spec.ts';
import { movedBy, noteMoved } from './walkin-dh-deps-hook.ts';
import { keepClear } from './walkin-dh-ground-hook.ts';
import { levelOff, noteLevels, type LevelShifts } from './walkin-dh-seat2-hook.ts';
import { TABLE, type Entry } from './walkin-dh-seat2-table.ts';
import { restLevels } from './walkin-rest-authored.ts';

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.map(obj) : []);
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export const MOST = 3;
const HEADROOM = 2.2;

export const seating = { on: false };

export function seatLevels(config: { capture?: boolean; params?: URLSearchParams }) {
  seating.on = !config.capture && config.params?.get('dhseat') !== 'off';
}

let asked: LevelShifts | null = null;
const wanted = (): LevelShifts => asked ?? {};
export function askLevels(a: LevelShifts | null) { asked = a; }

interface Storey { level: number; y: number; h: number; low: number; sees: number[] | null; sealed: boolean }

function storeys(s: Obj, raw: Obj[], shape: { low: number; sunken: boolean }[], oy: number): Storey[] {
  return raw.map((l, i) => {
    const y = l.y as number, next = raw[i + 1], h = fin(l.height) ? l.height : next ? (next.y as number) - y : 3.2;
    return { level: l.level as number, y, h: Math.min(60, Math.max(2, h)), low: shape[i].low - oy, sees: Array.isArray(l.sees) ? l.sees.filter(fin) : null, sealed: typeof l.sealed === 'boolean' ? l.sealed : shape[i].sunken };
  });
}

export function groupsOf(s: Obj, L: Storey[]): number[][] {
  const at = new Map(L.map((l, i) => [l.level, i])), up = L.map((_, i) => i);
  const root = (i: number): number => (up[i] === i ? i : (up[i] = root(up[i])));
  const join = (a: number | undefined, b: number | undefined) => { if (a !== undefined && b !== undefined) up[root(b)] = root(a); };
  const under = (y: number) => Math.max(0, L.findLastIndex((l) => l.y <= y + 0.6));
  const levelIn = (o: Obj, named: unknown) => {
    if (fin(named)) return at.get(named);
    const y = Array.isArray(o.at) && o.at.length === 3 ? o.at[1] : o.y;
    return fin(y) ? under(y) : at.get(0) ?? 0;
  };
  for (const k of list(s.links)) {
    const mode = (typeof k.mode === 'string' && k.mode) || (k.kind === 'elevator' ? 'teleport' : 'walk');
    if (mode === 'teleport' || mode === 'leave' || mode === 'connect' || !fin(k.to)) continue;
    join(levelIn(k, fin(k.from) ? k.from : k.level), at.get(k.to));
  }
  for (const x of list(s.exits)) { const i = obj(x.inside).level; if (fin(i)) join(levelIn(x, x.level), at.get(i)); }
  L.forEach((l, i) => {
    if (l.sees) for (const n of l.sees) join(i, at.get(n));
    else for (const j of [i - 1, i + 1]) if (L[j] && (L[j].sealed === l.sealed || !L[j].sealed)) join(i, j);
  });
  const out = new Map<number, number[]>();
  L.forEach((l, i) => { const r = root(i); out.set(r, [...(out.get(r) ?? []), l.level]); });
  return [...out.values()];
}

const near = (a: number, b: number) => Math.abs(a - b) < 0.02;

export function holds(t: Entry, s: Obj, raw: Obj[]) {
  const o = s.origin as number[], lift = fin(s.lift) ? s.lift : null;
  if ((lift === null) !== (t.lift === null) || (lift !== null && !near(lift, t.lift!)) || !o.every((v, i) => near(v, t.origin[i]))) return false;
  if (raw.length !== t.stack.length || !raw.every((l, i) => l.level === t.stack[i][0] && near(l.y as number, t.stack[i][1]))) return false;
  return list(s.exits).length === t.exits;
}

export interface Plan {
  by: Map<number, number>;
  whole: number;
  of(level: number): number;
  stack: { level: number; y: number }[];
}

export function planLevels(id: string, s: Obj, raw: Obj[], shape: { low: number; top: number; sunken: boolean }[], lift: number, warn = (m: string) => console.warn(`[interiors] ${id}: ${m}`)): Plan | null {
  if (!seating.on || raw.length < 2) return null;
  const t = (Object.hasOwn(TABLE, id) ? TABLE[id] : undefined) ?? restLevels(id, s), mine = wanted()[id];
  const good = t && holds(t, s, raw) ? t : undefined;
  const want: Record<number, number> = { ...good?.levels, ...mine };
  if (!Object.keys(want).length) return null;
  const oy = (s.origin as number[])[1], L = storeys(s, raw, shape, oy);
  const was = good ? good.was : fin(s.lift) ? s.lift : list(s.skywells).length ? 0 : Math.max(0, ...shape.filter((q) => !q.sunken).map((q) => q.top + 0.15 - q.low));
  const whole = Math.abs(lift - was) < 1e-3 ? 0 : lift - was;
  const total = new Map(L.map((l) => [l.level, whole]));
  for (const g of groupsOf(s, L)) {
    const said = g.filter((n) => fin(want[n])).map((n) => want[n]);
    if (!said.length) continue;
    if (said.some((v) => Math.abs(v - said[0]) > 1e-3)) { warn(`levels ${g.join(', ')} move as one but were given ${said.join(', ')}`); continue; }
    if (Math.abs(said[0]) > MOST) { warn(`level ${g[0]} can't move ${said[0]} m`); continue; }
    for (const n of g) total.set(n, said[0]);
  }
  for (let i = 1; i < L.length; i++) {
    const a = L[i - 1], b = L[i], da = total.get(a.level)!, db = total.get(b.level)!;
    if (da - db > 1e-3 && b.low + db - (a.y + da) < Math.min(HEADROOM, b.low - a.y)) { warn(`level ${a.level} would close in on level ${b.level}`); return null; }
  }
  const by = new Map(L.map((l) => [l.level, Math.round((total.get(l.level)! - whole) * 1e4) / 1e4]));
  if (![...by.values()].some((v) => v !== 0)) return null;
  return { by, whole, of: (n) => by.get(n) ?? 0, stack: L.map((l) => ({ level: l.level, y: l.y })) };
}

const plans = new WeakMap<object, Plan>();
export const planOf = (spec: Pick<HeroSpec, 'origin'>): Plan | undefined => plans.get(spec.origin);

export function bindLevels(spec: HeroSpec, p: Plan | null) {
  if (!p) return;
  plans.set(spec.origin, p);
  noteLevels(spec.origin, p.by, p.stack);
}

export function settleLevels(spec: HeroSpec) {
  const p = planOf(spec);
  if (!p) return spec;
  if (spec.levels.some((l) => p.of(l.level) < 0 && levelShift(spec, l.level) < 0)) keepClear(spec.id);
  return spec;
}

export const levelShift = (spec: Pick<HeroSpec, 'origin'>, level: number) => { const p = planOf(spec); return p ? p.whole + p.of(level) : movedBy(spec); };

export function levelGroups(spec: HeroSpec, s: Obj): number[][] {
  const raw = list(s.levels).filter((l) => spec.levels.some((q) => q.level === l.level) && fin(l.y)).sort((a, b) => (a.y as number) - (b.y as number));
  const of = (l: Obj) => spec.levels.find((q) => q.level === l.level) as HeroLevel;
  return groupsOf(s, storeys(s, raw, raw.map((l) => ({ low: of(l).low - levelOff(spec.origin, l.level), sunken: of(l).sunken })), spec.origin[1]));
}

export function specOn(spec: HeroSpec, level: number): HeroSpec {
  const d = levelOff(spec.origin, level);
  if (!d) return spec;
  const c: HeroSpec = { ...spec, origin: [spec.origin[0], spec.origin[1] + d, spec.origin[2]], lift: spec.lift + d };
  noteMoved(c, levelShift(spec, level));
  return c;
}
