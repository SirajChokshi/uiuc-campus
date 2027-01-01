

import type { Building, Business, Entrance, XZ } from '../../../core/data.ts';
import { inPolygon, yawForward } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Storefront } from '../../signage/api.ts';
import type { InteriorsEntrance } from '../api.ts';
import { nameMatch } from '../gen/storefronts.ts';
import { stepOf } from '../hero-site.ts';
import { tenantKind } from '../kinds.ts';
import { doorY } from '../threshold.ts';

const MOST = 12;
const FAR = 20, FAR_NAMED = 32;
const TAKEN = 2.5;
const BEFORE = 0.5;

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const isXZ = (p: unknown): p is XZ => Array.isArray(p) && Number.isFinite(p[0] + p[1]);
const ASIDE = /garage|loading|service|rear|back|staff|employee|delivery|drive|tunnel|bridge|\bvia\b|passage|stairs|exit|emergency|patio|side/i;
const SHARED = /resid|apartment|apts|lobby|tenant/i;
const strength = (label: string | undefined, t: Business) => (label ? Math.max(nameMatch(label, t.name), nameMatch(label, t.brand), nameMatch(label, t.id?.replace(/-/g, ' '))) : 0);
const plain = (e: InteriorsEntrance) => isXZ(e?.at) && Number.isFinite(e.yaw) && (!e.kind || e.kind === 'storefront') && e.door !== 'overhead' && doorY(e) === undefined && !ASIDE.test(e.name ?? '');
const glazed = (f: Storefront) => (f.mode === 'full' || f.mode === 'office') && isXZ(f.center) && isXZ(f.door) && Number.isFinite(f.yaw) && f.width > 0;
const onStreet = (t: Business) => !!t?.name && !Math.round(Number(t.level) || 0) && !/interior|kiosk|mobile|upper|basement/.test(t.storefront ?? '');

export interface FrontDoor {
  e: Entrance;
  to: Entrance;
  both: boolean;
}

export function frontDoors(b: Building, tenants: readonly Business[], ents: readonly Entrance[], fronts: readonly Storefront[], drawn: (e: Entrance) => boolean, open: (x: number, z: number) => boolean = () => true): FrontDoor[] {
  const out: FrontDoor[] = [], doors = ents.filter(plain);
  const sole = tenants.length === 1 && onStreet(tenants[0]) && (tenants[0].storefront === 'whole_building' || !b.name || strength(b.name, tenants[0]) >= 2) ? tenants[0] : undefined;
  for (const f of fronts) {
    const t = f.business;
    if (!glazed(f) || f.buildingId !== b.id || !t || !onStreet(t) || !tenants.some((q) => q.id === t.id)) continue;
    const whole = t.id === sole?.id;
    if (!whole && !tenantKind(t)) continue;
    const [fx, fz] = yawForward(f.yaw);
    const at: XZ = [f.door[0] - fx * (1 - BEFORE), f.door[1] - fz * (1 - BEFORE)];
    if (ents.some((e) => isXZ(e?.at) && gap(e.at, at) < TAKEN)) continue;
    const named = ents.filter((e) => strength(e.name, t) >= 2 && !tenants.some((o) => o.id !== t.id && strength(e.name, o) > strength(e.name, t)));
    let e: Entrance | undefined;
    if (named.length) {
      const mine = doors.filter((q) => named.includes(q) && gap(q.at, at) <= FAR_NAMED);
      if (mine.length === 1) e = mine[0];
    } else if (whole && !f.cover?.some((c) => c.modelled)) {
      const free = doors.filter((q) => !SHARED.test(q.name ?? '')), mine = free.filter((q) => gap(q.at, at) <= MOST);
      e = mine.find((q) => q.main) ?? (mine.length === 1 ? mine[0] : undefined);
      if (!mine.length && tenantKind(t)) e = free.find((q) => q.main && gap(q.at, at) <= FAR);
    }
    if (!e || out.some((q) => q.e === e) || stepOf(e)) continue;
    const [ex, ez] = yawForward(e.yaw), turn = ex * fx + ez * fz, off = (e.at[0] - f.center[0]) * fx + (e.at[1] - f.center[1]) * fz;
    const close = turn >= 0.9 && off >= -1 && off <= 2 && gap(e.at, at) <= MOST;
    if (!close && !named.length && (turn < -0.5 || !tenantKind(t))) continue;
    if (![0.5, 1.8].every((d) => open(at[0] + fx * d, at[1] + fz * d))) continue;
    out.push({ e, to: { ...e, at, yaw: f.yaw }, both: !close || drawn(e) });
  }
  return out;
}

interface Threshold { b: Building; e: Entrance; at: V3 }
interface Host {
  tenants: Map<string, Business[]>;
  homesIn: Map<string, unknown>;
  doors: { insert(t: Threshold, box: { minX: number; minZ: number; maxX: number; maxZ: number }): void; query(x: number, z: number, r: number): Threshold[] };
  shown: Map<Threshold, unknown>;
  scanned: XZ;
  heroes?: { has(id: string): boolean };
  inside: unknown;
  entrances(b: Building): Entrance[];
  streetDoor(b: Building, e: Entrance): Entrance;
  ground(x: number, z: number): number;
  site: { offers(t: Pick<Threshold, 'b' | 'e'>): boolean; pick(id: string, o: object, e: Entrance): unknown };
  shopAt?(b: Building, e: Entrance, usual: string): string | undefined;
}

