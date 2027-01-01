import { ATLAS_PAD, packAtlas, type AtlasItem, type AtlasPage } from './atlas.ts';
import { tightPages } from './slim/holders-pages.ts';
import { drawBrandMark, drawBrandSign } from './brands.ts';
import { artAspect, drawArt } from './storefronts/art.ts';
import { cased, FONTS, kindLabel, type FontKey, type IconKey, type Run, type Style } from './style.ts';
import { clamp, contrast, luma, mixHex, mulberry, pick, readableOn, rgb, rgba, shade, type Rng } from './util.ts';

type C2 = CanvasRenderingContext2D;
export interface Tile extends AtlasItem { draw: (c: C2, w: number, h: number) => void; bleed: string; cut?: boolean }

const loaded = new Set<FontKey>();
export async function loadFonts(url: (p: string) => string) {
  if (typeof FontFace === 'undefined') return;
  await Promise.all((Object.keys(FONTS) as FontKey[]).map(async (k) => {
    try {
      const f = new FontFace(`sig-${k}`, `url(${url(`modules/signage/fonts/${FONTS[k][0]}.woff2`)})`);
      await f.load(); document.fonts.add(f); loaded.add(k);
    } catch {   }
  }));
}
const CJK = '"Noto Sans CJK SC", "Noto Sans CJK KR", "PingFang SC", "Apple SD Gothic Neo", "Microsoft YaHei", "Malgun Gothic", sans-serif';
export const font = (k: FontKey, s: number) => { const px = Math.max(4, Math.round(s)); return loaded.has(k) ? `${px}px sig-${k}, ${CJK}` : FONTS[k][1].replace('{s}', String(px)); };

export class Atlas {
  tiles: Tile[] = [];
  pages: AtlasPage[] = [];
  private density: number;
  constructor(density: number) { this.density = density; }
  add(w: number, h: number, bleed: string, draw: Tile['draw'], boost = 1): Tile {
    const k = Math.min(this.density * boost, 1400 / Math.max(w, 0.1));
    const t: Tile = { w: Math.max(16, Math.round(w * k)), h: Math.max(16, Math.round(h * k)), x: 0, y: 0, page: 0, draw, bleed };
    this.tiles.push(t);
    return t;
  }
  masked(page: number) { return this.tiles.some((t) => t.cut && t.page === page); }
  pack(max: number) { this.pages = tightPages(this.tiles, packAtlas(this.tiles, max), max); }
  uv(t: Tile): number[] {
    const p = this.pages[t.page], e = 1;
    return [(t.x + e) / p.w, 1 - (t.y + t.h - e) / p.h, (t.x + t.w - e) / p.w, 1 - (t.y + e) / p.h];
  }
  *render(): Generator<HTMLCanvasElement | undefined> {
    for (let i = 0; i < this.pages.length; i++) {
      const cv = document.createElement('canvas');
      cv.width = this.pages[i].w; cv.height = this.pages[i].h;
      const masked = this.masked(i), c = cv.getContext('2d', { alpha: masked })!;
      if (masked) {
        c.fillStyle = '#000000'; c.fillRect(0, 0, cv.width, cv.height);
        for (const t of this.tiles) if (t.page === i && t.cut) c.clearRect(t.x - 4, t.y - 4, t.w + 8, t.h + 8);
      }
      for (const t of this.tiles) {
        if (t.page !== i) continue;
        const b = ATLAS_PAD / 2 - 1;
        if (!t.cut) { c.fillStyle = t.bleed; c.fillRect(t.x - b, t.y - b, t.w + 2 * b, t.h + 2 * b); }
        c.save(); c.beginPath(); c.rect(t.x, t.y, t.w, t.h); c.clip(); c.translate(t.x, t.y);
        t.draw(c, t.w, t.h);
        c.restore();
        yield undefined;
      }
      yield cv;
    }
  }
}


const spaced = (c: C2, s: string, track: number) => { c.letterSpacing = `${track.toFixed(1)}px`; return c.measureText(s).width; }

interface Fit { lines: string[]; size: number; width: number; track: number; lh: number }

export const sharedNames = (s: string) => { const p = s.trim().split(/\s{2,}|\s+[/|]\s+/); return p.length > 1 && !s.includes('\n') ? p : undefined; };

function split(s: string, n: number): string[] {
  const shared = sharedNames(s);
  if (shared) return shared;
  const words = s.split(/\s+/);
  if (n <= 1 || words.length < 2) return [s];
  const target = s.length / n, out: string[] = [];
  let cur = '';
  for (const w of words) {
    if (cur && out.length < n - 1 && (cur.length + w.length / 2 + 0.5 > target)) { out.push(cur); cur = w; }
    else cur = cur ? `${cur} ${w}` : w;
  }
  out.push(cur);
  return out;
}

const inkCache = new Map<string, number>();
function ink(c: C2, k: FontKey, text: string) {
  const caps = text === text.toUpperCase(), key = `${k}${caps}${loaded.has(k)}`;
  let v = inkCache.get(key);
  if (v === undefined) {
    c.font = font(k, 100);
    const m = c.measureText(caps ? 'HEXG' : 'Hxgp');
    v = clamp(((m.actualBoundingBoxAscent || 72) + (m.actualBoundingBoxDescent || 0)) / 100, 0.6, 1.4);
    inkCache.set(key, v);
  }
  return v;
}

function fit(c: C2, text: string, k: FontKey, w: number, h: number, track = 0, maxLines = 2): Fit {
  if (k === 'fraktur') { text = cased(text, k); track = 0; }
  const explicit = text.split('\n').map((l) => l.trim()).filter(Boolean);
  if (!explicit.length) explicit.push(' ');
  const ih = ink(c, k, text) + 0.12;
  c.font = font(k, 100);
  let best: Fit | undefined;
  for (let n = 1; n <= maxLines; n++) {
    const lines = explicit.length > 1 ? explicit : n === 1 ? [explicit[0]] : split(explicit[0], n);
    if (explicit.length <= 1 && lines.length < n) break;
    const lh = lines.length > 1 ? ih + 0.12 : ih;
    const mw = Math.max(1, ...lines.map((l) => spaced(c, l, track * 100)));
    const size = Math.max(1, Math.min((100 * Math.max(w, 1)) / mw, Math.max(h, 1) / (lines.length * lh)));
    if (!best || size > best.size * 1.3) best = { lines, size, width: (mw * size) / 100, track: track * size, lh: lh * size };
    if (explicit.length > 1) break;
  }
  return best!;
}

