import * as THREE from 'three/webgpu';
import type { Polygon, XZ } from '../../../core/data.ts';
import { GROUP, RAPIER, type Physics } from '../../../core/physics.ts';
import { RAIL_GUARD } from '../../../core/rail-guard.ts';
import type { Ctx } from '../../../core/types.ts';
import { carving, prisms } from '../carve.ts';
import { clearGround } from '../clearing.ts';
import { around, type Solids } from '../fix/cores-climb.ts';
import type { Held } from '../fix/cores-climb-live.ts';
import { itemRect, stamp, type Item, type Npc } from '../furnish.ts';
import { inRect, overlaps, rectOf, rPoly, type Rect } from '../geom.ts';
import { Mesher, type Mat } from '../mesher.ts';
import { Partition } from '../partition.ts';
import type { PLink, PRoom, Plan } from '../plan.ts';
import { drawBeyond, drawLining, drawStair, solidStair } from './genstair-draw.ts';
import { rimsOn } from './genstair-rim.ts';
import { lidHead } from './genstair-lid.ts';
import { blockStairs, endOf, runsIn, runsOn, runTo, type Run } from './genstair-plan.ts';
import { crossing, gateOf, legY } from './genstair-shape.ts';
import { clipHoles, flattenLid } from './walkstair-draw.ts';
import { lidOn } from './walkstair-lid.ts';
import { cutWells } from './walkstair-plan.ts';

type Solid = (x: number, y0: number, z: number, w: number, h: number, d: number, yaw: number, grp?: number, kind?: string) => void;
type World = Pick<Physics, 'addStatic' | 'addTrimesh' | 'remove'>;
interface Finish { wall: Mat; wc: number; rc: number }

export interface End { run: Run; stair: THREE.Group; beyond: THREE.Group; cols: RAPIER.Collider[]; gate: RAPIER.Collider[]; open: boolean; twin: boolean }
interface Part { c: RAPIER.Collider; lo: number; hi: number; box: Rect; stair: boolean; slab: boolean; thin?: RAPIER.Collider }
export interface BuiltStairs { ends: End[]; parts: Part[]; y: number; top: number }
interface Noted { parts: Part[]; side: 'above' | 'below' | 'over' | null; line: number; off: boolean; clear: Clear[]; lid: number; built?: BuiltStairs; cols?: RAPIER.Collider[] }
export interface Clear { box: Rect; lo: number; hi: number }

const built = new WeakMap<Plan, BuiltStairs>();
export const stairsOf = (p: Plan) => built.get(p);
let laying: { n: Noted | null } | null = null;
function forget(p: Plan, n: Noted) {
  if (n.built && built.get(p) === n.built) built.delete(p);
  if (noted.get(p) === n) noted.delete(p);
  n.built = n.cols = undefined;
}

const real = (c: RAPIER.Collider) => ((c as unknown as { real?: RAPIER.Collider }).real ?? c) as RAPIER.Collider;
export function enable(c: RAPIER.Collider, on: boolean) {
  const h = c as unknown as { desc?: RAPIER.ColliderDesc }, k = real(c);
  if (h.desc) h.desc.enabled = on;
  if (typeof k.setEnabled === 'function' && k.isValid?.() !== false && k.isEnabled() !== on) k.setEnabled(on);
}

