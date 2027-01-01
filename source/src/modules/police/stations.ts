import type { Building, WorldData, XZ } from '../../core/data.ts';
import { centroid, toWorld, yawForward, yawFromDir } from '../../core/geo.ts';
import { dist, type Obstacles } from './nav.ts';

export interface Station { name: string; at: XZ; yaw: number; buildingId?: string }

const KNOWN = [
  { osm: '243732569', name: 'University of Illinois Police', lat: 40.112994, lon: -88.223486 },
  { osm: '245340104', name: 'Champaign Police Department', lat: 40.116751, lon: -88.239014 },
];

const NAME = /\b(police|sheriff|public safety (building|headquarters|center))\b/i;
const NOT = /training|museum|academy|memorial/i;
const isStation = (kind: string | undefined, name: string | undefined) =>
  /police/i.test(kind ?? '') || (!!name && NAME.test(name) && !NOT.test(name));

export function findStations(data: WorldData, obs: Obstacles, entrances: (b: Building) => Building['entrances']): Station[] {
  const out: Station[] = [];
  const add = (name: string, at: XZ, yaw: number, b?: Building) => {
    if (!obs.inBounds(at[0], at[1], 10)) return;
    if (out.some((s) => (b && s.buildingId === b.id) || dist(s.at[0], s.at[1], at[0], at[1]) < 120)) return;
    out.push({ name, at: obs.nearestFree(at[0], at[1], 0.8, 80), yaw, buildingId: b?.id });
  };
  const fromBuilding = (b: Building, name = b.name ?? 'Police station') => {
    const es = entrances(b) ?? [];
    const e = es.find((q) => q.main) ?? es[0];
    if (e) {
      const [fx, fz] = yawForward(e.yaw);
      add(name, [e.at[0] + fx * 4, e.at[1] + fz * 4], e.yaw, b);
    } else {
      const c = centroid(b.polygon[0]), p = obs.nearestFree(c[0], c[1], 2, 120);
      add(name, p, yawFromDir(p[0] - c[0], p[1] - c[1]), b);
    }
  };
  const byId = new Map(data.buildings.map((b) => [b.id, b]));
  const near = (at: XZ) => data.buildings.find((b) => {
    const c = centroid(b.polygon[0]);
    return dist(c[0], c[1], at[0], at[1]) < 30;
  });

  if (!data.manifest.fixture) for (const k of KNOWN) {
    const at = toWorld(data.manifest.frame, k.lat, k.lon);
    if (!obs.inBounds(at[0], at[1], 10)) continue;
    const b = data.buildings.find((q) => q.id.endsWith(`way/${k.osm}`) || q.id === `w${k.osm}`) ?? near(at);
    if (b) fromBuilding(b, k.name); else add(k.name, at, 0);
  }
  for (const p of data.places) if (isStation(p.kind, p.name)) add(p.name, p.at, p.yaw ?? 0);
  for (const b of data.buildings) if (isStation(b.kind, b.name)) fromBuilding(b);
  for (const s of data.businesses) if (isStation(s.category, s.name)) {
    const b = s.buildingId ? byId.get(s.buildingId) : undefined;
    if (b) fromBuilding(b, s.name); else add(s.name, s.at, s.yaw ?? 0);
  }
  return out;
}

export function releasePoint(stations: Station[], data: WorldData, x: number, z: number): Station {
  let best: Station | null = null;
  for (const s of stations) if (!best || dist(x, z, s.at[0], s.at[1]) < dist(x, z, best.at[0], best.at[1])) best = s;
  return best ?? { name: '', at: data.manifest.spawn.at, yaw: data.manifest.spawn.yaw };
}