interface State { known: Map<string, FrontDoor[]>; twins: WeakSet<Threshold>; used: FrontDoor | null;   street?: Host['streetDoor'] }
const states = new WeakMap<object, State>();
const stateOf = (h: object) => { let s = states.get(h); if (!s) states.set(h, (s = { known: new Map(), twins: new WeakSet(), used: null })); return s; };

export function frontsOf(ctx: Ctx, host: object, b: Building): FrontDoor[] | undefined {
  const h = host as Host, { known } = stateOf(h);
  let list = known.get(b.id);
  if (list) return list;
  list = [];
  const S = ctx.services, tenants = h.tenants.get(b.id), B = S.buildings;
  if (tenants?.length && B?.drawsDoor && S.signage?.forBuilding && !b.landmark && !h.homesIn.has(b.id) && !S.heroes?.get?.(b.id) && !S.landmarks?.get?.(b.id)) try {
    const fronts = S.signage.forBuilding(b.id).filter(glazed), ents = fronts.length ? h.entrances(b) : [];
    if (ents.length) {
      if (B.drawsDoor(b.id, ents[0]) === undefined) return undefined;
      const open = (x: number, z: number) => !ctx.geo.buildingsNear(x, z, 0).some((o) => o.kind !== 'canopy' && o.polygon?.[0]?.length && inPolygon(o.polygon, x, z));
      const own = (e: Entrance) => tenants.length === 1 || !h.shopAt || !!h.shopAt(b, e, b.name ?? '');
      list = frontDoors(b, tenants, ents, fronts, (e) => B.drawsDoor!(b.id, e) !== false, open).filter(({ e, to, both }) => own(e) && !(both && h.heroes?.has(b.id) && facing(e, to) < 0.9) && h.site.offers({ b, e }) && !h.site.pick(b.id, {}, e));
    }
  } catch (err) { console.warn(`[interiors] could not pair shopfront doors in ${b.id}`, err); }
  known.set(b.id, list);
  return list;
}

const seconds = new WeakMap<Entrance, FrontDoor>();
const facing = (a: Entrance, b: Entrance) => { const [ax, az] = yawForward(a.yaw), [bx, bz] = yawForward(b.yaw); return ax * bx + az * bz; };

const find = (list: FrontDoor[] | undefined, e: Entrance) => (list?.length ? list.find((q) => q.e === e || (Math.abs(q.e.at[0] - e.at[0]) < 0.05 && gap(q.e.at, e.at) < 0.05)) : undefined);

export function offerFronts(ctx: Ctx, host: object, x?: number, z?: number) {
  if (!ctx.services.buildings?.drawsDoor) return;
  const h = host as Host, s = stateOf(h);
  if (!s.street) {
    const was = (s.street = h.streetDoor.bind(h));
    h.streetDoor = (b, e) => frontOut(ctx, h, b, e, was(b, e));
  }
  const street = s.street, scanning = x !== undefined && z !== undefined;
  for (const t of scanning ? h.doors.query(x, z, 60 + FAR_NAMED) : h.shown.keys()) {
    if (s.twins.has(t)) continue;
    const list = frontsOf(ctx, h, t.b);
    if (!list) continue;
    s.twins.add(t);
    const q = find(list, t.e);
    if (!q || gap([t.at.x, t.at.z], t.e.at) > 0.05 || street(t.b, t.e) !== t.e) continue;
    const [u, v] = q.to.at, y = h.ground(u, v);
    if (!q.both) { t.at.x = u; t.at.z = v; t.at.y = y; continue; }
    const routed = !!h.heroes?.has(t.b.id);
    if (!routed) seconds.set(q.to, q);
    const twin = { b: t.b, e: routed ? t.e : q.to, at: { x: u, y, z: v } };
    s.twins.add(twin);
    h.doors.insert(twin, { minX: u, minZ: v, maxX: u, maxZ: v });
    if (!scanning) h.scanned = [Infinity, Infinity];
  }
}

export function noteFront(ctx: Ctx, host: object, via: Entrance | undefined): Entrance | undefined {
  const h = host as Host, s = stateOf(h);
  if (h.inside) return via;
  s.used = null;
  if (!via?.at) return via;
  const second = seconds.get(via);
  if (second) { s.used = second; return second.e; }
  const p = ctx.services.player?.position;
  if (!p) return via;
  const here: XZ = [p.x, p.z];
  for (const t of h.shown.keys()) if (t.e === via) {
    const q = find(frontsOf(ctx, h, t.b), via);
    if (q?.both && gap(here, q.to.at) < 4 && gap(here, q.to.at) < gap(here, via.at)) s.used = q;
    break;
  }
  return via;
}

function frontOut(ctx: Ctx, host: Host, b: Building, e: Entrance, out: Entrance): Entrance {
  if (out !== e || !e?.at || !ctx.services.buildings?.drawsDoor) return out;
  const q = find(frontsOf(ctx, host, b), e);
  return q && (!q.both || stateOf(host).used === q) ? q.to : out;
}
