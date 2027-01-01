
import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Entrance } from '../../../core/data.ts';
import { offline } from '../../../core/offline.ts';
import type { Ctx } from '../../../core/types.ts';
import { blankGlass, hideGlass, shopGlassHost, type FrontGlass, type GlazedFront, type ShopGlassHost, type Veil } from '../../signage/glass/fronts.ts';
import { atOnce, Pace, type Steps } from '../hero-pace.ts';
import { precompile, watchView } from '../hero-precompile.ts';
import type { Interiors } from '../index.ts';
import { Idling, leanLibrary } from '../ewperf/instack-models.ts';
import type { Library } from '../library.ts';
import { bake, blankRoom, followDay, furnitureFor, prepareGoods, type Baked } from './bake.ts';
import { fit, reach, type Fitted } from './fit.ts';
import { MOST_PORTALS, openPortal } from './portal.ts';

const LOAD = 42, SHOW = 28, KEEP = 4, DROP = 64;
const FADE = 0.8;
const MOST = 4, MOST_MEDIUM = 3, MOST_FRONTS = MOST_PORTALS;
const FAST = 10, CALM = 1;
const ABANDONED = new Error('abandoned');
const CELL = 64;

type Inner = { ready: Interiors['ready']; stage: Interiors['stage']; floorBehind: Interiors['floorBehind']; layable: Interiors['layable']; heroes: Interiors['heroes']; hero: Interiors['hero']; walkIns: Interiors['walkIns']; homesIn: Interiors['homesIn']; lib: Interiors['lib']; tenant: Interiors['tenant']; fading: Interiors['fading']; warming: Interiors['warming'] };

interface Shown { sources: THREE.BufferGeometry[]; layers: THREE.Mesh[]; cover: THREE.Mesh; mat: Veil; close(): void; warm: boolean }

interface Site {
  id: string; fronts: GlazedFront[]; d: number; state: 'idle' | 'loading' | 'ready' | 'none';
  baked?: Baked; open: GlazedFront[];   rest: GlazedFront[];
  group: THREE.Group; shown?: Shown; misses: number; want: boolean; k: number; ms: number;
}

const away = (f: GlazedFront, x: number, z: number) => {
  const dx = x - f.x, dz = z - f.z, a = Math.max(Math.abs(dx * f.nz - dz * f.nx) - f.width / 2, 0);
  return Math.hypot(a, dx * f.nx + dz * f.nz);
};
const nearest = (F: GlazedFront[], x: number, z: number) => { let d = Infinity; for (const f of F) d = Math.min(d, away(f, x, z)); return d; };

export function pick<T extends { d: number; want: boolean }>(all: T[], most: number, within: number): Set<T> {
  const score = (s: T) => s.d - (s.want ? KEEP : 0);
  return new Set(all.filter((s) => score(s) < within).sort((a, b) => score(a) - score(b)).slice(0, most));
}

export const travelling = (p: { mode: string; velocity?: { x: number; z: number } } | undefined) =>
  !!p && (p.mode === 'drive' || p.mode === 'ride' || (!!p.velocity && Math.hypot(p.velocity.x, p.velocity.z) > FAST));

export class ShopRooms {
  private ctx: Ctx; private I: Inner; private svc: Interiors; private host: ShopGlassHost;
  private cells = new Map<number, Site[]>();
  private active = new Set<Site>();
  private lib: Library | null = null;
  private job: Promise<void> | null = null;
  private root = new THREE.Group();
  private wait = 0;
  private most: number;
  private calm = 0;
  private halt: (() => void) | null = null;
  private idling = new Idling();

