import type { XZ } from '../../../core/data.ts';
import { GROUP } from '../../../core/physics.ts';
import { RAIL_GUARD, RAIL_TOP } from '../../../core/rail-guard.ts';
import { itemRect, stairRect, stamp, type Item, type Npc, type Stair } from '../furnish.ts';
import { area, inPoly, overlaps, rPoly, type Rect, inRect } from '../geom.ts';
import { inset, rectOf } from '../geom.ts';
import { shade, type Buf, type Mat, type Mesher } from '../mesher.ts';
import type { PRoom, Plan } from '../plan.ts';
import { runsOn } from './genstair-plan.ts';
import { legY } from './genstair-shape.ts';
import { itemsBeside } from './beside-clear.ts';
import { blindBeside } from './beside-edge.ts';
import { outside } from './sidegrade-draw.ts';
import { drawCoreDoors } from './staircore-draw.ts';
import { blindCores, inCoreAt, mendCores } from './staircore-keep.ts';
import { coredOf, onCoreLanding } from './staircore-plan.ts';
import { drawWalkHeads } from './walkstair-head.ts';
import { holdLid, lidOn, lidTop, lidded, lowOn, underWalkLid } from './walkstair-lid.ts';
import { blockWells, freeWells, inDips, inHall, laidOn, lowCuts, onWalk, outCuts, shutWells, sunkCuts, sunkInside, type Laid } from './walkstair-plan.ts';
import { blockTall, clearTall, freeTall, shutTall, tallBlocks } from './tall-draw.ts';
import { hasDrum, hasTall, inTall } from './tall-plan.ts';
import { landingDoors, sealedLanding } from './walkstair-doors.ts';
import { aheadOf, beyond, sideOf } from './walkstair-spec.ts';

const RAIL = 0xb0b0b0, POST = 0x8a8a8a, EDGE = 0.25;
type Solid = (x: number, y0: number, z: number, w: number, h: number, d: number, yaw: number, grp?: number, kind?: string) => void;

const hits = (l: Laid, r: Rect, pad: number) => {
  const q = { x0: r.x0 - pad, z0: r.z0 - pad, x1: r.x1 + pad, z1: r.z1 + pad };
  return overlaps(q, l.box) || overlaps(q, l.landBox);
};

const onCore = (p: Plan, r: Rect, pad = 0) => [0, 0.5, 1].some((u) => [0, 0.5, 1].some((v) => { const x = r.x0 + (r.x1 - r.x0) * u, z = r.z0 + (r.z1 - r.z0) * v; return onCoreLanding(p, x, z, pad) || inCoreAt(p, x, z); }));

export function mendWalks(p: Plan) {
  mendCores(p);
  blindBeside(p);
  const list = laidOn(p);
  holdLid(p);
  if (hasTall(p.floor)) { shutTall(p); blockTall(p); p.reach = p.flood(p.starts()); freeTall(p); }
  if (!list.length) return;
  shutWells(p);
  blockWells(p);
  const [x, z] = beyond(list[0], list[0].w.landing / 2), k = p.nearest(x, z, 1, (q) => p.free(q));
  if (k >= 0 && !p.free(p.root)) p.root = k;
  p.reach = p.flood(p.starts());
  if (k >= 0 && !p.reach[k]) {
    p.wings.push(k);
    p.reach = p.flood(p.starts());
  }
  for (const l of list) {
    const [u, v] = beyond(l, l.w.landing / 2), r = p.rooms[p.roomAt(u, v)];
    if (!r) continue;
    r.spot = [u, v];
    if (!l.w.level && r.src.id === l.w.hall) r.inner = l.landBox;
  }
  freeWells(p);
}

export const flightsOffWalks = (p: Plan, stairs: Stair[]) => {
  const list = laidOn(p), cored = !!coredOf(p.floor);
  return list.length || cored ? stairs.filter((s) => !list.some((l) => hits(l, stairRect(s), 0.2)) && !outCuts(p).some((q) => overlaps(q, stairRect(s))) && !(cored && onCore(p, stairRect(s), 0.2))) : stairs;
};

