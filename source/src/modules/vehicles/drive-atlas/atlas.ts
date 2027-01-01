
import * as THREE from 'three';
import { linearLevels, STRIDE } from '../compiled.ts';
import { remadeBy, remakeOf, type Remake } from '../skin-pixels.ts';
import { arrange, type Layout } from './layout.ts';

const GRID = 1024, PAD = 4;
const BLOCK = 4;
const SWATCH = 8;
const FLAT = 2;
const PROBE = 16;

type RGB = [number, number, number];
type Image = ImageBitmap;

interface Tile { image: Image; spans: Span[]; lit: boolean }
interface Span { first: number; n: number; tile: Tile | null; lit: boolean }

interface Cell {
  x: number; y: number; w: number; h: number;
  colour?: RGB;
  from?: number; full?: [number, number]; cut?: [number, number];
}
interface Sheet { w: number; h: number; cells: Cell[] }

const up = (n: number) => Math.ceil(n / BLOCK) * BLOCK;
const css = (c: RGB) => `rgb(${c[0]},${c[1]},${c[2]})`;
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

function canvas(w: number, h: number) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  return cv;
}

export function flatColour(px: ArrayLike<number>): RGB | null {
  if (px.length < 4) return null;
  const lo = [255, 255, 255], hi = [0, 0, 0], sum = [0, 0, 0];
  for (let i = 0; i < px.length; i += 4) for (let c = 0; c < 3; c++) {
    const v = px[i + c];
    if (v < lo[c]) lo[c] = v;
    if (v > hi[c]) hi[c] = v;
    if (hi[c] - lo[c] > FLAT) return null;
    sum[c] += v;
  }
  const n = px.length / 4;
  return [Math.round(sum[0] / n), Math.round(sum[1] / n), Math.round(sum[2] / n)];
}

class Reader {
  private cv = canvas(PROBE, PROBE);
  private g = this.cv.getContext('2d', { willReadFrequently: true });
  private read(img: Image, src: [number, number, number, number], w: number, h: number) {
    if (this.cv.width !== w || this.cv.height !== h) { this.cv.width = w; this.cv.height = h; }
    const g = this.g!;
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
    g.drawImage(img, src[0], src[1], src[2], src[3], 0, 0, w, h);
    return flatColour(g.getImageData(0, 0, w, h).data);
  }
  flat(img: Image, src: [number, number, number, number], w: number, h: number): RGB | null {
    if (!this.g) return null;
    try {
      if (w * h > PROBE * PROBE && !this.read(img, src, Math.min(w, PROBE), Math.min(h, PROBE))) return null;
      return this.read(img, src, w, h);
    } catch { return null; }
  }
  done() { this.cv.width = this.cv.height = 0; }
}

function paint(cv: HTMLCanvasElement, sheet: Sheet, images: Image[]) {
  cv.width = sheet.w; cv.height = sheet.h;
  const g = cv.getContext('2d')!;
  g.fillStyle = '#fff'; g.fillRect(0, 0, sheet.w, sheet.h);
  for (const c of sheet.cells) {
    if (c.colour) { g.fillStyle = css(c.colour); g.fillRect(c.x, c.y, c.w, c.h); continue; }
    const img = images[c.from!], [W, H] = c.full!, sx = (img.width || W) / W, sy = (img.height || H) / H;
    const ox = c.cut![0] - PAD, oy = c.cut![1] - PAD;
    const x0 = Math.max(0, ox), y0 = Math.max(0, oy), x1 = Math.min(W, ox + c.w), y1 = Math.min(H, oy + c.h);
    const dx = c.x + x0 - ox, dy = c.y + y0 - oy, dw = x1 - x0, dh = y1 - y0;
    g.drawImage(img, x0 * sx, y0 * sy, dw * sx, dh * sy, dx, dy, dw, dh);
    const l = dx - c.x, r = c.x + c.w - dx - dw, t = dy - c.y, b = c.y + c.h - dy - dh;
    const cols = [[x0, dw, dx, dw]], rows = [[y0, dh, dy, dh]];
    if (l) cols.push([x0, 1, c.x, l]);
    if (r) cols.push([x1 - 1, 1, dx + dw, r]);
    if (t) rows.push([y0, 1, c.y, t]);
    if (b) rows.push([y1 - 1, 1, dy + dh, b]);
    for (let i = 0; i < rows.length; i++) for (let j = i ? 0 : 1; j < cols.length; j++) {
      const [u, uw, X, XW] = cols[j], [v, vh, Y, YH] = rows[i];
      g.drawImage(img, u * sx, v * sy, uw * sx, vh * sy, X, Y, XW, YH);
    }
  }
  return cv;
}

const again = (sheet: Sheet, sources: Remake[]): Remake => async () => {
  const got = await Promise.allSettled(sources.map(async (f) => (await f()) as Image));
  const images = got.flatMap((g) => (g.status === 'fulfilled' ? [g.value] : []));
  try {
    for (const g of got) if (g.status === 'rejected') throw g.reason;
    return paint(canvas(sheet.w, sheet.h), sheet, images);
  } finally { for (const img of images) img.close(); }
};

