import { packSigns } from '../hillclimb/mem-inside-signs.ts';
import * as THREE from 'three/webgpu';
import type { XZ } from '../../../core/data.ts';
import { isCirculation } from '../kinds.ts';
import { clamp, rd, rw } from '../geom.ts';
import type { UV } from '../mesher.ts';
import { BAND, EXIT_RED, INK, LIFT, STAIR, type Direction, type Directory, type Icon, type Mark, type Row, type Turn, type Wayfinding } from './wayfinding.ts';

type G = CanvasRenderingContext2D;
type Draw = (g: G, w: number, h: number) => void;
const css = (h: number) => `#${h.toString(16).padStart(6, '0')}`;
const FONT = '"Helvetica Neue", Helvetica, Arial, "Liberation Sans", sans-serif';
const PAPER = '#f4f2ec', WHITE = '#ffffff';
const ICON_BG: Partial<Record<Icon, number>> = { exit: EXIT_RED, stairs: STAIR, elevator: LIFT, restroom: 0x2b5a78 };

interface Slot { w: number; h: number; draw: Draw; uv: UV }

export class Faces {
  private slots = new Map<string, Slot>();
  private scale: number;
  private cap: number;
  private tall: number;
  private area = 0;
  private canvas: HTMLCanvasElement | null = null;
  constructor(low: boolean, roomy = false) { this.scale = low ? 0.6 : 1; this.cap = low ? 1024 : 2048; this.tall = roomy ? this.cap * 2 : this.cap; }

  dispose(tex: THREE.Texture) { tex.dispose(); if (this.canvas) this.canvas.width = this.canvas.height = 1; }

  add(key: string, w: number, h: number, draw: Draw): UV {
    const hit = this.slots.get(key);
    if (hit) return hit.uv;
    const k = this.scale * (this.area > this.cap * this.tall * 0.55 ? 0.6 : 1);
    const s: Slot = { w: Math.round(w * k), h: Math.round(h * k), draw, uv: [0, 0, 0, 0] };
    this.area += (s.w + 6) * (s.h + 6);
    this.slots.set(key, s);
    return s.uv;
  }

  list() { return [...this.slots].map(([key, s]) => ({ key, ...s })); }

  finish() { const g = this.finishing(); for (;;) { const s = g.next(); if (s.done) return s.value; } }
  *finishing(): Generator<void, THREE.CanvasTexture> {
    const list = [...this.slots.values()].sort((a, b) => b.h - a.h), P = 3;
    const W = this.area < 300000 ? 1024 : this.cap;
    let f = 1, placed: [number, number, number, number][] = [], H = 0;
    for (let tries = 0; tries < 8; tries++) {
      let x = 0, y = 0, row = 0;
      placed = list.map((s) => {
        const w = Math.max(4, Math.floor(s.w * f)), h = Math.max(4, Math.floor(s.h * f));
        if (x + w + P * 2 > W) { x = 0; y += row; row = 0; }
        const r: [number, number, number, number] = [x + P, y + P, w, h];
        x += w + P * 2; row = Math.max(row, h + P * 2);
        return r;
      });
      H = y + row;
      if (H <= this.tall) break;
      f *= Math.sqrt(this.tall / H) * 0.95;
    }
    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = Math.min(this.tall, 2 ** Math.ceil(Math.log2(Math.max(64, H))));
    const g = canvas.getContext('2d')!;
    g.fillStyle = css(INK); g.fillRect(0, 0, W, canvas.height);
    for (let i = 0; i < list.length; i++) {
      const s = list[i], [x, y, w, h] = placed[i];
      g.save(); g.beginPath(); g.rect(x - 2, y - 2, w + 4, h + 4); g.clip();
      g.translate(x, y); g.scale(w / s.w, h / s.h);
      s.draw(g, s.w, s.h); g.restore();
      const T = canvas.height;
      s.uv[0] = (x + 0.75) / W; s.uv[1] = 1 - (y + h - 0.75) / T; s.uv[2] = (x + w - 0.75) / W; s.uv[3] = 1 - (y + 0.75) / T;
      yield;
    }
    const tex = new THREE.CanvasTexture(canvas);
    this.canvas = canvas;
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    packSigns(tex, list.map((s) => s.uv));
    return tex;
  }
}

