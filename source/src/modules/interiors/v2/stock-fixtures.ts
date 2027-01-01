import type { Atlas } from '../atlas.ts';
import { css, inkOn, luma } from '../gen/brands-art.ts';
import { clamp } from '../geom.ts';
import { shade, type UV } from '../mesher.ts';
import { GLOW_MAT, cell, part } from './stock-atlas.ts';
import { body, carcass } from './stock-draw.ts';
import { plant, type Line } from './stock-goods.ts';
import { INK, Pen, STEEL, WHITE, mute } from './stock-pen.ts';
import { RETAIL, RETAIL_MAT, type Cat } from './stock-retail.ts';
import { levels, priceTags, rangeOf, stockRun } from './stock-retail-draw.ts';

type Canvas = Pick<Atlas, 'add'>;
const span = (i: number, n: number, w: number) => ((i + 0.5) / n - 0.5) * w;
const PAPER = 0xf2f2ee, RUBBER = 0x232427, DARK = 0x3a3c40;

export const RANGES: Record<string, Cat[]> = {
  pain: ['pain', 'stomach'], cold: ['cold', 'pain'], vita: ['vitamins', 'stomach'], aid: ['aid', 'cold'],
  hair: ['hair', 'body'], oral: ['oral', 'rinse', 'deo'], body: ['body', 'deo', 'hair'], skin: ['skin', 'makeup'], makeup: ['makeup', 'skin'],
  snacks: ['chips', 'candy'], candy: ['candy', 'sweets', 'chips'], pantry: ['pantry', 'chips'],
  home: ['tissue', 'kitchen'], clean: ['clean', 'kitchen'], cards: ['cards', 'office'], office: ['office', 'school', 'cards'], holiday: ['holiday', 'sweets'],
  parts: ['parts'], oil: ['fluids', 'lube'], tools: ['tools', 'fixings'], fixings: ['fixings'], bulbs: ['bulbs', 'fixings'], garden: ['garden'],
  quick: ['chips', 'candy', 'pantry'], road: ['fluids', 'pain', 'candy'],
  drinks: ['drinks'], paper: ['tissue'], cases: ['lube'], boxes: ['parts', 'heavy'],
};

export function words(A: Canvas, text: string, bg: number, aspect: number, scale: number, num = ''): UV {
  const H = 64, W = Math.round(Math.min(768, H * aspect)), fg = inkOn(bg, 0xffffff), k0 = Math.min(1, 512 / W) * scale;
  return A.add(`fx|${text}|${num}|${bg}|${W}`, Math.round(W * k0), Math.round(H * k0), (g, w, h) => {
    g.scale(w / W, h / H);
    g.fillStyle = css(bg); g.fillRect(-4, -4, W + 8, H + 8);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const say = (s: string, x: number, max: number, size: number, c: number) => {
      g.font = '700 40px Helvetica, Arial, sans-serif';
      const k = Math.min(size, (40 * max) / Math.max(1, g.measureText(s).width));
      g.font = `700 ${k.toFixed(1)}px Helvetica, Arial, sans-serif`; g.fillStyle = css(c); g.fillText(s, x, H / 2 + 2);
    };
    if (num) { g.fillStyle = css(fg); g.fillRect(5, 5, H - 10, H - 10); say(num, H / 2, H - 18, 40, bg); say(text, (W + H) / 2, W - H - 16, 36, fg); }
    else say(text, W / 2, W - 16, 46, fg);
  });
}
export const face = (p: Pen, uv: UV, x: number, y: number, z: number, w: number, h: number) => p.pic(uv, x, y, z, w, h, WHITE, 'sign', 1, 1);

export function board(p: Pen, uv: UV, c: number, x: number, y: number, z: number, w: number, h: number, both = true) {
  p.box(c, x, y, z, w, h, 0.05);
  face(p, uv, x, y + 0.01, z - 0.029, w - 0.02, h - 0.02);
  if (both) p.M.quad('sign', WHITE, [x - w / 2 + 0.01, y + 0.01, z + 0.029], [w - 0.02, 0, 0], [0, h - 0.02, 0], uv);
}

export function register(p: Pen, x: number, y: number, z: number) {
  p.box(INK, x, y, z, 0.18, 0.02, 0.16); p.box(DARK, x, y, z, 0.05, 0.16, 0.05);
  p.box(INK, x, y + 0.12, z, 0.4, 0.28, 0.035, 'gloss');
  p.M.quad(GLOW_MAT, WHITE, [x - 0.185, y + 0.135, z + 0.021], [0.37, 0, 0], [0, 0.25, 0], cell('laptop', 1), 0.6);
  p.box(DARK, x + 0.36, y, z - 0.2, 0.04, 0.1, 0.04);
  p.box(INK, x + 0.36, y + 0.1, z - 0.2, 0.1, 0.14, 0.05);
  p.lean(cell('phone', 2), x + 0.36, y + 0.13, z - 0.23, 0.08, 0.09, 0.004, 0xc0c0c0, GLOW_MAT);
}

