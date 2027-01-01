import { fuelKeep } from '../world/fuel/host.ts';
import { insetsOf } from '../../core/insets.ts';
import * as THREE from 'three/webgpu';
import { vacancyOf } from '../../core/vacancy.ts';
import { clearOf } from './intrusion.ts';
import type { AssetEntry } from '../../core/assets.ts';
import type { XZ } from '../../core/data.ts';
import { Scatter, scatterHost } from './bugdrive/scatter.ts';
import type { RAPIER } from '../../core/physics.ts';
import { outdoorScenery } from '../../core/indoors-hop.ts';
import { streamFor } from '../../core/stream.ts';
import { streetClock, streetFocus } from '../../core/seamless/leave-anchor.ts';
import { defineModule, type Ctx } from '../../core/types.ts';
import './api.ts';
import { specOf, type Variant } from './catalog.ts';
import { Loose } from './clutter.ts';
import { rect, overlap } from './geom.ts';
import { catalog, type Entry } from './library.ts';
import { bakeLink, joinBake } from '../../core/hillclimb/sim/bake.ts';
import { TABLE, inputsOf, recordLayout, serveLayout, type Entry as Baked, type Meta, type WallLink } from './hillclimb/bake-layout.ts';
import { CELL, Layout, type Item } from './layout.ts';
import { claimBins } from './ncol4/alleybins.ts';
import { Footing } from './nfence/footing.ts';
import { clutterTenant } from './popin/clutter.ts';
import type { Env } from './site.ts';
import { PRESET, View } from './view.ts';

const SLICE = 2;
const COLLIDE = 70;

const footprint = (it: Item, v: Variant) => {
  const o = specOf(it.kind).wall ? v.d / 2 : 0;
  return rect(it.x - Math.sin(it.yaw) * o, it.z - Math.cos(it.yaw) * o, it.yaw, v.w, v.d);
};

class Streetlife {
  readonly layout: Layout;
  readonly baked?: Promise<void>;
  readonly view: View;
  private ctx: Ctx;
  private list: Variant[];
  private entries: AssetEntry[];
  private items: Item[] = [];
  private cols = new Map<Item, RAPIER.Collider>();
  private scatter?: Scatter;
  private gone = new WeakSet<Item>();
  private checked = new WeakSet<Item>();
  private footing?: Footing;
  private around = { x: NaN, z: NaN };
  private eye = new THREE.Vector3(); private look = new THREE.Vector3(); private was = new THREE.Vector3(); private wasLook = new THREE.Vector3();
  private queue: [number, number][] = [];
  private since = 0;
  private changes = 0;
  private missing: Item[] = [];
  private loose: Loose;

  constructor(ctx: Ctx, set: Entry[]) {
    this.ctx = ctx;
    const S = ctx.services, W = S.world, low = -1e9, q = ctx.config.quality;
    const keep = (S.landmarks?.list ?? []).filter((l) => !l.buildingId).map((l) => ({ x: l.at[0], z: l.at[1], r: Math.min(l.radius, 60) }));
    for (const h of S.heroes?.list ?? []) if (!h.spec.buildings?.length && !h.spec.inset) keep.push({ x: h.spec.origin[0], z: h.spec.origin[2], r: h.spec.radius ?? 20 });
    for (const a of S.activities?.list ?? []) if (a.at && !a.dynamic) keep.push({ x: a.at[0], z: a.at[1], r: 5 });
    keep.push(...fuelKeep(ctx.data));
    const stops: XZ[] = (S.transit?.stops?.() ?? []).map((s) => s.at);
    const env: Env = {
      data: ctx.data, geo: ctx.geo, seed: ctx.config.seed, keep, stops, patches: W.patches, grates: W.grates, alleys: W.alleys?.(), taken: S.dressing?.covers && ((x, z, r) => S.dressing!.covers!(x, z, r)),
      groundY: (x, z) => W.groundY(x, z, low), surfaceAt: (x, z) => W.surfaceAt(x, z, low),
      stalls: W.parkingStalls && ((x, z, r) => (W.gridStalls ?? W.parkingStalls)!(x, z, r)),
      props: W.propsNear && ((x, z, r) => W.propsNear!(x, z, r)),
      anchors: W.anchorsNear && ((x, z, r) => W.anchorsNear!(x, z, r)),
      trees: S.nature && ((x, z, r) => S.nature.treesNear(x, z, r)),
      beds: S.nature?.bedsOf && ((b) => S.nature.bedsOf!(b)),
      planting: S.nature?.plantingOf && ((b) => S.nature.plantingOf!(b)),
      entrances: S.buildings && ((b) => S.buildings.entrances(b)),
      walls: S.buildings?.groundWalls && ((id) => { try { return S.buildings.groundWalls!(id); } catch { return undefined; } }),
      warmWalls: S.buildings?.warmGroundWalls && ((id) => { try { return S.buildings.warmGroundWalls!(id); } catch { return true; } }),
      fronts: S.signage && ((b) => S.signage.forBuilding(b.id) ?? []),
      frontsNear: S.signage && ((x, z, r) => S.signage.near(x, z, r)),
      authored: (b) => !!(S.landmarks?.get(b.id) || S.heroes?.get(b.id)),
    };
    this.list = set.map((s) => s.v); this.entries = set.map((s) => s.entry);
    const density = (PRESET[q] ?? PRESET.high).density, walls = env.walls && bakeLink<WallLink>(ctx, 'walls');
    this.layout = new Layout(env, this.list, density);
    if (walls) this.baked = joinBake<Baked, Meta>(ctx, TABLE, () => inputsOf(env, this.list, density), () => (only) => recordLayout(env, this.list, density, walls, only), (t, stats) => { this.layout.kept = serveLayout(t, env, walls, stats); });
    const { files, budget } = clutterTenant(ctx, streamFor(ctx), () => this.view?.bytes ?? {});
    this.view = new View(ctx.assets, q, set, S.materials?.clone('concrete', { color: 0xa39f97 }), S.materials?.weathering, files, budget);
    ctx.scene.add(this.view.group);
    this.loose = new Loose(S.propphys, { cols: this.cols, list: this.list, reach: COLLIDE, lift: (it) => this.view.lift(it), drop: (c) => ctx.physics.remove(c) });
    S.nature?.keepLawnOff?.((x, z) => this.layout.covered(x, z));
    vacancyOf(ctx).watch(() => { if (this.around.x === this.around.x) this.gather(this.around.x, this.around.z, false); });
  }