function eachLine(c: C2, f: Fit, k: FontKey, cx: number, cy: number, fn: (l: string, x: number, y: number) => void) {
  c.font = font(k, f.size); c.letterSpacing = `${f.track.toFixed(1)}px`;
  c.textAlign = 'center'; c.textBaseline = 'alphabetic';
  const caps = f.lines.every((l) => l === l.toUpperCase());
  const m = c.measureText(/[\u3000-\u9fff\uac00-\ud7af]/.test(f.lines.join('')) ? '国际' : caps ? 'H' : 'Hx');
  const off = (m.actualBoundingBoxAscent || f.size * 0.7) / 2 - (caps || k !== 'script' ? 0 : f.size * 0.05);
  const y0 = cy - ((f.lines.length - 1) * f.lh) / 2 + off;
  f.lines.forEach((l, i) => fn(l, cx + f.track / 2, y0 + i * f.lh));
  c.letterSpacing = '0px';
}

let scratch: C2 | undefined;

function grain(c: C2, w: number, h: number, r: Rng, amt: number, n = 60) {
  for (let i = 0; i < n; i++) {
    c.fillStyle = r() < 0.5 ? `rgba(0,0,0,${amt * r()})` : `rgba(255,255,255,${amt * r()})`;
    c.fillRect(r() * w, r() * h, w * (0.02 + r() * 0.2), 1 + r() * h * 0.04);
  }
}
function vgrad(c: C2, w: number, h: number, top: string, bot: string) {
  const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, top); g.addColorStop(1, bot);
  c.fillStyle = g; c.fillRect(0, 0, w, h);
}


export function icon(c: C2, k: IconKey, x: number, y: number, s: number, fg: string, bg: string, letter = 'A') {
  if (k === 'none') return;
  c.save(); c.translate(x - s / 2, y - s / 2); c.scale(s / 100, s / 100);
  c.fillStyle = fg; c.strokeStyle = fg; c.lineWidth = 8; c.lineCap = 'round'; c.lineJoin = 'round';
  const circ = (a: number, b: number, r: number, fill = true) => { c.beginPath(); c.arc(a, b, r, 0, Math.PI * 2); fill ? c.fill() : c.stroke(); };
  const line = (...p: number[]) => { c.beginPath(); c.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.stroke(); };
  const poly = (...p: number[]) => { c.beginPath(); c.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.closePath(); c.fill(); };
  switch (k) {
    case 'cup': poly(18, 42, 70, 42, 64, 82, 24, 82); c.beginPath(); c.arc(70, 58, 11, -1.5, 1.5); c.stroke(); line(12, 90, 82, 90); c.lineWidth = 6; for (const a of [32, 46, 58]) { c.beginPath(); c.moveTo(a, 32); c.quadraticCurveTo(a - 8, 24, a, 12); c.stroke(); } break;
    case 'boba': line(54, 30, 66, 6); poly(22, 32, 78, 32, 68, 94, 32, 94); c.fillStyle = bg; poly(30, 42, 70, 42, 68, 56, 32, 56); for (const [a, b] of [[40, 82], [52, 84], [60, 76], [44, 72]]) circ(a, b, 3.6); break;
    case 'fork': line(32, 10, 32, 92); c.lineWidth = 5; line(20, 10, 20, 34, 44, 34, 44, 10); poly(62, 8, 76, 20, 76, 56, 62, 56); c.lineWidth = 8; line(66, 56, 66, 92); break;
    case 'pizza': poly(10, 22, 90, 22, 50, 94); c.fillStyle = bg; c.lineWidth = 4; c.strokeStyle = bg; line(16, 32, 84, 32); circ(40, 46, 7); circ(60, 48, 6); circ(50, 66, 6); break;
    case 'burger': c.beginPath(); c.ellipse(50, 44, 40, 30, 0, Math.PI, 0); c.fill(); c.fillRect(10, 52, 80, 11); poly(12, 70, 88, 70, 80, 86, 20, 86); break;
    case 'beer': c.fillRect(20, 30, 44, 60); c.beginPath(); c.roundRect(62, 42, 20, 32, 8); c.stroke(); circ(30, 26, 11); circ(46, 22, 13); circ(58, 28, 9); c.strokeStyle = bg; c.lineWidth = 4; line(34, 44, 34, 80); line(50, 44, 50, 80); break;
    case 'martini': poly(12, 16, 88, 16, 50, 56); line(50, 54, 50, 88); line(30, 90, 70, 90); break;
    case 'cone': poly(30, 50, 70, 50, 50, 96); circ(50, 32, 24); c.strokeStyle = bg; c.lineWidth = 4; line(28, 50, 72, 50); break;
    case 'loaf': c.beginPath(); c.ellipse(50, 56, 42, 26, 0, 0, Math.PI * 2); c.fill(); c.strokeStyle = bg; c.lineWidth = 5; for (const a of [32, 50, 68]) line(a - 6, 62, a + 6, 44); break;
    case 'bowl': c.beginPath(); c.arc(50, 50, 40, 0, Math.PI); c.fill(); line(40, 48, 84, 10); line(54, 48, 92, 24); break;
    case 'bag': poly(18, 34, 82, 34, 88, 92, 12, 92); c.beginPath(); c.arc(50, 34, 16, Math.PI, 0); c.stroke(); break;
    case 'cart': line(6, 18, 20, 18, 32, 68, 80, 68); poly(24, 30, 92, 30, 82, 58, 30, 58); circ(38, 84, 7); circ(74, 84, 7); break;
    case 'cross': c.fillRect(36, 10, 28, 80); c.fillRect(10, 36, 80, 28); break;
    case 'scissors': circ(28, 76, 12, false); circ(72, 76, 12, false); line(36, 66, 74, 10); line(64, 66, 26, 10); break;
    case 'book': poly(8, 22, 46, 30, 46, 86, 8, 78); poly(92, 22, 54, 30, 54, 86, 92, 78); break;
    case 'dumbbell': line(20, 50, 80, 50); c.fillRect(16, 24, 14, 52); c.fillRect(70, 24, 14, 52); c.fillRect(4, 36, 10, 28); c.fillRect(86, 36, 10, 28); break;
    case 'diamond': poly(50, 6, 94, 50, 50, 94, 6, 50); c.fillStyle = bg; poly(50, 30, 70, 50, 50, 70, 30, 50); break;
    case 'target': circ(50, 50, 44); c.fillStyle = bg; circ(50, 50, 30); c.fillStyle = fg; circ(50, 50, 15); break;
    case 'arch': c.lineWidth = 11; c.lineCap = 'butt'; for (const a of [32, 68]) { c.beginPath(); c.moveTo(a - 18, 92); c.bezierCurveTo(a - 18, -16, a + 18, -16, a + 18, 92); c.stroke(); } break;
    case 'bell': c.beginPath(); c.moveTo(16, 76); c.bezierCurveTo(30, 60, 22, 14, 50, 14); c.bezierCurveTo(78, 14, 70, 60, 84, 76); c.fill(); circ(50, 86, 8); break;
    case 'globe': c.lineWidth = 6; circ(50, 50, 40, false); c.beginPath(); c.ellipse(50, 50, 17, 40, 0, 0, Math.PI * 2); c.stroke(); line(10, 50, 90, 50); break;
    case 'leaf': c.beginPath(); c.moveTo(16, 84); c.quadraticCurveTo(10, 14, 88, 12); c.quadraticCurveTo(86, 90, 16, 84); c.fill(); c.strokeStyle = bg; c.lineWidth = 5; line(24, 76, 70, 30); break;
    case 'home': poly(50, 10, 94, 50, 80, 50, 80, 90, 20, 90, 20, 50, 6, 50); c.fillStyle = bg; c.fillRect(41, 60, 18, 30); break;
    case 'paw': circ(50, 66, 20); circ(22, 46, 10); circ(38, 26, 10); circ(62, 26, 10); circ(78, 46, 10); break;
    case 'bike': c.lineWidth = 6; circ(24, 64, 18, false); circ(76, 64, 18, false); line(24, 64, 42, 34, 68, 34, 76, 64); line(42, 34, 50, 64, 68, 34); line(36, 26, 46, 26); break;
    case 'note': circ(32, 76, 13); circ(74, 68, 13); line(42, 76, 42, 20, 84, 12, 84, 68); break;
    case 'drop': c.beginPath(); c.moveTo(50, 8); c.bezierCurveTo(60, 30, 82, 48, 82, 64); c.arc(50, 64, 32, 0, Math.PI); c.bezierCurveTo(18, 48, 40, 30, 50, 8); c.fill(); break;
    case 'star': { const p: number[] = []; for (let i = 0; i < 10; i++) { const r = i % 2 ? 19 : 46, a = -Math.PI / 2 + (i * Math.PI) / 5; p.push(50 + Math.cos(a) * r, 52 + Math.sin(a) * r); } poly(...p); break; }
    case 'mono': circ(50, 50, 46); c.fillStyle = bg; eachLine(c, fit(c, letter, 'serif', 56, 70, 0, 1), 'serif', 50, 50, (l, a, b) => c.fillText(l, a, b)); break;
    default: drawBrandMark(c, k, fg, bg, font);
  }
  c.restore();
}

