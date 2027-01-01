import type { AssetEntry } from '../../core/assets.ts';
import { ownersOf } from './site-owner.ts';
import type { Building, Entrance, XZ } from '../../core/data.ts';
import { yawFromDir, type SpatialHash } from '../../core/geo.ts';
import type { V3 } from '../../core/physics.ts';
import { insetsOf } from '../../core/insets.ts';
import { inWallCut } from '../buildings/storefronts/wall-cut.ts';
import type { Ctx } from '../../core/types.ts';
import { dipped, openTerrain } from '../player/body.ts';
import { routeSideDoors } from './int-interiors/side-doors.ts';
import { besideTenants, sideName, tenantsIn } from './int-interiors/side-names.ts';
import { clearGround, clearingOf } from './clearing.ts';
import { lower } from './hillclimb/walkin-dh-ground-slot.ts';
import { RaisedDoors } from './int-interiors/raised-doors.ts';
import { mentionsIds, namedDoors, routeOf, routingOf, turnsAway, yieldToNeighbours, type NamedDoor } from './door-routes.ts';
import { routeDoors } from './far-doors.ts';
import { pairWith } from './hillclimb/walkin-dh-pair.ts';
import { boundDoors } from './hero-site.ts';
import { FarFloors, lockedNote, type Floors } from './far-doors-floor.ts';
import { doorsLeft, isClosed, onVehicleDoors, wayAround } from './fix/access-vehicledoors.ts';
import { edgeDist, inPoly, inRect, nearestEdge } from './geom.ts';
import { AT_DRAWN_DOOR, admits, ahead, backFrom, enterLabel, fittingOf, isOwnDoor, joinedIds, ownerOf, sameDoor, siteName, stepOf, type Passage, type Surroundings } from './hero-site.ts';
import { inPassage } from './passage-ground.ts';
import { inRecess } from './recess-ground.ts';
import { arrivals, backLabel, isInner, wayBack } from './hero-inner.ts';
import { backThrough, covers, gap, heroTarget, home, nearestLevel, roomIn, type HeroHop, type HeroLevel, type HeroSpec, type InnerWay, type Place } from './hero-spec.ts';
import type { Plan } from './plan.ts';
import type { Roster } from './roster.ts';
import { doorY, outside } from './threshold.ts';
import { sunkOf } from './hillclimb/walkin-dh-cuts.ts';
import { showShopDoors } from './shop-doors.ts';
import { fromDoor } from '../player/gameplay/doorstep.ts';

type Probe = (x: number, z: number, y: number) => number | undefined;
interface Threshold { b: Building; e: Entrance; at: V3 }
interface Out { at: XZ; y?: number; yaw?: number }
type Footing = (x: number, y: number, z: number) => number | undefined;
interface Hosted { spec: HeroSpec; broken: boolean; here: unknown; release(): void; known: () => Promise<void> }
interface Ask { level?: number; at?: XZ; yaw?: number }

export interface Travel<H> {
  enter(id: string, o: Ask): Promise<void>;
  back(h: H, to: Place): Promise<unknown>;
  into?(h: H, to: Place): Promise<unknown>;
  here(): H | null;
  go(fn: () => Promise<unknown>, sound?: string): void;
  free(): boolean;
  doors(b: Building): Entrance[];
  vacant(id: string): boolean;
  floors?: Floors & { lays(id: string): boolean; passage(b: Building, d: Entrance): unknown; refresh(): void };
}


