import { counted, settleWork } from '../../core/progress.ts';
import * as THREE from 'three/webgpu';
import { outdoorScenery } from '../../core/indoors-hop.ts';
import { WAIT, atMost } from '../../core/stream/queue.ts';
import { startupFor } from '../../core/startup.ts';
import { disposeTree } from '../../core/chunks.ts';
import { cutGeometry } from '../../core/inset-mesh.ts';
import { insetsOf, type InsetCut } from '../../core/insets.ts';
import { blocks, vacancyOf, Yielding, type Free, type Vacancy } from '../../core/vacancy.ts';
import type { RAPIER } from '../../core/physics.ts';
import { defineModule, type Ctx, type Quality } from '../../core/types.ts';
import type { DressingStats } from './api.ts';
import { Hung } from './nport1/hung.ts';
import { Footing, group } from './ground.ts';
import { Kit } from './kit.ts';
import { undress } from './showcase/undress.ts';
import { Look } from './look.ts';
import { Models } from './models.ts';
import { loosen } from './ncol3/loose.ts';
import { Occupancy, Site, type Item, type Rect } from './site.ts';
import { among, leaves, trim } from './vacancy.ts';
import { ZONES, onCampus } from './zones.ts';
import { sharedAtlas, useAtlas } from '../world/climb/street/atlas-share.ts';
import { plantWith } from '../world/climb/street/flora.ts';

const SPAN = 90;
const REACH: Record<Quality, [near: number, far: number]> = { low: [30, 110], medium: [50, 170], high: [70, 260], ultra: [100, 340] };

interface Built { lod: number; group: THREE.Group; tris: number; drop: (() => void)[];   hidden: string; free: Free | null; cols: RAPIER.Collider[];   hushed?: Yielding }
interface Cell { box: Rect; items: Item[]; hosted: string[]; live: Built | null; want: number; busy: Promise<void> | null;   mend?: number }

let stream: Stream | null = null;

const rectDist = (q: Rect, x: number, z: number) => Math.hypot(Math.max(q[0] - x, 0, x - q[2]), Math.max(q[1] - z, 0, z - q[3]));
const breathe = () => new Promise<void>((r) => { const ch = new MessageChannel(); ch.port1.onmessage = () => r(); ch.port2.postMessage(0); });

class Stream {
  readonly root = new THREE.Group();
  private ctx: Ctx;
  private look: Look;
  private models: Models;
  private cuts: (c: Rect) => InsetCut[];
  private occ = new Occupancy();
  private cells: Cell[] = [];
  private ground: Footing;
  private taken = (x: number, z: number, r: number) => this.ground.near(x, z, r, true);
  private claim = (x: number, z: number, r: number) => this.covers(x, z, r);
  private planned = new Map<string, { site: Site; ms: number }>();
  private reach: [number, number];
  private only: Set<string> | null;
  private last = { x: NaN, z: NaN };
  private pumping = false;
  private focus = { x: 0, z: 0 };
  private vacancy: Vacancy;
  readonly hung = new Hung({
    near: (x, z, r) => this.occ.hash.query(x, z, r), cellOf: (it) => this.cells.find((c) => c.live && c.items.includes(it))?.live ?? null,
    hasModel: (id) => !!this.ctx.assets.get(id), meshes: (k, into) => this.look.meshes(k, into), models: (s, lod, into) => this.models.add(s, lod, into),
  });