const initial = (s: string) => (s.replace(/^the\s+/i, '').match(/[\p{L}\p{N}]/u)?.[0] ?? '•').toUpperCase();
const iconColor = (st: Style) => bareLetters ? (contrast(st.accent, st.bg) >= 1.5 && !st.chain ? st.accent : st.fg) : st.livery ? [st.livery.fg, st.livery.bg].find((c) => { const v = rgb(c); return Math.max(...v) - Math.min(...v) > 90 && contrast(c, st.bg) >= 2.4; }) ?? st.fg : (contrast(st.accent, st.bg) >= 3 && !st.chain ? st.accent : st.fg);


function lettering(c: C2, st: Style, f: Fit, x: number, y: number, fg = st.fg, bg = st.bg) {
  const s = f.size, weak = contrast(fg, bg);
  if (st.outline) {
    c.lineJoin = 'round'; c.lineWidth = Math.max(2, s * 0.16); c.strokeStyle = st.outline;
    eachLine(c, f, st.font, x, y, (l, a, b) => c.strokeText(l, a, b));
  } else if (weak < 3.6 && st.sign !== 'neon' && !bareLetters) {
    c.lineJoin = 'round'; c.lineWidth = Math.max(2, s * (weak < 3 ? 0.14 : 0.1)); c.strokeStyle = luma(fg) > luma(bg) ? 'rgba(20,14,10,0.6)' : 'rgba(255,250,240,0.7)';
    eachLine(c, f, st.font, x, y, (l, a, b) => c.strokeText(l, a, b));
  }
  eachLine(c, f, st.font, x, y, (l, a, b) => {
    c.lineJoin = 'round';
    if (bareLetters) {
      c.fillStyle = fg; c.fillText(l, a, b);
      if (st.sign === 'neon') { c.lineWidth = Math.max(2, s * 0.08); c.strokeStyle = fg; c.strokeText(l, a, b); c.fillStyle = mixHex(fg, '#ffffff', 0.6); c.fillText(l, a, b); }
      return;
    }
    switch (st.sign) {
      case 'channel': case 'marquee': {
        const depth = st.sign === 'marquee' ? 0 : Math.max(1.5, s * 0.07);
        c.fillStyle = shade(luma(fg) > 0.5 ? mixHex(fg, '#555555', 0.6) : fg, -0.65);
        for (let i = depth; i > 0; i -= Math.max(1, depth / 4)) c.fillText(l, a + i * 0.35, b - i * 0.8);
        const g = c.createLinearGradient(0, b - s * 0.75, 0, b); g.addColorStop(0, shade(fg, 0.15)); g.addColorStop(1, shade(fg, -0.06));
        c.fillStyle = g; c.fillText(l, a, b);
        break;
      }
      case 'halo': case 'letters': {
        c.save(); c.shadowColor = st.sign === 'halo' && luma(bg) < 0.3 ? 'rgba(255,217,160,0.85)' : 'rgba(0,0,0,0.45)';
        c.shadowBlur = s * (st.sign === 'halo' ? 0.22 : 0.06); if (st.sign === 'letters') { c.shadowOffsetX = s * 0.05; c.shadowOffsetY = s * 0.06; }
        c.fillStyle = fg; c.fillText(l, a, b); c.restore(); c.fillStyle = fg; c.fillText(l, a, b);
        break;
      }
      case 'neon': {
        c.save(); c.shadowColor = fg; c.shadowBlur = s * 0.45;
        c.strokeStyle = fg; c.lineWidth = Math.max(2, s * 0.1); c.globalAlpha = 0.75; c.strokeText(l, a, b);
        c.fillStyle = fg; c.globalAlpha = 1; c.fillText(l, a, b); c.shadowBlur = s * 0.12; c.fillText(l, a, b); c.restore();
        c.fillStyle = mixHex(fg, '#ffffff', 0.62); c.globalAlpha = 0.85; c.fillText(l, a - s * 0.008, b - s * 0.012); c.globalAlpha = 1;
        c.strokeStyle = fg; c.lineWidth = Math.max(1, s * 0.025); c.strokeText(l, a, b);
        break;
      }
      case 'painted':
        if (contrast(st.accent, bg) > 1.5 && st.font !== 'script') { c.fillStyle = rgba(st.accent === fg ? '#000000' : st.accent, 0.8); c.fillText(l, a + s * 0.045, b + s * 0.045); }
        c.fillStyle = fg; c.fillText(l, a, b); break;
      case 'lightbox': c.fillStyle = fg; c.fillText(l, a, b); break;
      default: { const never: never = st.sign; void never; }
    }
  });
}

