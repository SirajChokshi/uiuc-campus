import * as THREE from 'three/webgpu';
import { awake } from '../../../core/hillclimb/mem/spare-idle.ts';
import { keepOnGpu, writesDirect, type PutTexels } from './direct.ts';
import { GUTTER, meanOf, pad, pixelsIn, type Fill, type Filled } from './fill.ts';
import { fillLater } from './frame.ts';
import { keepAsBlocks, type Blocks } from '../hillclimb/mem-fronts.ts';

export interface Cell { layer: number; x: number; y: number; w: number; h: number }

const LEAST = 64;
export { GUTTER };

export class Cells {
  readonly size: number;
  private free = new Map<number, Cell[]>();
  constructor(size: number, layers: number) {
    this.size = size;
    for (let i = layers - 1; i >= 0; i--) this.put({ layer: i, x: 0, y: 0, w: size, h: size });
  }
  private list(w: number, h: number) { const k = w * 65536 + h; let l = this.free.get(k); if (!l) this.free.set(k, (l = [])); return l; }
  private put(c: Cell) { this.list(c.w, c.h).push(c); }

  take(w: number, h: number): Cell | undefined {
    let best: Cell[] | undefined;
    for (const l of this.free.values()) { const c = l[0]; if (c && c.w >= w && c.h >= h && (!best || c.w * c.h < best[0].w * best[0].h)) best = l; }
    const c = best?.pop();
    if (!c) return;
    while (c.w > w) { c.w /= 2; this.put({ ...c, x: c.x + c.w }); }
    while (c.h > h) { c.h /= 2; this.put({ ...c, y: c.y + c.h }); }
    return c;
  }

  copy(layers = 0) { const c = new Cells(this.size, layers); for (const [k, l] of this.free) c.free.set(k, l.map((q) => ({ ...q }))); return c; }

  give(cell: Cell) {
    let c = { ...cell };
    for (;;) {
      const l = this.list(c.w, c.h), find = (x: number, y: number) => l.findIndex((q) => q.layer === c.layer && q.x === x && q.y === y);
      const down = c.h < this.size ? find(c.x, c.y ^ c.h) : -1, across = down < 0 && c.w < this.size ? find(c.x ^ c.w, c.y) : -1;
      if (down >= 0) { l.splice(down, 1); c = { ...c, y: c.y & ~c.h, h: c.h * 2 }; }
      else if (across >= 0) { l.splice(across, 1); c = { ...c, x: c.x & ~c.w, w: c.w * 2 }; }
      else { this.put(c); return; }
    }
  }
}

const pow2 = (v: number) => 2 ** Math.round(Math.log2(Math.max(1, v)));
export function cellFor(w: number, h: number, cap: number, most: number): [number, number] {
  const k = Math.min(1, cap / Math.sqrt(w * h), most / Math.max(w, h));
  let W = Math.min(most, Math.max(LEAST, pow2(w * k))), H = Math.min(most, Math.max(LEAST, pow2(h * k)));
  while (W * H > cap * cap && Math.max(W, H) > LEAST) { if (W >= H) W /= 2; else H /= 2; }
  return [W, H];
}

export interface Held { key: string; cell: Cell; users: number;   mean: number;   ready?: Promise<void> }
export interface Claim { fits(gone: Iterable<Held>): boolean }

type Img = CanvasImageSource & { width: number; height: number };

export class Pages {
  readonly tex: THREE.DataArrayTexture;
  readonly size: number;
  private cells: Cells;
  private held = new Map<string, Held>();
  private total: number;
  private taken = 0;
  private ctx: OffscreenCanvasRenderingContext2D;
  private put?: PutTexels;

