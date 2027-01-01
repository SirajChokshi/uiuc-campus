import type { Road, XZ } from '../../../core/data.ts';
import { isDrivable, yawForward, yawFromDir, type RoadHit } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';
import type { SpawnSpot, VehicleKind } from '../api.ts';
import { passes, Wards, type Ward } from '../peaceful-impact/people.ts';
import { overlaps } from '../roadlife/rules.ts';
import type { Car } from '../vehicle.ts';
import { onQuad } from './quad.ts';
import { onPaving, SOFT } from './wayout.ts';

type Any = any;
type Pose = { x: number; z: number; yaw: number; street?: string };
type Ok = (x: number, z: number, yaw: number) => boolean;

const FAR = 300;
const EXTRA = 6;
const HIDE = 45;
const isStreet = (r: Road) => isDrivable(r) && r.kind !== 'busway';
const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function under(ctx: Ctx, x: number, z: number, yaw: number): RoadHit | null {
  const [fx, fz] = yawForward(yaw);
  let best: RoadHit | null = null, low = Infinity;
  for (const h of ctx.geo.roadsNear?.(x, z, 15, isStreet) ?? []) {
    const half = Math.max(2, (h.road.width || 4) / 2);
    if (h.dist > half + 0.5) continue;
    const cost = h.dist / half + (1 - Math.abs(h.dx * fx + h.dz * fz)) * 2;
    if (cost < low) { low = cost; best = h; }
  }
  return best;
}

export const onStreet = (ctx: Ctx, x: number, z: number, yaw: number) => !!under(ctx, x, z, yaw);

const inStall = (ctx: Ctx, x: number, z: number) => !!ctx.services.world?.parkingStalls?.(x, z, 3)?.some((q) => Math.hypot(q.x - x, q.z - z) < 1.5);

export const mayWait = (ctx: Ctx, x: number, z: number, yaw: number) => !onQuad(ctx, x, z) && (onStreet(ctx, x, z, yaw) || inStall(ctx, x, z));

const lotName = (ctx: Ctx, id: string) => {
  const a = ctx.data?.areas?.find((q) => q.id === id), n = a?.tags?.lot || a?.name;
  return n ? (/lot/i.test(n) ? n : `Lot ${n}`) : 'Parking lot';
};

export function waitName(ctx: Ctx, x: number, z: number, yaw: number) {
  const q = ctx.services.world?.parkingStalls?.(x, z, 3)?.find((s) => Math.hypot(s.x - x, s.z - z) < 1.5);
  return q ? lotName(ctx, q.areaId) : under(ctx, x, z, yaw)?.road.name || '';
}

export function waitWords(ctx: Ctx, x: number, z: number, yaw: number) {
  const n = waitName(ctx, x, z, yaw);
  return !n ? '' : inStall(ctx, x, z) ? ` in ${n === 'Parking lot' ? 'the parking lot' : n}` : ` on ${n}`;
}

export function parkedWell(ctx: Ctx, v: { position: { x: number; y: number; z: number }; yaw: number }) {
  const { x, y, z } = v.position;
  if (onQuad(ctx, x, z)) return false;
  if (mayWait(ctx, x, z, v.yaw) || !ctx.geo.nearestRoad?.(x, z, FAR, isStreet)) return true;
  return !!ctx.services.buildings?.garageFloors?.(x, z, 40)?.some((f) => Math.abs(f.floor - y) < 2.2 && Math.hypot(f.at[0] - x, f.at[1] - z) < 30);
}

const wards = new Wards(), found: Ward[] = [];
function clearOf(ctx: Ctx, x: number, z: number, s: { w: number; l: number }, self: Car | null) {
  let ox = x, oz = z;
  wards.gather(ctx, x, z);
  return (px: number, py: number, pz: number, yaw: number) => {
    const [fx, fz] = yawForward(yaw), me = { x: px + fx * 1.5, z: pz + fz * 1.5, yaw, hw: s.w / 2 + 0.4, hl: s.l / 2 + 2 };
    if (Math.hypot(px - ox, pz - oz) > 60) { ox = px; oz = pz; wards.gather(ctx, px, pz); }
    found.length = 0;
    wards.find(px - 8, pz - 8, px + 8, pz + 8, found);
    if (found.some((w) => w.kind !== 'player' && Math.abs(w.y - py) < 2.2 && (!self || !passes(self, w)) && overlaps(me, { x: w.x, z: w.z, yaw: 0, hw: w.r, hl: w.r }))) return false;
    return !ctx.services.pedestrians?.near?.(px, pz, 8)?.some((q: Any) => Math.abs((q.position?.y ?? py) - py) < 2.2 && overlaps(me, { x: q.position.x, z: q.position.z, yaw: 0, hw: 0.5, hl: 0.5 }));
  };
}

