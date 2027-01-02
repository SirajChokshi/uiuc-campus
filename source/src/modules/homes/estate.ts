import { comingIn, type ComingIn } from '../../core/entry-ahead.ts';
import { intentOf, placing } from '../../core/spawn-guard.ts';
import * as THREE from 'three/webgpu';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import type { AssetEntry } from '../../core/assets.ts';
import type { Building, Interior, Polygon, Provenance, Room, XZ } from '../../core/data.ts';
import { boundsOf, inPolygon, ringArea, wrapAngle, yawFromDir, yawForward } from '../../core/geo.ts';
import { groundLevel, movedHome, movedNames, type MovedHome } from '../../core/moved-home.ts';
import { alias, arrive, job as tracked, jobOf } from '../../core/indoor-progress.ts';
import type { RAPIER, V3 } from '../../core/physics.ts';
import { keepModelOnGpu, watchImages } from '../../core/kept-images.ts';
import { packFar } from './hillclimb/mem-tmaps.ts';
import { approach, type Doorway } from '../../core/reach.ts';
import { shareTwins } from './twin-maps.ts';
import { bounded } from '../../core/preload-pace.ts';
import { hidden } from '../../core/seamless/burst-pace.ts';
import { tripTo, walking } from '../../core/seamless/tripcalm.ts';
import { dueSoon } from './seamless/tripcalm-left.ts';
import type { Ctx } from '../../core/types.ts';
import type { WalkInBuilding, WalkInState } from './api.ts';
import { arrival, blocksCamera, clearance, FRAMED, framedArrival } from './arrival.ts';
import { trimBeds } from './int-homes/site/beds.ts';
import { copiesOf, earlyCopies, oweCopies, packHome, packHomeTick, packsAhead, unpackHome } from './blocks.ts';
import { indoorOnly } from './int-homes/outside/marks.ts';
import { toLocal2, toWorld2, type Frame2 } from './fit.ts';
import { IndoorDetail } from './detail.ts';
import { orderRooms } from './draw-order.ts';
import { packLeftovers } from './leftover-blocks.ts';
import { dressFar, HifiHome, loadCollider, reflections } from './hifi.ts';
import { leafInWay } from './hifi-panes.ts';
import { isHifi } from './hifi-spec.ts';
import { Sliders } from './int-homes/doors/slide.ts';
import { StairwellView } from './homes/stairwell.ts';
import { HomeSight } from './sight.ts';
import { alone } from './homes-entry/alone.ts';
import { swapsOf } from './homes-entry/swap.ts';
import { SwapPlan } from './homes-entry/swap-plan.ts';
import { dropWarm, warmAhead } from './homes-entry/swap-warm.ts';
import { InnerDoors } from './int-homes/doors/swing.ts';
import type { InteriorsEntrance } from '../interiors/api.ts';
import { Backoff, WAITS } from '../interiors/retry.ts';
import { backHome } from './rendering/backing.ts';
import { dropVertices, restVertices } from './idle-vertices.ts';
import { refresh, TAG } from './isolate.ts';
import { capRoof, capRoofGently } from './rendering/roof-cap.ts';
import { turns } from './turns.ts';
import { TV } from './media.ts';
import { obj, point, type P3, type Spot } from './meta.ts';
import { findPatios, patioDoors, PatioLabel, type Patio } from './patio.ts';
import { floodNav, type Act, type Nav } from './plan.ts';
import { HomePreload, KEEP_S, TRIP_MS, TRIP_NEAR } from './preload.ts';
import { floorMap, pickSpot, ROOMY, type Stand } from './reach.ts';
import { drivePreload, freePassed, mayPreload, owedPreload, preparing, roomFor } from './memcap/index.ts';
import { booting, startNear } from './seamless/near-homes-start.ts';
import { watchNear, type NearHome } from './seamless/near-homes-watch.ts';
import { noteTripHome, tripLoad, tripLoaded } from './seamless/tripload-home.ts';
import { homeStops, inHomeCab } from './int-homes/elevator/stops.ts';

type Obj = Record<string, unknown>;
const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.map(obj) : []);
const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const isPoly = (p: unknown): p is Polygon => Array.isArray(p) && Array.isArray(p[0]) && p[0].length >= 3;

const HOLD_S = 5;
const SOLID_M = 90;

export interface Place { p: P3; yaw: number }
interface Box { c: P3; s: P3; yaw: number; kind: string }
export interface Storey { level: number; y: number; h: number; clear: number; name: string; node: string }
export interface EstateSpot extends Spot { y: number; home: boolean; room: string; level: number }

export interface EstateSpec {
  origin: P3; yaw: number;
  door: Place; entrances: (Place & { name: string })[]; outside: Place; inside: Place; spawn: Place & { level: number }; unitDoor?: Place;
  floors: Storey[];
  rooms: { id: string; name: string; kind: string; level: number; home: boolean; poly: Polygon }[];
  stairs: { from: number; to: number; rect: number[]; start: XZ; end: XZ; yaw: number;   off?: [XZ, XZ] }[];
  boxes: Box[]; shell: Box[];
  meshes: { v: number[]; i: number[] }[];
  spots: { act: Act; p: P3; target: P3; yaw: number; home: boolean; room: string; level: number }[];
  lights: { p: P3; level: number; home: boolean; color: string; range: number }[];
  doors: { node: string; closed: number; open: number; at: P3 }[];
  tagline?: string;
  moved?: MovedHome;
}

function standoff(v: unknown): [XZ, XZ] | undefined {
  const l = (Array.isArray(v) ? v : []).map(point).filter((p): p is P3 => !!p);
  if (l.length < 2) return undefined;
  const past = (p: P3, q: P3): XZ => { const d = Math.hypot(p[0] - q[0], p[2] - q[2]) || 1; return [p[0] + ((p[0] - q[0]) / d) * 0.5, p[2] + ((p[2] - q[2]) / d) * 0.5]; };
  return [past(l[0], l[1]), past(l[l.length - 1], l[l.length - 2])];
}

