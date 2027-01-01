import { makeRng } from '../../../core/load.ts';
import type { Field, Figure } from './wide-campusoffice-fields.ts';

type G = CanvasRenderingContext2D;
export type Sheet = 'poster' | 'board' | 'cork' | 'degree';
export const SIZE: Record<Sheet, [number, number]> = { poster: [480, 340], board: [480, 320], cork: [420, 300], degree: [300, 220] };

const HAND = '"Segoe Print", "Bradley Hand", "Comic Sans MS", "Chalkboard SE", "Marker Felt", cursive, sans-serif';
const SANS = 'Helvetica, Arial, sans-serif', SERIF = 'Georgia, "Times New Roman", serif';

function pen(g: G) {
  g.lineCap = 'round'; g.lineJoin = 'round'; g.textBaseline = 'alphabetic';
  const path = (p: number[]) => { g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); };
  const P = {
    fill(c: string, x: number, y: number, w: number, h: number) { g.fillStyle = c; g.fillRect(x, y, w, h); },
    say(t: string, x: number, y: number, size: number, c: string, max: number, font = SANS, weight = 'bold', align: CanvasTextAlign = 'left') {
      g.font = `${weight} ${size}px ${font}`;
      const w = g.measureText(t).width;
      if (w > max) g.font = `${weight} ${Math.max(6, Math.floor((size * max) / w))}px ${font}`;
      g.fillStyle = c; g.textAlign = align; g.fillText(t, x, y);
    },
    line(c: string, lw: number, ...p: number[]) { g.strokeStyle = c; g.lineWidth = lw; path(p); g.stroke(); },
    poly(c: string, ...p: number[]) { g.fillStyle = c; path(p); g.closePath(); g.fill(); },
    box(c: string, lw: number, x: number, y: number, w: number, h: number) { g.strokeStyle = c; g.lineWidth = lw; g.strokeRect(x, y, w, h); },
    ring(c: string, lw: number, x: number, y: number, r: number, ry = r) { g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); g.ellipse(x, y, r, ry, 0, 0, Math.PI * 2); g.stroke(); },
    dot(c: string, x: number, y: number, r: number, ry = r, a = 0) { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, r, ry, a, 0, Math.PI * 2); g.fill(); },
    curve(c: string, lw: number, n: number, f: (t: number) => [number, number]) { const p: number[] = []; for (let i = 0; i <= n; i++) p.push(...f(i / n)); P.line(c, lw, ...p); },
    text(c: string, x: number, y: number, w: number, rows: number, R: () => number, gap = 10) { for (let i = 0; i < rows; i++) P.fill(c, x, y + i * gap, i === rows - 1 ? w * (0.4 + R() * 0.4) : w * (0.9 + R() * 0.1), 3.5); },
  };
  return P;
}
type Pen = ReturnType<typeof pen>;

