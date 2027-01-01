
import type { XZ } from '../../../core/data.ts';
import { BODY, Shell, along, gapTo, onWall } from '../climb/clear-b-body.ts';
import { hangs } from '../climb/sidegrade-fit.ts';
import { inward, itemRect, type Item } from '../furnish.ts';
import { clamp, inRect, inset, overlaps, rectOf, segDist, type Rect } from '../geom.ts';
import { isCirculation } from '../kinds.ts';
import { HALF, type Cut, type Door, type Plan, type PRoom, type Wall } from '../plan.ts';

const CLEAR = 0.36 + HALF * 0.6, JAMB = 0.12;
const far = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const core = (r: PRoom) => r.kind === 'stairs' || r.kind === 'elevator';

export const doorCut = (d: Door): Cut | undefined => {
  const t = along(d.wall, d.at);
  return d.wall.cuts.find((c) => c.y0 < 0.1 && c.kind !== 'window' && Math.abs((c.t0 + c.t1) / 2 - t) < 0.08);
};

export function apron(d: Pick<Door, 'at' | 'n' | 'w' | 'a' | 'gap'>, i: number, deep: number, side = 0.1): Rect {
  const n = inward(d as Door, i), h = Math.max(0.1, d.w / 2 + side), k = deep + (d.gap || 0);
  return rectOf([[d.at[0] - n[1] * h, d.at[1] + n[0] * h], [d.at[0] + n[1] * h + n[0] * k, d.at[1] - n[0] * h + n[1] * k]]);
}

function regrid(sh: Shell, at: XZ, R: number, fixed: (k: number) => boolean) {
  const p = sh.p, g = p.grid, box = { x0: at[0] - R, z0: at[1] - R, x1: at[0] + R, z1: at[1] + R };
  const segs = sh.walls(at[0], at[1], R + 1).flatMap((w) => p.solids(w).map(([a, b]): [XZ, XZ] => [onWall(w, a), onWall(w, b)]));
  const held = new Set(p.starts());
  g.forRect(box, (k) => {
    if (p.cellRoom[k] < 0 || fixed(k)) return;
    const hit = segs.some(([a, b]) => segDist(g.cx(k), g.cz(k), a, b).d < CLEAR);
    p.lanes.delete(k);
    if (hit && held.has(k)) return;
    p.block[k] = hit ? 1 : 0;
  });
  for (const d of p.doors) {
    if (d.b < 0 || far(d.at, at) > R + d.w / 2 + 1) continue;
    const hw = Math.max(0.2, d.w / 2 - 0.45), near = sh.near(d.at[0], d.at[1], hw + d.gap + 1.2);
    for (const dir of [1, -1]) for (let s = 0; s <= 0.6 + d.gap; s += g.cell / 2) {
      const x = d.at[0] + d.n[0] * s * dir, z = d.at[1] + d.n[1] * s * dir, c = p.cellRoom[g.idx(x, z)] ?? -1;
      if (s > d.gap + 0.3 && c !== d.a && c !== d.b) break;
      for (let o = -hw; o <= hw + 0.01; o += g.cell / 2) {
        const k = g.idx(x - d.n[1] * o, z + d.n[0] * o);
        if (k < 0 || (p.cellRoom[k] !== d.a && p.cellRoom[k] !== d.b) || fixed(k)) continue;
        if (near.some((b) => gapTo(b, g.cx(k), g.cz(k)) < BODY + 0.03)) continue;
        p.block[k] = 0; p.lanes.add(k);
      }
    }
  }
  for (const it of p.items) if (it.solid && far([it.x, it.z], at) < R + Math.max(it.w, it.d)) g.forRect(inset(itemRect(it), -0.3), (k) => { if (!p.block[k] && p.cellRoom[k] >= 0 && !p.lanes.has(k) && !held.has(k)) p.block[k] = 2; });
}

export function clearOut(p: Plan, rects: Rect[], keep: (it: Item) => boolean = () => false) {
  const gone = new Set(p.items.filter((it) => !hangs(it) && !keep(it) && rects.some((r) => overlaps(r, itemRect(it)))));
  if (!gone.size) return;
  const hosts = [...gone].filter((it) => it.solid && it.y < 0.3).map(itemRect);
  for (const it of p.items) if (!gone.has(it) && !hangs(it) && it.y > 0.3 && hosts.some((r) => inRect(r, it.x, it.z, 0.05))) gone.add(it);
  p.items = p.items.filter((it) => !gone.has(it));
  const freed = [...gone].filter((it) => it.solid).map((it) => inset(itemRect(it), -0.3 - p.grid.cell));
  for (const r of freed) p.grid.forRect(r, (k) => { if (p.block[k] === 2) p.block[k] = 0; });
  for (const it of p.items) if (it.solid && freed.some((r) => overlaps(inset(r, -0.3), itemRect(it)))) p.grid.forRect(inset(itemRect(it), -0.3), (k) => { if (!p.block[k] && p.cellRoom[k] >= 0 && !p.lanes.has(k)) p.block[k] = 2; });
  const now = p.flood(p.starts());
  for (let k = 0; k < now.length; k++) if (p.reach[k] && p.free(k)) now[k] = 1;
  p.reach = now;
}

