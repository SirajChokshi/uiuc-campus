import type { XZ } from '../../../core/data.ts';
import type { Glyph } from './api.ts';
import { markOf } from './map-glyphs.ts';
import { rest } from './map-rest.ts';
import { casing, hex, inkFor, mix, onFill, PALETTES, parseHex, tint, type Look, type RGB } from './map-style.ts';
import type { View } from './map-view.ts';

type G = CanvasRenderingContext2D;
export const FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
const TAU = Math.PI * 2;


const rgbs = new Map<string, RGB>();
let probe: G | null = null;
export function rgb(c: string): RGB {
  let v = rgbs.get(c);
  if (v) return v;
  v = parseHex(c) ?? undefined;
  if (!v) {
    probe ??= document.createElement('canvas').getContext('2d');
    if (probe) { probe.fillStyle = '#007aff'; probe.fillStyle = c; v = parseHex(String(probe.fillStyle)) ?? undefined; }
    v ??= [0, 122, 255];
  }
  if (rgbs.size > 400) rgbs.clear();
  rgbs.set(c, v);
  return v;
}
export function paint(c: string | undefined, fallback: string, look: Look, el?: Element) {
  let v = tint(c, fallback, look);
  const m = /^var\((--[\w-]+)(?:,\s*(.+))?\)$/.exec(v.trim());
  if (m) v = (el && getComputedStyle(el).getPropertyValue(m[1]).trim()) || m[2] || tint(fallback, fallback, look);
  return v;
}
const rgba = (c: RGB, a: number) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;


const widths = new Map<string, number>();
let ruler: G | null = null;
export function measure(s: string, weight: number, size: number) {
  const key = `${weight}|${size}|${s}`;
  let w = widths.get(key);
  if (w === undefined) {
    ruler ??= document.createElement('canvas').getContext('2d');
    if (!ruler) return s.length * size * 0.55;
    ruler.font = `${weight} ${size}px ${FONT}`;
    w = ruler.measureText(s).width;
    if (widths.size > 3000) widths.clear();
    widths.set(key, w);
  }
  return w;
}

export function text(g: G, lines: readonly string[], x: number, y: number, weight: number, size: number, color: string, look: Look, align: CanvasTextAlign = 'center') {
  const lh = size + 1.5, top = y - ((lines.length - 1) * lh) / 2;
  g.font = `${weight} ${size}px ${FONT}`;
  g.textAlign = align; g.textBaseline = 'middle';
  g.lineJoin = 'round'; g.miterLimit = 2;
  g.lineWidth = 3.2; g.strokeStyle = PALETTES[look].halo;
  for (let i = 0; i < lines.length; i++) g.strokeText(lines[i], x, top + i * lh);
  g.fillStyle = color;
  for (let i = 0; i < lines.length; i++) g.fillText(lines[i], x, top + i * lh);
}


interface Sprite { c: HTMLCanvasElement; ax: number; ay: number; w: number; h: number }
const sprites = new Map<string, Sprite>();
const forget = () => { for (const o of sprites.values()) o.c.width = o.c.height = 0; sprites.clear(); };
rest.hold(forget);
const paths = new Map<string, Path2D>();

function sprite(key: string, dpr: number, w: number, h: number, ax: number, ay: number, draw: (g: G) => void): Sprite {
  const id = `${key}@${dpr}`;
  let s = sprites.get(id);
  if (s) return s;
  if (sprites.size > 160) forget();
  const c = document.createElement('canvas');
  c.width = Math.ceil(w * dpr); c.height = Math.ceil(h * dpr);
  const g = c.getContext('2d')!;
  g.scale(dpr, dpr); g.translate(ax, ay);
  draw(g);
  sprites.set(id, (s = { c, ax, ay, w: c.width / dpr, h: c.height / dpr }));
  return s;
}
const stamp = (g: G, s: Sprite, x: number, y: number) => g.drawImage(s.c, x - s.ax, y - s.ay, s.w, s.h);