function grid(cells: Cell[], per: number): Layout {
  const n = GRID / per;
  return { w: GRID, h: GRID, at: cells.map((_, i) => ({ x: (i % per) * n, y: Math.floor(i / per) * n })) };
}

interface Plan { cell: Cell | null; flat: RGB | null }

export class MidAtlas {
  readonly tex: THREE.CanvasTexture;
  readonly tiles = new Map<THREE.Texture, Tile>();
  private cv = canvas(1, 1);
  private spans: Span[] = [];
  private per: number;

  constructor(maps: Iterable<THREE.Texture>) {
    const byImage = new Map<unknown, Tile>();
    for (const t of maps) {
      let tile = byImage.get(t.image);
      if (!tile) byImage.set(t.image, (tile = { image: t.image as Image, spans: [], lit: false }));
      this.tiles.set(t, tile);
    }
    this.per = this.tiles.size > 3 ? 4 : 2;
    this.tex = new THREE.CanvasTexture(this.cv);
    this.tex.flipY = false; this.tex.colorSpace = THREE.SRGBColorSpace;
  }

  add(tile: Tile | null | undefined, first: number, n: number, lit: boolean) {
    const s: Span = { first, n, tile: tile ?? null, lit };
    this.spans.push(s);
    if (tile) { tile.spans.push(s); tile.lit ||= lit; }
  }

  build(buf: Float32Array | undefined) {
    if (!buf) return;
    const most = GRID / this.per - 2 * PAD, reader = new Reader();
    const white: Cell = { x: 0, y: 0, w: SWATCH, h: SWATCH, colour: [255, 255, 255] };
    const cells = [white], images: Image[] = [], plans = new Map<Tile, Plan>();
    for (const tile of new Set(this.tiles.values())) {
      if (!tile.spans.length) continue;
      const b = [Infinity, Infinity, -Infinity, -Infinity];
      for (const s of tile.spans) for (let i = 0, o = s.first; i < s.n; i++, o += STRIDE) {
        const u = clamp01(buf[o + 13]), v = clamp01(buf[o + 14]);
        if (u < b[0]) b[0] = u; if (v < b[1]) b[1] = v; if (u > b[2]) b[2] = u; if (v > b[3]) b[3] = v;
      }
      if (!(b[0] <= b[2])) continue;
      const iw = tile.image.width || most, ih = tile.image.height || most;
      const W = Math.min(iw, most), H = Math.min(ih, most);
      const x0 = Math.min(W - 1, Math.floor(b[0] * W)), y0 = Math.min(H - 1, Math.floor(b[1] * H));
      const x1 = Math.max(x0 + 1, Math.ceil(b[2] * W)), y1 = Math.max(y0 + 1, Math.ceil(b[3] * H));
      const fx = Math.max(0, x0 - 1), fy = Math.max(0, y0 - 1), fw = Math.min(W, x1 + 1) - fx, fh = Math.min(H, y1 + 1) - fy;
      const flat = reader.flat(tile.image, [(fx * iw) / W, (fy * ih) / H, (fw * iw) / W, (fh * ih) / H], fw, fh);
      let cell: Cell | null = null;
      if (flat) { if (tile.lit) cell = { x: 0, y: 0, w: SWATCH, h: SWATCH, colour: flat }; }
      else cell = { x: 0, y: 0, w: up(x1 - x0 + 2 * PAD), h: up(y1 - y0 + 2 * PAD), from: images.push(tile.image) - 1, full: [W, H], cut: [x0, y0] };
      if (cell) cells.push(cell);
      plans.set(tile, { cell, flat });
    }
    reader.done();

    let L = arrange(cells);
    if (L.w * L.h > GRID * GRID) L = grid(cells, this.per);
    cells.forEach((c, i) => { c.x = L.at[i].x; c.y = L.at[i].y; });
    const sheet: Sheet = { w: L.w, h: L.h, cells };
    paint(this.cv, sheet, images);
    this.tex.needsUpdate = true;
    const sources = images.map(remakeOf);
    if (sources.every((f) => f)) remadeBy(this.cv, again(sheet, sources as Remake[]));

    const lin = linearLevels();
    for (const s of this.spans) {
      const p = s.tile ? plans.get(s.tile) : undefined, end = s.first + s.n * STRIDE;
      const fold = p?.flat && !s.lit ? p.flat : null, c = (fold ? null : p?.cell) ?? white;
      let u = (c.x + c.w / 2) / sheet.w, v = (c.y + c.h / 2) / sheet.h, su = 0, sv = 0;
      if (c.full && c.cut) {
        u = (c.x + PAD - c.cut[0]) / sheet.w; v = (c.y + PAD - c.cut[1]) / sheet.h;
        su = c.full[0] / sheet.w; sv = c.full[1] / sheet.h;
      }
      for (let o = s.first; o < end; o += STRIDE) {
        buf[o + 13] = u + clamp01(buf[o + 13]) * su; buf[o + 14] = v + clamp01(buf[o + 14]) * sv;
        if (fold) { buf[o + 6] *= lin[fold[0]]; buf[o + 7] *= lin[fold[1]]; buf[o + 8] *= lin[fold[2]]; }
      }
    }
    this.spans = []; this.tiles.clear();
  }
}