  private centre() { const p = this.ctx.services.player?.position; return streetFocus(this.ctx, p ?? { x: this.ctx.chunks.focus.x, z: this.ctx.chunks.focus.z }); }

  private gather(x: number, z: number, now: boolean) {
    const R = this.view.range + Layout.SPILL, items: Item[] = [], q: [number, number, number][] = [];
    const cuts = insetsOf(this.ctx).around(x, z, R + 60);
    const free = vacancyOf(this.ctx).now;
    for (let i = Math.floor((x - R) / CELL); i <= Math.floor((x + R) / CELL); i++) for (let j = Math.floor((z - R) / CELL); j <= Math.floor((z + R) / CELL); j++) {
      const d = Math.hypot((i + 0.5) * CELL - x, (j + 0.5) * CELL - z);
      if (d > R + CELL * 0.71) continue;
      const l = now || d < 90 ? this.layout.cell(i, j) : this.layout.ready(i, j);
      if (!l) { q.push([d, i, j]); continue; }
      for (const it of l) if (Math.hypot(it.x - x, it.z - z) < this.view.range + 20 && !this.gone.has(it) && !(free && free.holds(it.x, it.y, it.z, this.list[it.model].h)) && !(cuts.length && cuts.some((c) => c.holds(it.x, it.y, it.z, this.list[it.model].h, 0.3)))) items.push(it);
    }
    this.queue = q.sort((a, b) => a[0] - b[0]).map(([, i, j]) => [i, j]);
    this.items = free ? clearOf(free, items, this.list, footprint) : items; this.missing = []; this.changes = this.view.changes; this.around = { x, z }; this.view.dirty = true;
    this.collide(x, z);
  }

  private collide(x: number, z: number) {
    const { physics, services } = this.ctx, live = new Set<Item>();
    this.loose.around(x, z);
    for (const it of this.items) {
      if (this.view.lost(it.model)) { this.missing.push(it); continue; }
      if (it.kind === 'tree_grate' || this.gone.has(it) || Math.abs(it.x - x) > COLLIDE || Math.abs(it.z - z) > COLLIDE) continue;
      const v = this.list[it.model], k = specOf(it.kind), f = footprint(it, v);
      if (!this.checked.has(it) && !k.high) {
        this.checked.add(it);
        if (services.vehicles?.near(f.x, f.z, 8).some((c) => c.driver !== 'player' && Math.abs(c.speed) < 0.5 && overlap(f, rect(c.position.x, c.position.z, c.yaw, c.size.x, c.size.z)))) { this.gone.add(it); this.view.dirty = true; continue; }
      }
      if (!k.solid) continue;
      live.add(it);
      if (this.cols.has(it)) continue;
      const c = this.entries[it.model].collider, box = c?.type === 'box' && c.size && c.center ? c : null;
      const [sx, sy, sz] = box ? box.size! : [v.w * 0.92, Math.min(v.h, it.kind === 'condenser' ? 0.95 : v.h), (k.wall ? v.d - 0.3 : v.d) * 0.92];
      const [cx, cy, cz] = box ? box.center! : [0, sy / 2, k.wall ? -(v.d - sz / 2 - 0.03) : 0];
      const co = Math.cos(it.yaw), si = Math.sin(it.yaw);
      const col = physics.addBox({ x: it.x + cx * co + cz * si, y: it.y + cy - 0.15, z: it.z - cx * si + cz * co }, { x: sx, y: sy + 0.3, z: sz }, it.yaw, { kind: it.kind, id: `streetlife:${Math.round(it.x * 10)},${Math.round(it.z * 10)}` });
      this.cols.set(it, col); this.loose.offer(it, col);
    }
    for (const [it, c] of this.cols) if (!live.has(it) && !this.loose.holds(it)) { this.loose.pull(it); physics.remove(c); this.cols.delete(it); }
    this.items = this.items.filter((it) => !this.gone.has(it) && !this.view.lost(it.model));
    (this.footing ??= new Footing(physics, this.ctx.geo)).update(this.items, this.list, x, z, COLLIDE);
  }

