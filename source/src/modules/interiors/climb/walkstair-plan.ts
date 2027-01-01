import type { Polygon, XZ } from '../../../core/data.ts';
import type { InteriorFloor, Spot } from '../api.ts';
import { area, edgeDist, inPoly, inRing, rectOf, type Rect } from '../geom.ts';
import { around } from '../fix/cores-climb.ts';
import { Partition } from '../partition.ts';
import { climbsThrough, risesThrough } from './walkstair-dips.ts';
import { BED, LID, authoredOn, baseOn, holdLid, lidClear, lidOn, lowOn, outOn, sunkOn } from './walkstair-lid.ts';
import type { Door, PRoom, Plan } from '../plan.ts';
import { endsOn, keepEndLands } from './staircore-plan.ts';
import { blockTall, shutTall } from './tall-draw.ts';
import { cutTall, hasTall, stripsOf, tallHoles } from './tall-plan.ts';
import { aheadOf, beyond, landingOf, sideOf, walkOf, type WalkStair } from './walkstair-spec.ts';
import type { HeroHop } from '../hero-spec.ts';
import { clearWells, landingDoors, noteDips, openLandings, sealedLanding } from './walkstair-doors.ts';

export interface Well {
  hero: string; id: string;
  at: XZ; n: XZ; yaw: number; up: boolean; from?: XZ;
  width: number; height: number; landing: number;
  well: XZ[]; rails: boolean;
  rise: number;
  hall: string;
  level?: boolean;
}
interface Kept { wells: Well[]; low: Polygon[]; high: Polygon[] }
type Marked = InteriorFloor & { walks?: Kept };

const NONE: Well[] = [];
export const wellsOn = (f: InteriorFloor | undefined): Well[] => (f as Marked | undefined)?.walks?.wells ?? NONE;
export const markWells = (f: InteriorFloor, wells: Well[], low: Polygon[] = [], high: Polygon[] = []) => {
  if (wells.length) (f as Marked).walks = { wells, low, high }; else delete (f as Marked).walks;
};
const intruding = new WeakMap<InteriorFloor, { low: Polygon[]; high: Polygon[] }>();
export function markIntruding(f: InteriorFloor, w: WalkStair, base: number) {
  const y = base + f.y, rooms = (w.rooms?.() ?? []).filter((r) => !r.flight), had = intruding.get(f) ?? { low: [], high: [] };
  intruding.set(f, { low: [...had.low, ...rooms.filter((r) => r.lo < y + 0.05 && r.hi > y - 1).map((r) => r.poly)], high: [...had.high, ...rooms.filter((r) => r.lo < y + f.height + 1.5 && r.hi > y + f.height - 0.3).map((r) => r.poly)] });
}
export const wellFor = (f: InteriorFloor | undefined, k: HeroHop | null | undefined): Well | undefined => {
  const w = walkOf(k);
  return w ? wellsOn(f).find((q) => q.id === k!.id && Math.hypot(q.at[0] - w.at[0], q.at[1] - w.at[1]) < 0.01) : undefined;
};
export const wellOfStair = (w: WalkStair, hero: string): Well => ({
  hero, id: w.hop.id, at: w.at, n: w.n, from: w.hop.at.at, yaw: w.yaw, up: w.up, width: w.width, height: w.height, landing: w.landing, well: w.well, rails: w.rails, rise: Math.abs(w.y - w.hop.at.y), hall: '', ...(w.level && { level: true }),
});

export const standOf = (w: Well): XZ => beyond(w, w.level ? 1 : Math.min(1, w.landing / 2));

export interface Laid { w: Well; well: XZ[]; land: XZ[]; at: XZ; n: XZ; yaw: number; box: Rect; landBox: Rect; holes: Rect[]; square: boolean }
const laid = new WeakMap<Plan, Laid[]>();