const fill = (g: G, c: string | number, x: number, y: number, w: number, h: number) => { g.fillStyle = typeof c === 'number' ? css(c) : c; g.fillRect(x, y, w, h); };
const ground = (g: G, c: string | number, w: number, h: number) => fill(g, c, -20, -20, w + 40, h + 40);

function line(g: G, s: string, x: number, y: number, max: number, size: number, c: string, weight = 700, align: CanvasTextAlign = 'left', squeeze = 0.72) {
  g.font = `${weight} ${size}px ${FONT}`;
  let k = Math.min(1, max / (g.measureText(s).width || 1));
  if (k < squeeze) {
    k = squeeze; g.font = `${weight} ${size * k}px ${FONT}`;
    while (s.length > 3 && g.measureText(`${s}…`).width > max) s = s.slice(0, -1).trimEnd();
    s += '…';
  }
  g.font = `${weight} ${size * k}px ${FONT}`;
  g.fillStyle = c; g.textAlign = align; g.textBaseline = 'middle';
  g.fillText(s, x, y + size * k * 0.04);
  return g.measureText(s).width;
}

function lines(g: G, s: string, x: number, y: number, max: number, size: number, c: string, weight = 600, align: CanvasTextAlign = 'left') {
  g.font = `${weight} ${size}px ${FONT}`;
  const words = s.split(' ');
  if (g.measureText(s).width * 0.85 <= max || words.length < 2) { line(g, s, x, y, max, size, c, weight, align); return; }
  let cut = 1, best = Infinity;
  for (let i = 1; i < words.length; i++) { const d = Math.max(g.measureText(words.slice(0, i).join(' ')).width, g.measureText(words.slice(i).join(' ')).width); if (d < best) { best = d; cut = i; } }
  const k = Math.max(0.75, Math.min(0.9, max / best)), z = size * k;
  g.font = `${weight} ${z}px ${FONT}`;
  line(g, words.slice(0, cut).join(' '), x, y - z * 0.55, max, z, c, weight, align);
  line(g, words.slice(cut).join(' '), x, y + z * 0.55, max, z, c, weight, align);
}

function arrow(g: G, x: number, y: number, r: number, t: Turn, c = WHITE) {
  g.save(); g.translate(x, y); g.rotate(t === 'left' ? -Math.PI / 2 : t === 'right' ? Math.PI / 2 : 0); g.scale(r, r);
  g.fillStyle = c; g.beginPath();
  for (const [a, b] of [[0, -1], [0.85, -0.1], [0.58, 0.16], [0.2, -0.24], [0.2, 1], [-0.2, 1], [-0.2, -0.24], [-0.58, 0.16], [-0.85, -0.1]]) g.lineTo(a, b);
  g.fill(); g.restore();
}

