
import type { AssetEntry } from '../../../core/assets.ts';
import type { Entrance, Home, XZ } from '../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import type { City, Model } from '../model.ts';
import { edgesOf, segDist } from '../poly.ts';
import { owned } from '../sites/_owned.ts';
import { WALK_DOORS } from './walk-doors-table.ts';

export const SERVED = 6;
export const DOORSTEP = 0.5;

export const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export const walkDoors: { table: Record<string, Entrance[]> } = { table: WALK_DOORS };

const spared = new WeakMap<City, Set<string>>();

export function spareAuthored(city: City, homes: readonly Home[] = [], entries: Iterable<AssetEntry> = []) {
  const ids = new Set<string>(), interiors = new Set<string>();
  const take = (v: unknown) => { for (const id of [v].flat()) if (typeof id === 'string' && id) ids.add(id); };
  const obj = (v: unknown) => (v && typeof v === 'object' ? v as Record<string, unknown> : undefined);
  for (const h of homes) take(h?.buildingId);
  for (const e of entries) {
    const hero = e?.category === 'heroes' ? obj(e.extra?.hero) : undefined, inside = e?.category === 'interiors' ? obj(e.extra?.interior) : undefined;
    if (hero) { take(hero.buildings); take(obj(hero.inset)?.building); }
    if (inside) { take(inside.buildingId); take(inside.alsoBuildings); if (!inside.buildingId && typeof inside.interiorId === 'string' && inside.interiorId) { interiors.add(inside.interiorId); take(inside.interiorId); } }
  }
  if (interiors.size) for (const id of Object.keys(walkDoors.table)) { const k = city.models.get(id)?.b.interiorId; if (k && interiors.has(k)) ids.add(id); }
  spared.set(city, ids);
}

function reseat(m: Model, e: Entrance): Entrance | undefined {
  const [fx, fz] = yawForward(e.yaw);
  for (const q of m.masses) {
    if (!q.grounded || q.kind === 'porch') continue;
    for (const r of q.poly) for (const w of edgesOf(r)) {
      if (w.nx * fx + w.nz * fz < 0.95) continue;
      const { d } = segDist(e.at[0], e.at[1], w.a, w.b);
      if (d > DOORSTEP + 0.4) continue;
      const s = (e.at[0] - w.a[0]) * w.tx + (e.at[1] - w.a[1]) * w.tz;
      if (s < 0.5 || s > w.len - 0.5) continue;
      const x = w.a[0] + w.tx * s + w.nx * DOORSTEP, z = w.a[1] + w.tz * s + w.nz * DOORSTEP;
      return Math.hypot(x - e.at[0], z - e.at[1]) < 0.03 ? e : { ...e, at: [x, z], yaw: yawFromDir(w.nx, w.nz) };
    }
  }
}

export function withWalkDoors(city: City, m: Model, ents: Entrance[]): Entrance[] {
  const more = Object.hasOwn(walkDoors.table, m.id) ? walkDoors.table[m.id] : undefined;
  if (!more || !ents.length || !m.b.provenance || m.b.provenance.status === 'fixture' || m.b.landmark || spared.get(city)?.has(m.id) || owned(m.id)) return ents;
  const add: Entrance[] = [];
  for (const e of more) {
    if (ents.some((o) => gap(o.at, e.at) < SERVED - 1.5)) continue;
    const on = reseat(m, e);
    if (on) add.push(on);
  }
  return add.length ? [...ents, ...add] : ents;
}
