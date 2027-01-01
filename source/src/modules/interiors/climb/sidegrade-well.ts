

import type { Entrance, XZ } from '../../../core/data.ts';
import type { FloorSurvey } from '../api.ts';
import type { Rect } from '../geom.ts';
import type { Cut, Exit, Plan } from '../plan.ts';

export interface Tread { r: Rect; y: number; up: XZ; flat: boolean }

export interface Rim { a: XZ; b: XZ; out: XZ; y: number;   walled: boolean;   head: boolean;   door: boolean;   of: number }

export interface Well {
  exit: Exit;
  cut: Cut;
  room: number;
  drop: number;
  rise: number;
  n: number; tread: number; width: number;
  head: number;
  run: number;
  lands: boolean;
  treads: Tread[];
  legs: Rect[];
  rims: Rim[];
  box: Rect;
  stand: XZ; face: XZ;
  top: XZ;
  path: XZ[];
}

interface Dug { wells: Well[]; deep: number; masked?: { of: Uint8Array; reach: Uint8Array } }
const dug = new WeakMap<object, Dug>();
const NONE: Well[] = [];

export const wellsOf = (plan: object): readonly Well[] => dug.get(plan)?.wells ?? NONE;
export const depthOf = (plan: object) => dug.get(plan)?.deep ?? 0;
export const GUARDED = 0.45;
export const guarded = (w: Well) => Math.abs(w.drop) > GUARDED;
export const graded = (plan: object) => dug.has(plan);
export function keepWells(plan: Plan, wells: Well[]) {
  if (wells.length) dug.set(plan, { wells, deep: Math.max(0, ...wells.map((w) => w.drop)) }); else dug.delete(plan);
}

const holds = (r: Rect, x: number, z: number, pad = 0) => x >= r.x0 - pad && x <= r.x1 + pad && z >= r.z0 - pad && z <= r.z1 + pad;

export function wellAt(plan: object, x: number, z: number, pad = 0): Well | undefined {
  const D = dug.get(plan);
  if (!D) return undefined;
  for (const w of D.wells) if (holds(w.box, x, z, pad)) for (const l of w.legs) if (holds(l, x, z, pad)) return w;
  return undefined;
}

export function levelAt(plan: object, x: number, z: number): number {
  const w = wellAt(plan, x, z);
  if (!w) return 0;
  for (const t of w.treads) if (holds(t.r, x, z)) return t.y;
  return 0;
}

export const wellOf = (plan: object, e: Exit) => wellsOf(plan).find((w) => w.exit === e);
export const sunkBy = (plan: object, c: Cut) => wellsOf(plan).find((w) => w.cut === c)?.drop ?? 0;
export const tallOf = (plan: object, c: Cut) => { const w = wellsOf(plan).find((q) => q.cut === c); return w ? w.head + w.drop : c.y1; };

export interface Bevel { exit: Exit; cut: Cut; up: number }
const bevels = new WeakMap<object, Bevel[]>();
export const bevelsOf = (plan: object): readonly Bevel[] => bevels.get(plan) ?? [];
export const keepBevels = (plan: object, list: Bevel[]) => { if (list.length) bevels.set(plan, list); };

function levelReach(plan: Plan): Uint8Array {
  const D = dug.get(plan);
  if (!D) return plan.reach;
  if (D.masked?.of !== plan.reach) {
    const reach = plan.reach.slice(), g = plan.grid;
    for (const w of D.wells) for (const l of w.legs) {
      const r = { x0: l.x0 - 0.35, z0: l.z0 - 0.35, x1: l.x1 + 0.35, z1: l.z1 + 0.35 };
      g.forRect(r, (k) => { if (holds(r, g.cx(k), g.cz(k))) reach[k] = 0; });
    }
    D.masked = { of: plan.reach, reach };
  }
  return D.masked.reach;
}

export function levelOf(plan: Plan, grid: () => FloorSurvey['grid']): Pick<FloorSurvey, 'level'> {
  if (!dug.has(plan)) return {};
  const fr = plan.frame;
  return { level: {
    get grid() { return { ...grid(), reach: levelReach(plan) }; },
    out: (p) => { const w = wellAt(plan, ...fr.toLocal(p[0], p[1]), 0.4); return w ? fr.toWorld(w.top[0], w.top[1]) : p; },
  } };
}