export function noteSolids(p: Plan, y: number, world: World): World {
  if (!runsOn(p).length) return world;
  const n: Noted = { parts: [], side: null, line: 0, off: false, clear: [], lid: Infinity }, of = new Map<RAPIER.Collider, Part>();
  noted.set(p, n);
  const add: World['addStatic'] = (d, t, g) => {
    if (laying) laying.n ??= n;
    const c = world.addStatic(d, t, g), s = d.shape as unknown as { halfExtents?: { x: number; y: number; z: number }; vertices?: ArrayLike<number>; radius?: number; halfHeight?: number };
    const at = d.translation;
    let part: Part;
    if (s.halfExtents) {
      const e = s.halfExtents, slab = t?.kind === 'interior_floor' && e.y > 0.08 && Math.abs(at.y + e.y - y) < 0.01;
      const a = 2 * Math.atan2(d.rotation.y, d.rotation.w), x = e.x * Math.abs(Math.cos(a)) + e.z * Math.abs(Math.sin(a)), z = e.x * Math.abs(Math.sin(a)) + e.z * Math.abs(Math.cos(a));
      part = { c, lo: at.y - e.y, hi: at.y + e.y, box: { x0: at.x - x, z0: at.z - z, x1: at.x + x, z1: at.z + z }, stair: false, slab };
      if (slab) {
        part.thin = world.addStatic(RAPIER.ColliderDesc.cuboid(e.x, 0.08, e.z).setTranslation(at.x, at.y + e.y - 0.08, at.z).setRotation(d.rotation), t, g);
        enable(part.thin, false);
        n.cols?.push(part.thin);
      }
    } else if (s.vertices?.length) {
      let lo = Infinity, hi = -Infinity;
      const box = { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity };
      for (let i = 0; i < s.vertices.length; i += 3) {
        lo = Math.min(lo, s.vertices[i + 1]); hi = Math.max(hi, s.vertices[i + 1]);
        box.x0 = Math.min(box.x0, s.vertices[i] + at.x); box.x1 = Math.max(box.x1, s.vertices[i] + at.x);
        box.z0 = Math.min(box.z0, s.vertices[i + 2] + at.z); box.z1 = Math.max(box.z1, s.vertices[i + 2] + at.z);
      }
      part = { c, lo: lo + at.y, hi: hi + at.y, box, stair: false, slab: false };
    } else {
      const e = (s.radius ?? 0) + (s.halfHeight ?? 0);
      part = { c, lo: at.y - e, hi: at.y + e, box: { x0: at.x - e, z0: at.z - e, x1: at.x + e, z1: at.z + e }, stair: false, slab: false };
    }
    n.parts.push(part);
    of.set(c, part);
    if (n.off) enable(c, false); else if (n.side) keepPart(part, n.side, n.line, n.clear, n.lid);
    return c;
  };
  const remove = (c: RAPIER.Collider) => {
    const q = of.get(c);
    if (q) { of.delete(c); n.parts.splice(n.parts.indexOf(q), 1); if (q.thin) world.remove(q.thin); }
    world.remove(c);
  };
  return { addStatic: add, addTrimesh: (v, i, t, g) => add(RAPIER.ColliderDesc.trimesh(v, i), t, g), remove };
}
const noted = new WeakMap<Plan, Noted>();

const holesIn = (p: Plan, room: number, roof: boolean) => runsIn(p, room).filter((r) => r.up === roof).flatMap((r) => r.holes);
export const stairHoles = (p: Plan, roof: boolean, room?: number) => (room === undefined ? runsOn(p).filter((r) => r.up === roof).flatMap((r) => r.holes) : holesIn(p, room, roof));

function cutHoles(poly: Polygon, holes: readonly Rect[]): Polygon[] {
  if (!holes.length) return [poly];
  const xs = holes.flatMap((h) => [h.x0, h.x1]), zs = holes.flatMap((h) => [h.z0, h.z1]), Q = new Partition(poly, xs, zs);
  const label = Q.pieces.map((q) => (holes.some((h) => inRect(h, q.cx, q.cz)) ? -1 : 0));
  return label.includes(-1) ? Q.merge(label).get(0) ?? [] : [poly];
}

export const walkedIn = (p: Plan, r: PRoom) => runsIn(p, r.i).length > 0;

export const openedFor = (p: Plan, r: PRoom, poly: Polygon, roof: boolean): Polygon[] => cutWells(p, poly, roof).flatMap((q) => cutHoles(q, holesIn(p, r.i, roof)));

export function lightsOffStairs(p: Plan, r: PRoom, pts: XZ[]): XZ[] {
  const holes = holesIn(p, r.i, true);
  if (!holes.length) return pts;
  const keep = pts.filter(([x, z]) => !holes.some((h) => inRect(h, x, z, 0.65)));
  return keep.length ? keep : [endOf(runsIn(p, r.i).find((q) => q.up)!)];
}