export function laidOn(p: Pick<Plan, 'floor' | 'frame'>): Laid[] {
  const wells = wellsOn(p.floor);
  if (!wells.length) return [];
  let out = laid.get(p as Plan);
  if (out && out.length === wells.length && out[0].w === wells[0]) return out;
  const L = (q: XZ) => p.frame.toLocal(q[0], q[1]);
  out = wells.map((w) => {
    const well = w.well.map(L), land = landingOf(w).map(L), at = L(w.at), yaw = w.yaw - p.frame.angle, n: XZ = [-Math.sin(yaw), -Math.cos(yaw)];
    const box = rectOf(well), square = Math.abs(area(well)) > 0.97 * (box.x1 - box.x0) * (box.z1 - box.z0);
    return { w, well, land, at, n, yaw, box, landBox: rectOf(land), holes: w.level ? [] : square ? [box] : strips(well, box, true), square };
  });
  laid.set(p as Plan, out);
  return out;
}

function strips(well: XZ[], box: Rect, whole = false): Rect[] {
  const n = Math.max(2, Math.ceil((box.x1 - box.x0) / 0.1)), d = (box.x1 - box.x0) / n, out: Rect[] = [];
  for (let i = 0; i < n; i++) {
    const x = box.x0 + (i + 0.5) * d, zs: number[] = [], lo = box.x0 + i * d, hi = lo + d;
    for (const t of whole ? [lo, x, hi] : [x]) well.forEach((a, k) => { const b = well[(k + 1) % well.length]; if ((a[0] > t) !== (b[0] > t)) zs.push(a[1] + ((b[1] - a[1]) * (t - a[0])) / (b[0] - a[0])); });
    if (whole) for (const a of well) if (a[0] >= lo && a[0] <= hi) zs.push(a[1]);
    if (zs.length < 2) continue;
    out.push({ x0: box.x0 + i * d, x1: box.x0 + (i + 1) * d, z0: Math.min(...zs), z1: Math.max(...zs) });
  }
  return out;
}

export function slabHoles(p: Plan, roof: boolean): Rect[] {
  const kept = (p.floor as Marked).walks, tall = tallHoles(p, roof);
  if (!kept) return tall;
  const own = [...tall, ...laidOn(p).filter((l) => l.w.up !== roof).flatMap((l) => l.holes.map((h) => ({ x0: h.x0 - 0.02, z0: h.z0 - 0.02, x1: h.x1 + 0.02, z1: h.z1 + 0.02 })))], out = [...outCuts(p)];
  const all = () => (endsOn(p.floor).length ? [...own, ...keepEndLands(p, out)] : [...own, ...out]);
  if (roof) out.push(...roofCuts(p));
  out.push(...flightCuts(p, roof));
  const lid = lidOn(p.floor), authored = authoredOn(p.floor);
  const more = intruding.get(p.floor);
  let list: Polygon[];
  if (roof && lid?.under) {
    const [lo, hi] = slabSpan(p, true);
    list = authored.filter((a) => risesThrough(a, p.floor.level, lo, hi)).map((a) => a.poly);
  } else list = [...new Set([...(roof ? kept.high : kept.low), ...((roof ? more?.high : more?.low) ?? [])])];
  for (const poly of list) {
    const ring = p.frame.polyToLocal(poly)[0], box = rectOf(ring);
    const holes = Math.abs(area(ring)) > 0.97 * (box.x1 - box.x0) * (box.z1 - box.z0) ? [box] : strips(ring, box);
    const rooms = p.rooms.filter((r) => r.box.x0 < box.x1 && r.box.x1 > box.x0 && r.box.z0 < box.z1 && r.box.z1 > box.z0)
      .filter((r) => !roof || r.h <= p.height + 0.01).flatMap((r) => { const g = r.poly[0]; return Math.abs(area(g)) > 0.97 * (r.box.x1 - r.box.x0) * (r.box.z1 - r.box.z0) ? [r.box] : strips(g, r.box); });
    for (const h of holes) out.push(...around(h, rooms.filter((r) => r.x0 < h.x1 && r.x1 > h.x0 && r.z0 < h.z1 && r.z1 > h.z0).map((r) => ({ x0: Math.max(h.x0, r.x0), z0: Math.max(h.z0, r.z0), x1: Math.min(h.x1, r.x1), z1: Math.min(h.z1, r.z1) }))));
  }
  return all();
}

export function slabSpan(p: Plan, roof: boolean): [number, number] {
  const lid = lidOn(p.floor), y = baseOn(p.floor) + p.floor.y;
  if (!roof) return [y - (lid?.bed ?? BED), y];
  const top = Math.max(p.height, ...p.rooms.map((r) => r.h));
  return [y + Math.min(top, ...lowOn(p.floor).map((q) => q.clear)), y + top + (lid?.roof ?? LID)];
}

