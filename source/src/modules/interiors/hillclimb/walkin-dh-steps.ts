import * as THREE from 'three/webgpu';
import { yawFromDir } from '../../../core/geo.ts';
import { GROUP, type RAPIER, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Load } from '../hero.ts';
import type { Steps } from '../hero-pace.ts';
import { levelOf } from '../hero-spec.ts';
import type { Doorway } from './walkin-api.ts';
import { Plan, soupNear } from './walkin-cross-fit.ts';
import { solidOf } from './walkin-cross-parts.ts';
import { LEVEL, SILL, steps, TREAD, type Step } from './walkin-dh.ts';
import type { Fix } from './walkin-dh-fix.ts';
import { keepClear } from './walkin-dh-ground-hook.ts';
import { exitFix, noSteps, ownSteps, stoopAt } from './walkin-dh-merge.ts';
import { holds } from './walkin-dh-merge-live.ts';
import { lapsedAt } from './walkin-dh-seat-state.ts';
import { outsideY, staleAt, stoopsOf, type Stoop } from './walkin-dh-stoop.ts';
import { ledgeFix, offLedge } from './walkin-dh-stoop-ledge.ts';
import { fillOf, fillPlan, restPlan } from './walkin-rest-authored-plan.ts';
import { fillBlocks, hideRails } from './walkin-rest-authored-fill.ts';
import { dressFlight, type Dressed as Looked, type Marked } from './walkin-dh-look-hook.ts';
import { mouths, OVER, Unlaid, Unshaded } from './walkin-dh-polish-pit.ts';
import { mouthOf, pavingAt, through } from './walkin-dh-polish-pave.ts';
import { cast, donor, mark, outdoorStuff, stuffMat, stuffOf, wear, type Stuff } from './walkin-dh-steps-build.ts';
import { Opening as Cut, ringOf, type Hole } from './walkin-dh-steps-cut.ts';
import { stepHooks, type Block, type Dress, type Dressed, type Site, type Wish } from './walkin-dh-steps-hook.ts';
import { lapsedInside, spans, still, stopgap, type Seen } from './walkin-dh-steps-keep.ts';
import { drawnOut } from './walkin-dh-steps-out.ts';
import { CHEEK, faces, lay, MOST, risersFor, STAND, type Ask, type Face, type Layout } from './walkin-dh-steps-plan.ts';
import { flights, setFlight, stairs, type Flight } from './walkin-dh-view-hook.ts';
import { entryOf, finish, type Entry } from './walkin-leaf.ts';
import { fin, hintOf, recordOf, slotOf, str } from './walkin-leaf-hint.ts';
import { Depths, gather, has, INNER, median, placed, plain, reaches, Soup, toFrame, toWorld, worldBox, type Frame, type Region, type Src } from './walkin-sill-probe.ts';

const found = <T>(get: () => Record<string, T>): Record<string, T> => { try { return get(); } catch { return {}; } };
export const fixes: Record<string, Fix> = {};
export function addFixes(all: Record<string, Fix> | undefined) {
  for (const [id, f] of Object.entries(all ?? {})) if (f) fixes[id] = { ...fixes[id], ...f, exits: { ...fixes[id]?.exits, ...f.exits } };
}
const one = <T>(get: () => Record<string, unknown>): T | null => (Object.values(found(get))[0] as T | undefined) ?? null;
const survey = one<{ surveyDoor(ctx: Ctx, spec: Doorway['spec'], x: Doorway['exit'], d: Doorway['door']): { outside: { at: [number, number]; y: number; yaw: number; width?: number; ways?: unknown[]; guessed?: boolean }; source: string } }>(() => import.meta.glob('./walkin-survey-doors.ts', { eager: true }));
export const moved = () => stepHooks.motion || !!viewer;
const viewer = one<object>(() => import.meta.glob('./walkin-dh-view.ts', { eager: true }));
export const fitted = () => stepHooks.leaves || !!opener;
const opener = one<object>(() => import.meta.glob('./walkin-dh-open.ts', { eager: true }));
const asked = (id: string, exit: string): Wish | undefined => (staleAt(id, exit) ? undefined : fixes[id]?.exits?.[exit] ?? exitFix(id, exit) ?? stopgap(id, exit)?.wish ?? ledgeFix(id, exit));

export const barred = (d: Pick<Doorway, 'spec' | 'exit'>) => (noSteps(d.spec.id, d.exit.id) && !stopgap(d.spec.id, d.exit.id) ? 'spared' : '');

export function stoopFor(d: Doorway, lane = 0): Stoop | null {
  const off = (s: Stoop) => near({ x: d.at.x, z: d.at.z, nx: d.nx, nz: d.nz }, s.x, s.z, s.nx, s.nz);
  let s = stoopAt(d.spec.id, d.exit.id, lane);
  if (s && stoopAt(d.spec.id, d.exit.id, 1)) for (const q of stoopsOf(d.spec.id)) if (q.exit === d.exit.id && off(q) < off(s)) s = q;
  return s && off(s) < Infinity ? s : null;
}
export const knownOut = (d: Doorway, lane = 0) => { const s = stoopFor(d, lane); return s ? outsideY(s) : undefined; };

export const remodelled = (d: Pick<Doorway, 'spec' | 'exit'> & { hero?: { got?: Load | null } }) => {
  const load = d.hero?.got, w = fixes[d.spec.id]?.exits?.[d.exit.id] ? undefined : asked(d.spec.id, d.exit.id);
  if (!load || !w || (fin(w.inY) && fin(w.outY) && Math.abs(w.inY - w.outY) <= LEVEL)) return false;
  return lapsedInside(d.spec.id, d.exit, load, () => solidOf(load));
};

