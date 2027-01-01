

import { coveredAt } from './walkin-rest-authored-fill.ts';
import * as THREE from 'three/webgpu';
import type { AssetEntry } from '../../../core/assets.ts';
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Load } from '../hero.ts';
import { atOnce, Pace, type Steps } from '../hero-pace.ts';
import { doorY } from '../threshold.ts';
import type { Doorway } from './walkin-api.ts';
import { takers } from './walkin-dh-open.ts';
import { landingUnder, seatAt, type Seat } from './walkin-dh-open-leaf.ts';
import { lifting, raiseFrame, wantsLift, type Lift, type Raised } from './walkin-dh-open-lift.ts';
import { triCount } from './walkin-leaf-cut.ts';
import { astray, find, type Astray, type Found, type Miss } from './walkin-leaf-find.ts';
import { fin, hintOf, list, obj, pts, SAME, slotOf, str, type Hint, type Swing } from './walkin-leaf-hint.ts';
import { worldOf } from './walkin-leaf-near.ts';
import { Rig } from './walkin-leaf-rig.ts';
import { reworked } from './walkin-dh-union-hook.ts';

export interface LeafInfo {
  hinge: V3;
  width: number;
  ux: number; uz: number;
}

export interface Opening {
  centre: V3;
  center: V3;
  at: V3;
  width: number; height: number;
  thickness: number; reach: number;
  floor: number; top: number;
  nx: number; nz: number; yaw: number;
  ux: number; uz: number;
  plane: THREE.Plane;
  corners: V3[];
  along: number; aside: number;
  kind: 'swing' | 'slide';
  swing: Swing;
  leaves: LeafInfo[];
  source: 'node' | 'merged' | 'carved';
  blocked: number;
  meshes: THREE.Mesh[];
  own: THREE.Mesh[];
}

export interface ClearBox {
  center: V3;
  half: V3;
  nx: number; nz: number; ux: number; uz: number;
  yaw: number;
  inverse: THREE.Matrix4;
  bounds: THREE.Box3;
  declared: boolean;
  holds(x: number, y: number, z: number): boolean;
}

export interface Entry {
  key: string; slot: number; also?: number[]; astray?: Astray | null; hint: Hint; door: Doorway;
  steps: Steps<void> | null; found: Found | null; why: string; opening: Opening | null; rig: Rig | null; done: boolean; gone?: boolean; wait?: Promise<Opening | null>; pace?: Pace;
}

const cache = new WeakMap<object, Map<object, Entry[]>>();
const keyOf = (d: Doorway) => `${d.at.x.toFixed(2)},${d.at.y.toFixed(2)},${d.at.z.toFixed(2)},${d.nx.toFixed(3)},${d.nz.toFixed(3)}`;
const moved = new WeakMap<Doorway, WeakRef<Entry>>();
export const adopt = (d: Doorway, e: Entry) => void moved.set(d, new WeakRef(e));

function* work(e: Entry, load: Load): Steps {
  let r: Found | Miss;
  try { r = (reworked.leaves && reworked.has(e.door, load) && (yield* reworked.leaves(e.door, load))) || (yield* find(load.group, e.hint)); } catch (err) { console.warn('[walkin] leaf', err); r = { why: 'error' }; }
  if ('why' in r) {
    e.why = r.why;
    if (e.hint.kind !== 'none') {
      yield;
      const others = (e.door.spec?.exits ?? []).filter((x) => x !== e.door.exit && Math.abs(x.at.y - e.door.at.y) < 2);
      try { e.astray = astray(load.group, e.hint, (x, z) => others.some((q) => Math.hypot(q.at.at[0] - x, q.at.at[1] - z) < 1.5)); } catch { e.astray = null; }
    }
  }
  else if (r.leftSolid > 0.5) e.why = 'blocked';
  else { e.found = r; e.opening = describe(r, e.door); }
  e.done = true; e.steps = null;
}

