import type { Building, Entrance, Polygon, XZ } from '../core/data.ts';
import { boundsOf, inPolygon, yawFromDir } from '../core/geo.ts';
import { usePavedFloors } from '../core/paved-floors.ts';
import { spawnGuard } from '../core/spawn-guard.ts';
import type { Ctx } from '../core/types.ts';
import type { Any } from './api.ts';
import { links } from './play-links.ts';
import type { Cell, Detail } from './things-detail.ts';
import { madeOf, noop, none, stub } from './things-kit.ts';
import { facadeGlass, facadeOf, groundFloor, groundWalls, shellOf, signWall, type Facade } from './things-walls.ts';

export interface RecDoor { i: number; src: XZ; a: XZ; t: XZ; n: XZ; s: number; seat: number; w: number; y: number; leaf: string }
export interface RecHollow { top: number; floor: number; road: boolean; pieces: XZ[][] }
export interface RecMass { poly: Polygon; y0: number; y1: number; grounded: boolean; open: boolean; eave: number; roof: number; grid?: { x: number; z: number; d: number; w: number; h: number[] }; hollows?: RecHollow[];   recess?: number[][] }
export interface RecBuilding { doors?: RecDoor[]; masses?: RecMass[]; steps?: (Any | null)[]; drawn?: (Any | null)[] }

interface Mass extends RecMass { minX: number; minZ: number; maxX: number; maxZ: number }
interface Vol { b: Building; masses: Mass[]; minX: number; minZ: number; maxX: number; maxZ: number }

const gap = (p: XZ, q: XZ) => Math.hypot(p[0] - q[0], p[1] - q[1]);
const on = (d: RecDoor, s: number, k: number): XZ => [d.a[0] + d.t[0] * s + d.n[0] * k, d.a[1] + d.t[1] * s + d.n[1] * k];
const inBox = (q: { minX: number; minZ: number; maxX: number; maxZ: number }, x: number, z: number) => x >= q.minX && x <= q.maxX && z >= q.minZ && z <= q.maxZ;
const inPieces = (h: RecHollow, x: number, z: number) => h.pieces.some((k) => inPolygon([k], x, z));

function recessed(q: RecMass, x: number, y: number, z: number) {
  for (const [ax, az, tx, tz, nx, nz, s0, s1, depth, lo, hi] of q.recess!) {
    const dx = x - ax, dz = z - az, s = dx * tx + dz * tz, out = dx * nx + dz * nz;
    if (out <= 0.1 && out >= -12 && out >= depth - 0.3 && s >= s0 - 0.1 && s <= s1 + 0.1 && y >= lo && y < hi) return true;
  }
  return false;
}

function roofAt(q: RecMass, x: number, z: number) {
  const g = q.grid;
  if (!g) return q.roof;
  const i = Math.min(g.w - 1, Math.max(0, Math.round((x - g.x) / g.d))), j = Math.min(g.h.length / g.w - 1, Math.max(0, Math.round((z - g.z) / g.d)));
  return g.h[j * g.w + i];
}

const SHY = /^(canopy|roof|carport|shelter|gazebo|skybridge|underground)$/;

export function modelColliders(ctx: Ctx) {
  const found = new Map<string, Any>();
  let scanned = -Infinity;
  return (tag: string): Any => {
    let c = found.get(tag);
    if ((!c || !c.isValid()) && performance.now() - scanned > 2000) {
      scanned = performance.now(); found.clear();
      const ph = ctx.physics;
      ph.world.forEachCollider((k) => {
        const t = ph.tagOf(k);
        if (!t?.id || (t.kind !== 'building' && t.kind !== 'landmark') || k.shapeType() !== ph.R.ShapeType.TriMesh) return;
        const was = found.get(t.id);
        if (!was || (k.indices()?.length ?? 0) > (was.indices()?.length ?? 0)) found.set(t.id, k);
      });
      c = found.get(tag);
    }
    return c ?? null;
  };
}

