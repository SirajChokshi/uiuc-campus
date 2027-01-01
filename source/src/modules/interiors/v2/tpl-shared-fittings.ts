
import type { XZ } from '../../../core/data.ts';
import { makeRng } from '../../../core/load.ts';
import type { Item } from '../furnish.ts';
import type { Stage } from '../looks/stage.ts';
import { rgb, shade, type Mat, type Mesher, type UV } from '../mesher.ts';
import { BRASS, Face } from '../ornament.ts';
import type { PRoom } from '../plan.ts';

export type Fitting = 'sconce' | 'vent' | 'alarm' | 'sanitizer' | 'aed' | 'plaque' | 'tag' | 'composite' | 'crest' | 'banner' | 'cross' | 'pennant' | 'jersey';
export interface Fitted { what: Fitting;   at: XZ; n: XZ; it: Item; v: number }
export interface Runner { x0: number; z0: number; x1: number; z1: number }
export interface Bay { at: XZ; n: XZ; w: number }
export interface Beam { at: XZ; n: XZ; w: number }
export interface Trim { fitted: Fitted[]; runners: Runner[]; bays: Bay[]; beams: Beam[]; mats: Runner[]; bay: number;   c: number; c2: number; wood: number; letters: string; modern: boolean }

export const SIZE: Record<Fitting, [number, number, number, number]> = {
  sconce: [0.24, 0.4, 0.26, 1.6], vent: [0.6, 0.3, 0.03, 2.3], alarm: [0.14, 0.16, 0.06, 1.12], sanitizer: [0.16, 0.3, 0.12, 1.15],
  aed: [0.42, 0.5, 0.16, 1.15], plaque: [0.5, 0.36, 0.03, 1.4], tag: [0.3, 0.4, 0.02, 1.35], composite: [1.5, 1.05, 0.05, 1.25], crest: [0.8, 0.95, 0.06, 1.5],
  banner: [0.6, 1.3, 0.05, 1.2], cross: [0.5, 0.8, 0.05, 1.4], pennant: [1.1, 0.5, 0.03, 1.5], jersey: [0.9, 1.0, 0.06, 1.25],
};

type G = CanvasRenderingContext2D;
const css = (h: number) => `#${h.toString(16).padStart(6, '0')}`;
const SKIN = ['#f1c9a5', '#e0ac85', '#c68c62', '#a06a45', '#7a4c30', '#f3d2b8'], HAIR = ['#2a1c14', '#4a3020', '#8a5a30', '#c8a060', '#151210', '#6a3a20'];

const GREEK: Record<string, string> = { alpha: 'Α', beta: 'Β', gamma: 'Γ', delta: 'Δ', epsilon: 'Ε', zeta: 'Ζ', eta: 'Η', theta: 'Θ', iota: 'Ι', kappa: 'Κ', lambda: 'Λ', mu: 'Μ', nu: 'Ν', xi: 'Ξ', omicron: 'Ο', pi: 'Π', rho: 'Ρ', sigma: 'Σ', tau: 'Τ', upsilon: 'Υ', phi: 'Φ', chi: 'Χ', psi: 'Ψ', omega: 'Ω' };
export function lettersOf(name: string) {
  const words = name.toLowerCase().split(/[^a-z]+/).filter(Boolean), out: string[] = [];
  for (const w of words) { if (GREEK[w]) out.push(GREEK[w]); else if (out.length) break; }
  return out.length ? out.slice(0, 3).join('') : (words[0]?.[0] ?? 'A').toUpperCase();
}
export const CHAPTERS: [number, number][] = [[0x7a1f2b, 0xd8b45a], [0x1f3560, 0xd8b45a], [0x1f4a36, 0xe8e0c8], [0x4a2a5a, 0xd8b45a], [0x8a2a24, 0xf0e8d8], [0x23303c, 0xc8ccd0], [0x6a1e3c, 0xe8c8c8], [0x1e4a5a, 0xe0c070]];

