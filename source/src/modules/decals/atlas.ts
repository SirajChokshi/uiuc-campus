import * as THREE from 'three/webgpu';
import type { Assets } from '../../core/assets.ts';
import { Watch, after, retryDelay } from '../../core/texture-retry.ts';
import type { DecalAtlas } from './api.ts';
import { sharpSource } from './blur/roads.ts';
import { gutter, sourceFor, type Decal, type Maps, type Preset } from './catalog.ts';
import { compose, type Job, type Tile } from './compose.ts';
import { washOf } from './mf-wear-scan.ts';
import { bare, flat, gpuOf, Sheet } from './sheet.ts';
import { colourSheet, reveal } from './slim/surfaces.ts';

type Run = (job: Job) => Promise<Tile[]>;

function composers(count: number): { run: Run; close(): void } {
  const idle: Worker[] = [], queue: (() => void)[] = [], all: Worker[] = [];
  for (let i = 0; i < count; i++) try { const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }); idle.push(w); all.push(w); } catch { break; }
  const next = async () => { while (all.length && !idle.length) await new Promise<void>((r) => queue.push(r)); return idle.pop(); };
  return {
    async run(job) {
      const w = await next();
      if (!w) return compose(job);
      try {
        return await new Promise<Tile[]>((ok, no) => {
          w.onmessage = (e) => (e.data.err ? no(new Error(e.data.err)) : ok(e.data.tiles));
          w.onerror = (e) => { e.preventDefault(); all.splice(all.indexOf(w), 1); w.terminate(); compose(job).then(ok, no); };
          w.postMessage(job);
        });
      } finally { if (all.includes(w)) idle.push(w); for (const f of queue.splice(0)) f(); }
    },
    close() { for (const w of all.splice(0)) w.terminate(); },
  };
}

const CLEAR = [0, 0, 0, 0], FLAT = [128, 128, 220, 0];