export const blocksStair = (p: Plan, a: XZ, b: XZ) => runsOn(p).some((r) => [0.25, 0.5, 0.75, 1].some((t) => {
  const x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t;
  return Math.hypot(x - endOf(r)[0], z - endOf(r)[1]) < 0.5 || (r.up ? r.solid : r.holes).some((q) => inRect(q, x, z, 0.1));
}));
export const solidOnStair = (p: Plan, x: number, z: number) => runsOn(p).some((r) => Math.hypot(x - endOf(r)[0], z - endOf(r)[1]) < 0.4 || (r.up ? r.solid : r.holes).some((q) => inRect(q, x, z, 0.05)));

const near = (p: Plan, b: Rect) => runsOn(p).some((r) => {
  const e = endOf(r);
  return overlaps(b, { x0: e[0] - 0.5, z0: e[1] - 0.5, x1: e[0] + 0.5, z1: e[1] + 0.5 }) || (r.up ? r.solid : r.holes).some((q) => overlaps(b, q));
});

export function clearStairs(p: Plan, npcs?: Npc[]) {
  if (!runsOn(p).length) return false;
  blockStairs(p);
  if (npcs) { const k = npcs.filter((n) => !solidOnStair(p, n.x, n.z)); npcs.splice(0, npcs.length, ...k); }
  const left = p.items.filter((it) => !near(p, itemRect(it)));
  if (left.length === p.items.length) return false;
  p.items = left;
  for (let k = 0; k < p.block.length; k++) if (p.block[k] === 2) p.block[k] = 0;
  stamp(p);
  p.reach = p.flood(p.starts());
  return true;
}
export const trimOffStairs = (p: Plan, list: Item[]) => (runsOn(p).length ? list.filter((it) => !near(p, itemRect(it))) : list);

type Climbs = { slab(solid: Solid, all: Rect, y0: number, h: number, roof: boolean): void; unders(r: PRoom): Polygon[]; end(): void; ups: Rect[] };

export function stairSlabs<T extends Climbs>(ctx: Ctx, p: Plan, y: number, held: Held | undefined, climbs: T): T {
  if (!runsOn(p).length) return climbs;
  const wider = (q: Rect): Rect => ({ x0: q.x0 - 0.04, z0: q.z0 - 0.04, x1: q.x1 + 0.04, z1: q.z1 + 0.04 });
  const fr = p.frame, low = stairHoles(p, false).map(wider), high = stairHoles(p, true).map(wider);
  const down = runsOn(p).filter((r) => !r.up);
  const carve = carving(down.flatMap((r) => prisms(fr.polyToWorld(rPoly(r.s.box)), y - r.s.rise - 0.5, y + 0.5, 0.05)));
  const end = !carve ? () => {} : held ? held.whileOn(() => clearGround(ctx, carve)) : clearGround(ctx, carve);
  const open = (put: Solid, roof: boolean): Solid => {
    const holes = roof ? high : low;
    if (!holes.length) return put;
    return (x, y0, z, w, h, d, yaw, grp, kind) => {
      const all = { x0: x - w / 2, z0: z - d / 2, x1: x + w / 2, z1: z + d / 2 };
      const hit = holes.filter((q) => overlaps(q, all)).map((q) => ({ x0: Math.max(q.x0, all.x0), z0: Math.max(q.z0, all.z0), x1: Math.min(q.x1, all.x1), z1: Math.min(q.z1, all.z1) }));
      if (!hit.length || yaw) { put(x, y0, z, w, h, d, yaw, grp, kind); return; }
      for (const q of around(all, hit)) if (Math.min(q.x1 - q.x0, q.z1 - q.z0) > 0.03) put((q.x0 + q.x1) / 2, y0, (q.z0 + q.z1) / 2, q.x1 - q.x0, h, q.z1 - q.z0, 0, grp, kind);
    };
  };
  const slab = climbs.slab.bind(climbs), done = climbs.end.bind(climbs);
  const own: { n: Noted | null } = { n: null };
  climbs.slab = (put, all, y0, h, roof) => {
    const was = laying;
    laying = own;
    try { slab(open(put, roof), all, y0, h, roof); } finally { laying = was; }
  };
  const unders = climbs.unders.bind(climbs);
  climbs.unders = (r) => unders(r).flatMap((q) => cutHoles(q, holesIn(p, r.i, true)));
  climbs.ups.push(...high);
  climbs.end = () => { if (own.n) forget(p, own.n); own.n = null; done(); end(); };
  return climbs;
}