function ground(c: C2, st: Style, w: number, h: number, r: Rng) {
  if (bareLetters) return;
  const bg = st.bg;
  c.fillStyle = bg; c.fillRect(0, 0, w, h);
  const border = mixHex(st.accent === st.fg ? bg : st.accent, st.fg, 0.3);
  switch (st.sign) {
    case 'lightbox': {
      const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, shade(bg, 0.0)); g.addColorStop(0.5, shade(bg, 0.08)); g.addColorStop(1, shade(bg, -0.12));
      c.fillStyle = g; c.fillRect(0, 0, w, h);
      if (st.chain || r() < 0.6) { c.fillStyle = st.accent; c.fillRect(0, h * 0.88, w, h * 0.12); }
      break;
    }
    case 'painted':
      grain(c, w, h, r, 0.07, 90);
      c.strokeStyle = contrast(st.accent, bg) > 2 ? st.accent : st.fg; c.globalAlpha = 0.85; c.lineWidth = Math.max(1, h * 0.025);
      c.strokeRect(h * 0.08, h * 0.08, w - h * 0.16, h * 0.84); c.globalAlpha = 1;
      break;
    case 'neon': c.strokeStyle = rgba(st.accent, 0.25); c.lineWidth = h * 0.03; c.strokeRect(h * 0.05, h * 0.05, w - h * 0.1, h * 0.9); break;
    case 'marquee': {
      vgrad(c, w, h, '#f4ecd6', '#e6dcc0'); c.fillStyle = 'rgba(0,0,0,0.12)'; for (let i = 1; i < 3; i++) c.fillRect(0, (h * i) / 3, w, 1);
      break;
    }
    default: {
      vgrad(c, w, h, 'rgba(255,255,255,0.06)', 'rgba(0,0,0,0.12)');
      grain(c, w, h, r, 0.025, 30);
      if ((st.seed & 3) === 0 && !st.chain) { c.fillStyle = border; c.fillRect(0, h * 0.94, w, h * 0.06); }
    }
  }
}

export function signAspect(st: Style, sub = true): number {
  const art = artAspect(st);
  if (art) return art;
  if (st.mark === 'only') return 1;
  if (st.vertical === 'stacked') return 1.25 / (stackOf(st.text).reduce((n, l) => n + (l ? 1 : 0.4), 0) + 0.4);
  if (st.vertical === 'rotated') return 1 / signAspect({ ...st, vertical: undefined, sub: undefined }, false);
  if (st.mark === 'above') return clamp(signAspect({ ...st, mark: undefined, icon: 'none' }, false) / 3, 0.8, 1.6);
  scratch ??= document.createElement('canvas').getContext('2d')!;
  const rr = runsOf(st);
  if (rr) { const m = measureRuns(scratch, st, rr); return (m.w / m.h) * 0.8 * (sub && st.sub ? 0.75 : 1) + 0.7; }
  const t = st.text.replace(/\n/g, ' '), f = fit(scratch, t, st.font, 1e5, 80, st.track, 1);
  return (f.width / 100) * (sub && st.sub ? 0.72 : 1) + (st.icon !== 'none' ? 0.9 : 0) + 0.8;
}

export const fasciaBleed = (st: Style) => (st.sign === 'marquee' && !st.marquee && !st.runs && !st.vertical && !st.mark ? '#ece2c8' : st.bg);

let bareLetters = false;
export function drawBare(c: C2, w: number, h: number, st: Style) {
  bareLetters = true;
  try { drawFascia(c, w, h, st); } finally { bareLetters = false; }
}

export function drawFascia(c: C2, w: number, h: number, st: Style) {
  if (bareLetters && (st.sign === 'marquee' || st.sign === 'lightbox' || st.sign === 'painted')) st = { ...st, sign: 'channel', marquee: undefined };
  const r = mulberry(st.seed);
  if (artAspect(st)) { ground(c, st, w, h, r); drawArt(c, w, h, st, font, false); return; }
  if (st.sign === 'marquee' && st.marquee && !st.vertical && !st.mark) return drawMarquee(c, w, h, st, r);
  if (st.vertical || st.mark) return drawArranged(c, w, h, st.sign === 'marquee' ? { ...st, sign: 'channel' } : st, r);
  const rr = runsOf(st);
  if (rr) return drawRuns(c, w, h, st.sign === 'marquee' ? { ...st, sign: 'channel' } : st, rr, r);
  ground(c, st, w, h, r);
  if (!st.outline && !st.subFont && drawBrandSign(c, w, h, st, font)) return;
  if (st.sign === 'marquee') {
    const f = fit(c, st.text.toUpperCase(), 'bebas', w * 0.92, h * 0.84, 0.1, 2);
    c.fillStyle = '#1a1a1a'; eachLine(c, f, 'bebas', w / 2, h / 2, (l, x, y) => c.fillText(l, x, y));
    return;
  }
  const names = sharedNames(st.text);
  if (names) return drawShared(c, w, h, st, names);
  const narrow = w / h < 2.2;
  const padX = Math.min(h * (st.sign === 'painted' ? 0.28 : 0.22), w * 0.05);
  if (narrow && st.icon !== 'none' && st.icon !== 'mono') {
    icon(c, st.icon, w / 2, h * 0.3, Math.min(w, h) * 0.38, iconColor(st), st.bg);
    lettering(c, st, fit(c, st.text, st.font, w - padX * 2, h * 0.36, 0, 3), w / 2, h * 0.7);
    return;
  }
  const bottom = st.sign === 'lightbox' ? h * 0.08 : 0, subH = st.sub ? h * 0.25 : 0, inner = h * (st.sign === 'painted' ? 0.76 : 0.86) - bottom - subH;
  const room = w - padX * 2, i0 = Math.min(h * 0.68, w * 0.15);
  const bare = fit(c, st.text, st.font, room, inner, st.track, 2), beside = fit(c, st.text, st.font, room - i0 - h * 0.2, inner, st.track, 2);
  const hasIcon = st.icon !== 'none' && w > h * 3 && (st.chain || beside.size > bare.size * 0.85);
  const isz = hasIcon ? i0 : 0, gap = hasIcon ? h * 0.2 : 0, f = hasIcon ? beside : bare;
  const total = f.width + isz + gap, x0 = (w - total) / 2, cx = x0 + isz + gap + f.width / 2, top = (h - bottom - inner - subH) / 2;
  if (hasIcon) icon(c, st.icon, x0 + isz / 2, (h - bottom) / 2, isz, iconColor(st), st.bg, initial(st.text));
  lettering(c, st, f, cx, top + inner / 2);
  if (st.sub) {
    const sk = st.subFont ?? 'soft', sf = fit(c, st.subFont ? st.sub : st.sub.toUpperCase(), sk, Math.max(f.width, (w - isz) * 0.6), subH * (st.subFont ? 0.95 : 0.8), st.subFont ? 0 : 0.12, 1);
    c.fillStyle = contrast(st.accent, st.bg) > (bareLetters ? 1.5 : 3) ? st.accent : st.fg;
    eachLine(c, sf, sk, cx, top + inner + subH * 0.55, (l, x, y) => c.fillText(l, x, y));
  }
}