export function landing(spec: HeroSpec, l: HeroLevel, at: XZ, yaw: number, footing: Footing): Place {
  let best: Place = { ...home(spec, l, at), yaw }, far = gap(best.at, at);
  const tries = l.rooms.map((r) => ({ r, d: inPoly(r.room.polygon, ...at) ? 0 : edgeDist(r.room.polygon, ...at) })).filter((q) => q.d < Math.min(far, 60)).sort((m, n) => m.d - n.d).slice(0, 3);
  for (const { r, d } of tries) {
    if (d >= far) break;
    const stand = (x: number, z: number) => {
      if (roomIn(l, x, z, r.spot.y) !== r) return false;
      const y = footing(x, r.y, z) ?? (r.spot.y !== r.y ? footing(x, r.spot.y, z) : undefined);
      if (y === undefined) return false;
      best = { at: [x, z], y, yaw, level: l.level }; far = gap(best.at, at);
      return true;
    };
    if (d === 0) { if (stand(...at)) return best; }
    else {
      const [sx, sz] = r.spot.at, n = Math.ceil(gap(at, r.spot.at) / 0.5);
      for (let i = 1; i <= Math.min(n, 120); i++) { const k = (i + 1) / n; if (k <= 1 && stand(at[0] + (sx - at[0]) * k, at[1] + (sz - at[1]) * k)) break; }
      continue;
    }
    search: for (let q = 0.5; q <= Math.min(far, 8); q += 0.5) for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      if (stand(at[0] + Math.cos(a) * q, at[1] + Math.sin(a) * q)) break search;
    }
  }
  return best;
}

function spotToward(P: Plan, [x, z]: XZ): XZ | null {
  const g = P.grid;
  let best = -1, bd = Infinity;
  for (let k = 0; k < g.n; k++) {
    if (!P.reach[k] || !P.free(k)) continue;
    const d = (g.cx(k) - x) ** 2 + (g.cz(k) - z) ** 2;
    if (d < bd && P.rooms[P.cellRoom[k]]?.kind !== 'reserved') { bd = d; best = k; }
  }
  return best < 0 ? null : P.spotNear(g.cx(best), g.cz(best), P.cellRoom[best], 3) ?? P.pt(best);
}

function openAir(ctx: Ctx, at: XZ, yaw: number) {
  const b = ctx.geo.buildingAt(...at), S = ctx.services;
  if (!b || b.landmark || b.kind === 'stadium' || b.kind === 'parking' || S.landmarks?.get(b.id) || S.heroes?.get(b.id)?.ownsCollision || insetsOf(ctx).opened(at[0], ctx.geo.height(...at) + 1, at[1]) || edgeDist(b.polygon, ...at) < 0.2 || inPassage(b, at) || inRecess(ctx.geo, b, at)) return { at, yaw };
  const e = nearestEdge(b.polygon, ...at);
  for (let d = 0.25; d <= e.d + 2.5; d += 0.25) if (!inPoly(b.polygon, ...ahead(at, yaw, d))) return { at: ahead(at, yaw, d - 0.25 + 1.8), yaw };
  return { at: [e.x - e.nx * 1.8, e.z - e.nz * 1.8] as XZ, yaw: yawFromDir(-e.nx, -e.nz) };
}

interface Host { target(id: string): string; cross(spec: HeroSpec, k: Passage): void; retrace(spec: HeroSpec, w: InnerWay): void }
const hosts = new WeakMap<HeroSpec, Host>();
let arriving: { spec: HeroSpec | undefined; at: XZ; yaw: number; level: number; } | null = null;

