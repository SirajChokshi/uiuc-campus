
import * as THREE from 'three/webgpu';
import type { AssetEntry } from '../../core/assets.ts';
import type { Ctx, Quality } from '../../core/types.ts';
import type { DisplayRole, DisplaySpot, VehicleDisplay, VehicleKind } from './api.ts';
import { matchAssets, isRare, seasonOf } from './assets.ts';
import { Batch, INSTANCE, type InstanceTable } from './batch.ts';
import { carContact } from './carlights.ts';
import { detailed } from './climb/mix/purpose.ts';
import type { Garage } from './garage.ts';
import { Glows } from './glow.ts';
import type { Model, Part } from './model.ts';
import { SPECS } from './specs.ts';

export const DISPLAY_SLOTS = 256;
const MOST = 32;

interface Limit {   fine: number; near: number;   mid: number; far: number; reach: number;   kinds: number }
export const DISPLAY_LIMITS: Record<Quality, Limit> = {
  low: { fine: 0, near: 0, mid: 4, far: 18, reach: 45, kinds: 2 },
  medium: { fine: 2, near: 14, mid: 8, far: 26, reach: 55, kinds: 3 },
  high: { fine: 4, near: 20, mid: 12, far: 34, reach: 65, kinds: 4 },
  ultra: { fine: 6, near: 26, mid: 16, far: 42, reach: 80, kinds: 5 },
};

const KINDS: Record<DisplayRole, VehicleKind[]> = {
  car: ['sedan', 'suv', 'hatchback', 'sedan', 'suv'], showroom: ['sports', 'suv', 'sedan'], work: ['pickup', 'van'],
  police: ['police'], ambulance: ['ambulance'], firetruck: ['firetruck'],
};
const ODD = new Set(['beater', 'usps', 'mail', 'cso', 'security', 'offroad', 'taxi']);

export interface Choice { kind: VehicleKind; id: string; size: number[]; resident: boolean }

const fits = (size: ArrayLike<number>, s: DisplaySpot) => size[0] <= s.w + 0.05 && size[1] <= s.h + 0.02 && size[2] <= s.l + 0.05;

export function offered(all: AssetEntry[], kind: VehicleKind, role: DisplayRole): AssetEntry[] {
  let list = matchAssets(all, kind).filter((e) => !seasonOf(e) && !(e.tags ?? []).some((t) => ODD.has(t)));
  if (role === 'car' || role === 'showroom' || role === 'work') list = list.filter((e) => !isRare(e));
  return detailed(list, kind);
}

export function choose(all: AssetEntry[], role: DisplayRole, spots: DisplaySpot[], n: number, resident: (id: string) => boolean): Choice[] {
  const kinds = KINDS[role], seed = spots[0]?.seed ?? 0, livery = spots[0]?.livery, out: Choice[] = [];
  const service = role === 'police' || role === 'ambulance' || role === 'firetruck';
  const most = service ? 1 : Math.min(n, spots.length);
  const lists = new Map<VehicleKind, Choice[]>();
  for (const kind of kinds) if (!lists.has(kind)) {
    const list = offered(all, kind, role).map((e, i) => ({ c: { kind, id: e.id, size: ((e.extra?.body_size_m ?? e.collider?.size ?? e.scale?.size_m) as number[] | undefined) ?? [SPECS[kind].w, SPECS[kind].h, SPECS[kind].l], resident: resident(e.id) }, own: !!livery && (e.tags ?? []).includes(livery), i }));
    const turn = (i: number) => (i + seed) % list.length;
    list.sort((a, b) => Number(b.own) - Number(a.own) || Number(b.c.resident) - Number(a.c.resident) || turn(a.i) - turn(b.i));
    lists.set(kind, list.map((o) => o.c));
  }
  const every = [...lists.values()].flat();
  if (!every.length) {
    const kind = kinds.find((k) => spots.some((s) => fits([SPECS[k].w, SPECS[k].h, SPECS[k].l], s))) ?? kinds[0];
    return [{ kind, id: kind, size: [SPECS[kind].w, SPECS[kind].h, SPECS[kind].l], resident: true }];
  }
  for (const s of [...spots].sort((a, b) => a.l * a.h - b.l * b.h)) {
    if (out.some((c) => fits(c.size, s))) continue;
    const c = every.find((q) => fits(q.size, s));
    if (c) out.push(c);
  }
  for (let round = 0; round < 3 && out.length < most; round++) for (const kind of kinds) {
    if (out.length >= most) break;
    if (!round && out.some((c) => c.kind === kind)) continue;
    const c = lists.get(kind)!.find((q) => !out.includes(q) && spots.some((s) => fits(q.size, s)));
    if (c) out.push(c);
  }
  if (!out.length) out.push(every.reduce((a, b) => (b.size[2] < a.size[2] ? b : a)));
  return out;
}