function walker(ctx: Ctx, x: number, z: number, hw: number) {
  const known = new Map<string, number>();
  return (px: number, pz: number, yaw: number) => {
    const k = `${Math.round(px / 6)},${Math.round(pz / 6)}`, had = known.get(k);
    if (had !== undefined) return had;
    const d = Math.hypot(px - x, pz - z), W = ctx.services.world;
    const path = d > 6 ? W?.route?.([x, z], [px, pz], 'walk') ?? [] : [];
    let yes = true, len = d;
    if (path.length) {
      len = gap(path[0], [x, z]);
      for (let i = 1; i < path.length; i++) len += gap(path[i - 1], path[i]);
      const e = path[path.length - 1], left = gap(e, [px, pz]);
      len += left;
      yes = left < 20 && len < d * 2.2 + 15;
      for (let t = 1; yes && t < left - hw; t += 1.5) yes = !ctx.geo.buildingAt?.(e[0] + ((px - e[0]) * t) / left, e[1] + ((pz - e[1]) * t) / left);
    }
    const [fx, fz] = yawForward(yaw), side = hw + 0.7;
    yes &&= !ctx.geo.buildingAt?.(px + fz * side, pz - fx * side) || !ctx.geo.buildingAt?.(px - fz * side, pz + fx * side);
    const out = yes ? len : Infinity;
    known.set(k, out);
    return out;
  };
}

export const streetReach = (reach: number, hidden: boolean) => (hidden && reach >= HIDE ? FAR : reach);

export function streetSpot(ctx: Ctx, F: Any, kind: VehicleKind, x: number, z: number, level: number, self: Car | null, s: { w: number; l: number },
  ok: Ok, reach: number, unseen?: (x: number, y: number, z: number) => boolean): SpawnSpot | null | undefined {
  if (!F.parking?.starter || !ctx.geo.nearestRoad?.(x, z, FAR, isStreet)) return undefined;
  const G = F.life.ground, short = !!unseen && reach < HIDE, far = short ? reach : Math.max(reach, FAR);
  const clear = clearOf(ctx, x, z, s, self), walks = walker(ctx, x, z, s.w / 2);
  const d = (px: number, pz: number) => Math.hypot(px - x, pz - z);
  const good = (px: number, pz: number, yaw: number) => {
    if (d(px, pz) > far || !mayWait(ctx, px, pz, yaw)) return false;
    const py = G.y(px, pz, level);
    return clear(px, py, pz, yaw) && ok(px, pz, yaw) && onPaving(ctx, s, px, py, pz, yaw, self) && walks(px, pz, yaw) < Infinity;
  };
  const room = (px: number, pz: number, yaw: number) => wayOut(ctx, F, px, pz, yaw, level, self, s);
  const closest = ctx.geo.nearestRoad?.(x, z, far, (r: Road) => isStreet(r) && r.kind !== 'service' && !r.bridge && !r.tunnel)?.dist ?? far;
  const around = Math.min(far, closest + 40);
  const stalls: Pose[] = (ctx.services.world?.parkingStalls?.(x, z, around) ?? []).filter((q) => q.width >= s.w && q.length >= s.l - 0.5)
    .map((q) => ({ x: q.x, z: q.z, yaw: q.yaw, street: lotName(ctx, q.areaId) })).sort((a, b) => d(a.x, a.z) - d(b.x, b.z))
    .slice(0, 150).flatMap((q) => { const yaw = outOf(ctx, q); return yaw === null ? [] : [{ ...q, yaw }]; });
  let kerbs: Pose[] | null = null;
  const kerbList = () => (kerbs ??= kerbsNear(ctx, F, kind, x, z, around, s.w / 2));
  const pick = (list: Pose[], more: Ok, limit: number) => {
    const out: { q: Pose; walk: number }[] = [];
    let tries = 0, walk = limit;
    for (const q of list) {
      if (tries > 80 || out.length >= 6) break;
      if (d(q.x, q.z) > walk) continue;
      if (out.some((o) => Math.hypot(o.q.x - q.x, o.q.z - q.z) < 20)) continue;
      if (F.near(q.x, q.z, 3).some((o: Car) => o !== self && Math.hypot(o.position.x - q.x, o.position.z - q.z) < 1.5)) continue;
      tries++;
      if (!more(q.x, q.z, q.yaw) || !good(q.x, q.z, q.yaw)) continue;
      const w = walks(q.x, q.z, q.yaw);
      out.push({ q, walk: w });
      walk = Math.min(walk, w);
    }
    return out.sort((a, b) => a.walk - b.walk)[0] ?? null;
  };
  const find = (more: Ok, limit: number): Pose | null => {
    const lot = pick(stalls, more, limit), kerb = pick(kerbList(), more, Math.min(limit, lot?.walk ?? limit));
    let best = kerb;
    for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const most = Math.min(limit, best?.walk ?? limit, lot?.walk ?? limit);
      const other: Pose | null = F.parking.starter(kind, x, z, (px: number, pz: number, yaw: number) =>
        (px - x) * ox + (pz - z) * oz >= Math.abs((px - x) * oz - (pz - z) * ox) && d(px, pz) <= most && more(px, pz, yaw) && good(px, pz, yaw));
      if (!other) continue;
      const walk = walks(other.x, other.z, other.yaw);
      if (!best || walk < best.walk) best = { q: other, walk };
    }
    return lot && (!best || lot.walk <= best.walk + 5) ? lot.q : best?.q ?? null;
  };
  const spot = (q: Pose): SpawnSpot => ({ x: q.x, y: G.floor(q.x, q.z, level), z: q.z, yaw: q.yaw, street: q.street });
  const hidden = (px: number, pz: number) => !unseen || unseen(px, G.y(px, pz, level), pz);
  const near = Math.min(far, closest <= 55 ? Math.min(58, closest + 15) : closest + 15);
  const best = find(room, near) ?? find(room, Math.min(far, closest + 30)) ?? find(room, far);
  if (!best) return short ? undefined : null;
  if (!unseen || hidden(best.x, best.z)) return spot(best);
  const limit = Math.min(d(best.x, best.z) < near ? near : far, d(best.x, best.z) + EXTRA);
  const out = find((px, pz, yaw) => hidden(px, pz) && room(px, pz, yaw), limit);
  return out ? spot(out) : null;
}