export function wishOf(d: Pick<Doorway, 'spec' | 'exit'> & Partial<Pick<Doorway, 'in'>> & { hero?: { got?: Load | null } }): Wish {
  const w = lapsedAt(d.spec, d.exit.id) ? undefined : asked(d.spec.id, d.exit.id);
  if (!w || remodelled(d)) return {};

  const sunk = fillOf(d.spec.id, d.exit.id, w)?.sunk ?? 0;
  return fin(w.inY) && d.in && Math.min(Math.abs(w.inY - d.in.y), Math.abs(w.inY - sunk - d.in.y)) > 0.15 ? {} : w;
}

export const recheck = (ctx: Ctx, d: Doorway, solid: boolean) => !d.spec || !d.exit || holds(ctx, d.spec, d.exit, d.door, solid);

const SETTLED = 0.15;
export function settledAt(ctx: Ctx, d: Doorway, lane = 0, floor?: number): boolean {
  if (!d.spec || !d.exit?.at || !(lapsedAt(d.spec, d.exit.id) || staleAt(d.spec.id, d.exit.id))) return false;
  const y = d.exit.at.y, F = stoopFor(d, lane), out = F ? outsideY(F) : floor;
  if (out !== undefined && Math.abs(y - out) > SETTLED) return false;
  let said = F?.y;
  if (said === undefined && survey) try { const q = survey.surveyDoor(ctx, d.spec, d.exit, d.door); if (q && !q.outside.guessed) said = q.outside.y; } catch {   }
  return (said !== undefined && Math.abs(y - said) <= LEVEL) || (out !== undefined && Math.abs(y - out) <= LEVEL);
}

const near = (f: { x: number; z: number; nx: number; nz: number }, x: number, z: number, nx: number, nz: number) => {
  if (f.nx * nx + f.nz * nz < 0.8) return Infinity;
  const dx = x - f.x, dz = z - f.z, a = dx * f.nx + dz * f.nz, s = dz * f.nx - dx * f.nz;
  return Math.abs(s) > 1.5 || Math.abs(a) > 4.5 ? Infinity : Math.abs(s) + Math.abs(a) * 0.3;
};

export const idOf = (d: Doorway, lane = 0) => `${d.spec.id}:${d.exit.id}${lane > 0 ? `#${lane}` : ''}`;