export function levels(dist: ArrayLike<number>, n: number, L: Limit, out: Int8Array, scale: (i: number) => number = () => 1) {
  let fine = 0, mid = 0;
  for (let i = 0; i < n; i++) {
    const d = dist[i] / scale(i);
    if (fine < L.fine && d < L.near) { out[i] = 0; fine++; }
    else if (mid < L.mid && d < L.far) { out[i] = 1; mid++; }
    else out[i] = 2;
  }
  return out;
}

export interface Lender {
  table: InstanceTable;
  batches(parts: Part[], level: number): Batch[];
  pixels?: { want(parts: Part[]): void; pick(m: Model, l: number): number } | null;
}

interface Shown { spot: DisplaySpot; choice: Choice; model: Model | null; at: THREE.Matrix4; world: THREE.Vector3; data: Float32Array; dist: number; level: number }

export class Displays {
  private ctx: Ctx; private garage: Garage; private lender: Lender; private paint: (k: VehicleKind, m: Model, r: number) => string;
  readonly live = new Set<Display>();
  private held = new Set<Model>();
  private all: AssetEntry[] | null = null;
  used = 0;
  private data = new Float32Array(DISPLAY_SLOTS * INSTANCE);

  constructor(ctx: Ctx, garage: Garage, lender: Lender, paint: (k: VehicleKind, m: Model, r: number) => string) {
    this.ctx = ctx; this.garage = garage; this.lender = lender; this.paint = paint;
  }

  holds(m: Model) { return this.held.has(m); }
  hold(m: Model) { this.held.add(m); }
  letGo() { this.held.clear(); for (const d of this.live) d.each((m) => this.held.add(m)); }

  show(spots: DisplaySpot[], seen?: (i: number) => boolean): VehicleDisplay {
    this.all ??= [...this.ctx.assets.entries.values()].filter((e) => e.category === 'vehicles');
    const d = new Display(this, this.ctx, this.garage, this.lender, this.paint, this.all, spots.slice(0, MOST), seen);
    this.live.add(d);
    this.lender.table.head ??= { data: this.data, n: DISPLAY_SLOTS };
    return d;
  }

  fill() {
    this.used = 0;
    for (const d of this.live) d.fill();
  }
  put(src: Float32Array, n: number) {
    if (this.used + n > DISPLAY_SLOTS) return -1;
    this.data.set(src.subarray(0, n * INSTANCE), this.used * INSTANCE);
    this.used += n;
    return this.used - n;
  }
  send() { if (this.used) this.lender.table.refresh(); }
  idle() { if (!this.live.size) this.lender.table.head = null; }

  release(parts: Part[]) { for (const d of this.live) d.release(parts); }
}

class Display implements VehicleDisplay {
  readonly group = new THREE.Group();
  private host: Displays; private ctx: Ctx; private garage: Garage; private lender: Lender; private paint: (k: VehicleKind, m: Model, r: number) => string;
  private cars: Shown[] = []; private order: Shown[] = []; private dist = new Float32Array(MOST); private lv = new Int8Array(MOST);
  private sets = new Map<Part[], Batch[]>();
  private glows = new Glows(this.group);
  private L: Limit; private seen?: (i: number) => boolean;
  private waiting: Choice[] = [];
  private eye = new THREE.Vector3(Infinity, 0, 0); private fwd = new THREE.Vector3(); private f2 = new THREE.Vector3();
  private frustum = new THREE.Frustum(); private pv = new THREE.Matrix4(); private wide = new THREE.Matrix4(); private ball = new THREE.Sphere();
  private dirty = true; private since = 0; private gone = false; private drawnFrom: (Part[] | null)[] = [];
  private info = { shown: 0, fine: 0, mid: 0, far: 0, models: [] as string[] };

