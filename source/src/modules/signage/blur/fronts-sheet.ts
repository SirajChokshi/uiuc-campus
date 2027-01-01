
import * as THREE from 'three/webgpu';
import { writeTexels } from '../../../core/canvas-atlas.ts';
import { packSheet, type SheetPack } from '../hillclimb/mem-tex.ts';
import type { Tile } from '../paint.ts';

const OWN = 4, GRID = 1 << OWN;
const GUTTER = 8, PIECE = 256;

export interface Cell { x: number; y: number; w: number; h: number;   iw: number; ih: number }

const up = (n: number, k: number) => Math.ceil(n / k) * k;
export const cellSize = (w: number, h: number): [number, number] => [up(w + 2 * GUTTER, 128), up(h + 2 * GUTTER, 64)];

export class Room {
  readonly w: number; readonly h: number;
  cells: Cell[] = [];
  constructor(w: number, h: number) { this.w = w; this.h = h; }
  get used() { let a = 0; for (const c of this.cells) a += c.w * c.h; return a; }

  take(iw: number, ih: number): Cell | null {
    const [w, h] = cellSize(iw, ih);
    if (w > this.w || h > this.h) return null;
    const wide = w > this.w / 4;
    const xs = new Set([0]), ys = new Set([wide ? 0 : this.h - h]);
    for (const c of this.cells) { xs.add(c.x + c.w); ys.add(wide ? c.y + c.h : c.y - h); }
    const X = [...xs].filter((x) => x + w <= this.w).sort((a, b) => a - b), Y = [...ys].filter((y) => y >= 0 && y + h <= this.h).sort((a, b) => (wide ? a - b : b - a));
    for (const y of Y) {
      const row = this.cells.filter((c) => c.y < y + h && y < c.y + c.h);
      for (const x of X) if (!row.some((c) => c.x < x + w && x < c.x + c.w)) {
        const c = { x, y, w, h, iw, ih };
        this.cells.push(c);
        return c;
      }
    }
    return null;
  }
  fits(iw: number, ih: number, gone: Cell[]) {
    const t = new Room(this.w, this.h); t.cells = this.cells.filter((c) => !gone.includes(c));
    return !!t.take(iw, ih);
  }
  free(c: Cell) { const i = this.cells.indexOf(c); if (i >= 0) this.cells.splice(i, 1); }
}

const LIN = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const ENC = Uint8Array.from({ length: 4097 }, (_, i) => { const v = i / 4096; return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)); });

export function halve(src: Uint8Array, w: number, h: number) {
  const W = w >> 1, H = h >> 1, out = new Uint8Array(W * H * 4), dy = w * 4;
  for (let y = 0, o = 0; y < H; y++) for (let x = 0, i = y * 2 * dy; x < W; x++, i += 8, o += 4) {
    const k = i + dy;
    for (let c = 0; c < 3; c++) out[o + c] = ENC[((LIN[src[i + c]] + LIN[src[i + 4 + c]] + LIN[src[k + c]] + LIN[src[k + 4 + c]]) * 1024 + 0.5) | 0];
    out[o + 3] = (src[i + 3] + src[i + 7] + src[k + 3] + src[k + 7] + 2) >> 2;
  }
  return out;
}

export class Sheet {
  readonly texture: THREE.DataTexture;
  readonly room: Room;
  lost = false;
  readonly pack: SheetPack | null;
  private r: THREE.WebGPURenderer | null;
  private tail: Uint8Array;
  private g?: CanvasRenderingContext2D;

  constructor(r: THREE.WebGPURenderer | null, w: number, h: number, aniso: number) {
    this.r = r; this.room = new Room(w, h);
    this.tail = new Uint8Array((w >> OWN) * (h >> OWN) * 4);
    const t = (this.texture = new THREE.DataTexture(null, w, h, THREE.RGBAFormat, THREE.UnsignedByteType));
    t.name = 'signage.near'; t.colorSpace = THREE.SRGBColorSpace;
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.anisotropy = aniso; t.userData.shared = true;
    if (r) {
      t.source.dataReady = false; t.mipmapsAutoUpdate = false;
      t.needsUpdate = true; r.initTexture(t);
      t.addEventListener('dispose', () => { this.lost = true; });
    }
    this.pack = packSheet(r, t, OWN, GUTTER);
  }

  uv(c: Cell): number[] {
    const W = this.room.w, H = this.room.h, x = c.x + GUTTER, y = c.y + GUTTER;
    return [(x + 1) / W, (y + c.ih - 1) / H, (x + c.iw - 1) / W, (y + 1) / H];
  }

  private put(px: Uint8Array, x: number, y: number, w: number, h: number, level: number) {
    if (this.pack?.put(px, x, y, w, h, level)) return;
    if (this.r && !writeTexels(this.r, this.texture, px, x, y, w, h, level)) throw new Error('cannot write sign texels');
  }

  *fill(c: Cell, t: Pick<Tile, 'draw' | 'bleed' | 'cut'>): Generator<void, void> {
    if (!this.g) {
      const cv = document.createElement('canvas'); cv.width = cv.height = PIECE;
      this.g = cv.getContext('2d', { willReadFrequently: true })!;
    }
    const g = this.g, TW = this.room.w >> OWN;
    this.pack?.begin(c, !!t.cut);
    for (let py = 0; py < c.h; py += PIECE) for (let px = 0; px < c.w; px += PIECE) {
      const w = Math.min(PIECE, c.w - px), h = Math.min(PIECE, c.h - py);
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalAlpha = 1;
      if (t.cut) g.clearRect(0, 0, w, h); else { g.fillStyle = t.bleed; g.fillRect(0, 0, w, h); }
      g.save();
      g.translate(GUTTER - px, GUTTER - py);
      g.beginPath(); g.rect(0, 0, c.iw, c.ih); g.clip();
      try { t.draw(g, c.iw, c.ih); } finally { g.restore(); }
      const raw = g.getImageData(0, 0, w, h).data;
      let d = new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength), bw = w, bh = h;
      const x0 = c.x + px, y0 = c.y + py;
      this.put(d, x0, y0, bw, bh, 0);
      for (let l = 1; l <= OWN; l++) { d = halve(d, bw, bh); bw >>= 1; bh >>= 1; this.put(d, x0 >> l, y0 >> l, bw, bh, l); }
      for (let r = 0; r < bh; r++) this.tail.set(d.subarray(r * bw * 4, (r + 1) * bw * 4), (((y0 >> OWN) + r) * TW + (x0 >> OWN)) * 4);
      this.pack?.piece();
      yield;
    }
    let d = this.tail, w = TW, h = this.room.h >> OWN;
    for (let l = OWN + 1; w > 1 && h > 1; l++) { d = halve(d, w, h); w >>= 1; h >>= 1; this.put(d, 0, 0, w, h, l); }
    this.pack?.end();
  }

  dispose() { this.texture.dispose(); this.room.cells = []; }
}