  constructor(ctx: Ctx) {
    this.ctx = ctx; this.ground = new Footing((x, z) => ctx.geo.height(x, z)); this.look = new Look(ctx); this.models = new Models(ctx.assets); this.reach = REACH[ctx.config.quality] ?? REACH.high;
    const insets = insetsOf(ctx);
    this.cuts = ([minX, minZ, maxX, maxZ]) => (insets.any ? insets.near({ minX, minZ, maxX, maxZ }, 30) : []);
    const only = ctx.config.params.get('dressing');
    this.only = only ? new Set(only.split(',')) : null;
    this.root.name = 'dressing'; this.root.matrixAutoUpdate = false;
    ctx.scene.add(this.root);
    (this.vacancy = vacancyOf(ctx)).watch(() => this.refresh());
    useAtlas(ctx.assets, (x, z) => {
      let d = Infinity;
      for (const c of this.cells) d = Math.min(d, rectDist(c.box, x, z));
      for (const zn of this.zones) if (!this.planned.has(zn.key)) for (const q of zn.rects) d = Math.min(d, Math.max(30, rectDist(q, x, z)));
      return d < 30 ? d : d < this.reach[1] + 40 ? 60 : Infinity;
    });
  }
  get zones() { return ZONES.filter((z) => (this.only ? this.only.has(z.key) : !z.held)); }

  start() { this.ctx.services.nature?.keepLawnOff?.(this.claim, 'dressing'); }

  covers(x: number, z: number, r: number) {
    this.planNear(x, z, Infinity, r + 30);
    return this.ground.near(x, z, r);
  }

  private planNear(x: number, z: number, limit: number, within = this.reach[1] + 40) {
    for (const zone of this.zones) {
      if (this.planned.has(zone.key) || !zone.rects.some((q) => rectDist(q, x, z) < within)) continue;
      const site = new Site(this.ctx, zone.key, zone.rects, this.occ), t = performance.now();
      try { zone.content.plan(site); } catch (e) { console.warn(`[dressing] ${zone.key} plan failed`, e); }
      undress(this.ctx.data, site.items);
      this.planned.set(zone.key, { site, ms: Math.round(performance.now() - t) });
      for (const g of group(site.items, SPAN)) this.cells.push({ ...g, hosted: [...new Set(g.items.flatMap((i) => i.host ?? []))], live: null, want: -1, busy: null });
      this.ground.add(site.items);
      const N = this.ctx.services.nature;
      if (site.items.length) N?.keepLawnOff?.(this.claim, 'dressing');
      if (site.items.some((i) => i.cover)) N?.clearGround?.(this.taken);
      if (--limit <= 0) return false;
    }
    return true;
  }

  private replan(x: number, z: number) {
    this.last = { x, z };
    const [near, far] = this.reach, hold = 15;
    for (const c of this.cells) {
      const d = rectDist(c.box, x, z), cur = c.live?.lod ?? 9;
      c.want = d < near + (cur === 0 ? hold : 0) ? 0 : d < far + (cur < 2 ? hold * 2 : 0) ? 1 : -1;
      if (c.want < 0 && c.live) this.drop(c);
    }
  }
  private drop(c: Cell) {
    if (!c.live) return;
    c.live.drop.forEach((f) => f()); c.live.group.removeFromParent(); disposeTree(c.live.group); c.live = null;
  }
  private todo(x: number, z: number) {
    return this.cells.filter((c) => c.want >= 0 && c.live?.lod !== c.want).sort((a, b) => rectDist(a.box, x, z) - rectDist(b.box, x, z));
  }