const flightCache = new WeakMap<Plan, { of: unknown; key: string; r: Rect[] }[]>();
export function flightCuts(p: Plan, roof: boolean): Rect[] {
  const list = authoredOn(p.floor);
  if (!list.length || !wellsOn(p.floor).length) return [];
  const [lo, hi] = slabSpan(p, roof), key = `${lo} ${hi}`, all = flightCache.get(p) ?? [];
  const had = all[+roof];
  if (had?.of === list && had.key === key) return had.r;
  const lands = laidOn(p).map((l) => l.landBox);
  const r = keepEndLands(p, list.filter((a) => climbsThrough(a, lo, hi)).flatMap((a) => rectsOf(p.frame.polyToLocal(a.poly)[0]))
    .flatMap((h) => around(h, lands.filter((q) => q.x0 < h.x1 && q.x1 > h.x0 && q.z0 < h.z1 && q.z1 > h.z0).map((q) => ({ x0: Math.max(h.x0, q.x0), z0: Math.max(h.z0, q.z0), x1: Math.min(h.x1, q.x1), z1: Math.min(h.z1, q.z1) })))));
  all[+roof] = { of: list, key, r };
  flightCache.set(p, all);
  return r;
}

const rectsOf = (ring: XZ[]) => {
  const box = rectOf(ring);
  return Math.abs(area(ring)) > 0.97 * (box.x1 - box.x0) * (box.z1 - box.z0) ? [box] : strips(ring, box, true);
};
const sunkCache = new WeakMap<Plan, { of: Polygon[]; r: Rect[] }>();
export function sunkCuts(p: Plan): Rect[] {
  const list = sunkOn(p.floor);
  if (!list.length) return [];
  let out = sunkCache.get(p);
  if (out?.of !== list) sunkCache.set(p, (out = { of: list, r: list.flatMap((poly) => rectsOf(p.frame.polyToLocal(poly)[0])) }));
  return out.r;
}
const outCache = new WeakMap<Plan, { of: Polygon[]; r: Rect[] }>();
export function outCuts(p: Plan): Rect[] {
  const list = outOn(p.floor);
  if (!list.length) return [];
  let out = outCache.get(p);
  if (out?.of !== list) outCache.set(p, (out = { of: list, r: list.flatMap((poly) => rectsOf(p.frame.polyToLocal(poly)[0])) }));
  return out.r;
}
const lowCache = new WeakMap<Plan, { of: unknown; r: { r: Rect; clear: number; top: number; rake?: boolean }[] }>();
export function lowCuts(p: Plan) {
  const list = lowOn(p.floor);
  if (!list.length) return [];
  let out = lowCache.get(p);
  if (out?.of !== list) lowCache.set(p, (out = { of: list, r: list.flatMap((q) => {
    const poly = p.frame.polyToLocal(q.poly);
    return (q.rake ? stripsOf(poly, 0.25) : rectsOf(poly[0])).map((r) => ({ r, clear: q.clear, top: q.top, ...(q.rake && { rake: true }) }));
  }) }));
  return out.r;
}
function roofCuts(p: Plan): Rect[] {
  const out = sunkCuts(p).slice(), top = Math.max(p.height, ...p.rooms.map((r) => r.h)) + (lidOn(p.floor)?.roof ?? LID);
  for (const l of laidOn(p)) {
    if (l.w.up || l.w.level || !l.w.from || top <= l.w.rise + 0.02) continue;
    const [x, z] = p.frame.toLocal(l.w.from[0], l.w.from[1]);
    if (inRing(l.well, x, z) && l.well.every((q, i) => { const r = l.well[(i + 1) % l.well.length], dx = r[0] - q[0], dz = r[1] - q[1], t = Math.max(0, Math.min(1, ((x - q[0]) * dx + (z - q[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - q[0] - dx * t, z - q[1] - dz * t) > 0.6; })) continue;
    out.push({ x0: x - 1, z0: z - 1, x1: x + 1, z1: z + 1 });
  }
  return out;
}

export function cutWells(p: Plan, poly: Polygon, roof: boolean, solid = false): Polygon[] {
  return hasTall(p.floor) ? cutTall(p, poly).flatMap((q) => cutWalks(p, q, roof, solid)) : cutWalks(p, poly, roof, solid);
}
function cutWalks(p: Plan, poly: Polygon, roof: boolean, solid = false): Polygon[] {
  const holes = [...laidOn(p).filter((l) => l.w.up !== roof).flatMap((l) => l.holes), ...keepEndLands(p, [...outCuts(p), ...(roof ? roofCuts(p) : [])]), ...flightCuts(p, roof)];
  if (!holes.length) return [poly];
  const b = rectOf(poly[0]), hits = holes.filter((h) => h.x0 < b.x1 && h.x1 > b.x0 && h.z0 < b.z1 && h.z1 > b.z0);
  if (!hits.length) return [poly];
  const Q = new Partition(poly, hits.flatMap((h) => [h.x0, h.x1]), hits.flatMap((h) => [h.z0, h.z1]));
  const label = Q.pieces.map((q) => (hits.some((h) => q.cx > h.x0 && q.cx < h.x1 && q.cz > h.z0 && q.cz < h.z1) ? -1 : 0));
  return label.includes(-1) ? Q.merge(label).get(0) ?? [] : [poly];
}

const insideCache = new WeakMap<Plan, { of: Polygon[]; r: Rect[] }>();
export function sunkInside(p: Plan): Rect[] {
  const list = sunkOn(p.floor);
  if (!list.length) return [];
  let out = insideCache.get(p);
  if (out?.of === list) return out.r;
  const r: Rect[] = [];
  for (const poly of list) {
    const g = p.frame.polyToLocal(poly), box = rectOf(g[0]), e = 0.2;
    if (Math.abs(area(g[0])) > 0.97 * (box.x1 - box.x0) * (box.z1 - box.z0)) {
      if (box.x1 - box.x0 > 2 * e && box.z1 - box.z0 > 2 * e) r.push({ x0: box.x0 + e, z0: box.z0 + e, x1: box.x1 - e, z1: box.z1 - e });
      continue;
    }
    for (const q of strips(g[0], box)) {
      const x = (q.x0 + q.x1) / 2;
      let from = NaN;
      for (let z = q.z0; z <= q.z1 + 0.1; z += 0.1) {
        const ok = z < q.z1 && inPoly(g, x, z) && edgeDist(g, x, z) >= e;
        if (ok && Number.isNaN(from)) from = z;
        else if (!ok && !Number.isNaN(from)) { r.push({ x0: q.x0, z0: from, x1: q.x1, z1: z }); from = NaN; }
      }
    }
  }
  insideCache.set(p, (out = { of: list, r }));
  return out.r;
}

export function clearSolid(p: Plan, x: number, y0: number, z: number, w: number, h: number, d: number, yaw: number, put: (x: number, y0: number, z: number, w: number, h: number, d: number, yaw: number) => void) {
  const out = [...outCuts(p), ...flightCuts(p, true)], sunk = sunkCuts(p), low = lowCuts(p);
  if (!out.length && !sunk.length && !low.length) return put(x, y0, z, w, h, d, yaw);
  const c = Math.abs(Math.cos(yaw)), s = Math.abs(Math.sin(yaw)), ex = (c * w + s * d) / 2, ez = (s * w + c * d) / 2;
  const box = { x0: x - ex, z0: z - ez, x1: x + ex, z1: z + ez };
  const hits = (q: Rect) => q.x0 < box.x1 - 0.01 && q.x1 > box.x0 + 0.01 && q.z0 < box.z1 - 0.01 && q.z1 > box.z0 + 0.01;
  const holes = out.filter(hits);
  if (y0 >= 1.8) holes.push(...sunk.filter(hits));
  else if (y0 + h > 0.1) holes.push(...sunkInside(p).filter(hits));
  const lows = low.filter((q) => hits(q.r) && y0 + h > q.top);
  if (!holes.length && !lows.length) return put(x, y0, z, w, h, d, yaw);
  const square = c < 0.02 || s < 0.02;
  if (!square) {
    if (holes.some((q) => x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1)) return;
    const top = Math.min(y0 + h, ...lows.map((q) => q.top));
    if (top > y0 + 0.01) put(x, y0, z, w, top - y0, d, yaw);
    return;
  }
  const clip = (q: Rect) => ({ x0: Math.max(box.x0, q.x0), z0: Math.max(box.z0, q.z0), x1: Math.min(box.x1, q.x1), z1: Math.min(box.z1, q.z1) });
  const done = holes.map(clip);
  const add = (q: Rect, top: number) => { if (top > y0 + 0.01) put((q.x0 + q.x1) / 2, y0, (q.z0 + q.z1) / 2, q.x1 - q.x0, top - y0, q.z1 - q.z0, 0); };
  for (const q of lows) {
    const r = clip(q.r);
    for (const k of around(r, done.filter((o) => o.x0 < r.x1 && o.x1 > r.x0 && o.z0 < r.z1 && o.z1 > r.z0).map((o) => ({ x0: Math.max(r.x0, o.x0), z0: Math.max(r.z0, o.z0), x1: Math.min(r.x1, o.x1), z1: Math.min(r.z1, o.z1) })))) add(k, q.top);
    done.push(r);
  }
  for (const k of around(box, done)) add(k, y0 + h);
}

const near = (ring: XZ[], x: number, z: number, pad: number) => inRing(ring, x, z) || ring.some((a, i) => {
  const b = ring[(i + 1) % ring.length], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) < pad;
});
export const onWalk = (p: Plan, x: number, z: number, pad = 0) => laidOn(p).some((l) => near(l.well, x, z, pad) || near(l.land, x, z, pad));
export const byWell = (p: Plan, x: number, z: number) => laidOn(p).some((l) => !l.w.level && near(l.well, x, z, 0.6)) || outCuts(p).some((q) => x > q.x0 - 0.5 && x < q.x1 + 0.5 && z > q.z0 - 0.5 && z < q.z1 + 0.5);
export const inHall = (p: Plan, r: PRoom) => laidOn(p).some((l) => !l.w.level && (r.src.id === l.w.hall || (l.box.x0 < r.box.x1 && l.box.x1 > r.box.x0 && l.box.z0 < r.box.z1 && l.box.z1 > r.box.z0 && inPoly(r.poly, (l.box.x0 + l.box.x1) / 2, (l.box.z0 + l.box.z1) / 2))));
const uncut = (d: Door) => {
  const t = (d.at[0] - d.wall.a[0]) * d.wall.dx + (d.at[1] - d.wall.a[1]) * d.wall.dz;
  d.wall.cuts = d.wall.cuts.filter((c) => !(c.kind === d.kind && t >= c.t0 - 0.01 && t <= c.t1 + 0.01));
};

const marked = new WeakSet<Plan>();
export const doorsOf = (p: Plan, w: Well): Door[] => { const l = laidOn(p).find((q) => q.w === w); return l ? landingDoors(p, l) : []; };

export function shutWells(p: Plan) {
  const list = laidOn(p);
  shutTall(p);
  if (!list.length) return;
  const late = marked.has(p);
  noteDips(p, outCuts(p), sunkInside(p));
  let changed = clearWells(p, list.filter((l) => !l.w.level), late);
  for (const q of sunkInside(p)) for (const w of p.walls) {
    let from = -1;
    for (let t = 0; t <= w.len + 0.05; t += 0.05) {
      const x = w.a[0] + w.dx * t, z = w.a[1] + w.dz * t, ok = t <= w.len && x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1;
      if (ok && from < 0) from = t;
      else if (!ok && from >= 0) {
        const t0 = Math.max(0, from - 0.05), t1 = Math.min(w.len, t);
        const top = Math.min(p.height, p.rooms[w.left]?.h ?? p.height, p.rooms[w.right]?.h ?? p.height);
        let u = t0;
        for (const c of w.cuts.filter((q) => q.y0 < 0.1 && q.y1 > 1.6 && q.kind !== 'window').sort((m, n) => m.t0 - n.t0)) {
          if (c.t1 <= u || c.t0 >= t1) continue;
          if (c.t0 > u + 0.01) { w.cuts.push({ t0: u, t1: c.t0, y0: 0, y1: top, kind: 'open' }); changed = true; }
          u = Math.max(u, c.t1);
        }
        if (t1 > u + 0.01) { w.cuts.push({ t0: u, t1, y0: 0, y1: top, kind: 'open' }); changed = true; }
        from = -1;
      }
    }
  }
  for (const l of list) for (const w of p.walls) {
    const a = aheadOf(l, w.a[0], w.a[1]), b = aheadOf(l, w.b[0], w.b[1]);
    const s0 = sideOf(l, w.a[0], w.a[1]), s1 = sideOf(l, w.b[0], w.b[1]), h = l.w.width / 2 + (l.w.level ? 0.1 : 0);
    if (Math.abs(s1 - s0) < 0.1) continue;
    const t = (s: number) => ((s - s0) / (s1 - s0)) * w.len, t0 = Math.max(0, Math.min(t(-h), t(h))), t1 = Math.min(w.len, Math.max(t(-h), t(h)));
    if (t1 - t0 < 0.3) continue;
    if (l.w.level) {
      const mid = a + ((b - a) * (t0 + t1)) / 2 / w.len;
      if (mid < -0.3 || mid > 0.8 || Math.abs(b - a) > Math.abs(s1 - s0)) continue;
    } else if (Math.abs(a) > 0.3 || Math.abs(b) > 0.3) continue;
    if (l.w.level) {
      const gone = new Set(p.doors.filter((d) => { if (d.wall !== w) return false; const u = (d.at[0] - w.a[0]) * w.dx + (d.at[1] - w.a[1]) * w.dz; return u > t0 - d.w / 2 && u < t1 + d.w / 2; }));
      if (gone.size) { for (const d of gone) uncut(d); p.doors = p.doors.filter((d) => !gone.has(d)); for (const r of p.rooms) r.doors = r.doors.filter((d) => !gone.has(d)); }
    }
    if (l.w.level && !w.cuts.some((c) => c.kind === 'open' && Math.abs(c.t0 - t0) < 0.01 && Math.abs(c.t1 - t1) < 0.01)) changed = true;
    w.cuts = w.cuts.filter((c) => c.t1 < t0 || c.t0 > t1);
    w.cuts.push({ t0, t1, y0: 0, y1: Math.min(l.w.height, p.height), kind: 'open' });
  }
  if (late) blockWells(p);
  changed = openLandings(p, list, late) || changed;
  shutTall(p);
  holdLid(p);
  if (late && changed) {
    blockWells(p);
    const start = (k: number) => (p.free(k) ? k : p.nearest(...p.pt(k), 4, (q) => p.free(q) && p.cellRoom[q] === p.cellRoom[k]));
    if (p.root >= 0) p.root = start(p.root);
    p.wings = p.wings.map(start).filter((k) => k >= 0);
    p.reach = p.flood(p.starts());
  }
}

export function blockWells(p: Plan) {
  blockTall(p);
  marked.add(p);
  for (const l of laidOn(p)) {
    const g = p.grid, pad = 0.25;
    if (l.w.level) {
      for (let a = 0.1; a < 1; a += 0.1) for (let s = -l.w.width / 2 + 0.2; s <= l.w.width / 2 - 0.2; s += 0.1) {
        const k = g.idx(...beyond(l, a, s));
        if (k >= 0 && p.cellRoom[k] >= 0 && p.block[k] === 1) { p.block[k] = 0; p.lanes.add(k); }
      }
      continue;
    }
    g.forRect({ x0: l.box.x0 - pad, z0: l.box.z0 - pad, x1: l.box.x1 + pad, z1: l.box.z1 + pad }, (k) => {
      if (near(l.well, g.cx(k), g.cz(k), pad) && aheadOf(l, g.cx(k), g.cz(k)) < 0.1) { p.block[k] = 1; p.lanes.delete(k); }
    });
    const [x, z] = beyond(l, l.w.landing / 2), r = p.rooms[p.roomAt(x, z)];
    if (r) r.h = lidClear(p.floor, Math.max(r.h, l.w.height));
    for (const q of p.rooms) if (inPoly(q.poly, (l.box.x0 + l.box.x1) / 2, (l.box.z0 + l.box.z1) / 2)) q.h = lidClear(p.floor, Math.max(q.h, l.w.height));
  }
  for (const q of outCuts(p)) p.grid.forRect(q, (k) => { p.block[k] = 1; p.lanes.delete(k); });
  holdLid(p);
}

 
export const inDips = (p: Plan, x: number, z: number, pad = 0) => [...outCuts(p), ...sunkCuts(p), ...lowCuts(p).map((q) => q.r)].some((q) => x > q.x0 - pad && x < q.x1 + pad && z > q.z0 - pad && z < q.z1 + pad);

export function freeWells(p: Plan) {
  if (!laidOn(p).length) return;
  for (const l of p.links) {
    if (!onWalk(p, l.at[0], l.at[1], 3) && !onWalk(p, l.spot[0], l.spot[1], 3) && !inDips(p, l.at[0], l.at[1], 1.5)) continue;
    const ok = (k: number) => p.free(k) && !!p.reach[k] && !onWalk(p, p.grid.cx(k), p.grid.cz(k), 3.5) && !inDips(p, p.grid.cx(k), p.grid.cz(k), 2) && !inHall(p, p.rooms[p.cellRoom[k]]);
    const k = p.nearest(l.at[0], l.at[1], 40, ok);
    if (k < 0) continue;
    l.at = l.spot = p.pt(k); l.room = p.cellRoom[k];
  }
}

export const meets = (p: Plan, w: Well) => !misses(p, w);
export function misses(p: Plan, w: Well): string | null {
  const l = laidOn(p).find((q) => q.w === w);
  if (!l) return 'the floor has no well for the stair';
  if (w.level) {
    const [x, z] = beyond(l, 1), k = p.nearest(x, z, 0.6, (q) => p.free(q) && !!p.reach[q]);
    if (k < 0) return 'the floor beyond the door is blocked or out of reach';
    for (const q of p.walls) {
      const a = aheadOf(l, q.a[0], q.a[1]), b = aheadOf(l, q.b[0], q.b[1]), s0 = sideOf(l, q.a[0], q.a[1]), s1 = sideOf(l, q.b[0], q.b[1]);
      if (s0 * s1 > 0 || Math.abs(s1 - s0) < 0.01) continue;
      const t = -s0 / (s1 - s0), m = a + (b - a) * t;
      if (m < -0.2 || m > 1) continue;
      if (!q.cuts.some((c) => c.y0 < 0.1 && c.y1 > 1.8 && t * q.len > c.t0 && t * q.len < c.t1)) return 'a wall closes the door';
    }
    return sealedLanding(p, laidOn(p), l);
  }
  for (let a = 0.3; a < w.landing - 0.2; a += 0.3) {
    const [x, z] = beyond(l, a), k = p.grid.idx(x, z);
    if (k < 0 || p.cellRoom[k] < 0) return `the landing leaves the floor ${a.toFixed(1)} m past the crossing`;
  }
  const [u, v] = beyond(l, -0.3);
  if (p.roomAt(u, v) < 0) return 'the well leaves the floor behind the crossing';
  const sealed = sealedLanding(p, laidOn(p), l);
  if (sealed) return sealed;
  const [x, z] = beyond(l, w.landing / 2), k = p.nearest(x, z, 0.6, (q) => p.free(q) && !!p.reach[q]);
  return k < 0 ? 'the landing is blocked or out of reach' : null;
}

export function offWells(p: Plan, at: XZ): XZ {
  if (!onWalk(p, at[0], at[1], 0.5)) return at;
  const k = p.nearest(at[0], at[1], 20, (q) => p.free(q) && !!p.reach[q] && !onWalk(p, p.grid.cx(q), p.grid.cz(q), 0.8));
  return k < 0 ? at : p.pt(k);
}

export function walkLanding(l: { plan: Plan; y: number }, k: HeroHop | undefined | null): Spot | undefined {
  const w = wellFor(l.plan.floor, k);
  return w && meets(l.plan, w) ? { at: standOf(w), y: l.y, yaw: w.yaw } : undefined;
}

export function keepWalks(p: Plan, keep: XZ[]) {
  for (const l of laidOn(p)) for (let a = 0.5; a < l.w.landing; a += 0.8) keep.push(beyond(l, a));
}
