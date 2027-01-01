
import type { Building, Polygon, WorldData, XZ } from '../../../core/data.ts';
import { Geo } from '../../../core/geo.ts';
import { City, isOpen, type Mass } from '../../buildings/model.ts';
import { fitSkips } from '../gen/fit-skip.ts';
import { coverOf, exteriorOf, type Cover, type Outside } from '../gen/overhang-shells.ts';
import { isRebuilt } from '../gen/rebuilt.ts';
import { inPoly, inRect, rectOf, type Rect } from '../geom.ts';
import type { Cut, Door, Plan } from '../plan.ts';

const SETBACK = 3;
const COURT = 18;
const STEP = 0.5;
const SLIM = /chimney|smokestack|spire|steeple|cupola|silo|canopy|carport|arcade/;
const AIRY = /stadium|arena|parking|canopy|greenhouse|skybridge/;
const OUTDOORS = /court ?yard|outdoor|open air|open ground|outside|patio|terrace|breezeway|passage|recess|infill|deck|light ?well/i;
const outdoors = (s: string) => OUTDOORS.test(s) || (/roof/i.test(s) && !/below|volume|atrium/i.test(s));
const HOMES = new Set(['apartment', 'bedroom', 'dorm', 'living']);

interface Shape { poly: Polygon; box: Rect; top: number }
const shape = (poly: Polygon, top = Infinity): Shape => ({ poly, box: rectOf(poly[0]), top });
const has = (s: Shape, x: number, z: number) => inRect(s.box, x, z) && inPoly(s.poly, x, z);

const known = new WeakMap<Building, Mass[]>();
function massesOf(b: Building, geo?: Geo): Mass[] {
  let m = known.get(b);
  if (!m) {
    const y = Number.isFinite(b.baseY) ? b.baseY : 0;
    const g = geo ?? new Geo({ buildings: [b], roads: [], terrain: { minX: 0, minZ: 0, cell: 1, cols: 2, rows: 2, heights: [y, y, y, y] } } as unknown as WorldData);
    const model = new City([b], [], g).models.get(b.id);
    m = !model || model.arch === 'canopy' ? [] : model.masses.filter((q) => !isOpen(q) && !SLIM.test(q.kind));
    known.set(b, m);
  }
  return m;
}

const cutOf = (d: Door): Cut | undefined => {
  const w = d.wall, t = (d.at[0] - w.a[0]) * w.dx + (d.at[1] - w.a[1]) * w.dz;
  return w.cuts.find((c) => c.kind === 'window' && t >= c.t0 - 0.01 && t <= c.t1 + 0.01);
};

export interface GapOpts { geo?: Geo; cover?: Cover | null }