function figure(P: Pen, g: G, m: Figure, x: number, y: number, w: number, h: number, ink: string, a: string, b: string, R: () => number, solid: boolean) {
  const cx = x + w / 2, cy = y + h / 2, s = Math.min(w, h), X = (u: number) => x + u * w, Y = (v: number) => y + v * h;
  const axes = () => { if (solid) for (let i = 1; i < 4; i++) P.line('rgba(0,0,0,0.1)', 1, X(0.1), Y(i * 0.22), X(0.97), Y(i * 0.22)); P.line(ink, 2.5, X(0.1), Y(0.05), X(0.1), Y(0.9), X(0.97), Y(0.9)); };
  const shape = (c: string, ...p: number[]) => (solid ? P.poly(c, ...p) : P.line(c, 3.5, ...p, p[0], p[1]));
  const blob = (c: string, px: number, py: number, r: number, ry = r, t = 0) => { if (solid) P.dot(c, px, py, r, ry, t); else { g.save(); g.translate(px, py); g.rotate(t); P.ring(c, 3, 0, 0, r, ry); g.restore(); } };
  const clip = (fn: () => void) => { g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); fn(); g.restore(); };
  switch (m) {
    case 'curve':
      axes();
      for (let i = 0; i < 18; i++) { const t = R(); P.dot(b, X(0.14 + t * 0.8), Y(0.82 - 0.62 * t + (R() - 0.5) * 0.2), 4); }
      P.curve(a, 4, 20, (t) => [X(0.12 + t * 0.83), Y(0.84 - 0.66 * t)]);
      return;
    case 'math':
      P.line(ink, 2.5, X(0.05), cy, X(0.95), cy); P.line(ink, 2.5, cx, Y(0.05), cx, Y(0.95));
      P.curve(a, 4, 40, (t) => [X(0.1 + t * 0.8), cy - Math.sin((t - 0.5) * 6) * h * 0.3 * (t - 0.5) * 2.4]);
      P.curve(b, 3, 40, (t) => [X(0.15 + t * 0.7), Y(0.15 + (1 - (t - 0.5) ** 2 * 4) * 0.65)]);
      return;
    case 'bars':
      axes();
      for (let i = 0; i < 5; i++) for (let j = 0; j < 2; j++) {
        const bw = (w * 0.82) / 5, bh = h * (0.25 + i * 0.08 + R() * 0.2 - j * 0.08), bx = X(0.14) + i * bw + j * bw * 0.4;
        if (solid) P.fill(j ? b : a, bx, Y(0.9) - bh, bw * 0.36, bh); else P.box(j ? b : a, 3, bx, Y(0.9) - bh, bw * 0.36, bh);
      }
      return;
    case 'bell':
      axes();
      P.curve(a, 4, 40, (t) => [X(0.12 + t * 0.83), Y(0.88 - 0.72 * Math.exp(-((t - 0.42) ** 2) / 0.025))]);
      P.curve(b, 4, 40, (t) => [X(0.12 + t * 0.83), Y(0.88 - 0.5 * Math.exp(-((t - 0.64) ** 2) / 0.03))]);
      return;
    case 'network': {
      const cols = [3, 4, 4, 2], at = (i: number, j: number): [number, number] => [X(0.12 + i * 0.25), cy + (j - (cols[i] - 1) / 2) * h * 0.23];
      for (let i = 0; i < 3; i++) for (let j = 0; j < cols[i]; j++) for (let k = 0; k < cols[i + 1]; k++) P.line(solid ? 'rgba(60,80,110,0.45)' : 'rgba(30,40,90,0.5)', 1.5, ...at(i, j), ...at(i + 1, k));
      cols.forEach((n, i) => { for (let j = 0; j < n; j++) blob(i % 2 ? b : a, ...at(i, j), s * 0.065); });
      return;
    }
    case 'circuit':
      P.box(ink, 3.5, X(0.35), Y(0.3), w * 0.3, h * 0.4);
      if (solid) P.fill(a, X(0.38), Y(0.34), w * 0.24, h * 0.32);
      for (let i = 0; i < 4; i++) for (const d of [-1, 1]) {
        const py = Y(0.36 + i * 0.095), ex = cx + d * w * 0.15, ty = Y(0.12 + i * 0.25);
        P.line(i % 2 ? b : a, 3, ex, py, ex + d * w * 0.08, py, ex + d * w * 0.16, ty, cx + d * w * 0.44, ty); P.dot(ink, cx + d * w * 0.44, ty, 5);
      }
      return;
    case 'truss': {
      const n = 6, t = Y(0.38), u = Y(0.7), st = (w * 0.9) / n;
      P.line(ink, 4, X(0.05), u, X(0.95), u); P.line(ink, 4, X(0.05) + st, t, X(0.95) - st, t);
      for (let i = 0; i < n; i++) { const c = X(0.05) + i * st; if (i < n - 1) P.line(i % 2 ? a : ink, 3, c, u, c + st, t); else P.line(ink, 3.5, c, t, c + st, u); if (i) P.line(ink, 2, c, u, c, t); }
      for (const e of [0.05, 0.95]) P.poly(ink, X(e), u, X(e) - 10, u + 16, X(e) + 10, u + 16);
      for (let i = 1; i < n; i++) { const c = X(0.05) + i * st; P.line(b, 3, c, Y(0.14), c, t - 10); P.poly(b, c - 6, t - 16, c + 6, t - 16, c, t - 6); }
      P.line(ink, 1.5, X(0.05), Y(0.92), X(0.95), Y(0.92));
      return;
    }
    case 'wave':
      P.line(ink, 1.5, x, cy, x + w, cy);
      P.curve(a, 4, 90, (t) => [X(t), cy - Math.sin(t * 26) * h * 0.42 * Math.sin(t * Math.PI)]);
      P.curve(b, 2.5, 60, (t) => [X(t), cy - h * 0.42 * Math.sin(t * Math.PI)]);
      P.curve(b, 2.5, 60, (t) => [X(t), cy + h * 0.42 * Math.sin(t * Math.PI)]);
      return;
    case 'molecule': {
      const r = s * 0.18, hex = (hx: number, hy: number) => { const p: number[] = []; for (let i = 0; i <= 6; i++) p.push(hx + r * Math.cos((i * Math.PI) / 3 + Math.PI / 6), hy + r * Math.sin((i * Math.PI) / 3 + Math.PI / 6)); P.line(ink, 3.5, ...p); P.ring(ink, 2, hx, hy, r * 0.58); };
      const hx = cx - r * 1.2;
      hex(hx, cy); hex(hx + r * 1.732, cy);
      P.line(ink, 3.5, hx + r * 2.6, cy - r / 2, hx + r * 3.3, cy - r); P.dot(b, hx + r * 3.4, cy - r * 1.05, r * 0.3);
      P.line(ink, 3.5, hx, cy + r, hx, cy + r * 1.7); P.dot(a, hx, cy + r * 1.9, r * 0.3);
      P.line(ink, 3.5, hx + r * 1.732, cy + r, hx + r * 2.4, cy + r * 1.5); P.dot(b, hx + r * 2.5, cy + r * 1.6, r * 0.25);
      return;
    }
    case 'helix':
      for (let i = 1; i < 18; i++) { const t = i / 18, o = Math.sin(t * 12) * h * 0.34; P.line(i % 2 ? '#c8a050' : '#8aa8a0', 3.5, X(t), cy - o, X(t), cy + o); }
      P.curve(a, 5, 80, (t) => [X(t), cy - Math.sin(t * 12) * h * 0.34]);
      P.curve(b, 5, 80, (t) => [X(t), cy + Math.sin(t * 12) * h * 0.34]);
      return;
    case 'cells': {
      const r = s * 0.13;
      clip(() => { for (let i = -1; i < 10; i++) for (let j = -1; j < 10; j++) {
        const hx = x + i * r * 1.5, hy = y + (j + (i & 1) * 0.5) * r * 1.732, p: number[] = [];
        for (let k = 0; k < 6; k++) p.push(hx + r * Math.cos((k * Math.PI) / 3), hy + r * Math.sin((k * Math.PI) / 3));
        const q = R();
        if (solid) { P.poly(q < 0.4 ? a : q < 0.7 ? b : '#8a90b0', ...p); P.line('#f4f2ec', 2, ...p, p[0], p[1]); } else if (i < 4 && j < 3) P.line(q < 0.5 ? a : ink, 2.5, ...p, p[0], p[1]);
      } });
      return;
    }
    case 'strata': {
      const cols = ['#d8c08a', '#b8805a', '#8a9a7a', '#c8a070', '#7a6a60', '#a85a48'];
      clip(() => cols.forEach((c, i) => {
        const p: number[] = [];
        for (let j = 0; j <= 24; j++) { const t = j / 24; p.push(X(t), Y(0.1 + i * 0.15 + 0.08 * Math.sin(t * 6 + 1) + (t > 0.62 ? 0.1 : 0))); }
        if (solid) P.poly(c, ...p, x + w, y + h + 40, x, y + h + 40); else P.line(i % 2 ? a : ink, 2.5, ...p);
      }));
      P.box(ink, 2, x, y, w, h);
      return;
    }
    case 'river': case 'map':
      if (solid) P.fill('#e2e6d0', x, y, w, h);
      if (m === 'map') {
        const cols = ['#b8cc98', '#e0c890', '#c8a8a0', '#a8c0d0'];
        for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) { const px = X(i / 4) + 4, py = Y(j / 3) + 4, c = cols[Math.floor(R() * 4)]; if (solid) P.fill(c, px, py, w / 4 - 8, h / 3 - 8); else P.box(ink, 1.5, px, py, w / 4 - 8, h / 3 - 8); }
      } else for (let i = 0; i < 4; i++) { P.ring('rgba(120,110,80,0.5)', 1.5, X(0.22), Y(0.3), 10 + i * 10, 8 + i * 7); P.ring('rgba(120,110,80,0.5)', 1.5, X(0.8), Y(0.72), 9 + i * 9, 7 + i * 7); }
      P.curve(solid ? '#3a78b0' : ink, 6, 40, (t) => [X(0.55 + 0.12 * Math.sin(t * 7)), Y(t)]);
      P.curve(solid ? '#3a78b0' : ink, 3.5, 20, (t) => [X(t * 0.55), Y(0.75 - t * 0.2 + 0.04 * Math.sin(t * 8))]);
      for (const t of [0.2, 0.5, 0.8]) P.dot(b, X(0.55 + 0.12 * Math.sin(t * 7)), Y(t), 6);
      P.box(ink, 2, x, y, w, h);
      return;
    case 'leaf':
      for (const [o, k] of [[-0.2, 1], [0.22, 0.8]]) {
        const bx = cx + o * w, top = (t: number): [number, number] => [bx + Math.sin(t * 3) * 8, Y(0.98 - t * 0.92 * k)];
        P.curve(solid ? '#5a4a2a' : ink, 3.5, 20, top);
        for (let i = 0; i < 5; i++) for (const d of [-1, 1]) {
          const [lx, ly] = top(0.18 + i * 0.17), l = s * (0.15 - i * 0.018) * k;
          blob(solid ? (i % 2 ? '#5a8a48' : '#3e6e3a') : b, lx + d * l * 0.9, ly - l * 0.4, l, l * 0.42, -d * 0.5);
        }
      }
      return;
    case 'plots': {
      const cols = ['#7a9a48', '#c8b060', '#5a7a3a', '#a8b868', '#b89a68'];
      for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
        const px = X(i / 4) + 3, py = Y(j / 3) + 3, pw = w / 4 - 6, ph = h / 3 - 6;
        if (solid) { P.fill(cols[(i * 2 + j) % 5], px, py, pw, ph); for (let q = 6; q < ph; q += 7) P.line('rgba(40,50,20,0.3)', 1.5, px + 3, py + q, px + pw - 3, py + q); }
        else { P.box(ink, 2, px, py, pw, ph); if ((i + j) % 2) P.line(a, 3, px + 8, py + 8, px + pw - 8, py + ph - 8); }
      }
      return;
    }
    case 'orbit':
      if (solid) { P.fill('#101830', x, y, w, h); for (let i = 0; i < 50; i++) P.dot('rgba(255,255,255,0.7)', X(R()), Y(R()), 1.2); }
      P.dot(b, cx, cy, s * 0.09);
      for (let i = 1; i <= 3; i++) { const rx = (w / 2 - 8) * (i / 3), ry = (h / 2 - 8) * (i / 3); P.ring(solid ? 'rgba(220,230,255,0.7)' : ink, 2, cx, cy, rx, ry); P.dot(solid ? '#a8c8f0' : a, cx + Math.cos(i * 2) * rx, cy + Math.sin(i * 2) * ry, 7); }
      return;
    case 'paw':
      blob(a, cx, cy + s * 0.16, s * 0.22, s * 0.18);
      for (const [u, v] of [[-0.3, -0.06], [-0.12, -0.26], [0.12, -0.26], [0.3, -0.06]]) blob(a, cx + u * s, cy + v * s, s * 0.09, s * 0.12, u);
      return;
    case 'pulse':
      if (solid) for (let i = 0; i <= 10; i++) { P.line('rgba(200,80,80,0.2)', 1, X(i / 10), y, X(i / 10), y + h); P.line('rgba(200,80,80,0.2)', 1, x, Y(i / 10), x + w, Y(i / 10)); }
      for (const v of [0.35, 0.75]) {
        const p: number[] = [];
        for (let i = 0; i < 3; i++) { const o = i / 3, k = v < 0.5 ? 1 : 0.5; p.push(X(o), Y(v), X(o + 0.1), Y(v), X(o + 0.13), Y(v - 0.05 * k), X(o + 0.16), Y(v), X(o + 0.19), Y(v - 0.28 * k), X(o + 0.22), Y(v + 0.12 * k), X(o + 0.25), Y(v), X(o + 0.333), Y(v)); }
        P.line(v < 0.5 ? b : a, 3.5, ...p);
      }
      return;
    case 'audio':
      for (let i = 0; i <= 6; i++) P.line('rgba(80,80,80,0.25)', 1, X(0.08 + i * 0.145), Y(0.05), X(0.08 + i * 0.145), Y(0.95));
      for (let i = 0; i <= 5; i++) P.line('rgba(80,80,80,0.25)', 1, X(0.08), Y(0.05 + i * 0.18), X(0.95), Y(0.05 + i * 0.18));
      for (const [c, o] of [[a, 0], [b, 0.15]] as [string, number][]) {
        const p: number[] = [];
        for (let i = 0; i <= 6; i++) { const px = X(0.08 + i * 0.145), py = Y(0.2 + o + (i / 6) ** 2 * 0.45 + R() * 0.06); p.push(px, py); P.ring(c, 3, px, py, 6); }
        P.line(c, 3, ...p);
      }
      return;
    case 'timeline':
      P.line(ink, 3, X(0.05), cy, X(0.95), cy);
      for (let i = 0; i < 5; i++) {
        const px = X(0.12 + i * 0.19), d = i % 2 ? 1 : -1, py = cy + d * h * (0.25 + (i % 3) * 0.06);
        P.line(ink, 2, px, cy, px, py); P.dot(i % 2 ? b : a, px, cy, 7);
        if (solid) P.fill(i % 2 ? b : a, px - w * 0.09, py - 12, w * 0.18, 24); else P.box(i % 2 ? b : a, 3, px - w * 0.08, py - 10, w * 0.16, 20);
      }
      return;
    case 'book':
      for (const d of [-1, 1]) {
        shape(a, cx, Y(0.25), cx + d * s * 0.52, Y(0.14), cx + d * s * 0.52, Y(0.8), cx, Y(0.9));
        if (solid) P.poly('#f6f0e0', cx + d * 3, Y(0.24), cx + d * s * 0.47, Y(0.13), cx + d * s * 0.47, Y(0.74), cx + d * 3, Y(0.84));
        for (let i = 0; i < 7; i++) P.line(solid ? '#8a8070' : ink, 1.8, cx + d * 12, Y(0.33 + i * 0.07), cx + d * s * 0.4, Y(0.24 + i * 0.07));
      }
      return;
    case 'scales':
      P.line(a, 6, cx, Y(0.08), cx, Y(0.9)); P.line(a, 8, cx - s * 0.25, Y(0.92), cx + s * 0.25, Y(0.92)); P.line(a, 5, cx - s * 0.42, Y(0.22), cx + s * 0.42, Y(0.22)); P.dot(b, cx, Y(0.1), 8);
      for (const d of [-1, 1]) { const px = cx + d * s * 0.42; P.line(a, 2.5, px - s * 0.16, Y(0.6), px, Y(0.22), px + s * 0.16, Y(0.6)); g.fillStyle = a; g.beginPath(); g.arc(px, Y(0.6), s * 0.17, 0, Math.PI); g.fill(); }
      return;
    case 'plan':
      P.box(ink, 5, X(0.06), Y(0.08), w * 0.88, h * 0.8);
      P.line(ink, 3.5, X(0.45), Y(0.08), X(0.45), Y(0.6)); P.line(ink, 3.5, X(0.06), Y(0.55), X(0.32), Y(0.55));
      P.line(ink, 3.5, X(0.45), Y(0.45), X(0.94), Y(0.45)); P.line(ink, 3.5, X(0.7), Y(0.45), X(0.7), Y(0.88));
      g.strokeStyle = a; g.lineWidth = 2;
      for (const [u, v] of [[0.32, 0.55], [0.45, 0.6]]) { g.beginPath(); g.arc(X(u), Y(v), w * 0.12, 0, Math.PI / 2); g.stroke(); }
      P.box(a, 2, X(0.12), Y(0.16), w * 0.2, h * 0.25); P.ring(a, 2, X(0.7), Y(0.27), h * 0.1);
      P.line(b, 2, X(0.06), Y(0.96), X(0.94), Y(0.96));
      return;
    case 'staff':
      for (let r = 0; r < 3; r++) {
        const t = y + 16 + (r * h) / 3, gap = h / 22;
        for (let i = 0; i < 5; i++) P.line(ink, 1.3, x, t + i * gap, x + w, t + i * gap);
        for (let i = 0; i <= 3; i++) P.line(ink, 1.8, X(i / 3), t, X(i / 3), t + gap * 4);
        for (let i = 0; i < 9; i++) { const nx = X(0.08 + i * 0.1), ny = t + (Math.floor(R() * 8) * gap) / 2; P.dot(ink, nx, ny, gap * 0.75, gap * 0.55, -0.3); P.line(ink, 1.8, nx + gap * 0.65, ny, nx + gap * 0.65, ny - gap * 3); }
      }
      return;
    case 'stage':
      if (solid) P.fill('#1a1020', x, y, w, h);
      shape(solid ? 'rgba(255,220,150,0.35)' : b, cx - 10, y, cx + 10, y, cx + w * 0.3, Y(0.9), cx - w * 0.3, Y(0.9));
      blob(b, cx, Y(0.88), w * 0.3, h * 0.07);
      for (const d of [0, 1]) shape(solid ? '#9a2a30' : a, X(d), y, X(d ? 0.72 : 0.28), y, X(d ? 0.9 : 0.1), Y(0.6), X(d ? 0.84 : 0.16), y + h, X(d), y + h);
      if (solid) P.fill('#7a1e26', x, y, w, h * 0.12);
      return;
    case 'swatch': {
      const cols = ['#b8483a', '#d89a40', '#e0c860', '#4a7a6a', '#2a4a70', '#2a2a2e'];
      if (solid) { P.fill('#e8dcc4', x, y, w, h); P.fill(cols[4], X(0.05), Y(0.1), w * 0.45, h * 0.55); P.dot(cols[0], X(0.58), Y(0.45), s * 0.3); P.fill(cols[1], X(0.25), Y(0.6), w * 0.65, h * 0.22); P.poly(cols[5], X(0.7), Y(0.08), X(0.95), Y(0.08), X(0.95), Y(0.5)); P.dot(cols[2], X(0.2), Y(0.75), s * 0.12); }
      else for (let i = 0; i < 3; i++) { P.box(i % 2 ? a : ink, 3, X(0.05 + i * 0.32), Y(0.15 + (i % 2) * 0.2), w * 0.26, h * 0.5); }
      return;
    }
    case 'court':
      P.box(ink, 3, x, Y(0.1), w, h * 0.8); P.line(ink, 3, cx, Y(0.1), cx, Y(0.9)); P.ring(ink, 3, cx, cy, h * 0.13);
      P.box(ink, 3, x, Y(0.35), w * 0.18, h * 0.3); P.box(ink, 3, X(0.82), Y(0.35), w * 0.18, h * 0.3);
      P.curve(b, 3.5, 12, (t) => [X(0.3 + t * 0.4), Y(0.7 - t * 0.35)]);
      return;
    case 'shield': {
      const r = s * 0.36;
      shape(a, cx - r, cy - r * 1.1, cx + r, cy - r * 1.1, cx + r, cy, cx, cy + r * 1.25, cx - r, cy);
      const p: number[] = []; for (let i = 0; i < 10; i++) { const t = -Math.PI / 2 + (i * Math.PI) / 5, d = i % 2 ? r * 0.28 : r * 0.65; p.push(cx + d * Math.cos(t), cy - r * 0.1 + d * Math.sin(t)); }
      P.poly(b, ...p);
      return;
    }
    case 'flame': {
      const r = s * 0.46;
      for (let i = 0; i < 4; i++) { g.save(); g.translate(cx, cy); g.rotate((i * Math.PI) / 2); shape(a, 0, 0, -r * 0.55, -r, 0, -r * 0.8, r * 0.55, -r); g.restore(); }
      P.dot(b, cx, cy, r * 0.36);
      return;
    }
    case 'calendar': {
      const cw = w / 5, ch = (h - 22) / 4;
      for (let i = 0; i < 5; i++) {
        P.say('MTWTF'[i], x + (i + 0.5) * cw, y + 16, 16, ink, cw, solid ? SANS : HAND, 'bold', 'center');
        for (let j = 0; j < 4; j++) {
          const px = x + i * cw, py = y + 22 + j * ch;
          P.box(ink, 1.3, px, py, cw, ch);
          if (R() < 0.45) { if (solid) P.fill(R() < 0.5 ? a : b, px + 4, py + 8, cw - 8, ch * 0.4); else P.line(R() < 0.5 ? a : b, 5, px + 8, py + ch / 2, px + cw - 8, py + ch / 2); }
        }
      }
      return;
    }
    case 'flow':
      for (let i = 0; i < 4; i++) {
        const px = X(i % 2 ? 0.56 : 0.06), py = Y(i < 2 ? 0.1 : 0.58), bw = w * 0.38, bh = h * 0.3;
        if (solid) { P.fill(i % 2 ? b : a, px, py, bw, bh); P.fill('rgba(255,255,255,0.8)', px + 10, py + bh / 2 - 3, bw - 20, 6); } else P.box(i % 2 ? a : ink, 3, px, py, bw, bh);
      }
      P.line(ink, 3, X(0.44), Y(0.25), X(0.56), Y(0.25)); P.line(ink, 3, X(0.75), Y(0.4), X(0.75), Y(0.58)); P.line(ink, 3, X(0.56), Y(0.73), X(0.44), Y(0.73));
      return;
    case 'sun':
      if (!solid) { figure(P, g, 'flow', x, y, w, h, ink, a, b, R, false); return; }
      clip(() => {
        P.fill('#f0dcc0', x, y, w, h); P.dot(b, X(0.62), Y(0.42), s * 0.24);
        P.dot(a, X(0.2), Y(1.05), w * 0.55, h * 0.5); P.dot('rgba(60,110,100,0.9)', X(0.85), Y(1.1), w * 0.5, h * 0.45);
      });
      return;
    case 'mic':
      blob(a, cx, Y(0.35), s * 0.14, s * 0.24);
      g.strokeStyle = ink; g.lineWidth = 4; g.beginPath(); g.arc(cx, Y(0.42), s * 0.22, 0, Math.PI); g.stroke();
      P.line(ink, 4, cx, Y(0.42) + s * 0.22, cx, Y(0.9)); P.line(ink, 5, cx - s * 0.15, Y(0.9), cx + s * 0.15, Y(0.9));
      for (const d of [-1, 1]) for (let i = 1; i < 3; i++) { g.strokeStyle = b; g.lineWidth = 3; g.beginPath(); g.arc(cx, Y(0.35), s * (0.25 + i * 0.1), d > 0 ? -0.6 : Math.PI - 0.6, d > 0 ? 0.6 : Math.PI + 0.6); g.stroke(); }
      return;
    default: { const never: never = m; return never; }
  }
}