export function occupy(ctx: Ctx, spec: HeroSpec, on: () => boolean): () => void {
  const F = fittingOf(spec), offs: (() => void)[] = [], end = () => { for (const f of offs.splice(0)) f(); };
  if (ctx.physics && ctx.services.world?.cuts?.list.length) { openTerrain.add(ctx.physics); offs.push(() => { openTerrain.delete(ctx.physics); }); }
  const N = spec.behind, outer = N && hosts.get(spec);
  if (N && outer) {
    for (const g of arrivals(N)) {
      const w = wayBack(N, g), twin = spec.hops.some((k) => k.at.level === w.at.level && gap(k.at.at, w.at.at) < 1);
      const p = w.at, at = w.loose ? { get x() { return p.at[0]; }, get y() { return p.y; }, get z() { return p.at[1]; } } : { x: p.at[0], y: p.y, z: p.at[1] };
      offs.push(ctx.interactions.add({ label: backLabel(N, w), at, radius: 2.3, priority: 1, action: twin ? 'vehicle' : 'interact', enabled: on, run: () => outer.retrace(spec, w) }));
    }
    offs.push(() => { N.came = undefined; });
  }
  const K = F ?? lower.bare?.(spec);
  if (!K) { if (lower.visit) offs.push(lower.visit(spec, null)); return end; }
  const { buildings: B, signage: G, interiors: I } = ctx.services, ids = K.joined.filter((id) => !B?.isHidden?.(id));
  for (const id of ids) { B?.setHidden(id, true); G?.setHidden?.(id, true); }
  if (ids.length) offs.push(() => { for (const id of ids) { B?.setHidden(id, false); G?.setHidden?.(id, false); } });
  const C = clearingOf(spec, K);
  if (C) offs.push(clearGround(ctx, C));
  const under = C && lower.occupy?.(ctx, C);
  if (under) offs.push(under);
  if (lower.visit) offs.push(lower.visit(spec, C));
  if (!F) return end;
  if (C && !under && (F.dips.length || F.hollows.length)) { dipped.set(ctx.physics, (x, y, z) => C.prisms.some((q) => y < q.hi && y > q.lo - 0.5 && inRect(q.box, x, z, 0.5))); offs.push(() => { dipped.delete(ctx.physics); }); }
  const host = hosts.get(spec);
  if (host) for (const k of F.links) {
    const id = host.target(k.to), b = ctx.geo.buildings.get(id);
    if (!b || id === spec.b.id || !I.canEnter(id)) { console.warn(`[interiors] ${spec.id}: link ${k.id} leads to ${k.to}, which cannot be entered`); continue; }
    offs.push(ctx.interactions.add({ label: enterLabel(k.label || b.name || 'the building next door'), at: { x: k.at.at[0], y: k.at.y, z: k.at.at[1] }, radius: 2.2, reach: { own: 0.8 }, priority: 1, action: 'interact', enabled: on, run: () => host.cross(spec, k) }));
  }
  return end;
}
export const arrivedBy = (spec: HeroSpec, footing: Footing) => (arriving?.spec === spec ? landing(spec, nearestLevel(spec, arriving.level), arriving.at, arriving.yaw, footing) : undefined);
export function arrivedOn(P: Plan): XZ | undefined {
  if (!arriving) return undefined;
  const q = P.frame.toLocal(...arriving.at);
  return P.spotAt(q[0], q[1], 30) ?? spotToward(P, q) ?? undefined;
}

export class Siting<H extends Hosted> implements Host {
  private ctx: Ctx;
  private heroes: Roster<H>;
  private T: Travel<H>;
  private owners: Set<string> | null = null;
  private homing: (() => void) | null = null;

  readonly far: FarFloors | null;
  readonly raised: RaisedDoors;
  private read = new Map<string, { e: AssetEntry; doors: Entrance[]; named?: NamedDoor[] }>();

  constructor(ctx: Ctx, heroes: Roster<H>, T: Travel<H>) { this.ctx = ctx; this.raised = new RaisedDoors(ctx); this.heroes = heroes; this.T = T; this.far = T.floors ? new FarFloors(T.floors, () => T.floors!.refresh()) : null; if (T.floors) onVehicleDoors(T.floors.refresh); }