function stack(p: Pen, cat: Cat, k: number, x: number, y: number, z: number, w: number, H: number, d: number) {
  const all = RETAIL.by[cat].flatMap((r) => r.groups).filter((g) => g.solid && g.form !== 'card' && g.form !== 'tray');
  const big = all.filter((g) => g.h >= 0.1), G = big.length ? big : all.length ? all : RETAIL.by.drinks[0].groups;
  const g = G[Math.abs(k * 7 + 3) % G.length];
  const uv = part(g.uv, 0, 0, 1 / g.n, 1 / g.up), n = Math.max(1, Math.floor(w / g.w)), up = Math.max(1, Math.floor(H / g.h)), m = Math.max(1, Math.round(d / Math.max(0.14, g.w * 0.7)));
  const per = Math.min(g.n, Math.max(1, Math.ceil(0.4 / g.w))), rows = Math.min(g.up, Math.max(1, Math.ceil(0.3 / g.h)));
  const W = n * g.w, T = up * g.h, X = x + W / 2, Z = z - d / 2, M = p.M;
  for (let j = 0; j < up; j += rows) {
    const r = Math.min(rows, up - j), hh = r * g.h, yy = y + j * g.h;
    for (let i = 0; i < n; i += per) {
      const q = Math.min(per, n - i), ww = q * g.w, u = part(g.uv, 0, 0, q / g.n, r / g.up);
      M.quad(RETAIL_MAT, WHITE, [X - i * g.w, yy, Z], [-ww, 0, 0], [0, hh, 0], u, 0.85, 1);
      M.quad(RETAIL_MAT, WHITE, [X - W + i * g.w, yy, Z + d], [ww, 0, 0], [0, hh, 0], u, 0.85, 1);
    }
    const s = part(g.uv, 0, 0, 1 / g.n, r / g.up);
    for (let i = 0; i < m; i++) {
      M.quad(RETAIL_MAT, WHITE, [X, yy, Z + d - (i * d) / m], [0, 0, -d / m], [0, hh, 0], s, 0.7, 0.85);
      M.quad(RETAIL_MAT, WHITE, [X - W, yy, Z + (i * d) / m], [0, 0, d / m], [0, hh, 0], s, 0.7, 0.85);
    }
  }
  M.quad(RETAIL_MAT, WHITE, [X, y + T, Z], [-W, 0, 0], [0, 0, d], part(uv, 0.1, 0.9, 0.9, 0.96), 0.9, 0.9);
  return y + T;
}

function gift(p: Pen, x: number, y: number, z: number, s: number, k: number) {
  const c = [0xb01e28, 0x1e6a3a, 0xc8a040, 0xe8e4dc, 0x2a4a7a][k % 5], r = k % 5 === 2 ? 0xb01e28 : 0xe8c860, h = s * (0.6 + (k % 3) * 0.2);
  p.box(c, x, y, z, s, h, s); p.box(r, x, y, z, s + 0.006, h + 0.004, s * 0.16); p.box(r, x, y, z, s * 0.16, h + 0.006, s + 0.006);
  return y + h;
}

function tyre(p: Pen, x: number, y: number, z: number, r = 0.32, t = 0.2, rim = false) {
  p.tube(RUBBER, [x - t / 2, y + r, z], [x + t / 2, y + r, z], r, 'paint', p.fine ? 14 : 8);
  for (const e of [-1, 1]) {
    const X = x + e * t / 2, b = p.M.buf('paint');
    const n = p.fine ? 14 : 8, C: [number, number, number] = [0.02, 0.02, 0.022];
    const o = p.M.vert(b, X, y + r, z, e, 0, 0, 0, 0, C);
    for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2; p.M.vert(b, X, y + r + Math.cos(a) * r, z + Math.sin(a) * r, e, 0, 0, 0, 0, C); if (i) b.idx.push(...(e > 0 ? [o, o + i, o + i + 1] : [o, o + i + 1, o + i])); }
    if (rim) p.tube(0xa8acb2, [X, y + r, z], [X + e * 0.012, y + r, z], r * 0.6, 'metal', 10);
  }
}
function wheel(p: Pen, x: number, y: number, z: number, r = 0.32) {
  p.tube(RUBBER, [x, y, z + 0.1], [x, y, z - 0.1], r, 'paint', p.fine ? 16 : 10);
  const disc = (c: [number, number, number], rr: number, zz: number, m: 'paint' | 'metal') => {
    const b = p.M.buf(m), n = p.fine ? 16 : 10, o = p.M.vert(b, x, y, zz, 0, 0, -1, 0, 0, c);
    for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2; p.M.vert(b, x + Math.cos(a) * rr, y + Math.sin(a) * rr, zz, 0, 0, -1, 0, 0, c); if (i) b.idx.push(o, o + i + 1, o + i); }
  };
  disc([0.025, 0.025, 0.028], r, z - 0.1, 'paint'); disc([0.5, 0.52, 0.55], r * 0.62, z - 0.106, 'metal'); disc([0.03, 0.03, 0.035], r * 0.54, z - 0.11, 'paint');
  for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; p.rod(0xb8bcc2, [x, y, z - 0.12], [x + Math.cos(a) * r * 0.58, y + Math.sin(a) * r * 0.58, z - 0.12], 0.05); }
  disc([0.5, 0.52, 0.55], r * 0.16, z - 0.15, 'metal');
}

function battery(p: Pen, x: number, y: number, z: number, k: number) {
  const runs = RETAIL.by.heavy[0].groups.filter((g) => g.form === 'battery'), g = runs[k % runs.length], uv = part(g.uv, 0, 0, 1 / g.n, 1);
  p.box(0x1e1f22, x, y, z, 0.27, 0.2, 0.18);
  p.pic(uv, x, y, z - 0.093, 0.27, 0.2, WHITE, RETAIL_MAT);
  if (p.fine) { p.box(0xc02a22, x - 0.09, y + 0.2, z - 0.05, 0.04, 0.025, 0.04); p.box(STEEL, x + 0.09, y + 0.2, z - 0.05, 0.03, 0.025, 0.03); }
}

function frameRack(p: Pen, c: number, w: number, h: number, d: number, ys: number[], beam = c) {
  for (const i of [-1, 1]) for (const j of [-1, 1]) p.box(c, i * (w / 2 - 0.03), 0, j * (d / 2 - 0.03), 0.06, h, 0.06, 'metal');
  for (const y of ys) { p.box(0x8a8c90, 0, y - 0.03, 0, w - 0.06, 0.03, d - 0.04, 'metal'); for (const j of [-1, 1]) p.box(beam, 0, y - 0.08, j * (d / 2 - 0.03), w - 0.06, 0.08, 0.04); }
}

