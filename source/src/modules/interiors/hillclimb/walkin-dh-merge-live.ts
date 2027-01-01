
import type { Entrance } from '../../../core/data.ts';
import { RAPIER } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { HeroExit, HeroSpec } from '../hero-spec.ts';
import { steps } from './walkin-dh.ts';
import { forget, staleAt, stoopsOf, witnessOf, type Stoop, type Witness } from './walkin-dh-stoop.ts';

export const PROBES = [0, 0.5, 1.2];
export const OFF = 0.07, MOVED = 0.04;
const MENDED = 0.02;
const ASIDE = 0.6;
export const SOURCES = ['record', 'model', 'storefront', 'shell'];

interface Hit { point: { y: number }; dist: number; tag?: { kind: string; id?: string } }
export interface Caster { raycast(o: { x: number; y: number; z: number }, d: { x: number; y: number; z: number }, max: number, mask?: number): Hit | null }
const DOWN = { x: 0, y: -1, z: 0 }, STILL = 3, UP = 1.2, DEEP = 4;
const ours = (h: Hit) => h.tag?.kind === 'steps' || h.tag?.kind === 'interior' || !!h.tag?.id?.startsWith('stoop:');

export function floorAt(ph: Caster, s: Pick<Stoop, 'x' | 'z' | 'nx' | 'nz' | 'y'>, t: number): number {
  const x = s.x + s.nx * t, z = s.z + s.nz * t, low = s.y - DEEP;
  let top = s.y + UP;
  for (let i = 0; i < 4 && top > low; i++) {
    const h = ph.raycast({ x, y: top, z }, DOWN, top - low, STILL);
    if (!h) return NaN;
    if (!ours(h)) return h.point.y;
    top = h.point.y - 0.01;
  }
  return NaN;
}

export interface Seen { source: string; settled: boolean; outside: { at: readonly [number, number]; y: number; guessed?: boolean } }

export function witness(ph: Caster, s: Stoop, seen: Seen | null, from: number): Witness {
  const k = seen && !seen.outside.guessed ? Math.max(0, SOURCES.indexOf(seen.source)) : 0;
  return { source: k, y: k ? seen!.outside.y : 0, at: k ? [seen!.outside.at[0], seen!.outside.at[1]] : [s.x, s.z], from, floors: PROBES.map((p) => floorAt(ph, s, from + p)) };
}

export function resurveyed(w: Witness, seen: Seen | null): boolean {
  if (!w.source || !seen || !seen.settled || seen.outside.guessed || SOURCES[w.source] !== seen.source) return false;
  return Math.abs(seen.outside.y - w.y) > MOVED || Math.hypot(seen.outside.at[0] - w.at[0], seen.outside.at[1] - w.at[1]) > ASIDE;
}

export function refloored(ph: Caster, s: Stoop, w: Witness): 'same' | 'moved' | 'unsure' {
  let asked = 0, off = 0;
  const most = s.mended ? MENDED : OFF;
  for (let i = 0; i < PROBES.length; i++) {
    const was = w.floors[i], t = w.from + PROBES[i];
    if (!Number.isFinite(was)) continue;
    asked++;
    const near = (d: number) => Math.abs(floorAt(ph, s, t + d) - was) <= most;
    if (!near(0) && !near(0.12) && !near(-0.12)) {
      if (s.mended && i === 0) return 'moved';
      off++;
    }
  }
  return !off ? 'same' : off >= Math.min(2, asked) ? 'moved' : 'unsure';
}

type Survey = (ctx: Ctx, spec: HeroSpec, x: HeroExit, d: Entrance) => Seen;
let survey: Survey | null = null;
const told: ((interior: string, exit: string) => void)[] = [];
export const onStale = (f: (interior: string, exit: string) => void) => { told.push(f); };
export const surveyWith = (f: Survey) => { survey = f; };