function texture(w: number, h: number, srgb: boolean, aniso: number, held: boolean) {
  const t = held ? new THREE.DataTexture(flat(srgb ? CLEAR : FLAT, w, h), w, h, THREE.RGBAFormat) : bare(new THREE.DataTexture(new Uint8Array(4), w, h, THREE.RGBAFormat));
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = aniso; t.flipY = false;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

function blit(img: { data: Uint8Array; width: number }, src: Uint8Array, [x, y, w, h]: number[], pad: number, keepAlpha: boolean) {
  const dst = img.data;
  for (let j = -pad; j < h + pad; j++) {
    const row = Math.min(h - 1, Math.max(0, j)) * w * 4, o = ((y + j) * img.width + x) * 4;
    dst.set(src.subarray(row, row + w * 4), o);
    if (!keepAlpha && (j < 0 || j >= h)) for (let i = 3; i < w * 4; i += 4) dst[o + i] = 0;
    for (let i = 1; i <= pad; i++) for (let c = 0; c < 4; c++) {
      dst[o - i * 4 + c] = c === 3 && !keepAlpha ? 0 : dst[o + c];
      dst[o + (w - 1 + i) * 4 + c] = c === 3 && !keepAlpha ? 0 : dst[o + (w - 1) * 4 + c];
    }
  }
}

const hex = (c: number[]) => `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;

export class Atlas {
  readonly view: DecalAtlas;
  readonly size: [number, number];
  readonly pad: number;
  private map: THREE.DataTexture;
  private surface: THREE.DataTexture | null;
  private assets: Assets;
  private q: Preset;
  private all: Decal[];
  private wanted = new Set<Decal>();
  private busy: Promise<void> | null = null;
  private changed: () => void;
  private watch = new Watch();
  private misses = new Map<string, number>();
  private sheets: Sheet[] | null = null;

  constructor(assets: Assets, all: Decal[], size: [number, number], q: Preset, changed: () => void, r?: THREE.WebGPURenderer) {
    this.assets = assets; this.all = all; this.q = q; this.changed = changed;
    const [w, h] = (this.size = size);
    this.pad = gutter(q.atlas);
    const aniso = q.relief ? 8 : 2;
    const gpu = gpuOf(r) ? r : undefined;
    this.map = texture(w, h, true, aniso, !gpu);
    this.surface = q.relief ? texture(w / 2, h / 2, false, 4, !gpu) : null;
    if (gpu) this.sheets = [colourSheet(gpu, this.map, CLEAR, all.map(({ px: [x, y, a, b] }) => [x - this.pad, y - this.pad, a + 2 * this.pad, b + 2 * this.pad])), ...(this.surface ? [new Sheet(gpu, this.surface, FLAT)] : [])];
    this.view = { map: this.map, surface: this.surface, resolution: w };
  }

  get bytes() { return Math.round((this.size[0] * this.size[1] * 4 * (this.surface ? 1.25 : 1) * 4) / 3); }

  want(list: Iterable<Decal>): Promise<void> {
    for (const d of list) if (d.state === 'idle') this.wanted.add(d);
    if (!this.busy && this.wanted.size) this.busy = this.drain().finally(() => { this.busy = null; });
    return this.busy ?? Promise.resolve();
  }
  get pending() { return this.busy; }

  private async blob(path: string) {
    const r = await this.assets.fetch(path);
    if (!r.ok) throw new Error(`${path}: ${r.status}`);
    return r.blob();
  }

  private async drain() {
    await Promise.resolve();
    const pool = composers(Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) - 1)));
    try {
      while (this.wanted.size) {
        const jobs = new Map<string, { maps: Maps; list: Decal[] }>();
        for (const d of this.wanted) {
          const bundled = d.crop[2] < 1 || d.crop[3] < 1;
          const need = bundled ? this.size[0] * Math.sqrt(this.size[1] / this.size[0]) * 1.3 : Math.max(d.px[2], d.px[3]), s = sharpSource(d, need, sourceFor(d, need));
          if (bundled) for (const o of this.all) if (o.sources === d.sources && o.state === 'idle') this.wanted.add(o);
          const j = jobs.get(s.maps.base) ?? jobs.set(s.maps.base, { maps: s.maps, list: [] }).get(s.maps.base)!;
          if (!j.list.includes(d)) j.list.push(d);
        }
        const batch = [...this.wanted];
        for (const d of batch) d.state = 'loading';
        this.wanted.clear();
        const queue = [...jobs.values()];
        await Promise.all(Array.from({ length: 6 }, async () => { for (let j; (j = queue.shift());) await this.load(pool.run, j.maps, j.list); }));
        if (this.sheets) await reveal(batch, this.sheets);
        else {
          this.map.needsUpdate = true;
          if (this.surface) this.surface.needsUpdate = true;
        }
        this.changed();
      }
    } finally { pool.close(); }
  }

  private put(k: number, t: THREE.DataTexture, src: Uint8Array, px: number[], pad: number, keepAlpha: boolean) {
    if (!this.sheets) { blit(t.image as { data: Uint8Array; width: number }, src, px, pad, keepAlpha); return; }
    const w = px[2] + 2 * pad, h = px[3] + 2 * pad, data = new Uint8Array(w * h * 4);
    blit({ data, width: w }, src, [pad, pad, px[2], px[3]], pad, keepAlpha);
    this.sheets[k].write(px[0] - pad, px[1] - pad, data, w, h);
  }

  private async load(run: Run, maps: Maps, list: Decal[]) {
    let lost = false;
    try {
      const relief = this.q.relief && list.some((d) => d.mode !== 'multiply');
      const tiles = await this.watch.guard((async () => {
        const files: Job['files'] = { base: await this.blob(maps.base) };
        if (relief) await Promise.all((['normal', 'orm', 'rough', 'surface'] as const).map(async (k) => { if (maps[k]) files[k] = await this.blob(maps[k]!).catch(() => undefined); }));
        return run({ files, tiles: list.map((d) => ({ key: d.id, w: d.px[2], h: d.px[3], crop: d.crop, mode: d.mode, solid: d.solid, turned: d.turned, dx: d.dx, relief: this.q.relief, roughness: d.roughness, wash: washOf(d) })) });
      })(), maps.base);
      for (const t of tiles) {
        const d = list.find((o) => o.id === t.key)!;
        this.put(0, this.map, t.color, d.px, this.pad, false);
        if (this.surface && t.surface) this.put(1, this.surface, t.surface, d.px.map((v) => v / 2), this.pad / 2, true);
        d.blend = t.blend; d.color = hex(t.avg); d.state = 'ready';
      }
    } catch (e) { lost = true; console.warn('[decals]', e); }
    const gone = list.filter((d) => d.state !== 'ready');
    for (const d of gone) d.state = 'failed';
    if (!lost || !gone.length) return;
    const n = this.misses.get(maps.base) ?? 0;
    this.misses.set(maps.base, n + 1);
    after(retryDelay(n), () => { for (const d of gone) d.state = 'idle'; void this.want(gone); });
  }
}
