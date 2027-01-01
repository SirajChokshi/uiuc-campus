import type * as THREE from 'three/webgpu';
import { yawForward } from '../../../core/geo.ts';
import { GROUP } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Steps } from '../hero-pace.ts';
import type { Doorway } from './walkin-api.ts';
import { LEVEL, SILL } from './walkin-dh.ts';
import { floorUnder, keepHead, riseAt, stampAt, takers, type Rise } from './walkin-dh-open.ts';
import { builtIn, drawnFor, refit, stoopBefore, type Under } from './walkin-dh-open-foot.ts';
import type { Asked, Fitted } from './walkin-portal-fit.ts';
import { surveyKit } from './walkin-portal-peers.ts';
import { Soup, alongOf, asideOf, worldOf, type Axes } from './walkin-portal-scan.ts';

interface Surveyed { outside: { at: [number, number]; y: number; yaw: number; ways?: [number, number][]; guessed?: boolean }; source: string }
interface Drawn { x: number; z: number; nx: number; nz: number; y: number; sillY?: number; from?: string; sure?: string }

const one = <T>(found: () => Record<string, unknown>): T | null => { try { return (Object.values(found())[0] as T | undefined) ?? null; } catch { return null; } };
const fronts = one<{ frontNear?(x: number, z: number, nx: number, nz: number, within: number, interior: string): Drawn | undefined }>(() => import.meta.glob('./walkin-dh-front.ts', { eager: true }));
const stoops = one<{ stoopOf?(d: Doorway): Drawn | null | undefined }>(() => import.meta.glob('./walkin-dh-stoop.ts', { eager: true }));
const built = one<{ stepHooks?: { leaves: boolean } }>(() => import.meta.glob('./walkin-dh-steps-hook.ts', { eager: true }));
if (built?.stepHooks) built.stepHooks.leaves = true;
const downs = one<{ downAt?(d: Doorway): { head?: number } | null | undefined }>(() => import.meta.glob('./walkin-dh-down.ts', { eager: true }));
if (downs?.downAt) takers.head = (d) => downs.downAt!(d as Doorway)?.head;

function sillAt(ctx: Ctx, d: Doorway, f: Axes, a: number, s: number): number | undefined {
  const here = (x: number, z: number, nx: number, nz: number) => nx * f.nx + nz * f.nz > 0.8 && Math.abs(asideOf(f, x, z) - s) < 1 && Math.abs(alongOf(f, x, z) - a) < 2.5;
  try {
    const p = worldOf(f, a, s, 0);
    for (const q of [fronts?.frontNear?.(p.x, p.z, f.nx, f.nz, 2.5, d.spec.id), stoops?.stoopOf?.(d)]) {
      if (q && q.from !== 'ground' && q.sure !== 'surface' && Number.isFinite(q.y) && here(q.x, q.z, q.nx, q.nz)) return q.sillY !== undefined && q.sillY > q.y && q.sillY - q.y < 0.15 ? q.sillY : q.y;
    }
  } catch {   }
  try {
    const q = surveyKit?.surveyDoor(ctx, d.spec, d.exit, d.door) as Surveyed | undefined;
    if (q && (q.source === 'model' || q.source === 'shell') && !q.outside.guessed && Number.isFinite(q.outside.y)) {
      const [nx, nz] = yawForward(q.outside.yaw), spots = q.outside.ways?.length ? q.outside.ways : [q.outside.at];
      if (spots.some(([x, z]) => here(x, z, nx, nz))) return q.outside.y;
    }
  } catch {   }
  return undefined;
}

export function askRise(ctx: Ctx, d: Doorway, f: Axes, ask: Asked): Rise | null {
  if (ask.swung && !ask.led && ask.drawn) ask.drawn = drawnFor(ask.drawn, ask.swung, d.door?.width ?? 0);
  let R = riseAt(d, f);
  if (!R) return null;
  const a = ask.swung?.a ?? 0, s = ask.swung ? (ask.swung.s0 + ask.swung.s1) / 2 : 0;
  if (!R.told) {
    const p = worldOf(f, Math.max(a, ask.drawn?.a ?? a) + 0.4, s, 0);
    try { const g = ctx.services.world?.groundY?.(p.x, p.z, f.y + 0.5); if (typeof g === 'number' && Math.abs(g - d.out.y) < 0.5) R = { ...R, out: g - f.y }; } catch {   }
  }
  if (!R.risers.length) R = { ...R, solid: solidAt(ctx, f) };
  ask.rise = R;
  if (!ask.head) try {
    const o = takers.outer?.(d);
    if (o && o.y !== undefined && o.width && o.height) { const os = asideOf(f, o.x, o.z), oy = o.y - f.y; ask.head = { a: alongOf(f, o.x, o.z), s0: os - o.width / 2, s1: os + o.width / 2, y0: oy, y1: oy + o.height }; }
  } catch {   }
  if (!R.risers.length && !ask.head) { const y = sillAt(ctx, d, f, a, s); if (y !== undefined) ask.sill = y - f.y; }
  return R;
}