export function snapshot(p: Plan, npcs?: unknown[]) {
  const items = p.items, block = p.block.slice(), reach = p.reach, lanes = [...p.lanes], folk = npcs?.slice() ?? [], all = p.doors;
  const exits = p.exits.map((e) => ({ e, spot: e.spot, land: e.land, look: e.look })), rooms = p.rooms.map((r) => ({ r, spot: r.spot, doors: r.doors }));
  const doors = p.doors.map((d) => ({ d, was: { ...d } })), walls = p.walls.map((w) => ({ w, cuts: w.cuts, was: w.cuts.map((c) => ({ c, was: { ...c } })) }));
  return () => {
    p.items = items; p.block.set(block); p.reach = reach; p.doors = all;
    p.lanes.clear(); for (const k of lanes) p.lanes.add(k);
    npcs?.splice(0, npcs.length, ...folk);
    for (const { e, spot, land, look } of exits) { e.spot = spot; if (land) e.land = land; if (look) e.look = look; }
    for (const { r, spot, doors: ds } of rooms) { r.spot = spot; r.doors = ds; }
    for (const { d, was } of doors) Object.assign(d, was);
    for (const { w, cuts, was } of walls) { w.cuts = cuts; for (const { c, was: o } of was) Object.assign(c, o); }
  };
}

export interface Place { wall: Wall; t: number; w: number; at: XZ; n: XZ; cost: number }

function places(p: Plan, walls: Wall[], a: number, home: XZ, widths: number[], skip: Cut | undefined, ok: (q: Door) => boolean, fixed: Rect[], like: Door): Place[] {
  const out: Place[] = [];
  for (const w of walls) {
    if (w.gap || w.len < 1.1 || w.left < 0 || w.right < 0) continue;
    const sg = w.left === a ? 1 : -1, n: XZ = [-w.dz * sg, w.dx * sg], b = sg > 0 ? w.right : w.left;
    for (const width of new Set(widths)) {
      const lo = width / 2 + JAMB, hi = w.len - width / 2 - JAMB;
      if (hi < lo) continue;
      const ts = new Set([lo, hi, clamp(along(w, home), lo, hi)]);
      for (let t = lo; t < hi; t += 0.15) ts.add(t);
      for (const t of ts) {
        if (w.cuts.some((c) => c !== skip && c.t0 < t + width / 2 + 0.15 && c.t1 > t - width / 2 - 0.15)) continue;
        const at = onWall(w, t), q: Door = { ...like, at, n, w: width, wall: w, a, b, gap: 0 };
        if (!ok(q)) continue;
        const A = apron(q, a, 0.8, -0.1), B = apron(q, b, 0.8, -0.1);
        if (fixed.some((r) => overlaps(r, A) || overlaps(r, B))) continue;
        if (![0.5, 0.9].every((s) => p.roomAt(at[0] + n[0] * s, at[1] + n[1] * s) === a && p.roomAt(at[0] - n[0] * s, at[1] - n[1] * s) === b)) continue;
        out.push({ wall: w, t, w: width, at, n, cost: far(at, home) + Math.max(0, like.w - width) * 1.5 + (w === like.wall ? 0 : 2) });
      }
    }
  }
  return out.sort((x, y) => x.cost - y.cost);
}

export function movable(p: Plan, d: Door) {
  if (d.gap || d.b < 0 || d.kind !== 'door' || !d.wall || d.wall.gap || !doorCut(d)) return false;
  return [p.rooms[d.a], p.rooms[d.b]].every((r) => r.kind !== 'elevator' && r.kind !== 'reserved' && !r.faces && !r.src.home && !Array.isArray(r.src.furniture));
}

export function placesFor(p: Plan, d: Door, ok: (q: Door) => boolean, fixed: Rect[]): Place[] {
  if (!movable(p, d)) return [];
  const stair = core(p.rooms[d.a]) || core(p.rooms[d.b]);
  const walls = p.rooms[d.a].walls.filter((w) => ((w.left === d.a && w.right === d.b) || (w.left === d.b && w.right === d.a)) && (w === d.wall || (!stair && segDist(d.at[0], d.at[1], w.a, w.b).d < 12)));
  return places(p, walls, d.a, d.at, [d.w, Math.min(d.w, 1.2), Math.min(d.w, 1.0)], doorCut(d), ok, fixed, d);
}

function settle(p: Plan, d: Door, around: XZ[], fixed: Rect[]) {
  clearOut(p, [apron(d, d.a, 1.1, 0.15), apron(d, d.b, 1.1, 0.15)]);
  const sh = new Shell(p), g = p.grid, held = (k: number) => fixed.some((r) => inRect(r, g.cx(k), g.cz(k)));
  for (const at of around) regrid(sh, at, 2.4, held);
  p.reach = p.flood(p.starts());
  for (const i of [d.a, d.b]) { const r = p.rooms[i]; if (r.reached && !p.reach[g.idx(r.spot[0], r.spot[1])]) r.spot = p.spotNear(r.spot[0], r.spot[1], i) ?? r.spot; }
}

