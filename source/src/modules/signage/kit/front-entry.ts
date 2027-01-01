import type { Building, Entrance } from '../../../core/data.ts';
import type { Fixtures } from '../fixtures.ts';
import { frontPoint } from '../layout.ts';

const MOVED = new Set(['sf_fronts_fix_west_hounds_rest']);

export function followFrontDoors(found: Fixtures, svc: { entrances(b: Building): Entrance[] } | undefined) {
  if (!svc) return;
  const moved = new Map<string, Entrance[]>();
  for (const [f, pins] of found.pins) {
    const k = pins.find((p) => MOVED.has(p.fx.id))?.fx.kit, b = f.building;
    if (k?.doorX === undefined || !b) continue;
    const list = svc.entrances(b), at = frontPoint(f, f.width / 2 - k.doorX, 0);
    const gap = (e: Entrance) => Math.hypot(e.at[0] - at[0], e.at[1] - at[1]);
    const near = [...list].sort((m, n) => gap(m) - gap(n))[0];
    if (near && gap(near) < f.width) moved.set(b.id, list.map((e) => (e === near ? { ...e, at } : e)));
  }
  if (!moved.size) return;
  const was = svc.entrances.bind(svc);
  svc.entrances = (b) => moved.get(b.id) ?? was(b);
}