export function readEstate(e: AssetEntry, known: (a: string) => a is Act): EstateSpec | null {
  const x = obj(e.extra), pl = obj(x.placement), col = obj(x.collision), origin = point(pl.position);
  if (!origin || !Array.isArray(col.floors) || !Array.isArray(x.rooms)) return null;
  const yaw = num(pl.yaw), o: Frame2 = { x: origin[0], z: origin[2], yaw, w: 0, d: 0 };
  const local = (w: unknown): P3 | null => { const q = point(w); if (!q) return null; const [a, b] = toLocal2(o, q[0], q[2]); return [a, q[1] - origin[1], b]; };
  const at = (v: unknown) => point(obj(v).local) ?? local(obj(v).position);
  const place = (v: unknown): Place | null => { const p = at(v); return p && { p, yaw: num(obj(obj(v).local).yaw, num(obj(v).yaw) - yaw) }; };
  const d = obj(x.door), door = place(d), spawn = place(x.spawn), inside = place(d.inside), outside = place(d.outside);
  const floors = list(x.floors).map((f) => ({ level: num(f.level), y: num(f.y), h: num(f.height, 3), clear: num(f.clearHeight, num(f.height, 3)), name: str(f.name), node: str(f.node) })).sort((a, b) => a.y - b.y);
  const rooms = list(x.rooms).filter((r) => isPoly(r.polygon)).map((r) => ({ id: str(r.id), name: str(r.name), kind: str(r.kind), level: num(r.level), home: r.inHome === true, poly: r.polygon as Polygon }));
  if (!door || !spawn || !inside || !outside || !floors.length || !rooms.some((r) => r.home)) return null;
  rooms.sort((a, b) => Math.abs(ringArea(a.poly[0])) - Math.abs(ringArea(b.poly[0])));
  const boxes = (v: unknown): Box[] => list(v).flatMap((b) => { const c = point(b.center), s = point(b.size); return c && s ? [{ c, s, yaw: num(b.yaw), kind: str(b.kind) }] : []; });
  const groups = [obj(col.outside), ...list(col.floors)];
  const others = list(x.entrances).flatMap((e) => {
    const q = e.main === true || e.kind === 'closed' ? null : point(e.at), p = q && local([q[0], num(e.y, origin[1] + door.p[1]), q[2]]);
    return p ? [{ p, yaw: num(e.yaw) - yaw, name: str(e.name) }] : [];
  });
  const homeRooms = new Set(rooms.filter((r) => r.home).map((r) => r.id)), moved = movedHome(x);
  return {
    origin, yaw, door, entrances: [{ ...door, name: str(d.name) }, ...others], inside, outside, unitDoor: place(x.unitDoor) ?? undefined,
    spawn: { ...spawn, level: num(obj(x.spawn).level, num(x.level)) }, floors, rooms,
    stairs: list(x.stairs).filter((s) => Array.isArray(s.rect) && Array.isArray(s.start)).map((s) => ({ from: num(s.from), to: num(s.to), rect: s.rect as number[], start: s.start as XZ, end: (Array.isArray(s.end) ? s.end : s.start) as XZ, yaw: num(s.yaw), off: standoff(s.path) })),
    boxes: trimBeds(e.id, groups.flatMap((g) => boxes(g.boxes))), shell: boxes(obj(e.collider).parts),
    meshes: groups.map((g) => obj(g.walkable)).filter((m) => Array.isArray(m.indices) && m.indices.length && Array.isArray(m.vertices)).map((m) => ({ v: m.vertices as number[], i: m.indices as number[] })),
    spots: indoorOnly(list(x.interactions)).flatMap((i) => {
      const act = str(i.act), p = at(i);
      if (!known(act) || !p) return [];
      const target = local(i.target) ?? [p[0], p[1] + 1, p[2]];
      const face = act === 'sit' || act === 'tv' ? num(i.seatYaw, num(i.yaw)) : num(i.yaw, yawFromDir(p[0] - target[0], p[2] - target[2]));
      return [{ act, p, target, yaw: face - yaw, home: i.inHome !== false, room: str(i.roomId), level: num(i.level) }];
    }),
    lights: list(x.lights).flatMap((l) => { const p = at(l); return p ? [{ p, level: num(l.level), home: homeRooms.has(str(l.roomId)), color: str(l.color) || '#ffe2bd', range: num(l.range, 7) }] : []; }),
    doors: list(x.doors).flatMap((q) => { const p = point(q.hinge); return p && str(q.node) ? [{ node: str(q.node), closed: num(q.closedYaw), open: num(q.openYaw), at: p }] : []; }),
    tagline: moved ? movedNames(moved, x).tagline : str(x.tagline) || str(obj(x.home).tagline) || undefined,
    ...(moved && { moved }),
  };
}

const MID_REACH: Record<string, number> = { home_healey: 60 };
const LIGHT_TRIES = 2;
const COMING = 30;

export class Estate {
  readonly group = new THREE.Group();
  readonly f: Frame2;
  readonly storey: Storey;
  readonly interior: Interior;
  readonly prov: Provenance;
  readonly radius: number;
  readonly entrances: InteriorsEntrance[];
  here: { s: Storey; room: string | null } | null = null;
  onPatio = false;
  private airy = false;
  private patios: Patio[] | null;
  private patioLabel = new PatioLabel<Room>();
  private ctx: Ctx; spec: EstateSpec; entry: AssetEntry; b: Building;
  private x0: number; private z0: number;
  private lods: { level: number; max: number; obj?: THREE.Object3D | null; load?: Promise<void>; far?: ReturnType<typeof dressFar>; idle?: number; letGo?: () => void; fails?: Backoff; making?: THREE.Object3D }[];
  private hifi: HifiHome | null = null;
  private shown: THREE.Object3D | null = null;
  private plan = new SwapPlan();
  private far: RAPIER.Collider[] = []; private near: RAPIER.Collider[] = [];
  private lamps: (() => void)[] = [];
  private glow: [THREE.MeshStandardMaterial, number][] = []; private windows: [THREE.MeshStandardMaterial, number][] = [];
  private leaves: { o: THREE.Object3D; at: V3; closed: number; swing: number; t: number; len?: number; way?: Doorway; open?: boolean; wait?: number }[] = [];
  private levels: { s: Storey; o: THREE.Object3D }[] = [];
  private wells: StairwellView;
  private sight: HomeSight;
  lampsOn = true;
  private sliders: Sliders;
  private inner: InnerDoors;
  private detail: IndoorDetail;
  private ahead: HomePreload;
  private seen?: [number, number]; private want = -1; private trip: { x: number; z: number; until: number } | null = null;
  private gaveUp = -Infinity;
  private hold = -1;
  private pending = 0;
  private arrived?: Place; private grid?: Nav; private stands = new Map<Storey, Stand[]>();

  constructor(ctx: Ctx, entry: AssetEntry, spec: EstateSpec, b: Building, prov: Provenance) {
    this.ctx = ctx; this.entry = entry; this.spec = spec; this.b = b; this.prov = prov;
    this.wells = new StairwellView(spec);
    this.patios = patioDoors(entry, spec).length ? null : [];
    this.sight = new HomeSight(ctx, entry.extra);
    this.detail = new IndoorDetail(ctx, this, (x, z) => this.settle(x, z));
    this.group.name = `home:${entry.id}`; Object.assign(this.group, { detailOf: this });
    this.group.position.set(...spec.origin); this.group.rotation.y = spec.yaw;
    ctx.scene.add(this.group);
    this.sliders = new Sliders(ctx, entry.extra);
    this.inner = new InnerDoors(ctx, entry.extra);
    const bb = boundsOf(spec.rooms.flatMap((r) => r.poly[0]));
    this.x0 = bb.minX; this.z0 = bb.minZ;
    const o: Frame2 = { x: spec.origin[0], z: spec.origin[2], yaw: spec.yaw, w: 0, d: 0 }, [fx, fz] = toWorld2(o, bb.minX, bb.minZ);
    this.f = { x: fx, z: fz, yaw: spec.yaw, w: bb.maxX - bb.minX, d: bb.maxZ - bb.minZ };
    this.radius = Math.max(Math.abs(bb.minX), Math.abs(bb.maxX), Math.abs(bb.minZ), Math.abs(bb.maxZ));
    this.storey = spec.floors.find((f) => f.level === spec.spawn.level) ?? spec.floors[0];
    const lods = (entry.lods ?? []).filter((l) => l.path);
    this.lods = (lods.length ? lods : [{ level: 0, max_distance_m: 1500 }]).map((l, i) => ({ level: l.level, max: num(l.max_distance_m, [60, 200, 1200][i] ?? 1500) }));
    if (isHifi(entry)) {
      this.hifi = new HifiHome(ctx, entry, spec, this.group);
      if (this.lods.length > 1) this.lods[0].max = Math.min(this.lods[0].max, 60);
      const mid = MID_REACH[entry.id];
      if (mid && this.lods.length > 2) this.lods[1].max = Math.min(this.lods[1].max, mid);
    }
    this.ahead = new HomePreload(ctx, this, entry.id, spec, this.radius, this.lods[0].max, this.lods[0].level, [...this.detail.entrances], this.hifi?.spec);
    this.detail.ahead = this.ahead; noteTripHome(this, this.ahead);
    this.detail.early = (when) => earlyCopies(ctx, when, () => !!this.here);
    this.far = spec.shell.map((q) => this.box(q, 'building'));
    this.entrances = spec.entrances.map((q, i) => {
      const { at, y, yaw } = this.at(q), [fx, fz] = yawForward(q.yaw), e: InteriorsEntrance = { at, yaw, main: i === 0, ...(q.name && { name: q.name }) };
      const reach = this.reach(q), k = reach ?? 1, step: P3 = [q.p[0] + fx * k, q.p[1], q.p[2] + fz * k], o = this.W(step);

      if (((isPoly(b.polygon) && inPolygon(b.polygon, o.x, o.z)) || (i === 0 && spec.moved && this.raised(o)) || ctx.services?.world?.cuts?.at(o.x, o.z) || (i === 0 && (reach !== undefined || this.walledOff(q)))) && this.floorAt(step)) {
        e.doorY = y;
        if (reach !== undefined) e.doorReach = reach;
        this.far.push(this.box({ c: [q.p[0] + fx, q.p[1] - 0.1, q.p[2] + fz], s: [1.2, 0.2, 2], yaw: q.yaw, kind: 'floor' }, TAG));
      }
      return e;
    });
    this.interior = {
      id: str(entry.extra?.interiorId) || b.interiorId || b.id, buildingId: b.id, name: b.name || entry.name, kind: b.kind, provenance: prov,
      floors: spec.floors.map((f) => ({
        level: f.level, name: f.name, y: spec.origin[1] + f.y - (Number.isFinite(b.baseY) ? b.baseY : 0), height: f.clear, openings: [],
        rooms: spec.rooms.filter((r) => r.level === f.level).map((r): Room => ({ id: r.id, name: r.name, kind: r.kind, polygon: r.poly.map((ring) => ring.map(([x, z]) => toWorld2(o, x, z))) as Polygon })),
        links: spec.stairs.filter((s) => s.from === f.level).map((s) => ({ kind: 'stairs' as const, at: toWorld2(o, ...s.start), yaw: s.yaw + spec.yaw })),
      })),
    };
  }