function describe(F: Found, d: Doorway): Opening {
  const f = F.f, c = (F.s0 + F.s1) / 2, floor = Math.min(F.y0, 0);
  const P = (s: number, y: number, a = F.a) => worldOf(f, s, y, a);
  const centre = P(c, (floor + F.y1) / 2), ux = -f.nz, uz = f.nx;
  const dx = centre.x - d.at.x, dz = centre.z - d.at.z;
  return {
    centre, center: centre, at: P(c, floor), width: F.s1 - F.s0, height: F.y1 - floor, thickness: F.half * 2, reach: F.reach,
    floor: f.y + floor, top: f.y + F.y1, nx: f.nx, nz: f.nz, yaw: yawFromDir(f.nx, f.nz), ux, uz,
    plane: new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(f.nx, 0, f.nz), new THREE.Vector3(centre.x, centre.y, centre.z)),
    corners: [P(F.s0, floor), P(F.s1, floor), P(F.s1, F.y1), P(F.s0, F.y1)],
    along: dx * d.nx + dz * d.nz, aside: dz * d.nx - dx * d.nz,
    kind: F.kind, swing: F.swing,
    leaves: F.leaves.map((L) => ({ hinge: P(L.side < 0 ? L.s0 : L.s1, floor), width: L.s1 - L.s0, ux: -ux * L.side, uz: -uz * L.side })),
    source: F.how, blocked: F.left, meshes: [...F.gone.keys()].map((s) => s.mesh),
    own: [...F.gone].filter(([s, g]) => s.own || g.size > triCount(s.g) * 0.5).map(([s]) => s.mesh),
  };
}

function known(door: Doorway, load: Load): Entry | undefined {
  const row = cache.get(load)?.get(door.exit ?? door);
  if (!row) return undefined;
  const m = moved.get(door)?.deref();
  if (m && row.includes(m)) return m;
  const key = keyOf(door), slot = slotOf(door) ?? 0;
  let best: Entry | undefined, bd = SAME;
  for (const e of row) {
    if (e.key === key) return e;
    const g = Math.min(Math.abs(e.slot - slot), ...(e.also ?? []).map((v) => Math.abs(v - slot)));
    if (g < bd) { bd = g; best = e; }
  }
  if (best) return best;
  for (const e of row) {
    const o = e.opening;
    if (!o || o.nx * door.nx + o.nz * door.nz < 0.95) continue;
    const dx = o.at.x - door.at.x, dz = o.at.z - door.at.z;
    if (Math.abs(dz * door.nx - dx * door.nz) < 0.3 && Math.abs(dx * door.nx + dz * door.nz) < 2) return e;
  }
  return undefined;
}

export function entryOf(door: Doorway, load: Load): Entry | null {
  if (!door?.at || !load?.group) return null;
  const had = known(door, load);
  if (had) return had;
  let by = cache.get(load);
  if (!by) cache.set(load, (by = new Map()));
  const id = door.exit ?? door;
  let row = by.get(id);
  if (!row) by.set(id, (row = []));
  const hint = hintOf(door);
  const twin = row.find((q) => Math.hypot(q.hint.x - hint.x, q.hint.z - hint.z) < 0.1);
  if (twin) { adopt(door, twin); (twin.also ??= []).push(slotOf(door) ?? 0); return twin; }
  const e: Entry = { key: keyOf(door), slot: slotOf(door) ?? 0, hint, door, steps: null, found: null, why: '', opening: null, rig: null, done: false };
  e.steps = work(e, load);
  row.push(e);
  return e;
}

export function finish(e: Entry) { if (e.steps) { e.pace?.hurry(); if (e.steps) atOnce(e.steps); } return e; }

export function openingOf(door: Doorway, load: Load): Opening | null {
  const e = entryOf(door, load);
  return e ? finish(e).opening : null;
}

export function prepareOpening(door: Doorway, load: Load): Promise<Opening | null> {
  const e = entryOf(door, load);
  if (!e) return Promise.resolve(null);
  if (e.done) return Promise.resolve(e.opening);
  if (!e.wait) {
    const steps = e.steps!;
    e.pace = new Pace();
    e.wait = e.pace.run((function* () { yield; while (!e.done && e.steps === steps) { steps.next(); yield; } })()).then(() => e.opening, () => null);
  }
  return e.wait;
}

takers.outer = (d) => { const q = d as Doorway, H = q.hero && q.exit ? hintOf(q) : null; return H && outerDoor(q, H, H.x, H.z); };

export function seatOf(e: Entry, ground?: (x: number, z: number, y: number) => number | undefined, free?: { inn: number[]; out: number[] }, lifted?: number): Seat | null {
  const o = e.opening;
  if (!o || !e.found) return null;
  const out = outerDoor(e.door, e.hint, o.at.x, o.at.z);
  return seatAt(e.door, e.found, out?.y !== undefined && out.height ? out.y + out.height : undefined, ground, free, lifted);
}