export function buildingsService(ctx: Ctx, D: Any = {}, detail?: Detail, colliderOf = modelColliders(ctx)) {
  const ents = new Map<string, Entrance[]>(Object.entries(D.entrances ?? {}));
  const hidden = new Set<string>(), claimed = new Set<string>(D.claimed ?? []), covered = new Set<string>(D.covered ?? []);
  const gone = (id: string) => claimed.has(id) || covered.has(id);
  const recOf = (id: string): RecBuilding | undefined => { const o = detail?.of(id); return o && madeOf(detail, o[0])?.recs[o[1]]; };

  const C = 64, key = (i: number, j: number) => (i + 4096) * 8192 + (j + 4096);
  const volsOf = (c: Cell): Map<number, Vol[]> | undefined => {
    const m = madeOf(detail, c);
    if (!m || m.vols) return m?.vols;
    const cells = (m.vols = new Map<number, Vol[]>());
    for (const r of m.recs as (RecBuilding & { id: string })[]) {
      const b = ctx.geo.buildings.get(r.id);
      if (!b || !r.masses?.length) continue;
      const masses = r.masses.map((q) => ({ ...q, ...boundsOf(q.poly[0]) }));
      const v: Vol = { b, masses, minX: Math.min(...masses.map((q) => q.minX)), minZ: Math.min(...masses.map((q) => q.minZ)), maxX: Math.max(...masses.map((q) => q.maxX)), maxZ: Math.max(...masses.map((q) => q.maxZ)) };
      for (let i = Math.floor(v.minX / C); i <= Math.floor(v.maxX / C); i++) for (let j = Math.floor(v.minZ / C); j <= Math.floor(v.maxZ / C); j++) {
        const k = key(i, j), l = cells.get(k);
        if (l) l.push(v); else cells.set(k, [v]);
      }
    }
    return cells;
  };
  const at = (x: number, z: number): Vol[] => {
    if (!detail) return [];
    let out: Vol[] | undefined;
    for (const c of detail.under(x, z)) {
      if (x < c.box[0] || z < c.box[1] || x > c.box[2] || z > c.box[3]) continue;
      const l = volsOf(c)?.get(key(Math.floor(x / C), Math.floor(z / C)));
      if (l) out = out ? out.concat(l) : l;
    }
    return out ?? [];
  };

  if (detail?.cells.length) {
    const inside = (x: number, z: number) => detail.covers(x, z);
    const owned = new Set<string>();
    for (const m of (D.models ?? []) as { ids: string[]; tag: string }[]) {
      for (const id of m.ids) owned.add(id);
      const p = ctx.geo.buildings.get(m.ids[0])?.polygon?.[0]?.[0];
      if (!p || ![[0, 0], [100, 0], [-100, 0], [0, 100], [0, -100]].some(([dx, dz]) => inside(p[0] + dx, p[1] + dz))) continue;
      spawnGuard(ctx).useModel(m.ids, () => colliderOf(m.tag));
    }
    usePavedFloors(ctx.services, (x, y, z) => {
      for (const v of at(x, z)) {
        if (!inBox(v, x, z) || claimed.has(v.b.id)) continue;
        for (const q of v.masses) if (q.hollows) for (const h of q.hollows) if (!h.road && y < h.top && y > h.floor - 2 && inPieces(h, x, z) && inBox(q, x, z) && inPolygon(q.poly, x, z)) return true;
      }
      return false;
    });
    spawnGuard(ctx).useGenerated((x, y, z) => {
      const vols = at(x, z);
      if (!inside(x, z) || (!vols.length && detail.under(x, z).some((c) => !c.bytes && x >= c.box[0] && z >= c.box[1] && x <= c.box[2] && z <= c.box[3]))) {
        if (!ctx.geo.buildingAt(x, z)) return null;
        return ctx.geo.buildingsNear(x, z, 0).find((b) => !owned.has(b.id) && !SHY.test(b.kind ?? '') && y < b.baseY + b.height - 0.6 && inPolygon(b.polygon, x, z)) ?? null;
      }
      for (const v of vols) {
        if (!inBox(v, x, z) || claimed.has(v.b.id)) continue;
        for (const q of v.masses) {
          if (q.open || (!q.grounded && y + 1.2 < q.y0) || !inBox(q, x, z) || !inPolygon(q.poly, x, z)) continue;
          if (y > Math.min(q.y1, q.eave) - 0.6 && !(y < roofAt(q, x, z) - 0.6)) continue;
          const h = q.hollows?.find((o) => inPieces(o, x, z));
          if (h && y < h.top - 0.5) continue;
          if (q.recess && recessed(q, x, y, z)) continue;
          return v.b;
        }
      }
      return null;
    });
  }

  const entrances = (b: Building): Entrance[] => ents.get(b.id) ?? b.entrances;
  const indexOf = (id: string, e: Entrance) => {
    const l = ents.get(id) ?? ctx.geo.buildings.get(id)?.entrances ?? [];
    const i = l.indexOf(e);
    return i >= 0 ? i : l.findIndex((o) => o.at && e.at && gap(o.at, e.at) < 0.01);
  };
  const doorOf = (id: string, e: Entrance) => {
    const r = recOf(id);
    if (!r?.doors) return undefined;
    const i = indexOf(id, e);
    return (i >= 0 && r.doors.find((d) => d.i === i)) || null;
  };
  const hosts: Any[] = (D.hosts ?? []).flatMap(([id, room]: [string, number]) => { const building = ctx.geo.buildings.get(id); return building ? [{ building, room }] : []; });
  const drives = new Map<string, Any[]>();
  const facade = (id: string): Facade | undefined => {
    const o = detail?.of(id), f = o && detail!.faces(o[0]);
    if (!o || !f) return undefined;
    const seen: Map<number, Facade | undefined> = (o[0].seen ??= new Map());
    if (!seen.has(o[1])) seen.set(o[1], facadeOf(f.buildings[o[1]]));
    return seen.get(o[1]);
  };
  links.facades = {
    surroundings: ((b: Building) => ({ buildings: [b], businesses: [], roads: [], fronts: [] })) as Any,
    *readingFacade(S: Any) { return facadeGlass(facade(S.buildings[0].id)); },
  };

  return {
    claim(id: string) { claimed.add(id); },
    setHidden(id: string, h: boolean) { if (h) hidden.add(id); else hidden.delete(id); },
    setCovered: noop,
    entrances,
    isHidden: (id: string) => hidden.has(id),
    hiddenShape: stub('buildings.hiddenShape', undefined),
    drawsDoor: (id: string, e: Entrance) => (gone(id) ? true : recOf(id) ? !!doorOf(id, e) : undefined),
    doorSill(id: string, e: Entrance) {
      if (gone(id)) return null;
      const d = doorOf(id, e);
      return d ? { at: on(d, d.s, d.seat), y: d.y, face: [d.n[0], d.n[1]], width: d.w } : d;
    },
    drawnLeaves(id: string, p: XZ, from: XZ) {
      const doors = gone(id) ? undefined : recOf(id)?.doors;
      if (!doors) return undefined;
      let o: RecDoor | undefined, least = 4;
      for (const d of doors) { const g = Math.min(gap(d.src, p), gap(on(d, d.s, d.seat + 0.1), p)); if (g < least) { least = g; o = d; } }
      if (!o) return null;
      const ways = o.w < 1.5 ? 1 : Math.max(1, Math.round(o.w / 2.2)), width = o.w / ways;
      let best = on(o, o.s - o.w / 2 + width / 2, o.seat + 0.1);
      for (let i = 1; i < ways; i++) { const q = on(o, o.s - o.w / 2 + width * (i + 0.5), o.seat + 0.1); if (gap(q, from) < gap(best, from)) best = q; }
      return { at: best, yaw: yawFromDir(o.n[0], o.n[1]), width, y: o.y, leaf: o.leaf };
    },
    movedDoorstep(id: string, e: Entrance) {
      if (gone(id)) return null;
      const r = recOf(id), s = r?.steps;
      return s ? s[indexOf(id, e)] ?? null : !r && detail?.knows(id) ? undefined : null;
    },
    drawnDoor(id: string, p: XZ) {
      const l = gone(id) ? undefined : recOf(id)?.drawn;
      if (!l) return null;
      const es = ents.get(id) ?? ctx.geo.buildings.get(id)?.entrances ?? [];
      let best: Any = null, least = 1;
      es.forEach((e, i) => { const g = gap(e.at, p); if (g < least && l[i]) { least = g; best = l[i]; } });
      return best;
    },
    roofHeight(x: number, z: number) {
      let best: number | undefined;
      for (const v of at(x, z)) {
        if (!inBox(v, x, z) || claimed.has(v.b.id)) continue;
        for (const q of v.masses) if (inBox(q, x, z) && inPolygon(q.poly, x, z)) { const y = roofAt(q, x, z); if (best === undefined || y > best) best = y; }
      }
      return best;
    },
    driveInHosts: () => hosts.filter((h) => !claimed.has(h.building.id)),
    driveIns(id: string) {
      if (gone(id)) return [];
      let l = drives.get(id);
      if (!l) drives.set(id, (l = (D.drives?.[id] ?? []).map((d: Any) => ({ ...d, building: ctx.geo.buildings.get(id) }))));
      return l;
    },
    shell: (id: string) => (gone(id) || hidden.has(id) ? undefined : shellOf(facade(id))),
    groundFloor: (id: string, q: Any, _fronts?: Any, reach?: number) => (claimed.has(id) ? undefined : groundFloor(facade(id), q, reach)),
    signWall: (id: string, q: Any, _fronts: Any, lo: number, hi: number) => (claimed.has(id) ? undefined : signWall(facade(id), q, lo, hi)),
    groundWalls: (id: string) => (gone(id) ? undefined : groundWalls(facade(id))),
    warmGroundWalls: () => true,
    settleTextures: async () => {},
    textureStats: () => ({ budget: 0, used: 0, pending: 0, resident: [], near: [] }),
    detail: none('buildings.detail'),
  };
}