  U(p: P3): P3 { return [p[0] - this.x0, p[1], p[2] - this.z0]; }
  W(p: P3): V3 { const [x, z] = toWorld2(this.f, p[0] - this.x0, p[2] - this.z0); return { x, y: this.spec.origin[1] + p[1], z }; }
  at({ p, yaw }: Place) { const w = this.W(p); return { at: [w.x, w.z] as XZ, y: w.y, yaw: yaw + this.spec.yaw }; }
  L(v: V3): P3 { const [x, z] = toLocal2(this.f, v.x, v.z); return [x + this.x0, v.y - this.spec.origin[1], z + this.z0]; }
  put({ p, yaw }: Place, snap = false, out = false) { const w = this.W(p); this.keep(); return placing(this.ctx, out ? 'outdoor' : 'indoor', w.x, w.z, () => arrive(this.ctx, () => this.ctx.services.player.teleport(w.x, w.z, yaw + this.spec.yaw, snap ? undefined : w.y))); }
  private raised(o: V3) { const g = this.ctx.geo?.height?.(o.x, o.z); return g !== undefined && o.y - g > 0.3; }
  private walledOff({ p, yaw }: Place) {
    const [fx, fz] = yawForward(yaw), hit = (x: number, z: number) => this.spec.boxes.some(({ c, s, yaw: a }) => {
      if (c[1] + s[1] / 2 < p[1] + 0.4 || c[1] - s[1] / 2 > p[1] + 1.7) return false;
      const [u, w] = toLocal2({ x: c[0], z: c[2], yaw: a, w: 0, d: 0 }, x, z);
      return Math.hypot(Math.max(0, Math.abs(u) - s[0] / 2), Math.max(0, Math.abs(w) - s[2] / 2)) < 0.4;
    });
    return this.spec.boxes.length > 0 && [1.9, 2.4, 2.8].every((d) => hit(p[0] + fx * d, p[2] + fz * d));
  }
  private reach({ p, yaw }: Place) {
    const [fx, fz] = yawForward(yaw), pad = 0.2, from = 0.4, far = 2;
    const ahead = this.blocks(p[1], (lo, hi) => lo < 1.7 && hi > 0.4);
    const run = clearance(ahead, p[0] - this.x0 + fx * from, p[2] - this.z0 + fz * from, fx, fz, far - from - pad, pad);
    if (run <= 0) return undefined;
    const gap = from + run + pad;
    if (gap >= far - 1e-6 || gap < 1) return undefined;
    return Math.round(Math.max(0.6, Math.min(gap - 0.45, Math.max(gap / 2 + 0.1, gap - 0.8))) * 100) / 100;
  }
  private get snaps() {
    const p = this.spec.outside.p;
    if (p[1] >= groundLevel(this.spec.floors, this.spec.inside.p[1]) - 0.05) return false;
    const w = this.W(p), g = this.ctx.services.world?.groundY(w.x, w.z) ?? this.ctx.geo.height(w.x, w.z);
    return !(w.y - g > 0.3 && this.floorAt(p));
  }
  walkIn(): WalkInBuilding {
    const out = this.at(this.spec.outside);
    if (this.snaps) out.y = this.ctx.services.world?.groundY(...out.at) ?? this.ctx.geo.height(...out.at);
    return { buildingId: this.b.id, interior: this.interior, inside: this.at(this.spec.inside), outside: out, open: !!this.hifi, prepare: () => alias(this, this.prepare().then(() => {})) };
  }
  private floorAt([x, y, z]: P3) {
    const side = (ax: number, az: number, bx: number, bz: number) => (bx - ax) * (z - az) - (bz - az) * (x - ax);
    for (const { v, i } of this.spec.meshes) for (let t = 0; t < i.length; t += 3) {
      const a = i[t] * 3, b = i[t + 1] * 3, c = i[t + 2] * 3;
      if (Math.abs((v[a + 1] + v[b + 1] + v[c + 1]) / 3 - y) > 0.3) continue;
      const s = [side(v[a], v[a + 2], v[b], v[b + 2]), side(v[b], v[b + 2], v[c], v[c + 2]), side(v[c], v[c + 2], v[a], v[a + 2])];
      if (s.every((q) => q >= 0) || s.every((q) => q <= 0)) return true;
    }
    return this.spec.boxes.some(({ c, s, yaw }) => {
      if (Math.abs(c[1] + s[1] / 2 - y) > 0.3) return false;
      const [u, w] = toLocal2({ x: c[0], z: c[2], yaw, w: 0, d: 0 }, x, z); return Math.abs(u) <= s[0] / 2 && Math.abs(w) <= s[2] / 2;
    });
  }
  goOut() { return this.put(this.spec.outside, this.snaps, true); }
  holds(v: V3) { return !!this.locate(v); }
  patioAt(v: V3): object | null { const q: { s: Storey; patio?: object } | null = this.locate(v); return q?.patio ?? null; }
  hallway(): Place | null {
    const d = this.spec.unitDoor; if (!d) return null;
    const [fx, fz] = yawForward(d.yaw), off = (k: number): P3 => [d.p[0] + fx * k, d.p[1], d.p[2] + fz * k];
    const out = off(0.9), hall = this.locate(this.W(out))?.room, home = this.locate(this.W(off(-0.9)))?.room;
    return hall && !hall.home && home?.home ? { p: out, yaw: d.yaw } : null;
  }

  private box(q: Box, kind: string) { return this.ctx.physics.addBox(this.W(q.c), { x: q.s[0], y: q.s[1], z: q.s[2] }, q.yaw + this.spec.yaw, { kind, id: this.b.id }); }
  solid(on: boolean) {
    if (on === this.near.length > 0) return;
    const ph = this.ctx.physics;
    this.far.forEach((c) => c.setEnabled(!on));
    if (on) {
      this.near = this.spec.boxes.map((q) => this.box(q, TAG));
      this.patios ??= findPatios(this.entry, this.spec);
      for (const m of this.spec.meshes) {
        const v = new Float32Array(m.v.length);
        for (let i = 0; i < v.length; i += 3) { const w = this.W([m.v[i], m.v[i + 1], m.v[i + 2]]); v[i] = w.x; v[i + 1] = w.y; v[i + 2] = w.z; }
        this.near.push(ph.addTrimesh(v, new Uint32Array(m.i), { kind: TAG, id: this.b.id }));
      }
    } else { this.near.forEach((c) => ph.remove(c)); this.near = []; }
    refresh(this.ctx);
  }