export function liftFloor(e: Entry): number {
  const F = e.found, y = F ? landingUnder(e.door, F) : NaN;
  return F && wantsLift(y - Math.min(F.y0, 0), F.y1 - Math.min(F.y0, 0)) ? y : NaN;
}
function* planOf(e: Entry, load: Load, y: number) {
  const F = e.found!, l = e.door.spec?.levels?.find((q) => q.level === e.door.exit?.at.level);
  return yield* lifting(load.group, F, y, l ? l.y + l.h - F.f.y : undefined, coveredAt(e.door.spec, e.door.exit?.id, load.group));
}
export function* raiseOf(e: Entry, load: Load): Steps<Raised | null> {
  const y = liftFloor(e);
  if (!(y === y)) return null;
  const { srcs, L } = yield* planOf(e, load, y);
  return L ? yield* raiseFrame(e.found!, srcs, L) : null;
}
takers.lift = function* (d, load) {
  const e = known(d as Doorway, load as Load);
  if (!e?.found) return undefined;
  const y = liftFloor(e);
  if (!(y === y)) return undefined;
  const L: Lift | null = (yield* planOf(e, load as Load, y)).L;
  return L ? e.found.f.y + L.head : undefined;
};

export function opennessOf(door: Doorway, load: Load): number { return door?.at && load ? known(door, load)?.rig?.k ?? 0 : 0; }

export interface Mismatch {
  side: 'interior' | 'exterior';
  at: V3;
  width: number; height: number;
  along: number; aside: number;
  opens: boolean;
  why: string;
}

const APART = 0.5;

export function mismatchOf(door: Doorway, load: Load): Mismatch | null {
  const e = entryOf(door, load);
  if (!e) return null;
  finish(e);
  const rel = (x: number, z: number) => { const dx = x - door.at.x, dz = z - door.at.z; return { along: dx * door.nx + dz * door.nz, aside: dz * door.nx - dx * door.nz }; };
  const o = e.opening, H = e.hint;
  if (o) {
    const q = rel(o.at.x, o.at.z);
    if (Math.abs(q.aside) > Math.max(APART, o.width / 2 - 0.3)) return { side: 'interior', at: o.at, width: o.width, height: o.height, ...q, opens: true, why: 'leaves stand aside of the threshold' };
  } else if (e.astray) {
    const A = e.astray, q = rel(A.x, A.z);
    if (Math.hypot(q.along, q.aside) > APART) return { side: 'interior', at: { x: A.x, y: A.y, z: A.z }, width: A.width, height: A.height, ...q, opens: false, why: `no leaf at the threshold; ${A.node} stands nearby` };
  }
  if (e.slot === 0 && H.id && !H.row) {
    const out = outerDoor(door, H, H.x, H.z, true);
    if (out) {
      const q = rel(out.x, out.z);
      if (Math.abs(q.aside) > APART || Math.abs(q.along) > 1.5) return { side: 'exterior', at: { x: out.x, y: out.y ?? door.at.y, z: out.z }, width: out.width ?? H.width, height: out.height ?? H.height, ...q, opens: false, why: 'the exterior declares this door elsewhere' };
    }
  }
  return null;
}

export function missOf(door: Doorway, load: Load): string { const e = entryOf(door, load); return e ? finish(e).why : 'no load'; }

export function forgetLeaves(load: Load) {
  const by = cache.get(load);
  if (!by) return;
  for (const e of [...by.values()].flat()) { e.gone = true; e.steps = null; e.rig?.dispose(); e.rig = null; }
  cache.delete(load);
}


let models: (() => Iterable<AssetEntry>) | null = null;
export const useModels = (f: (() => Iterable<AssetEntry>) | null) => { models = f; outer.clear(); };

interface Outer { x: number; y: number | undefined; z: number; width?: number; height?: number }
const outer = new Map<string, Outer | null>();

function outerDoor(door: Doorway, H: Hint, x: number, z: number, same = false): Outer | null {
  if (!models) return null;
  const k = `${H.id}|${x.toFixed(1)},${z.toFixed(1)}|${+same}`;
  const had = outer.get(k);
  if (had !== undefined) return had;
  let best: Outer | null = null, bd = same ? 10 : 2.5;
  for (const e of models()) {
    const h = obj(e?.extra?.hero), o = h.origin;
    if (!pts(o, 3) || !Array.isArray(h.doors) || Math.hypot(o[0] - x, o[2] - z) > 400) continue;
    for (const d of list(h.doors)) {
      const p = obj(d.portal), yaw = fin(p.yaw) ? p.yaw : fin(d.yaw) ? d.yaw : door.yaw, [fx, fz] = yawForward(yaw);
      let px: number, pz: number, py: number | undefined;
      if (pts(p.at, 3)) [px, py, pz] = p.at;
      else if (pts(d.at, 3) || pts(d.at, 2)) {
        const a = d.at as number[], ins = fin(p.inset) ? p.inset : 0;
        px = o[0] + a[0] - fx * ins; pz = o[2] + a[a.length - 1] - fz * ins; py = a.length === 3 ? o[1] + a[1] : undefined;
      } else continue;
      if (same && str(p.id) !== H.id) continue;
      const offs = (Array.isArray(p.offsets) ? p.offsets : []).filter(fin);
      for (const off of offs.length ? offs : [0]) {
        const qx = px + fz * off, qz = pz - fx * off, g = Math.hypot(qx - x, qz - z) - (H.id && str(p.id) === H.id ? 1 : 0);
        if (g < bd && fx * door.nx + fz * door.nz > 0.7) { bd = g; best = { x: qx, y: py, z: qz, width: fin(p.width) ? p.width : fin(d.width) ? d.width : undefined, height: fin(p.height) ? p.height : fin(d.height) ? d.height : undefined }; }
      }
    }
  }
  outer.set(k, best);
  return best;
}