function poster(P: Pen, g: G, K: Field, caption: string, R: () => number) {
  const [w, h] = SIZE.poster;
  if (K.sort === 'study') {
    P.fill('#f4f2ec', -4, -4, w + 8, h + 8);
    P.fill(K.tone, -4, -4, w + 8, 92); P.fill(K.accent, -4, 88, w + 8, 6);
    P.say(K.dept.toUpperCase(), 20, 34, 27, '#f6dca8', w - 40);
    P.say(K.title, 20, 72, 27, '#ffffff', w - 40);
    P.fill('#ffffff', 16, 108, 262, 196); P.box('#c8c4ba', 1.5, 16, 108, 262, 196);
    figure(P, g, K.fig, 28, 120, 238, 172, '#3a3a3a', K.tone, K.accent, R, true);
    K.heads.forEach((t, i) => {
      const ty = 126 + i * 64;
      P.say(t, 294, ty, 20, K.tone, 170);
      P.text('#a8a49a', 294, ty + 10, 168, 3, R, 9);
    });
    P.say(caption || 'University of Illinois', w / 2, 328, 16, '#5a5650', w - 40, SANS, '', 'center');
    return;
  }
  P.fill(K.tone, -4, -4, w + 8, h + 8);
  const light = K.fig === 'book' || K.fig === 'staff' || K.fig === 'calendar' || K.fig === 'plan' || K.fig === 'shield' || K.fig === 'flame';
  P.fill(light ? '#f3ecdc' : K.tone, 18, 18, 200, h - 36);
  figure(P, g, K.fig, 30, 70, 176, 200, light ? '#3a3a3a' : '#f3ecdc', K.tone, K.accent, R, true);
  P.say(K.dept.toUpperCase(), 236, 52, 24, '#f6dca8', 226);
  const words = K.title.split(' '), cut = Math.ceil(words.length / 2);
  P.say(words.slice(0, cut).join(' '), 236, 104, 36, '#ffffff', 226, SERIF);
  P.say(words.slice(cut).join(' '), 236, 146, 36, '#ffffff', 226, SERIF);
  P.fill(K.accent, 236, 166, 80, 4);
  K.heads.forEach((t, i) => P.say(t, 236, 208 + i * 32, 21, '#efe8da', 226, SANS, ''));
  P.say(caption, 236, 316, 14, 'rgba(255,255,255,0.7)', 226, SANS, '');
}