  private async fetch(i: number) {
    if (i > 0) return this.obtain(i);
    const over = this.ahead.begin(), room = roomFor(this.ctx, this);
    if (this.here && this.ahead.on) this.ahead.hurry();
    this.detail.copies = this.ahead.on && packsAhead(this.ctx);
    let o: THREE.Object3D | null = null;
    try { return (o = await this.obtain(i)); } finally { over(); room(); tripLoaded(this, o); }
  }
  private async obtain(i: number) {
    const l = this.lods[i], A = this.ctx.assets, J = jobOf<'homestead'>(l);
    if (!watchImages(this.ctx.renderer)) return this.shade(i, await this.load(i, await this.detail.fetch(i, l.level, () => J.item('model', A.model(this.entry.id, l.level), this.entry, l.level))));
    const g = await this.detail.fetch(i, l.level, () => J.item('model', A.gltf(this.entry.id, l.level, undefined, true), this.entry, l.level));
    const o = await this.load(i, g && shareTwins(cloneSkinned(g.scene)));
    if (g && o) l.letGo = keepModelOnGpu(g);
    if (g && o && i > 0) packFar(o);
    return this.shade(i, o);
  }
  private async shade(i: number, o: THREE.Object3D | null) {
    if (i > 0 || !o || !this.hifi || !this.ahead.on || !this.ctx.renderer?.shadowMap?.enabled) return o;
    const rest = turns(() => this.ahead.trips > 0 || !!this.here || this.ctx.time < this.hold || hidden());
    await rest();
    backHome(this.ctx, o, this.spec.doors);
    await rest();
    await capRoofGently(this.ctx, o, this.spec, rest);
    await rest();
    this.shaded.add(o);
    return o;
  }
  private async load(i: number, o: THREE.Object3D | null) { if (o) this.lods[i].making = o;
    const l = this.lods[i], J = jobOf<'homestead'>(l);
    if (!o || !this.hifi) return o;
    if (i > 0) { l.far = i === 1 && this.lods.length > 2 ? this.hifi.dressNear(o, this.entry) : dressFar(o, this.hifi.spec.bake.vertex, this.ctx.config.quality, this.hifi.daylight, this.entry); return o; }
    J.as(this.hifi);
    const again = (l.fails?.fails ?? 0) < LIGHT_TRIES;
    this.hifi.whole = again;
    const dressed = await J.on('lightmaps', this.hifi.dress(o)).then(() => true, (e) => { console.error('[homes] hifi', e); return false; });
    if (this.hifi.gaveUp || (!dressed && again)) throw new Error('the light of the home did not load');
    if (this.hifi.spec.collider && !this.solidMesh) {
      this.solidMesh = await J.item('collider', loadCollider(this.ctx, this.hifi.spec.collider), this.hifi.spec.collider);
      if (this.solidMesh) { this.spec.meshes.push(this.solidMesh); if (this.near.length) { this.solid(false); this.solid(true); } }
    }
    return o;
  }
  private solidMesh: { v: number[]; i: number[] } | null = null;
  private shaded = new WeakSet<THREE.Object3D>();