export function* askLift(d: Doorway, load: object, f: Axes, R: Rise | null): Steps {
  if (!R?.risers.length || R.taken !== undefined || R.out - R.in <= SILL || !takers.lift) return;
  try { const y = yield* takers.lift(d, load); if (y !== undefined) R.lifted = y - f.y; } catch (e) { console.warn('[walkin] lift', e); }
}

const DOWN = { x: 0, y: -1, z: 0 };
function solidAt(ctx: Ctx | undefined, f: Axes | undefined) {
  const ph = ctx?.physics;
  if (!ph?.raycast || !f) return undefined;
  return (a: number, s: number) => {
    try { const h = ph.raycast(worldOf(f, a, s, 0.6), DOWN, 2.4, GROUP.ground | GROUP.static); return h && h.dist > 0.01 && h.tag?.kind !== 'interior' ? 0.6 - h.dist : NaN; } catch { return NaN; }
  };
}

export function groundBefore(F: Fitted, out: Soup, ground: number, ctx?: Ctx, f?: Axes): number {
  const y0 = F.way.y0;
  if (ground > y0 - SILL) return ground;
  const y = stoopBefore(F.door, { face: F.door.front, lo: 0, hi: 0, seen: F.seen }, out, { out: ground, in: y0, risers: [], told: false, solid: solidAt(ctx, f) });
  return y === y ? (y0 - y <= SILL ? y0 : y) : ground;
}

export const lowest = (R: Rise | null, y: number) => (R ? Math.min(y, R.out - 0.3) : y);

export function underFor(R: Rise | null, F: Fitted, f?: Axes): Under | undefined {
  if (!R) return undefined;
  if (f && F.head !== undefined) keepHead(R, f.y + F.head);
  const D = F.door, flush = D.front - D.back <= 0.01;
  if (F.meet !== undefined && !R.risers.length) return { foot: F.meet, built: false, flush, level: true };
  if (F.foot !== undefined) {
    const built = builtIn(R, D.front);
    return built && flush ? undefined : { foot: F.foot, built, flush };
  }
  if (!flush && R.risers.length && Math.abs(R.in - R.out) > LEVEL) {
    const inside = R.risers.some((r) => r.a > D.back - 0.05 && r.a < D.front + 0.05);
    return inside ? { foot: Math.min(R.in, R.out, D.y0 + 0.02), built: true, flush } : { foot: floorUnder(R, D.front), built: false, flush, level: true };
  }
  return undefined;
}

export function lowerBaked(ctx: Ctx, d: Doorway, f: Axes, ask: Asked, F: Fitted): Under | undefined {
  return baked(askRise(ctx, d, f, ask), f, ask, F);
}
export function* refitBaked(ctx: Ctx, d: Doorway, load: object, f: Axes, ask: Asked, F: Fitted): Steps<Under | undefined> {
  const R = askRise(ctx, d, f, ask);
  yield* askLift(d, load, f, R);
  return baked(R, f, ask, F);
}
function baked(R: Rise | null, f: Axes, ask: Asked, F: Fitted): Under | undefined {
  if (!R) return undefined;
  if (F.foot === undefined && F.head === undefined && F.meet === undefined) Object.assign(F, refit(F.door, { face: F.door.front, lo: F.inner - 1, hi: F.door.front + 1, seen: false, head: ask.head, known: ask.sill, way: F.way, leaved: F.leaved }, new Soup(), R));
  return underFor(R, F, f);
}

const used = new WeakMap<object, { y: number; n: number }>();
export function stampRise(d: Doorway) {
  const k = stampAt(d);
  if (k) return `|${k}`;
  if (!d.out) return '';
  let u = used.get(d);
  if (!u) used.set(d, (u = { y: d.out.y, n: 0 }));
  else if (Math.abs(d.out.y - u.y) > SILL) { u.y = d.out.y; u.n++; }
  return u.n ? `|${u.n}` : '';
}
export const stepsMesh = (o: THREE.Object3D) => o.userData.walkinSteps === true;
