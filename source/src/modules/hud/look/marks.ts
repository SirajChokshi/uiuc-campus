import type { Bounds } from '../../../core/data.ts';
import { northMark } from '../nhome/northmark.ts';

type G = CanvasRenderingContext2D;
const TAU = Math.PI * 2;
export const INK = '#080c14';
export const DISPLAY = '"GC Display", "Arial Narrow", "GC Sans", system-ui, sans-serif';

const inks = new Map<string, string>();
export function inkOn(c: string) {
  let v = inks.get(c);
  if (v) return v;
  const m = /^#([0-9a-f]{6})$/i.exec(c), n = m ? parseInt(m[1], 16) : 0;
  v = (n >> 16) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114 > 100 ? '#0c111a' : '#fff';
  if (inks.size > 200) inks.clear();
  inks.set(c, v);
  return v;
}

const circle = (g: G, x: number, y: number, r: number) => { g.beginPath(); g.arc(x, y, r, 0, TAU); };

export function body(g: G, x: number, y: number, r: number, c: string) {
  circle(g, x, y + r * 0.12, r + 1.6); g.fillStyle = 'rgba(4,7,12,.85)'; g.fill();
  circle(g, x, y, r); g.fillStyle = c; g.fill();
  if (r >= 9) { circle(g, x, y, r - 0.6); g.lineWidth = 1.2; g.strokeStyle = 'rgba(255,255,255,.35)'; g.stroke(); }
}

export function halo(g: G, x: number, y: number, r: number, c: string, a = 0.35) {
  const old = g.globalAlpha, k = g.createRadialGradient(x, y, 0, x, y, r);
  k.addColorStop(0, c.startsWith('#') ? c : '#ffffff'); k.addColorStop(1, 'rgba(0,0,0,0)');
  g.globalAlpha = old * a; g.fillStyle = k; circle(g, x, y, r); g.fill();
  g.globalAlpha = old;
}

export function pin(g: G, x: number, y: number, r: number, c: string) {
  const cy = y - r * 1.55;
  g.beginPath(); g.ellipse(x, y, r * 0.8, r * 0.32, 0, 0, TAU); g.fillStyle = 'rgba(0,0,0,.45)'; g.fill();
  g.beginPath(); g.moveTo(x, y); g.arc(x, cy, r, Math.PI * 0.78, Math.PI * 2.22); g.closePath();
  g.lineJoin = 'round'; g.lineWidth = 3.5; g.strokeStyle = INK; g.stroke();
  g.fillStyle = c; g.fill();
  g.lineWidth = 1.3; g.strokeStyle = '#fff'; g.stroke();
  circle(g, x, cy, r * 0.38); g.fillStyle = '#fff'; g.fill();
}

export function cone(g: G, x: number, y: number, angle: number, len: number) {
  const a = angle - Math.PI / 2, k = g.createRadialGradient(x, y, 0, x, y, len);
  k.addColorStop(0, 'rgba(255,255,255,.42)'); k.addColorStop(1, 'rgba(255,255,255,0)');
  g.beginPath(); g.moveTo(x, y); g.arc(x, y, len, a - 0.55, a + 0.55); g.closePath();
  g.fillStyle = k; g.fill();
}

export function chevron(g: G, x: number, y: number, angle: number, s: number) {
  g.save();
  g.translate(x, y); g.rotate(angle); g.scale(s, s);
  g.beginPath(); g.moveTo(0, -9); g.lineTo(6.8, 7.5); g.lineTo(0, 4); g.lineTo(-6.8, 7.5); g.closePath();
  g.lineJoin = 'round'; g.lineWidth = 4; g.strokeStyle = INK; g.stroke();
  g.fillStyle = '#fff'; g.fill();
  g.beginPath(); g.moveTo(0, -9); g.lineTo(6.8, 7.5); g.lineTo(0, 4); g.closePath();
  g.fillStyle = '#c9d3e2'; g.fill();
  g.restore();
}

export function north(g: G, x: number, y: number, u: number) { northMark(g, x, y, u, INK); }

export function region(g: G, s: string, x: number, y: number) {
  g.save();
  g.font = `700 16px ${DISPLAY}`; g.letterSpacing = '4px'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineJoin = 'round'; g.lineWidth = 4; g.strokeStyle = 'rgba(6,10,18,.75)'; g.strokeText(s, x + 2, y);
  g.fillStyle = 'rgba(205,218,238,.78)'; g.fillText(s, x + 2, y);
  g.restore();
}

export function surround(g: G, b: Bounds, o: [number, number], k: number, w: number, h: number, clear: string) {
  const x0 = o[0] + b.minX * k, y0 = o[1] + b.minZ * k, x1 = o[0] + b.maxX * k, y1 = o[1] + b.maxZ * k;
  if (!(k > 0) || (x0 <= 0 && y0 <= 0 && x1 >= w && y1 >= h)) return;
  g.save();
  g.beginPath(); g.rect(0, 0, w, h); g.rect(x0, y0, x1 - x0, y1 - y0); g.clip('evenodd');
  g.fillStyle = clear; g.fillRect(0, 0, w, h);
  let step = 512 * k;
  while (step < 40) step *= 2;
  g.beginPath();
  for (let x = ((o[0] % step) + step) % step; x < w; x += step) { g.moveTo(Math.round(x) + 0.5, 0); g.lineTo(Math.round(x) + 0.5, h); }
  for (let y = ((o[1] % step) + step) % step; y < h; y += step) { g.moveTo(0, Math.round(y) + 0.5); g.lineTo(w, Math.round(y) + 0.5); }
  g.lineWidth = 1; g.strokeStyle = 'rgba(120,150,200,.08)'; g.stroke();
  g.restore();
  g.lineWidth = 1; g.strokeStyle = 'rgba(150,175,215,.22)'; g.strokeRect(x0 - 0.5, y0 - 0.5, x1 - x0 + 1, y1 - y0 + 1);
}