export function dropOutside(interior: string, exit: string) {
  if (staleAt(interior, exit)) return;
  forget(interior, exit);
  const id = `${interior}:${exit}`;
  for (const k of [...steps.keys()]) if (k === id || k.startsWith(id + '#')) steps.delete(k);
  for (const f of told) f(interior, exit);
}

export function standing(ph: Caster, s: Stoop, w: Witness): boolean {
  const t = w.from + 1.5, y = (Number.isFinite(w.floors[0]) ? w.floors[0] : s.y) + 1.2, dir = { x: -s.nx, y: 0, z: -s.nz };
  for (const u of [0, s.width / 2 + 0.6, -s.width / 2 - 0.6]) {
    const h = ph.raycast({ x: s.x + s.nx * t - s.nz * u, y, z: s.z + s.nz * t + s.nx * u }, dir, t + 3, 2);
    if (h && !ours(h)) return true;
  }
  return false;
}

interface Solids { world?: { forEachCollider(f: (c: RAPIER.Collider) => void): void }; tagOf?(c: RAPIER.Collider): { kind: string; id?: string } | undefined }

function ownSolids(ph: Solids, s: Stoop, host: string): RAPIER.Collider[] {
  const out: RAPIER.Collider[] = [];
  if (!ph.world?.forEachCollider || !ph.tagOf) return out;
  ph.world.forEachCollider((c) => {
    const t = ph.tagOf!(c);
    if (t?.id && (t.kind === 'building' || t.kind === 'landmark') && (t.id === s.building || t.id === host || t.id === s.by)) out.push(c);
  });
  return out;
}

export function builtOver(cols: readonly RAPIER.Collider[], s: Stoop, w: Witness): boolean {
  if (!cols.length) return false;
  const ray = new RAPIER.Ray({ x: 0, y: s.y + UP, z: 0 }, DOWN);
  const over = (t: number, was: number) => {
    ray.origin.x = s.x + s.nx * t; ray.origin.z = s.z + s.nz * t;
    return cols.some((c) => { const d = c.castRay(ray, UP + DEEP, true); return d >= 0 && s.y + UP - d > was + OFF; });
  };
  let asked = 0, off = 0;
  for (let i = 0; i < PROBES.length; i++) {
    const was = w.floors[i], t = w.from + PROBES[i];
    if (!Number.isFinite(was)) continue;
    asked++;
    if (over(t, was) && over(t + 0.12, was) && over(t - 0.12, was)) off++;
  }
  return off > 0 && off >= Math.min(2, asked);
}

const fresh = new Set<string>(), below = new Set<string>();

export function holds(ctx: Ctx, spec: HeroSpec, x: HeroExit, d: Entrance | undefined, solid: boolean): boolean {
  const id = `${spec.id}:${x.id}`;
  if (staleAt(spec.id, x.id)) return false;
  if (fresh.has(id)) return true;
  const list = stoopsOf(spec.id).filter((s) => s.exit === x.id && witnessOf(s));
  if (!list.length) return true;
  let seen: Seen | null = null;
  if (survey && d) try { seen = survey(ctx, spec, x, d); } catch { seen = null; }
  if (resurveyed(witnessOf(list[0])!, seen)) { dropOutside(spec.id, x.id); return false; }
  const ph = ctx.physics;
  if (!ph?.raycast) return true;
  if (!solid) {
    if (below.has(id)) return true;
    const cols = ownSolids(ph, list[0], spec.b?.id ?? '');
    if (!cols.length) return true;
    if (list.some((s) => builtOver(cols, s, witnessOf(s)!))) { dropOutside(spec.id, x.id); return false; }
    below.add(id);
    return true;
  }
  let read = 0;
  for (const s of list) {
    const w = witnessOf(s)!, r = refloored(ph, s, w);
    if (r === 'same') { read++; continue; }
    if (!standing(ph, s, w)) continue;
    if (r === 'moved') { dropOutside(spec.id, x.id); return false; }
    read++;
  }
  if (read === list.length && (!seen || seen.settled)) fresh.add(id);
  return true;
}
export function forgetChecks() { fresh.clear(); below.clear(); }
