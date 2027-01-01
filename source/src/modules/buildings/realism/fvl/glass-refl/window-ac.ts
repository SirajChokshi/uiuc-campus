import { SURF, type MeshBuf } from '../../../mesh.ts';
import type { Edge } from '../../../poly.ts';
import type { Model } from '../../../model.ts';
import { MODE, type Win } from '../../../style.ts';
import { ALL, B, L, Pen, R, T } from '../../facades-mesh.ts';
import { drawnSashes, sashesOf } from '../depth-geo/homes.ts';

const pen = new Pen();
const CASINGS = [0xcfcabd, 0xc4c2bb, 0xd6d3ca, 0xb9b3a4];
const GRILLE = 0x3a3c3d, STEEL = 0x4a4c4e, FILLER = 0xb4b1a8, PANEL = 0x8f8d87;

const hash = (x: number, y: number, z: number) => {
  let h = Math.imul(Math.round(x * 4) ^ Math.imul(Math.round(y * 4), 0x9e3779b1) ^ Math.imul(Math.round(z * 4), 0x85ebca6b), 0xc2b2ae35);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
};

export function seatOf(win: Win | undefined, s: number, v: number): { s: number; hw: number; light: number } {
  if (!win || !win.mode || win.w <= 0 || win.mode === MODE.ribbon) return { s, hw: 0.3, light: 0 };
  const joined = sashesOf(win) ?? drawnSashes(win), whole = joined?.wide ?? win.w;
  const n = joined?.n ?? Math.max(1, Math.round(win.group)), gap = n > 1 && !joined ? 0.12 : joined && n > 1 ? 0.05 : 0, gw = whole / n;
  const pick = (count: number) => (count % 2 ? (count - 1) / 2 : count / 2 - (v < 0.5 ? 1 : 0));
  let mid = s - whole / 2 + (pick(n) + 0.5) * gw, light = gw / 2 - gap - Math.min(0.06, (win.frameW ?? 0.06) * 0.8);
  const cols = joined?.per ?? Math.max(1, Math.round(win.cols ?? 1)), W = gw - 2 * gap;
  if (cols > 1 && W / cols >= 0.62) { mid += -W / 2 + ((pick(cols) + 0.5) * W) / cols; light = W / cols / 2 - 0.04; }
  return { s: mid, hw: Math.max(0.2, Math.min(0.32, light - 0.03)), light: light > 0.75 ? 0 : light };
}