function drawMarquee(c: C2, w: number, h: number, st: Style, r: Rng) {
  vgrad(c, w, h, shade(st.bg, 0.05), shade(st.bg, -0.06));
  c.fillStyle = luma(st.bg) > 0.3 ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.1)';
  for (let i = 1; i < 3; i++) c.fillRect(0, (h * i) / 3, w, Math.max(1, h * 0.008));
  const rr = runsOf(st), k = st.marquee?.font ?? 'bebas';
  if (rr) { drawRuns(c, w, h, { ...st, sign: 'marquee' }, rr, r, false); return; }
  const subH = st.sub ? h * 0.26 : 0, f = fit(c, st.marquee?.font ? st.text : st.text.toUpperCase(), k, w * 0.92, (h - subH) * 0.84, 0.1, 2);
  lettering(c, { ...st, font: k }, f, w / 2, (h - subH) / 2 + subH * 0.1);
  if (st.sub) {
    const sk = st.subFont ?? k, sf = fit(c, st.subFont ? st.sub : st.sub.toUpperCase(), sk, w * 0.86, subH * 0.75, 0.08, 1);
    c.fillStyle = st.fg; eachLine(c, sf, sk, w / 2, h - subH * 0.7, (l, x, y) => c.fillText(l, x, y));
  }
}

export const glassBacked = (st: Style) => !!st.mark || st.vertical === 'rotated';

export function drawGlassName(c: C2, w: number, h: number, st0: Style) {
  if (drawArt(c, w, h, st0, font, true)) return;
  const st: Style = { ...st0, sign: 'marquee' };
  if (glassBacked(st)) return drawArranged(c, w, h, { ...st, sign: 'channel' }, mulberry(1));
  if (st.vertical) return drawStack(c, w, h, st, st.text);
  const rr = runsOf(st);
  if (rr) return drawRuns(c, w, h, st, rr, mulberry(1), false);
  const subH = st.sub ? h * 0.28 : 0, f = fit(c, st.text, st.font, w * 0.94, (h - subH) * 0.86, st.track, 3);
  lettering(c, st, f, w / 2, (h - subH) / 2 + subH * 0.1);
  if (st.sub) {
    const sk = st.subFont ?? 'soft', sf = fit(c, st.subFont ? st.sub : st.sub.toUpperCase(), sk, w * 0.92, subH * 0.75, st.subFont ? 0 : 0.08, 1);
    c.fillStyle = st.fg; eachLine(c, sf, sk, w / 2, h - subH * 0.6, (l, x, y) => c.fillText(l, x, y));
  }
}

const runsOf = (st: Style) => (st.runs?.length && st.runs.map((q) => q.text).join('').replace(/\n/g, ' ') === st.text ? st.runs : undefined);

function measureRuns(c: C2, st: Style, runs: Run[]) {
  const lines: { w: number; h: number; parts: { q: Run; t: string; k: FontKey; w: number }[] }[] = [];
  let cur: (typeof lines)[number] = { w: 0, h: 0, parts: [] };
  lines.push(cur);
  for (const q of runs) cased(q.text, q.font ?? st.font).split('\n').forEach((t, i) => {
    if (i) lines.push((cur = { w: 0, h: 0, parts: [] }));
    if (!t) return;
    const k = q.font ?? st.font;
    c.font = font(k, 100 * q.scale);
    const w = spaced(c, t, st.track * 100 * q.scale);
    cur.parts.push({ q, t, k, w }); cur.w += w; cur.h = Math.max(cur.h, q.scale * 72);
  });
  c.letterSpacing = '0px';
  const full = lines.filter((l) => l.parts.length);
  return { lines: full, w: Math.max(1, ...full.map((l) => l.w)), h: Math.max(1, full.reduce((s, l, i) => s + l.h * (i ? 1.6 : 1), 0)) };
}

function drawRuns(c: C2, w: number, h: number, st: Style, runs: Run[], r: Rng, back = true) {
  if (back) ground(c, st, w, h, r);
  const m = measureRuns(c, st, runs), subH = st.sub ? h * 0.25 : 0;
  const k = Math.min((w * 0.9) / m.w, ((h - subH) * 0.64) / m.h);
  let y = (h - subH - m.h * k) / 2;
  m.lines.forEach((l, i) => {
    y += l.h * k * (i ? 1.6 : 1);
    let x = (w - l.w * k) / 2;
    for (const p of l.parts) {
      const pw = p.w * k;
      lettering(c, { ...st, font: p.k }, { lines: [p.t], size: 100 * p.q.scale * k, width: pw, track: st.track * 100 * p.q.scale * k, lh: p.q.scale * 100 * k }, x + pw / 2, y - 36 * p.q.scale * k, p.q.color ?? st.fg);
      x += pw;
    }
  });
  if (st.sub) {
    const sk = st.subFont ?? 'soft', sf = fit(c, st.subFont ? st.sub : st.sub.toUpperCase(), sk, w * 0.8, subH * 0.7, st.subFont ? 0 : 0.12, 1);
    c.fillStyle = contrast(st.accent, st.bg) > 3 ? st.accent : st.fg;
    eachLine(c, sf, sk, w / 2, h - subH * 0.62, (l, x, yy) => c.fillText(l, x, yy));
  }
}

const stackOf = (t: string) => [...t.trim().replace(/\s+/g, ' ')].map((l) => (l === ' ' ? '' : l));

function drawStack(c: C2, w: number, h: number, st: Style, text: string) {
  const k: FontKey = ['script', 'vintage', 'hand', 'fraktur'].includes(st.font) ? 'serif' : st.font, S = { ...st, font: k };
  const ls = stackOf(text), units = ls.reduce((n, l) => n + (l ? 1 : 0.4), 0) || 1, step = (h * 0.94) / units;
  const size = Math.min(fit(c, 'W', k, w * 0.72, 1e5, 0, 1).size, (step * 0.78) / ink(c, k, 'H'));
  let y = h * 0.03;
  for (const l of ls) {
    if (!l) { y += step * 0.4; continue; }
    lettering(c, S, { lines: [l], size, width: 0, track: 0, lh: size }, w / 2, y + step / 2); y += step;
  }
}

