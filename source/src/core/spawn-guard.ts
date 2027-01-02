import type { Area, Bounds, Building, Entrance, Polygon, Road, XZ } from './data.ts';
import { BAND_TOWER, isBandTower } from './band-tower-id.ts';
import { inClosedBay } from './band-tower-walk.ts';
import { boundsOf, inPolygon, isDrivable, SpatialHash, yawForward, yawFromDir, type Geo } from './geo.ts';
import { climbsOut } from './ntrap/stairs-out.ts';
import { RAPIER, type V3 } from './physics.ts';


export interface GuardSpot extends V3 { yaw?: number }
type Door = Entrance & { doorY?: number };
export type Intent = 'indoor' | 'outdoor' | 'resume';

export interface Footing {
  groundY(x: number, z: number): number;
  stand(x: number, y: number, z: number, up: number, down: number): number | undefined;
  clear?(a: V3, b: V3): boolean;
  trapped?(x: number, y: number, z: number): boolean;
}

interface Modelled {
  buildings: Building[];
  collider: () => RAPIER.Collider | null;
  of?: RAPIER.Collider;
  box: Bounds; top: number; far: number;
  roofless?: boolean;
  shut?: Map<number, number>;
}
interface Roomed {
  building: Building; box: Bounds;
  holds(x: number, y: number, z: number): boolean;
}

interface World {
  geo: Geo;
  data: { manifest?: { bounds: Bounds }; areas?: Area[] };
  services: {
    buildings?: { entrances?(b: Building): Entrance[]; isHidden?(id: string): boolean };
    interiors?: { inside: { building?: Building; interior?: { floors?: { outline?: Polygon; rooms?: { polygon?: Polygon }[] }[] } } | null };
    homes?: { current: unknown };
  };
}