function icon(g: G, kind: Icon, x: number, y: number, r: number, c = WHITE) {
  g.save(); g.translate(x, y); g.scale(r / 10, r / 10);
  g.fillStyle = g.strokeStyle = c; g.lineCap = 'round'; g.lineJoin = 'round'; g.lineWidth = 1.8;
  const poly = (...p: number[]) => { g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.fill(); };
  const stroke = (...p: number[]) => { g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); };
  const head = (a: number, b: number, q = 1.7) => { g.beginPath(); g.arc(a, b, q, 0, 7); g.fill(); };
  const man = (a: number, b = 0, k = 1) => { g.save(); g.translate(a, b); g.scale(k, k); head(0, -6.5); g.fillRect(-1.9, -4, 3.8, 6.5); g.fillRect(-1.5, 2, 1.3, 6); g.fillRect(0.2, 2, 1.3, 6); g.fillRect(-3.1, -3.8, 0.9, 5.5); g.fillRect(2.2, -3.8, 0.9, 5.5); g.restore(); };
  const woman = (a: number) => { g.save(); g.translate(a, 0); head(0, -6.5); poly(-1.4, -4, 1.4, -4, 3.4, 3.5, -3.4, 3.5); g.fillRect(-1.3, 3, 1.1, 5); g.fillRect(0.2, 3, 1.1, 5); g.restore(); };
  switch (kind) {
    case 'stairs': stroke(-8, 8, -8, 4, -4, 4, -4, 0, 0, 0, 0, -4, 4, -4, 4, -8, 8, -8); g.fillRect(-8.9, 7, 17.8, 1.9); stroke(8, -8, 8, 8); head(-5, -6); stroke(-5, -3, -3, 1, -2, 3.5); break;
    case 'elevator': g.lineWidth = 1.2; g.strokeRect(-8.5, -8.5, 17, 17); man(-4.6, 1, 0.72); man(0.2, 1, 0.72); poly(5, -5, 7.2, -1.5, 2.8, -1.5); poly(5, 5, 7.2, 1.5, 2.8, 1.5); break;
    case 'restroom': man(-4.2, 0); woman(4.4); g.fillRect(-0.2, -8, 0.7, 16); break;
    case 'exit': g.lineWidth = 1.3; stroke(3, -1, 3, -9, 9, -9, 9, 9, 3, 9); g.lineWidth = 2; head(-1, -6.5); stroke(-2, -3, -4, 2, -1, 4.5, -1, 8.5); stroke(-4, 2, -5.5, 6, -9, 6); stroke(-7.5, -1, -6, -3.5, -2, -3.5, 0.5, -1, 3, -1.5); break;
    case 'place': case 'wing': case 'rooms': g.beginPath(); g.moveTo(0, 9); g.bezierCurveTo(-3, 4, -6.5, 1, -6.5, -2.5); g.arc(0, -2.5, 6.5, Math.PI, 0); g.bezierCurveTo(6.5, 1, 3, 4, 0, 9); g.moveTo(2.6, -2.5); g.arc(0, -2.5, 2.6, 0, 7); g.fill('evenodd'); break;
    default: { const never: never = kind; void never; }
  }
  g.restore();
}

function tile(g: G, kind: Icon, x: number, y: number, s: number, c: number) {
  g.fillStyle = css(c); g.beginPath(); g.roundRect(x - s / 2, y - s / 2, s, s, s * 0.12); g.fill();
  icon(g, kind, x, y, s * 0.38);
}

function bold(g: G, s: string, x: number, y: number, max: number, size: number, align: CanvasTextAlign, squeeze = 0.6, weight = 700) {
  g.font = `${weight} ${size}px ${FONT}`;
  const k = Math.min(1, max / (g.measureText(s).width || 1)), sx = Math.max(0.78, k);
  g.save(); g.translate(x, y); g.scale(sx, 1);
  line(g, s, 0, 0, max / sx + 1, size, WHITE, weight, align, squeeze);
  g.restore();
}