export function wayOut(ctx: Ctx, F: Any, px: number, pz: number, yaw: number, level: number, self: Car | null, s: { w: number; l: number }) {
  const G = F.life.ground, fits = { hw: s.w / 2, hl: s.l / 2, pad: 0.1, skip: self ?? undefined, near: level };
  const [fx, fz] = yawForward(yaw), h = under(ctx, px, pz, yaw);
  const open = (a: number, b: number) => {
    const qx = px + fx * a + fz * b, qz = pz + fz * a - fx * b;
    return G.fits(qx, qz, yaw, fits) && !onQuad(ctx, qx, qz, 0) && onPaving(ctx, s, qx, G.y(qx, qz, level), qz, yaw, self);
  };
  if (!h) {
    if (![3, 5].every((a) => open(a, 0))) return false;
    const aisle = ctx.geo.nearestRoad?.(px, pz, 12, isStreet), W = ctx.services.world;
    const far = aisle ? (aisle.x - px) * fx + (aisle.z - pz) * fz : 0;
    if (!W?.surfaceAt) return true;
    for (let a = 2; a <= far; a += 0.5) for (const b of [-0.4, 0, 0.4]) {
      const k = W.surfaceAt(px + fx * a + fz * b * s.w, pz + fz * a - fx * b * s.w, level);
      if (k && k !== 'sidewalk' && SOFT.test(k)) return false;
    }
    return true;
  }
  if (Math.abs(h.dx * fx + h.dz * fz) < 0.9) return false;
  const k = (h.x - px) * fz - (h.z - pz) * fx < 0 ? -1 : 1, over = Math.min(2.4, Math.max(1.5, h.dist));
  return [3, 6, 9].every((a) => open(a, 0)) || (open(2, 0) && open(4, over * 0.6 * k) && [6, 9].every((a) => open(a, over * k)));
}

function outOf(ctx: Ctx, q: Pose) {
  const h = ctx.geo.nearestRoad?.(q.x, q.z, 12, isStreet);
  if (!h) return null;
  const [fx, fz] = yawForward(q.yaw), k = (h.x - q.x) * fx + (h.z - q.z) * fz;
  if (Math.abs(k) < 0.5) return q.yaw;
  return k > 0 ? q.yaw : q.yaw + Math.PI;
}