export function without(r: Rect, holes: readonly Rect[]): Rect[] {
  const cut = holes.filter((h) => h.x0 < r.x1 && h.x1 > r.x0 && h.z0 < r.z1 && h.z1 > r.z0);
  if (!cut.length) return [r];
  const xs = [...new Set([r.x0, r.x1, ...cut.flatMap((h) => [Math.max(r.x0, h.x0), Math.min(r.x1, h.x1)])])].sort((a, b) => a - b);
  const done: Rect[] = [];
  let open: Rect[] = [];
  for (let i = 0; i + 1 < xs.length; i++) {
    const x0 = xs[i], x1 = xs[i + 1], m = (x0 + x1) / 2;
    if (x1 - x0 < 1e-6) continue;
    const gaps = cut.filter((h) => h.x0 < m && h.x1 > m).sort((a, b) => a.z0 - b.z0), now: Rect[] = [];
    const add = (z0: number, z1: number) => {
      if (z1 - z0 < 1e-6) return;
      const k = open.findIndex((o) => o.z0 === z0 && o.z1 === z1);
      if (k >= 0) { const o = open.splice(k, 1)[0]; o.x1 = x1; now.push(o); } else now.push({ x0, z0, x1, z1 });
    };
    let z = r.z0;
    for (const h of gaps) { add(z, Math.min(r.z1, h.z0)); z = Math.max(z, h.z1); }
    add(z, r.z1);
    done.push(...open);
    open = now;
  }
  return done.concat(open);
}

export function underfoot(plan: object, x: number, y: number, z: number, dx: number, dy: number, dz: number, d: number, r: number) {
  for (const w of wellsOf(plan)) if (w.drop < 0) d = overRaised(w, x, y - r, z, dx, dy, dz, d);
  let t = 0;
  if (y - r > 0) {
    if (dy >= 0) return d;
    t = Math.max(0, (r - y) / dy);
    if (t >= d) return d;
    if (!wellAt(plan, x + dx * t, z + dz * t)) return t;
  } else if (!wellAt(plan, x, z, 0.05)) return dy < 0 && y >= 0 ? 0 : d;
  const start = t;
  for (; t < d; t += 0.1) {
    const h = y + dy * t - r;
    if (h > 0.02 && dy >= 0) return d;
    if (h < levelAt(plan, x + dx * t, z + dz * t) - 1e-3) return Math.max(start, t - 0.1);
  }
  return d;
}

function overRaised(w: Well, x: number, y: number, z: number, dx: number, dy: number, dz: number, d: number) {
  const top = -w.drop;
  if (y > top && (dy >= 0 || y + dy * d > top)) return d;
  const x1 = x + dx * d, z1 = z + dz * d, b = w.box;
  if (Math.max(x, x1) < b.x0 || Math.min(x, x1) > b.x1 || Math.max(z, z1) < b.z0 || Math.min(z, z1) > b.z1) return d;
  for (let t = y > top ? (top - y) / dy : 0; t < d; t += 0.1) {
    const px = x + dx * t, pz = z + dz * t;
    if (!holds(b, px, pz)) continue;
    for (const q of w.treads) if (holds(q.r, px, pz)) { if (y + dy * t < q.y) return Math.max(0, t - 0.1); break; }
  }
  return d;
}

const pins = new WeakMap<object, Map<string, Exit>>();
const pinKey = (e: Entrance) => `${e.at[0].toFixed(2)},${e.at[1].toFixed(2)},${(e as { doorY?: number }).doorY ?? ''}`;
export function pinExits(plan: object, list: [Entrance, Exit][]) {
  if (list.length) pins.set(plan, new Map(list.map(([e, x]) => [pinKey(e), x])));
}
export function pinnedExit(plan: Plan, e: Entrance | undefined): Exit | undefined {
  const x = e?.at && pins.get(plan)?.get(pinKey(e));
  return x && plan.exits.includes(x) ? x : undefined;
}

const footing = new WeakMap<object, number[][]>();
export function footingOf(plan: object) {
  const l: number[][] = [];
  footing.set(plan, l);
  return (x: number, y0: number, z: number, w: number, h: number, d: number) => { l.push([x, z, Math.max(w, 0.02), Math.max(d, 0.02), y0 + h / 2, Math.max(h, 0.02)]); };
}
export function ofWell(plan: object, x: number, y: number, z: number, w: number, h: number, d: number): boolean {
  const l = footing.get(plan);
  if (!l) return false;
  for (const b of l) if (Math.abs(b[0] - x) < 0.01 && Math.abs(b[1] - z) < 0.01 && Math.abs(b[2] - w) < 0.01 && Math.abs(b[3] - d) < 0.01 && Math.abs(b[4] - y) < 0.01 && Math.abs(b[5] - h) < 0.01) return true;
  return false;
}