function drawArranged(c: C2, w: number, h: number, st: Style, r: Rng) {
  if (st.vertical === 'rotated') {
    c.save(); c.translate(w / 2, h / 2); c.rotate(Math.PI / 2); c.translate(-h / 2, -w / 2);
    drawFascia(c, h, w, { ...st, vertical: undefined }); c.restore();
    return;
  }
  if (!bareLetters) { c.fillStyle = st.bg; c.fillRect(0, 0, w, h); grain(c, w, h, r, 0.025, 30); }
  const glyph: IconKey = st.icon === 'none' ? 'mono' : st.icon, ic = iconColor(st);
  if (st.mark === 'only') icon(c, glyph, w / 2, h / 2, Math.min(w, h) * 0.92, ic, st.bg, initial(st.text));
  else if (st.vertical) drawStack(c, w, h, st, st.text);
  else {
    const s = Math.min(w * 0.9, h * 0.68);
    icon(c, glyph, w / 2, s / 2 + h * 0.03, s, ic, st.bg, initial(st.text));
    lettering(c, st, fit(c, st.text, st.font, w * 0.92, h - s - h * 0.1, st.track, 2), w / 2, (s + h * 0.05 + h) / 2);
  }
}

function drawShared(c: C2, w: number, h: number, st0: Style, names: string[]) {
  const st: Style = st0.font === 'black' || st0.font === 'fat' ? { ...st0, font: 'cond' } : st0;
  names = names.map((n) => cased(n.toUpperCase(), st.font));
  const size = Math.min(...names.map((n) => fit(c, n, st.font, 1e5, h * 0.8, 0, 1).size));
  const widths = names.map((n) => { c.font = font(st.font, size); return spaced(c, n, 0); }), gap = size * 0.9;
  const total = widths.reduce((a, b) => a + b, 0) + gap * (names.length - 1), k = Math.min(1, (w * 0.94) / total);
  let x = (w - total * k) / 2;
  names.forEach((n, i) => {
    const nw = widths[i] * k;
    lettering(c, st, { lines: [n], size: size * k, width: nw, track: 0, lh: size * k }, x + nw / 2, h / 2);
    x += nw;
    if (i < names.length - 1) { c.fillStyle = contrast(st.accent, st.bg) > 2.5 ? st.accent : st.fg; c.fillRect(x + (gap * k) / 2 - 1, h * 0.28, Math.max(1.5, h * 0.03), h * 0.44); x += gap * k; }
  });
}

export function shortName(st: Style) {
  if (st.short) return st.short;
  let t = st.text.replace(/\n/g, ' ');
  if (t.length <= 14) return t;
  const cut = t.split(/\s+(?:&|and|at|of the)\s+/i)[0];
  if (cut.length >= 4) t = cut;
  const ws = t.split(/\s+/);
  while (t.length > 16 && ws.length > 1) { ws.pop(); while (ws.length > 1 && /^(&|and|of|the|a|on)$/i.test(ws[ws.length - 1])) ws.pop(); t = ws.join(' '); }
  return t;
}

export function bladeColumns(st: Style): string[][] {
  if (!st.stack) return [tallLetters0(st)];
  const t = (st.bladeText?.trim() || st.text).toUpperCase().trim(), n = st.stack.cols ?? 1;
  const split = t.split(/\s*[|\n]\s*/).filter(Boolean);
  let parts = n > 1 && split.length === n ? split : [split.join(' ')];
  if (n > 1 && parts.length === 1) {
    const ws = parts[0].split(/\s+/), all = [...parts[0].replace(/\s+/g, '')];
    const each = Math.ceil(parts[0].length / n);
    parts = [];
    if (ws.length >= n) { for (const w of ws) { const l = parts.length - 1; if (l < 0 || (parts[l].length + w.length > each && parts.length < n)) parts.push(w); else parts[l] += ` ${w}`; } }
    if (parts.length < n) { const k = Math.ceil(all.length / n); parts = Array.from({ length: n }, (_, i) => all.slice(i * k, (i + 1) * k).join('')); }
  }
  return parts.map((q) => [...q.replace(/\s+/g, ' ')].slice(0, 24).map((l) => (l === ' ' ? '' : l)));
}
const unitsOf = (l: string[]) => l.reduce((n, c) => n + (c ? 1 : 0.5), 0) || 1;
export const bladeText = (st: Style) => (st.bladeText && st.bladeText.length <= 20 ? st.bladeText : shortName(st));
const tallLetters0 = (st: Style) => [...(bladeText(st).length > 9 ? bladeText(st).split(/\s+/).sort((a, b) => b.length - a.length)[0] : bladeText(st)).toUpperCase().replace(/\s+/g, '')].slice(0, 9);

export const tallLetters = (st: Style) => (st.stack ? Array<string>(Math.ceil(Math.max(...bladeColumns(st).map(unitsOf)) + (st.stack.head ? 1.3 : 0))).fill('') : tallLetters0(st));

