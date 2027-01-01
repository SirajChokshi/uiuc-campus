import * as THREE from 'three/webgpu';
import type { XZ } from '../core/data.ts';
import { boundsOf, inPolygon } from '../core/geo.ts';
import type { Ctx } from '../core/types.ts';
import type { Any } from './api.ts';
import { RAPIER } from '../core/physics.ts';
import type { Detail } from './things-detail.ts';
import { Grid, madeOf, miss, none, noop, stub } from './things-kit.ts';

const gather = (detail: Detail | undefined, k: string, x: number, z: number, r: number): Any[] => (detail ? detail.around(x, z, r).flatMap((c) => madeOf(detail, c)?.[k] ?? []) : []);

export function natureService(D: Any = {}, detail?: Detail) {
  const trees: Any[] = D.trees ?? [];
  const grid = new Grid(trees), beds: Map<string, Any[]> = D.beds ?? new Map();
  const count = D.count ?? trees.length, bySource = D.bySource ?? { data: 0, survey: 0, inferred: 0 };
  return {
    season: 'summer',
    treeCount: count,
    treesNear: (x: number, z: number, r: number) => grid.near(x, z, r),
    canopyAt(x: number, z: number) {
      let c = 0;
      grid.each(x, z, 14, (t) => { const d = Math.hypot(t.x - x, t.z - z); if (d <= 14) c += Math.max(0, 1 - d / t.radius) * 1.5; });
      return Math.min(1, c);
    },
    shrubsAround(x: number, z: number) {
      const out: Any[] = [];
      for (const c of detail?.around(x, z, 8) ?? []) madeOf(detail, c)?.shrubs.each(x, z, 8, (s: Any) => { if (Math.abs(s.x - x) <= 8 && Math.abs(s.z - z) <= 8) out.push(s); });
      return out;
    },
    startle: stub('nature.startle', undefined),
    keepLawnOff: noop,
    clearGround: noop,
    bedsOf: (b: Any) => beds.get(b.id) ?? [],
    plantingOf: () => { miss('nature.plantingOf'); return { beds: [], open: noop }; },
    shrubsNear: none('nature.shrubsNear'),
    stats: () => ({ trees: count, bySource, drawn: [0, 0, 0], plants: 0, grass: 0, colliders: 0, squirrels: 0, birds: 0, drawCalls: 0, triangles: 0, streamed: { models: 0, coarse: 0, fine: 0, loading: 0 }, assets: [] }),
  };
}

export function heroesService(D: Any = {}) {
  const list: Any[] = (D.list ?? []).map((h: Any) => ({ ...h, lod: -1, object: null, triangles: 0, drawCalls: 0 }));
  const byId = new Map(list.map((h) => [h.id, h])), by = new Map<string, Any>();
  for (const [b, h] of Object.entries(D.by ?? {})) if (byId.has(h)) by.set(b, byId.get(h));
  const C = D.clearance ?? {}, ids = new Set<string>(C.ids ?? []);
  const zones = new Map<string, Any[]>(), bare: XZ[][] = [];
  for (const [ring, what] of (C.zones ?? []) as [XZ[], string[]][]) {
    const q = { ring: [ring], b: boundsOf(ring) };
    if (what.includes('grass')) bare.push(ring);
    for (const w of what) { const l = zones.get(w); if (l) l.push(q); else zones.set(w, [q]); }
  }
  const hides = (id: string | undefined) => id !== undefined && ids.has(id);
  const insets: Any[] = (D.insets ?? []).map((i: Any) => ({ ...i, shown: true }));
  const cuts = insets.flatMap((i) => i.volumes.map((v: Any) => ({ ...v, p: [v.polygon], b: boundsOf(v.polygon) })));
  const inside = (q: Any, x: number, z: number) => x >= q.b.minX && x <= q.b.maxX && z >= q.b.minZ && z <= q.b.maxZ;
  return {
    list,
    get: (id: string) => by.get(id),
    stats: () => ({ heroes: list.length, shown: 0, triangles: 0, drawCalls: 0, memory: 0, loaded: 0, loading: 0, budget: { triangles: 0, drawCalls: 0, memory: 0 } }),
    diagnose: () => ({ busy: 0, queued: 0, holding: 0, booted: true, abandoned: 0, repairs: 0, faults: { count: 0, last: '' }, heroes: [] }),
    history: () => [],
    problems: [],
    clearance: {
      bare, sites: C.sites ?? [], hides,
      clears(what: string, x: number, z: number, id?: string) {
        if (hides(id)) return true;
        const l = zones.get(what);
        if (l) for (const q of l) if (inside(q, x, z) && inPolygon(q.ring, x, z)) return true;
        return false;
      },
    },
    insets,
    cuts: (x: number, y: number, z: number) => cuts.some((v) => y >= v.bottom && y <= v.top && inside(v, x, z) && inPolygon(v.p, x, z)),
  };
}