function clearBeside(p: Plan) {
  const was = new Map(p.items.map((it) => [it, [it.x, it.z]]));
  const left = itemsBeside(p, p.items), moved = left.filter((it) => was.get(it)![0] !== it.x || was.get(it)![1] !== it.z);
  if (!moved.length && left.length === p.items.length) return false;
  const fixed = p.block.slice();
  const settle = (items: Item[]) => {
    p.items = items;
    for (let k = 0; k < p.block.length; k++) p.block[k] = fixed[k] === 2 ? 0 : fixed[k];
    stamp(p);
    blockWells(p);
    blockTall(p);
    p.reach = p.flood(p.starts());
  };
  const held = p.rooms.filter((r) => r.reached && p.reach[p.grid.idx(...r.spot)]);
  const open = laidOn(p).filter((l) => !sealedLanding(p, laidOn(p), l));
  const cut = () => held.some((r) => !p.reach[p.grid.idx(...r.spot)]) || open.some((l) => !!sealedLanding(p, laidOn(p), l));
  settle(left);
  if (moved.length && cut()) {
    settle(left.filter((it) => !moved.includes(it)));
    if (!cut()) for (const it of moved) {
      const now = p.items;
      settle([...now, it]);
      if (cut()) settle(now);
    }
    else settle(left);
  }
  return true;
}

export function clearWalks(p: Plan, npcs?: Npc[], built = false) {
  const list = laidOn(p), cored = !!coredOf(p.floor);
  if (cored && !built) blindCores(p);
  if (!built) { shutWells(p); blockWells(p); }
  holdLid(p);
  const tall = hasTall(p.floor);
  if (!built) blindBeside(p);
  const shifted = clearBeside(p);
  if (!list.length && !cored && !lidded(p.floor) && !tall && !lowCuts(p).some((q) => q.rake)) return shifted;
  if (tall && npcs) { const left = npcs.filter((n) => !inTall(p, n.x, n.z)); npcs.splice(0, npcs.length, ...left); }
  const sunk = sunkCuts(p), out = outCuts(p);
  const left = clearTall(p, underWalkLid(p, p.items)).filter((it) => {
    const r = itemRect(it);
    if (out.some((q) => overlaps(q, r)) || sunk.some((q) => overlaps(q, r))) return false;
    return !list.some((l) => overlaps(r, l.box) || (it.y < l.w.height && hits(l, r, 0.1))) && !(cored && it.y < 2.3 && onCore(p, r, 0.1));
  });
  if (npcs) {
    const keep = npcs.filter((n) => !onWalk(p, n.x, n.z, 0.8) && !(cored && (onCoreLanding(p, n.x, n.z, 0.8) || inCoreAt(p, n.x, n.z))));
    npcs.splice(0, npcs.length, ...keep);
  }
  const was = p.items.length;
  if (shifted || left.length !== was) {
    p.items = left;
    for (let k = 0; k < p.block.length; k++) if (p.block[k] === 2) p.block[k] = 0;
    stamp(p);
    blockWells(p);
    blockTall(p);
  }
  for (const l of built ? [] : list) {
    if (!sealedLanding(p, list, l)) continue;
    const doors = landingDoors(p, l);
    const kept = p.items.filter((it) => !it.solid || !doors.some((d) => overlaps(itemRect(it), inset(rectOf([d.at]), -1.2))));
    if (kept.length === p.items.length) continue;
    p.items = kept;
    for (let k = 0; k < p.block.length; k++) if (p.block[k] === 2) p.block[k] = 0;
    stamp(p);
    blockWells(p);
    blockTall(p);
  }
  p.reach = p.flood(p.starts());
  return shifted || p.items.length !== was;
}

export const trimOffWalks = (p: Plan, items: Item[]) => {
  const l = laidOn(p), sunk = sunkCuts(p), out = outCuts(p), cored = !!coredOf(p.floor), list = itemsBeside(p, clearTall(p, underWalkLid(p, items))).filter((it) => !(cored && it.y < 2.3 && onCore(p, itemRect(it))) && !out.some((q) => overlaps(q, itemRect(it))) && (it.y < 1.8 || !sunk.some((q) => overlaps(q, itemRect(it)))));
  return l.length ? list.filter((it) => !l.some((q) => overlaps(itemRect(it), { x0: q.box.x0 + 0.03, z0: q.box.z0 + 0.03, x1: q.box.x1 - 0.03, z1: q.box.z1 - 0.03 }) && (q.w.up ? it.y < 1 : it.y > 1.8))) : list;
};

export function lightsOffWalks(p: Plan, r: PRoom, pts: XZ[]): XZ[] {
  const list = laidOn(p).filter((l) => !l.w.up && overlaps(l.box, r.box)), cuts = [...list.map((l) => l.box), ...sunkCuts(p), ...outCuts(p)];
  if (!cuts.length) return pts;
  const keep = pts.filter(([x, z]) => !cuts.some((b) => x > b.x0 - 0.6 && x < b.x1 + 0.6 && z > b.z0 - 0.6 && z < b.z1 + 0.6));
  return keep.length || !list.length || !inHall(p, r) ? keep : [beyond(list[0], list[0].w.landing - 0.4)];
}

