
import { PUMP, type Look } from '../fuel/look.ts';
import { annulus, back, bezel, blend, box, disc, front, moved, paint, print, rect, shape, shell, stroke, text, textWidth, type Face, type signLayout } from '../infra/fuel/details.ts';
import type { Kit } from '../infra/kit.ts';
import type { Pens } from '../infra/fuel/pens.ts';
import type { Offer, SignAd, Topper } from './fuel-island-data.ts';

const WHITE = 0xf2f1ec, INK = 0x1d1e21, FRAME = 0x2b2d30, ALU = 0xb9bdc1;
const LIFT = 0.006;

export const PAD = { w: 1.1, h: 0.12 };
export const BOLLARDS = { x: 0.45, r: 0.07, h: 1.3 };
export const BOARD = { w: 0.72, narrow: 0.6, y0: 0.14, y1: 1.3, d: 0.04 };
export const PLATE = { s: 0.38, gap: 0.06, shaft: 0.25 };
export const CLEARANCE = { w: 1.7, h: 0.26, drop: 0.06 };
export const BUMPER = { w: 1.0, d: 0.36, h: 0.38 };
export const TOPPER = { w: 1.0, d: 0.34, h: 0.62, lift: 0.04 };

const sides = (d: number, x = 0, y = 0): Face[] => [front(d, x, y), back(-d, x, y)];

export function columnPad(p: Pens, look: Look) {
  const k = p.solid, h = PAD.w / 2;
  k.paint('tinted', look.curb, 1.2, 0.3);
  box(k, -h, -0.4, -h, h, 0, h, p.lod ? 0 : 0.015);
}

export function bollards(p: Pens, c: number, z: number) {
  const k = p.solid, { x, r, h } = BOLLARDS;
  paint(k, 'painted', c, 1, 0.15);
  for (const s of [-1, 1]) {
    if (p.lod) { k.lathe(s * x, 0, z, [[r, -0.05], [r, h - 0.05], [0, h]], 5); continue; }
    k.lathe(s * x, 0, z, [[r, -0.1], [r, h - r], [r * 0.92, h - r * 0.62], [r * 0.71, h - r * 0.29], [r * 0.38, h - r * 0.08], [0, h]], 14);
  }
}

export function bumper(p: Pens, c: number) {
  const k = p.solid, { w, d, h } = BUMPER, hw = w / 2, hd = d / 2;
  paint(k, 'matte', c, 1, 0.05);
  if (p.lod) { box(k, -hw, 0, -hd, hw, h, hd); return; }
  shell(k, 0, 0, hw, hd, 0.05, [[-0.04, 0, 0.62], [h * 0.45, 0, 0.85], [h - 0.02, 0, 1.05], [h, 0.02, 1.15]], 3, 1, c);
  paint(p.trim, 'matte', c, 0.5, 0);
  for (const F of sides(hd)) {
    rect(p.trim, F, -hw + 0.05, h - 0.075, hw - 0.05, h - 0.067, LIFT);
    for (const u of [-0.32, 0.32]) disc(p.trim, F, u, 0.07, 0.014, 6, LIFT);
  }
}

export function topper(p: Pens, t: Topper) {
  const k = p.solid, q = p.trim, { w, d, h, lift } = TOPPER, hw = w / 2, hd = d / 2, y1 = lift + h;
  paint(k, 'painted', t.field, 1, 0.05);
  if (p.lod) { box(k, -hw, 0, -hd, hw, y1, hd); return; }
  box(k, -hw, lift, -hd, hw, y1, hd, 0.015, true);
  paint(k, 'steel', ALU, 1, 0.15);
  box(k, -hw - 0.006, y1 - 0.03, -hd - 0.006, hw + 0.006, y1 + 0.012, hd + 0.006, 0.005, true);
  for (const s of [-1, 1]) box(k, s * 0.3 - 0.04, -0.01, -0.1, s * 0.3 + 0.04, lift, 0.1);
  const iw = hw - 0.05, a = lift + 0.05, b = y1 - 0.07, pitch = (b - a) / Math.max(1, t.lines.length);
  for (const F of sides(hd)) {
    paint(q, 'lamp', t.field, 1, 1);
    rect(q, F, -iw, a, iw, b, LIFT);
    paint(q, 'lamp', t.ink, 1, 1);
    t.lines.forEach((s, i) => text(q, F, s, 0, b - pitch * (i + 0.5), pitch * (i ? 0.5 : 0.68), iw * 1.8, LIFT * 2, 0.22, 12));
  }
}