  private evict(i: number) {
    const o = this.lods[i].obj;
    if (!o || i === this.lods.length - 1 || o === this.shown || swapsOf(this.ctx)?.holds(o)) return;
    this.drop(i, o);
  }
  private drop(i: number, o: THREE.Object3D) {
    const l = this.lods[i];
    if (i === 0) { this.nearing = null; this.ahead.freed(); this.detail.free(); } else dropWarm(o);
    l.letGo?.(); l.letGo = undefined;
    o.removeFromParent(); l.obj = undefined; l.load = undefined; l.far?.free(); l.far = undefined; l.idle = undefined;
    if (i === 0) { this.sight.free(); this.levels = []; this.leaves = []; this.sliders.free(); this.inner.free(); this.wells.show([], undefined, this.group, () => [0, 0, 0]); this.glow = []; }
    const mine = new Set<THREE.Material>();
    o.traverse((n) => { const m = (n as THREE.Mesh).material; if (m && !Array.isArray(m)) mine.add(m); });
    this.windows = this.windows.filter(([m]) => !mine.has(m));
    if (i === 0) { unpackHome(o); dropVertices(o); }
    if (this.hifi && i === 0) {
      this.hifi.dropAhead();
      this.hifi.dispose();
      this.hifi = new HifiHome(this.ctx, this.entry, this.spec, this.group, false);
    }
    void this.ctx.assets.release(this.entry.id, l.level);
  }
  private lod(i: number) {
    const l = this.lods[i];
    if (l.fails?.due && l.obj === null) this.again(i);
    return (l.load ??= (i ? this.make(i, l) : tracked('homestead', () => this.make(i, l), [l, this], { lightmaps: !Object.keys(this.hifi?.spec.bake.files ?? {}).length, collider: !this.hifi?.spec.collider || this.solidMesh }))
      .catch((e) => this.broke(i, e)));
  }
  private again(i: number) {
    const l = this.lods[i];
    l.obj = l.load = undefined;
    if (i === 0) { this.ahead.freed(); this.detail.free(); }
  }
  private broke(i: number, e: unknown) {
    const l = this.lods[i], o = l.making, load = l.load;
    console.error('[homes] load', e);
    if (l.obj) return;
    try {
      if (o) this.drop(i, o);
      else if (i === 0) { this.ahead.freed(); this.detail.free(); }
      if (i === 0 && this.here) this.light();
    } catch (err) { console.error('[homes] load', err); }
    l.making = undefined; l.obj = null; l.load = load;
    (l.fails ??= new Backoff()).fail();
  }
  private make(i: number, l: Estate['lods'][number]) {
    return this.fetch(i).then((o) => {
      if (!o) { l.obj = null; (l.fails ??= new Backoff()).fail(); return; }
      l.fails = undefined;
      const inner = o.getObjectByName('interior');
      if (!this.hifi) o.traverse((n) => {
        const m = n as THREE.Mesh; if (!m.geometry) return;
        const mat = m.material as THREE.MeshStandardMaterial;
        if (mat.transparent || mat.name.startsWith('emissive_')) m.castShadow = false;
        if (mat.name === 'emissive_window' && !this.windows.some(([w]) => w === mat)) this.windows.push([mat, mat.emissiveIntensity]);
      });
      if (!this.hifi) inner?.traverse((n) => {
        const m = n as THREE.Mesh; if (!m.geometry) return;
        const mat = m.material as THREE.MeshStandardMaterial;
        if (!/_ceiling|_shell/.test(n.name + (n.parent?.name ?? ''))) m.castShadow = false;
        if (i === 0 && /^emissive_(lamp|light)/.test(mat.name) && !this.glow.some(([w]) => w === mat)) this.glow.push([mat, mat.emissiveIntensity]);
      });
      const shaded = this.shaded.delete(o);
      if (!shaded) backHome(this.ctx, o, this.spec.doors, i > 0);
      if (i > 0 && this.hifi) capRoof(this.ctx, o, this.spec);
      if (i === 0) {
        if (!shaded) capRoof(this.ctx, o, this.spec);
        packHome(this.ctx, o, this.detail.copies ? this.detail.stages : null, this.entry.id);
        const B = this.detail.copies ? copiesOf(o) : undefined;
        if (B) { B.missed = (t) => this.ahead.send(t); B.lead = () => this.ahead.lead(); }
        oweCopies(this.ctx, o, this.detail.soon, this.group);
        this.detail.release = B ? () => B.release() : null;
        this.ahead.attach({ stages: this.detail.stages, expects: B && ((t) => B.expects(t)), shows: B && ((t) => B.shows(t)), outside: B && ((ms) => B.outside(ms)), after: B && ((work) => B.after(work)) });
        this.detail.ready();
        for (const s of this.spec.floors) { const n = s.node && o.getObjectByName(s.node); if (n) this.levels.push({ s, o: n }); }
        for (const d of this.spec.doors) { const n = o.getObjectByName(d.node); if (n) { n.rotation.set(0, d.closed, 0); this.leaves.push({ o: n, at: this.W(d.at), closed: d.closed, swing: wrapAngle(d.open - d.closed), t: 0 }); } }
      }
      o.visible = false; this.group.add(o);
      o.updateMatrixWorld(true);
      if (i === 0) this.sliders.load(o);
      if (i > 0) { l.obj = o; l.making = undefined; this.reveal(); return; }
      const upper = new Set(this.levels.filter((q) => q.s !== this.spec.floors[0]).map((q) => q.o));
      const later = upper.size && !this.detail.full ? (m: THREE.Object3D) => { for (let n: THREE.Object3D | null = m; n; n = n.parent) if (upper.has(n)) return true; return false; } : undefined;
      const done = () => { l.obj = o; l.making = undefined; if (this.here) this.want = 0; if (this.detail.full) this.ahead.fill(); this.reveal(); };
      if (!this.ahead.on) { void this.ahead.loaded(o, []); done(); return; }
      return this.ahead.loaded(o, this.hifi?.textures() ?? [], later).then(done, done);
    });
  }
  private reveal() {
    const i = this.want;
    if (i >= 0 && !this.ctx.config.capture) this.show(this.lods.slice(i).find((l) => l.obj)?.obj ?? this.lods.find((l) => l.obj)?.obj ?? null);
  }
  private async settle(x?: number, z?: number) {
    if (x !== undefined && z !== undefined) startNear(this.ctx, this, x, z);

    if (x !== undefined && z !== undefined && this.away(x, z) < SOLID_M) this.solid(true);
    if (x === undefined || z === undefined || this.ctx.config.capture || !this.ctx.assets || this.ctx.chunks?.opening) return this.detail.settle(x, z);
    const d = this.away(x, z), i = this.pick(d), last = this.lods.length - 1, A = this.ahead;
    const mode = this.ctx.services.player?.mode, inside = this.detail.wantsAt(x, z);
    if (i !== 0 || !A.on || mode === 'drive' || mode === 'ride' || !this.detail.arrivesAt(x, z, TRIP_NEAR) || (intentOf(this.ctx, x, z) === 'indoor' && !inside)) return this.detail.settle(x, z);
    this.trip = { x, z, until: Infinity };
    A.trips++;
    A.leadUntil = -Infinity;
    try {
      if (!inside || A.starting) void tripLoad(this.ctx, this, () => this.lod(0), A.starting ? booting : undefined);
      this.stream(x, z);
      A.hurry();
      const l = this.lods[i];
      const work = (async () => {
        if (inside) await this.detail.enter(tripLoad(this.ctx, this, () => this.lod(0))); else await this.lod(0);
        if (!l.obj) await this.lod(last);
      })();
      const hop = this.seen && Math.hypot(x - this.seen[0], z - this.seen[1]) < 60;
      const again = this.ctx.time - this.gaveUp < 10;
      if (!again && !(await bounded(work, hop ? TRIP_MS / 4 : TRIP_MS))) this.gaveUp = this.ctx.time;
      this.reveal();
      const p = this.ctx.services.player?.position;
      if (this.near.length && p) this.update(0, p);
    } finally { A.trips--; if (this.trip) this.trip.until = this.ctx.time + 2; }
  }
  private away(x: number, z: number) { return Math.max(0, Math.hypot(x - this.spec.origin[0], z - this.spec.origin[2]) - this.radius); }
  private pick(d: number) {
    const k = this.ctx.config.quality === 'low' ? 0.4 : 1;
    return this.lods.findIndex((l) => d < l.max * k + (l.obj && l.obj === this.shown ? 10 : 0));
  }
  prepare() { return alias(this, preparing(this.ctx, this, () => this.preparing())); }
  private keep() { this.hold = this.ctx.time + HOLD_S; this.solid(true); }
  private async preparing() {
    this.keep();
    this.pending++;
    try {
      const first = this.lods[0];
      if (first.obj === null && first.fails && first.fails.age >= WAITS[0]) this.again(0);
      this.ahead.leadUntil = -Infinity;
      const load = tripLoad(this.ctx, this, () => this.lod(0), this.ahead.starting ? booting : undefined); this.ahead.hurry(); this.ahead.kept = true;
      await this.detail.enter(load);
      this.keep();
      if (this.lods[0].obj) { this.want = 0; this.ahead.fill(); this.show(this.lods[0].obj); }
      return !!this.lods[0].obj;
    } finally { this.pending--; }
  }
  private show(o: THREE.Object3D | null) {
    const swaps = swapsOf(this.ctx), here = !!this.here || this.ctx.time < this.hold;
    if (this.trip) swaps?.end(this.entry.id); else if (here) swaps?.hurry(this.entry.id);
    if (o === this.shown) return;
    if (o && o === this.lods[0].obj) this.storeysShown();
    if (swaps && o && this.shown && !this.trip) swaps.swap(this.entry.id, this.shown, o, here);
    else { swaps?.end(this.entry.id); if (this.shown) this.shown.visible = false; if (o) o.visible = true; }
    this.shown = o; if (o) this.shine();
    if (this.here) this.roomsFirst();
  }
  private roomsFirst() {
    const swaps = swapsOf(this.ctx);
    if (!swaps || !this.lods[0].obj || !swaps.holds(this.lods[0].obj)) return;
    swaps.indoors(this.entry.id, this.here && !this.onPatio && this.showing ? this.levels.find((l) => l.s === this.here!.s)?.o ?? null : null);
  }

  stream(x: number, z: number) {
    if (this.trip) { if (this.ctx.time > this.trip.until || (this.trip.until < Infinity && Math.hypot(x - this.trip.x, z - this.trip.z) < 30)) this.trip = null; else ({ x, z } = this.trip); }
    if (!this.trip) this.seen = [x, z];
    const d = this.away(x, z);
    if (this.pending) this.hold = Math.max(this.hold, this.ctx.time + HOLD_S);
    this.solid(!!this.here || this.ctx.time < this.hold || d < (this.near.length ? 110 : SOLID_M));
    const early = this.ahead.on && !this.trip ? this.plan.pick(this.ctx, this.pick(d), this.lods, this.shown, this.spec.origin[0], this.spec.origin[2], d) : null;
    this.ahead.held = early !== null && this.plan.held;
    this.ahead.follow(!!this.lods[0].load);
    this.detail.follow(this.ctx.services.player?.position ?? null);
    if (this.ahead.coming && !this.ahead.startLead && this.lods.length > 1 && (this.lods[0].load || (this.ahead.driving ? drivePreload(this.ctx, this, d) : mayPreload(this.ctx, this, d) || owedPreload(this.ctx, this, d)))) void this.lod(0);
    if (this.ahead.passed && this.lods[0].obj) freePassed(this.ctx, this);
    if (this.detail.full) this.ahead.fill();
    watchNear(this.ctx, this as unknown as NearHome, d);
    this.ahead.site.sharp(this.detail.sharp);
    if (this.shown && this.shown === this.lods[0].obj) restVertices(this.ctx, this.shown);
    let i = this.pick(d);
    this.ahead.arriving = false;
    if (this.ahead.on && !this.trip) {
      i = early ?? this.plan.pick(this.ctx, i, this.lods, this.shown, this.spec.origin[0], this.spec.origin[2], d);
      const k = this.plan.ahead;
      this.ahead.arriving = this.plan.arriving;
      if (k > 0 && !this.here && this.ctx.time >= this.hold) void this.lod(k).then(() => { if (this.want > k) warmAhead(this.ctx, this.lods[k].obj); });
    }
    if (this.here || this.ctx.time < this.hold) i = 0;
    else if (i === 0 && this.ahead.startLead) i = 1;
    this.want = i;
    const last = this.lods.length - 1;
    if (d < this.lods[last].max) void this.lod(last);
    if (i < 0) { this.show(null); this.unload(i, d); return; }
    void this.lod(i);
    this.show(this.lods.slice(i).find((l) => l.obj)?.obj ?? this.lods.find((l) => l.obj)?.obj ?? null);
    this.unload(i, d);
    const full = this.lods[0].obj;
    if (full && full === this.shown && this.hifi) packLeftovers(full, this.ctx.time, copiesOf(full), this.detail.stages);
  }
  private unload(want: number, d: number) {
    this.lods.forEach((l, j) => {
      const keep = j === 0 && this.ahead.on && this.ahead.kept;
      if (!l.obj || (want >= 0 && (j >= want || d < l.max + 80)) || (j === 0 && this.ahead.coming) || (j > 0 && j === this.plan.ahead)) { l.idle = undefined; return; }
      l.idle ??= this.ctx.time;
      const left = (keep ? KEEP_S : 10) - (this.ctx.time - l.idle);
      if (left < 0 || (dueSoon(left) && this.leftBehind(l.max))) this.evict(j);
    });
  }