function glyph(g: G, gl: Glyph, x: number, y: number, size: number, color: string) {
  const m = markOf(gl);
  let p = paths.get(m.path);
  if (!p) { try { p = new Path2D(m.path); } catch { p = new Path2D(); } if (paths.size > 300) paths.clear(); paths.set(m.path, p); }
  const k = size / 24;
  g.save(); g.translate(x - 12 * k, y - 12 * k); g.scale(k, k);
  if (m.fill) { g.fillStyle = color; g.fill(p, m.evenodd ? 'evenodd' : 'nonzero'); }
  else { g.strokeStyle = color; g.lineWidth = size < 12 ? 3 : 2.6; g.lineCap = g.lineJoin = 'round'; g.stroke(p); }
  g.restore();
}
const gkey = (gl: Glyph | undefined) => (!gl ? '' : typeof gl === 'string' ? gl : `${gl.fill ? 1 : 0}${gl.path}`);
const disc = (g: G, x: number, y: number, r: number) => { g.beginPath(); g.arc(x, y, Math.max(0, r), 0, TAU); };

export function badge(g: G, x: number, y: number, r: number, color: string, gl: Glyph | undefined, look: Look, dpr: number) {
  const half = Math.ceil(r + 5);
  stamp(g, sprite(`b${r}${color}${gkey(gl)}${look}`, dpr, half * 2, half * 2, half, half, (q) => {
    const c = rgb(color), rim = r > 9 ? 2 : 1.5;
    q.shadowColor = look === 'dark' ? 'rgba(0,0,0,.45)' : 'rgba(0,0,0,.25)'; q.shadowBlur = 3 * dpr; q.shadowOffsetY = 1 * dpr;
    disc(q, 0, 0, r + rim); q.fillStyle = look === 'dark' ? (r < 9 ? PALETTES.dark.ring : '#e4e8f0') : '#fff'; q.fill();
    q.shadowColor = 'transparent';
    const grad = q.createLinearGradient(0, -r, 0, r);
    grad.addColorStop(0, hex(mix(c, [255, 255, 255], 0.14))); grad.addColorStop(1, hex(c));
    disc(q, 0, 0, r); q.fillStyle = grad; q.fill();
    if (gl) glyph(q, gl, 0, 0, r * 1.32, onFill(c));
    else { disc(q, 0, 0, r * 0.36); q.fillStyle = onFill(c); q.fill(); }
  }), x, y);
}

export function dot(g: G, x: number, y: number, r: number, color: string, dpr: number) {
  const half = Math.ceil(r + 4);
  stamp(g, sprite(`d${r}${color}`, dpr, half * 2, half * 2, half, half, (q) => {
    q.shadowColor = 'rgba(0,0,0,.25)'; q.shadowBlur = 2.5 * dpr; q.shadowOffsetY = 0.8 * dpr;
    disc(q, 0, 0, r + 1.5); q.fillStyle = '#fff'; q.fill();
    q.shadowColor = 'transparent';
    disc(q, 0, 0, r); q.fillStyle = hex(rgb(color)); q.fill();
  }), x, y);
}

export const lift = (r: number) => r * 1.55;