export function buildStairs(p: Plan, y: number, top: number, M: Mesher, fin: readonly Finish[], group: THREE.Group, meshes: (m: Mesher, g: THREE.Group) => void, world: World, id: string, cols: RAPIER.Collider[]) {
  const runs = runsOn(p);
  if (!runs.length) return;
  const { rimEdges, drawRim, solidRim } = rimsOn(p, runs);
  const fr = p.frame, n = noted.get(p), parts = n?.parts ?? [], ends: End[] = [];
  const low = stairHoles(p, false), high = stairHoles(p, true);
  M.place();
  for (const b of M.bufs.values()) {
    if (low.length) clipHoles(b, low, -0.6, 1.6);
    if (high.length) for (const r of runs) if (r.up) clipHoles(b, r.holes, p.rooms[r.room].h - 0.8, top + 0.8);
  }
  const drawn = new Map([...M.bufs.values()].map((b) => [b, b.pos.length]));
  for (const run of runs) {
    const r = p.rooms[run.room], f = fin[r.i], mine: RAPIER.Collider[] = [], gate: RAPIER.Collider[] = [], before = parts.length;
    const solids = (list: RAPIER.Collider[]): Solids => ({
      box: (x, y0, z, w, h, d, yaw) => {
        const [a, b] = fr.toWorld(x, z), q = (yaw + fr.angle) / 2;
        list.push(world.addStatic(RAPIER.ColliderDesc.cuboid(Math.max(w, 0.02) / 2, Math.max(h, 0.02) / 2, Math.max(d, 0.02) / 2).setTranslation(a, y + y0 + h / 2, b).setRotation({ x: 0, y: Math.sin(q), z: 0, w: Math.cos(q) }), { kind: 'interior_floor', ref: id }, GROUP.static));
      },
      guard: (x, y0, z, w, h, d, yaw) => {
        const [a, b] = fr.toWorld(x, z), q = (yaw + fr.angle) / 2;
        let top = y0 + h;
        for (const o of runs) if (o !== run) for (const l of o.s.legs) {
          if (x < l.r.x0 - 0.3 || x > l.r.x1 + 0.3 || z < l.r.z0 - 0.3 || z > l.r.z1 + 0.3) continue;
          const v = (o.up ? 0 : -o.s.rise) + legY(l, Math.min(l.r.x1, Math.max(l.r.x0, x)), Math.min(l.r.z1, Math.max(l.r.z0, z)));
          if (v > y0 - 0.6) top = Math.min(top, v - 0.35);
        }
        if (top < y0 + 0.05) return;
        list.push(world.addStatic(RAPIER.ColliderDesc.cuboid(Math.max(w, 0.02) / 2, (top - y0) / 2, Math.max(d, 0.02) / 2).setTranslation(a, y + (y0 + top) / 2, b).setRotation({ x: 0, y: Math.sin(q), z: 0, w: Math.cos(q) }), { kind: RAIL_GUARD, ref: id }, GROUP.static));
      },
      wedge: (pts) => {
        const hull = RAPIER.ColliderDesc.convexHull(new Float32Array(pts.flatMap(([x, h, z]) => { const [a, b] = fr.toWorld(x, z); return [a, y + h, b]; })));
        if (hull) list.push(world.addStatic(hull, { kind: 'interior_floor', ref: id }, GROUP.static));
      },
    });
    const S = solids(mine), G = solids(gate), base = run.up ? 0 : -run.s.rise, lid = run.j.lid;
    const A = new Mesher(), B = new Mesher(), stair = new THREE.Group(), beyond = new THREE.Group();
    const stacked = runs.some((o) => o !== run && o.up !== run.up && o.room === run.room && overlaps(o.s.box, run.s.box));
    drawStair(A, run.s, base, run.up && !stacked);
    drawLining(A, run.holes, base + Math.min(lid, run.up ? r.h : lid), base + run.s.rise, f.wall, f.wc);
    solidStair(run.s, base, run.up && !stacked, S);
    drawBeyond(B, run.s, run.holes, base, Math.min(lid, r.h), run.up, f.wall, f.wc, f.rc, run.j.top);
    if (!run.up) {
      const over = runs.filter((o) => o.up && o.room === run.room), keep = over.flatMap((o) => o.solid), rim = rimEdges(run.s, run.holes, r, keep, over.map((o) => o.s.foot));
      drawRim(M, rim);
      solidRim(rim, solids(cols));
      if (lidOn(p.floor)) flattenLid(p, M, high, drawn);
    }
    const head = base + run.s.rise + (run.up ? run.j.top : lidHead(p, r));
    for (const m of [A, B]) for (const b of m.bufs.values()) for (let i = 1; i < b.pos.length; i += 3) b.pos[i] = Math.min(b.pos[i], head);
    const g = gateOf(run.s, run.up);
    G.box(g.x, base + g.y - 0.3, g.z, g.w, 2.4, g.d, 0);
    for (let i = before; i < parts.length; i++) parts[i].stair = true;
    stair.name = 'genstair'; beyond.name = 'genstair-beyond';
    meshes(A, stair); meshes(B, beyond);
    group.add(stair, beyond);
    cols.push(...mine, ...gate);
    ends.push({ run, stair, beyond, cols: mine, gate, open: false, twin: false });
  }
  for (const q of parts) if (q.thin) cols.push(q.thin);
  const b = { ends, parts, y, top };
  if (n) { n.built = b; n.cols = cols; }
  built.set(p, b);
}

