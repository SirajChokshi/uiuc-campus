import type { FontKey, Style } from '../style.ts';
import { contrast, luma, mixHex, rgba, shade } from '../util.ts';
import { Pen, type FontFn } from './kit.ts';
import { MARKS, type MarkKey } from './marks.ts';

export interface BrandLayout {
  parts?: [text: string, color: string, font?: FontKey][];
  lead?: [text: string, font: FontKey];
  between?: [mark: MarkKey, written: string];
  after?: boolean;
  skew?: number;
  arrows?: boolean;
  stripes?: string[];
  arcs?: [top: string, bottom: string];
  bars?: string;
  swoosh?: string;
  rules?: string;
  shadow?: string;
  outline?: string;
  glow?: string;
  subFont?: FontKey;
}

export interface BrandedStyle extends Style { brandMark?: MarkKey; brandLayout?: BrandLayout; brandColors?: boolean }

const PREFIX = 'brand:';
export const markIcon = (k: MarkKey) => `${PREFIX}${k}` as Style['icon'];

export function drawBrandMark(c: CanvasRenderingContext2D, key: string, fg: string, bg: string, font: FontFn) {
  const k = key.startsWith(PREFIX) ? key.slice(PREFIX.length) : '';
  if (!Object.hasOwn(MARKS, k)) return;
  c.save();
  (MARKS as Record<string, (p: Pen) => void>)[k](new Pen(c, fg, bg, font));
  c.restore();
}

const pickInk = (spec: string, st: BrandedStyle) => spec.split('|').find((v) => v && contrast(v, st.bg) >= (st.brandColors ? 1.4 : 2)) ?? st.fg;

interface Run { text: string; color: string; font: FontKey; w: number }