export function drawBlade(c: C2, w: number, h: number, st: Style, shape: 'round' | 'rect' | 'tall') {
  const s: Style = st.sign === 'marquee' ? { ...st, sign: 'channel' } : st.sign === 'lightbox' ? { ...st, sign: 'channel' } : st;
  ground(c, s, w, h, mulberry(s.seed + 1));
  const name = bladeText(s), ic = iconColor(s), glyph: IconKey = s.icon === 'none' ? 'mono' : s.icon;
  const k: FontKey = s.font === 'thin' ? 'geo' : s.font === 'black' && name.length > 8 ? 'cond' : s.font;
  const S = { ...s, font: k };
  if (shape === 'round') {
    c.strokeStyle = ic; c.lineWidth = w * 0.03; c.beginPath(); c.arc(w / 2, h / 2, w * 0.43, 0, Math.PI * 2); c.stroke();
    const f = fit(c, name, k, w * 0.7, h * 0.5, 0, 3);
    if ((s.chain && s.icon !== 'none' && !s.bladeText) || f.size < h * 0.09) { icon(c, glyph, w / 2, h / 2, w * 0.52, ic, s.bg, initial(s.text)); return; }
    if (s.icon !== 'none' && glyph !== 'mono' && name.length <= 9) {
      icon(c, glyph, w / 2, h * 0.35, w * 0.28, ic, s.bg);
      lettering(c, S, fit(c, name, k, w * 0.62, h * 0.27, 0, 2), w / 2, h * 0.65);
    } else lettering(c, S, f, w / 2, h / 2);
  } else if (shape === 'tall' && s.stack) {
    const cols = bladeColumns(s), tk: FontKey = ['script', 'vintage', 'hand', 'marker', 'fraktur'].includes(k) ? 'cond' : k, T = { ...s, font: tk };
    const top = s.stack.head ? Math.min(h * 0.2, w * 0.32) : 0, cw = (w * 0.9) / cols.length, rows = Math.max(...cols.map(unitsOf));
    if (top) lettering(c, T, fit(c, s.stack.head!.toUpperCase(), tk, w * 0.86, top * 0.8, 0, 1), w / 2, h * 0.03 + top / 2);
    const step = (h * 0.94 - top) / rows, size = Math.min(fit(c, 'W', tk, cw * 0.82, 1e4, 0, 1).size, (step * 0.9) / ink(c, tk, 'H'));
    cols.forEach((l, j) => {
      let y = h * 0.03 + top + ((rows - unitsOf(l)) * step) / 2;
      for (const ch of l) { const u = ch ? step : step / 2; if (ch) lettering(c, T, { lines: [ch], size, width: 0, track: 0, lh: size }, w * 0.05 + cw * (j + 0.5), y + u / 2); y += u; }
    });
  } else if (shape === 'tall') {
    const letters = tallLetters(s), tk: FontKey = ['script', 'vintage', 'hand', 'marker', 'fraktur'].includes(k) ? 'cond' : k;
    const step = (h * 0.92) / letters.length, size = Math.min(fit(c, 'W', tk, w * 0.74, 1e4, 0, 1).size, (step * 0.92) / ink(c, tk, 'H'));
    letters.forEach((l, i) => lettering(c, { ...s, font: tk }, { lines: [l], size, width: 0, track: 0, lh: size }, w / 2, h * 0.04 + step * (i + 0.5)));
  } else if (s.icon !== 'none' && glyph !== 'mono' && name.length <= 10) {
    icon(c, glyph, w / 2, h * 0.3, h * 0.32, ic, s.bg);
    lettering(c, S, fit(c, name, k, w * 0.82, h * 0.38, 0, 2), w / 2, h * 0.7);
  } else lettering(c, S, fit(c, name, k, w * 0.86, h * 0.78, 0, 3), w / 2, h / 2);
}

export function drawValance(c: C2, w: number, h: number, st: Style) {
  c.fillStyle = st.awningColor; c.fillRect(0, 0, w, h);
  const f = fit(c, st.text.replace(/\n/g, ' '), st.font === 'thin' ? 'geo' : st.font, w * 0.84, h * 0.7, 0.06, 1);
  c.fillStyle = contrast(st.fg, st.awningColor) > 3 ? st.fg : readableOn(st.awningColor);
  eachLine(c, f, st.font === 'thin' ? 'geo' : st.font, w / 2, h / 2, (l, x, y) => c.fillText(l, x, y));
}

const SPECIALS: Partial<Record<Style['kind'], string[]>> = {
  cafe: ['Fresh espresso', 'Latte special', 'Cold brew'], boba: ['Brown sugar boba', 'Taro milk tea', 'Matcha latte'], restaurant: ["Today's special", 'Lunch is served', 'Come on in!'],
  asian: ['Lunch special', 'Dine in · Takeout', 'House special'], fastfood: ['Lunch combo', 'Order ahead', 'Hot & fresh'], pizza: ['Slices today', 'Lunch special', '2 slices + drink'],
  bar: ['Happy hour', 'Game day!', 'Daily specials'], bakery: ['Fresh baked', 'Pastries today', 'Warm croissants'], dessert: ["Today's flavors", 'Two scoops', 'Treat yourself'],
  books: ['New arrivals', 'Come browse'], apparel: ['New arrivals', 'Sale inside'], salon: ['Walk-ins welcome', 'Book today'], flowers: ['Fresh flowers'],
};

export function drawChalk(c: C2, w: number, h: number, st: Style) {
  const r = mulberry(st.seed + 7);
  c.fillStyle = '#23272a'; c.fillRect(0, 0, w, h);
  for (let i = 0; i < 14; i++) { c.fillStyle = 'rgba(255,255,255,0.035)'; c.beginPath(); c.ellipse(r() * w, r() * h, w * 0.3, h * 0.06, r() - 0.5, 0, 7); c.fill(); }
  const tint = pick(r, ['#ffe08a', '#ffb3c7', '#a8e6cf', '#a9d6ff']);
  c.strokeStyle = 'rgba(255,255,255,0.5)'; c.lineWidth = Math.max(1, w * 0.015); c.strokeRect(w * 0.06, w * 0.06, w * 0.88, h - w * 0.12);
  const t = fit(c, shortName(st), 'hand', w * 0.78, h * 0.26, 0, 2);
  c.fillStyle = '#f4f1ea'; eachLine(c, t, 'hand', w / 2, h * 0.2, (l, x, y) => c.fillText(l, x, y));
  icon(c, st.icon === 'none' ? 'star' : st.icon, w / 2, h * 0.45, w * 0.26, tint, '#23272a', initial(st.text));
  const sp = fit(c, pick(r, (st.specials?.length ? st.specials : undefined) ?? SPECIALS[st.kind] ?? [`${kindLabel(st.kind)}`, 'Now open', 'Come on in']), 'hand', w * 0.78, h * 0.22, 0, 2);
  c.fillStyle = tint; eachLine(c, sp, 'hand', w / 2, h * 0.7, (l, x, y) => c.fillText(l, x, y));
  const o = fit(c, 'OPEN', 'marker', w * 0.5, h * 0.1, 0.1, 1);
  c.fillStyle = '#f4f1ea'; eachLine(c, o, 'marker', w / 2, h * 0.87, (l, x, y) => c.fillText(l, x, y));
}

export function drawNeon(c: C2, w: number, h: number, st: Style) {
  const r = mulberry(st.seed + 3);
  c.fillStyle = '#0b0b0e'; c.fillRect(0, 0, w, h);
  const words = st.kind === 'bar' ? ['BAR', 'OPEN', 'BEER', 'PUB'] : st.kind === 'pizza' ? ['PIZZA', 'OPEN'] : ['OPEN'];
  const word = pick(r, words), a = pick(r, ['#ff3b4e', '#ff4fa3', '#ff8a2a', '#43e07a']), b = pick(r, ['#3aa8ff', '#ffcf3a', '#3ae0d0']);
  c.save(); c.shadowColor = b; c.shadowBlur = h * 0.15; c.strokeStyle = b; c.lineWidth = h * 0.06;
  c.beginPath(); c.roundRect(w * 0.07, h * 0.12, w * 0.86, h * 0.76, h * 0.3); c.stroke(); c.stroke();
  const f = fit(c, word, 'soft', w * 0.66, h * 0.62, 0.08, 1);
  c.shadowColor = a; c.shadowBlur = h * 0.18; c.fillStyle = a; eachLine(c, f, 'soft', w / 2, h / 2, (l, x, y) => { c.fillText(l, x, y); c.fillText(l, x, y); });
  c.restore(); c.fillStyle = mixHex(a, '#ffffff', 0.55); eachLine(c, f, 'soft', w / 2, h / 2, (l, x, y) => c.fillText(l, x, y));
}