export function balloon(g: G, x: number, y: number, r: number, color: string, gl: Glyph | undefined, look: Look, dpr: number) {
  const up = lift(r), half = Math.ceil(r + 8), top = Math.ceil(up + r + 8);
  stamp(g, sprite(`p${r}${color}${gkey(gl)}${look}`, dpr, half * 2, top + 6, half, top, (q) => {
    const c = rgb(color);
    q.beginPath(); q.ellipse(0, 0, r * 0.42, r * 0.18, 0, 0, TAU); q.fillStyle = 'rgba(0,0,0,.28)'; q.fill();
    const body = () => {
      const a = 0.62;
      q.beginPath();
      q.moveTo(0, -0.5);
      q.bezierCurveTo(-r * 0.18, -up * 0.28, -r * Math.cos(a) * 0.55, -up + r * Math.sin(a) + r * 0.12, -r * Math.cos(a), -up + r * Math.sin(a));
      q.arc(0, -up, r, Math.PI - a, a + TAU, false);
      q.bezierCurveTo(r * Math.cos(a) * 0.55, -up + r * Math.sin(a) + r * 0.12, r * 0.18, -up * 0.28, 0, -0.5);
      q.closePath();
    };
    q.lineJoin = 'round';
    q.shadowColor = 'rgba(0,0,0,.3)'; q.shadowBlur = 5 * dpr; q.shadowOffsetY = 2 * dpr;
    body(); q.lineWidth = 3; q.strokeStyle = '#fff'; q.stroke();
    q.shadowColor = 'transparent';
    const grad = q.createLinearGradient(0, -up - r, 0, 0);
    grad.addColorStop(0, hex(mix(c, [255, 255, 255], 0.2))); grad.addColorStop(1, hex(mix(c, [0, 0, 0], 0.06)));
    body(); q.fillStyle = grad; q.fill();
    if (gl && gl !== 'pin' && gl !== 'dot') glyph(q, gl, 0, -up, r * 1.2, onFill(c));
    else { disc(q, 0, -up, r * 0.36); q.fillStyle = onFill(c); q.fill(); }
  }), x, y);
}

export function mover(g: G, x: number, y: number, r: number, heading: number, color: string, gl: Glyph | undefined, look: Look, dpr: number) {
  const c = rgb(color), R = Math.max(6, r * 1.25);
  if (gl) {
    g.save(); g.translate(x, y); g.rotate(-heading);
    g.beginPath(); g.moveTo(0, -R - 8); g.lineTo(5.5, -R + 1); g.lineTo(-5.5, -R + 1); g.closePath();
    g.lineJoin = 'round'; g.lineWidth = 3; g.strokeStyle = '#fff'; g.stroke(); g.fillStyle = hex(c); g.fill();
    g.restore();
    badge(g, x, y, R, color, gl, look, dpr);
    return;
  }
  const half = Math.ceil(R + 5);
  stamp(g, sprite(`m${R}${color}`, dpr, half * 2, half * 2, half, half, (q) => {
    q.shadowColor = 'rgba(0,0,0,.3)'; q.shadowBlur = 3.5 * dpr; q.shadowOffsetY = 1 * dpr;
    disc(q, 0, 0, R + 2); q.fillStyle = '#fff'; q.fill();
    q.shadowColor = 'transparent';
    disc(q, 0, 0, R); q.fillStyle = hex(c); q.fill();
  }), x, y);
  const s = R * 0.62;
  g.save(); g.translate(x, y); g.rotate(-heading);
  g.beginPath(); g.moveTo(0, -s); g.lineTo(s * 0.78, s * 0.85); g.lineTo(0, s * 0.42); g.lineTo(-s * 0.78, s * 0.85); g.closePath();
  g.lineJoin = 'round'; g.lineWidth = 1.2; g.strokeStyle = g.fillStyle = onFill(c); g.fill(); g.stroke();
  g.restore();
}