  constructor(host: Displays, ctx: Ctx, garage: Garage, lender: Lender, paint: (k: VehicleKind, m: Model, r: number) => string, all: AssetEntry[], spots: DisplaySpot[], seen?: (i: number) => boolean) {
    this.host = host; this.ctx = ctx; this.garage = garage; this.lender = lender; this.paint = paint; this.seen = seen;
    this.L = DISPLAY_LIMITS[ctx.config.quality] ?? DISPLAY_LIMITS.high;
    this.group.name = 'indoor-vehicles'; this.group.userData = this.info;
    const resident = new Set([...garage.sets.values()].flat().map((m) => m.key));
    const roles = new Map<DisplayRole, Choice[]>();
    for (const s of spots) if (!roles.has(s.role)) roles.set(s.role, choose(all, s.role, spots.filter((q) => q.role === s.role), this.L.kinds, (id) => resident.has(id)));
    spots.forEach((spot, i) => {
      const some = roles.get(spot.role)!, fit = some.filter((c) => fits(c.size, spot)), ok = fit.length ? fit : some.slice(0, 1);
      const choice = ok[(spot.seed + i) % ok.length];
      this.cars.push({ spot, choice, model: null, at: new THREE.Matrix4().makeRotationY(spot.yaw).setPosition(spot.x, spot.y, spot.z), world: new THREE.Vector3(), data: new Float32Array(INSTANCE), dist: 0, level: -1 });
    });
    this.waiting = [...new Set(this.cars.map((c) => c.choice))];
    this.arrive();
  }

  private scale = (i: number) => (this.order[i].spot.l > 7 ? 1.4 : 1);

  get busy() { return this.waiting.length > 0; }

  each(f: (m: Model) => void) { for (const c of this.cars) if (c.model) f(c.model); }

  private arrive() {
    if (!this.waiting.length) return;
    const col = new THREE.Color();
    this.waiting = this.waiting.filter((ch) => {
      const m = this.garage.want(ch.kind, ch.id);
      if (m === true) return true;
      if (!m) {
        if (ch.id === ch.kind) return false;
        ch.id = ch.kind;
        return true;
      }
      this.host.hold(m); this.info.models.push(m.key); this.dirty = true;
      for (const c of this.cars) {
        if (c.choice !== ch) continue;
        const s = m.spec, D = c.data, r = ((c.spot.seed * 0.618034) % 1);
        c.model = m;
        col.set(this.paint(ch.kind, m, r));
        D[0] = col.r; D[1] = col.g; D[2] = col.b; D[5] = s.l / 2;
        D[8] = c.spot.role === 'car' || c.spot.role === 'work' ? r * 0.3 : 0.05;
        D[9] = m.forkShift; D[11] = m.rake; D[15] = s.w / 2;
      }
      return false;
    });
  }

