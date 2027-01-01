
import * as THREE from 'three/webgpu';
import type { XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import { hasLater } from '../../../core/hillclimb/load/ldmods-later.ts';
import { expect } from '../../../core/reclaim.ts';
import type { BuildAhead, BuildOpts, Built } from '../build.ts';
import type { Item } from '../furnish.ts';
import { lookIn, type Quick } from '../hillclimb/walkin-quick-floor.ts';
import { MainView } from '../seamless/draw.ts';
import { watchPieces } from './inbuild-remake.ts';
import { budgetOf, fineAllowance, geometryOf, mayFill } from './inslice-cap.ts';
import { asking, coarsen, refineWithin, type Ask } from './inslice-fine.ts';
import { materialsOf } from './inslice-materials.ts';
import { ABANDONED, HURRY, Slicer } from './inslice-pace.ts';
import { FEW, around, orderPiecesSteps, shows, soonest, type Order, type Patch } from './inslice-rooms.ts';
import { HeldSolids } from './inslice-solids.ts';
import { slicedBuild } from './inslice-steps.ts';

export interface SlicedOpts {
  at: XZ; yaw: number; also?: XZ[];
  kit?: string[];
  sliceMs?: number;
  fill?: boolean;
  draw?: boolean;
  remake?: () => BuildOpts;
  slicer?: Slicer;
  wide?: number;
  quick?: Quick;
  trim?: (o: Order, eyes: XZ[], far: number) => Order;
  keeps?: (eye: XZ) => Iterable<string>;
}

type Shelf = { pace: { hurry<T>(p: Promise<T>): Promise<T> } | null };

const AT_ONCE = 6;
const DRAW_WAIT = 1200;
const LOOK = 0.2;

export function latch<T = boolean>() { let set!: (v: T) => void; const p = new Promise<T>((ok) => (set = ok)); return { p, set }; }

export const buildSliced = (o: BuildOpts, s: SlicedOpts) => new SlicedBuild(o, s);

export class SlicedBuild {
  readonly slicer: Slicer;
  readonly ready: Promise<Built>;
  done: Promise<boolean>;
  built: Built | null = null;
  progress = 0;
  readonly marks = { built: 0, models: 0, ready: 0, done: 0, entry: 0, all: 0, late: 0 };
  private o: BuildOpts; private s: SlicedOpts;
  private solids: HeldSolids; private ahead: BuildAhead;
  private order: Order | null = null;
  private left: Patch[] = [];
  private held = new Set<Item>();
  private gone = false; private inside = false; private urgent = false;
  private forget?: () => void;
  private wake: (() => void) | null = null;
  private z = latch();
  private t0 = performance.now();
  private look = 0;
  private eye: XZ;
  private far: number;
  geometry = 0;
  private asks: Ask[] = [];
  private sharpening = false;
  private filling = false;

  constructor(o: BuildOpts, s: SlicedOpts) {
    this.o = o; this.s = s;
    this.slicer = s.slicer ?? new Slicer(s.sliceMs);
    this.solids = new HeldSolids(o.ctx.physics);
    this.ahead = { solids: this.solids };
    this.done = this.z.p;
    this.eye = o.plan.frame.toLocal(s.at[0], s.at[1]);
    this.far = o.ctx.config.quality === 'low' ? 32 : 48;
    this.ready = this.work();
    this.ready.then(() => this.refill(), () => {});
  }

  private since() { return Math.round(performance.now() - this.t0); }
  private check() { if (this.gone) throw ABANDONED; }
  private async wait<T>(p: T | Promise<T>): Promise<T> { const v = await p; this.check(); return v; }
  private has(k: string) { const lib = this.o.lib; return lib.models.has(k) || lib.broken.has(k) || !lib.chosen.has(k); }
  private rush<T>(p: Promise<T>) { const pace = (this.o.lib as unknown as Shelf).pace; return pace ? pace.hurry(p) : p; }

  private async work(): Promise<Built> {
    const { ctx, plan, lib, surf } = this.o, S = this.slicer, s = this.s;
    await S.turn();
    const eyes = [this.eye, ...(s.also ?? []).map((p) => plan.frame.toLocal(p[0], p[1]))];
    let order = (this.order = await S.all(orderPiecesSteps(plan, plan.items, eyes, this.far)));
    if (s.trim) order = this.order = s.trim(order, eyes, this.far);
    const first = [...new Set([...(s.kit ?? []), ...(s.quick ? s.quick.order(order, this.eye, lookIn(plan.frame, s.at, s.yaw), (k) => this.has(k), plan.roomAt(...this.eye)) : order.entry.flatMap((p) => [...p.keys]))])];
    this.marks.entry = new Set(order.entry.flatMap((p) => [...p.keys])).size; this.marks.all = new Set(plan.items.flatMap((it) => it.model ?? [])).size;
    void lib.readable(plan.items);
    const models = s.quick ? s.quick.fetch(first, (k) => this.fetch(k, true)) : this.fetch(first, true);
    models.catch(() => {});
    if (s.kit?.length) await this.wait(lib.add(s.kit));

    const watch = !!s.remake && hasLater(ctx.assets, 'indoors');
    for (;;) {
      const w = watch ? watchPieces(ctx.assets, surf, (k, old) => surf.remake(k, old)) : null;
      const built = s.quick ? await s.quick.drive(S, slicedBuild(this.o, this.ahead), this.ahead, w?.run) : await S.all(slicedBuild(this.o, this.ahead), w?.run);
      const { missing, remake } = w?.end() ?? {};
      if (!missing) { this.built = built; break; }
      if (remake) { this.built = built; await this.wait(missing); await S.turn(); S.run(remake); break; }
      built.dispose(); surf.forget();
      await this.wait(missing);
      this.o = s.remake!();
    }
    const built = this.built;
    this.marks.built = this.since(); this.progress = 0.5;
    this.forget = expect(built.group);
    this.geometry = geometryOf(built.group);
    for (const p of order.rest) if (!this.full(p)) { this.left.push(p); for (const it of p.items) this.held.add(it as Item); }
    if (this.ahead.models && this.held.size) this.ahead.models.held = this.held;

    if (s.quick) { s.quick.built(built); await this.wait(s.quick.models(models, (k) => this.rush(lib.add(k)), (k) => this.has(k))); }
    else await this.wait(models);
    await this.wait(lib.readable(plan.items));
    const unpacked = materialsOf(ctx)?.uploaded?.();
    if (unpacked) await this.wait(unpacked);
    this.marks.models = this.since(); this.progress = 0.6;
    if (s.quick?.stats.later) {
      const late = s.quick.missing(order, (k) => this.has(k));
      for (const p of late) { this.left.push(p); for (const it of p.items) this.held.add(it as Item); }
      if (this.ahead.models && this.held.size) this.ahead.models.held = this.held;
      for (const p of late) void lib.add(p.keys).then(() => this.reveal(), () => {});
    }
    this.ahead.eye = this.view();
    await this.settle(built);
    if (this.urgent && !S.now && !s.quick) void this.sharpen();
    if (s.draw !== false) await this.prepare(built.group);
    this.marks.ready = this.since();
    this.count();
    return built;
  }

  private full(p: Patch) { for (const k of p.keys) if (!this.has(k)) return false; return true; }

  private async fetch(keys: string[], must: boolean, each?: () => void) {
    const lib = this.o.lib, todo = keys.filter((k) => !this.has(k));
    const one = async () => {
      while (todo.length && !this.gone) {
        if (this.slicer.now || (must && (this.urgent || this.s.quick?.pressed))) { await this.rush(lib.add(todo.splice(0))); each?.(); return; }
        await lib.add([todo.shift()!]);
        if (!this.gone) each?.();
      }
    };
    await Promise.all(Array.from({ length: Math.min((must && this.s.wide) || AT_ONCE, todo.length) }, one));
  }

  private view() {
    const c = this.o.ctx.camera, cam = new THREE.PerspectiveCamera(c.fov, c.aspect, c.near, c.far), [fx, fz] = yawForward(this.s.yaw), [x, z] = this.s.at, y = this.o.y + 1.7;
    cam.coordinateSystem = c.coordinateSystem;
    cam.projectionMatrix.copy(c.projectionMatrix); cam.projectionMatrixInverse.copy(c.projectionMatrixInverse);
    cam.position.set(x, y, z); cam.lookAt(x + fx, y - 0.1, z + fz); cam.updateMatrixWorld(true);
    return cam;
  }

  private async settle(built: Built) {
    await this.slicer.turn();
    this.ahead.models?.refresh();
    this.asks = this.slicer.run(() => asking(this.o.lib, () => built.update()));
  }

  private async sharpen() {
    if (this.sharpening || !this.asks.length || this.inside) return;
    this.sharpening = true;
    const most = fineAllowance(budgetOf(this.o.ctx), this.o.ctx.config.quality);
    if (most) await refineWithin(this.o.lib, this.asks.splice(0), most, () => this.slicer.next(true), () => this.gone || this.inside);
  }

  private async prepare(root: THREE.Object3D) {
    const view = MainView.watch(this.o.ctx);
    if (!view?.ready || this.slicer.now) return;
    const one: THREE.Mesh[] = [], more: THREE.Mesh[] = [], seen = new Set<unknown>();
    root.traverseVisible((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      (seen.has(m.material) ? more : one).push(m); seen.add(m.material);
    });
    const steps = view.prepare(root, [...one, ...more]), until = performance.now() + DRAW_WAIT;
    for (let over = false; !over || view.flight.size;) {
      if (this.slicer.now || performance.now() > until) return;
      await this.slicer.next(); this.check();
      if (!over && !view.full) over = view.slice(steps, this.slicer.budget);
    }
  }

  private count() {
    const n = this.order ? this.order.entry.length + this.order.rest.length : 0;
    this.progress = this.left.length ? Math.min(0.99, 0.7 + 0.3 * (1 - this.left.length / n)) : 1;
  }

  private reveal() {
    if (this.gone) return;
    let any = false;
    this.left = this.left.filter((p) => {
      if (!this.full(p)) return true;
      for (const it of p.items) this.held.delete(it as Item);
      any = true;
      if (this.inside && shows(this.order!.lines, p, [this.eye], this.far)) this.marks.late++;
      return false;
    });
    if (any) this.ahead.models?.refresh();
    if (this.marks.ready) this.count();
  }

  private refill() {
    this.filling = true;
    void this.fill().catch((e) => { if (!this.gone) { console.warn('[interiors] could not finish furnishing', e); this.finish(); } });
  }

  private async fill() {
    const { ctx, lib } = this.o, budget = budgetOf(ctx);
    while (this.left.length && !this.gone) {
      if (!this.inside && (!this.s.fill || !mayFill(budget, ctx.config.quality, lib.resident * 1048576 + this.geometry))) {
        await new Promise<void>((ok) => (this.wake = ok));
        this.wake = null;
        continue;
      }
      const batch = new Set<string>();
      for (const p of this.inside ? soonest(this.order!.lines, this.left, this.eye, this.far) : this.left) {
        for (const k of p.keys) if (!this.has(k)) batch.add(k);
        if (batch.size >= AT_ONCE * 2) break;
      }
      await this.fetch([...batch], this.inside && !!this.s.quick?.floods, () => this.reveal());
      this.reveal();
    }
    if (!this.gone) this.finish();
  }

  private finish() {
    this.filling = false;
    this.held.clear(); this.left = [];
    if (this.ahead.models) { this.ahead.models.held = null; this.ahead.models.refresh(); }
    this.progress = 1; this.marks.done = this.since();
    this.z.set(true);
    this.mend();
  }
  private mend() {
    const lib = this.o.lib;
    if (this.inside && this.built && lib.broken.size && this.o.plan.items.some((q) => q.model && lib.broken.has(q.model))) this.built.rebuildFurniture();
  }

  readyAt(x: number, z: number) {
    if (!this.marks.ready || this.gone) return false;
    const [u, v] = this.o.plan.frame.toLocal(x, z), room = this.o.plan.roomAt(u, v);
    return !this.left.some((p) => p.room === room && Math.hypot(p.x - u, p.z - v) < p.r + 2);
  }
  covers(x: number, z: number) {
    const e = this.o.plan.frame.toLocal(x, z);
    return !this.left.some((p) => shows(this.order!.lines, p, [e], this.far));
  }
  async need(x: number, z: number) {
    const e = (this.eye = this.o.plan.frame.toLocal(x, z));
    const keys = this.left.filter((p) => shows(this.order!.lines, p, [e], this.far)).flatMap((p) => [...p.keys]);
    if (keys.length) { await this.rush(this.o.lib.add(keys)); this.reveal(); }
  }

  hurry(now = false) {
    this.urgent = true;
    this.slicer.budget = Math.max(this.slicer.budget, HURRY);
    if (now) this.slicer.now = true;
    this.slicer.release();
    void this.rush(this.ready.catch(() => {}));
    if (!now && !this.s.quick) void this.sharpen();
  }

  show(on: boolean) {
    if (!this.built || this.inside) return;
    if (on) { this.ahead.eye = undefined; this.o.ctx.scene.add(this.built.group); this.built.update(); }
    else { this.built.group.removeFromParent(); this.ahead.eye = this.view(); }
  }

  occupy() {
    if (!this.built || this.inside) return;
    this.inside = true; this.slicer.now = false; this.look = LOOK;
    this.ahead.eye = undefined;
    this.ahead.models?.refresh();
    this.solids.enable();
    this.o.ctx.scene.add(this.built.group);
    this.forget?.(); this.forget = undefined;
    if (this.left.length) this.o.lib.settled = this.done.then(() => {});
    else this.mend();
    this.wake?.();
  }
  stand(on: boolean) {
    if (!this.built || this.inside) return;
    this.show(on);
    if (on) { this.solids.enable(); this.forget?.(); this.forget = undefined; } else this.solids.disable();
  }
  vacate() {
    if (!this.built || !this.inside) return;
    this.inside = false;
    this.solids.disable();
    this.forget = expect(this.built.group);
    coarsen(this.o.lib);
    this.show(false);
    this.urgent = this.sharpening = false; this.slicer.budget = this.s.sliceMs ?? 3;
    this.ahead.models?.refresh();
    this.asks = asking(this.o.lib, () => this.built!.update());
  }

  stow(x: number, z: number): string[] {
    const o = this.order, lib = this.o.lib, D = this.ahead.models, all = [...o?.entry ?? [], ...o?.rest ?? []];
    if (!o || !D || this.inside || this.gone) return [...lib.models.keys()];
    const e = (this.eye = this.o.plan.frame.toLocal(x, z)), eyes = this.s.keeps ? [e] : around(this.o.plan, o.lines, [e]);
    const keep = new Set(this.s.kit ?? []), seen = this.s.keeps ? [] : this.marks.all <= FEW ? all : all.filter((p) => shows(o.lines, p, eyes, this.far));
    for (const p of seen) for (const k of p.keys) keep.add(k);
    if (this.s.keeps) for (const k of this.s.keeps(e)) keep.add(k);
    const drop = new Set<string>();
    for (const p of all) for (const k of p.keys) if (!keep.has(k)) drop.add(k);
    const gone = D.unbind(drop), left = new Set(this.left);
    for (const p of all) if (!left.has(p) && [...p.keys].some((k) => gone.has(k))) { this.left.push(p); for (const it of p.items) this.held.add(it as Item); }
    if (this.left.length) {
      D.held = this.held; D.refresh();
      if (this.marks.done) { this.z = latch(); this.done = this.z.p; this.marks.done = 0; }
      this.count();
      if (!this.filling) this.refill();
    }
    return [...lib.models.keys()].filter((k) => !gone.has(k));
  }

  tick(dt: number) {
    this.slicer.tick();
    if (this.inside && this.left.length && (this.look -= dt) <= 0) {
      this.look = LOOK;
      const c = this.o.ctx.camera.position;
      this.eye = this.o.plan.frame.toLocal(c.x, c.z);
    } else if (!this.inside && this.built?.group.parent && !this.ahead.eye) this.built.update();
  }

  dispose() {
    if (this.gone) return;
    this.gone = true;
    this.slicer.drop(); this.wake?.(); this.z.set(false);
    this.forget?.();
    this.built?.dispose(); this.built = null;
    this.ahead.models = undefined;
  }
}
