import { clearCanvas, whenIdle } from './hillclimb/mem/spare-idle.ts';
import * as THREE from 'three/webgpu';
import { packSheet, type Reading, type Sheet } from './hillclimb/mem/tlabel.ts';

export type AtlasPaint = (g: CanvasRenderingContext2D, width: number, height: number) => void;
type Pixels = Uint8Array | Uint8ClampedArray;

export interface AtlasOpts {
  width?: number;
  height?: number;
  anisotropy?: number;
  colorSpace?: THREE.ColorSpace;
  mipmaps?: boolean;
  gutter?: number;
  bleed?: boolean;
  name?: string;
  pack?: Reading | ((key: string) => Reading);
}

export interface AtlasSlot {
  readonly key: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  uv(inset?: number): [number, number, number, number];
}


interface GpuTexture { texture?: object }
interface GlTexture { textureGPU?: WebGLTexture | null; glTextureType?: number; glFormat?: number; glType?: number }
interface Backend {
  isWebGPUBackend?: boolean;
  isWebGLBackend?: boolean;
  get(t: THREE.Texture): GpuTexture & GlTexture;
  device?: { queue: { writeTexture(dst: object, data: Pixels, layout: object, size: object): void } };
  gl?: WebGL2RenderingContext;
  state?: { bindTexture(type: number, t: WebGLTexture): void; unbindTexture(): void; pixelStorei(name: number, v: number | boolean): void };
}
const backendOf = (r: THREE.WebGPURenderer | null | undefined) => {
  const b = r?.backend as unknown as Backend | undefined;
  return b && ((b.isWebGPUBackend && b.device) || (b.isWebGLBackend && b.gl && b.state)) ? b : null;
};

export function writeTexels(renderer: THREE.WebGPURenderer, texture: THREE.Texture, pixels: Pixels, x: number, y: number, width: number, height: number, level = 0): boolean {
  const b = backendOf(renderer);
  if (!b) return false;
  if (!width || !height) return true;
  renderer.initTexture(texture);
  const d = b.get(texture);
  if (b.isWebGPUBackend) {
    if (!d.texture) return false;
    b.device!.queue.writeTexture({ texture: d.texture, mipLevel: level, origin: { x, y, z: 0 } }, pixels, { offset: 0, bytesPerRow: width * 4, rowsPerImage: height }, { width, height, depthOrArrayLayers: 1 });
    return true;
  }
  const gl = b.gl!, s = b.state!;
  if (!d.textureGPU) return false;
  s.bindTexture(d.glTextureType!, d.textureGPU);
  s.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  s.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  s.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  s.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
  s.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0);
  s.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
  gl.texSubImage2D(gl.TEXTURE_2D, level, x, y, width, height, d.glFormat!, d.glType!, pixels);
  s.unbindTexture();
  return true;
}


const OWN = 4, GRID = 1 << OWN;

const LIN = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const ENC = Uint8Array.from({ length: 4097 }, (_, i) => { const v = i / 4096; return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)); });

function halve(src: Uint8Array, w: number, h: number, srgb: boolean) {
  const W = Math.max(1, w >> 1), H = Math.max(1, h >> 1), out = new Uint8Array(W * H * 4), dx = w > 1 ? 4 : 0, dy = h > 1 ? w * 4 : 0;
  let o = 0;
  for (let y = 0; y < H; y++) for (let x = 0, i = y * 8 * w; x < W; x++, i += 8, o += 4) {
    const j = i + dx, k = i + dy, l = k + dx;
    if (srgb) for (let c = 0; c < 3; c++) out[o + c] = ENC[Math.round((LIN[src[i + c]] + LIN[src[j + c]] + LIN[src[k + c]] + LIN[src[l + c]]) * 1024)];
    else for (let c = 0; c < 3; c++) out[o + c] = (src[i + c] + src[j + c] + src[k + c] + src[l + c] + 2) >> 2;
    out[o + 3] = (src[i + 3] + src[j + 3] + src[k + 3] + src[l + 3] + 2) >> 2;
  }
  return out;
}


interface Shelf { y: number; h: number; cells: Cell[] }
class Cell implements AtlasSlot {
  readonly key: string; readonly x: number; readonly y: number; readonly width: number; readonly height: number;
  readonly cx: number; readonly cy: number; readonly cw: number; readonly ch: number;
  readonly shelf: Shelf;
  private W: number; private H: number;
  paint: AtlasPaint; refs = 0; freed = 0;
  constructor(key: string, shelf: Shelf, cx: number, cw: number, ch: number, w: number, h: number, gutter: number, W: number, H: number, paint: AtlasPaint) {
    this.key = key; this.shelf = shelf; this.cx = cx; this.cy = shelf.y; this.cw = cw; this.ch = ch;
    this.x = cx + gutter; this.y = shelf.y + gutter; this.width = w; this.height = h; this.W = W; this.H = H; this.paint = paint;
  }
  uv(inset = 0): [number, number, number, number] {
    return [(this.x + inset) / this.W, 1 - (this.y + this.height - inset) / this.H, (this.x + this.width - inset) / this.W, 1 - (this.y + inset) / this.H];
  }
}