function drawRows(g: G, w: number, h: number, d: Direction, rows: Row[]) {
  ground(g, INK, w, h);
  const n = Math.max(d.front.length, d.back.length), band = h * (BAND / d.h), rh = (h - band) / n, top = band + (n - rows.length) * rh / 2;
  fill(g, d.accent, -20, -20, w + 40, band + 20);
  if (!rows.length && d.idle) bold(g, d.idle, w / 2, (h + band) / 2, w * 0.85, rh * 0.68, 'center');
  rows.forEach((r, i) => {
    const y = top + i * rh, m = y + rh / 2, red = r.icon === 'exit', flip = r.turn === 'right', X = (v: number) => (flip ? w - v : v);
    if (red) fill(g, EXIT_RED, -20, y, w + 40, rh + (y + rh > h - 2 ? 20 : 0));
    else if (r.icon === 'wing' && r.color !== undefined) fill(g, r.color, -20, y, w + 40, rh);
    else if (i) fill(g, 'rgba(255,255,255,.2)', rh * 0.2, y, w - rh * 0.4, Math.max(1, rh * 0.03));
    arrow(g, X(rh * 0.48), m, rh * 0.32, r.turn);
    const right = Math.min(r.also.length, w / rh > 6 ? 2 : 1), room = w - right * rh * 0.95 - rh * 0.25;
    let x0 = rh * 0.95;
    if (r.icon !== 'wing' && r.icon !== 'rooms' && w / rh > 5) { tile(g, r.icon, X(x0 + rh * 0.42), m, rh * 0.8, r.color ?? ICON_BG[r.icon] ?? 0x55627a); x0 += rh * 1.0; }
    else if (r.icon === 'rooms' && r.color !== undefined) { fill(g, r.color, X(rh * 1.05) - rh * 0.08, m - rh * 0.34, rh * 0.16, rh * 0.68); x0 = rh * 1.3; }
    r.also.slice(0, right).forEach((k, j) => tile(g, k, X(w - rh * (0.55 + j * 0.88)), m, rh * 0.78, ICON_BG[k] ?? 0x55627a));
    bold(g, r.text, X(x0), m, room - x0, rh * 0.68, flip ? 'right' : 'left');
  });
}

export const directionKey = (d: Direction, rows: Row[]) => `D|${d.accent}|${rows.length ? '' : d.idle ?? ''}|${Math.max(d.front.length, d.back.length)}|${Math.round((d.w / d.h) * 10)}|${rows.map((r) => `${r.icon}${r.turn}${r.text}${r.also}`).join('/')}`;
export const drawDirection = (d: Direction, rows: Row[]): Draw => (g, w, h) => drawRows(g, w, h, d, rows);

export const markKey = (m: Mark) => `M|${m.plain ? 'plain' : m.kind}|${m.blade ? 1 : 0}|${m.floor ?? ''}|${m.title}|${m.sub}|${m.accent}|${Math.round((m.w / m.h) * 10)}`;

