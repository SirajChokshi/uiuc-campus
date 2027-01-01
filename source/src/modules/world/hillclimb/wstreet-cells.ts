
import { awakeNow } from '../../../core/awake.ts';
import { FORMAT } from '../../../core/prebuilt/cells.ts';
import { openPrebuilt, prebuiltSets, type PrebuiltSet } from '../../../core/prebuilt/index.ts';
import type { Ctx } from '../../../core/types.ts';
import type { ChunkData } from '../build-chunk.ts';
import type { InfraData } from '../infra/types.ts';
import type { Model } from '../model.ts';
import { CHUNK } from '../util.ts';
import { SHAPES, cellName, differing, identify, levelOf, setName, type CellsMeta, type Given, type Variant } from './wstreet-input.ts';

declare const __WSTREET__: string | undefined;

export interface ChunkSource { request(i: number, j: number, lod: number, pri: number): Promise<ChunkData>; hold(): void; open(): void;   dispose?(): void }
export type Shapes = Pick<InfraData, 'protos' | 'protosInfo'>;
type Library = Parameters<typeof openPrebuilt>[0];

export const PATIENCE = { open: 8000, stall: 12000, running: 3000 };
export const REST = { idle: 30000, most: 240000, times: 2 };
const ASLEEP = 0.2;
const AHEAD = 8, STEP = 32;

export interface CellsStats { state: 'none' | 'stale' | 'other' | 'on'; read: number; built: number; late: number; ahead: number; bytes: number; waitMs: number; differs?: string[];   freed?: number }

type Host = { __wstreetCapture?: (g: Given) => void; worldCells?: CellsStats };
let opening: Promise<PrebuiltSet<CellsMeta> | null> | null = null, serving: PrebuiltChunks | undefined;

type Index = Promise<PrebuiltSet<CellsMeta> | null>;

const later = (f: () => void, ms: number) => { const t = setTimeout(f, ms); (t as { unref?: () => void }).unref?.(); return t; };

interface Wait { idle: number; limit: number; over: () => void }

class Clock {
  private waits = new Set<Wait>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  add(limit: number, over: () => void) {
    const w: Wait = { idle: 0, limit, over };
    this.waits.add(w);
    if (this.timer === undefined) this.arm(limit);
    return () => { this.waits.delete(w); if (!this.waits.size) { clearTimeout(this.timer); this.timer = undefined; } };
  }
  moved() { for (const w of this.waits) w.idle = 0; }
  private arm(limit: number) {
    const every = Math.max(5, Math.min(500, limit / 6)), wall = performance.now(), awake = awakeNow();
    this.timer = setTimeout(() => {
      this.timer = undefined;
      const step = performance.now() - wall, up = Math.min(step, awakeNow() - awake), asleep = (step - up) * ASLEEP;
      for (const w of [...this.waits]) {
        const froze = up > w.limit / 2;
        w.idle += (froze ? w.limit / 2 : up) + asleep;
        if (!froze && w.idle >= w.limit) { this.waits.delete(w); w.over(); }
      }
      if (this.waits.size && this.timer === undefined) this.arm(limit);
    }, every);
  }
}

const whenever = new WeakMap<Index, Index>();

export function loadCells(lib: Library, quality: string): Index {
  const name = setName(quality), soon: Index = openPrebuilt<CellsMeta>(lib, name, { wait: PATIENCE.open });
  whenever.set(soon, openPrebuilt<CellsMeta>(lib, name));
  return soon;
}

export function openCells(ctx: Pick<Ctx, 'assets' | 'config' | 'data'>) {
  if (typeof __WSTREET__ !== 'string' || ctx.data.manifest.fixture || ctx.config.params.has('raw')) return;
  if (prebuiltSets(ctx.assets).includes(setName(ctx.config.quality))) opening = loadCells(ctx.assets, ctx.config.quality);
}

type Build = (most?: number) => ChunkSource;

export function chunkSource(M: Model, skip: number[], off: number[], radii: number[], build: Build): ChunkSource {
  const host = globalThis as Host;
  host.__wstreetCapture?.({ input: M.input, skip, off });
  if (!opening) return build();
  const input = { ...M.input };
  const late = (most?: number) => { const now = M.input; M.input = input; try { return build(most); } finally { M.input = now; } };
  serving = new PrebuiltChunks(opening, { input, skip, off }, late, radii);
  host.worldCells = serving.stats; opening = null;
  return serving;
}

export const lookAhead = (x: number, z: number) => serving?.ahead(x, z, performance.now());

export class PrebuiltChunks implements ChunkSource {
  private set: Promise<PrebuiltSet<CellsMeta> | null>;
  private ready: PrebuiltSet<CellsMeta> | null = null;
  private variant: Variant | null = null;
  private build: Build;
  private live: ChunkSource | null = null;
  private phase: 'hold' | 'open' | null = null;
  private shapes: Promise<Shapes | null> | null = null;
  private sent = new Set<string>();
  private asked = new Set<string>();
  private clock = new Clock();
  private owed = 0;
  private lost = '';
  private lacking = false;
  private resting: ReturnType<typeof setTimeout> | undefined;
  private idle = REST.idle;
  private radii: number[];
  private last = { x: NaN, z: NaN, t: 0 };
  readonly stats: CellsStats = { state: 'none', read: 0, built: 0, late: 0, ahead: 0, bytes: 0, waitMs: 0 };