  prepare(e: AssetEntry, b: Building, doors: Entrance[]): Surroundings {
    if (isInner(e)) return {};
    const A = this.around(e, b);
    pairWith(!this.ctx.config?.capture, this.ctx.assets?.entries, (A.joined ?? []).map((j) => this.ctx.geo.buildings.get(j.id) ?? { id: j.id }));
    if (!this.far) return A;
    if (mentionsIds((e.extra?.interior ?? {}) as Record<string, unknown>)) A.named = namedDoors(this.ctx.assets?.entries?.values(), [b, ...(A.joined ?? []).map((j) => this.ctx.geo.buildings.get(j.id) ?? { id: j.id })]);
    this.read.set(e.id, { e, doors, named: A.named });
    return A;
  }
  private route() {
    const P = this.T.floors, ground = (x: number, z: number) => this.ctx.geo.height(x, z);
    if (P && this.far) for (const h of this.heroes.values()) {
      const { spec } = h, was = this.read.get(spec.id);
      if (!was) continue;
      const others = this.heroes.of(spec.b.id).filter((q) => q !== h).map((q) => q.spec);
      try {
        const R = routeDoors(spec, was.e, { doors: was.doors, ground, named: was.named, layOut: P.lays(spec.b.id), passage: (d, id) => { const o = this.ctx.geo.buildings.get(id); return !!(o && P.passage(o, d)); } }, others);
        for (const q of R?.refused ?? []) console.warn(`[interiors] ${spec.id}: exit ${q.exit.id} names a door ${q.off.toFixed(0)} m away, which is ignored`);
        if (R) routeSideDoors(spec, was.e, boundDoors(spec)?.height ?? ((d) => doorY(d) ?? ground(...d.at)), tenantsIn(this.ctx, spec.b.id), others);
        if (R) this.far.add(spec, [spec, ...others], boundDoors(spec)?.height ?? ((d) => doorY(d) ?? ground(...d.at)));
      } catch (err) { console.warn(`[interiors] could not route the doors of ${spec.id}`, err); }
    }
    yieldToNeighbours([...this.heroes.values()].flatMap((h) => routingOf(h.spec) ?? []), ground);
    this.read.clear();
  }
  routing(spec: HeroSpec) { return routingOf(spec); }
  private routed(id: string) { const h = this.heroes.of(id)[0]; return h && !h.broken && routingOf(h.spec) ? h.spec : undefined; }
  beside(id: string, d: Entrance) { const s = this.routed(id); return s && this.far?.wants(s, d) ? s : undefined; }
  closed(id: string, d: Entrance) { if (isClosed(id, d)) return true; const s = this.routed(id); return !!s && routeOf(s, d)?.to === 'closed'; }
  lockedNote(id: string, d: Entrance) {
    if (isClosed(id, d)) return lockedNote(d.at, wayAround(id, d)?.at);
    const s = this.routed(id), to = (s ? routingOf(s)!.routes : []).filter((r) => r.to === 'exit').map((r) => r.door).sort((m, n) => gap(m.at, d.at) - gap(n.at, d.at))[0];
    return lockedNote(d.at, to?.at);
  }
  waysIn(id: string, any = false): Entrance[] | undefined {
    const s = this.routed(id);
    if (!s) return doorsLeft(id);
    const R = routingOf(s)!, mine = R.routes.filter((r) => r.b === id);
    const low = (fittingOf(s)?.doors ?? this.T.doors(s.b)).filter((d) => (ownerOf(s, d) ?? s.b.id) === id && !routeOf(s, d));
    const rank = (d: Entrance) => (d.main ? 0 : 1);
    const ways = [...mine.filter((r) => r.to === 'exit').map((r) => r.door), ...low].sort((m, n) => rank(m) - rank(n));
    if (R.front.b === id && ways.includes(R.front.door) && !(ways[0].main && !R.front.door.main)) ways.unshift(...ways.splice(ways.indexOf(R.front.door), 1));
    const side = mine.filter((r) => r.to === 'generated').map((r) => r.door);
    if (any) return [...ways, ...side];
    return ways.length ? ways : side;
  }

  sites() {
    const out = [];
    for (const h of this.heroes.values()) {
      if (h.broken) continue;
      const s = h.spec, b = s.b, F = fittingOf(s), lead = this.heroes.of(b.id)[0]?.spec;
      const open = this.everyDoor(s).filter((d) => this.offers({ b, e: d }) && admits(s, {}, d) && !(lead && turnsAway(lead, d)) && this.heroes.at(b.id, d) === h);
      const first = F?.only ? undefined : this.waysIn(b.id)?.[0];
      const exit = (d: Entrance) => { const i = s.exits.findIndex((x) => sameDoor(x.serves ?? x.door, d) || sameDoor(x.door, d)); return i < 0 ? 99 : i; };
      const rank = (d: Entrance) => F?.only ? exit(d) : (d === first ? 0 : 1000) + ((ownerOf(s, d) ?? b.id) === b.id ? 0 : 500) + (d.main ? 0 : 200) + exit(d);
      const doors = open.map((d) => ({ d, r: rank(d) })).sort((m, n) => m.r - n.r).map(({ d }) => { const step = stepOf(d); return step ? { ...d, step } : d; });
      out.push({ id: s.id, buildingId: b.id, name: siteName(s), tenant: !!F?.only, joined: F?.joined.slice() ?? [], owners: ownersOf(this.ctx.assets?.get?.(s.id), b, siteName(s), !!F?.only, this.ctx.data.businesses ?? []), doors });
    }
    return out;
  }