export const drawMark = (m: Mark): Draw => (g, w, h) => {
  const wide = m.w / m.h > 2.2;
  if (m.kind === 'exit') {
    ground(g, '#1a1414', w, h);
    g.fillStyle = '#ff3328'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `800 ${h * 0.98}px ${FONT}`;
    const k = Math.min(1, (w * 0.86) / g.measureText('EXIT').width);
    g.save(); g.translate(w / 2, h * 0.54); g.scale(k, 1); g.fillText('EXIT', 0, 0); g.restore();
    return;
  }
  if (m.kind === 'room') {
    if (m.plain) { ground(g, m.accent, w, h); line(g, m.title, w / 2, h / 2, w * 0.84, h * 0.7, '#efe9dc', 600, 'center', 0.5); return; }
    if (m.blade) { ground(g, m.accent, w, h); fill(g, WHITE, -20, h * 0.9, w + 40, h); line(g, m.title, w / 2, h * 0.46, w * 0.9, h * 0.72, WHITE, 800, 'center', 0.5); return; }
    if (wide) { ground(g, m.accent, w, h); bold(g, m.sub ? `${m.title}  ${m.sub}` : m.title, w / 2, h / 2, w - h * 0.8, h * 0.62, 'center'); return; }
    ground(g, PAPER, w, h);
    if (m.sub) {
      fill(g, m.accent, -20, -20, w + 40, h * 0.58 + 20);
      line(g, m.title, w / 2, h * 0.3, w * 0.88, h * 0.46, WHITE, 800, 'center', 0.5);
      lines(g, m.sub, w / 2, h * 0.79, w * 0.9, h * 0.19, css(INK), 700, 'center');
    } else {
      fill(g, m.accent, -20, -20, w * 0.09 + 20, h + 40);
      lines(g, m.title, w * 0.55, h / 2, w * 0.82, h * 0.3, css(INK), 800, 'center');
    }
    return;
  }
  const kind: Icon = m.kind;
  ground(g, m.accent, w, h);
  if (m.blade) { g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = w * 0.035; g.strokeRect(w * 0.06, h * 0.06, w * 0.88, h * 0.88); icon(g, kind, w / 2, h / 2, w * 0.34); return; }
  if (wide) {
    icon(g, kind, h * 0.62, h / 2, h * 0.36);
    if (kind === 'restroom' || m.w / m.h > 5.5) bold(g, m.title, h * 1.3, h / 2, w - h * 1.6, h * 0.6, 'left');
    else { bold(g, m.title, h * 1.25, h * 0.4, w - h * 1.5, h * 0.54, 'left', 0.55, 800); line(g, m.sub, h * 1.25, h * 0.8, w - h * 1.5, h * 0.26, WHITE, 600); }
    return;
  }
  if (m.floor) {
    if (m.title === 'EXIT') { fill(g, EXIT_RED, -20, -20, w + 40, h * 0.26 + 20); line(g, 'EXIT', w / 2, h * 0.135, w * 0.8, h * 0.21, WHITE, 800, 'center'); }
    else bold(g, m.title.toUpperCase().replace(/^(\S+) STAIRS?$/, (all, a) => (a.length > 5 ? a : all)), w / 2, h * 0.14, w * 0.86, h * 0.14, 'center', 0.55, 800);
    line(g, m.floor, w * 0.34, h * 0.54, w * 0.5, h * 0.48, WHITE, 800, 'center', 0.5);
    icon(g, kind, w * 0.76, h * 0.54, w * 0.17);
    line(g, m.sub, w / 2, h * 0.88, w * 0.86, h * 0.1, WHITE, 600, 'center');
    return;
  }
  icon(g, kind, w / 2, h * 0.4, w * 0.36);
  line(g, m.title, w / 2, h * 0.84, w * 0.86, h * 0.14, WHITE, 700, 'center');
};

export const drawDirectory = (wf: Wayfinding, d: Directory): Draw => (g, w, h) => {
  const broad = d.w > 1.5;
  ground(g, INK, w, h);
  const head = h * 0.17;
  fill(g, 0x13294b, -20, -20, w + 40, head + 20); fill(g, 0xe84a27, -20, head, w + 40, h * 0.015);
  const sign = d.title.length > 24 ? d.title.replace(/ (for|of) .*$/i, (m) => (d.title.length - m.length >= 10 ? '' : m)) : d.title;
  bold(g, sign, w * 0.04, head * 0.5, w * (broad ? 0.68 : 0.92), head * 0.4, 'left', 0.5);
  if (broad) line(g, 'DIRECTORY', w * 0.96, head * 0.5, w * 0.2, head * 0.26, '#ffb08a', 700, 'right');
  const top = head + h * 0.06, mapW = broad ? w * 0.46 : 0, x0 = broad ? w * 0.52 : w * 0.05, rw_ = w - x0 - w * 0.03;
  if (broad) {
    const mx = w * 0.03, my = top - h * 0.01, mh = h - my - h * 0.04;
    fill(g, '#e9e6de', mx, my, mapW, mh);
    drawPlan(g, wf, d, mx + 8, my + 8, mapW - 16, mh - 16 - h * 0.09);
    line(g, `${d.floor}  ·  You are here`, mx + mapW / 2, my + mh - h * 0.05, mapW - 20, h * 0.05, css(EXIT_RED), 800, 'center');
  }
  const rows = d.rows.slice(0, 8), rh = Math.min(h * 0.11, (h - top - h * 0.03) / Math.max(6, rows.length));
  rows.forEach((r, i) => {
    const y = top + (i + 0.5) * rh;
    fill(g, r.color ?? 0x8a94a6, x0, y - rh * 0.32, rh * 0.3, rh * 0.64);
    const wt = r.wing ? 800 : 600, side = r.where ? line(g, r.where, x0 + rw_, y, rw_ * 0.3, rh * 0.46, '#c8d0dc', 600, 'right', 0.65) + rh * 0.35 : 0;
    bold(g, r.text, x0 + rh * 0.55, y, rw_ - side - rh * 0.55, rh * 0.54, 'left', 0.55, wt);
    fill(g, 'rgba(255,255,255,.12)', x0, y + rh / 2, rw_, 1);
  });
};

