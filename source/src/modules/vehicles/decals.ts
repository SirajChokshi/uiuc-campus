import * as THREE from 'three';
import { PaintedSheet } from '../../core/hillclimb/mem/tlabel-canvas.ts';
import { READABLE } from '../../core/hillclimb/load/stall-canvas.ts';
import { WHITE_UV, type UVRect } from './mesh.ts';

const SIZE = 2048;
type Draw = (g: CanvasRenderingContext2D, w: number, h: number) => void;

let canvas: HTMLCanvasElement | null = null, tex: THREE.Texture | null = null;
let sheet: PaintedSheet | null | undefined;
const gpuSheet = () => (sheet !== undefined ? sheet : (sheet = PaintedSheet.make(SIZE, SIZE, 8, { name: 'vehicles.decals', mask: 7, gain: 1.9 }, true)));
let cx = 16, cy = 0, rowH = 0;
const rects = new Map<string, UVRect>();
const drawable = typeof document !== 'undefined' || typeof OffscreenCanvas !== 'undefined';

export interface Layout { cx: number; cy: number; rowH: number; rects: [string, UVRect][] }
export interface Drawn extends Layout { tiles: { x: number; y: number; pixels: ImageData }[] }
let fresh: [number, number, number, number][] = [];

export const layout = (): Layout => ({ cx, cy, rowH, rects: [...rects] });
export function resume(l: Layout) {
  ({ cx, cy, rowH } = l);
  rects.clear(); for (const [k, r] of l.rects) rects.set(k, r);
  fresh = [];
}
export const drawn = (): Drawn => ({ ...layout(), tiles: fresh.map(([x, y, w, h]) => ({ x, y, pixels: ctx2d().getImageData(x, y, w, h) })) });
export function adopt(d: Drawn) {
  resume(d);
  const s = gpuSheet();
  if (s) { for (const t of d.tiles) s.put(t.pixels, t.x, t.y); return; }
  for (const t of d.tiles) ctx2d().putImageData(t.pixels, t.x, t.y);
  if (tex && d.tiles.length) tex.needsUpdate = true;
}

function ctx2d() {
  if (!canvas) {
    canvas = typeof document === 'undefined' ? (new OffscreenCanvas(SIZE, SIZE) as unknown as HTMLCanvasElement) : document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    const g = canvas.getContext('2d', typeof document === 'undefined' ? READABLE : undefined)!;
    g.fillStyle = '#fff'; g.fillRect(0, 0, SIZE, SIZE);
  }
  return canvas.getContext('2d')!;
}

export function decal(key: string, w: number, h: number, draw: Draw): UVRect {
  const hit = rects.get(key);
  if (hit) return hit;
  if (!drawable) return [WHITE_UV[0], WHITE_UV[1], WHITE_UV[0], WHITE_UV[1]];
  const pad = 6;
  if (cx + w + pad > SIZE) { cx = 0; cy += rowH; rowH = 0; }
  const x = cx + pad / 2, y = cy + pad / 2;
  cx += w + pad; rowH = Math.max(rowH, h + pad);
  const s = gpuSheet(), g = s ? s.scratch(w, h) : ctx2d(), X = s ? 0 : x, Y = s ? 0 : y;
  g.save(); g.beginPath(); g.rect(X, Y, w, h); g.clip(); g.translate(X, Y);
  draw(g, w, h);
  g.restore();
  if (s) s.take(x, y, w, h); else if (tex) tex.needsUpdate = true;
  const r: UVRect = [(x + 1) / SIZE, 1 - (y + h - 1) / SIZE, (x + w - 1) / SIZE, 1 - (y + 1) / SIZE];
  rects.set(key, r);
  if (typeof document === 'undefined' && cy < SIZE) fresh.push([x - pad / 2, cy, w + pad, Math.min(h + pad, SIZE - cy)]);
  return r;
}

export function atlas() {
  if (!tex && gpuSheet()) tex = sheet!.texture;
  if (!tex) {
    ctx2d();
    tex = new THREE.CanvasTexture(canvas!);
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  }
  return tex;
}

export function text(g: CanvasRenderingContext2D, s: string, x: number, y: number, px: number, color: string, o: { maxW?: number; weight?: string; italic?: boolean; align?: CanvasTextAlign; font?: string } = {}) {
  g.font = `${o.italic ? 'italic ' : ''}${o.weight ?? 'bold'} ${px}px ${o.font ?? 'Arial, Helvetica, sans-serif'}`;
  g.fillStyle = color; g.textAlign = o.align ?? 'center'; g.textBaseline = 'middle';
  const w = g.measureText(s).width, k = o.maxW && w > o.maxW ? o.maxW / w : 1;
  g.save(); g.translate(x, y); g.scale(k, 1); g.fillText(s, 0, 0); g.restore();
}

export const label = (s: string, fg: string, bg: string, w = 512, h = 96, o: Parameters<typeof text>[6] = {}) =>
  decal(`t:${s}:${fg}:${bg}:${w}:${h}`, w, h, (g) => { g.fillStyle = bg; g.fillRect(0, 0, w, h); text(g, s, w / 2, h / 2 + 2, h * 0.72, fg, { maxW: w * 0.92, ...o }); });

const MTD_SWOOSH = ['M604 255.9c-70.4 47.4-151.1 13.2-215.3-3-63.7-17.3-147-33.7-252.7 61.7 84.5-46.6 162.4-9.6 234.8 9.3 64.1 16.1 159 14 233.2-68', 'M414.5 247.8l-.1.2c104.7 34.2 205.5 22.1 195.9-53.2-24 76.2-197.8 52.6-195.8 53'];
const MTD_TEXT = 'M557.4 103.9c0-24.3-11.7-37.2-45.9-37.2h-7l-18.7 107.7H505c34.3.1 52.4-24.8 52.4-70.5M500.7 223h-81.1l36-204.8h58.8c67 0 102.4 25.5 102.4 80.5 0 73.1-35.1 124.3-116.1 124.3M431.4 67.6h-56.8L347.1 223h-57.6L317 67.6h-55.9l8.8-49.4h170.3zM183.8 119.7l-69 103.2-31.1-104.7c-2 15.8-5 35.7-8.5 55.9L66.4 223H13.2L49.5 18.2h51.3l31.9 103 68.7-103h52.4L217.4 223h-53.3l8.8-48.9c3.6-20.1 7.1-38.6 10.9-54.4';
export function mtdLogo(g: CanvasRenderingContext2D, x: number, y: number, w: number, color = '#fff') {
  g.save(); g.translate(x, y); g.scale(w / 630, w / 630);
  g.fillStyle = '#e10027'; for (const p of MTD_SWOOSH) g.fill(new Path2D(p));
  g.fillStyle = color; g.fill(new Path2D(MTD_TEXT));
  g.restore();
}

export const plate = () => decal('plate', 128, 64, (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#9fb8d8'); gr.addColorStop(0.5, '#eef0f2'); gr.addColorStop(1, '#e8e4dc');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  text(g, 'ILLINOIS', w / 2, 10, 11, '#a3202a');
  text(g, 'CU 21847', w / 2, 34, 24, '#1c2c5a', { maxW: w - 12 });
  text(g, 'Land of Lincoln', w / 2, 56, 9, '#1c2c5a', { weight: 'normal' });
});