  constructor(size: number, layers: number, r?: THREE.WebGPURenderer, filtering = 4) {
    this.size = size; this.total = size * size * layers;
    this.cells = new Cells(size, layers);
    this.white = this.cells.take(LEAST, LEAST)!;
    const anisotropy = Math.max(1, Math.min(filtering, r?.getMaxAnisotropy?.() || 16));
    const make = (data: Uint8Array) => Object.assign(new THREE.DataArrayTexture(data, size, size, layers), { name: 'signage.pages', generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping, anisotropy }) as THREE.DataArrayTexture;
    const bare = writesDirect(r) ? make(new Uint8Array(0)) : undefined;
    if (bare && (this.blocks = keepAsBlocks(r!, bare, this.white, () => new Cells(size, 1)))) { this.tex = bare; this.put = this.blocks.put; }
    else if (bare && (this.put = keepOnGpu(r!, bare))) {
      this.tex = bare!;
      this.put(new Uint32Array(size * LEAST).fill(0xffffffff), { layer: 0, x: 0, y: 0, w: size, h: LEAST });
    } else {
      const t = (this.tex = make(new Uint8Array(size * size * 4 * layers)));
      (t.image.data as Uint8Array).fill(255, 0, size * LEAST * 4);
      t.needsUpdate = true;
      r?.initTexture(t);
    }
    this.ctx = new OffscreenCanvas(size, size).getContext('2d', { willReadFrequently: true })!;
    this.ctx.imageSmoothingQuality = 'high';
  }
  readonly white: Cell;
  blocks?: Blocks;

  hold(t: THREE.Texture, cap: number, waits?: Promise<void>[]): Held | undefined {
    const img = t.image as Img, [W, H] = cellFor(img.width, img.height, cap, this.size), key = `${t.source.uuid}|${W}|${H}`;
    const had = this.held.get(key);
    if (had) { had.users++; if (had.ready) waits?.push(had.ready); return had; }
    let cell = this.cells.take(W, H);
    for (let w = W, h = H; !cell && w * h > LEAST * LEAST; ) { if (w >= h) w /= 2; else h /= 2; cell = this.cells.take(w, h); }
    if (!cell || cell.w * cell.h < W * H) this.cut++;
    if (!cell) return;
    const S = this.size, put = this.put, c = cell, job: Fill = { w: c.w, h: c.h, wrapS: t.wrapS === THREE.RepeatWrapping, wrapT: t.wrapT === THREE.RepeatWrapping };
    const e: Held = { key, cell, users: 1, mean: 0 };
    const write = (got: Filled) => { e.mean = got.mean; if (e.users > 0) put!(got.px, c); };
    if (put) {
      const here = (): Filled => { const px = pixelsIn(awake(this.ctx, 'high'), img, job); return { px: pad(px, job, new Uint32Array(c.w * c.h)), mean: meanOf(px) }; };
      const later = waits && fillLater(img, job, S, here);
      if (later) {
        waits!.push((e.ready = later.then((got) => {
          e.ready = undefined;
          if (got) write(got); else if (e.users > 0) write(here());
        })));
      } else write(here());
    } else {
      const out = this.tex.image.data as Uint8Array, px = pixelsIn(awake(this.ctx, 'high'), img, job);
      e.mean = meanOf(px);
      pad(px, job, new Uint32Array(out.buffer, c.layer * S * S * 4, S * S), c.y * S + c.x, S);
      this.tex.addLayerUpdate(c.layer); this.tex.needsUpdate = true;
    }
    this.held.set(key, e); this.taken += c.w * c.h;
    return e;
  }

  cut = 0;
  get spare() { return (this.total - this.taken) / (LEAST * LEAST) - 1; }
  has(t: THREE.Texture, cap: number) {
    const img = t.image as Img, [W, H] = cellFor(img.width, img.height, cap, this.size);
    return this.held.has(`${t.source.uuid}|${W}|${H}`);
  }

  get used() { return this.taken / this.total; }

  claim(list: [THREE.Texture, number][]): Claim {
    const want = new Map<string, [number, number]>();
    for (const [t, cap] of list) {
      const img = t.image as Img, [W, H] = cellFor(img.width, img.height, cap, this.size);
      want.set(`${t.source.uuid}|${W}|${H}`, [W, H]);
    }
    const fresh = [...want].filter(([k]) => !this.held.has(k)).map(([, s]) => s);
    const place = (c: Cells, l: [number, number][]) => l.every(([w, h]) => c.take(w, h));
    return { fits: (gone) => {
      if (!fresh.length) return true;
      const c = this.cells.copy(), left = new Map<Held, number>(), need = fresh.slice();
      for (const e of gone) left.set(e, (left.get(e) ?? e.users) - 1);
      for (const [e, n] of left) if (n <= 0) { c.give(e.cell); const s = want.get(e.key); if (s) need.push(s); }
      return place(c, need);
    } };
  }

  release(e: Held) {
    if (--e.users > 0) return;
    this.held.delete(e.key); this.cells.give(e.cell); this.taken -= e.cell.w * e.cell.h;
  }
}