export function drawBrandSign(c: CanvasRenderingContext2D, w: number, h: number, style: Style, font: FontFn): boolean {
  const st = style as BrandedStyle, L = st.brandLayout;
  if (!L || w / h < 2.2 || st.sign === 'marquee' || st.sign === 'neon' || /\n|\S\s{2,}\S|\s[/|]\s/.test(st.text)) return false;
  if (st.icon !== 'none' && !(st.brandMark && st.icon === markIcon(st.brandMark))) return false;
  const joined = L.parts?.map((q) => q[0]).join(L.between ? ' ' : '');
  const parts: [string, string, FontKey?][] = L.parts && joined === st.text ? L.parts : [[st.text, '']];
  const lead = L.lead && st.text.startsWith(`${L.lead[0]} `) ? L.lead : undefined;
  c.save();
  c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.lineJoin = 'round';
  const measure = (s: string, k: FontKey, size: number, track = 0) => { c.font = font(k, size); c.letterSpacing = `${(track * size).toFixed(1)}px`; return c.measureText(s).width; };

  let reserve = 0;
  if (L.stripes && st.brandColors) {
    const t = h * (L.stripes.length > 1 ? 0.06 : 0.09); reserve = t * L.stripes.length + h * 0.04;
    c.fillStyle = st.bg; c.fillRect(0, 0, w, h);
    L.stripes.forEach((s, i) => { c.fillStyle = s; c.fillRect(0, h - (L.stripes!.length - i) * t, w, t); });
  } else if (st.sign === 'lightbox') reserve = h * 0.12;
  if (L.bars && st.brandColors) {
    const t = Math.min(h * 0.16, w * 0.03); c.fillStyle = L.bars;
    for (let i = 0; i < 3; i++) { c.fillRect(t * (1 + i * 2), 0, t, h); c.fillRect(w - t * (2 + i * 2), 0, t, h); }
  }
  const H = h - reserve, padX = L.bars && st.brandColors ? Math.min(h * 0.16, w * 0.03) * 7.5 : Math.min(h * 0.32, w * 0.07);
  const hasMark = !!st.brandMark && st.icon === markIcon(st.brandMark) && Object.hasOwn(MARKS, st.brandMark) && w > h * 3;
  const isz = hasMark ? Math.min(h * 0.68, w * 0.15, H * 0.86) : 0, gap = hasMark ? h * 0.22 : 0;
  const subH = st.sub ? h * (L.subFont ? 0.34 : 0.27) : 0, inner = H * 0.82 - subH;
  const room = Math.max(1, w - padX * 2 - isz - gap);

  const between = L.between && parts.length === 2 ? L.between[0] : undefined, MID = 130;
  const runs: Run[] = parts.map(([text, col, k]) => ({ text, color: pickInk(col, st), font: k ?? st.font, w: 0 }));
  let total = 0, stack: string[] = [];
  const STACK = 0.4;
  if (lead) {
    const words = st.text.slice(lead[0].length + 1).toUpperCase().split(' ');
    const cut = Math.max(1, Math.floor(words.length / 2));
    stack = [words.slice(0, cut).join(' '), words.slice(cut).join(' ')].filter(Boolean);
    runs.splice(0, runs.length, { text: lead[0], color: st.fg, font: lead[1], w: measure(lead[0], lead[1], 100) });
    total = runs[0].w + 18 + Math.max(...stack.map((s) => measure(s, st.font, 100 * STACK)));
  } else {
    for (const r of runs) { r.w = measure(r.text, r.font, 100, st.track); total += r.w; }
    if (between) total += MID;
  }
  c.font = font(lead?.[1] ?? st.font, 100);
  const cap = c.measureText('H').actualBoundingBoxAscent || 72;
  const lower = st.text !== st.text.toUpperCase(), skew = L.skew ?? 0;
  const size = Math.max(1, Math.min((100 * room) / (total + skew * cap + (L.swoosh ? 40 : L.arrows ? 70 : 0)), (100 * inner) / (cap * (L.arcs ? (st.sub ? 1.35 : 1.8) : (lower ? 1.4 : 1.25) * (L.swoosh ? 1.25 : 1)))));
  const tw = (total * size) / 100, capH = (cap * size) / 100;
  const x0 = (w - (tw + isz + gap)) / 2, tx = L.after ? x0 : x0 + isz + gap;
  const base = (H - inner - subH) / 2 + inner / 2 + capH / 2 + (L.swoosh ? capH * 0.15 : 0);

  if (hasMark) {
    c.save(); c.translate((L.after ? x0 + tw + gap : x0), H / 2 - isz / 2); c.scale(isz / 100, isz / 100);
    MARKS[st.brandMark!](new Pen(c, st.fg, st.bg, font)); c.restore();
  }

  const paint = (s: string, col: string, x: number, y: number, px: number) => {
    c.save();
    if (skew) { c.translate(0, y); c.transform(1, 0, -skew, 1, 0, 0); c.translate(0, -y); }
    const off = (v?: string) => !v || contrast(v, st.bg) < 1.3 || contrast(v, col) < 1.3;
    if (L.shadow && !off(L.shadow)) { c.fillStyle = L.shadow; c.fillText(s, x + px * 0.06, y + px * 0.07); }
    else if (L.outline && !off(L.outline)) { c.strokeStyle = L.outline; c.lineWidth = px * 0.12; c.strokeText(s, x, y); }
    else if (L.glow) { c.shadowColor = L.glow; c.shadowBlur = h * 0.12; c.fillStyle = col; c.fillText(s, x, y); c.shadowBlur = 0; }
    else if (st.sign === 'channel') {
      const d = Math.max(1.5, px * 0.06);
      c.fillStyle = shade(luma(col) > 0.5 ? mixHex(col, '#555555', 0.6) : col, -0.65);
      for (let i = d; i > 0; i -= Math.max(1, d / 3)) c.fillText(s, x + i * 0.35, y - i * 0.8);
    } else if (st.sign === 'letters' || st.sign === 'halo') { c.shadowColor = 'rgba(0,0,0,0.4)'; c.shadowBlur = px * 0.06; c.shadowOffsetX = px * 0.04; c.shadowOffsetY = px * 0.05; }
    c.fillStyle = col; c.fillText(s, x, y);
    c.restore();
  };

  if (L.swoosh) {
    const col = contrast(L.swoosh, st.bg) >= 1.3 ? L.swoosh : rgba(st.fg, 0.6), t = base - capH * 1.2, r = tx + tw + capH * 0.35, b = base + capH * 0.22;
    c.fillStyle = col; c.beginPath(); c.moveTo(r, t + capH * 0.3);
    c.quadraticCurveTo(r - tw * 0.1, t - capH * 0.3, tx + tw * 0.4, t + capH * 0.02);
    c.quadraticCurveTo(r - tw * 0.12, t - capH * 0.12, r - capH * 0.12, t + capH * 0.45); c.fill();
    c.beginPath(); c.moveTo(tx - capH * 0.2, b - capH * 0.45);
    c.quadraticCurveTo(tx, b + capH * 0.3, tx + tw * 0.6, b - capH * 0.05);
    c.quadraticCurveTo(tx + tw * 0.1, b + capH * 0.1, tx - capH * 0.05, b - capH * 0.55); c.fill();
  }

  if (L.arcs && st.brandColors) {
    const cx = tx + tw / 2, half = tw * 1.25, t = capH * (st.sub ? 0.2 : 0.28);
    const arc = (col: string, y: number, d: number) => {
      c.fillStyle = col; c.beginPath(); c.moveTo(cx - half, y - d * t);
      c.quadraticCurveTo(cx, y + d * t * 2.6, cx + half, y - d * t * 0.4);
      c.quadraticCurveTo(cx, y + d * t * 0.6, cx - half, y - d * t); c.fill();
    };
    arc(L.arcs[0], base - capH + (st.sub ? t : 0), -1); arc(L.arcs[1], base + (st.sub ? -t * 0.6 : t * 0.4), 1);
  }

  if (L.rules && st.brandColors) {
    const y = base - capH * 0.62, t = capH * 0.26, m = h * 0.3;
    c.fillStyle = L.rules; c.fillRect(0, y, Math.max(0, x0 - m), t); c.fillRect(x0 + tw + isz + gap + m, y, w, t);
  }

  if (L.arrows) {
    const u = capH, arrow = (col: string, x0: number, y: number, d: number) => {
      c.fillStyle = col; c.fillRect(Math.min(x0, x0 + d * u * 0.22), y - u * 0.1, u * 0.22, u * 0.2);
      c.beginPath(); c.moveTo(x0 + d * u * 0.48, y); c.lineTo(x0 + d * u * 0.2, y - u * 0.24); c.lineTo(x0 + d * u * 0.2, y + u * 0.24); c.fill();
    };
    arrow(runs[0].color, tx + u * 0.15, base - u * 0.1, -1); arrow(runs[runs.length - 1].color, tx + tw - u * 0.12, base - u * 0.9, 1);
  }

  let x = tx;
  runs.forEach((r, i) => {
    measure(r.text, r.font, size, lead ? 0 : st.track); paint(r.text, r.color, x, base, size); x += (r.w * size) / 100;
    if (between && i === 0) {
      const m = (MID * size) / 100, z = Math.min(m * 0.82, inner);
      c.save(); c.translate(x + (m - z) / 2, base - capH / 2 - z / 2); c.scale(z / 100, z / 100); MARKS[between](new Pen(c, st.fg, st.bg, font)); c.restore();
      x += m;
    }
  });
  stack.forEach((s, i) => { const px = size * STACK; measure(s, st.font, px); paint(s, st.fg, x + size * 0.18, i ? base : base - capH + capH * STACK, px); });

  if (st.sub) {
    const k = L.subFont ?? 'soft', s = L.subFont ? st.sub : st.sub.toUpperCase(), tr = L.subFont ? 0 : 0.12;
    const free = L.after ? w - padX - (tx + tw / 2) : tx + tw / 2 - padX, beside = hasMark ? Math.min(free, tw / 2 + gap * 0.5) : free;
    const mw = measure(s, k, 100, tr), px = Math.max(1, Math.min((100 * Math.min(Math.max(tw, room * 0.6), 2 * beside)) / mw, subH * (L.subFont ? 0.95 : 0.72)));
    const sw = measure(s, k, px, tr);
    c.fillStyle = contrast(st.accent, st.bg) > 2.4 ? st.accent : st.fg;
    c.fillText(s, tx + (tw - sw) / 2, (H - inner - subH) / 2 + inner + subH * 0.72);
  }
  c.restore();
  return true;
}
