import type { UV } from '../mesher.ts';
import { part } from './stock-atlas.ts';
import type { Line } from './stock-goods.ts';
import { WHITE, type Pen } from './stock-pen.ts';
import { RETAIL, RETAIL_MAT, heightOf, runUV, type Cat, type Group, type Run } from './stock-retail.ts';

const RANGE: Partial<Record<Line, Cat[]>> = {
  remedies: ['pain', 'cold', 'vitamins', 'aid', 'stomach'], rx: ['rx', 'vitamins', 'rx', 'aid'], care: ['hair', 'oral', 'body', 'deo', 'rinse'], beauty: ['skin', 'makeup', 'hair'],
  household: ['tissue', 'clean', 'kitchen'], stationery: ['school', 'office', 'cards'], snacks: ['chips', 'candy'], chocolate: ['sweets', 'candy'],
  auto: ['heavy', 'parts', 'parts'], oil: ['fluids', 'parts'], tools: ['tools', 'fixings'], plumbing: ['fixings', 'tools'], bulbs: ['bulbs'], garden: ['garden'],
  devices: ['tech', 'techbig'], herb: ['herb'], moving: ['moving'],
};
export const rangeOf = (l: Line): Cat[] | undefined => RANGE[l];

export interface Level { y: number; room: number; cat: Cat }
const BOARD = 0.03, GAP = 0.025;

export function levels(range: readonly Cat[], v: number, y0: number, y1: number): Level[] {
  const need = (c: Cat) => heightOf(c) + GAP + BOARD, H = y1 - y0 + BOARD;
  const n = range.length, m = Math.min(n, 3), cats: Cat[] = [];
  let sum = 0;
  for (let i = 0; ; i++) {
    const c = range[(Math.abs(v) + ((i >> 1) % m)) % n];
    if (cats.length && sum + need(c) > H + 0.02) break;
    cats.push(c); sum += need(c);
  }
  cats.sort((p, q) => heightOf(q) - heightOf(p));
  const slack = (H - sum) / cats.length;
  let y = y0;
  return cats.map((cat) => { const room = need(cat) + slack - BOARD, l = { y, room, cat }; y += room + BOARD; return l; });
}

export const rowsIn = (range: readonly Cat[], h: number) => Math.max(1, Math.floor(h / (Math.max(...range.map(heightOf)) + 0.02 + BOARD)));

export function fitting(range: readonly Cat[], v: number, room: number): Cat {
  const ok = range.filter((c) => heightOf(c) <= room + 0.005), list = ok.length ? ok : [range.reduce((p, q) => (heightOf(q) < heightOf(p) ? q : p))];
  return list[Math.abs(v) % list.length];
}

const tall = (g: Group) => g.h * g.up;

const cursors = new WeakMap<Pen, Map<Cat, { all: [Run, number][]; at: number }>>();
function next(p: Pen, cat: Cat, v: number) {
  let m = cursors.get(p);
  if (!m) cursors.set(p, (m = new Map()));
  let c = m.get(cat);
  if (!c) { const all = RETAIL.by[cat].flatMap((r) => r.groups.map((_, i): [Run, number] => [r, i])); m.set(cat, (c = { all, at: p.n(v, 77) % all.length })); }
  return c;
}

export function priceTags(p: Pen, w: number, y: number, z: number, i = 0) {
  if (!p.fine) return;
  const n = Math.max(1, Math.round(w / 1.2)), s = w / n;
  for (let k = 0; k < n; k++) p.pic(RETAIL.tags[Math.abs(i + k) % 2], -w / 2 + (k + 0.5) * s, y - 0.035, z, s, 0.04, WHITE, RETAIL_MAT, 1, 1);
}

