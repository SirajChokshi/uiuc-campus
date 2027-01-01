
import * as THREE from 'three/webgpu';
import { Lane, streamFor, type Tenant } from '../../../core/stream.ts';
import { streetHeld } from '../../../core/seamless/leave-anchor.ts';
import { Stalled, Watch, retryDelay } from '../../../core/texture-retry.ts';
import type { Ctx } from '../../../core/types.ts';
import type { MaterialsService, SurfaceInfo, SurfacePixels } from '../../materials/api.ts';
import type { WallTextureStats } from '../api.ts';
import { SURF } from '../mesh.ts';
import { MODE } from '../style.ts';
import type { Texels } from '../texels.ts';
import { picksBricks } from './mf-palette-lay.ts';
import type { SharpJob } from './walltex-decode.ts';
import type { CoarseLayer } from './walltex-fit.ts';
import { baked, changes, named, onWrap, sourceOf, type LayerSource } from './walltex-layers.ts';
import { WALL_BUDGET, assign, demand, filesFor, gather, largest, look, texelsWanted, tileBytes, type Bid, type Eye, type Patches, type WallBudget } from './walltex-plan.ts';
import { putLayer, type Pool } from './pack.ts';
import { awayOf } from './texels-away.ts';
import { bindTiles, tileArray, type Binder } from './walltex-shade.ts';

export { streamLayer } from './walltex-layers.ts';

const SKIP = new Set<number>([SURF.plain, SURF.metal, SURF.glass, SURF.glass_grid, SURF.solar, SURF.lamp, SURF.door]);
const QUIET = new Set<number>([SURF.concrete, SURF.stucco, SURF.panel, SURF.panel_composite, SURF.panel_translucent, SURF.membrane, SURF.dressed]);
const EVERY = 0.3, FADE = 0.5, LINGER = 6, RELEASE = 8, DELAY = 1;

interface Layer { slice: number; src: LayerSource; asset: string; info?: SurfaceInfo; tile: number; max: number; weight: number; mark: number; failed: boolean; seen: number;   misses: number; again: number;   want: number; dist: number }
interface Slot { layer?: Layer; fade: number; leaving: boolean }
interface Tier { size: number; slots: Slot[]; tex: THREE.DataArrayTexture | null; idle: number; pool?: Pool; first: number }

let live: WallTextures | undefined;

