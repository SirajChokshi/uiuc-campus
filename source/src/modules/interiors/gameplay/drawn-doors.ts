
import type { Building, Business, Entrance, XZ } from '../../../core/data.ts';
import { inPolygon, yawForward } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Storefront } from '../../signage/api.ts';
import type { InteriorsEntrance } from '../api.ts';
import { nameMatch } from '../gen/storefronts.ts';
import { tenantKind } from '../kinds.ts';
import { covers, type HeroSpec } from '../hero-spec.ts';
import { doorY } from '../threshold.ts';

const SAME = 0.8;
const MOST = 10;
const BEFORE = 0.5;

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const isXZ = (p: unknown): p is XZ => Array.isArray(p) && Number.isFinite(p[0] + p[1]);
const GENERIC = /^(the )?((north|south|east|west|main|front|side|public|customer|accessible|primary|retail|storefront|street)\s*)*(entrance|entry|doors?)?$/i;
const ADDRESS = /^\d+[a-z]?(-\d+)?\s+[\w.' ]+$/i;
const COMMON = /resid|apartment|apts|lobby|garage|loading|service|rear|back door|staff|employee|tunnel|bridge|\bvia\b|passage|stairs|cash|atm/i;

const strength = (label: string | undefined, t: Business) => (label ? Math.max(nameMatch(label, t.name), nameMatch(label, t.brand), nameMatch(label, t.id?.replace(/-/g, ' '))) : 0);
const plain = (e: InteriorsEntrance) => isXZ(e?.at) && Number.isFinite(e.yaw) && (!e.kind || e.kind === 'storefront') && e.door !== 'overhead' && doorY(e) === undefined && !(e as { level?: number }).level;
const glazed = (f: Storefront) => (f.mode === 'full' || f.mode === 'office') && isXZ(f.center) && isXZ(f.door) && Number.isFinite(f.yaw) && f.width > 0;

function local(f: Storefront, p: XZ): [number, number] {
  const [fx, fz] = yawForward(f.yaw), dx = p[0] - f.center[0], dz = p[1] - f.center[1];
  return [dx * fz - dz * fx, dx * fx + dz * fz];
}
function hides(f: Storefront, e: Entrance) {
  const [fx, fz] = yawForward(f.yaw), [ex, ez] = yawForward(e.yaw);
  if (fx * ex + fz * ez < 0.95) return false;
  const [u, v] = local(f, e.at);
  return Math.abs(u) <= f.width / 2 && v > -0.5 && v < 1.2;
}

export function drawnDoors(b: Building, tenants: readonly Business[], ents: readonly Entrance[], fronts: readonly Storefront[], open: (x: number, z: number) => boolean = () => true): Map<Entrance, Entrance> {
  const out = new Map<Entrance, Entrance>();
  const doors = ents.filter(plain);
  if (!doors.length) return out;
  const ground = tenants.filter((t) => t?.name && !Math.round(Number(t.level) || 0) && !/interior|kiosk|mobile|upper|basement/.test(t.storefront ?? ''));
  const sole = ground.length === 1 && tenants.length === 1 && tenantKind(ground[0]) && (ground[0].storefront === 'whole_building' || !b.name || strength(b.name, ground[0]) >= 2) ? ground[0] : undefined;
  for (const f of fronts) {
    const t = f.business;
    if (!glazed(f) || f.buildingId !== b.id || !t || !tenantKind(t) || !ground.some((q) => q.id === t.id)) continue;
    if (f.cover?.some((c) => c.modelled)) continue;
    const [fx, fz] = yawForward(f.yaw);
    const at: XZ = [f.door[0] - fx * (1 - BEFORE), f.door[1] - fz * (1 - BEFORE)];
    const behind = doors.filter((e) => hides(f, e));
    const named = (e: Entrance) => strength(e.name, t) >= 2 && !tenants.some((o) => o.id !== t.id && strength(e.name, o) > strength(e.name, t));
    let mine = behind.filter(named);
    if (!mine.length && t.id === sole?.id && !doors.some(named)) mine = behind.filter((e) => !e.name || (!COMMON.test(e.name) && (GENERIC.test(e.name.trim()) || ADDRESS.test(e.name.trim()))));
    if (mine.length !== 1 || ents.some((e) => e !== mine[0] && isXZ(e?.at) && gap(e.at, at) < 2)) continue;
    const e = mine[0], slide = Math.abs(local(f, e.at)[0] - local(f, at)[0]);
    if (slide < SAME || slide > MOST || out.has(e)) continue;
    if (![0.5, 1.8].every((d) => open(at[0] + fx * d, at[1] + fz * d))) continue;
    out.set(e, { ...e, at, yaw: f.yaw });
  }
  return out;
}

export interface DoorHost {
  tenants(id: string): Business[] | undefined;
  doors(b: Building): Entrance[];
  free(b: Building, e: Entrance): boolean;
  authored(b: Building, e: Entrance): HeroSpec | undefined;
}

export class DrawnDoors {
  private known = new Map<string, [Entrance, Entrance][]>();
  private ctx: Ctx; private host: DoorHost;
  constructor(ctx: Ctx, host: DoorHost) { this.ctx = ctx; this.host = host; }

  private of(b: Building) {
    let list = this.known.get(b.id);
    if (list) return list;
    list = [];
    const S = this.ctx.services, tenants = this.host.tenants(b.id);
    if (tenants?.length && S.signage?.forBuilding && !b.landmark && !S.heroes?.get?.(b.id) && !S.landmarks?.get?.(b.id)) try {
      const fronts = S.signage.forBuilding(b.id).filter(glazed);
      if (fronts.length) {
        const open = (x: number, z: number) => !this.ctx.geo.buildingsNear(x, z, 0).some((o) => o.kind !== 'canopy' && o.polygon?.[0]?.length && inPolygon(o.polygon, x, z));
        for (const [e, to] of drawnDoors(b, tenants, this.host.doors(b), fronts, open)) {
          if (!this.host.free(b, e)) continue;
          const spec = this.host.authored(b, e);
          if (!spec || !covers(spec, {})) list.push([e, to]);
        }
      }
    } catch (err) { console.warn(`[interiors] could not find drawn doors in ${b.id}`, err); }
    this.known.set(b.id, list);
    return list;
  }

  at(b: Building, e: Entrance): Entrance {
    const list = this.of(b);
    if (!list.length || !e?.at) return e;
    for (const [was, to] of list) if (was === e || (Math.abs(was.at[0] - e.at[0]) < 0.05 && gap(was.at, e.at) < 0.05)) return to;
    return e;
  }

  place(near: Iterable<{ b: Building; e: Entrance; at: V3 }>) { for (const { b, e, at } of near) { const d = this.at(b, e); if (d !== e) { at.x = d.at[0]; at.z = d.at[1]; } } }

  ways(id: string, ways?: Entrance[]): Entrance[] | undefined {
    const b = this.ctx.geo.buildings.get(id);
    if (!b || !this.of(b).length) return ways;
    const list = ways ?? this.host.doors(b).slice().sort((m, n) => +!!n.main - +!!m.main);
    return list.map((e) => this.at(b, e));
  }
}

export function guideToDrawn(on: object, drawn: DrawnDoors) {
  const svc = on as { waysIn?(id: string, any?: boolean): Entrance[] | undefined };
  const was = svc.waysIn?.bind(svc);
  svc.waysIn = (id, any) => drawn.ways(id, was?.(id, any));
}
