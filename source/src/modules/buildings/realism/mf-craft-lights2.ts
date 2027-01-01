
import { SURF, at, mixc, type MeshBuf, type P3 } from '../mesh.ts';
import type { Model } from '../model.ts';
import type { Edge } from '../poly.ts';
import type { MassSite } from '../sites/_api.ts';
import { parseColor } from '../style.ts';
import type { KitWall, SiteKit } from './mf-site-kit.ts';

export type Shape = 'round' | 'down' | 'up' | 'both';

export interface WashOpts {
  shape?: Shape;
  color?: number | string;
  intensity?: number;
  range?: number;
  spread?: number;
  facing?: Pick<Edge, 'nx' | 'nz'> | readonly [number, number];
  back?: number;
}

export interface StripOpts extends Omit<WashOpts, 'color'> {
  color?: number | string | readonly (number | string)[];
  ends?: number;
  lift?: P3;
}

export interface Run { d: P3; mid: number; end: number; ends: number; lift: P3 }

export interface Wash { x: number; y: number; z: number; shape: Shape; color: number; intensity: number; range: number; spread: number; nx: number; nz: number; back: number; run?: Run }

export const MOST_WASHES = 48;
const STRAY = 30;
const DEFAULTS: Record<Shape, [range: number, spread: number]> = { round: [2.5, 360], down: [5, 90], up: [5, 90], both: [3.5, 70] };

export const placed = new Map<Model, Wash[]>();
export const changes = { n: 0 };
const warned = new WeakSet<object>();

const clamp = (v: unknown, lo: number, hi: number, dflt: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : dflt);

export const LONGEST_STRIP = 80;
const STRIP_DEFAULTS: Record<Shape, [range: number, spread: number]> = { round: [2, 360], down: [2.5, 120], up: [2.5, 120], both: [2, 110] };

function place(k: MassSite, p: readonly number[], o: WashOpts, shape: Shape, wall?: Edge, off = 0, run?: Run): boolean {
  if (k.col || k.lod !== 0) return false;
  const model = k.model, b = model.box, [x, y, z] = p;
  const list = placed.get(model) ?? [];
  const near = (a: number, c: number, e: number, q: readonly number[]) => Math.abs(a - q[0]) + Math.abs(c - q[1]) + Math.abs(e - q[2]) < 0.02;
  if (list.some((w) => near(w.x, w.y, w.z, p) && !w.run === !run && (!run || near(...w.run!.d, run.d)))) return true;
  const d = run?.d ?? [0, 0, 0];
  const stray = (u: number, v: number) => u < b.minX - STRAY || u > b.maxX + STRAY || v < b.minZ - STRAY || v > b.maxZ + STRAY;
  const why = ![x, y, z, ...d].every(Number.isFinite) ? 'has no valid position'
    : run && !(Math.hypot(...d) >= 0.05 && Math.hypot(...d) <= LONGEST_STRIP) ? `is not a strip between 0.05 and ${LONGEST_STRIP} m long`
    : stray(x, z) || stray(x + d[0], z + d[2]) ? `stands over ${STRAY} m from its building`
    : list.length >= MOST_WASHES ? `is one too many; a building holds at most ${MOST_WASHES}` : '';
  if (why) {
    if (!warned.has(model)) { warned.add(model); console.warn(`buildings: a light wash of site ${model.site?.key ?? model.id} ${why} and is left out`); }
    return false;
  }
  const kind = o.shape && Object.hasOwn(DEFAULTS, o.shape) ? o.shape : shape, [range, spread] = (run ? STRIP_DEFAULTS : DEFAULTS)[kind];
  const f = o.facing ?? wall;
  let nx = f ? ('nx' in f ? f.nx : f[0]) : 0, nz = f ? ('nx' in f ? f.nz : f[1]) : 0;
  const l = Math.hypot(nx, nz);
  if (l > 1e-6 && Number.isFinite(l)) { nx /= l; nz /= l; } else nx = nz = 0;
  const color = typeof o.color === 'number' ? (Number.isFinite(o.color) ? o.color : undefined) : parseColor(o.color);
  list.push({
    x, y, z, shape: kind, color: color ?? 0xffc890,
    intensity: clamp(o.intensity, 0.1, 4, 1), range: clamp(o.range, 0.5, 8, range),
    spread: kind === 'round' ? 360 : clamp(o.spread, 20, 150, spread),
    nx, nz, back: Math.max(0, off) + clamp(o.back, 0, 4, 0.5),
  });
  if (run) {
    const w = list[list.length - 1];
    w.run = { ...run, ends: clamp(run.ends, 0.05, w.range, w.range * 0.4) };
  }
  placed.set(model, list);
  changes.n++;
  return true;
}