export function offerBoard(p: Pens, o: Offer, w = BOARD.w) {
  const k = p.solid, q = p.trim, { y0, y1, d } = BOARD, hw = w / 2, hd = d / 2;
  if (p.lod) {
    paint(k, 'matte', o.field, 1, 0);
    box(k, -hw, y0, -hd, hw, y1, hd);
    return;
  }
  paint(k, 'painted', FRAME, 1, 0.1);
  box(k, -hw, y0, -hd, hw, y1, hd, 0.006, true);
  paint(k, 'steel', ALU, 1, 0.15);
  for (const s of [-1, 1]) {
    const x = s * (hw - 0.12);
    box(k, x - 0.018, 0, -0.018, x + 0.018, y0, 0.018);
    box(k, x - 0.03, -0.05, -0.11, x + 0.03, 0.025, 0.11);
  }
  const m = 0.035, iw = hw - m, a = y0 + m, b = y1 - m, H = b - a, cut = a + H * 0.46;
  for (const F of sides(hd)) {
    paint(q, 'matte', o.field, 1, 0);
    rect(q, F, -iw, cut, iw, b, LIFT);
    paint(q, 'matte', o.band, 1, 0);
    rect(q, F, -iw, a, iw, cut, LIFT);
    paint(q, 'matte', o.ink, 1, 0);
    const rows = o.lines.length, pitch = (b - cut - 0.08) / Math.max(1, rows);
    o.lines.forEach((s, i) => text(q, F, s, 0, b - 0.04 - pitch * (i + 0.5), Math.min(0.13, pitch * 0.72), iw * 1.8, LIFT * 2, 0.22, 10));
    paint(q, 'matte', blend(o.band, WHITE, 0.45), 1, 0);
    shape(q, F, [[-iw, a], [iw, a], [iw, a + H * 0.1], [-iw, a + H * 0.2]], LIFT * 2);
    const can = (u: number, body: number, trim: number, l: number) => {
      const cw = Math.min(0.085, iw * 0.27), c0 = a + 0.07, c1 = cut - 0.06;
      paint(q, 'matte', body, 1, 0);
      shape(q, F, [[u - cw * 0.85, c0], [u + cw * 0.85, c0], [u + cw, c0 + 0.025], [u + cw, c1 - 0.03], [u + cw * 0.82, c1], [u - cw * 0.82, c1], [u - cw, c1 - 0.03], [u - cw, c0 + 0.025]], l);
      paint(q, 'matte', trim, 1, 0);
      shape(q, F, [[u - cw, c0 + 0.12], [u + cw, c0 + 0.2], [u + cw, c0 + 0.27], [u - cw, c0 + 0.19]], l + LIFT);
      paint(q, 'matte', ALU, 1, 0);
      rect(q, F, u - cw * 0.8, c1 - 0.012, u + cw * 0.8, c1 + 0.004, l + LIFT);
    };
    can(-iw * 0.31, blend(o.ink, WHITE, 0.35), WHITE, LIFT * 3);
    can(iw * 0.28, INK, 0x8cc63f, LIFT * 5);
  }
}

export const plateHeight = (top: number) => Math.min(PUMP.h + 0.75, top - 0.55);

export function numberPlates(p: Pens, look: Look, n: number, top: number) {
  const k = p.solid, q = p.trim, { s, gap, shaft } = PLATE, h = s / 2, y = plateHeight(top), d = 0.015;
  const rim = look.header;
  for (const side of [1, -1]) {
    const x = side * (shaft + gap + h);
    paint(k, 'painted', rim, 1, 0.1);
    box(k, x - h, y - h, -d, x + h, y + h, d, p.lod ? 0 : 0.005, true);
    if (p.lod) continue;
    paint(q, 'steel', ALU, 1, 0.15);
    for (const v of [-0.1, 0.1]) box(q, side * (shaft - 0.01), y + v - 0.015, -0.01, side * (shaft + gap + 0.01), y + v + 0.015, 0.01, 0, true);
    for (const F of sides(d, x, y)) {
      paint(q, 'lamp', WHITE, 1, 1);
      disc(q, F, 0, 0, h * 0.86, 24, LIFT);
      paint(q, 'matte', INK, 1, 0);
      text(q, F, String(side > 0 ? n : n + 1), 0, 0, h * 0.95, h * 1.3, LIFT * 2, 0.22, 16);
    }
  }
}