function face(g: G, x: number, y: number, w: number, h: number, R: () => number, back: string, coat: string) {
  const pick = (l: string[]) => l[Math.floor(R() * l.length)];
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
  g.fillStyle = back; g.fillRect(x, y, w, h);
  const cx = x + w / 2, skin = pick(SKIN), hair = pick(HAIR), long = R() < 0.5;
  if (long) { g.fillStyle = hair; g.beginPath(); g.ellipse(cx, y + h * 0.5, w * 0.27, h * 0.34, 0, 0, 7); g.fill(); }
  g.fillStyle = coat; g.beginPath(); g.ellipse(cx, y + h * 1.02, w * 0.46, h * 0.32, 0, 0, 7); g.fill();
  g.fillStyle = '#eeeae2'; g.beginPath(); g.moveTo(cx - w * 0.1, y + h * 0.72); g.lineTo(cx + w * 0.1, y + h * 0.72); g.lineTo(cx, y + h * 0.95); g.fill();
  g.fillStyle = skin; g.fillRect(cx - w * 0.07, y + h * 0.55, w * 0.14, h * 0.2);
  g.beginPath(); g.ellipse(cx, y + h * 0.43, w * 0.19, h * 0.22, 0, 0, 7); g.fill();
  g.fillStyle = hair; g.beginPath(); g.ellipse(cx, y + h * 0.33, w * 0.21, h * 0.15, 0, Math.PI, 0); g.fill();
  g.restore();
}

function composite(st: Stage, T: Trim, v: number): UV {
  return st.atlas.add(`tpl-shared|composite|${T.c}|${v % 3}`, 300, 210, (g, w, h) => {
    const R = makeRng(5, `composite${v % 3}`);
    g.fillStyle = v % 3 === 1 ? '#e9e2d0' : '#1c1c20'; g.fillRect(-2, -2, w + 4, h + 4);
    const ink = v % 3 === 1 ? css(T.c) : css(T.c2);
    g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold 20px Georgia, serif';
    g.fillText(T.letters, w / 2, 15);
    const cols = 9, rows = 5, cw = (w - 20) / cols, ch = (h - 40) / rows, back = ['#5a6a80', '#8a8478', '#4a5a50'][v % 3];
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      if (j === 2 && i >= 3 && i <= 5) continue;
      const x = 10 + i * cw + 3, y = 28 + j * ch + 1;
      face(g, x, y, cw - 6, ch - 8, R, back, '#22242c');
      g.fillStyle = ink; g.fillRect(x + 5, y + ch - 6, cw - 16, 2);
    }
    g.fillStyle = css(T.c); g.fillRect(10 + 3 * cw + 6, 28 + 2 * ch + 3, 3 * cw - 12, ch - 8);
    g.fillStyle = css(T.c2); g.font = 'bold 15px Georgia, serif'; g.fillText(`${2016 + (v % 3) * 3}–${17 + (v % 3) * 3}`, w / 2, 28 + 2.5 * ch);
  });
}

function crest(st: Stage, T: Trim): UV {
  return st.atlas.add(`tpl-shared|crest|${T.c}|${T.letters}`, 160, 190, (g, w, h) => {
    const shield = (m: number) => {
      g.beginPath(); g.moveTo(m, m); g.lineTo(w - m, m); g.lineTo(w - m, h * 0.55);
      g.quadraticCurveTo(w - m, h * 0.85, w / 2, h - m); g.quadraticCurveTo(m, h * 0.85, m, h * 0.55); g.closePath();
    };
    g.fillStyle = css(T.c2); g.fillRect(-2, -2, w + 4, h + 4);
    shield(10); g.fillStyle = css(T.c); g.fill();
    g.save(); shield(10); g.clip();
    g.strokeStyle = css(T.c2); g.lineWidth = 22; g.beginPath(); g.moveTo(0, 150); g.lineTo(w / 2, 95); g.lineTo(w, 150); g.stroke();
    g.restore();
    g.fillStyle = css(T.c2); g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold 44px Georgia, serif';
    g.fillText(T.letters, w / 2, 52, w - 30);
    g.fillStyle = css(T.c2); g.beginPath();
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 7 : 17; g.lineTo(w / 2 + Math.cos(a) * r, 150 + Math.sin(a) * r); }
    g.fill();
  });
}