const EATS = new Set<string>(['cafe', 'boba', 'restaurant', 'asian', 'fastfood', 'pizza', 'bar', 'club', 'bakery', 'dessert']);
export function drawPoster(c: C2, w: number, h: number, st: Style, n = 0) {
  const r = mulberry(st.seed + 11 + n * 7);
  const paper = ['#efe9dc', '#e8d9a8', '#dfe6e8'][((st.seed >>> 4) + n) % 3];
  const own = luma(st.bg) > 0.6 ? (luma(st.accent) < 0.5 ? st.accent : st.fg) : st.bg;
  const words: Record<string, string[]> = { apparel: ['SALE', 'NEW IN', '30% OFF'], store: ['SALE', 'NEW IN'], electronics: ['5G', 'DEALS'], bank: ['WELCOME'], gym: ['JOIN TODAY'], grocery: ['FRESH'], fastfood: ['COMBO', 'NEW!'] };
  const mine = st.specials?.filter((s) => s.length <= 18) ?? [];
  const word = pick(r, mine.length && n !== 1 ? mine : [...(words[st.kind] ?? SPECIALS[st.kind] ?? ['WELCOME'])]).toUpperCase();
  const glyph: IconKey = st.icon === 'none' ? (EATS.has(st.kind) ? 'fork' : 'star') : st.icon, dot = contrast(st.accent, own) > 1.6 ? st.accent : st.fg;
  const say = (x: number, y: number, bw: number, bh: number, col: string, k: FontKey = 'bebas') => { const f = fit(c, word, k, bw, bh, 0.03, 2); c.fillStyle = col; eachLine(c, f, k, x, y, (l, a, b) => c.fillText(l, a, b)); };
  switch (((st.look ?? st.seed) + n) % 4) {
    case 0:
      c.fillStyle = own; c.fillRect(0, 0, w, h);
      c.fillStyle = dot; c.beginPath(); c.arc(w / 2, h * 0.4, w * 0.32, 0, 7); c.fill();
      icon(c, glyph, w / 2, h * 0.4, w * 0.36, readableOn(dot), dot, initial(st.text));
      say(w / 2, h * 0.82, w * 0.84, h * 0.22, readableOn(own));
      break;
    case 1:
      c.fillStyle = paper; c.fillRect(0, 0, w, h);
      say(w / 2, h * 0.25, w * 0.82, h * 0.3, own, 'fat');
      c.fillStyle = own; c.fillRect(0, h * 0.48, w, h * 0.52);
      icon(c, glyph, w / 2, h * 0.73, w * 0.42, readableOn(own), own, initial(st.text));
      break;
    case 2: {
      c.fillStyle = EATS.has(st.kind) ? '#f3eee2' : paper; c.fillRect(w * 0.04, h * 0.03, w * 0.92, h * 0.94);
      c.fillStyle = own; c.fillRect(w * 0.04, h * 0.03, w * 0.92, h * 0.2);
      say(w / 2, h * 0.13, w * 0.8, h * 0.13, readableOn(own), 'cond');
      c.fillStyle = 'rgba(40,36,32,0.55)';
      for (let i = 0; i < 9; i++) { const y = h * (0.31 + i * 0.07); c.fillRect(w * 0.14, y, w * (0.25 + r() * 0.3), h * 0.018); c.fillRect(w * 0.76, y, w * 0.1, h * 0.018); }
      break;
    }
    default:
      c.fillStyle = dot; c.fillRect(0, 0, w, h);
      c.fillStyle = own; c.beginPath(); c.moveTo(0, h * 0.7); c.lineTo(w, h * 0.5); c.lineTo(w, h); c.lineTo(0, h); c.fill();
      say(w / 2, h * 0.3, w * 0.86, h * 0.42, readableOn(dot), 'italic');
      icon(c, glyph, w * 0.7, h * 0.8, w * 0.26, readableOn(own), own, initial(st.text));
  }
  vgrad(c, w, h, 'rgba(255,255,255,0.08)', 'rgba(0,0,0,0.16)');
  c.fillStyle = 'rgba(240,235,220,0.6)'; c.fillRect(w * 0.4, 0, w * 0.2, h * 0.035);
}

export function drawNumber(c: C2, w: number, h: number, num: string, bg: string) {
  c.fillStyle = bg; c.fillRect(0, 0, w, h);
  const f = fit(c, num, 'soft', w * 0.8, h * 0.62, 0.06, 1);
  c.fillStyle = readableOn(bg); eachLine(c, f, 'soft', w / 2, h / 2, (l, x, y) => c.fillText(l, x, y));
}

export function drawVinyl(c: C2, w: number, h: number, st: Style) {
  const dark = luma(st.bg) < 0.35;
  const bg = dark ? st.bg : '#e9ecec', fg = dark ? st.fg : contrast(st.fg, bg) > 3 ? st.fg : '#22252a';
  c.fillStyle = bg; c.fillRect(0, 0, w, h);
  c.fillStyle = st.accent; c.fillRect(0, 0, w, h * 0.08); c.fillRect(0, h * 0.92, w, h * 0.08);
  const k: FontKey = st.font === 'thin' ? 'soft' : st.font, f = fit(c, st.text.replace(/\n/g, ' '), k, w * 0.88, h * 0.68, st.track, 2);
  c.fillStyle = contrast(fg, bg) < 4.5 ? mixHex(fg, readableOn(bg), 0.5) : fg; eachLine(c, f, k, w / 2, h / 2, (l, x, y) => c.fillText(l, x, y));
}

export function drawStrip(c: C2, w: number, h: number, st: Style) {
  c.fillStyle = '#ece9e1'; c.fillRect(0, 0, w, h);
  c.fillStyle = luma(st.bg) < 0.6 ? st.bg : luma(st.fg) < 0.6 ? st.fg : st.accent; c.fillRect(0, 0, h * 0.5, h);
  const f = fit(c, st.text.replace(/\n/g, ' '), 'soft', w - h * 0.9, h * 0.62, 0.02, 1);
  c.fillStyle = '#1d2024'; eachLine(c, f, 'soft', h * 0.75 + f.width / 2, h / 2, (l, x, y) => c.fillText(l, x, y));
}