export function clearancePlate(p: Pens, s: string) {
  const k = p.solid, q = p.trim, { w, h, drop } = CLEARANCE, hw = w / 2, y = -drop - h / 2, d = 0.015;
  paint(k, 'matte', WHITE, 1, 0);
  box(k, -hw, y - h / 2, -d, hw, y + h / 2, d, 0, true);
  if (p.lod) return;
  paint(q, 'steel', ALU, 1, 0.15);
  for (const e of [-1, 1]) box(q, e * hw * 0.7 - 0.012, y + h / 2, -0.008, e * hw * 0.7 + 0.012, 0.02, 0.008);
  for (const F of sides(d, 0, y)) {
    paint(q, 'matte', INK, 1, 0);
    const t = 0.012, e = 0.015;
    rect(q, F, -hw + e, -h / 2 + e, hw - e, -h / 2 + e + t, LIFT); rect(q, F, -hw + e, h / 2 - e - t, hw - e, h / 2 - e, LIFT);
    rect(q, F, -hw + e, -h / 2 + e + t, -hw + e + t, h / 2 - e - t, LIFT); rect(q, F, hw - e - t, -h / 2 + e + t, hw - e, h / 2 - e - t, LIFT);
    text(q, F, s, 0, 0, h * 0.55, w - 0.16, LIFT, 0.2, 12);
  }
}

function slanted(k: Kit, F: Face, s: string, u: number, v: number, h: number, maxW: number, o: number) {
  const G = moved(F, u, v);
  G.V = G.V.map((e, i) => e + G.U[i] * 0.22);
  text(k, G, s, 0, 0, h, maxW, o, 0.24, 16);
}

export function adPanel(p: Pens, look: Look, ad: SignAd, l: ReturnType<typeof signLayout>) {
  const k = p.solid, q = p.trim, far = p.lod > 0, { hx, rim, foot, adTop } = l;
  const d = l.hz - (far ? 0 : 0.01), lift = far ? 0.02 : 0.005, iw = hx - rim, a = foot + rim, b = adTop - rim, H = b - a, mid = (a + b) / 2;
  paint(k, 'painted', look.column, 1, 0.1);
  box(k, -hx, foot, -d, hx, adTop, d, far ? 0 : 0.02, true);
  const lit = (c: number) => paint(q, 'lamp', c, 1, 1);
  for (const F of sides(d)) {
    lit(ad.field);
    rect(q, F, -iw, a, iw, b, lift);
    const r = Math.min(H * 0.3, iw * 0.3), bu = iw - r - iw * 0.08, bv = mid + H * 0.12;
    const left = -iw * 0.9, right = bu - r - iw * 0.06, cu = (left + right) / 2, cw = right - left;
    const th = Math.min(H * 0.3, (cw * 0.92) / Math.max(textWidth(ad.lines[0], 1, 0.24), textWidth(ad.lines[1], 1, 0.24), 0.1));
    const rows: [string, number, number][] = [[ad.lines[0], cu - cw * 0.04, mid + th * 0.68], [ad.lines[1], cu + cw * 0.08, mid - th * 0.68]];
    lit(ad.badge);
    disc(q, F, bu, bv, r, far ? 8 : 28, lift * 3);
    if (far) {
      lit(ad.ink);
      for (const [s, u, v] of rows) { const tw = textWidth(s, th, 0.24) / 2; rect(q, F, u - tw, v - th * 0.4, u + tw, v + th * 0.4, lift * 2); }
      continue;
    }
    paint(q, 'painted', look.column, 0.95);
    bezel(q, F, -iw, a, iw, b, rim * 0.6, 0.03);
    lit(ad.glow);
    const sweep = (t: number, off: number) => [-iw + 2 * iw * t, a + H * (off + 0.3 * t + 0.08 * Math.sin(t * Math.PI))];
    const ts = [0, 0.2, 0.4, 0.6, 0.8, 1];
    shape(q, F, [...ts.map((t) => sweep(t, 0.08)), ...ts.reverse().map((t) => sweep(t, 0.58))], lift * 2);
    lit(blend(ad.field, INK, 0.55));
    for (const [s, u, v] of rows) slanted(q, F, s, u + th * 0.07, v - th * 0.07, th, cw, lift * 3);
    lit(ad.ink);
    for (const [s, u, v] of rows) slanted(q, F, s, u, v, th, cw, lift * 4);
    stroke(q, F, [[left + cw * 0.05, a + H * 0.1], [left + cw * 0.5, a + H * 0.07], [right, a + H * 0.13]], H * 0.025, lift * 3);
    annulus(q, F, bu, bv, r * 0.86, r * 0.93, 28, lift * 4);
    text(q, F, ad.price, bu, bv, r * 0.62, r * 1.4, lift * 4, 0.22, 12);
    print(q, F, bu - r * 0.8, a + H * 0.2, r * 1.6, 2, H * 0.09, lift * 3);
  }
}
