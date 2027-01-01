import type { Bounds, Building, Prop, XZ } from '../../core/data.ts';
import { boundsOf, centroid, isDrivable, ringArea, SpatialHash } from '../../core/geo.ts';
import type { TreeInfo } from '../nature/api.ts';
import { Rainfall } from './driving/rain.ts';
import { C } from './effects.ts';
import { HIT, MODE, TILE } from './pool.ts';
import { DECAL_LIFT, type Fx } from './system.ts';

interface Vent { x: number; y: number; z: number; phase: number; yaw: number }

const hashStr = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const box = (x: number, z: number) => ({ minX: x, maxX: x, minZ: z, maxZ: z });
function isVent(p: Prop) {
  const t = p.tags ?? {};
  return /(^|_)(steam|vent)(_|$)/i.test(p.kind) || t.manhole === 'steam' || t.substance === 'steam';
}

export class Ambient {
  private s: Fx;
  private rain: Rainfall;
  private vents = new SpatialHash<Vent>(64);
  private nearTrees: TreeInfo[] = [];
  private nearVents: Vent[] = [];
  private scanT = 0;
  private ventKey = '';
  private homes: { id: string; box: Bounds }[] = [];
  private p = { x: 0, y: 0, z: 0 };

  constructor(s: Fx) {
    this.s = s;
    this.rain = new Rainfall(s);
    const { data, geo } = s.ctx;
    let mapped = 0;
    for (const p of data.props ?? []) {
      if (!p.at || typeof p.kind !== 'string') continue;
      const [x, z] = p.at;
      if (isVent(p)) { this.addVent(x, geo.height(x, z), z, p.id, p.yaw ?? 0); mapped++; }
    }
    if (mapped >= 5) return;

    const plant = (data.buildings ?? []).find((b) => /abbott power plant/i.test(b.name ?? '') && b.polygon?.[0]?.length);
    const hub = plant ? centroid(plant.polygon[0]) : null;
    for (const h of data.homes ?? []) {
      const b = geo.buildings.get(h?.buildingId);
      if (b?.polygon?.[0]?.length) this.homes.push({ id: b.id, box: boundsOf(b.polygon[0]) });
    }
    for (const b of data.buildings ?? []) this.buildingVent(b, hub);
  }

  private addVent(x: number, y: number, z: number, id: string, yaw: number) {
    this.vents.insert({ x, y, z, phase: hashStr(id) * 100, yaw }, box(x, z));
  }

  private buildingVent(b: Building, hub: XZ | null) {
    const ring = b.polygon?.[0];
    if (!ring || ring.length < 3 || this.homes.some((h) => h.id === b.id)) return;
    const plant = b.kind === 'utility' && /power plant|steam/i.test(b.name ?? '');
    if (!plant && !['academic', 'dorm', 'library', 'dining', 'arena'].includes(b.kind)) return;
    if (!plant && !this.s.ctx.data.manifest.fixture && hashStr(b.id) > 0.35) return;
    if (Math.abs(ringArea(ring)) < 600) return;
    const [cx, cz] = centroid(ring);
    if (hub && (cx < hub[0] - 300 || cx > hub[0] + 2600 || cz < hub[1] - 1900 || cz > hub[1] + 1200)) return;
    const { geo } = this.s.ctx;
    const door = b.entrances?.[0]?.at ?? ring[0];
    const r = geo.nearestRoad(door[0], door[1], 90, isDrivable);
    if (!r || r.road.bridge || r.road.tunnel) return;
    let nx = -r.dz, nz = r.dx;
    if ((cx - r.x) * nx + (cz - r.z) * nz < 0) { nx = -nx; nz = -nz; }
    const along = (hashStr(b.id + 'a') - 0.5) * 16, off = r.road.width / 2 - 0.8;
    const q = geo.nearestRoad(r.x + r.dx * along, r.z + r.dz * along, 5, (o) => o === r.road) ?? r;
    const x = q.x + nx * off, z = q.z + nz * off;
    if (this.homes.some(({ box: o }) => Math.hypot(Math.max(o.minX - x, 0, x - o.maxX), Math.max(o.minZ - z, 0, z - o.maxZ)) < 30)) return;
    if (geo.buildingAt(x, z) || geo.roadsNear(x, z, 14, isDrivable).some((o) => o.road !== r.road)) return;
    if (this.vents.query(x, z, 40).length || !['asphalt', 'concrete'].includes(this.s.ctx.services.world?.surfaceAt(x, z) ?? 'asphalt')) return;
    this.addVent(x, geo.height(x, z), z, b.id, Math.atan2(q.dx, q.dz));
  }