export const blocksWalk = (p: Plan, a: XZ, b: XZ) => [0.25, 0.5, 0.75, 1].some((t) => { const x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t; return onWalk(p, x, z, 0.1) || onCoreLanding(p, x, z); });

export function solidOnWalk(p: Plan, x: number, z: number, y0: number, h: number) {
  if (tallBlocks(p, x, z)) return true;
  if (coredOf(p.floor) && (inCoreAt(p, x, z) || (y0 < 2.3 && y0 + h > 0.05 && onCoreLanding(p, x, z)))) return true;
  const rake = lowCuts(p).find(({ r }) => inRect(r, x, z));
  const fits = !!rake?.rake && !outCuts(p).some((r) => inRect(r, x, z)) && !sunkCuts(p).some((r) => inRect(r, x, z));
  return !fits && inDips(p, x, z) && (!lowCuts(p).some((q) => overlaps(q.r, { x0: x, z0: z, x1: x, z1: z })) || y0 + h > 2.1) || laidOn(p).some((l) => (x > l.box.x0 - 0.05 && x < l.box.x1 + 0.05 && z > l.box.z0 - 0.05 && z < l.box.z1 + 0.05 && y0 < l.w.height + 0.5)
    || (y0 < l.w.height && y0 + h > 0.05 && aheadOf(l, x, z) > -0.1 && aheadOf(l, x, z) < l.w.landing && Math.abs(sideOf(l, x, z)) < l.w.width / 2));
}

function clip(b: Buf, holes: Rect[], lo: number, hi: number, tall = false) {
  const P = b.pos, keep: number[] = [];
  let hit = false;
  const get = (i: number) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2], b.nor[i * 3], b.nor[i * 3 + 1], b.nor[i * 3 + 2], b.uv[i * 2], b.uv[i * 2 + 1], b.col[i * 3], b.col[i * 3 + 1], b.col[i * 3 + 2]];
  for (let i = 0; i < b.idx.length; i += 3) {
    const A = b.idx[i] * 3, B = b.idx[i + 1] * 3, C = b.idx[i + 2] * 3;
    let over: Rect[] | null = null;
    if (tall ? Math.max(P[A + 1], P[B + 1], P[C + 1]) > lo : P[A + 1] > lo && P[A + 1] < hi && P[B + 1] > lo && P[B + 1] < hi && P[C + 1] > lo && P[C + 1] < hi) {
      const x0 = Math.min(P[A], P[B], P[C]), x1 = Math.max(P[A], P[B], P[C]), z0 = Math.min(P[A + 2], P[B + 2], P[C + 2]), z1 = Math.max(P[A + 2], P[B + 2], P[C + 2]);
      for (const h of holes) if (h.x0 < x1 - 1e-4 && h.x1 > x0 + 1e-4 && h.z0 < z1 - 1e-4 && h.z1 > z0 + 1e-4) (over ??= []).push(h);
    }
    if (!over) { keep.push(A / 3, B / 3, C / 3); continue; }
    hit = true;
    let parts = [[get(A / 3), get(B / 3), get(C / 3)]];
    for (const h of over) parts = parts.flatMap((q) => outside(q, h));
    for (const q of parts) {
      const base = b.n;
      for (const c of q) { b.pos.push(c[0], c[1], c[2]); b.nor.push(c[3], c[4], c[5]); b.uv.push(c[6], c[7]); b.col.push(c[8], c[9], c[10]); }
      for (let k = 1; k + 1 < q.length; k++) keep.push(base, base + k, base + k + 1);
    }
  }
  if (hit) b.idx = keep;
}

export { clip as clipHoles };
export const walkFinish = new WeakMap<Plan, { wall: Mat; wc: number }>();