function board(P: Pen, g: G, K: Field, R: () => number, v: number) {
  const [w, h] = SIZE.board, ink = '#1c2c5c', red = '#a8302a', green = '#1f6a44';
  P.fill('#e9ebea', -4, -4, w + 8, h + 8);
  for (let i = 0; i < 6; i++) P.dot('rgba(120,130,150,0.05)', R() * w, R() * h, 60 + R() * 60, 14, R());
  const flip = v % 2 === 1, tx = flip ? 250 : 22, fx = flip ? 24 : 262;
  P.say(K.board, 22, 52, 40, ink, 330, HAND);
  P.line(ink, 3, 22, 66, 330, 63);
  K.notes.forEach((t, i) => {
    const ty = 122 + i * 56;
    P.box(i === 2 ? red : ink, 2.5, tx, ty - 18, 16, 16);
    if (i === 0) P.line(green, 3.5, tx + 2, ty - 10, tx + 8, ty - 3, tx + 20, ty - 24);
    P.say(t, tx + 28, ty, 26, i === 2 ? red : ink, 184, HAND);
  });
  figure(P, g, K.fig, fx, 96, 196, 176, ink, red, green, R, false);
  ['#f0d878', '#e8b0b8'].forEach((c, i) => { P.fill(c, 372 + i * 50, 16 + i * 8, 42, 40); P.line('#666', 1.5, 380 + i * 50, 32 + i * 8, 406 + i * 50, 32 + i * 8); });
  if (K.sort === 'study' && !/Office/.test(K.board + K.notes.join())) P.say(`Office hrs ${['MW 1-2', 'TTh 3-4', 'W 10-12'][v % 3]}`, tx, 296, 20, green, 210, HAND);
}