  shake(x: number, z: number) {
    const t = this.nearTrees.find((q) => Math.hypot(q.x - x, q.z - z) < 2.5);
    if (t) this.s.fx.emit('leaves', { x: t.x, y: t.y + t.height * 0.55, z: t.z }, { count: Math.round(30 * this.s.fx.density), radius: t.radius * 0.7, floor: t.y });
  }

  get steaming(): readonly { x: number; y: number; z: number }[] { return this.nearVents; }

  reset() { this.scanT = 0.05; }

  update(dt: number) {
    const s = this.s;
    if (s.indoors || dt <= 0) return;
    if ((this.scanT -= dt) <= 0) {
      this.scanT = 0.5;
      this.nearTrees = (s.ctx.services.nature?.treesNear(s.cam.x, s.cam.z, 35) ?? []).filter((t) => !t.evergreen);
      this.nearVents = this.vents.query(s.cam.x, s.cam.z, s.q.range * 0.8).filter((v) => s.near(v.x, v.z, s.q.range * 0.8)).slice(0, 8);
      const key = this.nearVents.map((v) => v.phase).join();
      if (key !== this.ventKey) {
        this.ventKey = key;
        s.fx.decals.pin((put) => { for (const v of this.nearVents) put('grate', v.x, v.z, 0.9, v.yaw, (x, z) => s.ground(x, z, v.y) + DECAL_LIFT); });
      }
    }
    this.steam(dt);
    this.leaves(dt);
    if (s.rain > 0) this.rain.update(dt);
  }

  private steam(dt: number) {
    const s = this.s, fx = s.fx, w = s.weather;
    const vis = w === 'clear' ? 0.85 : w === 'snow' ? 1.3 : 1;
    for (const v of this.nearVents) {
      const pulse = 0.8 + 0.2 * Math.sin(s.ctx.time * 0.4 + v.phase);
      const n = fx.n(11 * pulse * Math.max(fx.density, 0.6) * fx.load * dt);
      if (!n) continue;
      this.p.x = v.x; this.p.z = v.z; this.p.y = s.ground(v.x, v.z, v.y);
      fx.emit('steam', this.p, { plume: true, count: n, scale: 1.1, alpha: vis * (0.7 + pulse * 0.4), stream: true, floor: this.p.y });
    }
  }

  private leaves(dt: number) {
    const s = this.s, fx = s.fx;
    if (!this.nearTrees.length || s.weather === 'snow' || s.snow > 0.4 || fx.chips.fill > 0.6) return;
    const rate = (0.4 * (0.6 + s.gust * 1.6) + (s.weather === 'storm' ? 8 : 0)) * Math.min(1, 0.3 + this.nearTrees.length / 8);
    const n = fx.n(rate * Math.max(fx.density, 0.6) * dt);
    for (let i = 0; i < n; i++) {
      const t = fx.pick(this.nearTrees), a = fx.r(0, 6.28), d = Math.sqrt(fx.rand()) * t.radius;
      const x = t.x + Math.cos(a) * d, z = t.z + Math.sin(a) * d;
      if (s.ctx.geo.buildingAt(x, z)) continue;
      const g = s.ground(x, z, t.y);
      this.p.x = x; this.p.y = g + t.height * fx.r(0.4, 0.7); this.p.z = z;
      fx.emit('leaves', this.p, { count: 1, radius: 0, stream: true, floor: g });
    }
  }
}