  async settle(x: number, z: number) {
    this.gather(x, z, true);
    await this.view.prepare(this.items, x, z, this.ctx.config.capture);
    if (this.items.some((it) => this.view.lost(it.model))) this.collide(x, z);
    this.view.dirty = true;
  }

  tick(dt: number) {
    const p = this.centre(), moved = Math.hypot(p.x - this.around.x, p.z - this.around.z);
    this.since += dt;
    (this.scatter ??= new Scatter(scatterHost(this.ctx), this.list, this.view.stock(), () => { this.view.dirty = true; })).step(dt, this.items, p.x, p.z);
    if (!(moved < 12)) this.gather(p.x, p.z, this.ctx.config.capture || !(moved < 80));
    else if (this.queue.length) {
      const t = performance.now();
      let any = false;
      while (this.queue.length && performance.now() - t < SLICE) if (this.layout.step(...this.queue[0], true)) { this.queue.shift(); any = true; }
      if (any) this.gather(p.x, p.z, false);
    } else if (this.since > 2) {
      this.since = 0; this.view.dirty = true;
      if (this.changes !== this.view.changes) { if (this.missing.length) this.gather(p.x, p.z, false); else { this.changes = this.view.changes; this.collide(p.x, p.z); } }
    }
  }

  show() {
    const cam = this.ctx.camera;
    cam.updateMatrixWorld();
    this.eye.setFromMatrixPosition(cam.matrixWorld); cam.getWorldDirection(this.look);
    if (!this.view.dirty && this.eye.distanceToSquared(this.was) < 2 && this.look.dot(this.wasLook) > 0.98) return;
    this.was.copy(this.eye); this.wasLook.copy(this.look);
    for (const it of this.missing) this.view.retry(it.model);
    this.view.draw(this.scatter?.standing(this.items) ?? this.items, cam, streetClock(this.ctx, this.ctx.time), this.eye);
  }

  info(it: Item) { const v = this.list[it.model]; return { kind: it.kind, x: it.x, y: it.y, z: it.z, yaw: it.yaw, radius: Math.hypot(v.w, v.d) / 2, host: it.host, model: v.id }; }
  stats() {
    const byKind: Record<string, number> = {};
    for (const it of this.items) byKind[it.kind] = (byKind[it.kind] ?? 0) + 1;
    return { ...this.view.stats, placed: this.items.length, colliders: this.cols.size, byKind };
  }
}

let live: Streetlife | undefined;

export default defineModule({
  name: 'streetlife',
  order: 115,
  after: [],
  async init(ctx, waitFor) {
    await waitFor('world');
    const set = catalog(ctx.assets.entries.values());
    if (set.some((s) => s.v.kind === 'tree_grate')) ctx.services.world?.grates?.claim();
    claimBins(set, ctx.services.world);
  },
  async start(ctx) {
    if (!ctx.services.world) return;
    const set = catalog(ctx.assets.entries.values());
    if (!set.length) return;
    const s = (live = new Streetlife(ctx, set));
    await s.baked;
    ctx.services.streetlife = {
      near: (x, z, r) => s.layout.near(x, z, r).map((it) => s.info(it)),
      laidOut: (x, z, r) => (s.layout.knows(x, z, r) ? s.layout.near(x, z, r).map((it) => s.info(it)) : undefined),
      setVisible: (on) => { s.view.group.visible = on; ctx.services.nature?.keepLawnOff?.((x, z) => (on ? s.layout.covered(x, z) : [])); },
      stats: () => s.stats(),
    };
    ctx.chunks.alongside.push(outdoorScenery((x, z) => s.settle(x, z).catch((e) => console.warn('streetlife', e))));
  },
  update(dt) { live?.tick(dt); },
  lateUpdate() { live?.show(); },
});