export function streamWalls(ctx: Ctx, styles: Float32Array) {
  live?.dispose(); live = undefined;
  const Q = WALL_BUDGET[ctx.config.quality];
  if (!Q || !ctx.assets?.entries?.size || typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') return;
  if (!ctx.assets.find('materials').some((e) => largest(e) >= 1024)) return;
  onWrap.f = (t, albedo, pool) => {
    const w = (live = new WallTextures(ctx, t, albedo, Q, styles, pool));
    const svc = ctx.services.buildings;
    if (svc) { svc.settleTextures = () => w.settle(); svc.textureStats = () => w.stats(); }
  };
}

export const updateWalls = (dt: number) => live?.update(dt);

function coverOf(styles: Float32Array) {
  return (id: number) => {
    const o = Math.round(id) * 32;
    if (o < 32 || o + 32 > styles.length) return 1;
    const mode = styles[o + 4];
    return mode === MODE.curtain && !(styles[o + 27] < -0.5) ? 0 : mode === MODE.store || mode === MODE.parking ? 0.2 : mode === MODE.ribbon ? Math.max(0.1, 1 - styles[o + 2] / styles[o]) : 0.75;
  };
}

class WallTextures {
  private ctx: Ctx; private t: Texels; private Q: WallBudget; private lib: MaterialsService | undefined;
  private layers = new Map<number, Layer>(); private sliceOf = new Int16Array(256).fill(-1); private synced = -1; private table = new Float32Array(0);
  private catalog: Map<string, SurfaceInfo>;
  private tiers: Tier[]; private binder: Binder; private aniso: number; private cover: (id: number) => number;
  private patches = new WeakMap<THREE.BufferGeometry, { P: Patches; tint: number; gaps: number }>();
  private worker: Worker | null = null; private lastLoad = 0; private watch = new Watch(); private turn: object | null = null; private crashes = 0;
  private busy: Promise<void> | null = null; private loading?: { l: Layer; size: number };
  private queue: { l: Layer; size: number }[] = [];
  private clock = 0; private since = 0; private booted = false; private dead = false; private instant = false; private missed = false;
  private eye: Eye | undefined;
  private share: Tenant | undefined; private budget: number;
  private v = new THREE.Vector3(); private w = new THREE.Vector3();

  constructor(ctx: Ctx, t: Texels, albedo: THREE.DataArrayTexture, Q: WallBudget, styles: Float32Array, pool?: Pool) {
    this.ctx = ctx; this.t = t; this.Q = Q; this.cover = coverOf(styles); this.aniso = albedo.anisotropy;
    const lib = ctx.services.materials as Partial<MaterialsService> | undefined;
    this.lib = lib?.surfacePixels && lib.surfaces ? (lib as MaterialsService) : undefined;
    this.catalog = new Map();
    for (const i of this.lib?.surfaces() ?? []) if (i.asset) { this.catalog.set(i.asset, i); this.catalog.set(i.id, i); }
    this.tiers = Q.tiers.map((q) => ({ size: q.size, slots: Array.from({ length: q.slots }, () => ({ fade: 0, leaving: false })), tex: null, idle: 0, ...(pool?.n === q.size ? { pool, first: pool.fixed } : { first: 0 }) }));
    this.binder = bindTiles(albedo, 256, t.N, this.tiers.length, this.tiers.findIndex((q) => q.pool), pool);
    this.budget = Q.tiers.reduce((a, q) => a + tileBytes(q.size) * q.slots, 0);
    this.share = streamFor(ctx)?.tenant('buildings', { want: { texture: this.budget }, used: () => ({ texture: this.used() }) });
    ctx.events.on('game:ready', () => { this.booted = true; });
    if (ctx.config.capture) queueMicrotask(() => {
      const inner = ctx.chunks.settle.bind(ctx.chunks);
      ctx.chunks.settle = async (x = ctx.chunks.focus.x, z = ctx.chunks.focus.z, onProgress) => {
        await inner(x, z, onProgress);
        const cam = this.camera(), P = this.ctx.services.player, here = P && Math.hypot(P.position.x - x, P.position.z - z) < 3;
        const yaw = P?.cameraYaw ?? 0;
        await this.settleAt(this.booted && Math.hypot(cam.x - x, cam.z - z) < 12 ? cam
          : here ? { x, y: P.position.y + 1.7, z, dir: [-Math.sin(yaw), 0, -Math.cos(yaw)] } : { x, y: this.ctx.geo.height(x, z) + 1.7, z, dir: null });
      };
    });
  }

  private mark(slice: number) {
    const gone = awayOf(this.t);
    if (gone) return gone.marks[slice];
    const sz = this.t.N * this.t.N * 4, A = this.t.alb;
    let h = 0;
    for (let i = 0; i < 64; i++) h = (Math.imul(h, 31) + A[slice * sz + Math.floor(((i * 0.618034) % 1) * (sz / 4)) * 4 + 1]) | 0;
    return h;
  }

  private sync() {
    const T = this.t.table, count = Math.min(256, T.length / 4);
    let same = this.synced === changes.n && this.table.length === T.length;
    for (let i = 0; same && i < count * 4; i++) if (T[i] !== this.table[i]) same = false;
    if (same) {
      for (const q of this.tiers) for (const { layer: l } of q.slots) if (l && this.mark(l.slice) !== l.mark) same = false;
      if (same) return;
    }
    this.synced = changes.n; this.table = T.slice(); this.sliceOf.fill(-1);
    const next = new Map<number, Layer>(), sz = this.t.N * this.t.N * 4, slices = Math.min(this.binder.rows.length, awayOf(this.t)?.marks.length ?? this.t.alb.length / sz);
    for (const s of [...named.keys(), ...baked.keys()]) {
      const src = sourceOf(s)!;
      if (s >= count) continue;
      const slice = Math.round(T[s * 4 + 2]), kind = src.like ?? s;
      if (!(slice >= 0 && slice < slices) || next.has(slice) || SKIP.has(kind)) continue;
      const info = this.catalog.get(src.surface), e = this.ctx.assets.get(info?.asset ?? src.surface);
      if (!e) continue;
      const quiet = QUIET.has(kind), max = Math.min(largest(e), quiet ? 1024 : 4096);
      if (max <= this.t.N) continue;
      const tile = 1 / Math.min(T[s * 4], T[s * 4 + 1]), mark = this.mark(slice), was = this.layers.get(slice);
      next.set(slice, was && was.src === src && was.mark === mark && was.tile === tile ? was : { slice, src, asset: e.id, info, tile, max, weight: quiet ? 0.4 : 1, mark, failed: false, seen: -1e9, misses: 0, again: 0, want: 0, dist: Infinity });
    }
    for (const tier of this.tiers) for (const sl of tier.slots) if (sl.layer && next.get(sl.layer.slice) !== sl.layer) this.drop(sl);
    this.layers = next;
    for (let s = 0; s < count; s++) { const slice = Math.round(T[s * 4 + 2]); if (next.has(slice)) this.sliceOf[s] = slice; }
  }

  private camera(): Eye {
    const c = this.ctx.camera, p = c.getWorldPosition(this.v), d = c.getWorldDirection(this.w);
    return { x: p.x, y: p.y, z: p.z, dir: [d.x, d.y, d.z] };
  }

  settle() { return this.settleAt(this.camera()); }

  private async settleAt(eye: Eye) {
    while (this.busy) { this.queue = []; await this.busy; }
    this.instant = true;
    try {
      do {
        this.missed = false;
        this.plan(eye);
        while (this.busy) await this.busy;
      } while (this.missed && !this.dead);
      this.tiers.forEach((q, i) => { if (q.tex && !q.slots.some((s) => s.layer)) this.free(i); });
    } finally { this.instant = false; }
    this.worker?.terminate(); this.worker = null;
  }

  update(dt: number) {
    if (!this.booted || this.dead || this.instant) return;
    if (this.ctx.config.capture) {
      const e = this.eye, p = this.ctx.camera.position;
      if (!e || Math.hypot(p.x - e.x, p.z - e.z) > 6 || this.synced !== changes.n) this.plan(this.camera());
      return;
    }
    if (streetHeld(this.ctx)) return;
    this.clock += dt; this.since += dt;
    for (const tier of this.tiers) for (const s of tier.slots) {
      if (!s.layer) continue;
      if (s.leaving) { s.fade -= dt / FADE; if (s.fade <= 0) { this.drop(s); this.pump(); continue; } } else if (s.fade < 1) s.fade = Math.min(1, s.fade + dt / FADE); else continue;
      this.binder.rows[s.layer.slice].z = s.fade;
    }
    if (this.clock < DELAY || this.since < EVERY) return;
    const step = this.since;
    this.since = 0;
    this.plan(this.camera());
    this.tiers.forEach((tier, i) => {
      if (!tier.tex || tier.slots.some((s) => s.layer)) { tier.idle = 0; return; }
      if ((tier.idle += step) > RELEASE) this.free(i);
    });
    if (this.worker && !this.busy && this.clock - this.lastLoad > 15) { this.worker.terminate(); this.worker = null; }
  }

  private free(i: number) {
    const tier = this.tiers[i];
    if (tier.pool) { if (tier.tex) tier.pool.shrink(); } else { this.binder.bind(i, null); tier.tex?.dispose(); } tier.tex = null; tier.idle = 0;
    streamFor(this.ctx)?.tenancy.sync();
  }
  private used() { return this.tiers.reduce((a, q) => a + (q.tex ? tileBytes(q.size) * q.slots.length : 0), 0); }

  private find(l: Layer) {
    for (const tier of this.tiers) for (const s of tier.slots) if (s.layer === l) return { tier, s };
    return undefined;
  }
  private tier(size: number) { return this.tiers.find((q) => q.size === size)!; }

  private plan(eye: Eye) {
    this.eye = eye;
    this.sync();
    const d = demand(this.binder.rows.length), R = this.Q.reach;
    this.v.set(eye.x, eye.y, eye.z);
    const visit = (o: THREE.Object3D) => {
      if (o.children.length) for (const ch of o.children) visit(ch);
      const geo = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
      if (!geo || o.name !== 'buildings-lod0' || (geo.boundingBox && geo.boundingBox.distanceToPoint(this.v) > R)) return;
      const pos = geo.attributes.position as THREE.InterleavedBufferAttribute, tint = geo.attributes.aTint as THREE.BufferAttribute | undefined, ia = geo.index;
      if (!pos?.data || !ia || !tint || pos.data.stride < 10) return;
      let C = this.patches.get(geo);
      if (!C || C.tint !== tint.version || (C.P.gaps && C.gaps !== ia.version)) {
        C = { P: gather(pos.data.array as Float32Array, pos.data.stride, tint.array as Uint8Array, ia.array, this.cover, ia), tint: tint.version, gaps: ia.version };
        this.patches.set(geo, C);
      }
      look(C.P, ia.array, eye, R, d, this.sliceOf);
    };
    for (const g of this.ctx.scene.children) if (g.name.startsWith('buildings:')) visit(g);

    const pixel = (2 * Math.tan(((this.ctx.camera.fov || 60) * Math.PI) / 360)) / 1080;
    const bids: Bid[] = [];
    for (const l of this.layers.values()) {
      l.want = 0; l.dist = d.dist[l.slice];
      if (l.failed && this.clock >= l.again) l.failed = false;
      if (l.failed) continue;
      const at = this.find(l), now = at && !at.s.leaving ? at.tier.size : 0;
      bids.push({ slice: l.slice, score: d.score[l.slice] * l.weight, want: texelsWanted(l.tile, d.dist[l.slice] * (eye.dir ? 0.75 : 0.5), pixel), max: l.max, now });
    }
    bids.sort((a, b) => b.score - a.score);
    let room = this.share?.allowance().texture ?? Infinity;
    const open = [...this.Q.tiers].sort((a, b) => a.size - b.size).filter((q) => (room -= tileBytes(q.size) * q.slots) > -1);
    const plan = assign(bids, open, this.t.N), spare = new Map(this.tiers.map((q) => [q.size, q.slots.length]));
    for (const size of plan.values()) spare.set(size, spare.get(size)! - 1);
    const going: Slot[] = [];
    for (const b of bids) {
      const l = this.layers.get(b.slice)!, want = plan.get(b.slice) ?? 0, at = this.find(l);
      l.want = want;
      if (want) l.seen = this.clock;
      if (!at) continue;
      let stay = at.tier.size === want;
      if (!stay && (want || (!this.instant && this.clock - l.seen < LINGER)) && spare.get(at.tier.size)! > 0) { spare.set(at.tier.size, spare.get(at.tier.size)! - 1); stay = true; }
      if (stay) at.s.leaving = false; else going.push(at.s);
    }
    for (const s of going) if (this.instant || this.ctx.config.capture) this.drop(s); else s.leaving = true;
    if (this.instant) for (const q of this.tiers) for (const s of q.slots) if (s.layer) this.binder.rows[s.layer.slice].z = s.fade = 1;
    this.queue = bids.flatMap((b) => { const size = plan.get(b.slice), l = this.layers.get(b.slice)!; return size && this.find(l)?.tier.size !== size && this.loading?.l !== l ? [{ l, size }] : []; });
    this.pump();
  }

  private drop(s: Slot) { if (s.layer) this.binder.rows[s.layer.slice].set(0, 0, 0, 0); s.layer = undefined; s.fade = 0; s.leaving = false; }

  private pump() {
    if (this.busy || this.dead) return;
    const i = this.queue.findIndex((q) => this.tier(q.size).slots.some((s) => !s.layer));
    if (i < 0) return;
    const job = (this.loading = this.queue.splice(i, 1)[0]);
    const miss = (again = Infinity) => { job.l.failed = true; job.l.again = again; this.missed = true; };
    const turn = (this.turn = {});
    this.busy = this.watch.guard(this.load(job.l, this.tier(job.size), turn), job.l.asset).then((ok) => { if (!ok) miss(); else job.l.misses = 0; }, (err) => {
      console.warn(`buildings: ${job.l.asset} at ${job.size}`, err);
      if (err instanceof Stalled) { this.turn = null; this.worker?.terminate(); this.worker = null; }
      miss(/read back differ/.test(String((err as Error)?.message)) ? Infinity : this.clock + retryDelay(job.l.misses++) / 1000);
    })
      .finally(() => { this.busy = null; this.loading = undefined; this.lastLoad = this.clock; this.pump(); });
  }

  private run(job: SharpJob): Promise<Uint8Array | null> {
    const w = (this.worker ??= new Worker(new URL('./walltex-worker.ts', import.meta.url), { type: 'module' }));
    const g = job.relaid?.guide;
    const own = [job.base.alb, job.base.det, ...('maps' in job ? [job.maps.color, job.maps.normal, job.maps.ao] : []), ...(g ? [g.color, g.normal, g.ao] : [])];
    return new Promise((ok, fail) => {
      w.onmessage = ({ data }) => { this.crashes = 0; if (data.err) fail(new Error(data.err)); else ok(data.px); };
      w.onerror = (e) => { e.preventDefault(); w.terminate(); if (this.worker === w) this.worker = null; if (++this.crashes >= 3) this.dispose(); fail(new Error('worker failed')); };
      w.postMessage(job, [...new Set(own.flatMap((a) => (a ? [a.buffer as ArrayBuffer] : [])))]);
    });
  }

  private async relaid({ info, src }: Layer, size: number, base: CoarseLayer): Promise<SharpJob | null> {
    const { lay, metres, size: was } = src.relaid!;
    if (!info || !this.lib) return null;
    const ask = (resolution: number) => this.lib!.surfacePixels(info.id, { resolution, exact: true, raw: false, strict: true });
    const [big, small] = await Promise.all([ask(size), picksBricks(lay.kind) ? ask(was) : undefined]);
    if (big.info.id !== info.id || big.size !== size || (small && (small.info.id !== info.id || small.size !== was))) return null;
    const maps = (px: SurfacePixels) => ({ n: px.size, color: px.albedo, normal: px.normal, ao: px.orm });
    return { base, maps: maps(big), relaid: { lay, metres, guide: small && maps(small) } };
  }

  private async source(l: Layer, size: number, base: CoarseLayer): Promise<SharpJob | null> {
    if (l.src.relaid) return this.relaid(l, size, base);
    if (l.info && this.lib) {
      const ask = (exact: boolean) => this.lib!.surfacePixels(l.info!.id, { resolution: size, exact, raw: !l.src.conditioned, strict: true });
      let px = await ask(false);
      if (px.size !== size) px = await ask(true);
      return px.info.id === l.info.id ? { base, maps: { n: size, color: px.albedo, normal: px.normal, ao: px.orm } } : null;
    }
    const f = filesFor(this.ctx.assets.get(l.asset)!, size)!, stream = streamFor(this.ctx);
    const get = async (p: string | undefined) => {
      if (!p) return undefined;
      if (stream) return stream.read(p, { priority: { lane: this.instant ? Lane.urgent : Lane.refine, score: 1 } });
      const r = await this.ctx.assets.fetch(p);
      if (!r.ok) throw new Error(`${p}: ${r.status}`);
      return r.blob();
    };
    const [color, normal, ao] = await Promise.all([get(f.color), get(f.normal), get(f.ao)]);
    return { base, n: size, color: color!, normal, ao, directX: f.directX };
  }

  private async load(l: Layer, tier: Tier, turn: object) {
    const n = this.t.N, sz = n * n * 4, at = l.slice * sz;
    const gone = awayOf(this.t), { alb, det } = gone ? await gone.read(l.slice) : { alb: this.t.alb.slice(at, at + sz), det: this.t.det.slice(at, at + sz) };
    const job = await this.source(l, tier.size, { n, alb, det });
    if (turn !== this.turn) return true;
    const px = job && !this.dead ? await this.run(job) : null;
    if (turn !== this.turn) return true;
    if (!px) return this.dead;
    const i = tier.slots.findIndex((s) => !s.layer);
    if (this.dead || i < 0 || this.layers.get(l.slice) !== l) return true;
    const r = this.ctx.renderer, k = this.tiers.indexOf(tier);
    if (!tier.tex) {
      if (tier.pool) tier.tex = tier.pool.grow(tier.slots.length);
      else {
        tier.tex = tileArray(tier.size, tier.slots.length, this.aniso);
        tier.tex.source.dataReady = false;
        r.initTexture(tier.tex);
        this.binder.bind(k, tier.tex);
      }
      streamFor(this.ctx)?.tenancy.sync();
    }
    putLayer(r, tier.tex, px, tier.size, tier.first + i);
    const old = this.find(l);
    if (old) this.drop(old.s);
    const s = tier.slots[i];
    s.layer = l; s.leaving = false; s.fade = this.instant || this.ctx.config.capture || old ? 1 : 0.01;
    l.seen = this.clock;
    this.binder.rows[l.slice].set(k, tier.first + i, s.fade, 0);
    return true;
  }

  stats(): WallTextureStats {
    return {
      budget: this.budget,
      used: this.used(),
      pending: this.queue.length + (this.busy ? 1 : 0),
      resident: this.tiers.flatMap((q) => q.slots.flatMap((s) => (s.layer ? [{ asset: s.layer.asset, resolution: q.size }] : []))),
      near: [...this.layers.values()].filter((l) => l.dist <= 8 && (l.want || (l.failed && l.again < Infinity))).map((l) => ({
        asset: l.asset, resolution: this.find(l)?.tier.size ?? this.t.N, want: l.want || Math.min(l.max, 1024), distance: Math.round(l.dist * 10) / 10,
        state: this.dead || l.failed ? 'failed' as const : l.want > (this.find(l)?.tier.size ?? 0) ? 'loading' as const : 'ready' as const,
      })),
    };
  }

  dispose() {
    this.dead = true; this.queue = [];
    this.worker?.terminate(); this.worker = null;
    this.tiers.forEach((q, i) => { q.slots.forEach((s) => this.drop(s)); this.free(i); });
    this.share?.close();
  }
}