function banner(st: Stage, T: Trim, v: number): UV {
  return st.atlas.add(`tpl-shared|banner|${T.c}|${v % 2}`, 96, 208, (g, w, h) => {
    const [a, b] = v % 2 ? [T.c2, T.c] : [T.c, T.c2];
    g.fillStyle = css(a); g.fillRect(-2, -2, w + 4, h + 4);
    g.fillStyle = css(b); g.fillRect(0, 14, w, 8); g.fillRect(0, h - 26, w, 8); g.fillRect(0, h - 14, w, 4);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold 46px Georgia, serif';
    const n = T.letters.length;
    [...T.letters].forEach((l, i) => g.fillText(l, w / 2, h / 2 + (i - (n - 1) / 2) * 50));
  });
}

function plaque(st: Stage, v: number): UV {
  return st.atlas.add(`tpl-shared|plaque|${v % 2}`, 128, 92, (g, w, h) => {
    const R = makeRng(3, `plaque${v % 2}`);
    g.fillStyle = '#6a5230'; g.fillRect(-2, -2, w + 4, h + 4);
    g.strokeStyle = '#c8a860'; g.lineWidth = 3; g.strokeRect(5, 5, w - 10, h - 10);
    g.fillStyle = '#d8bc78'; g.fillRect(30, 16, w - 60, 9);
    for (let i = 0; i < 6; i++) { const l = 50 + R() * 40; g.fillRect((w - l) / 2, 36 + i * 7, l, 3); }
  });
}

function tag(st: Stage, v: number): UV {
  return st.atlas.add(`tpl-shared|tag|${v % 4}`, 60, 80, (g, w, h) => {
    const R = makeRng(9, `tag${v % 4}`), paper = ['#f2c14e', '#7fc8a9', '#f28f8f', '#8fb8e8'][v % 4];
    g.fillStyle = paper; g.fillRect(-2, -2, w + 4, h + 4);
    g.fillStyle = '#fffaf0'; g.beginPath(); g.arc(w / 2, 28, 18, 0, 7); g.fill();
    g.fillStyle = ['#c0392b', '#1e6a50', '#7a2a5a', '#1f3f80'][v % 4]; g.beginPath();
    for (let i = 0; i < 10; i++) { const a = (i * Math.PI) / 5, r = i % 2 ? 6 : 14; g.lineTo(w / 2 + Math.cos(a) * r, 28 + Math.sin(a) * r); }
    g.fill();
    for (let i = 0; i < 2; i++) g.fillRect(10, 56 + i * 10, 28 + R() * 12, 5);
  });
}

function aed(st: Stage): UV {
  return st.atlas.add('tpl-shared|aed', 84, 100, (g, w, h) => {
    g.fillStyle = '#f4f4f0'; g.fillRect(-2, -2, w + 4, h + 4);
    g.fillStyle = '#1e8a4a'; g.fillRect(0, 0, w, 26);
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold 20px Arial, sans-serif'; g.fillText('AED', w / 2, 14);
    g.fillStyle = '#2a3036'; g.fillRect(10, 34, w - 20, 56);
    g.fillStyle = '#e8b820'; g.fillRect(20, 44, w - 40, 38);
    g.fillStyle = '#c8202a'; g.beginPath(); g.arc(w / 2 - 5, 60, 6, 0, 7); g.arc(w / 2 + 5, 60, 6, 0, 7); g.fill();
    g.beginPath(); g.moveTo(w / 2 - 11, 62); g.lineTo(w / 2 + 11, 62); g.lineTo(w / 2, 74); g.fill();
  });
}