function cork(P: Pen, g: G, K: Field, R: () => number) {
  const [w, h] = SIZE.cork;
  P.fill('#a07c54', -4, -4, w + 8, h + 8);
  g.globalAlpha = 0.22; for (let i = 0; i < 700; i++) P.fill(i % 2 ? '#5a3a20' : '#e0c090', R() * w, R() * h, 3, 2); g.globalAlpha = 1;
  const sheet = (x: number, y: number, sw: number, sh: number, t: number, c: string, draw: () => void) => {
    g.save(); g.translate(x + sw / 2, y + sh / 2); g.rotate(t); g.translate(-sw / 2, -sh / 2);
    P.fill('rgba(0,0,0,0.22)', 3, 4, sw, sh); P.fill(c, 0, 0, sw, sh); draw(); P.dot('#b03028', sw / 2, 8, 4.5);
    g.restore();
  };
  sheet(18, 20, 170, 200, -0.03, '#f6f3ea', () => { P.fill(K.tone, 0, 0, 170, 40); P.say(K.dept, 85, 30, 18, '#fff', 156, SANS, 'bold', 'center'); figure(P, g, K.fig, 16, 54, 138, 100, '#444', K.tone, K.accent, R, true); P.text('#aaa59a', 16, 166, 138, 3, R, 9); });
  sheet(204, 18, 196, 120, 0.02, '#f4f1e8', () => { P.say(K.heads[0], 12, 36, 20, K.tone, 172); figure(P, g, 'calendar', 12, 46, 172, 66, '#777', K.tone, K.accent, R, true); });
  sheet(206, 154, 110, 126, -0.04, '#f2e4a8', () => { P.say(K.heads[1], 55, 40, 17, '#333', 96, SANS, 'bold', 'center'); P.text('#a89c70', 12, 56, 86, 6, R, 10); });
  sheet(328, 160, 74, 70, 0.06, '#ffffff', () => { P.fill('#8aa8b8', 6, 6, 62, 46); P.poly('#5a7a50', 6, 52, 6, 36, 30, 26, 68, 40, 68, 52); });
  sheet(330, 240, 70, 44, -0.05, '#e8b8b0', () => P.text('#a87a74', 8, 20, 54, 2, R, 9));
  sheet(30, 234, 150, 50, 0.02, '#d4e2d8', () => P.say(K.heads[2], 75, 34, 17, '#2a3a30', 134, SANS, 'bold', 'center'));
}

