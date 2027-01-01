
import type { Building, Entrance, XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import type { Interaction } from '../../../core/interactions.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { HeroDoor } from '../../heroes/api.ts';
import type { InteriorsEntrance } from '../api.ts';
import type { HeroSpec } from '../hero-spec.ts';
import { aimedDoor, aimOf, beside, doorRow, type DoorRow } from './door-pairs.ts';

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

const SERVED = 1.2;
const TAKEN = 1.5;
const SAME = 0.3;
const WIDE = 6, WIDEST = 14, EDGE = 1, PACE = 2.5;
const VEHICLES = /garage|loading|service|gate|storefront/i;

export interface Doorway { at: XZ; half: number }

export function doorways(model: { origin: readonly number[]; doors?: readonly HeroDoor[] } | undefined, e: InteriorsEntrance, others: readonly Entrance[] = []): Doorway[] {
  if (!model?.doors || !Array.isArray(model.origin) || !fin(e.yaw)) return [];
  const [ox, oy, oz] = model.origin;
  for (const d of model.doors) {
    const p = obj((d as { portal?: unknown }).portal);
    if (!Array.isArray(p.offsets) || !Array.isArray(d.at)) continue;
    const three = d.at.length >= 3, mid: XZ = [ox + d.at[0], oz + (d.at as number[])[three ? 2 : 1]];
    if (!(gap(mid, e.at) < SAME) || (three && fin(e.doorY) && Math.abs(oy + d.at[1] - e.doorY) > 1)) continue;
    const [fx, fz] = yawForward(fin(p.yaw) ? p.yaw : e.yaw), half = (fin(p.width) && p.width > 0 ? Math.min(p.width, 4) : 1.4) / 2;
    const out: Doorway[] = [];
    for (const o of p.offsets) {
      if (!fin(o) || Math.abs(o) < SERVED || Math.abs(o) >= 20) continue;
      const at: XZ = [e.at[0] + fz * o, e.at[1] - fx * o];
      if (others.some((q) => q !== e && q?.at && gap(q.at, e.at) >= SAME && gap(q.at, at) < TAKEN)) continue;
      if (!out.some((q) => gap(q.at, at) < SAME)) out.push({ at, half });
    }
    return out;
  }
  return [];
}

export function alongWidth(model: { origin: readonly number[]; doors?: readonly HeroDoor[] } | undefined, e: InteriorsEntrance, others: readonly Entrance[] = []): Doorway[] {
  if (!fin(e.yaw) || !fin(e.width) || e.width < WIDE || e.door === 'overhead' || VEHICLES.test(e.kind ?? '')) return [];
  let w = e.width;
  if (model?.doors && Array.isArray(model.origin)) for (const d of model.doors) {
    if (!Array.isArray(d.at)) continue;
    const three = d.at.length >= 3;
    if (!(gap([model.origin[0] + d.at[0], model.origin[2] + (d.at as number[])[three ? 2 : 1]], e.at) < SAME)) continue;
    if (three && fin(e.doorY) && Math.abs(model.origin[1] + d.at[1] - e.doorY) > 1) continue;
    const p = obj((d as { portal?: unknown }).portal);
    if (Array.isArray(p.offsets)) return [];
    if (fin(p.width)) w = p.width;
    break;
  }
  if (w < WIDE) return [];
  const reach = Math.min(w, WIDEST) / 2 - EDGE, n = Math.ceil(reach / PACE), [fx, fz] = yawForward(e.yaw), out: Doorway[] = [];
  for (let i = 1; i <= n; i++) for (const side of [-1, 1]) {
    const o = (side * reach * i) / n, at: XZ = [e.at[0] + fz * o, e.at[1] - fx * o];
    if (!others.some((q) => q !== e && q?.at && gap(q.at, e.at) >= SAME && gap(q.at, at) < TAKEN)) out.push({ at, half: 0.7 });
  }
  return out;
}

const known = new WeakMap<Entrance, Doorway[]>();
const rows = new WeakMap<Entrance, DoorRow | null>(), moved = new WeakSet<V3>();

export interface RowHost { spec: HeroSpec; interior: unknown }

export function rowAt(ctx: Pick<Ctx, 'services'>, b: Building, e: Entrance, host?: RowHost | null) {
  let row = rows.get(e);
  if (row === undefined) {
    const model = ctx.services.heroes?.get?.(b.id)?.spec;
    row = doorRow(model, e, host, ctx.services.buildings?.entrances?.(b) ?? []);
    if (row || model) rows.set(e, row);
  }
  return row;
}

export function offerDoor(ctx: Pick<Ctx, 'interactions' | 'services'>, t: { b: Building; e: Entrance; at: V3 }, item: Interaction, host?: RowHost | null): () => void {
  const I = ctx.interactions, row = rowAt(ctx, t.b, t.e, host), aim = aimOf(row);
  if (aim && !moved.has(t.at)) {
    const to = beside([t.at.x, t.at.z], t.e.yaw, aim);
    t.at.x = to[0]; t.at.z = to[1];
    moved.add(t.at);
  }
  if (aim && item.reach) item.reach = { ...item.reach, half: row!.half };
  const off = I.add(item);
  let more = known.get(t.e);
  if (!more) {
    more = row ? row.offsets.filter((o, i) => i > 0 && (aim || Math.abs(o) >= SERVED)).map((o) => ({ at: beside(t.e.at, t.e.yaw, o), half: row.half })) : [];
    if (!row && (t.e.width ?? 0) >= WIDE) more = alongWidth(ctx.services.heroes?.get(t.b.id)?.spec, t.e, ctx.services.buildings?.entrances(t.b) ?? []);
    known.set(t.e, more);
  }
  if (!more.length) return off;
  const face = yawForward(t.e.yaw);
  const offs = more.map(({ at: [x, z], half }) => {
    const at: V3 = { x, y: t.at.y, z };
    return I.add({ ...item, at: () => at, reach: item.reach ? { face, half } : item.reach });
  });
  return () => { off(); for (const f of offs) f(); };
}

export function guideToRows(ctx: Pick<Ctx, 'services' | 'geo'>, on: object, host: (id: string, e: Entrance) => RowHost | null) {
  const svc = on as { waysIn?(id: string, any?: boolean): Entrance[] | undefined; authoredSites?(): { buildingId: string; doors: Entrance[] }[] };
  const aim = <E extends Entrance>(id: string, e: E): E => {
    const b = ctx.geo.buildings?.get(id);
    return b ? aimedDoor(e, rowAt(ctx, b, e, host(id, e))) : e;
  };
  const ways = svc.waysIn?.bind(svc), sites = svc.authoredSites?.bind(svc);
  if (ways) svc.waysIn = (id, any) => ways(id, any)?.map((e) => aim(id, e));
  if (sites) svc.authoredSites = () => sites().map((s) => ({ ...s, doors: s.doors.map((e) => aim(s.buildingId, e)) }));
}
