
import * as THREE from 'three/webgpu';
import { packSheet, sheetRenderer, type Reading, type Sheet, type SheetOpts } from './tlabel.ts';

type Any = any;

export function flipped(px: Uint8Array | Uint8ClampedArray, w: number, h: number) {
  const src = new Uint32Array(px.buffer, px.byteOffset, w * h), out = new Uint32Array(w * h);
  for (let y = 0; y < h; y++) out.set(src.subarray(y * w, y * w + w), (h - 1 - y) * w);
  return new Uint8Array(out.buffer);
}

export class PaintedSheet {
  readonly texture: THREE.DataTexture;
  private r: Any; private sheet: Sheet; private w: number; private h: number; private white: boolean;
  private g: CanvasRenderingContext2D | null = null;
  private queued = false;

  static make(w: number, h: number, anisotropy: number, o: SheetOpts, white = false): PaintedSheet | null {
    const r = sheetRenderer();
    if (!r || typeof document === 'undefined') return null;
    const t = new THREE.DataTexture(null, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
    t.name = o.name; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = anisotropy;
    t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
    t.source.dataReady = false; t.userData.shared = true; t.needsUpdate = true;
    const sheet = packSheet(t, { ...o, clear: !white });
    return sheet && new PaintedSheet(r, t, sheet, w, h, white);
  }

  private constructor(r: Any, t: THREE.DataTexture, sheet: Sheet, w: number, h: number, white: boolean) {
    this.r = r; this.texture = t; this.sheet = sheet; this.w = w; this.h = h; this.white = white;
    this.fill();
    sheet.start();
  }

  private plain(px: Uint8Array, x: number, y: number, w: number, h: number) {
    this.r.initTexture(this.texture);
    const be = this.r.backend, texture = be.get(this.texture).texture;
    if (texture) be.device.queue.writeTexture({ texture, mipLevel: 0, origin: [x, y, 0] }, px, { bytesPerRow: w * 4, rowsPerImage: h }, [w, h, 1]);
  }

  private fill() {
    if (!this.white) { this.r.initTexture(this.texture); return; }
    const rows = Math.min(64, this.h), band = new Uint8Array(this.w * rows * 4).fill(255);
    for (let y = 0; y < this.h; y += rows) this.plain(band, 0, y, this.w, rows);
  }

  scratch(w: number, h: number): CanvasRenderingContext2D {
    if (!this.g) {
      const c = document.createElement('canvas');
      c.width = Math.max(w, 256); c.height = Math.max(h, 128);
      this.g = c.getContext('2d', { willReadFrequently: true })!;
    } else if (this.g.canvas.width < w || this.g.canvas.height < h) {
      this.g.canvas.width = Math.max(this.g.canvas.width, w); this.g.canvas.height = Math.max(this.g.canvas.height, h);
    }
    const g = this.g;
    g.reset();
    if (this.white) { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = '#000'; }
    return g;
  }

  take(x: number, y: number, w: number, h: number, how?: Reading) { this.put(this.g!.getImageData(0, 0, w, h), x, y, how); }

  put(img: { data: Uint8Array | Uint8ClampedArray; width: number; height: number }, x: number, y: number, how?: Reading) {
    const { width: w, height: h } = img;
    if (w <= 0 || h <= 0 || x < 0 || y < 0 || x + w > this.w || y + h > this.h) return;
    const px = flipped(img.data, w, h), Y = this.h - y - h;
    if (!this.sheet.write(x, Y, w, h, px, how)) this.plain(px, x, Y, w, h);
    if (!this.queued) { this.queued = true; queueMicrotask(() => { this.queued = false; this.sheet.flush(); }); }
  }
}