  offered(id: string): Entrance[] | undefined {
    const all = this.heroes.of(id), b = this.ctx.geo.buildings.get(id);
    if (!b || !all.some((h) => !h.broken)) return undefined;
    const own = all.flatMap((h) => (fittingOf(h.spec)?.added ?? []).filter((e) => this.offers({ b: h.spec.b, e })));
    return [...this.T.doors(b).filter((e) => this.offers({ b, e })), ...own];
  }

  pick(id: string, o: Ask, door?: Entrance): H | null {
    const { interiors: I, player } = this.ctx.services;
    return this.heroes.pick(id, o, door, (spec) => (I.inside ? undefined : this.near(id, spec, player.position)));
  }

  target(id: string) { return id; }
  find(t: { buildingId: string; interiorId: string }) { return this.ctx.geo.buildings.get(t.buildingId) ?? (t.interiorId ? this.ctx.data.buildings.find((q) => q.interiorId === t.interiorId) : undefined); }

  around(e: AssetEntry, b: Building): Surroundings {
    const ctx = this.ctx, ids = joinedIds(e, b.id), joined: NonNullable<Surroundings['joined']> = [];
    if (ids.length && !this.owners) this.owners = new Set((ctx.assets.find?.('interiors') ?? []).filter((q) => q.extra?.interior).map((q) => {
      return this.find(heroTarget(q))?.id ?? '';
    }));
    for (const id of ids) { const o = ctx.geo.buildings.get(id); if (o?.polygon?.[0]?.length && this.T.vacant(id) && !this.heroes.has(id) && !this.owners!.has(id) && ![...this.heroes.values()].some((h) => fittingOf(h.spec)?.joined.includes(id))) joined.push({ id, doors: this.T.doors(o) }); }
    const shop = AT_DRAWN_DOOR[e.id], f = shop ? ctx.services.signage?.get(shop) : undefined;
    const drawn = f && f.buildingId === b.id && (f.mode === 'full' || f.mode === 'office') ? { at: f.door, yaw: f.yaw } : undefined;
    const sunk = sunkOf(ctx.services.world?.cuts, b.id);
    return { joined, drawn, ...(sunk && { sunk }), open: (at, yaw) => (sunk?.on(at) || inWallCut(ctx, at) ? { at, yaw } : openAir(ctx, at, yaw)) };
  }

  attach(index: SpatialHash<Threshold>) {
    const put = (b: Building, e: Entrance) => { const [x, z] = e.at; index.insert({ b, e, at: { x, y: doorY(e) ?? this.ctx.geo.height(x, z), z } }, { minX: x, minZ: z, maxX: x, maxZ: z }); };
    for (const h of new Set(this.heroes.values())) {
      const F = fittingOf(h.spec);
      if (h.spec.behind) hosts.set(h.spec, this);
      if (!F) continue;
      hosts.set(h.spec, this);
      for (const id of F.joined) if (!this.heroes.has(id)) this.heroes.set(id, h);
      for (const e of F.added) put(h.spec.b, e);
    }
    this.route();
    showShopDoors(this.ctx, [...this.heroes.values()].map((h) => h.spec));
    for (const h of this.heroes.values()) this.raised.add(h);
  }
  drop(id: string) {
    for (const h of this.heroes.of(id)) {
      const j = fittingOf(h.spec)?.joined ?? [];
      if (h.spec.b.id !== id) { this.heroes.delete(id); if (j.includes(id)) j.splice(j.indexOf(id), 1); } else for (const q of j.splice(0)) this.heroes.delete(q);
    }
  }

