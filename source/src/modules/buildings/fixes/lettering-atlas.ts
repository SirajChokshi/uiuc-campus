
import * as TSL from 'three/tsl';
import * as THREE from 'three/webgpu';
import type { SignSpot } from '../build.ts';
import type { N } from '../material.ts';
import { mixc, shade } from '../mesh.ts';

const T: N = TSL;
type G = CanvasRenderingContext2D;
const MARK_W = 1.22, MARK_H = 0.78, MARK_OVER = 0.28;

export function crossBars(x: number, y: number, w: number, h: number): [number, number, number, number][] {
  const pitch = h / 6.8, bar = pitch * 0.8;
  return Array.from({ length: 7 }, (_, i) => { const k = i >= 2 && i <= 4 ? 1 : 0.5; return [x + (w * (1 - k)) / 2, y + i * pitch, w * k, bar]; });
}

interface Setting {
  lines: string[]; px: number; cap: number;   lead: number;
  mark?: { x: number; w: number; h: number };
  shift: number; after: number;
}

function set(g: G, lines: string[], w: number, h: number, font: (px: number) => string, marked: boolean): Setting {
  const REF = 100;
  g.font = font(REF);
  const ratio = (g.measureText('H').actualBoundingBoxAscent || 72) / REF;
  const wide = (l: string) => g.measureText(l).width / REF;
  const lead = (i: number) => (marked && i === 0 ? MARK_W * MARK_H * ratio * (1 - MARK_OVER) : 0);
  const size = (ls: string[]) => {
    const fill = ls.length > 1 ? 0.62 : 0.72;
    return Math.min((h * fill) / ls.length / ratio, ...ls.map((l, i) => (w * 0.94) / Math.max(0.1, wide(l) + lead(i))));
  };
  let px = size(lines);
  if (lines.length === 1) {
    const text = lines[0], words = text.split(' ');
    if (words.length > 1 && w / h < 5 && px < (h * 0.42) / ratio) {
      let best = 1, bd = Infinity;
      for (let k = 1; k < words.length; k++) { const d = Math.abs(words.slice(0, k).join(' ').length - text.length / 2); if (d < bd) { bd = d; best = k; } }
      const two = [words.slice(0, best).join(' '), words.slice(best).join(' ')], p2 = size(two);
      if (p2 > px * 1.15) { lines = two; px = p2; }
    }
  }
  const cap = px * ratio, out: Setting = { lines, px, cap, lead: h / lines.length, shift: 0, after: 0 };
  if (marked) {
    g.font = font(REF);
    const mh = cap * MARK_H, mw = mh * MARK_W, tw = wide(lines[0]) * px, left = -(tw + mw * (1 - MARK_OVER)) / 2;
    out.mark = { x: left, w: mw, h: mh };
    out.shift = mw * (1 - MARK_OVER) / 2;
    const room = Math.max(0, w * 0.47 - (Math.max(0, ...lines.slice(1).map(wide)) * px) / 2);
    out.after = Math.min(room, out.shift * 0.7);
  }
  return out;
}

const PAD = 4;
const LINE = 64;

export function layout(g: G, s: SignSpot, font: (px: number) => string) {
  const up = (l: string) => (s.serif ? l.toUpperCase() : l), marked = !!s.bare!.mark, aspect = s.w / s.h;
  let lines = s.lines && s.lines.length > 1 ? s.lines.map(up) : [up(s.text)];
  if (lines.length > 1 && aspect / lines.length > 4) lines = [lines.join(' · ')];
  if (lines.length > 1 && aspect < 1) lines = lines.flatMap((l) => {
    const w = l.split(' ');
    if (w.length < 2 || l.length < 12) return [l];
    let k = 1;
    while (k < w.length - 1 && w.slice(0, k + 1).join(' ').length <= l.length / 2 + 2) k++;
    return [w.slice(0, k).join(' '), w.slice(k).join(' ')];
  });
  const n = lines.length, A = aspect * n, W = LINE * A;
  if (n === 1) return [{ S: set(g, lines, W, LINE, font, marked), aspect: A }];
  const all = set(g, lines, W, LINE * n, font, marked);
  return lines.map((l, i) => ({ aspect: A, S: { ...all, lines: [l], mark: i ? undefined : all.mark, shift: i ? all.after : all.shift } }));
}

function paintBare(g: G, x: number, y: number, cw: number, ch: number, aspect: number, S: Setting, font: (px: number) => string) {
  const ky = (ch - 2 * PAD) / LINE, kx = (cw - 2 * PAD) / (LINE * aspect);
  g.save();
  g.beginPath(); g.rect(x, y, cw, ch); g.clip();
  g.fillStyle = '#000'; g.fillRect(x, y, cw, ch);
  g.translate(x + cw / 2, y + ch / 2); g.scale(kx, ky);
  g.globalCompositeOperation = 'lighter';
  g.font = font(S.px); g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  S.lines.forEach((l, i) => {
    const mid = (i - (S.lines.length - 1) / 2) * S.lead;
    g.fillStyle = '#f00'; g.fillText(l, i ? S.after : S.shift, mid + S.cap / 2);
    if (!i && S.mark) { g.fillStyle = '#0f0'; for (const b of crossBars(S.mark.x, mid - S.mark.h / 2 + S.cap * 0.04, S.mark.w, S.mark.h)) g.fillRect(...b); }
  });
  g.restore();
}

