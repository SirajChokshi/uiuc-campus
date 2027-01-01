import type { XZ } from '../../core/data.ts';
import type { Ctx } from '../../core/types.ts';
import type { Route } from './app.ts';
import * as chase from './chase.ts';
import { shownLevel } from './peaceful-hud/block.ts';
import { color, ICONS } from './dom.ts';
import { body, chevron, INK, inkOn } from './look/marks.ts';

export const FONT = '"GC Sans", "Segoe UI", system-ui, -apple-system, Roboto, sans-serif';
const paths = new Map<string, Path2D>();
const glyphPath = (n: string) => { let p = paths.get(n); if (!p) paths.set(n, (p = new Path2D(ICONS[n] ?? ICONS.dot))); return p; };

export let uiScale = 1;
export const setUiScale = (k: number) => { uiScale = k; };

export function fit(c: HTMLCanvasElement, w: number, h: number, zoom = 1) {
  const dpr = Math.min(devicePixelRatio || 1, 2) * zoom, W = Math.max(1, Math.round(w * dpr)), H = Math.max(1, Math.round(h * dpr));
  if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
  return dpr;
}

export type ToScreen = (p: XZ) => [number, number];

export function polyline(g: CanvasRenderingContext2D, pts: XZ[], to: ToScreen) {
  g.beginPath();
  for (let i = 0; i < pts.length; i++) { const [x, y] = to(pts[i]); if (i) g.lineTo(x, y); else g.moveTo(x, y); }
}

export function drawRoute(g: CanvasRenderingContext2D, r: Route, c: string, to: ToScreen, w = 4) {
  if (r.ahead && r.ahead.length > 1) {
    g.save();
    g.lineJoin = g.lineCap = 'round';
    polyline(g, r.ahead, to);
    g.globalAlpha *= 0.6;
    g.strokeStyle = 'rgba(6,9,15,.8)'; g.lineWidth = w * 0.6 + 2.5; g.stroke();
    g.strokeStyle = c; g.lineWidth = w * 0.6; g.stroke();
    g.restore();
  }
  const pts = r.line();
  if (pts.length < 2) return;
  g.save();
  g.lineJoin = g.lineCap = 'round';
  polyline(g, pts, to);
  g.strokeStyle = c; g.globalAlpha *= 0.22; g.lineWidth = w * 3; g.stroke();
  g.globalAlpha /= 0.22;
  g.strokeStyle = 'rgba(6,9,15,.9)'; g.lineWidth = w + 3; g.stroke();
  if (r.direct) g.setLineDash([w * 0.6, w * 1.8]);
  g.strokeStyle = c; g.lineWidth = w; g.stroke();
  g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = w * 0.35; g.stroke();
  g.restore();
}

export function disc(g: CanvasRenderingContext2D, x: number, y: number, r: number, c: string, ic?: string, glyph?: string) {
  body(g, x, y, r, c);
  const ink = inkOn(c);
  if (glyph) { label(g, glyph, x, y + 0.5, 700, r * 1.15, ink, false); return; }
  if (!ic) return;
  const k = (r * 1.3) / 24;
  g.save();
  g.translate(x - 12 * k, y - 12 * k); g.scale(k, k);
  g.strokeStyle = ink; g.lineWidth = 2.5; g.lineJoin = g.lineCap = 'round';
  g.stroke(glyphPath(ic));
  g.restore();
}

export function tile(g: CanvasRenderingContext2D, x: number, y: number, r: number, c: string, ic: string) {
  g.beginPath(); g.roundRect(x - r, y - r, r * 2, r * 2, r * 0.38);
  g.lineWidth = 3.5; g.strokeStyle = 'rgba(4,7,12,.9)'; g.stroke();
  g.fillStyle = c; g.fill();
  g.lineWidth = 1.4; g.strokeStyle = 'rgba(255,255,255,.75)'; g.stroke();
  const k = (r * 1.4) / 24;
  g.save();
  g.translate(x - 12 * k, y - 12 * k); g.scale(k, k);
  g.strokeStyle = inkOn(c); g.lineWidth = 2.6; g.lineJoin = g.lineCap = 'round';
  g.stroke(glyphPath(ic));
  g.restore();
}

export function dest(g: CanvasRenderingContext2D, x: number, y: number, r: number, c: string) {
  g.beginPath(); g.arc(x, y, r * 1.6, 0, Math.PI * 2);
  g.globalAlpha *= 0.25; g.fillStyle = c; g.fill(); g.globalAlpha /= 0.25;
  g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2);
  g.fillStyle = c; g.fill();
  g.lineWidth = 2.5; g.strokeStyle = INK; g.stroke();
  g.lineWidth = 1.3; g.strokeStyle = '#fff'; g.beginPath(); g.arc(x, y, r - 1, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.arc(x, y, r * 0.36, 0, Math.PI * 2);
  g.fillStyle = '#fff'; g.fill();
}

export const arrow = chevron;

export function label(g: CanvasRenderingContext2D, s: string, x: number, y: number, weight: number, size: number, c: string, halo = true) {
  g.font = `${weight} ${size}px ${FONT}`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  if (halo) { g.lineJoin = 'round'; g.lineWidth = 3.5; g.strokeStyle = 'rgba(7,11,19,.88)'; g.strokeText(s, x, y); }
  g.fillStyle = c; g.fillText(s, x, y);
}

export function searchZone(g: CanvasRenderingContext2D, ctx: Ctx, to: ToScreen, k: number) {
  chase.zone(g, ctx, to, k, FONT);
}

const sprites = new Map<string, HTMLCanvasElement>();
export function sprite(g: CanvasRenderingContext2D, x: number, y: number, r: number, c: string, ic: string | undefined, glyph: string | undefined, dpr: number) {
  const key = `${r}|${c}|${ic}|${glyph}|${dpr}`, half = Math.ceil(r * 1.12 + 3);
  let s = sprites.get(key);
  if (!s) {
    if (sprites.size > 300) sprites.clear();
    s = document.createElement('canvas');
    s.width = s.height = Math.ceil(half * 2 * dpr);
    const q = s.getContext('2d')!;
    q.scale(s.width / (half * 2), s.height / (half * 2));
    disc(q, half, half, r, c, ic, glyph);
    sprites.set(key, s);
  }
  g.drawImage(s, x - half, y - half, half * 2, half * 2);
}

export function traffic(g: CanvasRenderingContext2D, ctx: Ctx, to: ToScreen, t: number, buses: (id: string) => boolean, r = 4) {
  const P = ctx.services.police;
  (shownLevel(P) && !chase.units(g, ctx, to, t, r) ? [...(P.units ?? []), ...(P.officers ?? [])] : []).forEach((u, i) => {
    if (!u?.position) return;
    const [x, y] = to([u.position.x, u.position.z]);
    g.beginPath(); g.arc(x, y, i < (P.units?.length ?? 0) ? r : r * 0.7, 0, Math.PI * 2);
    g.fillStyle = (Math.floor(t * 3) + i) % 2 ? '#ff4d5e' : '#4d8dff'; g.fill();
    g.lineWidth = 1.5; g.strokeStyle = '#0b0e13'; g.stroke();
  });
  for (const b of ctx.services.transit?.buses ?? []) {
    if (!b?.vehicle?.position || !b.route || !buses(b.route.id)) continue;
    const [x, y] = to([b.vehicle.position.x, b.vehicle.position.z]);
    g.beginPath(); g.roundRect(x - r, y - r, r * 2, r * 2, 2);
    g.fillStyle = color(b.route.color); g.fill();
    g.lineWidth = 1.5; g.strokeStyle = '#f0f3f7'; g.stroke();
  }
}