export function windowAc(m: MeshBuf, e: Edge, s0: number, y: number, back: number, win?: Win) {
  const v = hash(e.a[0] + e.tx * s0, y, e.a[1] + e.tz * s0), { s, hw, light } = seatOf(win, s0, v);
  const P = pen.on(m, e), full = !!m.facade?.whole;
  const body = CASINGS[Math.floor(v * CASINGS.length) % CASINGS.length];
  const H = Math.min(0.39, win?.h ? Math.max(0.3, win.h * 0.4) : 0.39);
  const a = s - hw, b = s + hw, y0 = y + 0.03, y1 = y0 + H, o = 0.36;

  P.paint(body).block(a, b, y0, y1, back, o, full ? 0.02 : 0, 1, ALL, 0.7);

  const g0 = a + 0.05, g1 = b - 0.05, lo = y0 + 0.05, hi = y1 - 0.05, f = o + (full ? 0.005 : 0.012), lift = full ? 0.012 : 0.012;
  const split = g1 - (g1 - g0) * 0.27, i1 = split - 0.03;
  P.paint(GRILLE).front(g0, i1, lo, hi, f, 0.85, 0.65);
  const cut = lo + (hi - lo) * 0.5;
  P.front(split, g1, cut, hi, f, 0.85, 0.65);
  if (full) P.paint(PANEL).front(split, g1, lo, cut - 0.03, f, 0.95);
  P.paint(body);
  const slats = full ? 5 : 3, pitch = (hi - lo) / slats;
  for (let i = 0; i < slats; i++) {
    const t = lo + (i + 1) * pitch, d = t - pitch * 0.58;
    if (full) P.quad([g0, d, f + lift, i1, d, f + lift, i1, t, f + 0.002, g0, t, f + 0.002], 0, 0.4, 1, 0.95, 0.8);
    else P.front(g0, i1, d, t, f + lift);
  }
  if (full) {
    for (let i = 1; i < 3; i++) { const x = split + ((g1 - split) * i) / 3; P.front(x - 0.008, x + 0.008, cut, hi, f + 0.006); }
    P.paint(GRILLE);
    for (const [x, k] of [[a - 0.005, -1], [b + 0.005, 1]]) for (let i = 0; i < 4; i++) {
      const t = lo + 0.03 + i * ((hi - lo - 0.04) / 4);
      P.quad([x, t, 0.08, x, t, o - 0.08, x, t + 0.025, o - 0.08, x, t + 0.025, 0.08], k, 0, 0, 0.8);
    }
  }

  if (win && light - hw > 0.03) {
    const g = back < 0 ? Math.min(-0.01, back + 0.055) : 0.015, top = y1 + 0.01;
    P.paint(FILLER);
    for (const [p, q] of [[s - light, a], [b, s + light]]) {
      if (full && back < 0) {
        const n = Math.max(2, Math.min(5, Math.round((q - p) / 0.07)));
        for (let i = 0; i < n; i++) {
          const x0 = p + ((q - p) * i) / n, x1 = p + ((q - p) * (i + 1)) / n, xm = (x0 + x1) / 2;
          P.quad([x0, y, g, x0, top, g, xm, top, g + 0.01, xm, y, g + 0.01], -0.5, 0, 1, 0.82, 0.95);
          P.quad([x1, top, g, x1, y, g, xm, y, g + 0.01, xm, top, g + 0.01], 0.5, 0, 1, 0.74, 0.88);
        }
      } else P.front(p, q, y, top, g, 0.9);
    }
    P.paint(win.frame);
    if (full) P.block(s - light, s + light, top, top + 0.055, g - 0.02, g + 0.03, 0, 0.95, B | T);
    else P.front(s - light, s + light, top, top + 0.055, g + 0.012, 0.95);
  }

  P.paint(STEEL);
  for (const x of full ? [a + 0.09, b - 0.09] : [s]) {
    const w = 0.016, r = o - 0.07, foot = y0 - 0.24;
    P.quad([x - w, foot, 0.01, x + w, foot, 0.01, x + w, y0, r, x - w, y0, r], 0, -0.7, 0.7, 0.8);
    if (full) for (const k of [-1, 1]) P.quad([x + k * w, foot, 0.01, x + k * w, foot + 0.035, 0.01, x + k * w, y0, r - 0.035, x + k * w, y0, r], k, 0, 0, 0.8);
    if (full) P.block(x - w, x + w, y0 - 0.025, y0, 0, r, 0, 0.8, L | R | B);
  }
}

export function seatUnits(m: MeshBuf, model: Model) {
  let last: Edge | undefined, win: Win | undefined;
  m.stand = (e, s0, s1, y0, y1, o0) => {
    if (e.nx * e.tz - e.nz * e.tx > 0 || m.col !== 0xb8b4aa || m.surf !== SURF.louver || Math.abs(s1 - s0 - 0.7) > 1e-3 || Math.abs(y1 - y0 - 0.43) > 1e-3) return false;
    if (e !== last) {
      last = e; win = undefined;
      for (const d of model.detail ?? []) { const w = d.walls.find((k) => k.e === e); if (w) { win = w.style.win; break; } }
    }
    const col = m.col, surf = m.surf, style = m.style, bay = m.bay;
    windowAc(m, e, (s0 + s1) / 2, y0 + 0.05, o0, win);
    m.col = col; m.surf = surf; m.style = style; m.bay = bay;
    return true;
  };
}
export const unitsDone = (m: MeshBuf) => { m.stand = null; };
