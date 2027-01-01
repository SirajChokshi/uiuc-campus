import * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Vehicle, VehicleKind } from '../../../vehicles/api.ts';
import { dist } from '../../graph.ts';
import type { PackHost } from '../../packs.ts';
import type { Lot, Pose } from '../../packs/roadtrips/lot.ts';
import { many } from '../../packs/roadtrips/props.ts';
import { local, xz } from '../../packs/roadtrips/routes.ts';
import type { Level } from '../../packs/roadtrips/rules.ts';
import { giveWay } from '../../play-real/traffic/loose.ts';
import { drillFor, makeDrill, RIDES, type Drill, type DrillId, type Quirk, type Ride } from '../../play-remix/parking/drills.ts';
import { layDrill, type Free, type Layout, type Neighbour, type Spot } from '../../play-remix/parking/layout.ts';
import { pick, rngFrom, type Sites } from '../../sites.ts';
import { inside } from '../area.ts';
import { questSet, questWorld, type Area, type QuestSet } from '../index.ts';

export const KEY = 'parking:course';
const PAINTS = ['#8a1c1c', '#d8dadd', '#2b4f7e', '#5c6168', '#1f2226', '#6b7d5a', '#b9a47e'];
const CLUTTER = ['prop_sl_cart_blue', 'prop_sl_boxes', 'prop_chair_adirondack', 'prop_sl_crates', 'prop_sl_cart_green'];

export interface Card { key: string; drill: Drill; seed: string }
export interface Cone { p: XZ; home: XZ; v: XZ; fall: number; yaw: number; down: boolean }
export interface Parked { v: Vehicle; spot: Spot; n: Neighbour }
export interface Guestcar { v: Vehicle; round: number; pose: Pose }

export function cardFor(done: number, want?: { id: DrillId; quirk?: Quirk } | null): Card {
  const level = Math.min(2, Math.max(0, done)) as Level, seed = `drill:${done}:${want?.id ?? ''}:${want?.quirk ?? ''}`, r = rngFrom(seed);
  const id = want?.id ?? drillFor(done, r);
  return { key: seed, drill: makeDrill(id, level, r, want?.quirk), seed };
}

const endsOf = (lot: Lot): XZ[] => [local(lot.aisle.origin, lot.aisle.yaw, -6), local(lot.aisle.origin, lot.aisle.yaw, lot.aisle.length + 6)];
export const areaOf = (lot: Lot): Area => ({ path: endsOf(lot), r: lot.aisle.half + 8 });

export function freeIn(ctx: Ctx | undefined, sites: Sites | undefined): Free {
  if (!sites) return () => true;
  const N = ctx?.services.nature;
  return (at, yaw, w, l) => {
    for (const f of [-0.5, 0, 0.5]) for (const r of [-0.5, 0, 0.5]) if (sites.blocked(local(at, yaw, f * l, r * w), 0.3)) return false;
    return !N?.treesNear?.(at[0], at[1], l / 2 + 1).some((t) => Math.hypot(t.x - at[0], t.z - at[1]) < (t.trunk || 0.3) + w / 2);
  };
}

export function layoutOf(lot: Lot, card: Card, free: Free): Layout {
  const d = card.drill, asks = d.rounds.map((specs, k) => ({ specs, car: RIDES[d.guests[k]?.ride ?? d.ride].box }));
  const lay = layDrill(lot.aisle, asks, rngFrom(`${card.seed}!`), free, d.guests.length);
  const full = asks.every((_, k) => lay.spots.some((q) => q.round === k)) && lay.stand.length === d.guests.length;
  return full ? lay : layDrill(lot.aisle, asks, rngFrom(`${card.seed}!`), () => true, d.guests.length);
}

const body = (ctx: Ctx, kind: VehicleKind, id: string) => (ctx.services.vehicles.models?.(kind)?.some((m) => m.id === id) ? id : undefined);
const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e3 = new THREE.Euler(), v3 = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);

export class Grounds {
  readonly ctx: Ctx; readonly set: QuestSet; readonly card: Card; readonly lay: Layout;
  parked: Parked[] = [];
  guests: Guestcar[] = [];
  loaner: Vehicle | null = null;
  beaten = false;
  cones: Cone[] = [];
  clutter: { spot: Spot; at: XZ }[] = [];
  private mesh: THREE.InstancedMesh | null = null;