function drawPlan(g: G, wf: Wayfinding, d: Directory, x: number, y: number, w: number, h: number) {
  const fx = -d.n[0], fz = -d.n[1], rot = ([px, pz]: XZ): XZ => [-px * fz + pz * fx, -(px * fx + pz * fz)];
  const rooms = wf.plan.rooms.filter((r) => r.kind !== 'reserved');
  const b = wf.plan.bounds, cs = ([[b.x0, b.z0], [b.x1, b.z0], [b.x0, b.z1], [b.x1, b.z1]] as XZ[]).map(rot);
  const x0 = Math.min(...cs.map((c) => c[0])), x1 = Math.max(...cs.map((c) => c[0])), y0 = Math.min(...cs.map((c) => c[1])), y1 = Math.max(...cs.map((c) => c[1]));
  const k = Math.min(w / (x1 - x0), h / (y1 - y0)), ox = x + (w - (x1 - x0) * k) / 2 - x0 * k, oy = y + (h - (y1 - y0) * k) / 2 - y0 * k;
  const P = (p: XZ): XZ => { const q = rot(p); return [ox + q[0] * k, oy + q[1] * k]; };
  for (const r of rooms) {
    g.beginPath();
    for (const ring of r.poly) { ring.forEach((p, i) => { const [a, c] = P(p); if (i) g.lineTo(a, c); else g.moveTo(a, c); }); g.closePath(); }
    const open = isCirculation(r.kind), wing = wf.wings.list[wf.wings.of[r.i]];
    g.fillStyle = open ? '#ffffff' : '#a7adb6'; g.fill('evenodd');
    if (open && wf.wings.list.length && Math.max(rw(r.box), rd(r.box)) > 20) {
      g.save(); g.clip('evenodd'); g.globalAlpha = 0.85;
      const s = Math.max(1.5, Math.sqrt(rw(r.box) * rd(r.box) / 500));
      for (let i = r.box.x0; i < r.box.x1; i += s) for (let j = r.box.z0; j < r.box.z1; j += s) {
        const [a, c] = P([i + s / 2, j + s / 2]); fill(g, wf.wings.list[wf.wings.at(i + s / 2, j + s / 2, r.i)].color, a - (s * k) / 2 - 0.5, c - (s * k) / 2 - 0.5, s * k + 1, s * k + 1);
      }
      g.restore();
    } else if (wing) { g.globalAlpha = open ? 0.85 : 0.4; g.fillStyle = css(wing.color); g.fill('evenodd'); g.globalAlpha = 1; }
    g.strokeStyle = 'rgba(40,48,60,.35)'; g.lineWidth = 0.8; g.stroke();
  }
  const s = clamp(w * 0.05, 10, 22);
  for (const { link } of wf.links) tile(g, link.kind === 'elevator' ? 'elevator' : 'stairs', ...P(link.spot), s, link.kind === 'elevator' ? LIFT : STAIR);
  for (const e of wf.plan.exits) { const [a, c] = P(e.door.at); fill(g, EXIT_RED, a - s * 0.3, c - s * 0.3, s * 0.6, s * 0.6); }
  const [a, c] = P(d.at);
  g.fillStyle = '#ffd21f'; g.strokeStyle = css(INK); g.lineWidth = 3; g.beginPath(); g.arc(a, c, s * 0.45, 0, 7); g.fill(); g.stroke();
}