function boxOf(x: number, z: number, nx: number, nz: number, s0: number, s1: number, y0: number, y1: number, a0: number, a1: number, declared: boolean): ClearBox {
  const ux = -nz, uz = nx, cs = (s0 + s1) / 2, ca = (a0 + a1) / 2;
  const center = { x: x + ux * cs + nx * ca, y: (y0 + y1) / 2, z: z + uz * cs + nz * ca };
  const half = { x: (s1 - s0) / 2, y: (y1 - y0) / 2, z: (a1 - a0) / 2 };
  const M = new THREE.Matrix4().set(ux * half.x, 0, nx * half.z, center.x, 0, half.y, 0, center.y, uz * half.x, 0, nz * half.z, center.z, 0, 0, 0, 1);
  const bounds = new THREE.Box3(new THREE.Vector3(-1, -1, -1), new THREE.Vector3(1, 1, 1)).applyMatrix4(M);
  return {
    center, half, nx, nz, ux, uz, yaw: yawFromDir(nx, nz), inverse: M.clone().invert(), bounds, declared,
    holds(px, py, pz) { const dx = px - center.x, dz = pz - center.z; return Math.abs(dx * ux + dz * uz) <= half.x && Math.abs(py - center.y) <= half.y && Math.abs(dx * nx + dz * nz) <= half.z; },
  };
}

const DEEP = 0.3;

export function clearBoxOf(door: Doorway, load?: Load | null, pad = 0.02): ClearBox | null {
  if (!door?.at) return null;
  const e = load ? entryOf(door, load) : null, o = e ? finish(e).opening : null, H = e?.hint ?? hintOf(door);
  const x = o ? o.at.x : H.x, z = o ? o.at.z : H.z, nx = o ? o.nx : H.nx, nz = o ? o.nz : H.nz;
  const w = o ? o.width : Math.min(H.width, 4), deep = Math.max(DEEP, (o?.reach ?? 0) + 0.05);
  let s0 = -w / 2, s1 = w / 2, a0 = -deep, a1 = deep, y0 = o ? o.floor : H.y, y1 = o ? o.top : H.y + H.height;
  const out = outerDoor(door, H, x, z);
  const take = (px: number, pz: number, py: number | undefined, ow: number | undefined, oh: number | undefined) => {
    const dx = px - x, dz = pz - z, a = dx * nx + dz * nz, s = dz * nx - dx * nz;
    if (Math.abs(a) > 3 || Math.abs(s) > 2.5) return;
    const hw = (ow && ow > 0.5 ? Math.min(ow, w + 1) : w) / 2;
    s0 = Math.min(s0, s - hw); s1 = Math.max(s1, s + hw); a0 = Math.min(a0, a - DEEP); a1 = Math.max(a1, a + DEEP);
    if (py !== undefined && Math.abs(py - y0) < 1) { y1 = Math.max(y1, py + Math.min(oh ?? 0, 4)); y0 = Math.min(y0, py); }
    else if (oh) y1 = Math.max(y1, y0 + Math.min(oh, 4));
  };
  if (out) take(out.x, out.z, out.y, out.width, out.height);
  else if (door.door?.at) {
    const a = (door.door.at[0] - x) * nx + (door.door.at[1] - z) * nz;
    if (Math.abs(a) < 1) take(door.door.at[0], door.door.at[1], doorY(door.door), door.door.width, door.door.height);
  }
  return boxOf(x, z, nx, nz, s0 - pad, s1 + pad, y0 - pad, y1 + pad, a0 - pad, a1 + pad, !!out);
}
export const clearingOf = clearBoxOf;

export const declaredAt = (e: Entry) => (e.opening ? outerDoor(e.door, e.hint, e.opening.at.x, e.opening.at.z) : null);