  offers({ b, e }: Pick<Threshold, 'b' | 'e'>) {
    if (this.closed(b.id, e)) return false;
    const live = this.heroes.of(b.id).filter((h) => !h.broken).map((h) => fittingOf(h.spec));
    return isOwnDoor(e) ? live.some((F) => F?.added.includes(e)) : !live.some((F) => F?.taken.includes(e));
  }
  name({ b, e }: Threshold) {
    const h = this.heroes.at(b.id, e), F = h && fittingOf(h.spec);
    if (h && this.beside(b.id, e) && sideName(e)) return sideName(e);
    if (!h || !F) return undefined;
    if (admits(h.spec, {}, e)) return siteName(h.spec);
    if (F.only) { const n = besideTenants(this.heroes.of(b.id).map((q) => q.spec), b, e, tenantsIn(this.ctx, b.id)); if (n) return n; }
    return (!b.name && e.name) || undefined;
  }

  laidOut({ b, e }: Pick<Threshold, 'b' | 'e'>) {
    if (!this.heroes.has(b.id) || this.beside(b.id, e)) return true;
    const h = this.heroes.pick(b.id, {}, e, () => undefined);
    return !h || !covers(h.spec, {});
  }

  private doorsAround(spec: HeroSpec): Entrance[] {
    const lead = this.heroes.of(spec.b.id)[0]?.spec;
    return lead && routingOf(lead) ? this.everyDoor(spec).filter((e) => !turnsAway(lead, e)) : this.everyDoor(spec);
  }
  private everyDoor(spec: HeroSpec): Entrance[] {
    const all = this.heroes.of(spec.b.id), b = spec.b;
    if (all.length < 2) return fittingOf(spec)?.doors ?? this.T.doors(b);
    return [...new Set<Entrance>([...this.T.doors(b), ...all.flatMap((h) => fittingOf(h.spec)?.doors ?? [])])].filter((e) => this.offers({ b, e }));
  }

  near(id: string, spec: HeroSpec, p: V3): Entrance | undefined {
    const F = fittingOf(spec), far = (d: Entrance) => Math.hypot(d.at[0] - p.x, d.at[1] - p.z);
    const shared = this.heroes.of(spec.b.id).length > 1;
    if (!F && !shared) return this.doorsAround(spec).filter((e) => far(e) < 15).sort((m, n) => far(m) - far(n))[0];
    const c = (d: Entrance) => far(d) + (Math.abs((doorY(d) ?? this.ctx.geo.height(...d.at)) - p.y) > 2.5 ? 15 : 0);
    const hit = this.doorsAround(spec).filter((d) => far(d) < 15).sort((m, n) => c(m) - c(n))[0];
    if (id === spec.b.id || !F || (hit && ownerOf(spec, hit) === id)) return hit;
    const theirs = F.doors.filter((d) => ownerOf(spec, d) === id && !turnsAway(spec, d));
    return theirs.find((d) => d.main) ?? theirs[0] ?? hit;
  }
  approach(spec: HeroSpec, mode: '' | 'main' | 'far', chosen: Entrance | null) {
    const a = this.usual(spec, mode, chosen);
    return a && 'skip' in a ? a : this.raised.approach(a ?? chosen ?? spec.exits[0]?.door) ?? a;
  }
  private usual(spec: HeroSpec, mode: '' | 'main' | 'far', chosen: Entrance | null) {
    const F = fittingOf(spec), R = routingOf(spec);
    if (R) {
      const ways = [R.front.door, ...this.doorsAround(spec).filter((d) => d !== R.front.door)];
      const off = (d: Entrance) => gap(d.at, R.front.door.at);
      chosen = mode === 'far' ? ways.reduce((m, d) => (off(d) > off(m) ? d : m)) : (mode === '' && ways.find((d) => !!chosen && sameDoor(d, chosen))) || R.front.door;
      if (mode === 'far' && off(chosen) < 1) return { skip: 'only one door leads into the authored interior' };
      if (!F) return { ...chosen, stand: ahead(chosen.at, chosen.yaw, 2) };
    }
    if (!F) return null;
    if (F.only && mode === 'far') return { skip: 'other doors of the building keep their own interior' };
    const list = F.doors.slice();
    let door: Entrance | undefined = F.only ? spec.exits[0].door : chosen ?? spec.exits[0]?.door;
    if (door && (F.taken.some((d) => sameDoor(d, door!)))) {
      const want = door;
      door = (mode === 'main' ? list.find((d) => d.main && ownerOf(spec, d) === spec.b.id) : undefined) ?? list.sort((m, n) => gap(m.at, want.at) - gap(n.at, want.at))[0];
    }
    if (!door) return null;
    return { ...door, stand: stepOf(door) ?? ahead(door.at, door.yaw, 2) };
  }
  warms(spec: HeroSpec, t: Threshold, left: string | null) { return !this.same(t.b.id, left) && admits(spec, {}, t.e); }
  same(id: string, other: string | null | undefined) { const h = this.heroes.get(id); return id === other || (!!h && h.spec.b.id === other); }
  away(spec: HeroSpec, p: V3) { return this.everyDoor(spec).every((e) => Math.hypot(e.at[0] - p.x, e.at[1] - p.z) > 25); }