function kerbsNear(ctx: Ctx, F: Any, kind: VehicleKind, x: number, z: number, reach: number, hw: number): Pose[] {
  const out: (Pose & { d: number; cx: number; cz: number })[] = [], seen = new Set<Road>();
  const fits = (r: Road) => isStreet(r) && r.kind !== 'service' && !r.bridge && !r.tunnel && !/^(no|private)$/.test(r.tags?.motor_vehicle ?? r.tags?.access ?? '');
  for (const { road } of ctx.geo.roadsNear?.(x, z, reach, fits) ?? []) {
    if (seen.has(road)) continue;
    seen.add(road);
    const off = Math.max(0, (road.width || 4) / 2 - hw - 0.3);
    for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i - 1], b = road.points[i], l = gap(a, b);
      if (l < 1) continue;
      const dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l;
      for (let t = Math.min(2, l / 2); t < l; t += 4) {
        const cx = a[0] + dx * t, cz = a[1] + dz * t;
        if (Math.hypot(cx - x, cz - z) > reach + off) continue;
        const near = (x - cx) * -dz + (z - cz) * dx >= 0 ? 1 : -1;
        for (const side of [near, -near]) {
          const f = road.oneway ? 1 : side, yaw = yawFromDir(dx * f, dz * f);
          const q = { x: cx - dz * off * side, z: cz + dx * off * side, yaw };
          const k = Math.hypot(q.x - x, q.z - z);
          if (k <= reach) out.push({ ...q, street: road.name, d: k + (side === near ? 0 : 4), cx: cx - dz * 0.1 * side, cz: cz + dx * 0.1 * side });
        }
      }
    }
  }
  out.sort((a, b) => a.d - b.d);
  const legal: Pose[] = [];
  for (const q of out.slice(0, 160)) {
    const c = F.parking.curbAt?.(q.cx, q.cz, q.yaw, kind);
    if (c) legal.push({ x: c.x, z: c.z, yaw: c.yaw, street: q.street });
  }
  return legal.length ? legal : out.slice(0, 120).map(({ x, z, yaw, street }) => ({ x, z, yaw, street }));
}

let left: { car: Car; x: number; z: number; from?: XZ } | null = null;
export function waited(car: Car, q: { x: number; z: number }, from?: XZ) { left = { car, x: q.x, z: q.z, from }; }
let nearer: { x: number; z: number; car: Car; at: XZ; yes: boolean } | null = null;
export function waitsNearest(ctx: Ctx, car: Car, x: number, z: number, look: () => { x: number; z: number } | null) {
  if (!left || !waits(car) || !parkedWell(ctx, car)) return false;
  const d = Math.hypot(car.position.x - x, car.position.z - z);
  if (d < 15 || (left.from && Math.hypot(left.from[0] - x, left.from[1] - z) < 15)) return true;
  if (!waitsOnStreet(ctx, car, x, z)) return false;
  if (nearer?.car === car && Math.hypot(nearer.x - x, nearer.z - z) < 12 && Math.hypot(nearer.at[0] - car.position.x, nearer.at[1] - car.position.z) < 3) return nearer.yes;
  const q = look();
  let yes = true;
  if (q && Math.hypot(q.x - car.position.x, q.z - car.position.z) > 8) {
    const walk = (a: number, b: number) => {
      const path = ctx.services.world?.route?.([x, z], [a, b], 'walk') ?? [];
      if (!path.length) return Math.hypot(a - x, b - z);
      let l = gap([x, z], path[0]) + gap(path[path.length - 1], [a, b]);
      for (let i = 1; i < path.length; i++) l += gap(path[i - 1], path[i]);
      return l;
    };
    yes = walk(car.position.x, car.position.z) <= walk(q.x, q.z) + 10;
  }
  nearer = { x, z, car, at: [car.position.x, car.position.z], yes };
  return yes;
}

export const waits = (car: Car) => left?.car === car && Math.hypot(car.position.x - left.x, car.position.z - left.z) <= 3;

export function waitsOnStreet(ctx: Ctx, car: Car, x: number, z: number) {
  if (!waits(car)) return false;
  const h = ctx.geo.nearestRoad?.(x, z, FAR, (r) => isStreet(r) && r.kind !== 'service' && !r.bridge && !r.tunnel);
  const d = Math.hypot(car.position.x - x, car.position.z - z);
  if (!left || !h || d >= h.dist + 30 || !parkedWell(ctx, car) || (h.dist <= 55 && d >= 60)) return false;
  if (d < 15 || (left.from && Math.hypot(left.from[0] - x, left.from[1] - z) < 15)) return true;
  return true;
}