export function openEnd(e: End, open: boolean, twin = false) {
  e.open = open; e.twin = open && twin;
  e.stair.visible = !e.twin;
  e.beyond.visible = !open;
  for (const c of e.cols) enable(c, !e.twin);
  for (const c of e.gate) enable(c, !open);
}

export function keepOff(p: Plan, side: Noted['side'], line = 0, clear: Clear[] = [], lid = Infinity) {
  const n = noted.get(p);
  if (!n) return;
  n.side = side; n.line = line; n.clear = clear; n.lid = lid;
  for (const q of n.parts) if (!q.stair) keepPart(q, side, line, clear, lid);
}
function keepPart(q: Part, side: Noted['side'], line: number, clear: Clear[], lid: number) {
  if (!q.slab && !q.thin && q.hi - q.lo > 0.6 && clear.some((c) => q.hi > c.lo && q.lo < c.hi && overlaps(q.box, c.box))) {
    enable(q.c, false);
    if (q.thin) enable(q.thin, false);
  } else if (side === 'over') {
    enable(q.c, !q.slab && q.hi < lid + 0.05);
    if (q.thin) enable(q.thin, true);
  } else if (side === 'above') {
    enable(q.c, !q.slab && q.lo > line - 0.05);
    if (q.thin) enable(q.thin, true);
  } else {
    enable(q.c, side === null || q.hi < line + 0.05);
    if (q.thin) enable(q.thin, false);
  }
}

export const stairBox = (p: Plan, e: End) => { const b = e.run.s.box; return rectOf(p.frame.polyToWorld([[[b.x0, b.z0], [b.x1, b.z0], [b.x1, b.z1], [b.x0, b.z1]]])[0]); };

export function sinkStairs(l: { plan: Plan; info: { sunk?: number } }) {
  const deep = Math.max(0, ...runsOn(l.plan).filter((r) => !r.up).map((r) => r.s.rise - crossing(r.s).down + 0.8));
  if (deep > (l.info.sunk ?? 0)) l.info.sunk = deep;
}

let opens: (p: Plan, r: Run) => boolean = () => false;
export const whenOpening = (f: (p: Plan, r: Run) => boolean) => { opens = f; };

export function stairOpens(p: Plan, l: PLink, up: boolean) {
  const r = runTo(p, l, up);
  return !!r && !!built.get(p)?.ends.some((e) => e.run === r && (e.open || opens(p, r)));
}

export function standFloor(p: Plan, group: THREE.Object3D, on: boolean) {
  group.visible = on;
  const b = built.get(p), n = noted.get(p);
  if (!b || !n) return;
  n.off = !on; n.side = null; n.clear = [];
  for (const q of b.parts) if (!q.stair) { enable(q.c, on); if (q.thin) enable(q.thin, false); }
  for (const e of b.ends) {
    if (on) openEnd(e, e.open, e.twin);
    else hideEnd(e);
  }
}

export function hideEnd(e: End) {
  e.open = e.twin = false;
  e.stair.visible = e.beyond.visible = false;
  for (const c of [...e.cols, ...e.gate]) enable(c, false);
}