function degree(P: Pen, K: Field) {
  const [w, h] = SIZE.degree;
  P.fill(K.tone, -4, -4, w + 8, h + 8);
  P.fill('#c8a860', 20, 18, w - 40, h - 36); P.fill('#f6f0e0', 23, 21, w - 46, h - 42);
  P.say('University', w / 2, 66, 30, '#3a3028', 220, SERIF, 'italic bold', 'center');
  P.say('Doctor of Philosophy', w / 2, 96, 15, '#5a5048', 200, SERIF, 'italic', 'center');
  for (let i = 0; i < 3; i++) P.fill('#b0a898', 70 + i * 12, 112 + i * 13, 160 - i * 24, 3);
  P.dot('#c09a40', w / 2, 172, 14);
  for (const x of [60, 190]) P.curve('#3a3a50', 1.5, 12, (t) => [x + t * 50, 176 + Math.sin(t * 16) * 3]);
}

export function paint(g: G, what: Sheet, K: Field, caption: string, v: number) {
  const P = pen(g), R = makeRng(11 + v, `${what}:${K.dept}`);
  switch (what) {
    case 'poster': return poster(P, g, K, caption, R);
    case 'board': return board(P, g, K, R, v);
    case 'cork': return cork(P, g, K, R);
    case 'degree': return degree(P, K);
    default: { const never: never = what; return never; }
  }
}