export function puck(g: G, x: number, y: number, heading: number | undefined, look: Look, dpr: number, small = false) {
  const c = rgb(PALETTES[look].puck), r = small ? 5.5 : 6.5;
  if (heading !== undefined) {
    const L = small ? 30 : 40;
    const s = sprite(`c${L}${look}`, dpr, L * 2, L + 2, L, L, (q) => {
      const spread = 0.6, grad = q.createRadialGradient(0, 0, 6, 0, 0, L);
      grad.addColorStop(0, rgba(c, 0.85)); grad.addColorStop(0.55, rgba(c, 0.4)); grad.addColorStop(1, rgba(c, 0));
      q.fillStyle = grad;
      for (const [f, a] of [[1, 0.5], [0.78, 0.55], [0.55, 0.6]]) {
        q.globalAlpha = a; q.beginPath(); q.moveTo(0, 0); q.arc(0, 0, L, -Math.PI / 2 - spread * f, -Math.PI / 2 + spread * f); q.closePath(); q.fill();
      }
    });
    g.save(); g.translate(x, y); g.rotate(-heading); stamp(g, s, 0, 0);
    g.beginPath(); g.moveTo(0, -r - 8.5); g.lineTo(4.6, -r - 2.6); g.lineTo(-4.6, -r - 2.6); g.closePath();
    g.lineJoin = 'round'; g.lineWidth = 1.4; g.fillStyle = g.strokeStyle = hex(c); g.fill(); g.stroke();
    g.restore();
  }
  const half = 22;
  stamp(g, sprite(`u${r}${look}`, dpr, half * 2, half * 2, half, half, (q) => {
    disc(q, 0, 0, r + 10); q.fillStyle = rgba(c, look === 'dark' ? 0.2 : 0.14); q.fill();
    q.shadowColor = 'rgba(0,0,0,.32)'; q.shadowBlur = 4 * dpr; q.shadowOffsetY = 1.2 * dpr;
    disc(q, 0, 0, r + 2.6); q.fillStyle = '#fff'; q.fill();
    q.shadowColor = 'transparent';
    const grad = q.createLinearGradient(0, -r, 0, r);
    grad.addColorStop(0, hex(mix(c, [255, 255, 255], 0.18))); grad.addColorStop(1, hex(c));
    disc(q, 0, 0, r); q.fillStyle = grad; q.fill();
  }), x, y);
}


function trace(g: G, pts: readonly XZ[], v: View) {
  g.beginPath();
  let lx = 0, ly = 0;
  for (let i = 0; i < pts.length; i++) {
    const x = v.ox + (pts[i][0] - v.cx) * v.k, y = v.oy + (pts[i][1] - v.cz) * v.k;
    if (!i) g.moveTo(x, y);
    else if (i === pts.length - 1 || Math.abs(x - lx) + Math.abs(y - ly) > 1) g.lineTo(x, y);
    else continue;
    lx = x; ly = y;
  }
}

export function route(g: G, pts: readonly XZ[], v: View, color: string, look: Look, w = 5, dashed = false) {
  if (pts.length < 2) return;
  const c = rgb(color);
  g.lineJoin = g.lineCap = 'round';
  trace(g, pts, v);
  if (dashed) {
    g.setLineDash([0.1, w * 1.7]);
    g.strokeStyle = look === 'dark' ? 'rgba(20,24,32,.8)' : '#fff'; g.lineWidth = w + 2.5; g.stroke();
    g.strokeStyle = hex(c); g.lineWidth = w; g.stroke();
    g.setLineDash([]);
    return;
  }
  g.strokeStyle = casing(c, look); g.lineWidth = w + 3; g.stroke();
  g.strokeStyle = hex(c); g.lineWidth = w; g.stroke();
}

export function zone(g: G, x: number, y: number, r: number, color: string, look: Look) {
  const c = rgb(color);
  disc(g, x, y, r);
  g.fillStyle = rgba(c, look === 'dark' ? 0.22 : 0.16); g.fill();
  g.strokeStyle = rgba(c, 0.75); g.lineWidth = 1.5; g.stroke();
}

export function chip(g: G, s: string, x: number, y: number, color: string, look: Look) {
  const c = rgb(color), w = measure(s, 700, 12) + 14;
  g.beginPath(); g.roundRect(x - w / 2, y - 10, w, 20, 10);
  g.fillStyle = look === 'dark' ? 'rgba(28,32,42,.92)' : 'rgba(255,255,255,.95)'; g.fill();
  g.strokeStyle = rgba(c, 0.6); g.lineWidth = 1; g.stroke();
  g.font = `700 12px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = inkFor(c, look); g.fillText(s, x, y + 0.5);
}