  constructor(set: Promise<PrebuiltSet<CellsMeta> | null>, given: Given, build: Build, radii: number[] = [], rev = typeof __WSTREET__ === 'string' ? __WSTREET__ : '') {
    this.build = build; this.radii = radii;
    const me = identify(given);
    const take = (s: PrebuiltSet<CellsMeta> | null) => {
      if (s && (s.rev !== rev || s.meta?.format !== FORMAT || !s.meta.variants?.length)) { this.stats.state = 'stale'; console.info('[world] prebuilt chunks were made by other code'); s = null; }
      else if (s) {
        this.variant = s.meta.variants.find((v) => v.id === me.id) ?? null;
        if (this.variant) { this.stats.state = 'on'; this.ready = s; }
        else { this.stats.state = 'other'; this.stats.differs = differing(s.meta.variants[0].parts, me.parts); console.info(`[world] prebuilt chunks were made from other inputs (${this.stats.differs.join(', ')})`); s = null; }
      }
      return s;
    };
    this.set = set.catch(() => null).then((g) => {
      const s = take(g);
      if (!s) {
        this.builders();
        if (!g) void whenever.get(set)?.then((l) => { const t = take(l); if (t) { this.set = Promise.resolve(t); this.rest(); } });
      }
      return s;
    });
  }

  private key(name: string) { return this.variant!.prefix + name; }

  private async get<T>(s: PrebuiltSet<CellsMeta>, name: string): Promise<T | null> {
    const key = this.key(name), ctl = new AbortController();
    if (!s.has(key)) { this.lacking = true; return null; }
    const end = this.clock.add(this.live ? PATIENCE.running : PATIENCE.stall, () => { this.stats.late++; ctl.abort(); });
    try {
      const v = await s.tree<T>(key, { signal: ctl.signal });
      if (v) { this.clock.moved(); this.stats.bytes += s.info(key)!.stored; }
      else this.lost = key;
      return v;
    } finally { end(); }
  }

  async request(i: number, j: number, lod: number, pri: number): Promise<ChunkData> {
    const s = await this.set, name = cellName(i, j, lod);
    if (s) {
      this.asked.add(name);
      const t = performance.now();
      if (lod === 0) this.shapes ??= this.get<Shapes>(s, SHAPES);
      let d = await this.get<ChunkData>(s, name);
      if (d?.infra && !(await this.attach(s, d.infra))) d = null;
      if (d) { this.stats.read++; this.stats.waitMs += performance.now() - t; return d; }
      console.warn(`[world] prebuilt chunk ${name} unavailable`);
    }
    this.stats.built++;
    const live = this.builders();
    this.owed++; clearTimeout(this.resting);
    try { return await live.request(i, j, lod, pri); } finally { if (!--this.owed) this.rest(); }
  }

  private rest() {
    clearTimeout(this.resting);
    const s = this.ready, live = this.live, freed = this.stats.freed ?? 0;
    if (!s || !live?.dispose || this.owed || this.lacking || this.phase === 'hold' || freed >= REST.times) return;
    this.resting = later(async () => {
      const back = !this.lost || !!(await s.tree(this.lost, { wait: PATIENCE.running }));
      if (this.live !== live || this.owed || this.lacking) return;
      if (!back) { this.idle = Math.min(REST.most, this.idle * 2); return this.rest(); }
      clearTimeout(this.resting);
      live.dispose!(); this.live = null; this.lost = '';
      this.stats.freed = freed + 1; this.idle = Math.min(REST.most, REST.idle * 2 ** (freed + 1));
    }, this.idle);
  }

  hold() { this.phase = 'hold'; this.live?.hold(); }
  open() { this.phase = 'open'; this.live?.open(); this.rest(); }
  private builders() {
    if (!this.live) { this.live = this.build(this.phase === 'open' ? 1 : undefined); if (this.phase) this.live[this.phase](); }
    return this.live;
  }

  private async attach(s: PrebuiltSet<CellsMeta>, d: InfraData) {
    const need = Object.keys(d.copies).filter((n) => !this.sent.has(n));
    if (!need.length) return true;
    const all = await (this.shapes ??= this.get<Shapes>(s, SHAPES));
    if (!all) { this.shapes = null; return false; }
    for (const n of need) if (!this.sent.has(n) && all.protos[n]) { this.sent.add(n); d.protos[n] = all.protos[n]; d.protosInfo[n] = all.protosInfo[n]; }
    return true;
  }

  ahead(x: number, z: number, now: number) {
    const s = this.ready, L = this.last, dx = x - L.x, dz = z - L.z, d = Math.hypot(dx, dz);
    if (!s || d < STEP) return;
    const dt = (now - L.t) / 1000;
    this.last = { x, z, t: now };
    if (!(d < 200) || dt <= 0) return;
    const reach = Math.min(250, (d / dt) * AHEAD);
    if (reach < 40) return;
    const px = x + (dx / d) * reach, pz = z + (dz / d) * reach, keys: string[] = [];
    const R = this.radii, max = R[R.length - 1] ?? 0;
    for (let i = Math.floor((px - max) / CHUNK); i <= Math.floor((px + max) / CHUNK); i++) for (let j = Math.floor((pz - max) / CHUNK); j <= Math.floor((pz + max) / CHUNK); j++) {
      const e = Math.hypot(Math.max(i * CHUNK - px, 0, px - (i + 1) * CHUNK), Math.max(j * CHUNK - pz, 0, pz - (j + 1) * CHUNK));
      let lod = 0;
      while (lod < R.length && e > R[lod]) lod++;
      if (lod === R.length || !levelOf(lod)) continue;
      let held = false;
      for (let l = 0; l <= lod; l++) held ||= this.asked.has(cellName(i, j, l));
      if (held) continue;
      const name = cellName(i, j, lod), key = this.key(name);
      if (s.has(key)) { this.asked.add(name); keys.push(key); }
    }
    if (keys.length) { this.stats.ahead += keys.length; void s.prefetch(keys); }
  }
}
