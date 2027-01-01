
import type * as THREE from 'three/webgpu';
import type { Ctx } from '../../../core/types.ts';
import type { Carve } from '../carve.ts';
import type { HeroSpec } from '../hero-spec.ts';
import { LEVEL, steps, type Step } from './walkin-dh.ts';
import { movedBy } from './walkin-dh-deps-hook.ts';
import { flights, stairs, type Flight } from './walkin-dh-view-hook.ts';

export type Any = any;

const one = <T>(found: () => Record<string, unknown>): T | null => { try { return (Object.values(found())[0] as T | undefined) ?? null; } catch { return null; } };

export const peers = {
  seat: one<{ seated?(spec: HeroSpec): { shift: number } | null | undefined }>(() => import.meta.glob('./walkin-dh-seat.ts', { eager: true })),
  levels: one<{ levelShift?(spec: HeroSpec, level: number): number; specOn?(spec: HeroSpec, level: number): HeroSpec }>(() => import.meta.glob('./walkin-dh-seat2.ts', { eager: true })),
  pair: one<{ lendsTo?(ctx: Ctx, spec: HeroSpec, x: Any, d: Any): ((at: [number, number], shop?: Any) => boolean) | undefined; spotFor?(spec: HeroSpec, x: Any): unknown }>(() => import.meta.glob('./walkin-dh-pair-drawn.ts', { eager: true })),
  ground: one<{ dugOf?(spec: HeroSpec): { C: Carve; out: Carve | null } | null }>(() => import.meta.glob('./walkin-dh-ground.ts', { eager: true })),
  slot: one<{ lower: { of?: unknown } }>(() => import.meta.glob('./walkin-dh-ground-slot.ts', { eager: true })),
  open: one<Opener>(() => import.meta.glob('./walkin-dh-open-site.ts', { eager: true })),
  foot: one<{ refit?(door: Any, B: Any, out: Any, R: Any): object }>(() => import.meta.glob('./walkin-dh-open-foot.ts', { eager: true })),
  lapse: one<{ elsewhere?: Any }>(() => import.meta.glob('./walkin-dh-merge-live.ts', { eager: true })),
  seen: one<{ here?(s: Any, w: Any): Any }>(() => import.meta.glob('./walkin-dh-cut2-lapse.ts', { eager: true })),
  state: one<{ lapsedAt?(spec: HeroSpec, exit: string): boolean }>(() => import.meta.glob('./walkin-dh-seat-state.ts', { eager: true })),
  cuts: one<{ sunkOf?(cuts: Any, id: string): { before(at: [number, number], yaw: number): number | undefined } | undefined }>(() => import.meta.glob('./walkin-dh-cuts.ts', { eager: true })),
  finish: one<{ finishAt?(ctx: Ctx, d: Any): Any }>(() => import.meta.glob('./walkin-dh-polish-pave.ts', { eager: true })),
  stoop: one<{ staleAt?(id: string, exit: string): boolean; measuredY?(id: string, exit: string, at: [number, number], y: number, guessed: boolean): number | undefined }>(() => import.meta.glob('./walkin-dh-stoop.ts', { eager: true })),
  fixes: one<{ exitFix?(id: string, exit: string): { pair?: string } | undefined }>(() => import.meta.glob('./walkin-dh-merge.ts', { eager: true })),
};

export interface Under { foot: number; built: boolean; flush: boolean; level?: boolean }
export interface Opener {
  lowerBaked?(ctx: Ctx, d: Any, f: Frame, ask: Any, F: Any): Under | undefined;
  askRise?(ctx: Ctx, d: Any, f: Frame, ask: Any): Any;
  askLift?(d: Any, load: object, f: Frame, R: Any): Generator<void, void>;
  underFor?(R: Any, F: Any, f?: Frame): Under | undefined;
  groundBefore?(F: Any, out: Any, ground: number, ctx?: Ctx, f?: Frame): number;
  stampRise?(d: Any): string;
}

export function shiftOf(spec: HeroSpec | null | undefined): number {
  if (!spec) return 0;
  const m = movedBy(spec);
  if (m) return m;
  try { const s = peers.seat?.seated?.(spec)?.shift; return typeof s === 'number' && Number.isFinite(s) ? s : 0; } catch { return 0; }
}

export function shiftOn(spec: HeroSpec | null | undefined, level: number | undefined): number {
  if (!spec) return 0;
  if (level !== undefined && peers.levels?.levelShift) try { const s = peers.levels.levelShift(spec, level); if (Number.isFinite(s) && s) return s; } catch {   }
  return shiftOf(spec);
}
export const movedAny = (spec: HeroSpec, down = false) => [shiftOf(spec), ...(spec.levels ?? []).map((l) => shiftOn(spec, l.level))].some((v) => (down ? v < 0 : v !== 0));

