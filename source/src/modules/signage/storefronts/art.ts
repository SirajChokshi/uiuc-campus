import type { Controls } from '../controls.ts';
import type { Frontage } from '../layout.ts';
import type { Detail, FontKey, Style } from '../style.ts';
import { ARTS } from './arts.ts';

export type C2 = CanvasRenderingContext2D;
export type Font = (k: FontKey, size: number) => string;
export interface Ink { c: C2; fg: string; edge?: string; font: Font }
export interface Art {
  w: number; h: number; says?: string; draw: (p: Ink) => void;
  apart?: { x: number; y: number; size: number; night: number; draw: (c: C2, w: number, h: number) => void };
}

type Drawn = Style & { art?: string };
type Asked = { art?: unknown };

const squash = (t: string) => t.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');
function artOf(st: Style): Art | undefined {
  const key = (st as Drawn).art;
  if (!key || st.vertical || st.mark) return undefined;
  const a = ARTS[key];
  return a.says === undefined || squash(a.says) === squash(st.text) ? a : undefined;
}
function tag(st: Style, d: Asked) {
  const o = st as Drawn;
  delete o.art;
  if (typeof d.art === 'string' && Object.hasOwn(ARTS, d.art)) o.art = d.art;
}

export function drawnSigns(fronts: Frontage[], off: Controls) {
  for (const f of fronts) {
    if (!f.ctl || f.ctl === off) continue;
    const d: Detail & Asked = f.detail;
    if (d.art !== undefined) { f.style = { ...f.style }; tag(f.style, d); }
    const more = Array.isArray(d.extraSigns) ? d.extraSigns.filter((x) => x && typeof x === 'object') : [];
    f.extras?.forEach((x, i) => tag(x.style, (more[i] ?? {}) as Asked));
  }
}

export const artAspect = (st: Style) => { const a = artOf(st); return a && a.w / a.h; };

export function artApart(st: Style, w: number, h: number) {
  const a = artOf(st), p = a?.apart;
  if (!a || !p) return undefined;
  const k = Math.min(w / a.w, h / a.h), x = (w - a.w * k) / 2 + p.x * k, y = (h - a.h * k) / 2 + (a.h - p.y) * k, r = (p.size * k) / 2;
  return { u0: (x - r) / w, v0: (y - r) / h, u1: (x + r) / w, v1: (y + r) / h, night: p.night, draw: p.draw };
}

export function drawArt(c: C2, w: number, h: number, st: Style, font: Font, glass: boolean): boolean {
  const a = artOf(st);
  if (!a) return false;
  const k = Math.min(w / a.w, h / a.h);
  c.save();
  c.translate((w - a.w * k) / 2, (h - a.h * k) / 2); c.scale(k, k);
  c.lineJoin = 'round'; c.lineCap = 'round';
  a.draw({ c, fg: st.fg, edge: glass ? st.outline ?? '#101214' : undefined, font });
  c.restore();
  return true;
}