export function floorOver(e: { x: number; z: number; yaw: number; y: number }, p: { x: number; y: number; z: number }, down: (x: number, y: number, z: number) => number, terrain: (x: number, z: number) => number) {
  if (e.y - p.y < 1) return undefined;
  const dx = -Math.sin(e.yaw), dz = -Math.cos(e.yaw), rx = p.x - e.x, rz = p.z - e.z, ahead = rx * dx + rz * dz;
  if (ahead < 0 || ahead > 12 || Math.abs(rz * dx - rx * dz) > 2) return undefined;
  let f = e.y;
  for (let d = Math.min(0.6, ahead); ; d = Math.min(ahead, d + 0.5)) {
    const t = down(p.x + dx * (d - ahead), f + 0.6, p.z + dz * (d - ahead));
    if (t === Infinity) return undefined;
    f += 0.6 - t;
    if (d >= ahead) break;
  }
  return f - Math.max(p.y, terrain(p.x, p.z)) > 1 ? f : undefined;
}

export function landmarksService(ctx: Ctx, D: Any = {}, colliderOf: (tag: string) => Any = () => null) {
  const raised: { x: number; z: number; yaw: number; y: number; c: () => Any }[] = (D.raised ?? []).map((r: Any) => ({ ...r, c: () => colliderOf(r.tag) }));
  const ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  const lift = (p: { x: number; y: number; z: number }) => {
    for (const r of raised) {
      if (r.y - p.y < 1 || Math.abs(r.x - p.x) > 13 || Math.abs(r.z - p.z) > 13) continue;
      const c = r.c();
      if (!c?.isValid() || !c.isEnabled()) continue;
      const y = floorOver(r, p, (x, y0, z) => { ray.origin.x = x; ray.origin.y = y0; ray.origin.z = z; const t = c.castRay(ray, 1.4, true); return t < 0 ? Infinity : t; }, (x, z) => ctx.geo.height(x, z));
      if (y !== undefined) return y;
    }
    return undefined;
  };
  ctx.events.on('player:teleport', (p: Any) => {
    const S = ctx.services as Any, player = S.player;
    if (!player || player.mode !== 'foot' || S.interiors?.inside) return;
    const y = lift(p);
    if (y !== undefined) void player.teleport(p.x, p.z, player.yaw, y);
  });
  const list: Any[] = (D.list ?? []).map((l: Any) => ({ ...l, lod: -1, triangles: 0, hidden: false }));
  const byKey = new Map(list.map((l) => [l.key, l]));
  const names = new Map<string, Any>(Object.entries(D.names ?? {}).map(([k, v]) => [k, byKey.get(v as string)]));
  return {
    list, detail: [],
    get: (k: string) => names.get(k),
    buildings: (k: string) => D.buildings?.[k] ?? [],
    origin: (k: string) => D.origin?.[k],
    setCovered: noop, lendLamps: noop, replaceCollider: noop,
    raiseOn(l: Any[], c: Any) { for (const e of l) if (e.doorY !== undefined) raised.push({ x: e.at[0], z: e.at[1], yaw: e.yaw, y: e.doorY, c: () => c }); },
    fitEntrances: (l: Any[]) => { miss('landmarks.fitEntrances'); return l; },
  };
}

const isOpen = (h: [number, number][], t: number) => h.some(([a, b]) => (t >= a && t < b) || (t + 24 >= a && t + 24 < b) || (t - 24 >= a && t - 24 < b));

export function signageService(ctx: Ctx, D: Any = {}, detail?: Detail) {
  const biz = new Map<string, Any>((ctx.data.businesses ?? []).map((b) => [b.id, b]));
  const all: Any[] = [], byId = new Map<string, Any>(), byB = new Map<string, Any[]>(), hours = new Map<string, [number, number][]>();
  for (const { id, open, business, ...f } of (D.all ?? []) as Any[]) {
    const s = { business: biz.get(id) ?? business ?? { id }, ...f };
    all.push(s); byId.set(id, s); hours.set(id, open ?? []);
    if (f.buildingId) { const l = byB.get(f.buildingId); if (l) l.push(s); else byB.set(f.buildingId, [s]); }
  }
  const grid = new Grid(all.map((s) => ({ x: s.door[0] as number, z: s.door[1] as number, s })), 32);
  return {
    all,
    get: (id: string) => byId.get(id),
    forBuilding: (id: string) => byB.get(id) ?? [],
    near: (x: number, z: number, r: number) => grid.near(x, z, r).map((p) => p.s),
    isOpen: (id: string, h: number = (ctx.services as Any).env?.time ?? 12) => { const o = hours.get(id); return !!o && isOpen(o, h); },
    loose: (x: number, z: number, r = 80) => gather(detail, 'loose', x, z, r),
    setHidden: noop,
    meetDoor: stub('signage.meetDoor', undefined),
    plan: none('signage.plan'),
    survey: none('signage.survey'),
  };
}