export function listed(d: Doorway, lane = 0): Step | null {
  if (!steps.size) return null;
  const own = steps.get(idOf(d, lane));
  if (own && own.kind === 'authored') return own;
  let best: Step | null = null, low = Infinity;
  const pre = `${d.spec.id}:`;
  for (const s of steps.values()) {
    if (s.kind !== 'authored' || Math.abs(s.x - d.at.x) > 6 || Math.abs(s.z - d.at.z) > 6) continue;
    if (s.id.startsWith(pre) && s.id.slice(pre.length).split(/[#:]/)[0] !== d.exit.id) continue;
    const k = near({ x: d.at.x, z: d.at.z, nx: d.nx, nz: d.nz }, s.x, s.z, s.nx, s.nz);
    if (k < low) { low = k; best = s; }
  }
  return best;
}

const mine = new Set<Flight>();
export function taken(d: Doorway, id: string): boolean {
  for (const f of flights.values()) {
    if (mine.has(f) || f.kind !== 'authored') continue;
    if (f.id === id) return true;
    if (f.nx * d.nx + f.nz * d.nz < 0.8 || Math.abs(f.inY - d.at.y) > 2) continue;
    const dx = f.x - d.at.x, dz = f.z - d.at.z;
    if (Math.abs(dz * d.nx - dx * d.nz) < Math.max(1, f.width / 2) && Math.abs(dx * d.nx + dz * d.nz) < 3.5) return true;
  }
  return false;
}

interface Body { floorAt(x: number, top: number, z: number, depth: number, mask?: number): { y: number } | null; free(x: number, y: number, z: number, mask?: number): boolean }
const STILL = GROUP.ground | GROUP.static;
const CELL = 0.2, FAR = 5;

export interface Outside {
  y: number;
  front: number; run: number;
  prof: number[];
  walled: [boolean, boolean];
}

export const frameOf = (d: Doorway, e: Entry | null): Frame => {
  const o = e?.opening;
  if (o && o.nx * d.nx + o.nz * d.nz > 0.95) return { x: o.at.x, y: d.at.y, z: o.at.z, nx: o.nx, nz: o.nz };
  return { x: d.at.x, y: d.at.y, z: d.at.z, nx: d.nx, nz: d.nz };
};

export function measureOut(ctx: Ctx, f: Frame, out: V3, hw: number): Outside | null {
  const b = (ctx.services.player as unknown as { body?: Body } | undefined)?.body;
  if (!b?.floorAt) return null;
  const [so, , ao] = toFrame(f, out.x, out.y, out.z);
  const at = (a: number, s: number, top: number, depth: number) => { const p = toWorld(f, s, 0, a); return b.floorAt(p.x, top, p.z, depth, STILL)?.y ?? NaN; };
  const prof: number[] = [];
  const n = Math.ceil((Math.max(ao, 0.5) + FAR) / CELL), k0 = Math.max(0, Math.round(ao / CELL));
  const bent = Math.abs(so) > 0.2 ? at(k0 * CELL, 0, out.y + 0.6, 1.2) : NaN, line = has(bent) ? 0 : so;
  prof[k0] = has(bent) ? bent : out.y;
  for (const dir of [1, -1]) {
    let y = prof[k0];
    for (let k = k0 + dir; k >= 0 && k <= n; k += dir) {
      const g = at(k * CELL, line, y + 0.6, 1.4);
      prof[k] = g;
      if (has(g)) y = g;
    }
  }
  let front = 0;
  const from = toWorld(f, so, 0, ao), hit = ctx.physics?.raycast?.({ x: from.x, y: out.y + 1.2, z: from.z }, { x: -f.nx, y: 0, z: -f.nz }, ao + 0.5, GROUP.static);
  if (hit && hit.tag?.kind !== 'interior') front = Math.max(0, ao - hit.dist);
  const y = threshold(prof, front, prof[k0], f.y);
  const first = Math.ceil((front + 0.1) / CELL);
  let run = 0, last = has(prof[first]) ? prof[first] : y;
  for (let k = first + 1; k <= n; k++) {
    const g = prof[k];
    if (k > k0) {
      if (!has(g) || Math.abs(g - last) > 0.1) break;
      if (k % 2 === 0) { const p = toWorld(f, line, 0, k * CELL); if (!b.free(p.x, g + 0.05, p.z, STILL | GROUP.prop | GROUP.vehicle)) break; }
    }
    if (has(g)) last = g;
    run = k * CELL - front;
  }
  const side = (dir: number) => {
    const p = toWorld(f, 0, 0, front + 0.6), h = ctx.physics?.raycast?.({ x: p.x, y: y + 0.7, z: p.z }, { x: -f.nz * dir, y: 0, z: f.nx * dir }, hw + 0.5, GROUP.static);
    return !!h && h.tag?.kind !== 'interior';
  };
  return { y, front, run: has(bent) ? run : Math.max(run, ao - front), prof, walled: [side(-1), side(1)] };
}

export function threshold(prof: readonly number[], front: number, end: number, inner: number): number {
  const first = Math.max(0, Math.ceil((front + 0.05) / CELL - 1e-6));
  const reads = prof.slice(first, first + 3).filter(has);
  if (!reads.length) return end;
  const y = median(reads);
  if (y < end - 0.25) return end;
  if (y > end + 0.04) return y <= inner + 0.1 && y - end <= 0.6 ? y : end;
  return y;
}

const SKIP = /^(shadow|caster)|:taken$|decal|grime|glow|neon|halo/i;
function loneOf(o: THREE.Object3D): THREE.Matrix4 | null {
  const m = o as THREE.InstancedMesh, g = m.geometry;
  if (!m.isInstancedMesh || m.count !== 1 || m.instanceColor || !m.layers.mask || Array.isArray(m.material) || !g?.index?.array?.length || !g.attributes.position?.array?.length || g.index.count < 3000) return null;
  const M = new THREE.Matrix4(); m.getMatrixAt(0, M); return M;
}

function under(o: THREE.Object3D, box: THREE.Box3, out: Src[], off: Set<THREE.Object3D>, on: Set<THREE.Object3D>, root: THREE.Object3D) {
  if (off.has(o) || (!o.visible && o !== root && !on.has(o))) return;
  const u = o.userData;
  if (u.walkinLeaf || u.walkinSill || u.walkinSteps || o.name.startsWith('hinge:')) return;
  const lone = loneOf(o);
  if (lone || plain(o)) {
    const q = o as THREE.Mesh, m = q.material as THREE.MeshPhysicalMaterial;
    if (!m.transparent && !(m.transmission > 0) && o.name !== 'contact' && !SKIP.test(o.name) && !SKIP.test(m.name)) {
      const M = placed(o);
      if (lone) M.multiply(lone);
      if (reaches(q, M, box)) out.push({ mesh: q, kind: INNER, M });
    }
  }
  for (const c of o.children) under(c, box, out, off, on, root);
}

export function accessible(d: Doorway): boolean {
  const { raw, portal } = recordOf(d);
  if (d.door?.ramp || portal.accessible === true || portal.ramp === true || raw.accessible === true) return true;
  return /accessib|wheelchair|step.?free|\bramp\b|\bada\b/i.test(`${d.exit.id} ${str(raw.name)} ${str(portal.id)} ${str(portal.kind)} ${d.door?.name ?? ''} ${d.door?.kind ?? ''}`);
}

function drawn(ctx: Ctx, d: Doorway, f: Frame): { y: number; a: number; s: number; shop: boolean } | null {
  if (!survey) return null;
  try {
    const q = survey.surveyDoor(ctx, d.spec, d.exit, d.door);
    if (!q || q.source === 'record' || q.outside.guessed) return null;
    const [s, y, a] = toFrame(f, q.outside.at[0], q.outside.y, q.outside.at[1]);
    return { y, a, s: q.outside.ways?.length || slotOf(d) ? 0 : s, shop: q.source === 'storefront' };
  } catch { return null; }
}

function asideOf(ctx: Ctx, d: Doorway, f: Frame, hw: number, F: Stoop | null): { s: number; hw: number } | null {
  if (slotOf(d)) return null;
  let at: { s: number; a: number; w: number } | null = null;
  try {
    const q = survey?.surveyDoor(ctx, d.spec, d.exit, d.door);
    if (q && q.source !== 'record' && !q.outside.guessed && !q.outside.ways?.length) { const [s, , a] = toFrame(f, q.outside.at[0], q.outside.y, q.outside.at[1]); at = { s, a, w: q.outside.width ?? hw * 2 }; }
  } catch { at = null; }
  if (!at && F) { const [s, , a] = toFrame(f, F.x, F.y, F.z); at = { s, a, w: F.width }; }
  if (!at || Math.abs(at.s) <= 1 || Math.abs(at.s) > 3 || Math.abs(at.a) >= 1.5) return null;
  if (d.how !== 'lead' && Math.abs(at.s) <= hw) return null;
  return { s: at.s, hw: Math.max(0.45, Math.min(at.w, 2.4) / 2) };
}

function unchanged(ctx: Ctx, d: Doorway, S: Seen, out: Outside): boolean {
  const id = d.spec.b.id, host = ctx.services.heroes?.get?.(id), land = ctx.services.landmarks?.get?.(id);
  const by = host?.id ?? (land ? `landmark:${land.key}` : 'generated');
  let sill: number | undefined;
  try { const q = survey?.surveyDoor(ctx, d.spec, d.exit, d.door); if (q && q.source !== 'record' && !q.outside.guessed) sill = q.outside.y; } catch { sill = undefined; }
  if (!out.prof.length) return still(S, { by, sill });
  const f: Frame = { x: d.at.x, y: d.at.y, z: d.at.z, nx: d.nx, nz: d.nz };
  const b = (ctx.services.player as unknown as { body?: Body } | undefined)?.body;
  return still(S, { by, sill, solid: (a) => { const p = toWorld(f, 0, 0, a); return b?.floorAt(p.x, d.at.y + 1.2, p.z, 3, STILL)?.y ?? NaN; } });
}

export function preferFor(rise: number, o: { front?: number } = {}): 'in' | 'out' {
  const passage = (o.front ?? 0) >= (risersFor(rise) - 1) * TREAD + 0.4;
  return rise < 0 && !passage ? 'in' : 'out';
}

 
export interface Built {
  id: string; door: Doorway; load: Load; frame: Frame; layout: Layout; flight: Flight; step: Step;
  stuff: Stuff; look: string; ms: number;
  straight: boolean;
  readonly shown: boolean;
  show(on: boolean): void;
  solid(on: boolean): void;
  eye(inside: boolean): void;
  dispose(): void;
}

export type Result = Built | { why: string; rise?: number };
export const isBuilt = (r: Result | null | undefined): r is Built => !!r && 'layout' in r;

const byDoor = new WeakMap<Doorway, Built>();
export const flightAt = (d: Doorway): Built | null => byDoor.get(d) ?? null;

const isGen = <T>(v: unknown): v is Steps<T> => !!v && typeof (v as Steps<T>).next === 'function';
function* settle<T>(v: T | Steps<T>): Steps<T> { return isGen<T>(v) ? yield* v : v; }

export function blocksOf(L: Layout, walled: [boolean, boolean]): Block[] {
  const lo = Math.min(L.inY, L.outY) - 0.3, out: Block[] = [];
  if (L.kind === 'sill') return out;
  if (L.kind === 'ramp') {
    const dir = L.side === 'out' ? 1 : -1, far = L.side === 'out' ? L.outY : L.inY, m = Math.max(2, Math.ceil(L.riser / 0.04));
    out.push([L.s0, lo, L.treads[0].a0, L.s1, L.sillY, L.treads[0].a1]);
    for (let i = 0; i < m; i++) {
      const p = dir * (L.landing + (L.tread * i) / m), q = dir * (L.landing + (L.tread * (i + 1)) / m);
      out.push([L.s0, lo, Math.min(p, q), L.s1, L.sillY + ((far - L.sillY) * (i + 0.5)) / m, Math.max(p, q)]);
    }
    return out;
  }
  for (const t of L.treads) out.push([L.s0, lo, t.a0, L.s1, t.y, t.a1]);
  if (!L.sunk && L.n >= 2) {
    const hi = Math.max(L.inY, L.outY) + 0.07, t = L.treads[0];
    if (!walled[0]) out.push([L.s0 - CHEEK, lo, t.a0, L.s0, hi, t.a1]);
    if (!walled[1]) out.push([L.s1, lo, t.a0, L.s1 + CHEEK, hi, t.a1]);
  }
  return out;
}

export interface Given { id: string; out: Outside;   gate?: { front: number; back: number; s0: number; s1: number; y1?: number; x: number; y: number; z: number; nx: number; nz: number } | null }

export function* build(ctx: Ctx, d: Doorway, load: Load, g: Given): Steps<Result> {
  let ms = 0, t0 = performance.now();
  const lap = function* (): Steps { ms += performance.now() - t0; yield; t0 = performance.now(); };
  const timed = function* <T>(G: Steps<T>): Steps<T> { for (;;) { const q = G.next(); if (q.done) return q.value; yield* lap(); } };
  const e = entryOf(d, load), o = e ? finish(e).opening : null, f = frameOf(d, e);
  const no = barred(d);
  if (no) return { why: no };
  const lane = Number(g.id.split('#')[1] ?? 0), wish = wishOf(d), F = stoopFor(d, lane);
  const told = remodelled(d) ? null : listed(d, lane);
  const held = stopgap(d.spec.id, d.exit.id);
  if (held && (wish !== held.wish || !unchanged(ctx, d, held.seen, g.out))) return { why: 'stopgap lapsed' };
  const id = told?.id ?? g.id;
  if (taken(d, id)) return { why: 'built by another' };
  const said = recordOf(d).portal.raised;
  if (fin(said) && said !== 0 && !stepHooks.raised) return { why: 'declared offset' };
  if (settledAt(ctx, d, lane, g.out.y)) return { why: 'settled by authors' };
  const hint = hintOf(d);
  const hw = Math.min(2.2, (o ? o.width : Math.min(hint.width, d.width)) / 2);

  const [inS, inC, inA] = toFrame(f, d.in.x, d.in.y, d.in.z);
  const known = fin(wish.outY) ? wish.outY : F ? outsideY(F) : told?.outY;
  const guess = (fin(wish.inY) ? wish.inY : told?.inY ?? (lapsedAt(d.spec, d.exit.id) ? d.exit.at.y : d.in.y)) - (known ?? g.out.y);
  const fixed = !!told || fin(wish.inY) || fin(wish.outY), fixedOut = known !== undefined;
  if (Math.abs(guess) <= (fixed ? LEVEL : LEVEL - 0.02)) return { why: 'level', rise: guess };
  if (Math.abs(guess) > MOST && !stepHooks.plan.length) return { why: 'too high', rise: guess };
  const ramp = accessible(d);
  const fill = fillOf(d.spec.id, d.exit.id, wish);
  const deep = fill ? fill.landing + 1.5 : Math.min(6, 2.2 + (risersFor(guess) - 1) * 0.36 + (ramp ? 3 : 0));

  const seen = F ? (([s, y, a]) => ({ s, y, a, shop: F.from === 'shop' }))(toFrame(f, F.x, F.y, F.z)) : drawn(ctx, d, f);
  const G = g.gate && g.gate.nx * f.nx + g.gate.nz * f.nz > 0.95 ? g.gate : null;
  const [gs, gy, ga] = G ? toFrame(f, G.x, G.y, G.z) : [0, 0, 0];
  let front: number;
  if (G) front = G.front - G.back > 0.01 ? Math.max(0, ga + G.front) : 0;
  else if (seen && Math.abs(seen.s) < 1.5 && seen.a > -0.5 && seen.a < 3) front = seen.a > 0.3 ? seen.a : 0;
  else front = g.out.front > 0.6 ? Math.max(0, g.out.front - 0.1) : 0;
  const span = spans(d.spec.id, d.exit.id), outer = span && seen && Math.abs(seen.s) < 1.5 && seen.a > 0.3 && seen.a < 3 ? seen.a : 0;
  const face = Math.max(front, outer);
  const by = span ? asideOf(ctx, d, f, hw, F) : null, [outS] = toFrame(f, d.out.x, d.out.y, d.out.z);
  const beside = by && outS * by.s > 0 && Math.abs(outS) > 0.5 ? by : null;

  let outY = g.out.y - f.y, outRun = g.out.run + g.out.front - front, prof = g.out.prof.map((v) => v - f.y);
  if (prof.length) outY = threshold(g.out.prof, front, g.out.y, d.in.y) - f.y;
  let onDrawn = false;
  if (!fixedOut) {
    const near0 = inC;
    if (near0 - outY > LEVEL && !(seen && !seen.shop && Math.abs(seen.y - outY) < 0.06 && Math.abs(seen.s) < 1.5)) {
      const a0 = front + 0.1, hiY = Math.max(near0, outY) + 0.25;
      const S0 = yield* timed(drawnOut(ctx, d, f, 0, a0, a0 + 3, outY - 0.3, hiY, 0.1));
      const top = S0 ? median(S0.slice(0, 4)) : NaN;
      if (S0 && has(top) && top - outY > 0.07) {
        let k = 0; while (k < S0.length && S0[k] > outY + 0.07) k++;
        let m = 0; while (m < S0.length && Math.abs(S0[m] - top) < 0.06) m++;
        if (k >= 6 && Math.abs(near0 - top) <= SILL) return { why: 'drawn outside', rise: near0 - top };
        if (m >= 15 && top < near0 - SILL) { outY = top; outRun = Math.min(outRun, m * 0.1 + 0.1); prof = []; onDrawn = true; }
      }
    }
  }
  yield* lap();

  const solid = solidOf(load), reach = deep + hw + 1;
  const P = new Plan({ at: { x: f.x, y: f.y, z: f.z }, nx: f.nx, nz: f.nz }, { v: solid.v, i: soupNear(solid.v, solid.i, { x: f.x, y: f.y, z: f.z }, reach), boxes: solid.boxes }, d.in.y, -deep - 0.5, 0.3, -hw - 1 - Math.max(0, -inS), hw + 1 + Math.max(0, inS));
  yield* lap();
  let inY = inC, gap = 0;
  for (let a = -0.15; a > inA; a -= 0.1) { const y = P.floorAt(a, 0); if (has(y)) { inY = y - f.y; gap = -a; break; } }
  const runIn = (bend: number) => {
    let run = 0, begun = false;
    for (let a = -0.2; a > -deep - 0.4; a -= 0.1) {
      const c = P.cell(a, a > inA ? (bend * a) / (inA || -1) : bend), ok = P.open(c, 0.25) && Math.abs(P.floor[c] - f.y - inY) < 0.1;
      if (ok) { begun = true; run = -a; } else if (begun || a < inA - 0.2) break;
    }
    return begun ? run : -inA;
  };
  let inRun = runIn(0), wide = 0;
  if (Math.abs(inS) > 0.1 && inRun < (risersFor(guess) - 1) * 0.3 + 0.4 + STAND) { const b = runIn(inS); if (b > inRun) { inRun = b; wide = inS; } }

  if (told) inY = told.inY - f.y;
  if (known !== undefined) outY = known - f.y;
  if (F && !fin(wish.outY)) {
    if (F.way === 'steps' || F.way === 'slope' || F.way === 'ledge') outRun = Math.min(outRun, Math.max(0, F.landing));
    if (known! - F.walkY > LEVEL) { prof = []; onDrawn = true; }
  }
  if (fin(wish.inY)) inY = wish.inY - f.y;
  if (Math.abs(inY - outY) <= LEVEL) return { why: 'level', rise: inY - outY };

  const lo = Math.min(inY, outY) - (fill?.sunk ?? 0), hi = Math.max(inY, outY);
  const R: Region = [-hw - 2, lo - 0.4, -Math.max(deep, 3) - 0.5, hw + 2, hi + 2.8, 0.4], box = worldBox(f, R), list: Src[] = [];
  const off = new Set<THREE.Object3D>(), on = new Set<THREE.Object3D>(), here = levelOf(d.spec, d.exit.inside.level);
  for (const q of d.spec.levels ?? []) { const n = load.nodes?.get(q.level); if (n) (q === here ? on : off).add(n); }
  under(load.group, box, list, off, on, load.group);
  yield* lap();
  const gone = new Map<THREE.Mesh, { g: THREE.BufferGeometry; set: Set<number> }>();
  if (e?.found) for (const [s, set] of e.found.gone) gone.set(s.mesh, { g: s.g, set });
  const S = new Soup();
  yield* timed(gather(S, list, f, R, (s) => { const q = gone.get(s.mesh); return q && s.mesh.geometry === q.g ? (_v, i) => !q.set.has(i / 3) : undefined; }));
  const fl = new Depths(1, 0, 2, -hw * 0.8, hw * 0.8, -1.3, -0.1, 0.2, 0.1).paint(S, 1, inY - 0.25, inY + 0.25, undefined, 0.8);
  const drawnIn = median(Array.from(fl.d).slice(-fl.w * 8));
  if (!fixed && has(drawnIn) && Math.abs(drawnIn - inY) < 0.1) inY = drawnIn;
  if (Math.abs(inY - outY) <= LEVEL) return { why: 'level', rise: inY - outY };
  const low = new Depths(1, 0, 2, -hw * 0.7, hw * 0.7, -deep, -0.4, 0.2, 0.1).paint(S, 1, inY + 0.15, inY + 1.2);
  for (let j = low.h - 1; j >= 0; j--) {
    let m = 0; for (let i = 0; i < low.w; i++) if (has(low.d[j * low.w + i])) m++;
    if (m > low.w * 0.3) { inRun = Math.min(inRun, -low.vAt(j)); break; }
  }
  yield* lap();

  if (told && told.outRun > 0) outRun = Math.min(outRun, told.outRun);
  if (told && told.inRun > 0) inRun = Math.min(inRun, told.inRun);

  const rise = inY - outY;
  const sweep = o && o.kind === 'swing' ? Math.max(...o.leaves.map((l) => l.width)) : 0;
  let head = o ? o.top - f.y : G?.y1 !== undefined ? gy + G.y1 : inY + d.height;
  if (!o) {
    const up = median(Array.from(new Depths(1, 0, 2, -hw * 0.6, hw * 0.6, -0.3, 0.3, 0.2, 0.15).paint(S, -1, inY + 1.5, inY + 3.5).d));
    if (has(up)) head = up;
  }
  const tall = head - inY, need = (risersFor(rise) - 1) * 0.3 + 0.5 + STAND;
  const refits = !o || (tall + rise) / tall <= 1.4;
  const ask: Ask = {
    inY, outY, s0: -hw - 0.1, s1: hw + 0.1, front: face, outRun: Math.max(0, outRun - (face - front)), ...(span && { span }), inRun, sweep, side: wish.side, landing: wish.landing, head,
    prefer: onDrawn && rise > 0 ? 'in' : preferFor(rise, { front }),
    sinkIn: wish.side === 'in' || (refits && inRun >= need && Math.abs(inS) < 0.3 && gap < 0.5),
    ramp,
  };
  const step: Step = told ? { ...told, outY: f.y + outY, inY: f.y + inY } : { id, kind: 'authored', x: f.x, z: f.z, nx: f.nx, nz: f.nz, width: hw * 2, outY: f.y + outY, inY: f.y + inY, outRun, inRun };
  const ground = (a: number) => { if (!prof.length) return NaN; return prof[Math.max(0, Math.min(prof.length - 1, Math.round(a / CELL)))]; };
  const site: Site = { ctx, door: d, load, step, wish, frame: f, ask, ...(seen && { drawnY: seen.y }), soup: S, ground };

  const settleOut = (L: Layout | null) => {
    if (!L || fixedOut || L.side !== 'out' || L.sunk) return L;
    const y = ground(L.a1 + 0.1);
    if (!has(y) || Math.abs(y - outY) < 0.02 || Math.abs(y - outY) > Math.min(0.12, 0.03 + 0.07 * L.a1)) return L;
    return lay({ ...ask, outY: y, side: 'out' }) ?? L;
  };
  let L = settleOut(lay(ask)), hooked = false;
  for (const h of [offLedge, restPlan, ...stepHooks.plan]) { const r = h(site, L); if (r !== undefined) { L = r; hooked = true; break; } }
  if (!L) return { why: hooked ? 'declined' : Math.abs(rise) > MOST ? 'too high' : 'level', rise };
  if (L.tight && !hooked && !wish.side) return { why: 'no room', rise };

  let walled: [boolean, boolean] = g.out.walled;
  const outside = (L: Layout) => {
    walled = L.through ? [true, true] : g.out.walled;
    if (hooked) return;
    if (G && front > 0.3) { L.s0 = Math.min(L.s0, gs + G.s0); L.s1 = Math.max(L.s1, gs + G.s1); }
    if (L.kind === 'steps' && !walled[0] && !walled[1]) { L.s0 -= 0.05; L.s1 += 0.05; }
    if (beside && !L.through) {
      if (beside.s > 0) { L.s1 = Math.max(L.s1, beside.s + beside.hw); walled = [walled[0], false]; } else { L.s0 = Math.min(L.s0, beside.s - beside.hw); walled = [false, walled[1]]; }
    }
  };
  if (L.side === 'in') {
    const M = L, mid = (M.a0 + M.a1) / 2, wall = (dir: number) => {
      const D = new Depths(0, 2, 1, M.a0, Math.min(M.a1, -0.3), inY + 0.5, inY + 1.5, 0.2, 0.25).paint(S, -dir, dir < 0 ? -hw - 0.6 : hw - 0.15, dir < 0 ? -hw + 0.15 : hw + 0.6);
      const v = Array.from(D.d).filter(has);
      if (v.length > D.d.length * 0.5) return median(v);
      const c = P.cell(mid, dir * (hw + 0.1));
      return c >= 0 && P.gap[c] < 0.15 ? dir * (hw + 0.1) : NaN;
    };
    const l = wall(-1), r = wall(1);
    walled = fill ? [true, true] : [has(l), has(r)];
    if (!hooked) {
      const more = L.sunk ? 0.1 : 0.12;
      L.s0 = has(l) ? Math.min(l, -hw + 0.1) : -hw - more + Math.min(0, wide);
      L.s1 = has(r) ? Math.max(r, hw - 0.1) : hw + more + Math.max(0, wide);
    }
  } else outside(L);

  let meet = 0;
  if (L.side === 'in' && L.kind === 'steps') {
    meet = Math.min(0.6, Math.max(0.15, front));
    if (g.out.prof.length) for (let k = 0; k < 4 && k < g.out.prof.length; k++) if (!(Math.abs(g.out.prof[k] - f.y - L.outY) < 0.1)) meet = Math.max(meet, (k + 1) * CELL); else break;
  }
  let cut: Cut | null = null, H: Hole | null = null;
  const [m0, m1] = mouthOf(hw, G && { s0: gs + G.s0, s1: gs + G.s1 });
  let bare: { set(on: boolean): void }[] = [];
  if (fill) bare = [hideRails(fill, S, L.inY - fill.sunk)];
  if (L.sunk && L.side === 'in') {
    H = [L.s0, L.outY - 0.3, L.a0, L.s1, L.inY + OVER, L.a1];
    cut = new Cut(S, H, (m, t) => !!gone.get(m)?.set.has(t), meet ? [[m0, L.outY - 0.3, L.a1, m1, L.inY + OVER, L.a1 + meet]] : []);
    if (cut.stuck > 8 && !hooked && wish.side !== 'in') {
      cut.dispose(); cut = H = null;
      L = settleOut(lay({ ...ask, side: 'out', sinkIn: false }));
      if (!L || L.tight) return { why: 'floor cannot be cut', rise };
      meet = 0;
      outside(L);
    }
    if (H) bare = [new Unshaded(load.group, f, H), new Unlaid(load.group, f, H, L.inY)];
    yield* lap();
  }

  const room = new Depths(1, 0, 2, -hw - 1.5, hw + 1.5, -Math.max(deep, 3), -0.3, 0.25).paint(S, 1, inY - 0.2, inY + 0.2, undefined, 0.8);
  const t = donor(S, room), inner = t >= 0 ? stuffOf(S.srcs[S.src[t]].mesh.material as THREE.Material) : null;
  const indoors = L.side === 'in';
  const stuff: Stuff = indoors ? inner ?? 'stone' : outdoorStuff(d.building ?? d.spec.b, inner);
  let base = Math.min(L.inY, L.outY);
  if (L.side === 'out') for (let a = front; a <= L.a1; a += CELL) { const y = ground(a); if (has(y) && y > base - 0.6) base = Math.min(base, y); }
  if (H) mouths.set(L, [m0, m1]);
  const D: Dress = { ...site, layout: L, faces: faces(L, { walled, base, mouth: hw, meet, ...(L.through && { onTo: front + 0.05 }), ...(L.side === 'out' && face > 0.3 && { passage: [-0.1, face] as [number, number] }) }), walled, stuff, donor: t };
  for (const h of stepHooks.shape) { const r = h(D); if (r) D.faces = r; }
  yield* lap();

  const mid = toWorld(f, (L.s0 + L.s1) / 2, 0, 0);
  const flight: Marked = { id, kind: 'authored', x: mid.x, z: mid.z, nx: f.nx, nz: f.nz, width: L.s1 - L.s0, outY: f.y + L.outY, inY: f.y + L.inY, risers: L.risers.map((r) => ({ t: r.t, y: f.y + r.y })) };
  const home = (here && load.nodes?.get(here.level)) || load.group;
  const parts: { mesh: THREE.Mesh; parent: THREE.Object3D; src?: THREE.Mesh }[] = [];
  const hang = (made: Dressed[]) => {
    for (const { mesh, src } of made) {
      const keep = mesh.userData;
      mark(mesh, mesh.name.replace(/^walkin-steps:/, '') || 'flight', true); Object.assign(mesh.userData, keep);
      if (src?.parent) { parts.push({ mesh, parent: src.parent, src }); continue; }
      if (mesh.matrixAutoUpdate) mesh.updateMatrix();
      mesh.matrix.premultiply(placed(home).invert()); mesh.matrix.decompose(mesh.position, mesh.quaternion, mesh.scale);
      parts.push({ mesh, parent: home });
    }
  };
  let look = '', apron: THREE.Mesh | null = null;
  const own = () => {
    const w = indoors && t >= 0 ? wear(S, t, f, D.faces, true) : null;
    if (w) { hang([w]); look = (w.src.material as THREE.Material).name; }
    else { hang([{ mesh: cast(f, D.faces, stuffMat(ctx, stuff, indoors), true) }]); look = stuff; }
  };
  let made: Dressed[] | undefined;
  if (!L.through) for (const h of stepHooks.dress) { made = yield* settle(h(D)); if (made) { look = 'hook'; hang(made); break; } }
  let looked: Looked | null = made || L.kind === 'ramp' || L.through ? null : dressFlight(flight, d, load, { side: L.through ? 'in' : L.side, sunk: L.sunk && !L.through, landing: L.through ? Math.max(0.1, front - L.a1) : L.landing + meet, sill: L.kind === 'sill', ...(L.side === 'out' && front > 0.3 && { split: front }), ...(meet > 0 && { split: meet }) });
  if (looked) { look = 'look'; looked.show(false); } else { flight.look = false; if (!made) own(); }
  if (made && meet > 0) hang([{ mesh: cast(f, through(m0, m1, L.a1, L.a1 + meet, L.sillY, L.sunk ? L.inY : L.sillY), pavingAt(ctx, d), true) }]);
  if (span && (made || looked) && L.side === 'out' && !L.sunk && face > 0.3 && L.a1 < face) {
    const y = L.outY, e = face + 0.05, on: Face[] = [{ part: 'tread', n: [0, 1, 0], p: [[L.s0, y, L.a1], [L.s1, y, L.a1], [L.s1, y, e], [L.s0, y, e]], k: [0.9, 0.9, 0.95, 0.95] }];
    hang([{ mesh: cast(f, on, pavingAt(ctx, d), true, 'passage') }]);
  }
  if (L.side === 'in' && L.kind !== 'sill') {
    const p = toWorld(f, 0, 0, 1), g = ctx.services?.world?.groundY?.(p.x, p.z, f.y + L.outY);
    if (g !== undefined && f.y + L.outY - g > 0.04) {
      const y = L.outY - 0.01, w = hw + 0.6;
      hang([{ mesh: cast(f, [{ part: 'tread', n: [0, 1, 0], p: [[-w, y, meet], [w, y, meet], [w, y, 2.5], [-w, y, 2.5]], k: [1, 1, 1, 1] }], stuffMat(ctx, 'concrete', false), false, 'apron') }]);
      apron = parts[parts.length - 1].mesh; apron.visible = false;
    }
  }
  for (const h of stepHooks.extra) { const r = yield* settle(h(D)); if (r) hang(r); }
  let blocks = fill ? fillBlocks(fill, L) : L.sunk && !L.through ? [] : blocksOf(L, looked ? [true, true] : walled);
  if (L.through) blocks.push([L.s0, L.inY - 0.3, L.a1, L.s1, L.outY, Math.max(L.a1 + 0.1, front)]);
  for (const h of stepHooks.solid) { const r = h(D, blocks); if (r) blocks = r; }
  ms += performance.now() - t0;
  mine.add(flight);
  const off1 = setFlight(flight);
  const off2 = H ? keepClear(d.spec, { only: true, more: [{ outline: ringOf(f, H), y: f.y + L.outY, top: f.y + L.inY + 2.5 }] }) : null;

  let shown = false, cols: RAPIER.Collider[] = [], dead = false;
  const yaw = yawFromDir(f.nx, f.nz);
  const B: Built = {
    id, door: d, load, frame: f, layout: L, flight, step, stuff, straight: !(L.side === 'in' && wide) && !(L.side === 'out' && beside), get look() { return look; }, ms,
    get shown() { return shown; },
    show(v) {
      if (v) for (const p of parts) if (p.src && p.mesh.material !== p.src.material) p.mesh.material = p.src.material;
      if (v === shown) return;
      shown = v;
      cut?.set(v); for (const q of bare) q.set(v); looked?.show(v);
      for (const p of parts) { if (v) { p.parent.add(p.mesh); p.mesh.updateMatrixWorld(true); } else p.mesh.removeFromParent(); }
    },
    eye(inside) { if (apron) apron.visible = inside; },
    solid(v) {
      if (v === cols.length > 0 || !ctx.physics) return;
      if (!v) { for (const c of cols) ctx.physics.remove(c); cols = []; return; }
      const tag = { kind: 'steps', id };
      for (const q of looked?.guards ?? []) cols.push(ctx.physics.addBox(q.c, q.s, q.yaw, tag));
      for (const [s0, y0, a0, s1, y1, a1] of blocks) if (y1 - y0 > 0.01 && a1 - a0 > 0.01) cols.push(ctx.physics.addBox(toWorld(f, (s0 + s1) / 2, (y0 + y1) / 2, (a0 + a1) / 2), { x: s1 - s0, y: y1 - y0, z: a1 - a0 }, yaw, tag));
    },
    dispose() {
      B.show(false); B.solid(false); dead = true; looked?.dispose();
      for (const p of parts) p.mesh.geometry.dispose();
      cut?.dispose(); off1(); off2?.(); mine.delete(flight);
      if (byDoor.get(d) === B) byDoor.delete(d);
    },
  };
  looked?.ready.then((ok) => {
    if (ok || dead) return;
    looked?.dispose(); looked = null; flight.look = false;
    own();
    if (shown) { B.show(false); B.show(true); }
  });
  byDoor.set(d, B);
  return B;
}

export function decline(s: Step): () => void {
  const f: Marked = { id: s.id, kind: 'authored', x: s.x, z: s.z, nx: s.nx, nz: s.nz, width: s.width, outY: s.outY, inY: s.inY, risers: [], look: false };
  mine.add(f);
  const off = setFlight(f);
  return () => { off(); mine.delete(f); };
}

export function planFor(s: Step): Flight | null {
  const [id, rest] = [s.id.split(':')[0], s.id.split(':')[1]?.split('#')[0]];
  if (rest && ((noSteps(id, rest) && !stopgap(id, rest)) || ownSteps(id, rest))) return null;
  const wish: Wish = (rest && asked(id, rest)) || {}, F = rest ? stoopAt(id, rest, Number(s.id.split('#')[1] ?? 0)) : null;
  const inY = wish.inY ?? s.inY, outY = wish.outY ?? (F ? outsideY(F) : s.outY);
  const fill = rest ? fillOf(id, rest, wish) : undefined;
  const L = (fill && fillPlan(fill, { inY, outY, s0: -s.width / 2, s1: s.width / 2, front: 0, outRun: 4, inRun: 4, sweep: 0 })) || lay({ inY, outY, s0: -s.width / 2, s1: s.width / 2, front: 0, outRun: s.outRun > 0 ? s.outRun : 4, inRun: s.inRun > 0 ? s.inRun : 4, sweep: Math.min(1, s.width > 1.4 ? s.width / 2 : s.width), side: wish.side, landing: wish.landing, sinkIn: wish.side === 'in' });
  return L && { id: s.id, kind: 'authored', x: s.x, z: s.z, nx: s.nx, nz: s.nz, width: s.width, outY, inY, risers: L.risers };
}

let chained = false;
export function offerPlan() {
  if (chained) return;
  chained = true;
  const was = stairs.plan;
  stairs.plan = (s) => (s.kind === 'authored' ? planFor(s) : was?.(s) ?? null);
}