const light = (c: number) => [16, 8, 0].map((k) => (((c >> k) & 255) / 255) ** 2.2);
function ink(c: number) {
  const l = light(c), hi = Math.max(...l), lo = Math.min(...l);
  return hi > 0 ? l.map((v) => v * (1 - 0.5 * (1 - (v - lo) / Math.max(hi - lo, 1e-3)) * ((hi - lo) / hi))) : l;
}
const lum = (c: number) => (((c >> 16) & 255) * 0.3 + ((c >> 8) & 255) * 0.59 + (c & 255) * 0.11) / 255;
function recessed(fg: number, wall: number) {
  if (lum(fg) > lum(wall) + 0.03) return lum(fg) - lum(wall) < 0.12 ? mixc(fg, 0xffffff, 0.25) : fg;
  return shade(fg, Math.max(0.6, Math.min(0.85, (lum(wall) - 0.22) / Math.max(lum(fg), 0.01))));
}
const PANEL = 0, CUTOUT = 1;

export interface Strips { pos: number[]; nrm: number[]; uv: number[]; lit: number[]; idx: number[]; ink: number[]; mark: number[] }
export const strips = (): Strips => ({ pos: [], nrm: [], uv: [], lit: [], idx: [], ink: [], mark: [] });

function padPlates(o: Strips) {
  while (o.ink.length < (o.pos.length / 3) * 4) o.ink.push(0, 0, 0, PANEL);
  while (o.mark.length < o.pos.length) o.mark.push(0);
}

export interface Patch { key: string; tall: number; paint(g: G, tall: number): void }
type Take = (p: Patch) => ((inset: number) => [number, number, number, number]) | null;

export function patchesOf(g: G, s: SignSpot, font: (px: number) => string, cw: number, ch: number): Patch[] {
  const rows = layout(g, s, font), rh = s.h / rows.length;
  return rows.map(({ S, aspect }) => {
    const tall = rh >= 0.8 ? 2 : 1;
    return { key: `bare|${S.lines.join('\n')}|${s.serif}|${s.font}|${aspect.toFixed(2)}|${S.px.toFixed(1)}|${S.shift.toFixed(1)}|${!!S.mark}|${tall}`, tall, paint: (c, n) => paintBare(c, 0, 0, cw, ch * n, aspect, S, font) };
  });
}

export function addBare(o: Strips, s: SignSpot, rows: readonly Patch[], take: Take) {
  padPlates(o);
  const b = s.bare!, rh = s.h / rows.length;
  const tx = (s.nz * s.w) / 2, tz = (-s.nx * s.w) / 2;
  const layer = (back: number, fg: number[], m: number[], glow: number, drop = 0, right = 0) => ({ back, c: [...fg, CUTOUT], m, glow, drop, right });
  const glow = s.lit ? 1 : 0.06, layers: ReturnType<typeof layer>[] = [];
  if (b.layers) {
    const sh = light(b.shadow), side = light(mixc(s.fg, 0x15151a, 0.5)), sideMark = light(mixc(b.markColor, 0x15151a, 0.6));
    const unit = Math.min(rh, 2.5);
    layers.push(layer(b.depth + 0.008, sh, sh, 0, unit * 0.045, unit * 0.02));
    for (let i = b.layers; i > 0; i--) layers.push(layer((b.depth * i) / b.layers, side, sideMark, s.lit ? 0.15 : 0));
  }
  layers.push(layer(0, ink(b.depth ? s.fg : recessed(s.fg, s.bg)), ink(b.markColor), glow));
  rows.forEach((patch, r) => {
    const uv = take(patch);
    if (!uv) return;
    const [u0, v0, u1, v1] = uv(PAD);
    const top = s.p[1] + s.h / 2 - rh * r, bot = top - rh;
    for (const L of layers) {
      const n = o.pos.length / 3, e = L.right / (s.w / 2);
      for (const [a, yy, u, v] of [[-1, bot, u0, v0], [1, bot, u1, v0], [1, top, u1, v1], [-1, top, u0, v1]]) {
        o.pos.push(s.p[0] + tx * (a + e) - s.nx * L.back, yy - L.drop, s.p[2] + tz * (a + e) - s.nz * L.back);
        o.nrm.push(s.nx, 0, s.nz); o.uv.push(u, v); o.lit.push(L.glow); o.ink.push(...L.c); o.mark.push(...L.m);
      }
      o.idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
    }
  });
}

export function cutOut(mat: THREE.MeshStandardNodeMaterial, t: N, w = 2048, h = 2048) {
  const ink: N = T.attribute('aInk', 'vec4'), mark: N = T.attribute('aMark', 'vec3'), bare: N = T.step(0.25, ink.w);
  const cov: N = T.sqrt(T.max(t.rg, T.vec2(0)));
  const all: N = T.max(cov.x, cov.y);
  const texel: N = T.max(T.fwidth(T.uv().y).mul(h), T.fwidth(T.uv().x).mul(w));
  const cut: N = T.mix(0.45, 0.22, T.smoothstep(1.5, 8, texel));
  const over: N = T.saturate(cov.y.div(all.max(0.01)));
  mat.colorNode = T.mix(t.rgb, T.mix(ink.rgb, mark, over), bare);
  mat.maskNode = all.add(bare.oneMinus()).greaterThan(cut);
  return T.mix(t.rgb, T.mix(ink.rgb, mark.mul(0.5), over), bare);
}

export function finish(o: Strips, g: THREE.BufferGeometry) {
  padPlates(o);
  g.setAttribute('aInk', new THREE.Float32BufferAttribute(o.ink, 4));
  g.setAttribute('aMark', new THREE.Float32BufferAttribute(o.mark, 3));
}