export function moveDoor(p: Plan, d: Door, q: Place, fixed: Rect[]) {
  const cut = doorCut(d)!, was = d.at, old = d.wall;
  if (old !== q.wall) { old.cuts = old.cuts.filter((c) => c !== cut); q.wall.cuts = [...q.wall.cuts, cut]; }
  cut.t0 = q.t - q.w / 2; cut.t1 = q.t + q.w / 2;
  Object.assign(d, { at: q.at, n: q.n, w: q.w, wall: q.wall });
  settle(p, d, [was, d.at], fixed);
}

const SHUN = /^(stairs|elevator|reserved|restroom|bathroom|garage|pool|stage|stands)$/;

export function openDoor(p: Plan, i: number, into: (r: number) => boolean, home: XZ, ok: (q: Door) => boolean, fixed: Rect[]): Door | null {
  const A = p.rooms[i];
  if (SHUN.test(A.kind) || A.faces) return null;
  const like = { at: home, n: [1, 0], w: 1.2, h: 2.2, kind: 'door', a: i, b: -1, wall: A.walls[0], gap: 0 } as Door;
  const walls = A.walls.filter((w) => {
    const o = p.rooms[w.left === i ? w.right : w.left];
    return !!o && into(o.i) && !SHUN.test(o.kind) && !o.faces && (o.src.unit ?? '') === (A.src.unit ?? '');
  });
  const other = (w: Wall) => (w.left === i ? w.right : w.left);
  const list = places(p, walls, i, home, [1.2], undefined, ok, fixed, like).map((q) => ({ ...q, cost: q.cost - (isCirculation(p.rooms[other(q.wall)].kind) ? 10 : 0) })).sort((x, y) => x.cost - y.cost);
  const q = list[0];
  if (!q) return null;
  const b = other(q.wall), h = Math.min(2.3, A.h - 0.1, p.rooms[b].h - 0.1);
  q.wall.cuts = [...q.wall.cuts, { t0: q.t - q.w / 2, t1: q.t + q.w / 2, y0: 0, y1: h, kind: 'door' }];
  const d: Door = { at: q.at, n: q.n, w: q.w, h, kind: 'door', a: i, b, wall: q.wall, gap: 0 };
  p.doors = [...p.doors, d];
  A.doors = [...A.doors, d]; p.rooms[b].doors = [...p.rooms[b].doors, d];
  settle(p, d, [d.at], fixed);
  return d;
}

export function shutDoor(p: Plan, d: Door, fixed: Rect[]) {
  const cut = doorCut(d);
  if (!cut) return;
  d.wall.cuts = d.wall.cuts.filter((c) => c !== cut);
  p.doors = p.doors.filter((q) => q !== d);
  for (const i of [d.a, d.b]) p.rooms[i].doors = p.rooms[i].doors.filter((q) => q !== d);
  const g = p.grid;
  regrid(new Shell(p), d.at, 2.4, (k) => fixed.some((r) => inRect(r, g.cx(k), g.cz(k))));
  p.reach = p.flood(p.starts());
}

export function openWall(p: Plan, w: Wall, t0: number, t1: number, fixed: Rect[]): Door {
  const A = p.rooms[w.left], B = p.rooms[w.right], h = Math.min(A.h, B.h);
  const hit = w.cuts.filter((c) => c.t0 < t1 + 0.2 && c.t1 > t0 - 0.2);
  for (const c of hit) if (c.y0 < 0.1) { t0 = Math.min(t0, c.t0); t1 = Math.max(t1, c.t1); }
  if (t0 < 0.3) t0 = 0;
  if (w.len - t1 < 0.3) t1 = w.len;
  const gone = new Set(p.doors.filter((d) => d.wall === w && hit.some((c) => along(w, d.at) > c.t0 && along(w, d.at) < c.t1)));
  w.cuts = [...w.cuts.filter((c) => !hit.includes(c)), { t0, t1, y0: 0, y1: h, kind: 'open' }];
  const d: Door = { at: onWall(w, (t0 + t1) / 2), n: [-w.dz, w.dx], w: t1 - t0, h, kind: 'open', a: A.i, b: B.i, wall: w, gap: 0 };
  const swap = (l: Door[]) => [...l.filter((q) => !gone.has(q)), d];
  p.doors = swap(p.doors); A.doors = swap(A.doors); B.doors = swap(B.doors);
  clearOut(p, [apron(d, d.a, 0.6, 0.1), apron(d, d.b, 0.6, 0.1)]);
  const g = p.grid;
  regrid(new Shell(p), d.at, d.w / 2 + 1.2, (k) => fixed.some((r) => inRect(r, g.cx(k), g.cz(k))));
  p.reach = p.flood(p.starts());
  return d;
}