  private build(c: Cell, sliced: boolean): Promise<void> {
    if (c.busy) return c.busy;
    const lod = c.want;
    return (c.busy = this.make(c, lod, sliced).catch((e) => { console.warn('[dressing] cell failed', e); c.items = []; }).finally(() => { c.busy = null; if (this.stale(c)) this.renew(c); }));
  }
  private async make(c: Cell, lod: number, sliced: boolean) {
    const ctx = this.ctx, group = new THREE.Group(), hidden = this.hiddenIn(c), k = new Kit(lod);
    const free = among(this.vacancy.now, c.box, c.items), items = free ? c.items.filter((it) => !leaves(free, it)) : c.items;
    group.matrixAutoUpdate = false; group.name = `dressing:${Math.round(c.box[0])}_${Math.round(c.box[1])}`;
    k.hasModel = (id) => !!ctx.assets.get(id);
    plantWith(k, sharedAtlas(ctx.assets));
    let t = performance.now();
    for (const it of items) {
      if ((lod && it.minor) || (hidden && it.host === hidden)) continue;
      k.begin(it.x, it.y, it.z, it.yaw, it.id);
      try { it.draw(k); } catch (e) { console.warn(`[dressing] ${it.id} failed`, e); it.draw = () => {}; }
      if (sliced && performance.now() - t > 3) { await breathe(); t = performance.now(); }
    }
    if (free) trim(k, free);
    const cuts = this.cuts(c.box), drop = this.look.meshes(k, group);
    const inside = (p: { x: number; y: number; z: number }) => cuts.length > 0 && cuts.some((q) => q.has(p.x, p.y, p.z));
    if (cuts.length) {
      for (let i = k.models.length - 1; i >= 0; i--) { const { m } = k.models[i]; if (cuts.some((q) => q.holds(m[12], m[13], m[14], 1))) k.models.splice(i, 1); }
      for (const o of [...group.children] as THREE.Mesh[]) {
        const r = cutGeometry(o.geometry, cuts, { final: true, inPlace: true, flat: { srf: 0b111 } });
        if (r && !o.geometry.index!.count) { o.removeFromParent(); o.geometry.dispose(); }
      }
    }
    let mend = 0;
    const tris = k.triangles + (k.models.length ? await this.models.add(k.models, lod, group, (id) => { mend = Math.max(mend, performance.now() + this.models.wait(id, lod) * 1000 + 100); }) : 0);
    this.models.setNight(this.look.night.value);
    if (c.want !== lod) { drop.forEach((f) => f()); disposeTree(group); return; }
    this.drop(c);
    const b: Built = { lod, group, tris, drop, hidden, free, cols: [] };
    for (const it of items) {
      const cs = Math.cos(it.yaw), sn = Math.sin(it.yaw), W = (x: number, y: number, z: number) => ({ x: it.x + x * cs + z * sn, y: it.y + y, z: it.z - x * sn + z * cs });
      for (const q of it.collide) {
        const at = W(q.x ?? 0, (q.y ?? 0) + q.h / 2, q.z ?? 0), tag = { kind: 'prop', id: it.id };
        if (inside(at)) continue;
        const col = q.round ? ctx.physics.addStatic(ctx.physics.R.ColliderDesc.cylinder(q.h / 2, q.w / 2).setTranslation(at.x, at.y, at.z), tag) : ctx.physics.addBox(at, { x: q.w, y: q.h, z: q.d ?? q.w }, it.yaw, tag);
        if (free && blocks(free, col)) { ctx.physics.remove(col); continue; }
        b.cols.push(col);
        b.drop.push(() => ctx.physics.remove(col));
        loosen(ctx, it, col, b);
      }
      if (ctx.services.env && !lod) for (const l of it.lamps) { const at = W(...l.at); if (!inside(at) && !free?.has(at.x, at.y, at.z)) b.drop.push(ctx.services.env.addLamp(at, l.color ?? 0xffc987, l.power ?? 2, l.range ?? 10)); }
    }
    c.live = b; c.mend = mend; this.root.add(group); this.hung.built(items, b);
  }

  async settle(x: number, z: number) {
    this.focus = { x, z };
    this.planNear(x, z, Infinity);
    this.replan(x, z);
    const seen = settleWork();
    for (let n = 0; n < 4; n++) {
      const l = this.todo(x, z);
      if (!l.length) break;
      await Promise.all(counted(seen, l.map((c) => this.build(c, false))));
    }
  }

  private hiddenIn(c: Cell) {
    const B = this.ctx.services.buildings;
    if (B?.isHidden) for (const i of c.hosted) if (B.isHidden(i)) return i;
    return '';
  }

  private stale(c: Cell) { return !!c.live && c.want >= 0 && among(this.vacancy.now, c.box, c.items) !== c.live.free; }
  private refresh() { for (const c of this.cells) if (this.stale(c)) this.renew(c); }
  private renew(c: Cell) {
    const b = c.live!, v = this.vacancy.now;
    b.hushed?.give(); b.hushed = undefined;
    if (v) (b.hushed = new Yielding((q) => blocks(v, q))).take(b.cols);
    if (!c.busy) void this.build(c, false);
  }