  private leftBehind(max: number) {
    const t = tripTo();
    return !!t && !this.trip && !this.ahead.trips && this.away(t.x, t.z) > max + 80;
  }

  get model(): THREE.Object3D | null { return this.lods[0].obj ?? this.ahead.site.state.model; }
  get wanted() { return this.want === 0; }
  get loading() { return !!this.lods[0].load && this.lods[0].obj === undefined; }
  get showing() { return !!this.shown && this.shown === this.lods[0].obj; }
  get dressing(): HifiHome | null { return this.hifi; }
  get hifiModel() { return !!this.hifi; }
  get reflecting() { return !!this.hifi && !!this.here && !this.onPatio && this.shown === this.lods[0].obj; }
  draw(before?: () => void) { if (this.here && !this.onPatio) { this.clearView(); if (this.detail.sharp && alone(this.ctx, this.lods, this.shown)) this.hifi?.draw(this.here, this.lampsOn, before); } }

  private nearing: { way: number; s: Storey; c: ComingIn; step: number } | null = null;
  private look = 0; private owed = 0;
  private ready(dt: number, p: V3) {
    const o = this.lods[0].obj;
    if (!this.hifi || !o || o !== this.shown || !this.ahead.on) { this.nearing = null; return; }
    if (walking.out?.(this)) { this.look = 0; return; }
    if ((this.look -= dt) <= 0 || (this.nearing && this.nearing.c.model !== o)) {
      this.look = 0.5;
      let way = -1, best = COMING;
      this.entrances.forEach((q, i) => { const d = Math.hypot(q.at[0] - p.x, q.at[1] - p.z); if (d < best && Math.abs(this.spec.origin[1] + this.spec.entrances[i].p[1] - p.y) < 6) { best = d; way = i; } });
      const pl = this.ctx.services.player;
      if (way < 0 || pl?.vehicle || swapsOf(this.ctx)?.holds(o)) this.nearing = null;
      else if (this.nearing?.way !== way || this.nearing.c.model !== o) {
        const q = this.spec.entrances[way], [fx, fz] = yawForward(q.yaw);
        const s = [...this.spec.floors].reverse().find((f) => q.p[1] > f.y - 0.5) ?? this.spec.floors[0];
        const at = way ? this.W([q.p[0] - fx * 1.5, q.p[1], q.p[2] - fz * 1.5]) : this.W(this.spec.inside.p);
        this.nearing = { way, s, step: 0, c: { building: this.b.id, group: this.group, model: o, level: s.level, floorY: this.spec.origin[1] + s.y, x: at.x, z: at.z } };
      }
    }
    const n = this.nearing;
    if (!n || this.owed-- > 0) return;
    const t = performance.now();
    if (n.step === 0) { if (!this.hifi.ahead(n.s)) n.step = 1; }
    else if (n.step === 1) { n.step = 2; this.arrival(); }
    else comingIn(this.ctx, n.c);
    this.owed = Math.min(8, Math.floor((performance.now() - t) / 5));
  }

  private clearView() {
    const c = this.ctx.camera.position, p = this.ctx.services.player.position;
    for (const l of this.leaves) {
      const near = !!this.here && l.t > 0.5 && c.y > l.at.y - 0.2 && c.y < l.at.y + 2.6 && Math.abs(c.x - l.at.x) < 3 && Math.abs(c.z - l.at.z) < 3;
      if (near && l.len === undefined) l.len = leafLength(l.o);
      l.o.visible = !(near && leafInWay(l.o.rotation.y + this.spec.yaw, l.len!, c.x - l.at.x, c.z - l.at.z, p.x - l.at.x, p.z - l.at.z, l.o.visible ? 0.4 : 0.5));
    }
  }
  static reflectionsReady(ctx: Ctx) { return reflections(ctx).ready(); }

  shine() {
    if (!this.shown) return;
    const night = this.ctx.services.env?.night ?? 0;
    for (const [m, k] of this.windows) m.emissiveIntensity = k * (0.05 + night);
    if (this.hifi) for (const l of this.lods) if (l.obj === this.shown) l.far?.glow(night);
  }
  update(dt: number, p: V3, moved = false) {
    const lit = this.onPatio ? null : this.here;
    if (this.onPatio || this.airy) this.air();
    if (this.onPatio) this.namePatio();
    packHomeTick(this.lods[0].obj, dt, !!lit);
    orderRooms(this.lods[0].obj, !!lit);
    const night = this.ctx.services.env?.night ?? 0;
    for (const [m, k] of this.windows) m.emissiveIntensity = k * (0.05 + night);
    if (this.hifi) { for (const l of this.lods) if (l.obj && l.obj === this.shown) l.far?.glow(night); this.hifi.update(dt, lit, this.lampsOn, moved); }
    if (!this.near.length) return;
    if (!this.here) this.ready(dt, p); else this.nearing = null;
    this.sliders.update(dt, p);
    this.inner.track(this.leaves, p, dt);
    for (const l of this.leaves) {
      const want = this.inner.has(l) ? this.inner.want(l) : Math.abs(p.y - l.at.y) < 1.5 && Math.hypot(p.x - l.at.x, p.z - l.at.z) < 2.6 && this.approached(l, p, dt) ? 1 : 0;
      if (l.t === want) continue;
      l.t += THREE.MathUtils.clamp(want - l.t, -dt * 2.5, dt * 3.5);
      l.o.rotation.set(0, l.closed + l.swing * THREE.MathUtils.smoothstep(l.t, 0, 1), 0);
    }
    const cur = this.here?.s;
    this.roomsFirst();
    this.storeys();
    this.wells.show(this.levels, cur?.level, this.group, () => this.L(p));
    const full = this.lods[0].obj;
    this.sight.update(full && full === this.shown && !swapsOf(this.ctx)?.holds(full) ? full : null, this.onPatio ? undefined : cur, this.levels, this.leaves);
  }

  private storeys() {
    const cur = this.here?.s;
    for (const { s, o } of this.levels) o.visible = cur ? Math.abs(s.level - cur.level) <= 1 : s === this.spec.floors[0];
  }
  private storeysShown() {
    this.storeys();
    this.wells.show(this.levels, this.here?.s.level, this.group, () => this.L(this.ctx.services?.player?.position ?? this.group.position));
  }

