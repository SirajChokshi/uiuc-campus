import type * as THREE from 'three/webgpu';
import { LEVEL, SILL, steps, type Step } from './walkin-dh.ts';
import { loweredTop } from './walkin-dh-polish.ts';
import { flights, stairs, type Flight } from './walkin-dh-view-hook.ts';

interface Frame { x: number; y: number; z: number; nx: number; nz: number }
interface Door { at: { x: number; y: number; z: number }; nx: number; nz: number; in: { y: number }; out: { y: number } }

const NEAR = 1.5, MOST = 1.6;

export interface Rise {
  out: number; in: number;
  risers: { a: number; y: number }[];
  told: boolean;
  of?: object;
  taken?: number;
  lifted?: number;
  solid?: (a: number, s: number) => number;
}

export const takers: {
  head?: (d: Door) => number | undefined;
  outer?: (d: Door) => { x: number; y?: number; z: number; width?: number; height?: number } | null;
  lift?: (d: Door, load: object) => Generator<void, number | undefined>;
} = {};

const heads = new WeakMap<object, number>();
const named = new Map<string, { y: number; out: number; in: number }>();
let kept = 0;
export function keepHead(R: Rise, y: number) {
  if (!R.of || Math.abs((heads.get(R.of) ?? Infinity) - y) < 0.005) return;
  heads.set(R.of, y); kept++;
  const f = R.of as Flight;
  if (f.id) { named.delete(f.id); named.set(f.id, { y, out: f.outY, in: f.inY }); if (named.size > 64) named.delete(named.keys().next().value!); }
}
export const changes = () => stairs.version + kept;
export function headKept(R: Rise): number | undefined {
  if (!R.of) return undefined;
  const own = heads.get(R.of), f = R.of as Flight, q = own === undefined ? named.get(f.id) : undefined;
  return q && Math.abs(q.out - f.outY) < 0.05 && Math.abs(q.in - f.inY) < 0.05 ? q.y : own;
}

function nearest<T extends { kind: string; x: number; z: number; nx: number; nz: number; inY: number }>(all: Iterable<T>, x: number, z: number, y: number, nx: number, nz: number): T | null {
  let best: T | null = null, bd = NEAR;
  for (const q of all) {
    if (q.kind !== 'authored' || q.nx * nx + q.nz * nz < 0.8 || Math.abs(q.inY - y) > 2) continue;
    const dx = q.x - x, dz = q.z - z, a = dx * nx + dz * nz, s = dz * nx - dx * nz;
    const d = Math.hypot(s, a * 0.5);
    if (d < bd && Math.abs(a) < 3) { bd = d; best = q; }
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

export function recorded(d: Door): { step: Step | null; flight: Flight | null } {
  const { x, y, z } = d.at;
  const step = steps.size ? nearest(steps.values(), x, z, y, d.nx, d.nz) : null;
  const flight = (step && flights.get(step.id)) || (flights.size ? nearest(flights.values(), x, z, y, d.nx, d.nz) : null) || (step && planOf(step)) || null;
  return { step, flight };
}

export function stampAt(d: Door): string {
  if (!steps.size && !flights.size) return '';
  const { step, flight } = recorded(d);
  let taken: number | undefined;
  if (flight) try { taken = (flight as { head?: number }).head ?? takers.head?.(d); } catch { taken = undefined; }
  return `${taken ?? ''}${step ? `${step.outY.toFixed(2)},${step.inY.toFixed(2)}` : ''}/${flight ? flight.risers.map((r) => `${r.t.toFixed(2)}:${r.y.toFixed(2)}`).join(' ') : ''}`;
}

export function riseAt(d: Door, f: Frame): Rise | null {
  if (!d.in || !d.out) return null;
  const { step, flight } = recorded(d);
  const src = flight ?? step;
  const out = (src ? src.outY : d.out.y) - f.y;
  const inn = (src ? src.inY : d.in.y) - f.y;
  if (!Number.isFinite(out + inn) || Math.abs(inn - out) <= LEVEL || Math.abs(inn - out) > MOST) return null;
  if (!flight) return { out, in: inn, risers: [], told: !!src };
  const risers = flight.risers.map((r) => ({ a: (flight.x + flight.nx * r.t - f.x) * f.nx + (flight.z + flight.nz * r.t - f.z) * f.nz, y: r.y - f.y })).sort((p, q) => q.a - p.a);
  let taken = (flight as { head?: number }).head;
  try { taken ??= takers.head?.(d); } catch { taken = undefined; }
  return { out, in: inn, risers, told: true, of: flight, ...(typeof taken === 'number' && Number.isFinite(taken) && { taken: taken - f.y }) };
}

export function surface(R: Rise, a: number, meet = 0): number {
  if (!R.risers.length) return a > meet ? R.out : R.in;
  let y = R.out;
  for (const r of R.risers) { if (a > r.a) break; y = r.y; }
  return y;
}

export const floorUnder = (R: Rise, a: number) => Math.max(surface(R, a - 0.06), surface(R, a + 0.06));

export function isSteps(o: THREE.Object3D): boolean {
  return o.userData.walkinSteps === true || o.parent?.userData.walkinSteps === true || o.parent?.parent?.userData.walkinSteps === true;
}

export type Stands = 'in' | 'out' | 'across';
const stood = new WeakMap<THREE.Object3D, { x: number; z: number; k: Stands }>();

export function standsAt(o: THREE.Object3D, f: Frame, back: number): Stands {
  const had = stood.get(o);
  if (had && had.x === f.x && had.z === f.z) return had.k;
  const g = (o as THREE.Mesh).geometry;
  if (!g) return 'across';
  if (!g.boundingBox) g.computeBoundingBox();
  const b = g.boundingBox!, e = o.matrixWorld.elements;
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < 8; i++) {
    const x = i & 1 ? b.max.x : b.min.x, y = i & 2 ? b.max.y : b.min.y, z = i & 4 ? b.max.z : b.min.z;
    const a = (e[0] * x + e[4] * y + e[8] * z + e[12] - f.x) * f.nx + (e[2] * x + e[6] * y + e[10] * z + e[14] - f.z) * f.nz - back;
    lo = Math.min(lo, a); hi = Math.max(hi, a);
  }
  const k: Stands = hi < 0.15 ? 'in' : lo > -0.15 ? 'out' : 'across';
  stood.set(o, { x: f.x, z: f.z, k });
  return k;
}

const SHIFT = 1.3, SHORT = 0.7;

export function spanOver(was: number, top: number, floor: number, head?: number): { y0: number; y1: number } | null {
  const dy = floor - was, tall = top - was;
  if (Math.abs(dy) <= SILL || Math.abs(dy) > SHIFT || tall < 1) return null;
  if (dy < 0) return { y0: floor, y1: loweredTop(top, tall, floor, head) };
  return { y0: floor, y1: floor + Math.max(SHORT * tall, top - floor) };
}

export const spanOf = (R: Rise, was: number, top: number, floor: number, head?: number) => (R.lifted !== undefined && floor > was ? { y0: floor, y1: R.lifted } : spanOver(was, top, floor, head));
