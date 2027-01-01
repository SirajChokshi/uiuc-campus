import type { AssetEntry } from '../../core/assets.ts';
import type { Building, Entrance, Home, Polygon, WorldData, XZ } from '../../core/data.ts';
import { boundsOf, yawForward } from '../../core/geo.ts';
import { claimGround, doorApproach, movedNames, staleRecord } from '../../core/moved-home.ts';
import { declaredBy, shapeOf } from '../world/cuts/declare.ts';
import { keepOpen, keepPaved, keepStood, stand, strip, touches, type Approach } from './approach.ts';
import { readEstate, type EstateSpec } from './estate.ts';
import { toWorld2, type Frame2 } from './fit.ts';
import { findModel, obj } from './meta.ts';
import type { Act } from './plan.ts';
import { knownStyle } from './profiles.ts';

type Rect = [number, number, number, number];
interface Grounds {
  door: Rect;
  home?: Rect;
  clear: Rect[];
  drop?: string[];
  stays?: boolean;
}

export const APPROACHES: Record<string, Grounds[]> = {
  'osm:relation/12324536': [

    { door: [-726.6, -154.9, -719.6, -151.9], home: [-738.6, -156.4, -726.1, -145.9], clear: [[-731.3, -159.2, -721.2, -152.4], [-724.1, -161.8, -721.2, -152.4]], drop: ['osm:way/562938715'], stays: true },
  ],
};
const OWN_LAMPS: Record<string, XZ[]> = {
  'osm:relation/1860883': [[-658.5, 499.3]],
};

const MOVABLE: Record<string, { before: string; drop?: string[] }> = {
  'osm:relation/12324536': { before: 'apt2_living' },
};
const rect = ([x0, z0, x1, z1]: Rect): Approach => ({ x: x0, z: z0, yaw: 0, w: x1 - x0, d: z1 - z0 });

const STEP = 0.5, SAME = 1.5;
const HALF = 1.2, PAST = 1;
const STOOP = 2.5, PATIO = 4;

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const isXZ = (v: unknown): v is XZ => Array.isArray(v) && v.length === 2 && v.every(Number.isFinite);
const isPoly = (v: unknown): v is Polygon => Array.isArray(v) && Array.isArray(v[0]) && v[0].length >= 3 && v.every((r) => Array.isArray(r) && r.every(isXZ));

function way(door: XZ, out: XZ): Approach | null {
  const len = gap(door, out);
  return len < 0.1 ? null : strip(door, Math.atan2(out[0] - door[0], out[1] - door[1]), 2 * HALF, len + PAST);
}

function movedGrounds(e: AssetEntry, s: EstateSpec, o: Frame2): Approach[] {
  const before = (at: XZ, yaw: number, w: number) => strip(at, yaw + Math.PI, w, STOOP);
  const x = obj(e.extra), out = s.entrances.slice(1).map((q) => before(toWorld2(o, q.p[0], q.p[2]), q.yaw + s.yaw, 2 * HALF));
  for (const q of (Array.isArray(x.entrances) ? x.entrances : []).map(obj)) {
    if (q.patio === true && q.kind === 'closed' && isXZ(q.at) && typeof q.yaw === 'number' && Number.isFinite(q.yaw)) out.push(before(q.at, q.yaw, PATIO));
  }
  for (const r of Array.isArray(x.pavedGround) ? x.pavedGround : []) if (Array.isArray(r) && r.length === 4 && r.every(Number.isFinite) && r[2] > r[0] && r[3] > r[1]) {
    const [cx, cz] = toWorld2(o, r[0], r[1]);
    out.push({ x: cx, z: cz, yaw: s.yaw, w: r[2] - r[0], d: r[3] - r[1] });
  }
  return out;
}

function walked(e: AssetEntry, s: EstateSpec, o: Frame2): Approach[] {
  const pts = [...doorApproach(e.extra), s.outside.p].map((p) => toWorld2(o, p[0], p[2]));
  return pts.slice(1).flatMap((q, i) => {
    const len = gap(pts[i], q);
    return len < 0.1 ? [] : [strip(pts[i], Math.atan2(q[0] - pts[i][0], q[1] - pts[i][1]), 2 * HALF, len)];
  });
}

const boxOf = (ring: XZ[]): Rect => { const b = boundsOf(ring); return [b.minX, b.minZ, b.maxX, b.maxZ]; };
const ringOf = ({ x, z, yaw, w, d }: Approach): XZ[] => [[0, 0], [w, 0], [w, d], [0, d]].map(([u, v]): XZ => [x + u * Math.cos(yaw) + v * Math.sin(yaw), z - u * Math.sin(yaw) + v * Math.cos(yaw)]);