  private approached(l: Estate['leaves'][number], p: V3, dt: number) {
    const r = this.ctx.interactions?.reach;
    if (!r) return true;
    if ((l.wait = (l.wait ?? 0) - dt) > 0 && dt > 0) return l.open!;
    l.wait = 0.1;
    return (l.open = approach(r, p, (l.way ??= doorway(l.o, l.at, l.closed, this.spec.yaw))));
  }

  private locate(v: V3): { s: Storey; room: EstateSpec['rooms'][number] | undefined; patio?: Patio } | null {
    const [x, y, z] = this.L(v);
    const s = [...this.spec.floors].reverse().find((f) => y > f.y - 0.5);
    if (!s || y > s.y + s.h) return null;
    const room = this.spec.rooms.find((r) => r.level === s.level && inPolygon(r.poly, x, z));
    if (room) return { s, room };
    const st = this.spec.stairs.find((q) => x > q.rect[0] && z > q.rect[1] && x < q.rect[2] && z < q.rect[3] && (q.from === s.level || q.to === s.level));
    if (st) return { s, room: undefined };
    const patio = (this.patios ??= findPatios(this.entry, this.spec)).find((q) => q.s === s && q.has(x, z));
    return patio ? { s, room: patio.room, patio } : null;
  }
  get atHome() { const id = this.here?.room; return !!id && this.spec.rooms.some((r) => r.id === id && r.home); }
  get active() { return this.near.length > 0; }
  get colliders(): readonly RAPIER.Collider[] { return this.near; }
  interiorOf(s: Storey): THREE.Object3D | null {
    const o = this.lods[0].obj;
    if (!o || o !== this.shown) return null;
    for (const l of this.levels) if (l.s === s) return l.o;
    return o;
  }
  track(v: V3): WalkInState | null | undefined {
    if (!this.here && !this.near.length) return;
    const q = this.locate(v), was = this.here;
    if (!q) {
      if (!was || this.between(v)) return;
      this.onPatio = this.airy = false;
      this.namePatio();
      this.here = null; for (const l of this.leaves) l.o.visible = true; this.hifi?.leave(); this.light();
      return null;
    }
    const moved = was?.s !== q.s, room = q.room?.id ?? (moved ? null : was!.room);
    if (!!q.patio !== this.onPatio) {
      this.onPatio = !!q.patio;
      if (was && !moved) {
        if (this.onPatio) { for (const l of this.leaves) l.o.visible = true; this.hifi?.leave(); }
        else this.air();
        this.light();
      }
    }
    if (!moved && room === was!.room) { this.namePatio(); return; }
    this.here = { s: q.s, room };
    this.namePatio();
    return { buildingId: this.b.id, level: q.s.level, roomId: room, floorY: this.spec.origin[1] + q.s.y, height: q.s.clear };
  }
  private air() {
    const { env, interiors } = this.ctx.services;
    if (!env?.setIndoors || (interiors && interiors.inside?.building.id !== this.b.id)) return;
    if (this.onPatio) { if (!this.airy || env.indoors) env.setIndoors(false); this.airy = true; }
    else if (this.airy) { this.airy = false; env.setIndoors(true); }
  }
  private namePatio() {
    const inside = this.ctx.services.interiors?.inside;
    this.patioLabel.set(inside, this.onPatio && inside?.building.id === this.b.id ? this.here?.room ?? null : null);
  }
  private between(v: V3) { return [[0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]].some(([a, c]) => this.locate({ x: v.x + a, y: v.y, z: v.z + c })); }
  light() {
    this.lamps.forEach((f) => f()); this.lamps = [];
    const env = this.ctx.services.env;
    if (this.hifi) { if (this.here && !this.onPatio) this.lamps = this.hifi.lights(this.here.s, this.lampsOn); return; }
    if (env?.addLamp && this.here && !this.onPatio) for (const l of this.spec.lights) if (l.level === this.here.s.level && (this.lampsOn || !l.home)) this.lamps.push(env.addLamp(this.W(l.p), l.color, 4, Math.max(8, l.range)));
    for (const [m, k] of this.glow) m.emissiveIntensity = this.lampsOn || !this.here ? k : 0.1;
  }
  setLamps(on: boolean) { this.lampsOn = on; this.light(); }