function jersey(st: Stage, T: Trim, v: number): UV {
  return st.atlas.add(`tpl-shared|jersey|${T.c}|${v % 3}`, 144, 160, (g, w, h) => {
    const [shirt, num] = v % 3 === 1 ? [T.c2, T.c] : [T.c, T.c2];
    g.fillStyle = '#e9e5dc'; g.fillRect(-2, -2, w + 4, h + 4);
    g.fillStyle = css(shirt); g.beginPath();
    [[50, 18], [72, 28], [94, 18], [134, 42], [120, 72], [104, 64], [104, 144], [40, 144], [40, 64], [24, 72], [10, 42]].forEach(([x, y]) => g.lineTo(x, y));
    g.fill();
    g.fillStyle = css(num); g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold 50px Georgia, serif';
    g.fillText(['7', '12', '23'][v % 3], w / 2, 92);
    g.fillRect(40, 128, 64, 6);
  });
}

function shape(F: Face, m: Mat, c: number, pts: [number, number][], off: number, box: [number, number, number, number], uv?: UV) {
  const M = F.M, b = M.buf(m), col = rgb(c), [a0, a1, y0, y1] = box;
  const mid: [number, number] = [(a0 + a1) / 2, (y0 + y1) / 2];
  const put = ([t, y]: [number, number]) => {
    const p = F.at(t, y, off), u = F.sg > 0 ? (t - a0) / (a1 - a0) : (a1 - t) / (a1 - a0), v = (y - y0) / (y1 - y0);
    return M.vert(b, p[0], p[1], p[2], 0, 0, F.sg, uv ? uv[0] + u * (uv[2] - uv[0]) : t, uv ? uv[1] + v * (uv[3] - uv[1]) : y, col);
  };
  const i0 = put(mid);
  for (const p of pts) put(p);
  for (let i = 0; i < pts.length; i++) {
    const j = (i + 1) % pts.length, p = pts[i], q = pts[j];
    const s = ((p[0] - mid[0]) * (q[1] - mid[1]) - (p[1] - mid[1]) * (q[0] - mid[0])) * F.sg;
    if (s >= 0) b.idx.push(i0, i0 + 1 + i, i0 + 1 + j); else b.idx.push(i0, i0 + 1 + j, i0 + 1 + i);
  }
}

function framed(F: Face, t: number, y: number, w: number, h: number, uv: UV, frame: number, m: Mat = 'wood', rim = 0.05, off = 0) {
  F.bar(m, frame, t - w / 2 - rim, t + w / 2 + rim, y - rim, h + 2 * rim, 0.04, off);
  F.flat('sign', 0xffffff, t - w / 2, t + w / 2, y, y + h, off + 0.045, 1, 1, uv);
}