function follow(home: Home, b: Building, e: AssetEntry, s: EstateSpec): Approach | null {
  const o: Frame2 = { x: s.origin[0], z: s.origin[2], yaw: s.yaw, w: 0, d: 0 }, W = (p: readonly number[]) => toWorld2(o, p[0], p[2]);
  const doors: Entrance[] = s.entrances.map((q, i) => {
    const [x, z] = W(q.p), yaw = q.yaw + s.yaw, [fx, fz] = yawForward(yaw);
    return { at: [x + fx * STEP, z + fz * STEP], yaw, ...(i === 0 && { main: true }), ...(q.name && { name: q.name }) };
  });
  const baked = b.entrances ?? [];
  if (baked.length !== doors.length || !doors.every((d) => baked.some((q) => q?.at && gap(q.at, d.at) < SAME))) b.entrances = doors;

  const x = obj(e.extra), M = s.moved, given = M && staleRecord(M, x) ? {} : obj(x.home), spawn = W(s.spawn.p), mine = s.rooms.filter((r) => r.home), ids = mine.map((r) => r.id);
  const moved = !isXZ(home.spawn?.at) || gap(home.spawn.at, spawn) > 0.05;
  if (moved) { home.spawn = { at: spawn, yaw: s.spawn.yaw + s.yaw }; home.level = s.spawn.level; }
  if (moved || M || !home.roomId || !ids.includes(home.roomId)) {
    const first = obj(x.spawn).roomId ?? given.roomId ?? M?.main;
    home.roomId = typeof first === 'string' && ids.includes(first) ? first : ids[0];
    home.roomIds = [home.roomId, ...ids.filter((id) => id !== home.roomId)];
    const bb = boundsOf(mine.flatMap((r) => r.poly[0]));
    home.unit = isPoly(given.unit) ? given.unit : [[[bb.minX, bb.minZ], [bb.maxX, bb.minZ], [bb.maxX, bb.maxZ], [bb.minX, bb.maxZ]].map(([u, v]) => toWorld2(o, u, v))];
    home.size = isXZ(given.size) ? given.size : [bb.maxX - bb.minX, bb.maxZ - bb.minZ];
  }

  if (M) {
    const { name, address } = movedNames(M, x);
    home.name = name; home.address = address;
    if (typeof b.address === 'string' && M.old.test(b.address)) b.address = address;
  }
  if (s.tagline) home.tagline = s.tagline;
  return way(W(s.door.p), W(s.outside.p));
}

export function adoptHomes(data: WorldData, entries: Iterable<AssetEntry> | null) {
  const kept: Approach[] = [], list = entries ? [...entries].filter((e) => e?.category === 'homes') : [];
  keepOpen(data, kept); keepStood(data);
  for (const home of Array.isArray(data.homes) ? data.homes : []) {
    const b = home && data.buildings.find((q) => q.id === home.buildingId);
    if (!b) continue;
    const e = list.length ? findModel(list, home, knownStyle(home, b)) : undefined, s = e && readEstate(e, (_a: string): _a is Act => false);
    const owned = s && data.buildings.find((q) => q.id === String(e!.extra?.buildingId ?? b.id));
    const host = owned || b;
    const from = kept.length;
    if (e && s && owned) {
      const g = follow(home, owned, e, s);
      if (g) kept.push(g);
      stand(data, e.id, owned);
      const own = (declaredBy([e])[0]?.cuts ?? []).flatMap((c) => (c.kind === 'grade' && c.build === 'model' && c.polygon ? [c.polygon] : []));
      const lamps = own.length ? OWN_LAMPS[owned.id] : undefined;
      for (const ring of own) keepPaved(data, ring);
      if (lamps && Array.isArray(data.props)) data.props = data.props.filter((q) => !(q?.kind === 'lamp' && isXZ(q.at) && lamps.some((l) => gap(l, q.at) < 1)));
      const o: Frame2 = { x: s.origin[0], z: s.origin[2], yaw: s.yaw, w: 0, d: 0 }, asked = obj(e.extra).clearGround;
      for (const r of Array.isArray(asked) ? asked : []) if (Array.isArray(r) && r.length === 4 && r.every(Number.isFinite) && r[2] > r[0] && r[3] > r[1]) {
        const [x, z] = toWorld2(o, r[0], r[1]);
        kept.push({ x, z, yaw: s.yaw, w: r[2] - r[0], d: r[3] - r[1] });
      }
    }
    const door = host.entrances?.find((q) => q?.main && isXZ(q.at));
    const all = APPROACHES[host.id] ?? [], spawn = home.spawn?.at, built = !!(e && s && owned);
    const on = (r: Rect, p: unknown) => isXZ(p) && touches(rect(r), p[0], p[1], 0);
    const here = all.filter((A) => on(A.door, door?.at) && (!A.home || (built && on(A.home, spawn))));
    const M = built && !here.length ? MOVABLE[host.id] : undefined, later = M && !s?.rooms.some((r) => r.id === M.before) ? M : undefined;
    const drop = (ids?: string[]) => { if (ids && Array.isArray(data.roads)) data.roads = data.roads.filter((r) => !ids.includes(r.id.split('#')[0])); };
    for (const A of later ? all.filter((q) => q.stays) : here) {
      kept.push(...A.clear.map(rect));
      drop(A.drop);
    }
    drop(later?.drop);
    if (M && e && s) kept.push(...movedGrounds(e, s, { x: s.origin[0], z: s.origin[2], yaw: s.yaw, w: 0, d: 0 }));
    if (built && e && s?.moved) {
      const o: Frame2 = { x: s.origin[0], z: s.origin[2], yaw: s.yaw, w: 0, d: 0 };
      kept.push(...movedGrounds(e, s, o), ...walked(e, s, o));
      const area = obj(e.extra).area, rings = [...kept.slice(from).map(ringOf), ...(declaredBy([e])[0]?.cuts ?? []).map(shapeOf).filter((r) => r.length >= 3)];
      const boxes = rings.map(boxOf);
      if (Array.isArray(area) && area.length === 4 && area.every(Number.isFinite) && area[2] > area[0] && area[3] > area[1]) boxes.push(area as Rect);
      claimGround(data, host.id, boxes);
    }
  }
}
