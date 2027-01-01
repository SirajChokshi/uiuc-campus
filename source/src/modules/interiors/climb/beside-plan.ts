import type { Entrance, Polygon, XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import type { InteriorFloor, InteriorLayout, InteriorRoom } from '../api.ts';
import { edgeDist, inPoly, inRect, rectOf, type Frame2, type Rect } from '../geom.ts';
import type { Door, Entry, PRoom, Plan } from '../plan.ts';
import { inner, noteLanding, notedLanding } from './beside-landing.ts';
import { coredOf } from './staircore-plan.ts';

export interface Fitted {
  outlines?: Polygon[];
  over?: { at: XZ; rooms: string[] }[];
  onward?: string[];
  held: Polygon[];
  authored?: Polygon[];
  starts: XZ[];
  exits: XZ[];
  landings: XZ[];
  arrivals?: { id?: string; from: XZ; to: XZ; named: boolean; exact?: boolean;   rehoused?: boolean }[];
  promised?: string[];
  spared?: XZ[];
  home?: 'up' | 'down';
  lifts?: { from: XZ; to: XZ }[];
  shell?: Polygon;
  lone?: boolean;
  windows?: XZ[];
}
type Marked = InteriorFloor & { beside?: Fitted };

export const fittedOf = (f: InteriorFloor | undefined): Fitted | undefined => (f as Marked | undefined)?.beside;
export const markFitted = (f: InteriorFloor, m: Fitted | undefined) => { if (m) (f as Marked).beside = m; else delete (f as Marked).beside; };

export const liftOn = (f: InteriorFloor | undefined, at: XZ): XZ => fittedOf(f)?.lifts?.find((q) => Math.hypot(q.from[0] - at[0], q.from[1] - at[1]) < 2.5)?.to ?? at;
export const shaftOf = (f: InteriorFloor | undefined, at: XZ): XZ => fittedOf(f)?.lifts?.find((q) => Math.hypot(q.to[0] - at[0], q.to[1] - at[1]) < 1)?.from ?? at;
export const lateLifts = new WeakSet<object>();
export const isLateLift = (f: InteriorFloor, k: { kind: string; at: XZ }) => lateLifts.has(k) || (k.kind === 'elevator' && liftOn(f, k.at) !== k.at);
const overLater = new WeakMap<InteriorFloor, XZ[]>();
export const keepOver = (f: InteriorFloor, at: XZ[] | null) => { if (at?.length) overLater.set(f, at); else overLater.delete(f); };
export const overKept = (f: InteriorFloor, at: XZ) => !!overLater.get(f)?.some((q) => Math.hypot(q[0] - at[0], q[1] - at[1]) < 2.5);
export const overBeside = (f: InteriorFloor, at: XZ) => !!fittedOf(f)?.over?.some((q) => Math.hypot(q.at[0] - at[0], q.at[1] - at[1]) < 2.5);
export const sparedBeside = (f: InteriorFloor, at: XZ) => !!fittedOf(f)?.spared?.some((q) => Math.hypot(q[0] - at[0], q[1] - at[1]) < 2.5);

export function cameBeside(p: Plan, at: XZ, from: Entrance | null | undefined, left: number): Entrance | undefined {
  if (!from?.at || !fittedOf(p.floor)) return undefined;
  return gap(at, from.at) < left ? from : undefined;
}

const boxes = new WeakMap<object, Rect[]>();
export const isHeld = (m: Fitted, x: number, z: number, pad = 0) => within(m, m.held, x, z, pad);
const within = (key: object, list: Polygon[], x: number, z: number, pad: number) => {
  let B = boxes.get(key);
  if (!B) boxes.set(key, (B = list.map((p) => rectOf(p[0]))));
  for (let i = 0; i < B.length; i++) if (inRect(B[i], x, z, pad) && (inPoly(list[i], x, z) || (pad > 0 && edgeDist(list[i], x, z) < pad))) return true;
  return false;
};

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const cutOf = (d: Door) => {
  const t = (d.at[0] - d.wall.a[0]) * d.wall.dx + (d.at[1] - d.wall.a[1]) * d.wall.dz;
  return d.wall.cuts.find((c) => c.kind === d.kind && t >= c.t0 - 0.01 && t <= c.t1 + 0.01);
};
const uncut = (d: Door) => { const c = cutOf(d); if (c) d.wall.cuts = d.wall.cuts.filter((q) => q !== c); };

function facesHeld(p: Plan, m: Fitted, at: XZ, n: XZ, w: number, rooms?: Polygon[]) {
  for (const s of [-0.4, 0, 0.4]) for (const t of [0.6, 1.5, 3, 4.5]) {
    const [x, z] = p.frame.toWorld(at[0] - n[0] * t + n[1] * w * s, at[1] - n[1] * t - n[0] * w * s);
    if (isHeld(m, x, z) || (rooms && within(rooms, rooms, x, z, 0))) return true;
  }
  return false;
}
const blind = (p: Plan, m: Fitted, d: Door) => d.b < 0 && facesHeld(p, m, d.at, d.n, d.w);

function unglaze(p: Plan, shut: Set<Door>) {
  if (!shut.size) return;
  for (const d of shut) uncut(d);
  p.windows = p.windows.filter((d) => !shut.has(d));
  for (const r of p.rooms) if (r.windows.length) r.windows = r.windows.filter((d) => !shut.has(d));
}

const voidsOf = (p: Plan) => p.floor.rooms.filter((r) => r?.kind === 'void' && r.polygon?.[0]?.length > 2).map((r) => r.polygon);
const intoVoid = (p: Plan, voids: Polygon[], at: XZ, n: XZ) => voids.length > 0 && [1.5, 4].some((t) => { const [x, z] = p.frame.toWorld(at[0] - n[0] * t, at[1] - n[1] * t); return voids.some((v) => inPoly(v, x, z)); });
const inward = (p: Plan, m: Fitted, voids: Polygon[], d: Door) => {
  if (d.b >= 0) return false;
  const w = p.frame.toWorld(d.at[0], d.at[1]);
  return (!!m.windows && !m.windows.some((q) => gap(q, w) < 2.5)) || intoVoid(p, voids, d.at, d.n);
};

function innerWall(p: Plan, m: Fitted, voids: Polygon[], at: XZ, n: XZ, w: number) {
  if (facesHeld(p, m, at, n, w, m.authored) || intoVoid(p, voids, at, n)) return true;
  const shell = m.shell;
  if (!shell || !m.windows?.length) return false;
  const here = p.frame.toWorld(at[0], at[1]);
  return !m.windows.some((q) => gap(q, here) < 2.5) && [3, 6].every((t) => inPoly(shell, ...p.frame.toWorld(at[0] - n[0] * t, at[1] - n[1] * t)));
}

export function shutView(p: Plan, at: XZ, n: XZ, w: number) {
  const m = fittedOf(p.floor);
  return !!m?.windows && innerWall(p, m, voidsOf(p), at, n, w);
}

export function reshutBeside(p: Plan) {
  const m = fittedOf(p.floor);
  if (!m?.windows) return;
  try {
    const voids = voidsOf(p);
    unglaze(p, new Set([...p.windows, ...p.rooms.flatMap((r) => r.windows)].filter((d) => d.b < 0 && innerWall(p, m, voids, d.at, d.n, d.w))));
  } catch (err) { console.warn('[interiors] could not close windows beside an authored interior', err); }
}

export function shutBeside(p: Plan) {
  const m = fittedOf(p.floor);
  if (!m) return;
  try {
    const W = (x: number, z: number) => p.frame.toWorld(x, z);
    const voids = voidsOf(p);
    unglaze(p, new Set(p.windows.filter((d) => blind(p, m, d) || inward(p, m, voids, d))));
    const stray = new Set(p.doors.filter((d) => d.kind === 'exit' && (blind(p, m, d) || !m.exits.some((e) => gap(e, W(d.at[0], d.at[1])) < 6))));
    if (stray.size) {
      for (const d of stray) { uncut(d); p.rooms[d.a].doors = p.rooms[d.a].doors.filter((q) => q !== d); }
      p.doors = p.doors.filter((d) => !stray.has(d));
    }
  } catch (err) { console.warn('[interiors] could not close walls beside an authored interior', err); }
}

export function reachBeside(p: Plan, join: () => void): boolean {
  const m = fittedOf(p.floor);
  if (!m?.starts.length) return false;
  try {
    const starts: number[] = [];
    for (const s of m.starts) {
      const [x, z] = p.frame.toLocal(s[0], s[1]), r = p.roomAt(x, z);
      const k = r >= 0 ? p.nearest(x, z, 8, (q) => p.free(q) && p.cellRoom[q] === r) : -1;
      if (k >= 0) starts.push(k);
    }
    if (!starts.length) return false;
    p.root = starts[0]; p.wings = [];
    p.reach = p.flood([p.root]);
    for (const k of starts.slice(1)) {
      if (p.reach[k]) continue;
      p.wings.push(k);
      const part = p.flood([k]);
      for (let q = 0; q < part.length; q++) if (part[q]) p.reach[q] = 1;
    }
    if (m.home) (p as unknown as { home: 'up' | 'down' | null }).home = m.home;
    join();
    return true;
  } catch (err) { console.warn('[interiors] could not open the parts beside an authored interior', err); return false; }
}

const waiting = new WeakMap<InteriorFloor, (frame?: Frame2) => void>();
export const fitLater = (f: InteriorFloor, fit: ((frame?: Frame2) => void) | null) => { if (fit) waiting.set(f, fit); else waiting.delete(f); };
const stacks = new WeakMap<InteriorFloor, { run: (() => void) | null }>();
export function stackLater(L: InteriorLayout, run: () => void) {
  const s = { run };
  for (const f of L.floors) stacks.set(f, s);
}
export const stackWaits = (f: InteriorFloor | undefined) => !!f && !!stacks.get(f)?.run;
export const inStack = (f: InteriorFloor | undefined) => !!f && stacks.has(f);
export function fitAlone(f: InteriorFloor | undefined, frame?: Frame2) {
  const fit = f && waiting.get(f);
  if (!fit) return;
  waiting.delete(f!);
  try { before(f!); fit(frame); fitted(f!); } catch (err) { console.warn('[interiors] could not fit a floor around an authored interior', err); }
}
let fitted: (f: InteriorFloor) => void = () => {}, before = fitted;
const lifts = new WeakMap<InteriorFloor, XZ[]>();
export const keepLiftsOn = (f: InteriorFloor, at: XZ[]) => { lifts.set(f, at); };
export const liftsKept = (f: InteriorFloor) => lifts.get(f);
const owned = new WeakMap<InteriorFloor, XZ[]>();
export const ownLiftsOn = (f: InteriorFloor, at: XZ[]) => { owned.set(f, at); };
export const liftsOwned = (f: InteriorFloor) => owned.get(f);
export const aroundFit = (g: (f: InteriorFloor) => void, b = g) => { fitted = g; before = b; };
export function fitNow(f: InteriorFloor | undefined, frame?: Frame2) {
  const s = f && stacks.get(f), run = s?.run;
  if (s && run) {
    s.run = null;
    try { run(); } catch (err) { console.warn('[interiors] could not fit the floors around an authored interior', err); }
  }
  fitAlone(f, frame);
}

const trials = new WeakMap<InteriorFloor, (p: Plan) => boolean>();
export const trialWaits = (f: InteriorFloor) => trials.has(f);
export const tryLater = (f: InteriorFloor, t: (p: Plan) => boolean) => { trials.set(f, t); };
export function failsBeside(p: Plan) {
  const t = trials.get(p.floor);
  if (!t) return false;
  trials.delete(p.floor);
  try { return t(p); } catch (err) { console.warn('[interiors] could not check the floor beside an authored interior', err); return false; }
}

const entries = new WeakMap<InteriorFloor, { list: Entry[]; done: WeakMap<Entrance[], Entry[]> }>();
export function keepEntries(L: InteriorLayout, list: Entry[] | null) {
  const K = list && { list: list.map((q) => ({ ...q, doors: q.doors.slice() })), done: new WeakMap<Entrance[], Entry[]>() };
  for (const f of L.floors) if (K) entries.set(f, K); else entries.delete(f);
}
export function keptEntries(L: InteriorLayout, doors: Entrance[]): Entry[] | undefined {
  const K = L.floors[0] && entries.get(L.floors[0]);
  if (!K) return undefined;
  let out = K.done.get(doors);
  if (!out) {
    out = K.list.filter((q) => L.floors.includes(q.floor)).map((q) => ({ ...q, doors: q.doors.flatMap((e) => doors.find((d) => d === e) ?? doors.find((d) => gap(d.at, e.at) < 0.05) ?? []) })).filter((q) => q.doors.length);
    K.done.set(doors, out);
  }
  return out;
}

export const keptFor = (f: InteriorFloor) => entries.get(f)?.list;

export function landBeside(p: Plan, at: XZ, cost: (r: PRoom) => number, id?: string, byPlace = false): XZ | null {
  const s = notedLanding(p, id, at, byPlace) ?? chooseLanding(p, at, cost, id, byPlace);
  if (s) landed.set(p, s);
  return s;
}
export const arrivalOf = (f: InteriorFloor, id: string) => fittedOf(f)?.arrivals?.find((q) => q.id === id);
function chooseLanding(p: Plan, at: XZ, cost: (r: PRoom) => number, id?: string, byPlace = false): XZ | null {
  const m = fittedOf(p.floor);
  if (!m?.arrivals?.length) return null;
  try {
    const w = p.frame.toWorld(at[0], at[1]), a = (id ? arrivalOf(p.floor, id) : undefined) ?? m.arrivals.find((q) => (!id || !q.id) && gap(q.from, w) < 0.05);
    if (!a) return null;
    const [x, z] = p.frame.toLocal(a.to[0], a.to[1]), k = p.nearest(x, z, 4, (q) => p.free(q) && !!p.reach[q]);
    if (k < 0) return null;
    const part = p.wings.length ? p.flood([k]) : p.reach, own = p.cellRoom[k];
    const ok = (q: number) => !!part[q] && p.free(q) && p.roomy(q, 0.4);
    if (a.rehoused) { const c = p.nearest(x, z, 4, (q) => ok(q) && p.cellRoom[q] === own); return c >= 0 ? p.pt(c) : p.pt(k); }
    const shut = p.rooms.map((r) => inner(p, r)), hall = (q: number) => ok(q) && cost(p.rooms[p.cellRoom[q]]) === 0;
    if (byPlace && cost(p.rooms[own]) < Infinity) {
      const h = shut[own] ? p.nearest(x, z, 12, hall) : -1;
      if (h >= 0) return p.pt(h);
      const c = p.nearest(x, z, 3, (q) => p.cellRoom[q] === own && ok(q));
      return c >= 0 ? p.pt(c) : p.pt(k);
    }
    if (a.named && cost(p.rooms[own]) < Infinity) { const c = p.nearest(x, z, 6, (q) => p.cellRoom[q] === own && ok(q)); if (c >= 0) return p.pt(c); }
    let best: XZ | null = null, bs = Infinity;
    const n0 = p.nearest(at[0], at[1], Math.min(60, gap(at, [x, z]) + 12), (q) => ok(q) && cost(p.rooms[p.cellRoom[q]]) < Infinity);
    if (n0 < 0) return null;
    const near = p.pt(n0);
    if (shut[p.cellRoom[n0]]) { const h = p.nearest(near[0], near[1], 12, hall); if (h >= 0) return p.pt(h); }
    const open = p.nearest(near[0], near[1], 12, (q) => ok(q) && !shut[p.cellRoom[q]] && cost(p.rooms[p.cellRoom[q]]) < Infinity && cost(p.rooms[p.cellRoom[q]]) !== 0) >= 0;
    for (const [want, most] of [[true, 25], [false, 12]] as const) {
      const c = p.nearest(near[0], near[1], most, (q) => ok(q) && cost(p.rooms[p.cellRoom[q]]) < Infinity && (cost(p.rooms[p.cellRoom[q]]) === 0) === want && (!open || !shut[p.cellRoom[q]]));
      if (c < 0) continue;
      const s = p.pt(c), v = gap(s, near) + cost(p.rooms[p.cellRoom[c]]);
      if (v < bs) { bs = v; best = s; }
    }
    return best;
  } catch (err) { console.warn('[interiors] could not place an arrival beside an authored interior', err); return null; }
}

export function keepLandings(p: Plan, keep: XZ[]) {
  const m = fittedOf(p.floor);
  if (!m) return;
  for (const s of m.landings) keep.push(p.frame.toLocal(s[0], s[1]));
  for (const a of (m.arrivals ?? []).filter((q) => !q.exact)) for (const byPlace of [false, true]) {
    const from = p.frame.toLocal(a.from[0], a.from[1]), s = p.landingNear(from, a.id, byPlace);
    if (!s) continue;
    noteLanding(p, a.id, from, byPlace, s);
    if (!byPlace && !keep.some((q) => gap(q, s) < 3)) keep.push(s);
  }
  for (const d of coredOf(p.floor)?.doors ?? []) for (const a of [0.5, 1.5]) keep.push(p.frame.toLocal(d.at[0] + d.n[0] * a, d.at[1] + d.n[1] * a));
}

const landed = new WeakMap<Plan, XZ>();
export function faceBeside<T extends { at: XZ; yaw: number }>(p: Plan, s: T): T {
  const to = landed.get(p);
  if (!to) return s;
  landed.delete(p);
  try {
    const at = p.frame.toLocal(s.at[0], s.at[1]);
    if (gap(at, to) > 0.5) return s;
    const view = (yaw: number) => {
      const [fx, fz] = yawForward(yaw - p.frame.angle);
      let d = 0.2;
      for (; d < 16; d += 0.2) { const k = p.grid.idx(at[0] + fx * d, at[1] + fz * d); if (k < 0 || p.cellRoom[k] < 0 || p.block[k] === 1) break; }
      return d;
    };
    if (view(s.yaw) >= 3) return s;
    let yaw = s.yaw, best = view(s.yaw);
    for (let i = 1; i < 16; i++) {
      const a = s.yaw + (i * Math.PI) / 8, v = view(a) - 1.5 * (1 - Math.cos(a - s.yaw));
      if (v > best) { best = v; yaw = a; }
    }
    return yaw === s.yaw ? s : { ...s, yaw };
  } catch (err) { console.warn('[interiors] could not turn an arrival beside an authored interior', err); return s; }
}

export const beforeFit: { see?: (L: InteriorLayout) => void; cut?: (f: InteriorFloor, parts: InteriorRoom[][]) => void } = {};