  spots(): EstateSpot[] {
    return this.spec.spots.map((s) => { const [x, y, z] = this.U(s.p); return { act: s.act, x, y, z, target: this.U(s.target), yaw: s.yaw, home: s.home, room: s.room, level: s.level }; });
  }
  arrival(): Place {
    if (this.arrived) return this.arrived;
    const { p, yaw } = this.spec.spawn, room = this.spec.rooms.find((r) => r.level === this.storey.level && inPolygon(r.poly, p[0], p[2]));
    if (!room) return this.spec.spawn;
    const [x, , z] = this.U(p);
    const a = FRAMED.has(this.entry.id) && !this.spec.moved ? framedArrival(this.nav(), { x, z, yaw }, p[1], this.x0, this.z0, room, this.spec)
      : arrival(this.nav(), { x, z, yaw }, this.blocks(p[1], blocksCamera), (u, v) => inPolygon(room.poly, u + this.x0, v + this.z0));
    return (this.arrived = { p: [a.x + this.x0, p[1], a.z + this.z0], yaw: a.yaw });
  }
  private blocks(y: number, on: (lo: number, hi: number) => boolean) {
    return this.spec.boxes.filter((b) => on(b.c[1] - b.s[1] / 2 - y, b.c[1] + b.s[1] / 2 - y)).map((b) => ({ x: b.c[0] - this.x0, z: b.c[2] - this.z0, hw: b.s[0] / 2, hd: b.s[2] / 2, yaw: b.yaw }));
  }
  roam(x: number, y: number, z: number, dx: number, dz: number, max: number, room: string) {
    const r = this.spec.rooms.find((q) => q.id === room);
    let d = clearance(this.blocks(y, (lo, hi) => lo < 1.9 && hi > 0.35), x, z, dx, dz, max, 0.35);
    for (let t = 0.1; r && t <= d; t += 0.1) if (!inPolygon(r.poly, x + dx * t + this.x0, z + dz * t + this.z0)) { d = Math.max(0, t - 0.4); break; }
    return d;
  }
  private standing(s: Storey): Stand[] {
    let cells = this.stands.get(s);
    if (cells) return cells;
    const spec = this.spec, y = s.y, floor: number[][] = [];
    const solids = spec.boxes.filter(({ c, s: q }) => c[1] + q[1] / 2 > y + 0.2 && c[1] - q[1] / 2 < y + 1.75).map(({ c, s: q, yaw }) => ({ x: c[0], z: c[2], hw: q[0] / 2, hd: q[2] / 2, yaw }));
    for (const { v, i } of spec.meshes) for (let t = 0; t + 2 < i.length; t += 3) {
      const a = i[t] * 3, b = i[t + 1] * 3, c = i[t + 2] * 3;
      if ([a, b, c].every((k) => Math.abs(v[k + 1] - y) < 0.1)) floor.push([v[a], v[a + 2], v[b], v[b + 2], v[c], v[c + 2]]);
    }
    for (const { c, s: q, yaw } of spec.boxes) {
      if (Math.abs(c[1] + q[1] / 2 - y) > 0.1) continue;
      const o: Frame2 = { x: c[0], z: c[2], yaw, w: 0, d: 0 }, [a, b, d, e] = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, w]) => toWorld2(o, (u * q[0]) / 2, (w * q[2]) / 2));
      floor.push([...a, ...b, ...d], [...a, ...d, ...e]);
    }
    const starts: XZ[] = [];
    for (const p of [spec.inside.p, spec.spawn.p]) if (Math.abs(p[1] - y) < 0.5) starts.push([p[0], p[2]]);
    for (const q of spec.entrances) if (Math.abs(q.p[1] - y) < 0.5) { const [fx, fz] = yawForward(q.yaw); starts.push([q.p[0] - fx * 1.2, q.p[2] - fz * 1.2]); }
    const on = spec.stairs.filter((q) => q.from === s.level || q.to === s.level);
    for (const q of on) {
      const [a, b] = q.from === s.level ? q.start : q.end;
      starts.push(q.off?.[q.from === s.level ? 0 : 1] ?? [a + Math.sin(q.yaw) * 0.5, b + Math.cos(q.yaw) * 0.5]);
      const [x0, z0, x1, z1] = q.rect;
      solids.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, hw: (x1 - x0) / 2, hd: (z1 - z0) / 2, yaw: 0 });
    }
    const rooms = spec.rooms.flatMap((r, id) => (r.level === s.level ? [{ id, poly: r.poly }] : []));
    cells = floorMap([this.x0, this.z0, this.x0 + this.f.w, this.z0 + this.f.d], rooms, floor.length ? floor : null, solids, starts);
    const cabs = homeStops(this.entry.extra).filter((q) => q.cab && q.level === s.level);
    if (cabs.length) cells = cells.filter((c) => !cabs.some((q) => inHomeCab(q, c.x, c.z)));
    this.stands.set(s, cells);
    return cells;
  }
  freeSpot(v: V3, away: number, fits?: (p: V3) => boolean): V3 | null {
    if (!this.here) return null;
    const { s } = this.here, rooms = this.spec.rooms, q = this.locate(v);
    const [lx, , lz] = this.L(v), [x, z] = q?.patio?.within ?? [lx, lz];
    const id = q?.room?.id ?? this.here.room, mine = rooms.findIndex((r) => r.id === id), home = mine >= 0 && rooms[mine].home;
    const cells = this.standing(s).filter((c) => rooms[c.room].home === home);
    const W = (c: Stand) => this.W([c.x, s.y, c.z]);
    const c = pickSpot(cells, x, z, away, (c) => (c.room === mine ? 0 : 4) + Math.max(0, ROOMY - c.gap) * 10, fits && ((c) => fits(W(c))));
    return c ? W(c) : this.W(this.arrival().p);
  }
  nav(): Nav {
    return (this.grid ??= this.layout());
  }
  private layout(): Nav {
    const cell = 0.2, nx = Math.ceil(this.f.w / cell), nz = Math.ceil(this.f.d / cell), free = new Uint8Array(nx * nz), r = 0.3, y = this.storey.y;
    for (const q of this.spec.rooms) {
      if (q.level !== this.storey.level || !q.home) continue;
      const bb = boundsOf(q.poly[0]);
      for (let i = Math.max(0, Math.floor((bb.minX - this.x0) / cell)); i < Math.min(nx, (bb.maxX - this.x0) / cell); i++) for (let j = Math.max(0, Math.floor((bb.minZ - this.z0) / cell)); j < Math.min(nz, (bb.maxZ - this.z0) / cell); j++)
        if (inPolygon(q.poly, this.x0 + (i + 0.5) * cell, this.z0 + (j + 0.5) * cell)) free[j * nx + i] = 1;
    }
    for (const { c, s, yaw } of this.spec.boxes) {
      if (c[1] + s[1] / 2 < y + 0.3 || c[1] - s[1] / 2 > y + 1.6) continue;
      const cs = Math.cos(yaw), sn = Math.sin(yaw), R = Math.hypot(s[0], s[2]) / 2 + r, [u, , w] = this.U(c);
      for (let i = Math.max(0, Math.floor((u - R) / cell)); i < Math.min(nx, (u + R) / cell); i++) for (let j = Math.max(0, Math.floor((w - R) / cell)); j < Math.min(nz, (w + R) / cell); j++) {
        const dx = (i + 0.5) * cell - u, dz = (j + 0.5) * cell - w;
        if (Math.abs(dx * cs - dz * sn) < s[0] / 2 + r && Math.abs(dx * sn + dz * cs) < s[2] / 2 + r) free[j * nx + i] = 0;
      }
    }
    return floodNav(nx, nz, cell, free, [this.spec.spawn.p[0] - this.x0, this.spec.spawn.p[2] - this.z0]);
  }

  screen(target: P3, yaw: number, level: number): TV | null {
    const root = this.lods[0].obj, node = this.levels.find((l) => l.s.level === level)?.o ?? root;
    if (!node) return null;
    node.updateMatrixWorld(true);
    const inv = this.group.matrixWorld.clone().invert(), at = new THREE.Vector3(target[0] + this.x0, target[1], target[2] + this.z0), [fx, fz] = yawForward(yaw);
    const pts: THREE.Vector3[] = [];
    node.traverse((n) => {
      const m = n as THREE.Mesh;
      if (!m.geometry || !(/emissive_screen|glass_dark/.test((m.material as THREE.Material).name) || (m.material as THREE.Material).userData.role === 'screen')) return;
      const P = m.geometry.attributes.position, M = inv.clone().multiply(m.matrixWorld);
      for (let i = 0; i < P.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(P, i).applyMatrix4(M); if (Math.abs(v.x * fx + v.z * fz - at.x * fx - at.z * fz) < 0.8 && v.distanceTo(at) < 1.1) pts.push(v); }
    });
    if (pts.length < 3) return null;
    let a0 = Infinity, a1 = -Infinity, y0 = Infinity, y1 = -Infinity, f1 = -Infinity;
    for (const v of pts) { const a = -v.x * fz + v.z * fx; a0 = Math.min(a0, a); a1 = Math.max(a1, a); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); f1 = Math.max(f1, v.x * fx + v.z * fz); }
    if (a1 - a0 < 0.4) return null;
    const tv = new TV(a1 - a0, y1 - y0), a = (a0 + a1) / 2, f = f1 + 0.01;
    tv.mesh.position.set(-fz * a + fx * f, (y0 + y1) / 2, fx * a + fz * f); tv.mesh.rotation.y = yaw;
    this.group.add(tv.mesh);
    return tv;
  }
}

function leafLength(o: THREE.Object3D) {
  o.updateWorldMatrix(true, true);
  const box = new THREE.Box3(), M = new THREE.Matrix4(), inv = o.matrixWorld.clone().invert(); let w = 0;
  o.traverse((n) => { const g = (n as THREE.Mesh).geometry; if (!g) return; if (!g.boundingBox) g.computeBoundingBox(); w = Math.max(w, box.copy(g.boundingBox!).applyMatrix4(M.multiplyMatrices(inv, n.matrixWorld)).max.x); });
  return w > 0.3 ? w : 0.9;
}

function doorway(o: THREE.Object3D, at: V3, closed: number, yaw: number): Doorway {
  o.updateWorldMatrix(true, true);
  const box = new THREE.Box3(), all = new THREE.Box3(), M = new THREE.Matrix4(), inv = o.matrixWorld.clone().invert();
  o.traverse((n) => { const g = (n as THREE.Mesh).geometry; if (!g) return; if (!g.boundingBox) g.computeBoundingBox(); all.union(box.copy(g.boundingBox!).applyMatrix4(M.multiplyMatrices(inv, n.matrixWorld))); });
  let x = all.isEmpty() ? 0 : -all.min.x > all.max.x ? all.min.x : all.max.x;
  if (!(Math.abs(x) > 0.3 && Math.abs(x) < 3)) x = 0.9;
  const e = o.parent?.matrixWorld.elements, turn = closed + (e ? Math.atan2(e[8], e[10]) : yaw);
  return { ax: at.x, az: at.z, bx: at.x + Math.cos(turn) * x, bz: at.z - Math.sin(turn) * x, y: at.y };
}