function one(st: Stage, F: Face, T: Trim, q: Fitted, off: number) {
  const { it, v } = q, t = 0, { w, h, d, y } = it, a = t - w / 2, b = t + w / 2;
  switch (q.what) {
    case 'sconce':
      F.bar('metal', BRASS, t - 0.1, t + 0.1, y + 0.04, 0.32, 0.015, off);
      F.bar('glow', T.modern ? 0xffd9a0 : 0xffd49a, t - 0.08, t + 0.08, y + 0.07, 0.26, 0.06, off + 0.015);
      for (const c of [0.055, 0.33]) F.bar('metal', BRASS, t - 0.085, t + 0.085, y + c, 0.015, 0.065, off + 0.015);
      return;
    case 'vent':
      F.bar('paint', 0xd8d6d0, a, b, y, h, 0.02, off);
      for (let i = 0; i < 5; i++) F.flat('paint', 0x55585c, a + 0.04, b - 0.04, y + 0.04 + i * 0.048, y + 0.065 + i * 0.048, off + 0.024);
      return;
    case 'alarm':
      F.bar('gloss', 0xc01c1c, a, b, y, h, d, off);
      F.flat('paint', 0xf4f0e8, a + 0.03, b - 0.03, y + 0.05, y + 0.1, off + d + 0.004);
      return;
    case 'sanitizer':
      F.bar('gloss', 0xeeeeea, a, b, y, h, d, off);
      F.flat('gloss', 0x4a6a8a, a + 0.04, b - 0.04, y + 0.14, y + 0.24, off + d + 0.004);
      F.bar('paint', 0x9a9a9a, a + 0.02, b - 0.02, y - 0.12, 0.02, d, off);
      return;
    case 'aed':
      F.bar('paint', 0xf0f0ec, a, b, y, h, d, off);
      F.flat('sign', 0xffffff, a + 0.01, b - 0.01, y + 0.01, y + h - 0.01, off + d + 0.004, 1, 1, aed(st));
      return;
    case 'plaque': framed(F, t, y, w, h, plaque(st, v), 0x4a3020, 'wood', 0.04, off); return;
    case 'tag': F.flat('sign', 0xffffff, a, b, y, y + h, off + 0.012, 1, 1, tag(st, v)); return;
    case 'composite': framed(F, t, y, w, h, composite(st, T, v), v % 3 === 2 ? 0x2a2420 : T.wood, 'wood', 0.06, off); return;
    case 'banner':
      F.bar('metal', BRASS, a - 0.06, b + 0.06, y + h, 0.03, 0.05, off);
      F.flat('sign', 0xffffff, a, b, y, y + h, off + 0.03, 1, 1, banner(st, T, v));
      return;
    case 'crest': {
      const out = (m: number): [number, number][] => {
        const l = a + m, r = b - m, top = y + h - m, mid = y + h * 0.45, low = y + m;
        return [[l, top], [r, top], [r, mid], [r - (r - t) * 0.15, mid - (mid - low) * 0.45], [r - (r - t) * 0.5, mid - (mid - low) * 0.78], [t, low], [l + (t - l) * 0.5, mid - (mid - low) * 0.78], [l + (t - l) * 0.15, mid - (mid - low) * 0.45], [l, mid]];
      };
      shape(F, 'wood', T.wood, out(-0.05), off + 0.03, [a, b, y, y + h]);
      shape(F, 'sign', 0xffffff, out(0), off + 0.04, [a, b, y, y + h], crest(st, T));
      return;
    }
    case 'jersey': framed(F, t, y, w, h, jersey(st, T, v), 0x1e1e22, 'paint', 0.04, off); return;
    case 'cross':
      F.bar('wood', T.wood, t - 0.05, t + 0.05, y, h, d, off);
      F.bar('wood', T.wood, a, b, y + h * 0.62, 0.1, d + 0.004, off);
      return;
    case 'pennant': {
      const box: [number, number, number, number] = [a, b, y, y + h];
      shape(F, 'fabric', T.c, [[a, y], [a, y + h], [b, y + h / 2]], off + 0.02, box);
      F.flat('fabric', T.c2, a, a + 0.1, y, y + h, off + 0.025);
      return;
    }
    default: { const never: never = q.what; return never; }
  }
}

const mute = (c: number) => { const m = (v: number) => Math.round(v * 0.6 + 0x5a * 0.4); return (m(c >> 16) << 16) | (m((c >> 8) & 255) << 8) | m(c & 255); };

function runner(M: Mesher, q: Runner, full: Trim) {
  const T = { c: mute(full.c), c2: mute(full.c2) };
  const flat = (c: number, m: number, y: number, x0 = q.x0, z0 = q.z0, x1 = q.x1, z1 = q.z1) => M.quad('floor_carpet', c, [x0 + m, y, z1 - m], [x1 - x0 - 2 * m, 0, 0], [0, 0, -(z1 - z0 - 2 * m)]);
  flat(shade(T.c, 0.85), 0, 0.006); flat(shade(T.c2, 0.8), 0.08, 0.008); flat(T.c, 0.11, 0.01);
  const along = q.x1 - q.x0 > q.z1 - q.z0, len = along ? q.x1 - q.x0 : q.z1 - q.z0, wid = along ? q.z1 - q.z0 : q.x1 - q.x0;
  const n = Math.max(1, Math.round(len / 1.6)), step = (len - 0.3) / n, s = Math.min(wid * 0.24, 0.26);
  for (let i = 0; i < n; i++) {
    const u = 0.15 + (i + 0.5) * step, cx = along ? q.x0 + u : (q.x0 + q.x1) / 2, cz = along ? (q.z0 + q.z1) / 2 : q.z0 + u;
    for (const [k, c, y] of [[1, shade(T.c, 1.35), 0.012], [0.55, shade(T.c2, 0.7), 0.014]] as [number, number, number][]) {
      const e = s * k;
      M.quad('floor_carpet', c, [cx - e, y, cz], [e, 0, e], [e, 0, -e]);
    }
  }
}