export function closeGapWindows(plan: Plan, b: Building, o: GapOpts = {}): number {
  const f = plan.floor, F = plan.frame;
  if (!plan.windows.length || f.basement || f.level < 0 || f.under?.length || !(b.polygon?.[0]?.length > 2)) return 0;
  if (fitSkips(b.id) || isRebuilt(b.id) || AIRY.test(`${b.kind} ${plan.host}`)) return 0;
  if (f.openings?.some((q) => q?.kind === 'window') || plan.rooms.some((r) => r.src.home || r.kind === 'reserved')) return 0;

  const local = (p: Polygon, top?: number) => shape(F.polyToLocal(p), top);
  const voids = f.rooms.filter((r) => r?.kind === 'void' && r.polygon?.[0]?.length > 2);
  const sky = voids.filter((r) => outdoors(`${r.name ?? ''} ${r.use ?? ''}`)).map((r) => local(r.polygon));
  const air = voids.filter((r) => !outdoors(`${r.name ?? ''} ${r.use ?? ''}`)).map((r) => local(r.polygon));
  const courts = b.polygon.slice(1).map((g) => local([g]));
  const ahead = (d: Door, k: number, s = 0): XZ => [d.at[0] - d.n[0] * k - d.n[1] * s, d.at[1] - d.n[1] * k + d.n[0] * s];
  const reach = rectOf(b.polygon[0]);
  const outer = plan.windows.filter((d) => d.b < 0 && (d.wall.left < 0) !== (d.wall.right < 0) && !plan.rooms[d.a]?.look?.bays && inRect(reach, ...F.toWorld(...ahead(d, SETBACK))) && !courts.some((s) => has(s, ...ahead(d, SETBACK))));
  if (!outer.length) return 0;

  const base = Number.isFinite(b.baseY) ? b.baseY : 0, eye = f.y + 1.5, upper = f.level > 0;
  const masses = massesOf(b, o.geo).filter((q) => (q.grounded || q.y0 - base < eye) && q.y1 - base > f.y + 1).map((q) => local(q.poly, q.y1 - base));
  if (!masses.length) return 0;
  const topAt = (x: number, z: number) => { let t = -Infinity; for (const m of masses) if (m.top > t && has(m, x, z)) t = m.top; return t; };
  const C = o.cover, covered = C ? C.regions.filter((q) => q.top - f.y >= 2).flatMap((q) => q.rects) : [];
  const under = (x: number, z: number) => { if (!covered.length) return false; const [u, v] = C!.frame.toLocal(...F.toWorld(x, z)); return covered.some((r) => inRect(r, u, v)); };

  const gone = new Set<Door>();
  for (const d of outer) {
    const own = topAt(...ahead(d, -1));
    const need = !upper ? -Infinity : Number.isFinite(own) ? own - 1.5 : f.y + 2.5;
    const solid = ([x, z]: XZ) => {
      if (air.some((s) => has(s, x, z))) return true;
      const t = topAt(x, z);
      return t > -Infinity && t >= need && !courts.some((s) => has(s, x, z)) && !sky.some((s) => has(s, x, z)) && !under(x, z);
    };
    if (!solid(ahead(d, SETBACK))) continue;
    let hit = 0, run = 0;
    for (let k = STEP; k <= COURT; k += STEP) {
      const q = ahead(d, k);
      if (plan.roomAt(q[0], q[1]) >= 0) { hit = k; break; }
      if (!solid(q) && !solid(ahead(d, k + 0.8))) break;
      run = k;
    }
    if (run < SETBACK) continue;
    const over = air.some((s) => has(s, ...ahead(d, 1.5)));
    if (over) { gone.add(d); continue; }
    if (!hit) continue;
    const through = (dir: number) => {
      for (let s = 1; s <= COURT; s++) { const q = ahead(d, hit / 2, s * dir); if (plan.roomAt(q[0], q[1]) >= 0) return false; if (!solid(q)) return true; }
      return false;
    };
    if (!(through(1) && through(-1))) gone.add(d);
  }
  for (const r of plan.rooms) if (HOMES.has(r.kind) && r.windows.length && r.windows.every((d) => gone.has(d))) for (const d of r.windows) gone.delete(d);
  if (!gone.size) return 0;
  const cuts = new Set([...gone].map(cutOf));
  for (const w of new Set([...gone].map((d) => d.wall))) w.cuts = w.cuts.filter((c) => !cuts.has(c));
  plan.windows = plan.windows.filter((d) => !gone.has(d));
  for (const r of plan.rooms) if (r.windows.some((d) => gone.has(d))) r.windows = r.windows.filter((d) => !gone.has(d));
  return gone.size;
}

export async function shutGapWindows(ctx: Outside & { geo?: Geo }, b: Building, plan: Plan, skip: boolean) {
  if (skip || !plan.windows.length || exteriorOf(ctx, b.id)) return;
  try { closeGapWindows(plan, b, { geo: ctx.geo, cover: await coverOf(ctx, b) }); } catch (err) { console.warn(`[interiors] could not close inward windows in ${b.id}`, err); }
}