export function drawWalks(p: Plan, M: Mesher, fin: readonly { wall: Mat; wc: number; floor: Mat; fc: number }[], solid: Solid) {
  drawCoreDoors(p, M);
  const list = laidOn(p);
  if (!list.length) return;
  M.place();
  const inside = sunkInside(p), out = outCuts(p).map((q) => ({ x0: q.x0 + 0.1, z0: q.z0 + 0.1, x1: q.x1 - 0.1, z1: q.z1 - 0.1 })).filter((q) => q.x1 > q.x0 && q.z1 > q.z0);
  for (const b of M.bufs.values()) {
    if (inside.length) clip(b, inside, 0.02, 40, true);
    if (out.length) clip(b, out, -2, 40, true);
  }
  for (const l of list) {
    const [u, v] = beyond(l, l.w.landing / 2), ri = p.roomAt(u, v), H = p.rooms[ri]?.h ?? p.height, f = fin[ri] ?? fin[0];
    walkFinish.set(p, { wall: f.wall, wc: f.wc });
    if (l.w.level) {
      const h = l.w.width / 2, far = 0.9, a = beyond(l, 0, -h), e = beyond(l, far, -h), c = beyond(l, 0, h);
      if (!hasDrum(p.floor) || !tallBlocks(p, ...beyond(l, -0.5))) {
        M.quad(f.floor, f.fc, [a[0], 0.005, a[1]], [e[0] - a[0], 0, e[1] - a[1]], [c[0] - a[0], 0, c[1] - a[1]]);
        M.quad(f.floor, f.fc, [a[0], 0.005, a[1]], [c[0] - a[0], 0, c[1] - a[1]], [e[0] - a[0], 0, e[1] - a[1]]);
      }
      const m = beyond(l, far / 2 - 0.05);
      solid(m[0], -0.3, m[1], far + 0.1, 0.3, l.w.width + 0.2, Math.atan2(-l.n[1], l.n[0]), GROUP.static, 'interior_floor');
      continue;
    }
    const holes = l.holes.map((h) => ({ x0: h.x0 + 0.02, z0: h.z0 + 0.02, x1: h.x1 - 0.02, z1: h.z1 - 0.02 })).filter((h) => h.x1 > h.x0 && h.z1 > h.z0);
    for (const b of M.bufs.values()) clip(b, l.square ? holes : l.holes, l.w.up ? -0.6 : H - 0.8, l.w.up ? 1.6 : H + 0.8);
    const ring = l.square ? rPoly(l.box)[0] : l.well, sg = area(ring) > 0 ? 1 : -1;
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 0.01) return;
      const dx = (b[0] - a[0]) / len, dz = (b[1] - a[1]) / len, out: XZ = [dz * sg, -dx * sg];
      if (!l.w.up && sunkCuts(p).some((q) => (a[0] + b[0]) / 2 >= q.x0 - 0.05 && (a[0] + b[0]) / 2 <= q.x1 + 0.05 && (a[1] + b[1]) / 2 >= q.z0 - 0.05 && (a[1] + b[1]) / 2 <= q.z1 + 0.05)) return;
      const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, y0 = l.w.up ? -EDGE : H;
      const edge = l.w.up ? EDGE : Math.min(EDGE, edgeTop(p, l, mx, mz) - H);
      if (edge < 0.01) return;
      M.quad(f.wall, shade(f.wc, 0.85), [a[0], y0, a[1]], [b[0] - a[0], 0, b[1] - a[1]], [0, edge, 0]);
      M.quad(f.wall, shade(f.wc, 0.85), [b[0], y0, b[1]], [a[0] - b[0], 0, a[1] - b[1]], [0, edge, 0]);
      if (!l.w.up || !l.w.rails) return;
      for (const [t0, t1] of railed(l, a, dx, dz, len)) {
        const at = (t: number): XZ => [a[0] + dx * t + out[0] * 0.04, a[1] + dz * t + out[1] * 0.04];
        const s = at(t0), e = at(t1), n = Math.max(1, Math.round(t1 - t0));
        for (const h of [1, 0.5]) M.rod('metal', RAIL, [s[0], h, s[1]], [e[0], h, e[1]], h === 1 ? 0.04 : 0.03);
        for (let k = 0; k <= n; k++) { const q = at(t0 + ((t1 - t0) * k) / n); M.box('metal', POST, q[0], 0, q[1], 0.035, 1, 0.035); }
        const m = at((t0 + t1) / 2);
        solid(m[0], 0, m[1], t1 - t0, 1.2, 0.08, Math.atan2(-dz, dx), GROUP.static, 'interior');
        const k = Math.ceil((t1 - t0) / 0.5), d = (t1 - t0) / k;
        for (let j = 0; j < k; j++) {
          const q = at(t0 + (j + 0.5) * d), top = guardTop(p, list, l, q, H);
          if (top > 1.25) solid(q[0], 1.2, q[1], d, top - 1.2, 0.08, Math.atan2(-dz, dx), GROUP.static, RAIL_GUARD);
        }
      }
    });
  }
  drawWalkHeads(p, M, fin);
}