const CHEST = 1.2;
const DIRS: XZ[] = Array.from({ length: 32 }, (_, i) => { const a = (((i * 13) % 32) / 32) * Math.PI * 2 + 0.05; return [Math.cos(a), Math.sin(a)]; });
const STEPS: XZ[] = [[1.8, 0], [1.3, 0], [2.5, 0], [1.8, 1], [1.8, -1], [0.9, 0], [3.5, 0], [2.5, 2.2], [2.5, -2.2], [5, 0], [7, 0]];
const SHY = /^(canopy|roof|carport|shelter|gazebo|skybridge|underground)$/;
const dist = (a: XZ, x: number, z: number) => Math.hypot(a[0] - x, a[1] - z);
const inBox = (b: Bounds, x: number, z: number, m = 0) => x >= b.minX - m && x <= b.maxX + m && z >= b.minZ - m && z <= b.maxZ + m;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class SpawnGuard {
  private w: World;
  private generated: ((x: number, y: number, z: number) => Building | null) | null = null;
  private models: Modelled[] = [];
  private owned = new Set<string>();
  private roomed: Roomed[] = [];
  private ray: RAPIER.Ray | null = null;
  private water: SpatialHash<Polygon> | null = null;
  private within = new WeakMap<object, Bounds>();

  constructor(w: World) { this.w = w; }

  useGenerated(solid: (x: number, y: number, z: number) => Building | null) { this.generated = solid; }

  useModel(ids: readonly string[], collider: () => RAPIER.Collider | null) {
    const buildings = ids.map((id) => this.w.geo.buildings.get(id)).filter((b): b is Building => !!b?.polygon?.[0]?.length);
    if (!buildings.length) return;
    this.models.unshift({ buildings, collider, box: boundsOf(buildings.flatMap((b) => b.polygon[0])), top: 0, far: 0 });
    for (const b of buildings) this.owned.add(b.id);
  }

  useOpen(building: Building, reach: XZ[], holds: Roomed['holds']) {
    this.roomed.push({ building, box: boundsOf([...reach, ...(building.polygon?.[0] ?? [])]), holds });
    this.owned.add(building.id);
  }

   
  inside(x: number, y: number, z: number, open = false): Building | null {
    if ((this.w.services as { heroes?: { cuts?(x: number, y: number, z: number): boolean } } | undefined)?.heroes?.cuts?.(x, y + 1, z)) return null;
    const tower = this.towerBay(x, y, z);
    if (tower) return tower;
    const gen = this.generated ? this.generated(x, y, z) : this.plain(x, y, z);
    if (gen && !isBandTower(gen.id)) return gen;
    if (!open) for (const r of this.roomed) if (inBox(r.box, x, z) && (r.holds(x, y, z) || r.holds(x, y + 1, z))) return r.building;
    for (const m of this.models) {
      const c = this.shape(m);
      if (c && inBox(m.box, x, z) && y < m.top - 1 && this.holds(m, c, x, y, z)) return m.buildings.find((b) => inPolygon(b.polygon, x, z)) ?? m.buildings[0];
    }
    return null;
  }

  private towerBay(x: number, y: number, z: number) {
    const b = this.w.geo.buildings?.get(BAND_TOWER), ring = b?.polygon[0];
    if (!b || !ring?.length) return null;
    const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]);
    return inClosedBay(x - (Math.min(...xs) + Math.max(...xs)) / 2, y - b.baseY, z - (Math.min(...zs) + Math.max(...zs)) / 2) ? b : null;
  }

  private plain(x: number, y: number, z: number) {
    if (!this.w.geo.buildingAt(x, z)) return null;
    return this.w.geo.buildingsNear(x, z, 0).find((b) => !this.owned.has(b.id) && !SHY.test(b.kind ?? '') && y < b.baseY + b.height - 0.6 && inPolygon(b.polygon, x, z)) ?? null;
  }

  private shape(m: Modelled) {
    const c = m.collider();
    if (!c || !c.isValid() || !c.isEnabled()) return null;
    if (m.of !== c) {
      const v = c.vertices?.();
      m.of = c; m.roofless = undefined; m.shut = undefined; m.top = Infinity;
      if (v?.length) {
        const b = { minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity };
        m.top = -Infinity;
        for (let i = 0; i < v.length; i += 3) {
          if (v[i] < b.minX) b.minX = v[i]; if (v[i] > b.maxX) b.maxX = v[i];
          if (v[i + 1] > m.top) m.top = v[i + 1];
          if (v[i + 2] < b.minZ) b.minZ = v[i + 2]; if (v[i + 2] > b.maxZ) b.maxZ = v[i + 2];
        }
        m.box = b;
      }
      m.far = Math.hypot(m.box.maxX - m.box.minX, m.box.maxZ - m.box.minZ) + 2;
    }
    return c;
  }

  private cast(c: RAPIER.Collider, x: number, y: number, z: number, dx: number, dy: number, dz: number, max: number) {
    const r = (this.ray ??= new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }));
    r.origin.x = x; r.origin.y = y; r.origin.z = z; r.dir.x = dx; r.dir.y = dy; r.dir.z = dz;
    const t = c.castRay(r, max, true);
    return t < 0 ? Infinity : t;
  }

  private roofed(m: Modelled, c: RAPIER.Collider, x: number, y: number, z: number) {
    return this.cast(c, x, y + CHEST, z, 0, 1, 0, Math.min(400, m.top - y + 1)) < Infinity;
  }
  private walled(m: Modelled, c: RAPIER.Collider, x: number, y: number, z: number) {
    for (const [dx, dz] of DIRS) if (this.cast(c, x, y + CHEST, z, dx, 0, dz, m.far) === Infinity) return false;
    return true;
  }

  private holds(m: Modelled, c: RAPIER.Collider, x: number, y: number, z: number) {
    if (y >= m.top - 1) return false;
    if (this.roofed(m, c, x, y, z)) return this.walled(m, c, x, y, z) && !this.leadsOut(m, c, x, y, z) && !climbsOut(this.w.geo, c, x, y, z, (px, py, pz) => !this.walled(m, c, px, py, pz));
    if (!m.buildings.some((b) => inPolygon(b.polygon, x, z)) || !this.walled(m, c, x, y, z)) return false;
    return (m.roofless ??= this.bare(m, c));
  }

  private bare(m: Modelled, c: RAPIER.Collider) {
    let n = 0, roof = 0;
    const b = m.buildings[0], o = boundsOf(b.polygon[0]);
    for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) {
      const x = o.minX + ((i + 0.5) / 12) * (o.maxX - o.minX), z = o.minZ + ((j + 0.5) / 12) * (o.maxZ - o.minZ);
      if (!inPolygon(b.polygon, x, z)) continue;
      n++; if (this.roofed(m, c, x, this.w.geo.height(x, z), z)) roof++;
    }
    return n > 0 && roof < n * 0.3;
  }

  private leadsOut(m: Modelled, c: RAPIER.Collider, x: number, y: number, z: number) {
    const S = 1.5, REACH = 9, col = (px: number, pz: number) => Math.floor(px / 3) * 8192 + Math.floor(pz / 3);
    const shut = (m.shut ??= new Map());
    const known = shut.get(col(x, z));
    if (known !== undefined && Math.abs(known - y) < 1) return false;
    const seen = new Set<number>([0]), todo: [number, number, number][] = [[0, 0, y]];
    for (let n = 0; n < todo.length; n++) {
      const [i, j, h] = todo[n], px = x + i * S, pz = z + j * S;
      if (n && !this.walled(m, c, px, h, pz)) return true;
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const u = i + a, v = j + b, k = u * 64 + v;
        if (seen.has(k) || u * u + v * v > REACH * REACH) continue;
        if (this.cast(c, px, h + 1, pz, a, 0, b, S) < Infinity || this.cast(c, px, h + 0.55, pz, a, 0, b, S) < Infinity || this.cast(c, px, h + 1.6, pz, a, 0, b, S) < Infinity) continue;
        if (this.cast(c, px + b * 0.25, h + 1, pz + a * 0.25, a, 0, b, S) < Infinity || this.cast(c, px - b * 0.25, h + 1, pz - a * 0.25, a, 0, b, S) < Infinity) continue;
        const nx = x + u * S, nz = z + v * S, d = this.cast(c, nx, h + 0.6, nz, 0, -1, 0, 1.8);
        const g = this.w.geo.height(nx, nz), next = d < Infinity ? Math.max(g, h + 0.6 - d) : g;
        if (h - next > 1.2 || next - h > 0.9) continue;
        seen.add(k); todo.push([u, v, next]);
      }
    }
    if (shut.size > 4000) shut.clear();
    const whole = todo.every(([i, j]) => i * i + j * j < (REACH - 1) ** 2);
    for (const [i, j, h] of whole ? todo : todo.slice(0, 1)) shut.set(col(x + i * S, z + j * S), h);
    return false;
  }

   
  belongsIndoors(x: number, y: number, z: number, exact: boolean): boolean {
    const { interiors, homes } = this.w.services, st = interiors?.inside;
    if (!st) return !!homes?.current;
    const id = st.building?.id;
    if (st.building?.polygon?.[0]?.length && inBox(boundsOf(st.building.polygon[0]), x, z, 2) && exact) return true;
    const hit = this.inside(x, y, z);
    if (!hit || hit.id === id || this.w.services.buildings?.isHidden?.(hit.id)) return true;
    if (id && this.models.some((m) => m.buildings.includes(hit) && m.buildings.some((b) => b.id === id))) return true;
    let box = this.within.get(st);
    if (!box) {
      const pts: XZ[] = [...(st.building?.polygon?.[0] ?? [])];
      for (const f of st.interior?.floors ?? []) for (const q of [f?.outline, ...(f?.rooms ?? []).map((r) => r?.polygon)]) if (q?.[0]) pts.push(...q[0]);
      box = pts.length ? boundsOf(pts) : { minX: -Infinity, minZ: -Infinity, maxX: Infinity, maxZ: Infinity };
      this.within.set(st, box);
    }
    return exact && inBox(box, x, z, 10);
  }

  doors(b: Building): Door[] {
    let list: Door[] = [];
    const m = this.models.find((q) => q.buildings.includes(b));
    for (const o of m ? m.buildings : [b]) {
      try { list.push(...(this.w.services.buildings?.entrances?.(o) ?? o.entrances ?? [])); } catch { list = list.concat(o.entrances ?? []); }
    }
    return list.filter((e) => e?.at && Number.isFinite(e.at[0] + e.at[1]));
  }

  stairOver(b: Building, x: number, y: number, z: number): number | undefined {
    const m = this.models.find((q) => q.buildings.includes(b)), c = m && this.shape(m);
    if (!m || !c) return undefined;
    for (const e of this.doors(b)) {
      if (!Number.isFinite(e.doorY) || e.doorY! < y + 1) continue;
      const [fx, fz] = yawForward(e.yaw || 0), rx = x - e.at[0], rz = z - e.at[1], ahead = rx * fx + rz * fz;
      if (ahead < 0 || ahead > 12 || Math.abs(rz * fx - rx * fz) > 2) continue;
      let f = e.doorY!;
      for (let d = Math.min(0.6, ahead); ; d = Math.min(ahead, d + 0.5)) {
        const t = this.cast(c, e.at[0] + fx * d, f + 0.6, e.at[1] + fz * d, 0, -1, 0, 1.4);
        if (t === Infinity) break;
        f += 0.6 - t;
        if (d >= ahead) { if (f - y > 1 && !this.holds(m, c, e.at[0] + fx * d, f, e.at[1] + fz * d)) return f; break; }
      }
    }
    return undefined;
  }

  check(x: number, y: number, z: number, foot: Footing, o: { exact?: boolean; intent?: Intent; road?: boolean; noStair?: boolean } = {}): GuardSpot | null {
    if (o.intent === 'indoor') return null;
    const open = !!o.exact && !o.intent, S = this.w.services;
    if (!o.intent && !S.interiors?.inside && S.homes?.current) return null;
    if (!o.intent && S.interiors?.inside && this.belongsIndoors(x, y, z, !!o.exact)) return null;
    const b = this.inside(x, y, z, open);
    if (!b) return null;
    if (!o.exact && !o.noStair && !o.road && this.stairOver(b, x, y, z) !== undefined) return null;
    return this.outside(b, x, z, foot, o.road, y);
  }

  private open(x: number, y: number, z: number, m: number) {
    if (this.inside(x, y, z)) return false;
    if (!m) return true;
    if (m >= 1) for (const q of this.models) if (inBox(q.box, x, z, m)) {
      const c = this.shape(q);
      if (c && inBox(q.box, x, z, m)) for (let i = 0; i < 32; i += 4) if (this.cast(c, x, y + CHEST, z, DIRS[i][0], 0, DIRS[i][1], m + 0.4) < Infinity) return false;
    }
    for (const [dx, dz] of [[m, 0], [-m, 0], [0, m], [0, -m]]) { const g = this.generated ? this.generated(x + dx, y, z + dz) : this.plain(x + dx, y, z + dz); if ((g && !isBandTower(g.id)) || this.towerBay(x + dx, y, z + dz)) return false; }
    return true;
  }

  private fits(x: number, z: number) { const b = this.w.data.manifest?.bounds; return !b || inBox(b, x, z, -3); }
  private wet(x: number, z: number) {
    if (!this.water) {
      this.water = new SpatialHash<Polygon>(64);
      for (const a of this.w.data.areas ?? []) if (a?.kind === 'water' && a.polygon?.[0]?.length > 2) this.water.insert(a.polygon, boundsOf(a.polygon[0]));
    }
    return !!this.water.at(x, z)?.some((p) => inPolygon(p, x, z));
  }
  private busy(x: number, z: number) {
    return this.w.geo.roadsNear(x, z, 20, (r: Road) => (isDrivable(r) && r.kind !== 'service') || r.kind === 'rail').some((h) => !h.road.tunnel && h.dist < (h.road.width || 4) / 2 + 0.4);
  }

  private reach(x: number, z: number) { return this.w.geo.nearestRoad(x, z, 60, (r) => r.kind !== 'rail' && !r.tunnel)?.dist ?? 60; }

  outside(b: Building, x: number, z: number, foot: Footing, road = false, at?: number): GuardSpot {
    const traps: XZ[] = [];
    let spare: GuardSpot | null = null;
    const attempt = (px: number, pz: number, want: number | undefined, yaw: number, m: number, lax = false): GuardSpot | null => {
      if (!this.fits(px, pz)) return null;
      const g = foot.groundY(px, pz), y = want ?? g;
      if (!this.open(px, y, pz, m) || (want === undefined && this.wet(px, pz))) return null;
      const fy = foot.stand(px, y, pz, want === undefined ? 1.2 : 0.6, want === undefined ? 2.5 : 1.2);
      if (fy === undefined || (Math.abs(fy - y) > 0.5 && !this.open(px, fy, pz, 0))) return null;
      const s = { x: px, y: fy, z: pz, yaw: wrap(yaw) };
      if (lax) return s;
      if (!road && this.busy(px, pz)) { spare ??= s; return null; }
      if (traps.some((t) => dist(t, px, pz) < 2)) return null;
      if (traps.length < 6 && foot.trapped?.(px, fy, pz)) { traps.push([px, pz]); return null; }
      return s;
    };

    if (!road && at !== undefined) {
      for (const r of [0.4, 0.8]) for (let i = 0; i < 32; i += 4) {
        const [dx, dz] = DIRS[i];
        if (this.inside(x + dx * r, at, z + dz * r)) continue;
        const px = x + dx * (r + 0.8), pz = z + dz * (r + 0.8), raised = Math.abs(at - foot.groundY(px, pz)) > 1 ? at : undefined;
        const s = attempt(px, pz, raised, yawFromDir(dx, dz), 0.4);
        if (s) return s;
      }
    }
    if (!road) {
      const cost = (e: Door) => dist(e.at, x, z) + (e.main ? -8 : 0) + (e.kind === 'service' || e.door === 'overhead' ? 25 : 0);
      const doors = this.doors(b).sort((p, q) => cost(p) - cost(q)).slice(0, 8);
      for (const e of doors) {
        const yaw = Number.isFinite(e.yaw) ? e.yaw : 0, [fx, fz] = yawForward(yaw), raised = Number.isFinite(e.doorY) ? e.doorY : undefined;
        for (const [d, s] of STEPS) {
          const spot = attempt(e.at[0] + fx * d - fz * s, e.at[1] + fz * d + fx * s, raised, yaw, 0.3);
          if (spot && (s === 0 || !foot.clear || foot.clear({ x: e.at[0] + fx * 0.8, y: spot.y + 1, z: e.at[1] + fz * 0.8 }, { ...spot, y: spot.y + 1 }))) return spot;
        }
      }
    } else {
      const way = this.w.geo.nearestRoad(x, z, 200, (r) => isDrivable(r) && !r.tunnel && !r.bridge);
      if (way && !this.inside(way.x, foot.groundY(way.x, way.z), way.z)) for (const k of [0, 4, -4, 8, -8]) {
        const spot = attempt(way.x + way.dx * k, way.z + way.dz * k, undefined, yawFromDir(way.dx, way.dz), 2.5);
        if (spot) return spot;
      }
    }

    const m = this.models.find((q) => q.buildings.includes(b)), box = m?.box ?? boundsOf(b.polygon[0]);
    const range = Math.min(400, Math.max(Math.abs(box.minX - x), Math.abs(box.maxX - x), Math.abs(box.minZ - z), Math.abs(box.maxZ - z)) + 60);
    let first = -1, tries: { x: number; z: number; yaw: number; cost: number }[] = [];
    for (let r = 1; r <= range && (first < 0 || r <= first + 12); r += r < 10 ? 1 : r < 40 ? 2 : 5) {
      const n = Math.min(48, Math.max(12, Math.round(r * 2.5)));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2, px = x - Math.sin(a) * r, pz = z - Math.cos(a) * r;
        if (tries.length > 60 && r > first + 4) break;
        if (!this.open(px, this.w.geo.height(px, pz), pz, 1)) continue;
        if (first < 0) first = r;
        tries.push({ x: px, z: pz, yaw: a, cost: r + this.reach(px, pz) * 0.5 });
      }
    }
    tries = tries.sort((p, q) => p.cost - q.cost);
    for (const t of tries.slice(0, 40)) { const s = attempt(t.x, t.z, undefined, t.yaw, 1); if (s) return s; }
    if (spare) return spare;
    for (const t of tries.slice(0, 80)) { const s = attempt(t.x, t.z, undefined, t.yaw, 0, true); if (s) return s; }
    if (first >= 0) {
      for (let r = first + 15; r <= range + 200; r += 8) for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2, s = attempt(x - Math.sin(a) * r, z - Math.cos(a) * r, undefined, a, 1, true);
        if (s) return s;
      }
    }
    const t = tries[0] ?? { x: box.maxX + 3, z, yaw: yawFromDir(1, 0) };
    return { x: t.x, y: foot.groundY(t.x, t.z), z: t.z, yaw: wrap(t.yaw) };
  }
}


interface Hub { guard?: SpawnGuard; intent: { x: number; z: number; intent: Intent }[] }
const hubs = new WeakMap<object, Hub>();
const hub = (ctx: object) => { let h = hubs.get(ctx); if (!h) hubs.set(ctx, (h = { intent: [] })); return h; };

export function spawnGuard(ctx: World): SpawnGuard { return (hub(ctx).guard ??= new SpawnGuard(ctx)); }

export async function placing<T>(ctx: object, intent: Intent, x: number, z: number, go: () => Promise<T>): Promise<T> {
  const l = hub(ctx).intent, e = { x, z, intent };
  l.push(e);
  try { return await go(); } finally { l.splice(l.indexOf(e), 1); }
}
export function intentOf(ctx: object, x: number, z: number): Intent | undefined {
  const l = hubs.get(ctx)?.intent;
  return l?.length ? [...l].reverse().find((e) => e.x === x && e.z === z)?.intent : undefined;
}