  constructor(ctx: Ctx, svc: Interiors, host: ShopGlassHost) {
    this.ctx = ctx; this.svc = svc; this.I = svc as unknown as Inner; this.host = host;
    this.most = ctx.config.quality === 'medium' ? MOST_MEDIUM : MOST;
    const by = new Map<string, GlazedFront[]>();
    for (const f of host.fronts) {
      if (this.taken(f.building) || this.I.homesIn.has(f.building) || !this.I.layable(f.building)) continue;
      const l = by.get(f.building);
      if (l) l.push(f); else by.set(f.building, [f]);
    }
    for (const [id, fronts] of by) {
      const s: Site = { id, fronts, d: Infinity, state: 'idle', open: [], rest: [], group: new THREE.Group(), want: false, k: 0, ms: 0, misses: 0 };
      s.group.name = `shop-rooms:${id}`;
      for (const c of new Set(fronts.map((f) => cellOf(Math.floor(f.x / CELL), Math.floor(f.z / CELL))))) {
        const l = this.cells.get(c);
        if (l) l.push(s); else this.cells.set(c, [s]);
      }
    }
    this.root.name = 'shop-rooms';
    watchView(ctx);
    if (ctx.config.capture) ctx.chunks.alongside.push((x, z) => this.settle(x, z));
    else ctx.events.on('game:ready', () => this.rehearse());
  }

  private rehearsal: THREE.Group | null = null;
  private rehearsed = 0;
  private rehearse() {
    const g = (this.rehearsal = new THREE.Group()), glass = layerOf(blankGlass(), this.host.veil(), 0);
    g.name = 'shop-rooms:rehearsal';
    for (const o of [blankRoom(), glass]) { o.frustumCulled = false; o.userData.noOcclude = true; o.raycast = () => {}; g.add(o); }
    this.ctx.scene.add(g);
  }

  private taken(id: string) { return this.I.heroes.has(id) || this.I.walkIns.has(id); }

  get info() { return [...this.active].map((s) => ({ id: s.id, state: s.state, d: +s.d.toFixed(1), k: s.k, fronts: s.open.map((f) => f.id), tris: s.baked?.triangles ?? 0, mb: +(s.baked?.mb ?? 0).toFixed(1), ms: Math.round(s.ms) })); }

