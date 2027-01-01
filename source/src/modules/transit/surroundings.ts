import type { AssetEntry } from '../../core/assets.ts';
import type { Prop } from '../../core/data.ts';
import type { RAPIER } from '../../core/physics.ts';
import { GROUP, groups } from '../../core/physics.ts';
import type { Ctx } from '../../core/types.ts';
import { disc, flatProp, modelBlob, propBlob, rect, type Blob } from './clutter.ts';
import type { Surroundings } from './layout.ts';

const SPILL = 25;

function models(entries: Iterable<AssetEntry>) {
  const byKey = new Map<string, AssetEntry>();
  for (const e of entries) {
    const list = e.category === 'props' ? e.extra?.placements : null;
    if (!Array.isArray(list)) continue;
    byKey.set(e.id, e);
    for (const q of list as { prop_id?: string }[]) if (q?.prop_id) byKey.set(q.prop_id, e);
  }
  return (id: string) => byKey.get(id) ?? byKey.get(id.replace(/#\d+$/, ''));
}

export function surroundings(ctx: Ctx): Surroundings {
  const { world, nature, buildings, signage } = ctx.services;
  let source: Map<string, Prop> | null = null, model: ((id: string) => AssetEntry | undefined) | null = null;
  return {
    street: ctx.data.manifest.fixture ? undefined : (x, z) => {
      const y = ctx.geo.height(x, z);
      return world.surfaceAt(x, z, y) === 'asphalt' || !!world.concreteRoadAt?.(x, z, y);
    },
    props: !!world.propsNear, trees: !!nature, walkways: world.walkways,
    blobs(x, z, r, claimed) {
      source ??= new Map((ctx.data.props ?? []).filter((p) => p.kind !== 'tree' && !p.points).map((p) => [p.id, p]));
      model ??= models(ctx.assets?.entries?.values() ?? []);
      const out: Blob[] = [];
      for (const p of world.propsNear?.(x, z, r + SPILL) ?? []) {
        if (flatProp(p.kind)) continue;
        if (p.radius !== undefined || p.height !== undefined) {
          const b = modelBlob(p.kind, p.x, p.z, p.yaw, p.radius ?? 0.8, p.height, model(p.id)?.scale?.size_m);
          if (b) out.push(b);
          continue;
        }
        if (Math.hypot(p.x - x, p.z - z) > r) continue;
        const src = source.get(p.id), b = propBlob(p.kind, p.x, p.z, p.yaw, src?.radius, src);
        if (b.kind === 'bike_rack' && p.inferred) b.hu = 6 * 0.45;
        out.push(b);
      }
      for (const t of nature?.treesNear(x, z, r) ?? []) out.push(disc(t.x, t.z, Math.max(0.35, (t.trunk || 0) + 0.25) + (t.evergreen ? Math.min(1.2, t.radius * 0.5) : 0), 'tree'));
      if (world.parkingStalls) for (const s of (world.gridStalls ?? world.parkingStalls)(x, z, Math.min(r, 45))) out.push(rect(s.x, s.z, -Math.sin(s.yaw), -Math.cos(s.yaw), s.length / 2, s.width / 2, 'stall'));
      for (const b of ctx.geo.buildingsNear(x, z, r)) if (!claimed?.has(b.id)) for (const e of buildings?.entrances?.(b) ?? b.entrances ?? []) out.push(disc(e.at[0], e.at[1], Math.max(1.6, (e.width ?? 2) / 2 + 0.6), 'door'));
      for (const f of signage?.near?.(x, z, r) ?? []) out.push(disc(f.door[0], f.door[1], f.mode === 'kiosk' ? 1.8 : 1.4, 'door'));
      return out;
    },
  };
}

const ID = { x: 0, y: 0, z: 0, w: 1 };

export function probe(ctx: Ctx) {
  const ph = ctx.physics, R = ph.R, mask = groups(GROUP.all, GROUP.static | GROUP.prop), flags = R.QueryFilterFlags.EXCLUDE_SENSORS;
  const ground = (x: number, z: number) => { const g = ctx.geo.height(x, z), y = ctx.services.world.groundY(x, z, g); return Number.isFinite(y) ? y : g; };
  const region = new R.Cuboid(45, 8, 45);
  const mesh = (c: RAPIER.Collider) => !c.parent() && c.shapeType() === R.ShapeType.TriMesh && (ph.tagOf(c)?.kind ?? '') !== 'bus_stop';
  return {
    blobs(x: number, z: number): Blob[] {
      const out: Blob[] = [];
      ph.world.intersectionsWithShape({ x, y: ground(x, z), z }, ID, region, (c) => {
        if (c.parent()) return true;
        const kind = ph.tagOf(c)?.kind ?? '';
        if (kind === 'bus_stop' || kind === 'tree') return true;
        const type = c.shapeType(), t = c.translation();
        if (type !== R.ShapeType.Cylinder && type !== R.ShapeType.Cuboid && type !== R.ShapeType.Capsule) return true;
        const g = ground(t.x, t.z);
        if (type === R.ShapeType.Cuboid) {
          const e = c.halfExtents()!, q = c.rotation();
          if (Math.abs(q.x) + Math.abs(q.z) < 0.1 && t.y + e.y > g + 0.35 && t.y - e.y < g + 2.6 && Math.min(e.x, e.z) < 12) out.push({ ...rect(t.x, t.z, 1 - 2 * q.y * q.y, -2 * q.y * q.w, e.x, e.z, kind), h: t.y + e.y - g });
        } else if (t.y + c.halfHeight() > g + 0.35 && t.y - c.halfHeight() < g + 2.4 && c.radius() < 8) out.push(disc(t.x, t.z, Math.max(c.radius(), kind === 'signal' ? 0.3 : 0.12), kind));
        return true;
      }, flags, mask);
      return out;
    },
    solid(b: Blob) {
      let hit = false;
      const yaw = Math.atan2(-b.uz, b.ux);
      ph.world.intersectionsWithShape({ x: b.x, y: ground(b.x, b.z) + 1.6, z: b.z }, { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) },
        new R.Cuboid(b.hu + 0.1, 1, b.hv + 0.1), () => !(hit = true), flags, mask, undefined, undefined, mesh);
      return hit;
    },
  };
}