export function streetlifeService(D: Any = {}, detail?: Detail) {
  const list = (D.items ?? []) as Any[], grid = new Grid<Any>(list);
  const byKind: Record<string, number> = {};
  for (const i of list) byKind[i.kind] = (byKind[i.kind] ?? 0) + 1;
  const near = (x: number, z: number, r: number) => grid.near(x, z, r);
  return {
    near, laidOut: near, setVisible: noop,
    loose: (x: number, z: number, r = 80) => gather(detail, 'clutter', x, z, r),
    stats: () => ({ placed: list.length, drawn: 0, calls: 0, triangles: 0, shadowTriangles: 0, colliders: 0, models: 0, byKind }),
  };
}

export function dressingService(D: Any = {}, detail?: Detail) {
  return {
    views: D.views ?? [],
    stats: () => ({ items: 0, cells: 0, meshes: 0, triangles: 0, colliders: 0, zones: {} }),
    setVisible: noop,
    settle: async (x: number, z: number) => { await detail?.load(x, z, 200); },
    near: (x: number, z: number, r: number) => gather(detail, 'dressing', x, z, r).filter((p) => (p.x - x) ** 2 + (p.z - z) ** 2 <= r * r),
    unhang: stub('dressing.unhang', null),
    covers: none('dressing.covers'),
  };
}

export function decalsService() {
  const group = () => ({
    count: 0, visible: true,
    add: stub('decals.add', null), ground: stub('decals.ground', null), track: stub('decals.track', 0),
    scatter: stub('decals.scatter', 0), cast: stub('decals.cast', null), clear: noop,
  });
  return {
    available: false, list: () => [], pick: () => null, group, atlas: async () => null,
    stats: () => ({ placed: 0, drawn: 0, drawCalls: 0, resolution: 0, bytes: 0 }),
  };
}

export function materialsService(D: Any = {}) {
  const infos = new Map<string, Any>();
  for (const [k, i] of Object.entries<Any>(D.info ?? {})) infos.set(k, { ...i, color: new THREE.Color(...(i.color as [number, number, number])) });
  const plain = { key: 'concrete', tileSize: [2, 2], color: new THREE.Color(0.5, 0.5, 0.5), roughness: 0.8, metalness: 0 };
  const resolve = (k: string) => infos.get(k)?.key;
  const info = (k: string) => infos.get(k) ?? plain;
  const clone = (k: string, o: Any = {}) => {
    const i = info(k), m = new THREE.MeshStandardNodeMaterial({ color: o.color ?? i.color, roughness: i.roughness, metalness: i.metalness, vertexColors: !!o.vertexColors });
    m.name = i.key;
    if (o.opacity !== undefined && o.opacity < 1) { m.opacity = o.opacity; m.transparent = true; }
    return m;
  };
  const shared = new Map<string, THREE.MeshStandardNodeMaterial>();
  const get = (k: string, o?: Any) => {
    const id = k + (o ? JSON.stringify(o) : '');
    let m = shared.get(id);
    if (!m) shared.set(id, (m = clone(k, o)));
    return m;
  };
  const surfaceOf = (k: string) => ({ ...info(k), id: k, title: k, group: k, family: 'other', variant: 0, scanned: false });
  const fill = (n: number, v: number[]) => { const a = new Uint8Array(n * n * 4); for (let i = 0; i < a.length; i += 4) a.set(v, i); return a; };
  return {
    get, clone, resolve, info,
    buildingMaterials: () => [],
    forBuilding: async () => ({ get, clone, resolve, info, own: [], find: () => undefined, release: noop }),
    uploaded: () => undefined,
    surfaces: none('materials.surfaces'),
    matchSurface: (k: string) => { miss('materials.matchSurface'); return surfaceOf(k); },
    surface: stub('materials.surface', undefined),
    surfacePixels: async (k: string, o: Any = {}) => {
      miss('materials.surfacePixels');
      const i = surfaceOf(k), n = Math.min(o.resolution ?? 64, 64), c = i.color.clone().convertLinearToSRGB();
      return { info: i, size: n, ormSize: n, albedo: fill(n, [c.r * 255, c.g * 255, c.b * 255, 255]), normal: fill(n, [128, 128, 255, 255]), orm: fill(n, [255, i.roughness * 255, i.metalness * 255, 128]), height: new Uint8Array(n * n).fill(128), color: i.color, roughness: i.roughness, metalness: i.metalness };
    },
    settle: async () => {},
    streamStats: () => ({ budget: 0, used: 0, minResolution: 0, maxResolution: 0, pending: 0, resident: [] }),
  };
}