  out(d: Entrance, floor: Probe): Out {
    const up = this.raised.out(d);
    if (up) return up;
    const spot = stepOf(d);
    const from = spot ? { ...d, at: ahead(spot, d.yaw, -1.8) } : d;
    return fromDoor(this.ctx, from, outside(from, floor));
  }

  private into(h: H, to: Place) { return this.T.into ? this.T.into(h, to) : this.T.back(h, to); }
  inward(k: HeroHop, rest: () => Promise<void>): Promise<void> | null {
    const q = this.heroes.inward(k);
    if (!q) return null;
    q.h.spec.behind!.came = q.w;
    return (async () => { if (!(await this.into(q.h, q.w.at))) await rest(); })();
  }
  retrace(spec: HeroSpec, w: InnerWay) {
    const T = this.T, h = T.here(), host = h && h.spec === spec ? this.heroes.before(h) : undefined;
    if (!host) return;
    T.go(async () => {
      if (!host.broken && (await this.into(host, backThrough(w.hop)))) return;
      await this.ctx.services.interiors.exit();
    }, w.hop.kind === 'elevator' ? 'elevator_ding' : 'door_metal');
  }

  cross(spec: HeroSpec, k: Passage) {
    const T = this.T, h = T.here(), id = this.target(k.to), I = this.ctx.services.interiors;
    if (!h || h.spec !== spec) return;
    const at = k.arrive ?? ahead(k.at.at, k.at.yaw, 1.5);
    T.go(async () => {
      const dest = this.pick(id, { level: k.level, at });
      arriving = { spec: dest?.spec, at, yaw: k.yaw, level: k.level };
      try { await T.enter(id, { level: k.level, at, yaw: k.yaw }); } finally { arriving = null; }
      const st = I.inside;
      if (!st || T.here() === h) return;
      const p = this.ctx.services.player.position;
      this.homing?.();
      const { x, y, z } = p, level = st.level, there = st.building.id, got = T.here();
      if (got && (fittingOf(got.spec)?.links ?? []).some((q) => this.pick(this.target(q.to), { level: q.level, at: q.arrive ?? ahead(q.at.at, q.at.yaw, 1.5) }) === h && Math.abs(q.at.y - y) < 2.5 && gap(q.at.at, [x, z]) < 6)) return;
      await h.known();
      const off = () => { rm(); ev(); if (this.homing === off) this.homing = null; };
      const rm = this.ctx.interactions.add({ label: enterLabel(spec.layout.name || spec.b.name || ''), at: { x, y, z }, radius: 2.5, priority: 2, action: 'interact',
        enabled: () => I.inside?.building.id === there && I.inside.level === level && T.free() && !h.broken, run: () => T.go(() => T.back(h, backFrom(k)), 'door_metal') });
      const ev = this.ctx.events.on('interior:exit', off);
      this.homing = off;
    }, 'door_metal');
  }
}