  constructor(ctx: Ctx, set: QuestSet, card: Card, lay: Layout) { this.ctx = ctx; this.set = set; this.card = card; this.lay = lay; }
  get drill() { return this.card.drill; }
  ground(x: number, z: number) { const g = this.ctx.services.world?.groundY(x, z); return g !== undefined && Number.isFinite(g) ? g : this.ctx.geo.height(x, z); }

  private car(id: string, kind: VehicleKind, pose: Pose, o: { color: string; modelId?: string; kinematic?: boolean; enterable?: boolean }, stays = false): Vehicle | null {
    const vs = this.ctx.services.vehicles, { at, yaw } = pose;
    const home = (v: Vehicle) => { if (v.kinematic !== !!o.kinematic) v.setKinematic(!!o.kinematic); v.place(at[0], this.ground(at[0], at[1]) + (o.kinematic ? 0 : 0.1), at[1], yaw, 0); };
    return this.set.keep<Vehicle | null>(id, {
      size: 3, at: (v) => xz(v!), blocks: false,
      build: () => { try { return vs.spawn(kind, at[0], at[1], yaw, { owner: 'activities', driver: 'none', ...o }) ?? null; } catch { return null; } },
      alive: (v) => !!v && vs.all.includes(v),
      reuse: (v) => {
        if (!v || v.driver === 'player') return false;
        v.indicator = null;
        if (stays && inside(this.set.area, xz(v))) return true;
        if (dist(xz(v), at) > 0.4 || Math.abs(Math.sin((v.yaw - yaw) / 2)) > 0.05) home(v);
        if (v.health < 100) vs.repair?.(v, 100);
        return true;
      },
      rest: (v) => { if (!v) return; v.indicator = null; v.doors?.close(); vs.setDamageRules?.(v, null); if (!v.kinematic) v.control(0, 0, 1); if (!o.kinematic) vs.setLocked?.(v, true, { hidden: true }); },
      drop: (v) => { if (v && vs.all.includes(v) && v.driver !== 'player') vs.remove(v); },
    });
  }

  private lent(id: string, r: Ride, pose: Pose, stays = false) { return this.car(id, r.kind, pose, { color: r.color, modelId: body(this.ctx, r.kind, r.model) }, stays); }

  build() {
    const { ctx, set, lay } = this, rng = rngFrom(`${this.card.seed}#`), A = ctx.assets, low = ctx.config?.quality === 'low';
    set.clear({ parked: true, stay: true });
    set.keep('warden', { blocks: false, build: () => ({ t: 0 }), drop: () => {}, idle: (w, dt) => { if ((w.t -= dt) <= 0) { w.t = 0.5; this.ward(); } } });
    this.ward();
    this.parked = []; this.guests = []; this.clutter = [];
    const homes: XZ[] = [];
    const ids = CLUTTER.filter((id) => A?.get?.(id));
    for (const b of lay.spots) {
      b.hood.forEach((c, i) => {
        const q = c.odd ? b.spec.quirk : 'plain', any = pick(PAINTS, rng);
        const color = q === 'classic' ? '#c9a227' : q === 'alarm' ? '#b80f14' : q === 'hog' ? '#15161a' : any;
        const modelId = q === 'classic' ? body(ctx, 'sports', 'veh_car_coupe_retro') : q === 'door' || q === 'crooked' ? body(ctx, 'sedan', 'veh_car_sedan_midsize') : undefined;
        const v = this.car(`n${b.id}.${i}`, c.kind, c, { color, kinematic: true, enterable: false, modelId });
        if (v) { giveWay(v, { from: 3, tether: 0.8 }); this.parked.push({ v, spot: b, n: c }); }
      });
      homes.push(...b.cones);
      b.clutter.forEach((p, k) => {
        if (!ids.length) { homes.push(p); return; }
        set.prop(`c${b.id}.${k}`, p, () => {
          const g = new THREE.Group();
          g.name = 'parking-clutter'; g.position.set(p[0], this.ground(p[0], p[1]), p[1]); g.rotation.y = b.inward + k;
          A.model(ids[(b.id + k) % ids.length], low ? 1 : 0).then((m) => { if (m) g.add(m); }, () => {});
          return g;
        }, { blocks: false, size: 1 });
        this.clutter.push({ spot: b, at: p });
      });
    }
    const kept = set.keep('cones', {
      blocks: false,
      build: () => {
        const mesh = many('cone', homes.length + 1, !low);
        mesh.name = 'parking-cones'; set.root.add(mesh);
        return { mesh, cones: homes.map((p): Cone => ({ p, home: p, v: [0, 0], fall: 0, yaw: 0, down: false })) };
      },
      reuse: (c) => { for (const q of c.cones) Object.assign(q, { p: q.home, v: [0, 0], fall: 0, yaw: 0, down: false }); },
      idle: (_c, dt) => this.move(dt),
      drop: (c) => { c.mesh.removeFromParent(); c.mesh.dispose(); },
    });
    this.mesh = kept.mesh; this.cones = kept.cones;
    this.draw();
    const d = this.drill;
    if (d.guests.length) d.guests.forEach((g, k) => {
      const pose = lay.stand[k];
      if (!pose || !lay.spots.some((q) => q.round === k)) return;
      const v = this.lent(`g${k}`, RIDES[g.ride], pose);
      if (v) this.guests.push({ v, round: k, pose });
    });
    else this.loaner = this.lent('loaner', RIDES[d.ride], lay.start);
  }