function pallet(p: Pen, w: number, d: number) {
  p.box(0xb08a58, 0, 0.1, 0, w, 0.03, d, 'wood');
  for (const e of [-1, 0, 1]) p.box(0x9a7848, e * (w / 2 - 0.05), 0, 0, 0.09, 0.1, d, 'wood');
}

export function drawFixture(p: Pen, what: string, l: Line, v: number, w: number, h: number, d: number, c: number, text: string, A: Canvas, scale: number): boolean {
  const hw = w / 2, hd = d / 2;
  switch (what) {
    case 'rxdesk': {
      const top = Math.min(4.2, Math.max(2.6, +text || 3.0)), sh = clamp(top - 2.1, 0.5, 0.9), sw = Math.min(w, 8);
      body(p, 0xe8e6e0, w, 1.05, d, 0xf4f2ee);
      p.plain(c, 0, 0.55, -hd + 0.03, w - 0.06, 0.4);
      const n = Math.max(2, Math.round(w / 2));
      for (let i = 0; i < n; i++) {
        const x = span(i, n, w);
        register(p, x, 1.05, 0.08);
        if (i) { p.box(0xd8dce0, x - w / n / 2, 1.05, 0, 0.03, 0.6, d * 0.8, 'glass'); p.box(STEEL, x - w / n / 2, 1.65, 0, 0.04, 0.03, d * 0.8, 'metal'); }
        const lw = Math.min(1.3, w / n - 0.2);
        face(p, words(A, i === 0 ? 'Drop Off' : i === n - 1 ? 'Consultation' : 'Pick Up', c, lw / 0.28, scale), x, 0.61, -hd + 0.024, lw, 0.28);
        if (p.fine) for (let k = 0; k < 2; k++) p.box(PAPER, x - 0.45 - k * 0.18, 1.05, 0.15, 0.14, 0.22, 0.08);
      }
      for (const e of [-1, 1]) p.box(STEEL, e * (sw / 2 - 0.1), 1.05, hd - 0.1, 0.08, top - sh - 1.05, 0.08, 'metal');
      board(p, words(A, 'Pharmacy', c, sw / sh, scale), c, 0, top - sh, hd - 0.1, sw, sh);
      return true;
    }
    case 'rxwall': {
      p.box(0xd8d8d4, 0, 0, 0, w, 0.9, d); p.box(0xb8bcc0, 0, 0.9, 0, w, 0.04, d + 0.02, 'metal');
      p.box(0x9a9ea2, 0, 0.94, hd - 0.02, w, h - 0.94, 0.04);
      const nx = Math.max(2, Math.round(w / 0.3)), ny = Math.max(2, Math.round((h - 1.0) / 0.24)), cw = w / nx, ch = (h - 1.0) / ny;
      for (let j = 0; j <= ny; j++) p.box(0xc8c8c4, 0, 1.0 + j * ch - 0.02, 0.04, w, 0.02, d - 0.1);
      for (let i = 0; i <= nx; i++) p.box(0xc8c8c4, -hw + i * cw, 1.0, 0.04, 0.02, ny * ch, d - 0.1);
      for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
        const k = i * 13 + j * 7 + v;
        if (p.r(k) < 0.15) continue;
        p.box(p.r(k, 1) < 0.8 ? PAPER : mute(c, 0.5), -hw + (i + 0.5) * cw, 1.0 + j * ch, 0.06, cw * 0.7, ch * (0.6 + p.r(k, 2) * 0.25), 0.14);
      }
      if (p.fine) for (let i = 0; i < Math.round(w / 0.6); i++) p.plain(0xb8b8b4, span(i, Math.round(w / 0.6), w), 0.12, -hd - 0.003, 0.012, 0.74);
      return true;
    }
    case 'hatch': {
      const H = Math.max(2.4, +text || 2.6), n = Math.max(1, Math.round(w / 2.2)), s = w / n, head = Math.min(2.15, H - 0.4);
      p.box(0xdfe2e4, 0, 0, 0.05, w, 1.0, d - 0.1); p.box(0x8a9096, 0, 0, 0.05, w + 0.005, 0.1, d - 0.09);
      p.plain(mute(c, 0.25), 0, 0.72, -hd + 0.096, w, 0.14);
      p.box(0xc8b8a0, 0, 1.0, 0, w, 0.04, d, 'wood');
      const gz = -hd + 0.2;
      p.box(0xe8eaea, 0, head, gz, w, H - head, 0.12);
      const sh = Math.min(0.5, H - head - 0.08), sw = Math.min(w - 0.2, sh * 7);
      face(p, words(A, 'Pharmacy', c, sw / sh, scale), 0, head + (H - head - sh) / 2, gz - 0.065, sw, sh);
      p.M.quad('sign', WHITE, [-sw / 2, head + (H - head - sh) / 2, gz + 0.065], [sw, 0, 0], [0, sh, 0], words(A, 'Pharmacy', c, sw / sh, scale));
      for (let i = 0; i <= n; i++) p.box(0x9aa0a6, -hw + 0.03 + (i * (w - 0.06)) / n, 1.04, gz, 0.06, head - 1.04, 0.08, 'metal');
      for (let i = 0; i < n; i++) {
        const x = span(i, n, w), o = Math.min(0.9, s - 0.3), side = (s - o) / 2;
        for (const e of [-1, 1]) { p.box(WHITE, x + e * (o + side) / 2, 1.04, gz, side, head - 1.04, 0.01, 'glass'); p.box(0x9aa0a6, x + (e * o) / 2, 1.04, gz, 0.03, head - 1.04, 0.04, 'metal'); }
        p.box(WHITE, x, 1.36, gz, o, head - 1.36, 0.01, 'glass');
        p.box(0x9aa0a6, x, 1.34, gz, o, 0.03, 0.05, 'metal');
        p.box(STEEL, x, 1.04, gz, 0.45, 0.02, 0.36, 'metal');
        register(p, x - s * 0.2, 1.04, 0.15);
        if (s > 1.5) face(p, words(A, i % 2 ? 'Drop Off' : 'Prescription Pick Up', 0xf4f4f2, 4, scale), x, head - 0.3, gz - 0.012, Math.min(1.1, s - 0.3), Math.min(1.1, s - 0.3) / 4);
      }
      return true;
    }
    case 'screen': {
      const H = Math.max(2.4, +text || 2.6), head = Math.min(2.15, H - 0.4), n = Math.max(1, Math.round(w / 1.5));
      p.box(0xdfe2e4, 0, 0, 0, w, 1.0, d); p.box(0x8a9096, 0, 0, 0, w + 0.01, 0.1, d + 0.01);
      p.box(mute(c, 0.25), 0, 0.72, 0, w + 0.01, 0.14, d + 0.01); p.box(0xc8b8a0, 0, 1.0, 0, w, 0.04, d + 0.04, 'wood');
      p.box(0xe8eaea, 0, head, 0, w, H - head, 0.12);
      p.box(WHITE, 0, 1.04, 0, w, head - 1.04, 0.01, 'glass');
      for (let i = 0; i <= n; i++) p.box(0x9aa0a6, -hw + 0.03 + (i * (w - 0.06)) / n, 1.04, 0, 0.05, head - 1.04, 0.07, 'metal');
      return true;
    }
    case 'rxrack': case 'rxisle': {
      const two = what === 'rxisle';
      p.box(0xd4d8dc, 0, 0, 0, w, 0.85, d); p.box(0xc8ccd0, 0, 0.85, two ? 0 : hd - 0.02, w, h - 0.85, 0.04);
      for (const e of [-1, 1]) p.box(0xc8ccd0, e * (hw - 0.015), 0.85, 0, 0.03, h - 0.85, d);
      const dd = two ? hd - 0.02 : d - 0.04, z = -hd;
      for (const q of two ? [0, 2] : [0]) {
        p.side(q);
        const cols = Math.max(1, Math.round(w / 0.6));
        for (let i = 0; i < cols; i++) for (let j = 0; j < 3; j++) {
          const x = span(i, cols, w - 0.04), y = 0.12 + j * 0.24;
          p.plain(0xe8eaec, x, y, z - 0.003, (w - 0.04) / cols - 0.02, 0.22); p.plain(0x7a8088, x, y + 0.15, z - 0.006, 0.16, 0.02);
        }
        const rows = Math.max(2, Math.floor((h - 0.85) / 0.27)), st = (h - 0.85) / rows;
        for (let j = 0; j < rows; j++) {
          const y = 0.85 + j * st;
          if (j) p.box(0xc8ccd0, 0, y - 0.02, z + dd / 2, w - 0.06, 0.02, dd);
          if ((j + v + q) % 3 === 0) {
            const n = Math.max(2, Math.floor(w / 0.26)), col = [0x2a5a9a, 0xb83a3a, 0xd8a820, 0x3a7a5a, 0x8a9098][(j + v + q) % 5];
            for (let i = 0; i < n; i++) { const x = span(i, n, w - 0.08); p.box(col, x, y, z + dd / 2, (w - 0.08) / n - 0.02, 0.13, dd - 0.04); p.plain(PAPER, x, y + 0.04, z + 0.017, 0.1, 0.05); }
          } else stockRun(p, 'rx', v * 17 + j * 5 + q, w - 0.1, y, z, dd, st - 0.03);
        }
      }
      p.side(0);
      return true;
    }
    case 'rxbench': {
      p.box(0xd4d8dc, 0, 0, 0, w - 0.06, 0.88, d - 0.06); p.box(0xe8e4dc, 0, 0.88, 0, w, 0.04, d, 'gloss');
      const n = Math.max(1, Math.round(w / 1.3));
      for (const q of d > 0.9 ? [0, 2] : [0]) {
        p.side(q);
        const z = d > 0.9 ? -hd / 2 : 0;
        for (let i = 0; i < n; i++) {
          const x = span(i, n, w);
          p.sub(x, z, Math.PI, () => register(p, 0.15, 0.92, 0.1));
          p.box(0x3a7ac0, x + 0.3, 0.92, z - 0.05, 0.22, 0.015, 0.16);
          p.box(0x5a6a7a, x - 0.42, 0.92, z, 0.3, 0.1, 0.24);
          if (p.fine) for (let k = 0; k < 3; k++) p.cyl(0xd8801a, x + 0.22 + k * 0.06, 0.92, z + 0.12, 0.022, 0.09, 0.022, 6);
          p.plain(0x7a8088, x, 0.7, -hd + 0.027, 0.3, 0.02);
        }
      }
      p.side(0);
      return true;
    }
    case 'rxfridge': {
      const ih = h - 0.5;
      p.box(0xe8eaec, 0, 0, 0, w, 0.3, d); p.box(0xe8eaec, 0, h - 0.2, 0, w, 0.2, d); p.box(0xd0d4d8, 0, 0.3, hd - 0.04, w, ih, 0.08);
      for (const e of [-1, 1]) p.box(0xe8eaec, e * (hw - 0.035), 0.3, 0, 0.07, ih, d);
      p.plain(0x8a9498, 0, 0.3, hd - 0.085, w - 0.14, ih, 'glow');
      p.plain(0x2a5a9a, 0, h - 0.14, -hd - 0.004, w - 0.2, 0.08);
      for (let j = 0; j < 5; j++) { const y = 0.3 + (j * ih) / 5; if (j) p.box(STEEL, 0, y - 0.015, 0, w - 0.14, 0.015, d - 0.15, 'metal'); stockRun(p, 'rx', v * 9 + j, w - 0.2, y, -hd + 0.06, 0.3, ih / 5 - 0.03); }
      p.plain(WHITE, 0, 0.3, -hd + 0.01, w - 0.14, ih, 'glass');
      p.box(STEEL, hw - 0.1, 0.9, -hd - 0.03, 0.03, 0.45, 0.03, 'metal');
      return true;
    }
    case 'endcap': {
      const [range, say] = text.split('|'), R = RANGES[range] ?? rangeOf(l) ?? ['candy'];
      p.box(0x55575a, 0, 0, 0, w, 0.14, d); p.box(0xd8d8d4, 0, 0.14, hd - 0.02, w, h - 0.14, 0.04);
      for (const e of [-1, 1]) p.box(0xa8aaac, e * (hw - 0.015), 0.14, hd - 0.08, 0.03, h - 0.14, 0.16, 'metal');
      const cat = R[v % R.length];
      levels([cat], v, 0.14, h).forEach(({ y, room }, i) => {
        if (i) { p.box(0xe4e4e0, 0, y - 0.03, 0, w - 0.02, 0.03, d - 0.04); priceTags(p, w - 0.04, y, -hd + 0.016, i + 1); }
        stockRun(p, cat, v * 29 + i, w - 0.06, y, -hd + 0.02, d - 0.06, room);
      });
      for (const e of [-1, 1]) p.box(STEEL, e * hw * 0.6, h, hd - 0.04, 0.025, 0.08, 0.025, 'metal');
      board(p, words(A, say || 'Weekly Deals', c, w / 0.22, scale), c, 0, h + 0.06, hd - 0.04, w, 0.22);
      return true;
    }
    case 'aislesign': {
      const [num, say] = text.split('|'), sh = num ? 0.42 : 0.6;
      board(p, words(A, say ?? '', c, w / sh, scale, num), c, 0, 0, 0, w, sh);
      for (const e of [-1, 1]) if (h > sh) p.M.box('metal', 0x6a6a6a, e * w * 0.38, sh, 0, 0.015, h - sh, 0.015, 'tb');
      return true;
    }
    case 'season': {
      const kind = v % 3, [base, riser, say] = ([[0x7a1a20, 0x1e5a34, 'Holiday'], [0x6a2a4a, 0x8a7a68, 'Gift Ideas'], [0x1e4a6a, 0x8a2a30, 'Seasonal']] as [number, number, string][])[kind];
      p.box(base, 0, 0, 0, w, 0.5, d); p.box(0xe8e0d0, 0, 0.5, 0, w + 0.02, 0.03, d + 0.02);
      p.box(riser, 0, 0.53, 0, w - 0.3, 0.36, d * 0.36);
      for (const q of [0, 2]) {
        p.side(q);
        stockRun(p, kind === 1 ? 'sweets' : kind === 2 ? 'skin' : 'holiday', v * 11 + q, w - 0.1, 0.53, -hd + 0.01, d * 0.3, 0.34, true);
        face(p, words(A, say, base, 4, scale), 0, 0.14, -hd - 0.004, 1.0, 0.25);
      }
      p.side(0);
      if (kind < 2) for (let i = 0; i < 5; i++) { const x = span(i, 5, w - 0.4), t = gift(p, x, 0.89, 0, 0.24, i + v); if (i % 2 === 0) gift(p, x, t, 0, 0.17, i + 3); }
      else for (const e of [-1, 1]) stack(p, 'holiday', v + e + 3, (e * (w - 0.4)) / 4, 0.89, 0, (w - 0.44) / 2, e > 0 ? 0.46 : 0.3, d * 0.3);
      p.box(STEEL, 0, 0.89, 0, 0.03, 0.7, 0.03, 'metal');
      board(p, words(A, say, base, 3.5, scale), base, 0, 1.5, 0, 0.9, 0.26);
      return true;
    }
    case 'promo': {
      const R = RANGES[text] ?? ['tissue'], cat = R[v % R.length];
      pallet(p, w, d);
      const top = stack(p, cat, v, 0, 0.13, 0, w, 0.7 + (v % 3) * 0.12, d - 0.06);
      p.box(STEEL, 0, top, 0, 0.025, 0.25, 0.025, 'metal');
      board(p, words(A, ['Sale', '2 for $6', 'Save $2', 'Low Price'][v % 4], 0xe8c020, 2, scale), 0xe8c020, 0, top + 0.22, 0, 0.4, 0.2);
      return true;
    }
    case 'register': {
      const K = 0x4a4c50, top = 0.9;
      p.box(INK, 0, 0, 0.06, w - 0.1, 0.1, d - 0.3);
      p.box(K, 0, 0.1, 0.06, w - 0.04, top - 0.14, d - 0.24); p.box(0xd8d4cc, 0, top - 0.04, 0.06, w, 0.04, d - 0.16, 'gloss');
      p.box(c, 0, 0.62, 0.06, w - 0.03, 0.16, d - 0.23);
      p.box(INK, w * 0.2, top, 0.04, w * 0.5, 0.012, d * 0.5);
      register(p, -w * 0.22, top, 0.12);
      p.box(STEEL, -hw + 0.3, top, 0.2, 0.03, 0.35, 0.3, 'metal');
      p.sub(w * 0.18, 0, 0, () => {
        for (let j = 0; j < 3; j++) { const y = 0.14 + j * 0.24; p.box(0x8a8c90, 0, y - 0.02, -hd + 0.09, w * 0.55, 0.02, 0.18, 'metal'); stockRun(p, 'candy', v + j, w * 0.55 - 0.04, y, -hd, 0.16, 0.21); }
      });
      laneLight(p, A, c, text || '1', hw - 0.25, top, 0.2, scale);
      return true;
    }
    case 'tyres': {
      frameRack(p, DARK, w, h, d, []);
      const n = Math.floor((w - 0.1) / 0.25);
      for (let j = 0; j < 2; j++) {
        const y = 0.12 + j * 0.8;
        for (const e of [-1, 1]) p.box(c, 0, y, e * 0.18, w - 0.06, 0.05, 0.05);
        for (let i = 0; i < n; i++) if (p.r(i, j + v) > 0.12) tyre(p, span(i, n, w - 0.14), y + 0.02, 0);
      }
      if (h > 1.7) board(p, words(A, 'Tires', c, 4, scale), c, 0, h, 0, Math.min(1.4, w), 0.35);
      return true;
    }
    case 'wheels': {
      p.box(DARK, 0, 0, hd - 0.03, w, h, 0.06); p.box(DARK, 0, 0, 0, w, 0.2, d);
      const n = Math.max(1, Math.floor(w / 0.75));
      for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) wheel(p, span(i, n, w), 0.6 + j * 0.75, 0.02);
      board(p, words(A, 'Wheels & Tires', c, w / 0.3, scale), c, 0, h, hd - 0.05, w, 0.3, false);
      return true;
    }
    case 'batteries': {
      const two = d > 0.8, ys = [0.2, 0.62, 1.04];
      frameRack(p, DARK, w, 1.4, d, ys, c);
      const n = Math.floor((w - 0.1) / 0.32);
      for (const q of two ? [0, 2] : [0]) { p.side(q); ys.forEach((y, j) => { for (let i = 0; i < n; i++) if (p.r(i, j + q) > 0.1) battery(p, span(i, n, w - 0.12), y, -hd + 0.16, j + v + (i >> 2)); }); }
      p.side(0);
      for (const e of [-1, 1]) p.box(DARK, e * 0.5, 1.04, 0, 0.04, 0.5, 0.04, 'metal');
      board(p, words(A, 'Batteries', c, 4, scale), c, 0, 1.5, 0, 1.2, 0.3);
      return true;
    }
    case 'partsdesk': {
      body(p, c, w, 1.0, d, 0x9a9c9e);
      const n = Math.max(1, Math.round(w / 1.6));
      for (let i = 0; i < n; i++) { const x = span(i, n, w); register(p, x, 1.0, 0.1); if (i % 2) stack(p, 'parts', i, x - 0.5, 1.0, 0, 0.3, 0.25, 0.2); }
      const sw = Math.min(w - 0.4, 3.2);
      face(p, words(A, text || 'Parts Counter', c, sw / 0.4, scale), 0, 0.4, -hd + 0.03, sw, 0.4);
      return true;
    }
    case 'wipers': case 'pegwall': {
      const auto = what === 'wipers';
      p.box(DARK, 0, 0, 0, w, 0.5, d); p.box(auto ? 0x8a8e94 : 0xb89a70, 0, 0.5, hd - 0.02, w, h - 0.5, 0.04);
      stockRun(p, auto ? 'lube' : 'tools', v, w - 0.1, 0.5, -hd + 0.02, d - 0.08, 0.34);
      const z = hd - 0.1;
      if (auto) {
        const n = Math.floor(w / 2 / 0.13);
        for (let i = 0; i < n; i++) {
          const x = w / 4 + span(i, n, w / 2 - 0.1), col = [0xe8b418, 0x1f4a8a, 0xc02a22, 0x2a8a4a][(Math.floor(i / 3) + v) % 4], L = 0.55 + ((i + v) % 3) * 0.08;
          p.box(col, x, 1.0, z, 0.1, L + 0.2, 0.03); p.plain(0x1a1a1a, x, 1.05, z - 0.018, 0.03, L); p.plain(PAPER, x, 1.08 + L, z - 0.018, 0.08, 0.08);
        }
        for (let i = 0; i < 2; i++) {
          const x = -w / 4 + (i - 0.5) * (w / 4), col = [0x2a2a2c, 0x6a5a48, 0x4a4e56, 0x1e1e20][(i + v) % 4];
          for (let k = 0; k < 3; k++) p.box(shade(col, 1 + k * 0.15), x, 1.0 + k * 0.01, z + 0.04 - k * 0.05, w / 4 - 0.12, 0.8, 0.04);
          p.plain([0xc02a22, 0xe8b418][i], x, 1.55, z - 0.084, w / 4 - 0.12, 0.14);
        }
      } else {
        const nx = Math.max(2, Math.round(w / 0.6)), ny = Math.max(2, Math.round((h - 0.95) / 0.4)), ch = (h - 0.95) / ny;
        for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) p.pic(cell('pegs', v + i + j), span(i, nx, w - 0.08), 0.92 + j * ch, hd - 0.05, (w - 0.08) / nx, ch - 0.02);
      }
      board(p, words(A, auto ? 'Wipers & Mats' : 'Hand Tools', c, w / 0.3, scale), c, 0, h, hd - 0.05, w, 0.3, false);
      return true;
    }
    case 'lumber': {
      const n = 3;
      for (let i = 0; i < n; i++) { const x = span(i, n, w - 0.4); p.box(0x2a4a8a, x, 0, hd - 0.08, 0.1, h, 0.12); p.box(0x2a4a8a, x, 0, 0, 0.1, 0.1, d); }
      for (let j = 0; j < 4; j++) {
        const y = 0.1 + j * ((h - 0.3) / 4);
        if (j) for (let i = 0; i < n; i++) p.box(0xe07a1a, span(i, n, w - 0.4), y - 0.06, -0.05, 0.07, 0.06, d - 0.15);
        for (let k = 0; k < 4; k++) for (let m = 0; m < 3 - ((j + v) % 2); m++) p.box(shade([0xd8b888, 0xc8a070, 0xe0c8a0, 0xb08858][(j + v) % 4], 0.92 + ((k + m) % 3) * 0.06), (p.r(k, j * 3 + m) - 0.5) * 0.12, y + m * 0.09, span(k, 4, d - 0.25) - 0.08, w - 0.15, 0.085, (d - 0.25) / 4 - 0.01, 'wood');
      }
      return true;
    }
    case 'racking': {
      const R = RANGES[text] ?? rangeOf(l) ?? ['tools'], two = d > 1.2;
      const ys = [0.15, 0.62, 1.09, 1.56, 2.15];
      frameRack(p, 0x2a4a8a, w, h, d, ys, 0xe07a1a);
      for (const q of two ? [0, 2] : [0]) {
        p.side(q);
        for (let j = 0; j < 4; j++) {
          const dd = two ? hd : d;
          if (l === 'paint' && j % 2 === 0) { p.pic(cell('tins', v + j), -w / 4 + 0.03, ys[j], -hd + 0.08, w / 2 - 0.1, 0.24); p.pic(cell('tins', v + j + 1), w / 4 - 0.03, ys[j], -hd + 0.08, w / 2 - 0.1, 0.24); if (p.fine) for (const e of [-1, 1]) p.pic(cell('tins', v + j), e * (w / 4 - 0.03), ys[j] + 0.2, -hd + 0.2, w / 2 - 0.1, 0.18, 0xc8c8c8); }
          else stockRun(p, R[(j + v) % R.length], v * 13 + j + q * 7, w - 0.16, ys[j], -hd + 0.03, dd - 0.06, 0.38);
        }
      }
      p.side(0);
      const room = h - 2.2;
      if (two) { p.box(0xb8bab8, 0, 0.15, 0, w - 0.06, 1.95, 0.04); for (const e of [-1, 1]) p.box(0x9a9c9e, e * (hw - 0.02), 0.1, 0, 0.03, 2.0, d - 0.08); }
      if (room > 0.3) for (let i = 0; i < 2; i++) {
        const x = span(i, 2, w - 0.1);
        if ((i + v) % 3 === 0) p.sub(x, 0, 0, () => stack(p, R[0], v + i, 0, 2.15, 0, w / 2 - 0.2, Math.min(room, 0.8), d - 0.15));
        else for (let k = 0; k < 2; k++) for (let m = 0; m < Math.min(2, Math.floor(room / 0.4)); m++) p.pack(cell('carton', i + k + m + v), x + (k - 0.5) * (w / 4 - 0.06), 2.15 + m * 0.4, 0, w / 4 - 0.1, 0.39, d - 0.15, { back: true });
      }
      return true;
    }
    case 'paintbar': {
      const { ys, step } = carcass(p, 0x5a5e64, w, 0.95, d, hd, 2);
      ys.forEach((y, i) => { const n = Math.max(1, Math.round(w / 0.8)); for (let k = 0; k < n; k++) p.pic(cell('tins', v + i + k), span(k, n, w - 0.1), y, -hd + 0.04, (w - 0.1) / n, Math.min(0.24, step)); });
      p.box(0x5a5e64, 0, 0.95, hd - 0.02, w, h - 0.95, 0.04);
      p.pic(cell('chips'), 0, 1.05, hd - 0.045, w - 0.1, h - 1.1, WHITE, undefined, 0.95, 1);
      board(p, words(A, 'Paint', c, w / 0.3, scale), c, 0, h, hd - 0.05, w, 0.3, false);
      return true;
    }
    case 'handles': {
      if (v % 2) {
        p.box(DARK, 0, 0, 0, w, 0.1, d);
        for (let i = 0; i < 4; i++) {
          const x = span(i, 4, w), col = i % 2 ? 0xe07a1a : 0xb8bcc0, L = h - (i % 2) * 0.4;
          for (const e of [-1, 1]) p.rod(col, [x + e * 0.2, 0.1, -hd + 0.1], [x + e * 0.17, L, hd - 0.1], 0.05);
          for (let y = 0.4; y < L; y += 0.3) p.box(0xa8acb0, x, y, -hd + 0.1 + ((y - 0.1) / L) * (d - 0.2), 0.36, 0.03, 0.07, 'metal');
        }
        return true;
      }
      p.box(0x6a5a48, 0, 0, 0, w, 0.6, d, 'wood'); p.box(0x2a2420, 0, 0.6, 0, w - 0.08, 0.005, d - 0.08);
      for (let i = 0; i < 10; i++) {
        const x = span(i % 5, 5, w - 0.2), z = i < 5 ? -d / 5 : d / 5, L = 1.5 + p.r(i) * 0.3, col = [0x2a6a3a, 0xc02a22, 0x2a4a8a][i % 3];
        p.rod(0xc8a070, [x, 0.5, z], [x + 0.04, L, z], 0.035, 'wood');
        if (i % 3 === 0) { p.box(0x6a6e74, x + 0.04, L - 0.1, z, 0.22, 0.26, 0.02, 'metal'); p.box(0x6a6e74, x + 0.04, L + 0.16, z, 0.12, 0.05, 0.02, 'metal'); }
        else if (i % 3 === 1) { p.box(col, x + 0.04, L, z, 0.4, 0.03, 0.03); for (let k = 0; k < 7; k++) p.box(col, x - 0.14 + k * 0.06, L, z - 0.03, 0.015, 0.03, 0.08); }
        else { p.box(col, x + 0.04, L, z, 0.4, 0.04, 0.07); p.box(0x2a2a2a, x + 0.04, L + 0.04, z, 0.4, 0.1, 0.05); }
      }
      return true;
    }
    case 'bulk': {
      pallet(p, w, d);
      if (v % 2) for (let k = 0; k < 5; k++) for (let i = 0; i < 2; i++) p.pack(cell('garden', v + (k >> 2)), span(i, 2, w), 0.13 + k * 0.14, 0, w / 2 - 0.03, 0.135, d - 0.06, { back: true, lid: cell('garden', v) });
      else { p.box(0x6a5a48, 0, 0.13, 0, w, 0.5, d, 'wood'); for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) plant(p, span(i, 3, w), 0.63, span(j, 2, d), 0.45, i + j * 3 + v); }
      return true;
    }
    case 'smokewall': {
      p.box(DARK, 0, 0, 0, w, 0.95, d); p.box(0x2a2a2e, 0, 0.95, hd - 0.02, w, h - 0.95, 0.04);
      const lot = Math.min(0.9, w * 0.3);
      p.sub(-lot / 2, 0, 0, () => { for (let j = 0; j < 7 && 1.05 + j * 0.14 < h - 0.1; j++) stockRun(p, 'smokes', v + j * 3, w - lot - 0.1, 1.02 + j * 0.14, -hd + 0.1, 0.1, 0.13); });
      const lx = hw - lot / 2;
      p.box(0x1a1a1c, lx, 1.02, -hd + 0.2, lot - 0.04, 1.02, 0.19);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 6; j++) p.plain([0xd83a3a, 0x3aa04a, 0xe8c020, 0x3a6ad0, 0xa04ac0, 0xe87a2a][(i * 2 + j + v) % 6], lx + span(i, 4, lot - 0.1), 1.05 + j * 0.16, -hd + 0.1, (lot - 0.1) / 4 - 0.02, 0.13);
      board(p, words(A, 'Lottery', c, 3, scale), c, lx, h, 0, lot, lot / 3, false);
      return true;
    }
    case 'quickdesk': {
      body(p, DARK, w, 1.0, d, 0xd8d4cc);
      p.plain(c, 0, 0.78, -hd + 0.03, w - 0.04, 0.12);
      const n = w > 3 ? 2 : 1;
      for (let i = 0; i < n; i++) register(p, span(i, n, w * 0.7) + 0.3, 1.0, 0.1);
      p.sub(-w * 0.1, 0, 0, () => { for (let j = 0; j < 3; j++) stockRun(p, 'candy', v + j, w * 0.6, 0.12 + j * 0.21, -hd - 0.01, 0.05, 0.2); });
      const gx = -hw + 0.5;
      p.box(STEEL, gx, 1.0, 0, 0.7, 0.12, 0.45, 'metal');
      for (let i = 0; i < 7; i++) p.box(0x9a4a2a, gx - 0.27 + i * 0.09, 1.12, 0, 0.04, 0.04, 0.3);
      p.M.box('glass', WHITE, gx, 1.12, 0, 0.7, 0.3, 0.45, 'b');
      p.sub(hw - 0.4, -0.1, 0, () => { p.box(DARK, 0, 1.0, 0.08, 0.5, 0.45, 0.04); for (let j = 0; j < 2; j++) stockRun(p, 'candy', v + 5 + j, 0.48, 1.0 + j * 0.22, -0.05, 0.1, 0.2); });
      return true;
    }
    case 'hotcase': {
      p.box(DARK, 0, 0, 0, w, 0.85, d); p.box(STEEL, 0, 0.85, 0, w, 0.04, d, 'metal');
      p.plain(0x8a6a40, 0, 0.89, hd - 0.06, w - 0.1, 0.6, 'glow'); p.box(DARK, 0, 0.89, hd - 0.03, w, 0.65, 0.05);
      for (let j = 0; j < 3; j++) { const y = 0.92 + j * 0.19; p.box(STEEL, 0, y, 0, w - 0.1, 0.015, d - 0.15, 'metal'); for (let i = 0; i < 6; i++) p.lump([0xc88a3a, 0xa85a2a, 0xd8a850][j], span(i, 6, w - 0.2), y + 0.05, 0, 0.08, 0.04, 0.11, cell('crust'), 6); }
      p.M.box('glass', WHITE, 0, 0.89, 0, w - 0.04, 0.62, d - 0.06, 'b');
      board(p, words(A, 'Hot Food', c, w / 0.25, scale), c, 0, 1.51, 0, w, 0.25);
      return true;
    }
    case 'icechest':
      p.box(0xeef0f2, 0, 0, 0, w, h, d); p.plain(0x2a6ab8, 0, 0.2, -hd - 0.003, w, h - 0.5);
      face(p, words(A, 'ICE', 0x2a6ab8, 2.5, scale), 0, h * 0.45, -hd - 0.007, w - 0.3, (w - 0.3) / 2.5);
      p.plain(0x1a4a88, 0, 0.2, -hd - 0.006, 0.02, h * 0.45 - 0.2);
      for (const e of [-1, 1]) p.box(STEEL, e * 0.1, 0.4, -hd - 0.02, 0.03, 0.2, 0.03, 'metal');
      return true;
    default: return false;
  }
}

export function laneLight(p: Pen, A: Canvas, c: number, num: string, x: number, y: number, z: number, scale: number) {
  const uv = words(A, num, luma(c) > 0.8 ? 0x2a2a2e : c, 1, scale), bg = luma(c) > 0.8 ? 0x2a2a2e : c;
  p.box(STEEL, x, y, z, 0.05, 2.0 - y, 0.05, 'metal');
  p.box(bg, x, 2.0, z, 0.34, 0.34, 0.34);
  for (let q = 0; q < 4; q++) p.sub(x, z, (q * Math.PI) / 2, () => face(p, uv, 0, 2.02, -0.174, 0.3, 0.3));
}