  update() {
    for (const c of this.cells) if (c.live && !c.busy && c.want >= 0 && ((c.hosted.length && this.hiddenIn(c) !== c.live.hidden) || (c.mend && performance.now() > c.mend))) { c.mend = 0; void this.build(c, !this.ctx.config.capture); }
    this.look.night.value = this.ctx.services.env?.night ?? 0;
    this.models.setNight(this.look.night.value);
    const { x, z } = this.ctx.chunks.focus;
    this.focus.x = x; this.focus.z = z;
    if (this.pumping || Math.hypot(x - this.last.x, z - this.last.z) < 6) return;
    void this.pump();
  }
  private async pump() {
    this.pumping = true;
    try {
      const done = this.planNear(this.focus.x, this.focus.z, 1);
      const { x, z } = this.focus;
      this.replan(x, z);
      for (const c of this.todo(x, z)) { await this.build(c, !this.ctx.config.capture); if (!this.ctx.config.capture) await breathe(); }
      if (!done) this.last = { x: NaN, z: NaN };
    } finally { this.pumping = false; }
  }

  stats(): DressingStats {
    const s: DressingStats = { items: 0, cells: 0, meshes: 0, triangles: 0, colliders: 0, zones: {} };
    for (const [key, { site, ms }] of this.planned) {
      const z: DressingStats['zones'][string] = (s.zones[key] = { items: {}, refused: {}, samples: site.refused.slice(0, 40).map((r) => `${r.kind}@${r.x.toFixed(1)},${r.z.toFixed(1)}: ${r.why}`), planMs: ms });
      for (const i of site.items) z.items[i.kind] = (z.items[i.kind] ?? 0) + 1;
      for (const r of site.refused) { const w = r.why.split(' ')[0]; z.refused[w] = (z.refused[w] ?? 0) + 1; }
      s.items += site.items.length;
    }
    for (const c of this.cells) if (c.live) {
      s.cells++; s.meshes += c.live.group.children.length; s.triangles += c.live.tris;
      s.colliders += c.live.cols.length;
    }
    return s;
  }
  near(x: number, z: number, r: number) {
    return this.occ.hash.query(x, z, r).filter((i) => Math.hypot(i.x - x, i.z - z) <= r).map((i) => ({ zone: i.zone, kind: i.kind, x: i.x, y: i.y, z: i.z, r: i.r, solid: i.collide.length > 0 }));
  }
}

export default defineModule({
  name: 'dressing',
  order: 47,
  init(ctx) {
    stream = null;
    const on = onCampus(ctx.data.manifest) && ctx.config.params.get('dressing') !== 'off';
    const s = (stream = on ? new Stream(ctx) : null);
    ctx.services.dressing = {
      views: s ? s.zones.flatMap((z) => z.content.views.map((v) => ({ zone: z.key, ...v }))) : [],
      stats: () => s?.stats() ?? { items: 0, cells: 0, meshes: 0, triangles: 0, colliders: 0, zones: {} },
      setVisible: (v) => { if (s) s.root.visible = v; },
      settle: (x, z) => s?.settle(x, z) ?? Promise.resolve(),
      near: (x, z, r) => s?.near(x, z, r) ?? [],
      unhang: (x, z, into) => s?.hung.take(x, z, into) ?? null,
      covers: s ? (x, z, r) => s.covers(x, z, r) : undefined,
    };
    if (s) ctx.chunks.alongside.push(outdoorScenery(async (x, z) => { await atMost(s.settle(x, z).catch((e) => console.warn('[dressing] settle failed', e)), ctx.config.capture || startupFor(ctx.assets).pending ? Infinity : WAIT); }));
  },
  start() { stream?.start(); },
  lateUpdate() { stream?.update(); },
});