const up = (n: number) => Math.ceil(n / GRID) * GRID;

export class CanvasAtlas {
  readonly texture: THREE.DataTexture;
  readonly width: number;
  readonly height: number;
  readonly stats = { uploads: 0, texels: 0, largest: 0, evicted: 0 };

  private renderer: THREE.WebGPURenderer | null;
  private srgb: boolean; private mips: boolean; private gutter: number; private bleed: boolean;
  private cells = new Map<string, Cell>();
  private shelves: Shelf[] = [];
  private owed = new Set<Cell>();
  private tail: Uint8Array | null = null;
  private copy: Uint8Array | null = null;
  private canvas: HTMLCanvasElement | OffscreenCanvas | null = null;
  private g: CanvasRenderingContext2D | null = null;
  private clock = 0;
  private used = whenIdle(() => { clearCanvas(this.canvas); this.canvas = this.g = null; });
  private queued = false;
  private live = false;
  private gone = false;
  private sheet: Sheet | null = null;
  private reads: (key: string) => Reading = () => ({});
  private onLost = () => {
    if (this.gone) return;
    this.live = false;
    for (const c of this.cells.values()) this.owe(c);
  };

  constructor(renderer: THREE.WebGPURenderer | null | undefined, o: AtlasOpts = {}) {
    const W = (this.width = up(o.width ?? 2048)), H = (this.height = up(o.height ?? W));
    this.renderer = backendOf(renderer) ? renderer! : null;
    this.mips = o.mipmaps ?? true; this.gutter = Math.max(0, Math.round(o.gutter ?? 0)); this.bleed = o.bleed ?? true;
    if (!this.renderer) this.copy = new Uint8Array(W * H * 4);
    else if (this.mips) this.tail = new Uint8Array((W >> OWN) * (H >> OWN) * 4);
    const t = (this.texture = new THREE.DataTexture(this.copy, W, H, THREE.RGBAFormat, THREE.UnsignedByteType));
    t.name = o.name ?? 'canvas-atlas';
    t.colorSpace = o.colorSpace ?? THREE.SRGBColorSpace;
    this.srgb = t.colorSpace === THREE.SRGBColorSpace;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = this.mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
    t.generateMipmaps = this.mips;
    t.anisotropy = o.anisotropy ?? 4;
    t.userData.shared = true;
    if (this.renderer) { t.source.dataReady = false; t.mipmapsAutoUpdate = false; t.addEventListener('dispose', this.onLost); }
    else t.needsUpdate = true;
    const p = o.pack;
    if (p && this.tail && backendOf(renderer)?.isWebGPUBackend) {
      this.sheet = packSheet(t, { ...(typeof p === 'function' ? {} : p), name: t.name, ownMips: true, clear: true, restored: () => { for (const c of this.cells.values()) this.owe(c); } });
      this.reads = typeof p === 'function' ? p : () => p;
    }
  }

  get bytes() { return this.live ? Math.round(this.width * this.height * 4 * (this.mips ? 4 / 3 : 1)) : 0; }
  get fill() { let a = 0; for (const c of this.cells.values()) a += c.cw * c.ch; return a / (this.width * this.height); }
  get context() { return this.scratch(1, 1); }

  has(key: string) { return this.cells.has(key); }

  acquire(key: string, width: number, height: number, paint: AtlasPaint): AtlasSlot | null {
    if (this.gone) return null;
    let c = this.cells.get(key) ?? null;
    if (!c) {
      const w = Math.max(1, Math.round(width)), h = Math.max(1, Math.round(height)), cw = up(w + 2 * this.gutter), ch = up(h + 2 * this.gutter);
      if (cw > this.width || ch > this.height) return null;
      let at = this.place(cw, ch);
      if (!at) {
        const idle = [...this.cells.values()].filter((q) => !q.refs).sort((a, b) => (b.shelf.h === ch ? 1 : 0) - (a.shelf.h === ch ? 1 : 0) || a.freed - b.freed);
        for (const q of idle) { this.evict(q); if ((at = this.place(cw, ch))) break; }
      }
      if (!at) return null;
      c = new Cell(key, at.shelf, at.x, cw, ch, w, h, this.gutter, this.width, this.height, paint);
      at.shelf.cells.splice(at.i, 0, c);
      this.cells.set(key, c);
      this.owe(c);
    }
    c.refs++;
    return c;
  }

  release(slot: AtlasSlot) {
    const c = slot as Cell;
    if (c.refs > 0 && --c.refs === 0) c.freed = ++this.clock;
  }

  repaint(slot: AtlasSlot, paint?: AtlasPaint) {
    const c = slot as Cell;
    if (this.cells.get(c.key) !== c) return;
    if (paint) c.paint = paint;
    this.owe(c);
  }