function cut(r: PRoom, q: Fitted) {
  const { at, n, it } = q;
  return r.walls.some((w) => {
    if (!w.cuts.length || Math.abs(w.dx * n[0] + w.dz * n[1]) > 0.1) return false;
    const dx = at[0] - w.a[0], dz = at[1] - w.a[1];
    if (Math.abs(dx * n[0] + dz * n[1]) > 0.3) return false;
    const t = dx * w.dx + dz * w.dz;
    return w.cuts.some((c) => c.t0 < t + it.w / 2 && c.t1 > t - it.w / 2 && c.y0 < it.y + it.h && c.y1 > it.y);
  });
}

export const keyOf = (i: Item) => `${i.room}|${i.src}|${i.x.toFixed(2)}|${i.z.toFixed(2)}`;

export function drawTrim(st: Stage, r: PRoom, T: Trim, live: Set<string>) {
  const M = st.M, fin = st.fin[r.i];
  M.place();
  for (const q of T.runners) runner(M, q, T);
  T.mats.forEach((q, i) => {
    const c = [0x8a6a48, 0x5a4a44, 0x6a5a3a, 0x4a5258][(i * 7 + (i >> 1)) % 4];
    M.quad('floor_carpet', shade(c, 0.7), [q.x0, 0.016, q.z1], [q.x1 - q.x0, 0, 0], [0, 0, q.z0 - q.z1]);
    M.quad('floor_carpet', c, [q.x0 + 0.05, 0.018, q.z1 - 0.05], [q.x1 - q.x0 - 0.1, 0, 0], [0, 0, q.z0 - q.z1 + 0.1]);
  });
  for (const q of T.bays) {
    M.place(q.at[0], 0, q.at[1], Math.atan2(q.n[0], q.n[1]));
    const F = new Face(M, 0, 1), a = -q.w / 2, b = q.w / 2, top = Math.max(0.7, r.h - 0.5);
    F.flat('wall_paint', T.bay, a, b, 0.16, 0.6, 0.005, 0.78, 1);
    F.flat('wall_paint', T.bay, a, b, 0.6, top, 0.005);
    F.flat('wall_paint', T.bay, a, b, top, r.h, 0.005, 1, 0.8);
  }
  if (fin.ceil === 'plain' || fin.ceil === 'tile') for (const q of T.beams) {
    if (st.fixtures.some((f) => f.room === r.i && Math.hypot(f.x - q.at[0], f.z - q.at[1]) < 0.7)) continue;
    const drop = r.h < 2.7 ? 0.14 : 0.22;
    M.place(q.at[0], 0, q.at[1], Math.atan2(q.n[0], q.n[1]));
    M.box('paint', 0xe6e0d6, 0, r.h - drop, 0, q.w, drop, 0.3, 't');
  }
  const clad = r.kind !== 'corridor' && fin.wall === 'wall_paint' && r.h <= 5 && fin.look.accent === undefined ? 0.07 : 0;
  for (const q of T.fitted) {
    if (!live.has(keyOf(q.it))) continue;
    const { it } = q;
    if (cut(r, q)) continue;
    M.place(q.at[0], 0, q.at[1], Math.atan2(q.n[0], q.n[1]));
    const F = new Face(M, 0, 1);
    one(st, F, T, q, clad || (it.y < 1.1 && it.y > 0.1 && (fin.wainscot || fin.look.rail !== undefined) ? 0.05 : 0));
  }
  M.place();
}