  update(cam: THREE.Camera) {
    if (this.gone) return;
    this.arrive();
    cam.updateMatrixWorld();
    const eye = cam.getWorldPosition(this.ball.center);
    cam.getWorldDirection(this.f2);
    let moved = this.dirty || eye.distanceToSquared(this.eye) > 0.5 || this.f2.dot(this.fwd) < 0.98;
    for (let i = 0; i < this.cars.length && !moved; i++) { const c = this.cars[i]; if (c.model && c.level >= 0 && this.drawnFrom[i] !== c.model.lods[c.level]) moved = true; }
    if (!moved && this.ctx.time - this.since < 0.5 && this.ctx.time >= this.since) return;
    this.since = this.ctx.time;
    if (moved) { this.eye.copy(eye); this.fwd.copy(this.f2); }
    this.group.updateWorldMatrix(true, false);
    this.wide.copy(cam.projectionMatrix); this.wide.elements[0] *= 0.7; this.wide.elements[5] *= 0.7;
    this.frustum.setFromProjectionMatrix(this.pv.multiplyMatrices(this.wide, cam.matrixWorldInverse), cam.coordinateSystem, cam.reversedDepth);
    const order = this.order; order.length = 0;
    for (const c of this.cars) {
      if (!c.model) continue;
      c.world.setFromMatrixPosition(c.at).applyMatrix4(this.group.matrixWorld);
      c.dist = c.world.distanceTo(this.eye);
      this.ball.center.copy(c.world); this.ball.center.y += 1; this.ball.radius = c.model.spec.l * 0.6 + 2;
      if (c.dist < this.L.reach && (!this.seen || this.seen(c.spot.tag ?? 0)) && this.frustum.intersectsSphere(this.ball)) order.push(c);
    }
    order.sort((a, b) => a.dist - b.dist);
    for (let i = 0; i < order.length; i++) this.dist[i] = order[i].dist;
    levels(this.dist, order.length, this.L, this.lv, this.scale);
    const now = this.ctx.time, px = this.lender.pixels;
    let changed = moved;
    const before = this.info.shown;
    for (const c of this.cars) c.level = c.level >= 0 ? c.level + 10 : -1;
    for (let i = 0; i < order.length; i++) {
      const c = order[i], m = c.model!, st = m.stream;
      let l: number = this.lv[i];
      if (l === 0 && st) { if (st.seen !== now || c.dist < st.need) { st.seen = now; st.need = c.dist; } }
      if (l === 0 && m.lods[0] === m.lods[1]) l = 1;
      if (px) { if (l < 2) px.want(m.lods[l]); l = px.pick(m, l); }
      if (c.level !== l + 10) changed = true;
      c.level = l;
    }
    for (const c of this.cars) if (c.level >= 10) c.level = -1;
    if (!changed && before === order.length) return;
    this.dirty = false;
    this.host.fill();
    this.host.send();
  }

  private sink = { put: (d: Float32Array, n: number) => this.host.put(d, n) } as unknown as InstanceTable;

  fill() {
    const I = this.info; I.shown = I.fine = I.mid = I.far = 0;
    for (let i = 0; i < this.cars.length; i++) {
      const c = this.cars[i], m = c.model;
      this.drawnFrom[i] = null;
      if (!m || c.level < 0) continue;
      const parts = m.lods[c.level];
      this.drawnFrom[i] = parts;
      let set = this.sets.get(parts);
      if (!set) this.sets.set(parts, (set = this.lender.batches(parts, c.level).map((b) => new Batch(b.mesh.geometry, b.mesh.material as THREE.Material, this.group))));
      for (const b of set) b.add(c.at, c.data);
      I.shown++;
      if (c.level === 0) I.fine++; else if (c.level === 1) I.mid++; else I.far++;
      this.glows.shadow(c.at, m.spec.w, m.spec.l, 0.5);
      if (c.level < 2 && m.finished) carContact(this.glows, m, c.at, 0);
    }
    for (const set of this.sets.values()) for (const b of set) { b.flush(this.sink); if ((b.mesh.userData.first as number) < 0) { b.mesh.count = 0; b.mesh.visible = false; } }
    this.glows.flush();
  }

  release(parts: Part[]) {
    const set = this.sets.get(parts);
    if (set) { for (const b of set) b.dispose(); this.sets.delete(parts); }
    this.dirty = true;
  }

  dispose() {
    if (this.gone) return;
    this.gone = true;
    for (const set of this.sets.values()) for (const b of set) b.dispose();
    this.sets.clear();
    for (const o of this.group.children as THREE.InstancedMesh[]) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); o.dispose(); }
    this.group.clear(); this.group.removeFromParent();
    this.host.live.delete(this); this.host.letGo();
    this.host.idle();
  }
}