export function stockRun(p: Pen, cat: Cat, v: number, w: number, y: number, z: number, d: number, room: number, open = false) {
  const cur = next(p, cat, v), M = p.M, cheap = p.cheap, k = Math.min(1, room / heightOf(cat)), front = z + 0.02, deep = Math.max(0.04, Math.min(d - 0.04, 0.32));
  type Span = { r: Run; G: Group[]; w: number };
  const spans: Span[] = [];
  let left = w / k, s = 0;
  while (left > 0.04 && s < 40) {
    const [r, start] = cur.all[cur.at % cur.all.length], all = r.groups, most = Math.min(left, 0.5 + p.r(v, s + 90) * 0.7), G: Group[] = [];
    let i = start, sw = 0;
    for (let t = 0; t < all.length && all[i].w > left; t++) i = (i + 1) % all.length;
    for (let j = i; j < all.length; j++) {
      const g = all[j], n = Math.min(g.n, Math.floor((left - sw) / g.w));
      if (n < 1 || (G.length && sw + g.w * g.n > most && left - sw > 0.3)) break;
      G.push(n === g.n ? g : { ...g, n, uv: runUV(r, g.x, g.x + g.w * n, tall(g)) });
      sw += g.w * n;
      if (n < g.n) break;
    }
    s++;
    if (!G.length) break;
    cur.at += G.length;
    spans.push({ r, G, w: sw }); left -= sw;
  }
  const gap = spans.length ? Math.min(0.03, left / spans.length) : 0;
  let at = ((left - gap * spans.length) / 2) * k;
  for (const { r, G, w: sw } of spans) {
    const X = w / 2 - at - (gap * k) / 2, x0 = G[0].x, whole = runUV(r, x0, x0 + sw, r.h);
    const quad = (uv: UV, xa: number, ww: number, hh: number, zz: number, c = WHITE) => p.pic(uv, xa - (ww * k) / 2, y, zz, ww * k, hh * k, c, RETAIL_MAT, 0.8, 1);
    const cut = G.some((g) => !g.solid);
    if (!p.fine || open) {
      quad(whole, X, sw, r.h, front + 0.01);
      if (open && deep > 0.12) quad(whole, X, sw, r.h, front + deep * 0.7, 0xc8c8c8);
    } else {
      if (cut && deep > 0.12) for (const [o, c] of cheap ? [[0.14, 0x989898]] : [[0.1, 0xa8a8a8], [0.22, 0x808080]]) if (o < deep) quad(whole, X, sw, r.h, front + o, c);
      for (let q = 0; q < G.length; q++) {
        const g = G[q], gw = g.w * g.n, gh = tall(g), xa = X - (g.x - x0) * k, h1 = p.r(v * 7 + q, s + 300), h2 = p.r(v * 5 + q, s + 400);
        const zz = front + p.r(v * 7 + q, s) * 0.035;
        const each = g.form === 'card' ? 0.05 : Math.max(0.06, Math.min(0.3, g.w * 0.8)), reps = Math.max(1, Math.min(3, Math.round(Math.min(deep, 0.28) / each))), e = Math.min(each, deep), dd = e * reps;
        const lid = part(g.uv, 0, 0.9, 1, 0.97), one = part(g.uv, 0, 0, 1 / g.n, 1);
        const block = (uv: UV, x: number, bw: number, bh: number, z0: number, z1: number, right: boolean, lft: boolean, n = 1) => {
          quad(uv, x, bw, bh, z0);
          if (!g.solid) return;
          const top = y + bh * k, len = z1 - z0, st = len / n;
          M.quad(RETAIL_MAT, WHITE, [x, top, z0], [-bw * k, 0, 0], [0, 0, len], lid, 0.85, 0.6);
          for (let t = 0; t < n; t++) {
            if (right) M.quad(RETAIL_MAT, WHITE, [x, y, z0 + (t + 1) * st], [0, 0, -st], [0, bh * k, 0], one, 0.6, 0.78);
            if (lft) M.quad(RETAIL_MAT, WHITE, [x - bw * k, y, z0 + t * st], [0, 0, st], [0, bh * k, 0], one, 0.6, 0.78);
          }
        };
        const right = q === 0 || !cheap || (!G[q - 1].solid || tall(G[q - 1]) < gh - 0.03), lft = q === G.length - 1 || !cheap || (!G[q + 1].solid || tall(G[q + 1]) < gh - 0.03);
        const sides = cheap ? 1 : reps;
        if (g.form !== 'card' && g.n > 1 && h1 < 0.36) {
          const gone = g.n > 2 && h2 < 0.4 ? 2 : 1, keep = g.n - gone, back = Math.min(dd * 0.6, 0.08 + h2 * 0.1), flip = h2 > 0.5;
          const kept = part(g.uv, 0, 0, keep / g.n, 1), lost = part(g.uv, keep / g.n, 0, 1, 1), kw = g.w * keep, lw = g.w * gone;
          const kx = flip ? xa - lw * k : xa, lx = flip ? xa : xa - kw * k;
          block(kept, kx, kw, gh, zz, zz + dd, true, true);
          if (h2 < 0.85 || g.solid) {
            if (g.solid) block(lost, lx, lw, gh, zz + back, zz + dd, flip, !flip);
            else p.pic(lost, lx - (lw * k) / 2, y, zz + back, lw * k, gh * k, 0xc0c0c0, RETAIL_MAT, 0.8, 1);
          }
        } else if (g.up > 1 && g.solid && h1 < 0.62) {
          const low = g.h * (g.up - 1), m = Math.max(1, g.n - 1), f = (g.up - 1) / g.up;
          block(part(g.uv, 0, 0, 1, f), xa, gw, low, zz, zz + dd, true, true);
          const tx = xa - (h2 < 0.5 ? 0 : (gw - g.w * m) * k), tz = zz + 0.02 + h2 * 0.05, tw = g.w * m * k, ty = y + low * k, th = g.h * k, uv = part(g.uv, 0, f, m / g.n, 1), o1 = part(one, 0, f, 1, 1);
          p.pic(uv, tx - tw / 2, ty, tz, tw, th, WHITE, RETAIL_MAT, 0.85, 1);
          M.quad(RETAIL_MAT, WHITE, [tx, ty + th, tz], [-tw, 0, 0], [0, 0, zz + dd - tz], lid, 0.85, 0.6);
          M.quad(RETAIL_MAT, WHITE, [tx, ty, zz + dd], [0, 0, tz - zz - dd], [0, th, 0], o1, 0.6, 0.78);
          M.quad(RETAIL_MAT, WHITE, [tx - tw, ty, tz], [0, 0, zz + dd - tz], [0, th, 0], o1, 0.6, 0.78);
        } else if (!g.solid && g.form === 'bag' && h1 < 0.6) p.lean(g.uv, xa - (gw * k) / 2, y, zz, gw * k, gh * k, 0.03 + h2 * 0.05, WHITE, RETAIL_MAT);
        else if (h1 > 0.95 && g.form !== 'card' && !cut) continue;
        else block(g.uv, xa, gw, gh, zz, zz + dd, right || (q > 0 && p.r(v * 7 + q - 1, s + 300) > 0.95), lft || (q < G.length - 1 && p.r(v * 7 + q + 1, s + 300) > 0.95), sides);
      }
    }
    at += (sw + gap) * k;
  }
}