  ward() {
    const vs = this.ctx.services.vehicles, a = this.lay.aisle, c = local(a.a.at, a.a.yaw, a.length / 2), W = questWorld(this.ctx);
    for (const v of vs.near(c[0], c[1], a.length / 2 + a.reach + 10)) if (v.owner === 'vehicles' && v.driver === 'none' && inside(this.set.area, xz(v)) && !W.seen(xz(v), 3)) vs.remove(v);
  }

  raze() {
    for (const b of this.lay.spots) { b.hood.forEach((_, i) => this.set.release(`n${b.id}.${i}`, 'now')); b.clutter.forEach((_, k) => this.set.release(`c${b.id}.${k}`, 'now')); }
    for (const g of this.guests) this.set.release(`g${g.round}`, 'now');
    this.set.release('warden', 'now'); this.set.release('cones', 'now'); this.set.release('loaner', 'now');
  }

  move(dt: number) {
    let any = false;
    for (const c of this.cones) {
      if (!c.down || (c.fall >= 1 && Math.hypot(c.v[0], c.v[1]) < 0.05)) continue;
      any = true; c.fall = Math.min(1, c.fall + dt * 3.5);
      c.p = [c.p[0] + c.v[0] * dt, c.p[1] + c.v[1] * dt];
      const k = Math.exp(-dt * 3); c.v = [c.v[0] * k, c.v[1] * k];
    }
    if (any) this.draw();
  }
  draw() {
    const m = this.mesh;
    if (!m) return;
    this.cones.forEach((c, i) => {
      e3.set(-c.fall * 1.35, c.yaw, 0, 'YXZ');
      m4.compose(v3.set(c.p[0], this.ground(c.p[0], c.p[1]) + c.fall * 0.12, c.p[1]), q4.setFromEuler(e3), one);
      m.setMatrixAt(i, m4);
    });
    m.count = this.cones.length; m.instanceMatrix.needsUpdate = true;
  }
}

export const standing = (ctx: Ctx | undefined): Grounds | undefined => (ctx?.services?.questWorld?.find(KEY)?.data.grounds as Grounds | undefined);

function fill(ctx: Ctx, set: QuestSet, lot: Lot, card: Card, sites: Sites): Grounds {
  const g: Grounds = (set.data.grounds ??= new Grounds(ctx, set, card, layoutOf(lot, card, freeIn(ctx, sites))));
  g.build();
  return g;
}

export function keepCourse(ctx: Ctx, lot: Lot, activity: string, next: (done: number) => Card) {
  const W = questWorld(ctx), area = areaOf(lot), [a, b] = endsOf(lot);
  const unseen = () => [0, 0.25, 0.5, 0.75, 1].every((k) => !W.seen([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k], area.r));
  return W.fixture({
    key: KEY, area, activity, patience: 0,
    open: (h) => { const g = standing(ctx); return !(g?.beaten && g.card.key !== next(h.completions(activity)).key && unseen()); },
    stage: (set, h: PackHost) => { fill(ctx, set, lot, next(h.completions(activity)), h.sites); },
  });
}

export function takeCourse(ctx: Ctx, lot: Lot, card: Card, sites: Sites): Grounds {
  const set = questSet(ctx, { key: KEY, area: areaOf(lot) }), had = set.data.grounds as Grounds | undefined;
  if (had && had.card.key !== card.key) { had.raze(); delete set.data.grounds; }
  return fill(ctx, set, lot, card, sites);
}