function guardTop(p: Plan, list: readonly Laid[], l: Laid, [x, z]: XZ, H: number) {
  let top = Math.min(RAIL_TOP, Math.max(H, 2), lidTop(p.floor));
  for (const o of list) if (o !== l && !o.w.up && (inPoly([o.well], x, z) || inPoly([o.land], x, z))) top = Math.min(top, o.w.rise - 0.3);
  for (const o of runsOn(p)) if (o.up) for (const g of o.s.legs) {
    if (x < g.r.x0 - 0.3 || x > g.r.x1 + 0.3 || z < g.r.z0 - 0.3 || z > g.r.z1 + 0.3) continue;
    const v = legY(g, Math.min(g.r.x1, Math.max(g.r.x0, x)), Math.min(g.r.z1, Math.max(g.r.z0, z)));
    if (v > 0.5) top = Math.min(top, v - 0.35);
  }
  for (const q of lowCuts(p)) if (x >= q.r.x0 - 0.1 && x <= q.r.x1 + 0.1 && z >= q.r.z0 - 0.1 && z <= q.r.z1 + 0.1) top = Math.min(top, q.clear);
  return top;
}

export function edgeTop(p: Plan, l: Laid, x: number, z: number) {
  const low = lowCuts(p).find(({ r }) => x >= r.x0 - 0.1 && x <= r.x1 + 0.1 && z >= r.z0 - 0.1 && z <= r.z1 + 0.1);
  return Math.min(l.w.rise - 0.05, lidTop(p.floor), low ? low.top : Infinity);
}

function railed(l: Laid, a: XZ, dx: number, dz: number, len: number): [number, number][] {
  const a0 = aheadOf(l, a[0], a[1]), a1 = a0 + (dx * l.n[0] + dz * l.n[1]) * len;
  if (Math.abs(a0) > 0.2 || Math.abs(a1) > 0.2) return [[0, len]];
  const s0 = sideOf(l, a[0], a[1]), ds = (dz * l.n[0] - dx * l.n[1]), h = l.w.width / 2;
  if (Math.abs(ds) < 0.5) return [[0, len]];
  const t = (s: number) => (s - s0) / ds, lo = Math.min(t(-h), t(h)), hi = Math.max(t(-h), t(h));
  return ([[0, Math.min(len, lo)], [Math.max(0, hi), len]] as [number, number][]).filter(([m, n]) => n - m > 0.15);
}

export function flattenLid(p: Plan, M: Mesher, ups: readonly Rect[] = [], from?: Map<Buf, number>) {
  const low = lowCuts(p);
  if (!lidded(p.floor) && !low.length) return;
  const lid = (lidOn(p.floor)?.clear ?? 99) + 0.02;
  for (const b of M.bufs.values()) for (let i = (from?.get(b) ?? 0) + 1; i < b.pos.length; i += 3) {
    const x = b.pos[i - 1], z = b.pos[i + 1];
    if (b.pos[i] <= Math.min(lid, (low[0]?.clear ?? Infinity) + 0.02)) continue;
    const q = low.find(({ r }) => x >= r.x0 - 0.05 && x <= r.x1 + 0.05 && z >= r.z0 - 0.05 && z <= r.z1 + 0.05), top = q ? Math.min(lid, q.clear + 0.02) : lid;
    if (b.pos[i] <= top) continue;
    if (!q && ups.some((r) => x >= r.x0 - 0.2 && x <= r.x1 + 0.2 && z >= r.z0 - 0.2 && z <= r.z1 + 0.2)) continue;
    b.pos[i] = top;
  }
}

export function fitShape<T>(p: Plan, M: Mesher, draw: () => T, none: T): T {
  if (!lidded(p.floor) && !lowOn(p.floor).length) return draw();
  const low = lowCuts(p), top = (lidOn(p.floor)?.clear ?? 99) + 0.05, was = new Map([...M.bufs].map(([k, b]) => [k, [b.n, b.idx.length]]));
  const out = draw();
  let over = false;
  for (const [k, b] of M.bufs) for (let i = was.get(k)?.[0] ?? 0; i < b.n && !over; i++) over = b.pos[i * 3 + 1] > top || low.some(({ r, clear }) => b.pos[i * 3 + 1] > clear + 0.05 && b.pos[i * 3] >= r.x0 && b.pos[i * 3] <= r.x1 && b.pos[i * 3 + 2] >= r.z0 && b.pos[i * 3 + 2] <= r.z1);
  if (!over) return out;
  for (const [k, b] of M.bufs) {
    const [n, m] = was.get(k) ?? [0, 0];
    b.pos.length = b.nor.length = b.col.length = n * 3; b.uv.length = n * 2; b.idx.length = m;
    if (!was.has(k)) M.bufs.delete(k);
  }
  return none;
}