  flush() {
    this.queued = false;
    if (this.gone || !this.owed.size) return;
    const r = this.renderer, t = this.texture;
    if (r && !this.live) { t.needsUpdate = true; r.initTexture(t); this.live = true; }
    for (const c of this.owed) this.write(c);
    this.owed.clear();
    if (this.sheet?.packed) { this.sheet.flush(); return; }
    if (!r) { t.needsUpdate = true; return; }
    if (this.tail) {
      let d = this.tail, w = this.width >> OWN, h = this.height >> OWN;
      for (let l = OWN + 1; w > 1 || h > 1; l++) {
        d = halve(d, w, h, this.srgb); w = Math.max(1, w >> 1); h = Math.max(1, h >> 1);
        writeTexels(r, t, d, 0, 0, w, h, l);
      }
    }
  }

  dispose() {
    this.gone = true;
    this.sheet?.dispose();
    this.texture.dispose();
    this.cells.clear(); this.owed.clear(); this.shelves = [];
    this.live = false; this.tail = this.copy = this.canvas = this.g = null;
  }

  private owe(c: Cell) {
    this.owed.add(c);
    if (!this.queued) { this.queued = true; queueMicrotask(() => this.flush()); }
  }

  private gap(s: Shelf, cw: number) {
    let x = 0;
    for (let i = 0; i <= s.cells.length; i++) {
      const c = s.cells[i], end = c ? c.cx : this.width;
      if (end - x >= cw) return { shelf: s, x, i };
      if (c) x = c.cx + c.cw;
    }
    return null;
  }

  private place(cw: number, ch: number) {
    let loose: ReturnType<CanvasAtlas['gap']> = null;
    for (const s of this.shelves) {
      if (s.h < ch) continue;
      const at = this.gap(s, cw);
      if (!at) continue;
      if (s.h <= ch * 1.25) return at;
      if (!loose || s.h < loose.shelf.h) loose = at;
    }
    let y = 0;
    for (let i = 0; i <= this.shelves.length; i++) {
      const next = this.shelves[i];
      if ((next ? next.y : this.height) - y >= ch) {
        const shelf: Shelf = { y, h: ch, cells: [] };
        this.shelves.splice(i, 0, shelf);
        return { shelf, x: 0, i: 0 };
      }
      if (next) y = next.y + next.h;
    }
    return loose;
  }

  private evict(c: Cell) {
    const s = c.shelf;
    this.cells.delete(c.key); this.owed.delete(c); this.stats.evicted++;
    s.cells.splice(s.cells.indexOf(c), 1);
    if (!s.cells.length) this.shelves.splice(this.shelves.indexOf(s), 1);
  }

  private scratch(w: number, h: number) {
    this.used();
    if (!this.canvas) {
      this.canvas = typeof document !== 'undefined' ? document.createElement('canvas') : new OffscreenCanvas(256, 128);
      this.canvas.width = Math.max(512, w); this.canvas.height = Math.max(256, h);
      this.g = this.canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
    } else if (this.canvas.width < w || this.canvas.height < h) {
      this.canvas.width = Math.max(this.canvas.width, w); this.canvas.height = Math.max(this.canvas.height, h);
    }
    return this.g!;
  }

  private write(c: Cell) {
    const { width: w, height: h, cw, ch } = c, G = this.gutter, g = this.scratch(w, h);
    g.reset();
    g.beginPath(); g.rect(0, 0, w, h); g.clip();
    c.paint(g, w, h);
    const raw = g.getImageData(0, 0, w, h).data, src = new Uint32Array(raw.buffer, raw.byteOffset, w * h);
    const cell = new Uint32Array(cw * ch);
    for (let r = 0; r < ch; r++) {
      let sy = r - G;
      const to = (ch - 1 - r) * cw;
      if (!this.bleed && (sy < 0 || sy >= h)) continue;
      sy = sy < 0 ? 0 : sy >= h ? h - 1 : sy;
      const row = src.subarray(sy * w, sy * w + w);
      cell.set(row, to + G);
      if (this.bleed) { cell.fill(row[0], to, to + G); cell.fill(row[w - 1], to + G + w, to + cw); }
    }
    let d: Uint8Array = new Uint8Array(cell.buffer);
    const x0 = c.cx, y0 = this.height - c.cy - ch;
    this.stats.uploads++; this.stats.texels += cw * ch; this.stats.largest = Math.max(this.stats.largest, cw * ch);
    const blit = (dst: Uint8Array, W: number, x: number, y: number, bw: number, bh: number) => {
      for (let r = 0; r < bh; r++) dst.set(d.subarray(r * bw * 4, (r + 1) * bw * 4), ((y + r) * W + x) * 4);
    };
    if (this.copy) { blit(this.copy, this.width, x0, y0, cw, ch); return; }
    if (this.sheet?.write(x0, y0, cw, ch, d, this.reads(c.key))) return;
    let bw = cw, bh = ch;
    writeTexels(this.renderer!, this.texture, d, x0, y0, bw, bh, 0);
    if (!this.tail) return;
    for (let l = 1; l <= OWN; l++) {
      d = halve(d, bw, bh, this.srgb); bw >>= 1; bh >>= 1;
      writeTexels(this.renderer!, this.texture, d, x0 >> l, y0 >> l, bw, bh, l);
    }
    blit(this.tail, this.width >> OWN, x0 >> OWN, y0 >> OWN, bw, bh);
  }
}