  private near(x: number, z: number) {
    const out = new Set(this.active), i = Math.floor(x / CELL), j = Math.floor(z / CELL);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const s of this.cells.get(cellOf(i + a, j + b)) ?? []) out.add(s);
    for (const s of out) s.d = nearest(s.fronts, x, z);
    return [...out];
  }

  private choose(x: number, z: number, mayLoad = true) {
    const all = this.near(x, z).filter((s) => s.state !== 'none' && !this.taken(s.id));
    const show = pick(all.filter((s) => s.state === 'ready'), this.most, SHOW);
    for (const s of this.active) {
      s.want = show.has(s);
      const moved = s.rest.length > 0 && nearest(s.rest, x, z) < SHOW && nearest(s.open, x, z) > SHOW + KEEP;
      if (s.state === 'ready' && (s.d > DROP || moved)) this.drop(s);
    }
    const held = [...this.active].filter((s) => s.state === 'ready' && !s.want).sort((a, b) => b.d - a.d);
    while (this.active.size > this.most * 2 && held.length) this.drop(held.shift()!);
    if (this.job || !mayLoad) return;
    const next = [...pick(all, this.most, LOAD)].find((s) => s.state === 'idle');
    if (next) this.start(next, x, z);
  }

  private start(s: Site, x: number, z: number) {
    s.state = 'loading'; this.active.add(s);
    if (!this.ctx.config.capture) prepareGoods();
    this.job = this.load(s, x, z).finally(() => { this.job = null; });
  }

  async settle(x: number, z: number) {
    for (let i = 0; i < 12; i++) {
      this.choose(x, z);
      if (!this.job) break;
      await this.job;
    }
  }

  private async load(s: Site, x: number, z: number) {
    const t0 = performance.now(), I = this.I, ctx = this.ctx, now = !!ctx.config.capture, pace = new Pace();
    const ahead = { id: s.id, now: false, drop: false, p: Promise.resolve(null as never) };
    this.halt = () => { ahead.drop = true; if (this.lib) void this.lib.use([...this.lib.models.keys()]); };
    const going = () => { if (ahead.drop) throw ABANDONED; };
    function* guarded<T>(g: Steps<T>): Steps<T> { for (;;) { going(); const n = g.next(); if (n.done) return n.value; yield; } }
    const run = <T>(g: Steps<T>) => (now ? Promise.resolve(atOnce(g)) : pace.run(guarded(g)));
    const rest = async () => { if (!now) { await new Promise<void>((ok) => setTimeout(ok, 16)); going(); } };
    try {
      const R = await I.ready(s.id);
      if (R.L.provenance?.status === 'verified' || R.units.length) { this.none(s); return; }
      await rest();
      const fronts = s.fronts.slice().sort((a, b) => away(a, x, z) - away(b, x, z)).slice(0, MOST_FRONTS), f0 = fronts[0];
      const door: Entrance | undefined = R.ents.slice().sort((a, b) => Math.hypot(a.at[0] - f0.x, a.at[1] - f0.z) - Math.hypot(b.at[0] - f0.x, b.at[1] - f0.z))[0];
      const st = await I.stage(R, I.floorBehind(R, door), undefined, now ? undefined : ahead);
      await rest();
      const fr = st.plan.frame, F: Fitted[] = [], open: GlazedFront[] = [];
      const y = f0.y;
      for (const f of fronts) {
        if (Math.abs(f.y - y) > 0.6) continue;
        const q = ctx.services.signage?.survey?.(f.id).find((v) => Math.hypot(v.center[0] - f.x, v.center[1] - f.z) < 0.5);
        await rest();
        const runs = q?.runs.filter((r) => r[2]) ?? [];
        if (!q || !runs.length) continue;
        const [lx, lz] = fr.toLocal(f.x, f.z), [nx, nz] = [f.nx * fr.c - f.nz * fr.s, f.nx * fr.s + f.nz * fr.c];
        const a0 = Math.min(...runs.map((r) => r[0]), q.door?.[0] ?? Infinity) - f.width / 2, a1 = Math.max(...runs.map((r) => r[1]), q.door?.[1] ?? -Infinity) - f.width / 2;
        const got = fit(st.plan, { x: lx, z: lz, nx, nz, a0, a1, top: f.y + q.head - y, out: 0.3 });
        if (got) { F.push(got); open.push(f); }
      }
      if (!F.length) { this.none(s); return; }
      const lib = (this.lib ??= leanLibrary(ctx.assets));
      const items = furnitureFor(st.plan, F).filter((i) => i.model).sort((a, b) => reach(F, a.x, a.z) - reach(F, b.x, b.z));
      const keys = [...new Set(items.map((i) => i.model!))].slice(0, 40);
      for (const k of keys) { const c = I.lib.chosen.get(k); if (c) lib.chosen.set(k, c); }
      await lib.use([...new Set([...keys, ...[...lib.models.keys()].slice(-24)])], now ? keys : []);
      await lib.settled;
      await rest();
      s.baked = await bake({ ctx, plan: st.plan, layout: R.L, y, lib, tenant: I.tenant, stairs: st.stairs, homes: st.homes, fronts: F, run });
      s.open = open; s.rest = s.fronts.filter((f) => !fronts.includes(f));
      s.group.add(s.baked.mesh); s.state = 'ready';
    } catch (e) {
      if (ahead.drop) { s.state = 'idle'; this.active.delete(s); }
      else { console.warn(`[interiors] no rooms behind the glass of ${s.id}`, e); this.none(s); }
    } finally { s.ms = performance.now() - t0; this.halt = null; }
  }
  private none(s: Site) { s.state = 'none'; this.active.delete(s); }

  private prepare(s: Site) {
    const glass = this.host.glass(s.open);
    if (!glass.length) return;
    s.misses = 0;
    const portal = openPortal(glass);
    if (!portal) { glass.forEach(release); return; }
    s.baked!.through(portal.first);
    const mat = this.host.cover();
    const layer = (g: THREE.BufferGeometry[], m: THREE.Material, order: number) => {
      const o = layerOf(mergeGeometries(g), m, order);
      s.group.add(o);
      return o;
    };
    const veil = layer(glass.map((g) => g.geometry), this.host.veil(), 0), cover = layer(glass.map((g) => g.closed), mat, 1);
    const kept = glass.flatMap((g) => g.kept ?? []);
    const layers = [veil, cover, ...(kept.length ? [layer(kept, this.host.material, 0)] : [])];
    glass.forEach(release);
    if (!this.root.parent) this.ctx.scene.add(this.root);
    this.root.add(s.group); s.group.updateMatrixWorld(true);
    const shown: Shown = (s.shown = { sources: glass.map((g) => g.source), layers, cover, mat, close: () => portal.close(), warm: false });
    s.k = 0;
    const open = () => {
      if (s.shown !== shown) return;
      const back = hideGlass(glass);
      shown.close = () => { back(); portal.close(); };
      shown.warm = true; this.draw(s);
    };
    if (this.ctx.config.capture) open();
    else { this.draw(s); void this.warm(s, shown).then(open); }
  }

  private async warm(s: Site, v: Shown) {
    const all = s.group.children;
    for (const o of all) {
      if (s.shown !== v) return;
      for (const q of all) q.visible = q === o;
      s.group.visible = true;
      const p = precompile(this.ctx, s.group);
      for (const q of all) q.visible = true;
      this.draw(s);
      if (!p) return;
      await p;
      await new Promise<void>((ok) => setTimeout(ok, 16));
    }
  }

  private shut(s: Site) {
    const v = s.shown;
    s.shown = undefined; s.k = 0;
    if (v) { v.close(); for (const m of v.layers) { m.geometry.dispose(); m.removeFromParent(); } v.mat.dispose(); }
    s.group.removeFromParent();
    if (!this.root.children.length) this.root.removeFromParent();
  }
  private drop(s: Site) { this.shut(s); s.baked?.dispose(); s.baked = undefined; s.state = 'idle'; s.want = false; this.active.delete(s); }

  update(dt: number) {
    const now = !!this.ctx.config.capture, c = this.ctx.camera.position;
    if (!now) this.idling.tick(dt, !!this.job, this.lib);
    if (this.rehearsal && (this.rehearsed += dt) > 0.5) { this.rehearsal.visible = false; this.rehearsal = null; }
    if (!now && travelling(this.ctx.services.player)) {
      if (this.calm > 0 || this.root.parent || this.halt) { this.calm = 0; this.halt?.(); for (const s of this.active) { s.want = false; if (s.shown) this.shut(s); } }
      return;
    }
    if (!now && (this.calm += dt) < CALM) return;
    const gone = !!this.svc.inside || !!this.I.hero || this.I.fading;
    if ((this.wait -= dt) <= 0 || now) {
      this.wait = 0.25;
      if (!gone) {
        this.choose(c.x, c.z, now || !this.I.warming);
        let made = false;
        for (const s of this.active) {
          if (s.shown && !s.shown.sources.every((g) => this.host.drawn(g))) this.shut(s);
          if (s.want && !s.shown && (now || !made) && s.misses++ % 8 === 0) { this.prepare(s); made = !!s.shown; }
          if (s.shown) s.baked!.lamps(s.open.some((f) => this.host.lit(f)) ? 1 : 0.2);
        }
      }
    }
    let any = false;
    for (const s of this.active) {
      const v = s.shown;
      if (!v) continue;
      if (gone) { this.shut(s); continue; }
      if (now) s.k = s.want ? 1 : 0;
      else if (v.warm) s.k = Math.min(1, Math.max(0, s.k + ((s.want ? 1 : -1) * dt) / FADE));
      if (!s.want && s.k <= 0) { this.shut(s); continue; }
      this.draw(s); any = true;
    }
    if (any) followDay(this.ctx);
  }

  private draw(s: Site) {
    const v = s.shown!;
    v.mat.layer.y = s.k * s.k * (3 - 2 * s.k);
    s.group.visible = v.warm;
    v.cover.visible = s.k < 1;
  }
}

function layerOf(g: THREE.BufferGeometry, m: THREE.Material, order: number) {
  const o = new THREE.Mesh(g, m);
  o.name = 'shop-rooms:glass'; o.matrixAutoUpdate = false; o.raycast = () => {}; o.userData.noOcclude = true; o.receiveShadow = true; o.renderOrder = order;
  return o;
}

const cellOf = (i: number, j: number) => (i + 4096) * 8192 + j + 4096;

const release = (g: FrontGlass) => { g.geometry.dispose(); g.closed.dispose(); g.kept?.dispose(); };

export function shopRooms(ctx: Ctx, svc: Interiors) {
  const host = shopGlassHost();
  if (offline.on || ctx.config.quality === 'low' || typeof OffscreenCanvas === 'undefined' || !host?.fronts.length) return undefined;
  return new ShopRooms(ctx, svc, host);
}