type Site = MassSite | SiteKit;
export interface Frame { readonly k: MassSite; readonly e: Edge; readonly base: number }
const rawOf = (k: Site): MassSite => ('raw' in k ? k.raw : k);
export function frame(k: Site, e: Edge, base?: number): Frame { const r = rawOf(k); return { k: r, e, base: base ?? r.model.base }; }

interface Place {
  (w: KitWall | Frame, s: number, y: number, o?: number, opts?: WashOpts): boolean;
  (k: Site, p: P3, opts?: WashOpts): boolean;
}

function placer(shape: Shape, off: number): Place {
  return ((on: KitWall | Frame | Site, a: number | P3, b?: number | WashOpts, c?: number, d?: WashOpts) => {
    if (typeof a === 'number') {
      const f = 'e' in on ? on : frame((on as KitWall).kit, (on as KitWall).raw.e), o = c ?? off;
      return place(f.k, at(f.e, a, (b as number) + f.base, o), d ?? {}, shape, f.e, o);
    }
    return place(rawOf(on as Site), a ?? [], (b as WashOpts | undefined) ?? {}, shape);
  }) as Place;
}

export const wash = placer('round', 0.2);
export const downlight = placer('down', 0.8);

const frameOf = (on: KitWall | Frame): Frame => ('e' in on ? on : frame(on.kit, on.raw.e));

function lay(k: MassSite, a: readonly number[], b: readonly number[], o: StripOpts, wall?: Edge, off = 0): boolean {
  if (k.col || k.lod !== 0) return false;
  const list = (Array.isArray(o.color) ? o.color : [o.color]).map((c) => inkOf(c as number | string | undefined, 0xffc890));
  const c0 = list[0] ?? 0xffc890, c2 = list[list.length - 1] ?? c0, c1 = list.length > 2 ? list[Math.floor(list.length / 2)] : mixc(c0, c2, 0.5);
  const lift: P3 = o.lift && [o.lift[0], o.lift[1], o.lift[2]].every(Number.isFinite) ? [o.lift[0], o.lift[1], o.lift[2]] : [0, 0, 0];
  return place(k, a, { ...o, color: c0 }, 'round', wall, off, { d: [b[0] - a[0], b[1] - a[1], b[2] - a[2]], mid: c1, end: c2, ends: o.ends ?? NaN, lift });
}

export function strip(w: KitWall | Frame, from: P3, to: P3, opts?: StripOpts): boolean;
export function strip(k: Site, from: P3, to: P3, opts?: StripOpts): boolean;
export function strip(on: KitWall | Frame | Site, from: P3, to: P3, opts: StripOpts = {}): boolean {
  if (!Array.isArray(from) || !Array.isArray(to)) return false;
  if ('e' in on || ('raw' in on && 'locate' in on)) {
    const f = frameOf(on as KitWall | Frame), e = f.e, world = (q: P3) => at(e, q[0], q[1] + f.base, q[2]);
    const l = opts.lift, lift: P3 | undefined = l && [e.tx * l[0] + e.nx * l[2], l[1], e.tz * l[0] + e.nz * l[2]];
    return lay(f.k, world(from), world(to), { ...opts, lift }, e, Math.min(from[2], to[2]));
  }
  return lay(rawOf(on as Site), from, to, opts);
}

export const ALL_DAY = -6450, ALL_DAY_STEPS = 16, ALL_DAY_STEP = 0.25;
const allDayTag = (strength?: number) => ALL_DAY + Math.round(clamp(strength, ALL_DAY_STEP, ALL_DAY_STEPS * ALL_DAY_STEP, 1) / ALL_DAY_STEP) - 1;
const inkOf = (c: number | string | undefined, d: number) => (typeof c === 'number' ? (Number.isFinite(c) ? c : d) : parseColor(c) ?? d);

export function allDay(m: MeshBuf, color?: number | string, strength?: number): MeshBuf {
  return m.paint({ c: inkOf(color, 0xffe2b8), s: SURF.lamp }, allDayTag(strength));
}

export function keepLit(on: Site | KitWall, draw: () => void, strength?: number): number {
  const k = 'kit' in on && 'raw' in on ? (on as KitWall).kit : rawOf(on as Site);
  const from = k.m.nv;
  draw();
  if (k.col) return 0;
  const { f, c, nv } = k.m, tag = allDayTag(strength);
  let n = 0;
  for (let v = from; v < nv; v++) if (c[v * 4 + 3] === SURF.lamp && f[v * 10 + 9] === 0) { f[v * 10 + 9] = tag; n++; }
  return n;
}