export interface Frame { x: number; y: number; z: number; nx: number; nz: number }
export interface DoorLike { at: { x: number; y: number; z: number }; nx: number; nz: number; in?: { y: number }; out?: { y: number }; spec?: { id: string }; exit?: { id: string } }

export interface Rise { out: number; in: number; risers: { a: number; y: number }[]; told: boolean; width: number }

const NEAR = 1.5, MOST = 1.6;

function nearest<T extends { id: string; kind: string; x: number; z: number; nx: number; nz: number; inY: number }>(all: Iterable<T>, d: DoorLike): T | null {
  let best: T | null = null, low = NEAR;
  const own = d.spec && d.exit ? `${d.spec.id}:` : '';
  for (const q of all) {
    if (q.kind !== 'authored' || q.nx * d.nx + q.nz * d.nz < 0.8 || Math.abs(q.inY - d.at.y) > 2) continue;
    if (own && q.id.startsWith('int_') && !q.id.startsWith(own)) continue;
    const dx = q.x - d.at.x, dz = q.z - d.at.z, a = dx * d.nx + dz * d.nz, s = dz * d.nx - dx * d.nz, k = Math.hypot(s, a * 0.5);
    if (k < low && Math.abs(a) < 3) { low = k; best = q; }
  }
  return best;
}

const planned = new WeakMap<Step, { by: unknown; f: Flight | null }>();
function planOf(s: Step): Flight | null {
  if (!stairs.plan) return null;
  let p = planned.get(s);
  if (!p || p.by !== stairs.plan) {
    let f: Flight | null = null;
    try { f = stairs.plan(s); } catch { f = null; }
    planned.set(s, (p = { by: stairs.plan, f }));
  }
  return p.f;
}

export function recorded(d: DoorLike): { step: Step | null; flight: Flight | null } {
  if (!steps.size && !flights.size) return { step: null, flight: null };
  const step = steps.size ? nearest(steps.values(), d) : null;
  const flight = (step && flights.get(step.id)) || (flights.size ? nearest(flights.values(), d) : null) || (step && planOf(step)) || null;
  return { step, flight };
}

export const stepped = (d: DoorLike) => !!recorded(d).flight?.risers.length;

export function stampAt(d: DoorLike): string {
  const { step, flight } = recorded(d);
  if (!step && !flight) return '';
  return `${step ? `${step.outY.toFixed(2)},${step.inY.toFixed(2)}` : ''}/${flight ? flight.risers.map((r) => `${r.t.toFixed(2)}:${r.y.toFixed(2)}`).join(' ') : ''}`;
}

export function riseAt(d: DoorLike, f: Frame): Rise | null {
  const { step, flight } = recorded(d), src = flight ?? step;
  const o = src ? src.outY : d.out?.y, i = src ? src.inY : d.in?.y;
  if (o === undefined || i === undefined) return null;
  const out = o - f.y, inn = i - f.y, h = Math.abs(inn - out);
  if (!(h > LEVEL) || h > MOST) return null;
  const off = flight ? (flight.x - f.x) * f.nx + (flight.z - f.z) * f.nz : 0;
  const risers = flight ? flight.risers.map((r) => ({ a: off + r.t, y: r.y - f.y })).sort((p, q) => q.a - p.a) : [];
  return { out, in: inn, risers, told: !!src, width: src?.width ?? 0 };
}

export function surface(R: Rise, a: number, meet = 0): number {
  if (!R.risers.length) return a > meet ? R.out : R.in;
  let y = R.out;
  for (const r of R.risers) { if (a > r.a) break; y = r.y; }
  return y;
}
export const floorUnder = (R: Rise, a: number) => Math.max(surface(R, a - 0.06), surface(R, a + 0.06));

export function isSteps(o: THREE.Object3D | null | undefined): boolean {
  for (let n = o, i = 0; n && i < 4; n = n.parent, i++) if (n.userData?.walkinSteps === true) return true;
  return false;
}

export interface Reader {
  doors(): Any;
  fillPortal(faces: readonly Any[], d: Any, g: Frame, R: Any, soup: Any): number;
  fillSill?(faces: readonly Any[], d: Any, g: Frame, R: ArrayLike<number>, soup: Any, src?: number): number;
  panesIn(d: Any, g?: Frame): Any[];
}

export interface Host {
  reader: Reader | null;
  clear: ((C: Carve, outside: boolean) => (() => void) | null) | null;
  solid?: { stands(id: string): boolean; find(id: string): Any[] } | null;
}

export const host: { on: Host | null } = { on: null };

export const stats = { moved: 0, refit: 0, refitMs: 0, worstMs: 0, lowered: 0, steps: 0, cleared: 0, peeks: 0 };
