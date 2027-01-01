import { makeRng } from '../../../core/load.ts';
import type { Kit, Motif } from './rule-office-kit.ts';

type G = CanvasRenderingContext2D;
const HAND = '"Segoe Print", "Bradley Hand", "Comic Sans MS", "Chalkboard SE", "Marker Felt", cursive, sans-serif';
const SANS = 'Helvetica, Arial, sans-serif', SERIF = 'Georgia, "Times New Roman", serif';

function pen(g: G) {
  g.lineCap = 'round'; g.lineJoin = 'round'; g.textBaseline = 'alphabetic';
  const P = {
    fill(c: string, x: number, y: number, w: number, h: number) { g.fillStyle = c; g.fillRect(x, y, w, h); },
    say(t: string, x: number, y: number, size: number, c: string, max: number, font = SANS, weight = 'bold', align: CanvasTextAlign = 'left') {
      g.font = `${weight} ${size}px ${font}`;
      const w = g.measureText(t).width;
      if (w > max) g.font = `${weight} ${Math.floor((size * max) / w)}px ${font}`;
      g.fillStyle = c; g.textAlign = align; g.fillText(t, x, y);
    },
    line(c: string, lw: number, ...p: number[]) { g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); },
    poly(c: string, ...p: number[]) { g.fillStyle = c; g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.closePath(); g.fill(); },
    box(c: string, lw: number, x: number, y: number, w: number, h: number) { g.strokeStyle = c; g.lineWidth = lw; g.strokeRect(x, y, w, h); },
    ring(c: string, lw: number, x: number, y: number, r: number, ry = r) { g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); g.ellipse(x, y, r, ry, 0, 0, Math.PI * 2); g.stroke(); },
    dot(c: string, x: number, y: number, r: number, ry = r, a = 0) { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, r, ry, a, 0, Math.PI * 2); g.fill(); },
    curve(c: string, lw: number, n: number, f: (t: number) => [number, number]) { const p: number[] = []; for (let i = 0; i <= n; i++) p.push(...f(i / n)); P.line(c, lw, ...p); },
  };
  return P;
}
type Pen = ReturnType<typeof pen>;

function motif(P: Pen, g: G, m: Motif, x: number, y: number, w: number, h: number, ink: string, a: string, b: string, R: () => number, solid: boolean) {
  const cx = x + w / 2, cy = y + h / 2, s = Math.min(w, h), X = (u: number) => x + u * w, Y = (v: number) => y + v * h;
  const axes = () => P.line(ink, 3, X(0.08), Y(0.05), X(0.08), Y(0.92), X(0.97), Y(0.92));
  const shape = (c: string, ...p: number[]) => (solid ? P.poly(c, ...p) : P.line(c, 4, ...p, p[0], p[1]));
  switch (m) {
    case 'week':
      P.box(ink, 3, x, y + 6, w, h - 12); P.line(ink, 2, x, y + 40, x + w, y + 40);
      for (let i = 0; i < 5; i++) {
        const c = x + (i * w) / 5, cw = w / 5;
        if (i) P.line(ink, 2, c, y + 6, c, y + h - 6);
        P.say('MTWTF'[i], c + cw / 2, y + 32, 20, ink, cw, HAND, 'bold', 'center');
        for (let j = 0; j < 4; j++) if (R() < 0.65) P.line(j % 2 ? a : b, 7, c + 8, y + 66 + j * 30, c + cw - 8, y + 66 + j * 30);
      }
      return;
    case 'bars':
      axes();
      for (let i = 0; i < 6; i++) { const bh = h * (0.2 + i * 0.1 + R() * 0.12), bw = (w * 0.84) / 6; P.fill(i % 2 ? b : a, X(0.12) + i * bw, Y(0.92) - bh, bw - 8, bh); }
      return;
    case 'curve':
      axes();
      P.curve(a, 4, 30, (t) => [X(0.1 + t * 0.85), Y(0.85 - 0.7 * t * t)]);
      for (let i = 0; i < 12; i++) { const t = i / 11; P.dot(b, X(0.12 + t * 0.8), Y(0.85 - 0.7 * t * t + (R() - 0.5) * 0.14), 4); }
      return;
    case 'bell':
      axes();
      P.curve(a, 4, 40, (t) => [X(0.1 + t * 0.85), Y(0.9 - 0.75 * Math.exp(-((t - 0.45) ** 2) / 0.025))]);
      P.curve(b, 3, 40, (t) => [X(0.1 + t * 0.85), Y(0.9 - 0.5 * Math.exp(-((t - 0.62) ** 2) / 0.03))]);
      return;
    case 'code':
      for (let i = 0; i < 8; i++) {
        const ind = [0, 1, 2, 2, 1, 2, 1, 0][i] * 18, len = 40 + R() * (w - 110);
        P.line(i % 3 ? a : b, 6, x + 10 + ind, y + 12 + i * (h / 8), x + 10 + ind + len * 0.4, y + 12 + i * (h / 8));
        P.line(ink, 4, x + 24 + ind + len * 0.4, y + 12 + i * (h / 8), x + 24 + ind + len, y + 12 + i * (h / 8));
      }
      return;
    case 'truss': {
      const n = 6, t = Y(0.35), u = Y(0.68), st = (w * 0.9) / n;
      P.line(ink, 5, X(0.05), u, X(0.95), u); P.line(ink, 5, X(0.05) + st, t, X(0.95) - st, t);
      for (let i = 0; i < n; i++) { const c = X(0.05) + i * st; if (i < n - 1) P.line(i % 2 ? a : ink, 3, c, u, c + st, t); else P.line(ink, 4, c, t, c + st, u); if (i && i < n) P.line(ink, 2, c, u, c, t); }
      P.poly(ink, X(0.05), u, X(0.01), u + 18, X(0.09), u + 18); P.poly(ink, X(0.95), u, X(0.91), u + 18, X(0.99), u + 18);
      for (let i = 1; i < n; i++) { const c = X(0.05) + i * st; P.line(a, 3, c, Y(0.12), c, t - 8); P.poly(a, c - 6, t - 16, c + 6, t - 16, c, t - 6); }
      P.line(ink, 2, X(0.05), Y(0.9), X(0.95), Y(0.9));
      return;
    }
    case 'wave':
      P.line(ink, 2, x, cy, x + w, cy);
      P.curve(a, 4, 80, (t) => [X(t), cy - Math.sin(t * 22) * h * 0.42 * Math.sin(t * Math.PI) * (0.6 + 0.4 * Math.sin(t * 7))]);
      P.curve(b, 2, 60, (t) => [X(t), cy - Math.sin(t * 9) * h * 0.2]);
      return;
    case 'molecule': {
      const r = s * 0.17, hex = (hx: number, hy: number) => { const p: number[] = []; for (let i = 0; i <= 6; i++) p.push(hx + r * Math.cos((i * Math.PI) / 3 + Math.PI / 6), hy + r * Math.sin((i * Math.PI) / 3 + Math.PI / 6)); P.line(ink, 4, ...p); P.ring(ink, 2, hx, hy, r * 0.6); };
      const hx = X(0.2);
      hex(hx, cy); hex(hx + r * 1.732, cy);
      P.line(ink, 4, hx + r * 2.6, cy - r / 2, hx + r * 3.4, cy - r); P.say('OH', hx + r * 3.3, cy - r * 1.3, 24, a, 50, HAND);
      P.line(ink, 4, hx, cy + r, hx, cy + r * 1.5); P.say('N', hx, cy + r * 2.3, 26, b, 40, HAND, 'bold', 'center');
      return;
    }
    case 'helix':
      for (let i = 1; i < 16; i++) { const t = i / 16, o = Math.sin(t * 12) * h * 0.32; P.line(i % 2 ? '#c8a050' : '#8aa8a0', 4, X(t), cy - o, X(t), cy + o); }
      P.curve(a, 6, 80, (t) => [X(t), cy - Math.sin(t * 12) * h * 0.32]);
      P.curve(b, 6, 80, (t) => [X(t), cy + Math.sin(t * 12) * h * 0.32]);
      return;
    case 'strata': {
      const cols = ['#d8c08a', '#b8805a', '#8a9a7a', '#c8a070', '#7a6a60', '#a85a48'];
      g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
      cols.forEach((c, i) => {
        const p: number[] = [];
        for (let j = 0; j <= 24; j++) { const t = j / 24; p.push(X(t), Y(0.12 + i * 0.15 + 0.08 * Math.sin(t * 6 + 1) + (t > 0.62 ? 0.1 : 0))); }
        P.poly(c, ...p, x + w, y + h + 40, x, y + h + 40);
      });
      P.line('#3a2a20', 3, X(0.62), Y(0.1), X(0.62), Y(1));
      g.restore(); P.box(ink, 2, x, y, w, h);
      return;
    }
    case 'river':
      P.fill('#dfe6cc', x, y, w, h);
      for (let i = 0; i < 5; i++) P.ring('rgba(120,110,80,0.45)', 2, X(0.25), Y(0.35), 14 + i * 12, 10 + i * 8);
      for (let i = 0; i < 4; i++) P.ring('rgba(120,110,80,0.45)', 2, X(0.8), Y(0.7), 12 + i * 11, 9 + i * 8);
      P.curve('#3a78b0', 7, 40, (t) => [X(0.55 + 0.12 * Math.sin(t * 7)), Y(t)]);
      P.curve('#3a78b0', 4, 20, (t) => [X(0.05 + t * 0.5), Y(0.75 - t * 0.2 + 0.04 * Math.sin(t * 8))]);
      P.curve('#3a78b0', 4, 20, (t) => [X(0.98 - t * 0.4), Y(0.15 + t * 0.25)]);
      for (const t of [0.2, 0.5, 0.8]) P.dot('#c04030', X(0.55 + 0.12 * Math.sin(t * 7)), Y(t), 6);
      P.box(ink, 2, x, y, w, h);
      return;
    case 'leaf':
      P.curve('#5a4a2a', 4, 20, (t) => [cx + Math.sin(t * 3) * 10, Y(1 - t * 0.95)]);
      for (let i = 0; i < 5; i++) for (const d of [-1, 1]) {
        const v = 0.82 - i * 0.16, l = s * (0.2 - i * 0.025), lx = cx + Math.sin((1 - v) * 3) * 10;
        P.dot(i % 2 ? '#5a8a48' : '#3e6e3a', lx + d * l * 0.9, Y(v) - l * 0.4, l, l * 0.42, -d * 0.5);
        P.line('#c8d8a8', 1.5, lx, Y(v), lx + d * l * 1.6, Y(v) - l * 0.8);
      }
      return;
    case 'plots': {
      const cols = ['#7a9a48', '#c8b060', '#5a7a3a', '#a8b868', '#b89a68'];
      for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
        const c = cols[(i * 2 + j) % 5], px = x + (i * w) / 4 + 3, py = y + (j * h) / 3 + 3, pw = w / 4 - 6, ph = h / 3 - 6;
        if (solid) { P.fill(c, px, py, pw, ph); for (let q = 6; q < ph; q += 8) P.line('rgba(40,50,20,0.3)', 2, px + 3, py + q, px + pw - 3, py + q); }
        else { P.box(ink, 2, px, py, pw, ph); P.say(String(i + j * 4 + 1), px + pw / 2, py + ph / 2 + 8, 20, (i + j) % 2 ? a : b, pw, HAND, 'bold', 'center'); }
      }
      return;
    }
    case 'orbit':
      P.dot(a, cx, cy, 14);
      for (let i = 1; i <= 3; i++) { P.ring(ink, 2, cx, cy, (w / 2 - 6) * (i / 3), (h / 2 - 6) * (i / 3)); P.dot(b, cx + Math.cos(i * 2) * (w / 2 - 6) * (i / 3), cy + Math.sin(i * 2) * (h / 2 - 6) * (i / 3), 7); }
      return;
    case 'vase':
      for (const d of [-1, 1]) P.curve(ink, 4, 30, (t) => [cx + d * s * (0.14 + 0.24 * Math.sin(Math.min(1, t * 1.25) * Math.PI) * (t < 0.8 ? 1 : 0) + (t > 0.8 ? (t - 0.8) * 0.3 : 0)), Y(0.95 - t * 0.9)]);
      P.ring(ink, 3, cx, Y(0.05), s * 0.2, 6); P.line(ink, 4, cx - s * 0.14, Y(0.95), cx + s * 0.14, Y(0.95));
      P.curve(a, 4, 20, (t) => [cx + (t - 0.5) * s * 0.7, Y(0.6) + Math.sin(t * 18) * 6]);
      return;
    case 'swatch':
      ['#b8483a', '#d89a40', '#e0c860', '#5a8a6a', '#3a6a90', '#6a4a7a'].forEach((c, i) => P.fill(c, x + ((i % 3) * w) / 3 + 4, y + (Math.floor(i / 3) * h) / 2 + 4, w / 3 - 8, h / 2 - 8));
      return;
    case 'plan':
      P.box(ink, 6, X(0.06), Y(0.08), w * 0.88, h * 0.84);
      P.line(ink, 4, X(0.45), Y(0.08), X(0.45), Y(0.6)); P.line(ink, 4, X(0.06), Y(0.55), X(0.32), Y(0.55));
      P.line(ink, 4, X(0.45), Y(0.45), X(0.94), Y(0.45)); P.line(ink, 4, X(0.7), Y(0.45), X(0.7), Y(0.92));
      g.strokeStyle = a; g.lineWidth = 2;
      for (const [u, v] of [[0.32, 0.55], [0.45, 0.6]]) { g.beginPath(); g.arc(X(u), Y(v), w * 0.12, 0, Math.PI / 2); g.stroke(); }
      P.box(a, 2, X(0.12), Y(0.16), w * 0.2, h * 0.25); P.ring(a, 2, X(0.7), Y(0.27), h * 0.1);
      P.line(a, 2, X(0.06), Y(0.99), X(0.94), Y(0.99));
      return;
    case 'staff':
      for (let r = 0; r < 3; r++) {
        const t = y + 14 + (r * h) / 3;
        for (let i = 0; i < 5; i++) P.line(ink, 1.5, x, t + i * 8, x + w, t + i * 8);
        for (let i = 0; i <= 3; i++) P.line(ink, 2, x + (i * w) / 3, t, x + (i * w) / 3, t + 32);
        for (let i = 0; i < 9; i++) { const nx = x + 22 + (i * (w - 30)) / 9, ny = t + Math.floor(R() * 8) * 4; P.dot(ink, nx, ny, 6, 4.5, -0.3); P.line(ink, 2, nx + 5, ny, nx + 5, ny - 24); }
      }
      return;
    case 'cross':
      P.dot('rgba(220,180,90,0.35)', cx, cy - s * 0.12, s * 0.36);
      P.fill(a, cx - s * 0.06, Y(0.04), s * 0.12, h * 0.92); P.fill(a, cx - s * 0.28, Y(0.26), s * 0.56, s * 0.12);
      return;
    case 'star':
      for (const d of [1, -1]) { const r = s * 0.46, p: number[] = []; for (let i = 0; i <= 3; i++) { const t = -Math.PI / 2 + (i * 2 * Math.PI) / 3; p.push(cx + r * Math.cos(t), cy + d * r * Math.sin(t)); } P.line(a, 8, ...p); }
      return;
    case 'rosette':
      for (let i = 0; i < 2; i++) { const p: number[] = []; for (let j = 0; j <= 4; j++) { const t = (j * Math.PI) / 2 + (i * Math.PI) / 4; p.push(cx + s * 0.46 * Math.cos(t), cy + s * 0.46 * Math.sin(t)); } P.line(a, 6, ...p); }
      P.ring(b, 5, cx, cy, s * 0.24); P.dot(b, cx, cy, s * 0.1);
      return;
    case 'pulse': {
      P.dot('#c04a48', cx - s * 0.14, cy - s * 0.1, s * 0.17); P.dot('#c04a48', cx + s * 0.14, cy - s * 0.1, s * 0.17);
      P.poly('#c04a48', cx - s * 0.3, cy - s * 0.04, cx + s * 0.3, cy - s * 0.04, cx, cy + s * 0.34);
      P.line(a, 4, x, cy, cx - s * 0.4, cy); P.line(a, 4, cx + s * 0.4, cy, x + w, cy);
      P.line('#ffffff', 5, cx - s * 0.3, cy, cx - s * 0.12, cy, cx - s * 0.06, cy - s * 0.16, cx + s * 0.02, cy + s * 0.14, cx + s * 0.08, cy, cx + s * 0.3, cy);
      return;
    }
    case 'tooth': {
      const r = s * 0.42;
      g.beginPath(); g.moveTo(cx, cy - r * 0.7);
      g.bezierCurveTo(cx + r * 0.5, cy - r * 1.2, cx + r * 1.1, cy - r * 0.7, cx + r * 0.75, cy);
      g.bezierCurveTo(cx + r * 0.6, cy + r * 0.5, cx + r * 0.6, cy + r * 1.1, cx + r * 0.35, cy + r * 1.05);
      g.bezierCurveTo(cx + r * 0.15, cy + r, cx + r * 0.2, cy + r * 0.3, cx, cy + r * 0.3);
      g.bezierCurveTo(cx - r * 0.2, cy + r * 0.3, cx - r * 0.15, cy + r, cx - r * 0.35, cy + r * 1.05);
      g.bezierCurveTo(cx - r * 0.6, cy + r * 1.1, cx - r * 0.6, cy + r * 0.5, cx - r * 0.75, cy);
      g.bezierCurveTo(cx - r * 1.1, cy - r * 0.7, cx - r * 0.5, cy - r * 1.2, cx, cy - r * 0.7);
      g.fillStyle = '#ffffff'; g.fill(); g.strokeStyle = a; g.lineWidth = 6; g.stroke();
      return;
    }
    case 'eyechart':
      ['E', 'F P', 'T O Z', 'L P E D', 'P E C F D'].forEach((t, i) => P.say(t, cx, y + [62, 112, 148, 176, 198][i] * (h / 200), [72, 46, 32, 22, 16][i] * (h / 200), '#1a1a1a', w, SANS, 'bold', 'center'));
      return;
    case 'spine':
      for (let i = 0; i < 16; i++) {
        const t = i / 15, vx = cx + Math.sin(t * 7) * s * 0.08, vw = s * (0.1 + t * 0.1);
        P.fill(i < 5 ? a : i < 12 ? '#8a7a68' : b, vx - vw / 2, Y(0.03 + t * 0.9), vw, h * 0.045);
        P.line(ink, 3, vx - vw / 2, Y(0.05 + t * 0.9), vx - vw / 2 - 10, Y(0.07 + t * 0.9));
      }
      return;
    case 'paw':
      P.dot(a, cx, cy + s * 0.16, s * 0.22, s * 0.18);
      for (const [u, v] of [[-0.3, -0.06], [-0.12, -0.26], [0.12, -0.26], [0.3, -0.06]]) P.dot(a, cx + u * s, cy + v * s, s * 0.09, s * 0.12, u);
      return;
    case 'scales':
      P.line(a, 7, cx, Y(0.08), cx, Y(0.9)); P.fill(a, cx - s * 0.25, Y(0.88), s * 0.5, 10); P.line(a, 6, cx - s * 0.42, Y(0.22), cx + s * 0.42, Y(0.22)); P.dot(a, cx, Y(0.1), 9);
      for (const d of [-1, 1]) { const px = cx + d * s * 0.42; P.line(a, 3, px - s * 0.16, Y(0.6), px, Y(0.22), px + s * 0.16, Y(0.6)); g.fillStyle = a; g.beginPath(); g.arc(px, Y(0.6), s * 0.17, 0, Math.PI); g.fill(); }
      return;
    case 'house':
      shape(a, cx - s * 0.45, Y(0.45), cx, Y(0.08), cx + s * 0.45, Y(0.45));
      P.fill(solid ? b : '#ffffff', cx - s * 0.34, Y(0.45), s * 0.68, h * 0.48);
      for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) P.fill(j && i === 1 ? ink : '#f0d890', cx - s * 0.26 + i * s * 0.2, Y(0.52 + j * 0.2), s * 0.12, h * 0.13);
      return;
    case 'map':
      P.fill('#e4e2d4', x, y, w, h);
      P.fill('#b8ccb0', X(0.55), Y(0.1), w * 0.3, h * 0.3); P.fill('#d8c0a0', X(0.1), Y(0.55), w * 0.3, h * 0.35);
      for (let i = 1; i < 7; i++) P.line('#ffffff', i === 3 ? 7 : 3, X(i / 7), y, X(i / 7 + 0.04), y + h);
      for (let i = 1; i < 5; i++) P.line('#ffffff', i === 2 ? 7 : 3, x, Y(i / 5), x + w, Y(i / 5 - 0.03));
      P.line('#c8a040', 6, x, Y(0.9), x + w, Y(0.2));
      P.line(a, 4, X(0.15), Y(0.15), X(0.85), Y(0.12), X(0.88), Y(0.85), X(0.2), Y(0.88), X(0.15), Y(0.15));
      P.box(ink, 2, x, y, w, h);
      return;
    case 'shield': case 'crest': {
      const r = s * 0.36, p = [cx - r, cy - r * 1.1, cx + r, cy - r * 1.1, cx + r, cy, cx, cy + r * 1.25, cx - r, cy];
      if (solid) { P.poly(a, ...p); P.line(b, 5, ...p, p[0], p[1]); P.poly(b, cx - r * 0.7, cy + r * 0.1, cx, cy - r * 0.5, cx + r * 0.7, cy + r * 0.1, cx + r * 0.7, cy + r * 0.4, cx, cy - r * 0.2, cx - r * 0.7, cy + r * 0.4); }
      else { P.line(ink, 5, ...p, p[0], p[1]); const q: number[] = []; for (let i = 0; i < 10; i++) { const t = -Math.PI / 2 + (i * Math.PI) / 5, d = i % 2 ? r * 0.25 : r * 0.6; q.push(cx + d * Math.cos(t), cy - r * 0.15 + d * Math.sin(t)); } P.poly(a, ...q); }
      return;
    }
    case 'flame': {
      const r = s * 0.46;
      for (let i = 0; i < 4; i++) { g.save(); g.translate(cx, cy); g.rotate((i * Math.PI) / 2); g.fillStyle = a; g.beginPath(); g.moveTo(0, 0); g.lineTo(-r * 0.55, -r); g.lineTo(0, -r * 0.8); g.lineTo(r * 0.55, -r); g.closePath(); g.fill(); g.restore(); }
      P.dot('#e0b050', cx, cy, r * 0.36); P.dot(a, cx, cy, r * 0.22);
      return;
    }
    case 'parcel':
      for (const [u, v, k] of [[0.05, 0.55, 0.4], [0.52, 0.6, 0.36], [0.1, 0.13, 0.4]]) { const px = X(u), py = Y(v), q = s * k; P.box(ink, 4, px, py, q * 1.2, q); P.line(a, 5, px + q * 0.6, py, px + q * 0.6, py + q * 0.4); P.box(b, 2, px + 8, py + q * 0.6, q * 0.4, q * 0.25); }
      return;
    case 'court':
      P.box(ink, 3, x, Y(0.1), w, h * 0.8); P.line(ink, 3, cx, Y(0.1), cx, Y(0.9)); P.ring(ink, 3, cx, cy, h * 0.13);
      P.box(ink, 3, x, Y(0.35), w * 0.18, h * 0.3); P.box(ink, 3, X(0.82), Y(0.35), w * 0.18, h * 0.3);
      for (let i = 0; i < 4; i++) {
        const ox = X(0.58 + R() * 0.08), oy = Y(0.22 + i * 0.18), xx = ox + 26;
        P.ring(a, 3, ox, oy, 7); P.line(b, 3, xx - 6, oy - 6, xx + 6, oy + 6); P.line(b, 3, xx - 6, oy + 6, xx + 6, oy - 6);
      }
      P.line(a, 3, X(0.3), Y(0.3), X(0.45), Y(0.45), X(0.4), Y(0.46));
      return;
    case 'car': {
      const l = X(0.05), r = X(0.95), base = Y(0.68);
      P.line(ink, 5, l, base, l, Y(0.52), X(0.25), Y(0.46), X(0.36), Y(0.28), X(0.66), Y(0.28), X(0.78), Y(0.46), r, Y(0.52), r, base, l, base);
      P.line(ink, 3, X(0.5), Y(0.28), X(0.5), Y(0.46)); P.line(ink, 3, X(0.25), Y(0.46), X(0.78), Y(0.46));
      for (const u of [0.25, 0.75]) { P.dot('#eceeec', X(u), base, h * 0.11); P.ring(a, 6, X(u), base, h * 0.11); }
      return;
    }
    case 'gear': {
      const gear = (gx: number, gy: number, r: number, c: string) => { const p: number[] = []; for (let i = 0; i <= 40; i++) { const t = (i / 40) * Math.PI * 2, d = (i >> 1) % 2 ? r : r * 0.82; p.push(gx + d * Math.cos(t), gy + d * Math.sin(t)); } P.line(c, 4, ...p); P.ring(c, 4, gx, gy, r * 0.35); };
      gear(X(0.36), Y(0.6), s * 0.34, ink); gear(X(0.36) + s * 0.5, Y(0.6) - s * 0.3, s * 0.2, a);
      return;
    }
    case 'racks':
      for (let i = 0; i <= 3; i++) P.line(ink, 4, X(i / 3), y, X(i / 3), y + h);
      for (let j = 0; j < 3; j++) { P.line(ink, 4, x, Y((j + 1) / 3), x + w, Y((j + 1) / 3)); for (let i = 0; i < 3; i++) if (R() < 0.8) P.box((i + j) % 2 ? a : b, 3, X(i / 3) + 10, Y((j + 1) / 3) - h * 0.22, w / 3 - 20, h * 0.2); }
      return;
    case 'timeline':
      for (let i = 0; i < 5; i++) {
        const st = i * 0.15 + R() * 0.05, len = 0.25 + R() * 0.15, ty = Y(0.1 + i * 0.18);
        P.line('rgba(80,80,80,0.3)', 1.5, x, ty + h * 0.14, x + w, ty + h * 0.14);
        P.fill(i % 2 ? b : a, X(st), ty, w * Math.min(len, 1 - st), h * 0.1);
      }
      return;
    case 'sun':
      P.fill('#bcd4dc', x, y, w, h); P.dot('#e8b850', X(0.7), Y(0.35), s * 0.16);
      P.poly('#7a9a68', x, Y(0.75), X(0.3), Y(0.5), X(0.6), Y(0.72), X(0.8), Y(0.6), x + w, Y(0.7), x + w, y + h, x, y + h);
      P.poly('#5a7a58', x, Y(0.88), X(0.5), Y(0.74), x + w, Y(0.86), x + w, y + h, x, y + h);
      return;
    case 'book':
      for (const d of [-1, 1]) {
        P.poly(a, cx, Y(0.25), cx + d * s * 0.5, Y(0.15), cx + d * s * 0.5, Y(0.8), cx, Y(0.9));
        P.poly('#f6f0e0', cx + d * 3, Y(0.24), cx + d * s * 0.45, Y(0.14), cx + d * s * 0.45, Y(0.74), cx + d * 3, Y(0.84));
        for (let i = 0; i < 6; i++) P.line('#8a8070', 2, cx + d * 14, Y(0.34 + i * 0.08), cx + d * s * 0.38, Y(0.26 + i * 0.08));
      }
      return;
    case 'plate':
      P.ring(ink, 4, cx, cy, s * 0.34); P.ring(ink, 2, cx, cy, s * 0.24);
      P.line(a, 4, cx - s * 0.46, cy - s * 0.3, cx - s * 0.46, cy + s * 0.32); P.line(a, 4, cx + s * 0.46, cy - s * 0.3, cx + s * 0.46, cy + s * 0.32);
      for (const d of [-8, 8]) P.line(a, 3, cx - s * 0.46 + d, cy - s * 0.3, cx - s * 0.46 + d, cy - s * 0.12);
      return;
    case 'cup':
      P.line(ink, 5, cx - s * 0.28, cy - s * 0.1, cx - s * 0.22, cy + s * 0.32, cx + s * 0.22, cy + s * 0.32, cx + s * 0.28, cy - s * 0.1, cx - s * 0.28, cy - s * 0.1);
      g.strokeStyle = ink; g.lineWidth = 5; g.beginPath(); g.arc(cx + s * 0.28, cy + s * 0.08, s * 0.11, -1.4, 1.4); g.stroke();
      for (const d of [-1, 0, 1]) P.curve(a, 3, 12, (t) => [cx + d * s * 0.12 + Math.sin(t * 8) * 5, cy - s * 0.18 - t * s * 0.25]);
      return;
    default: { const never: never = m; return never; }
  }
}

export function paintMain(g: G, K: Kit, seed: string) {
  const P = pen(g), R = makeRng(5, seed), w = 480, h = 320;
  if (K.face === 'board') {
    const ink = '#1a2a5a', red = '#a02a22', green = '#1e6a40';
    P.fill('#eceeec', -4, -4, w + 8, h + 8);
    P.say(K.head, 22, 54, 42, ink, w - 44, HAND);
    P.line(ink, 3, 22, 68, w - 30, 66);
    K.lines.forEach((t, i) => { P.dot(i % 2 ? green : red, 30, 118 + i * 58, 5); P.say(t, 46, 128 + i * 58, 28, i === 2 ? red : ink, 196, HAND); });
    motif(P, g, K.motif, 262, 100, 198, 180, ink, red, green, R, false);
    return;
  }
  if (K.face === 'pin') {
    P.fill('#a8845a', -4, -4, w + 8, h + 8);
    g.globalAlpha = 0.18; for (let i = 0; i < 500; i++) P.fill(i % 2 ? '#5a3a20' : '#e0c090', R() * w, R() * h, 3, 2); g.globalAlpha = 1;
    P.fill('#f4efe2', 20, 16, w - 40, 62); P.say(K.head, w / 2, 60, 40, K.tone, w - 70, SERIF, 'bold', 'center');
    P.fill('#f6f3ea', 22, 94, 210, 208); motif(P, g, K.motif, 36, 110, 182, 176, '#333333', K.tone, '#c8a050', R, true);
    ['#f2e6a8', '#f4f1e8', '#d4e4d8'].forEach((c, i) => {
      const py = 96 + i * 70;
      P.fill('rgba(0,0,0,0.2)', 254, py + 4, 204, 60); P.fill(c, 250, py, 204, 60);
      P.say(K.lines[i], 352, py + 38, 24, '#2a2a2a', 186, SANS, 'bold', 'center');
      P.dot('#b03028', 352, py + 8, 5);
    });
    P.dot('#b03028', 127, 102, 5);
    return;
  }
  const blue = K.motif === 'truss' || K.motif === 'plan';
  if (blue) {
    P.fill('#1f4672', -4, -4, w + 8, h + 8);
    for (let i = 0; i < w; i += 24) P.line('rgba(255,255,255,0.08)', 1, i, 0, i, h);
    for (let i = 0; i < h; i += 24) P.line('rgba(255,255,255,0.08)', 1, 0, i, w, i);
    P.box('#dfeaf4', 2, 10, 10, w - 20, h - 20);
    motif(P, g, K.motif, 28, 30, 270, 256, '#eef4fa', '#a8cce8', '#a8cce8', R, true);
    P.say(K.head, 312, 70, 30, '#ffffff', 146);
    K.lines.forEach((t, i) => { P.say(t, 312, 130 + i * 44, 20, '#dfeaf4', 146, SANS, ''); P.line('rgba(255,255,255,0.4)', 1, 312, 142 + i * 44, 456, 142 + i * 44); });
    return;
  }
  P.fill('#f3efe6', -4, -4, w + 8, h + 8);
  if (K.motif === 'cross' || K.motif === 'star' || K.motif === 'rosette' || K.motif === 'scales' || K.motif === 'crest' || K.motif === 'flame') {
    P.box(K.tone, 3, 12, 12, w - 24, h - 24);
    motif(P, g, K.motif, 40, 80, 160, 160, K.tone, K.tone, '#c8a050', R, true);
    P.say(K.head, 340, 120, 42, K.tone, 220, SERIF, 'bold', 'center');
    P.line('#b08a40', 3, 280, 140, 400, 140);
    K.lines.forEach((t, i) => P.say(t, 340, 184 + i * 38, 26, '#3a3028', 220, SERIF, 'italic', 'center'));
    return;
  }
  if (K.motif === 'eyechart') { P.fill('#fbfbf8', -4, -4, w + 8, h + 8); motif(P, g, K.motif, 90, 20, 300, 280, '#111', '#111', '#111', R, true); return; }
  P.fill(K.tone, -4, -4, w + 8, 70);
  P.say(K.head, 24, 48, 38, '#ffffff', w - 48);
  motif(P, g, K.motif, 24, 92, 250, 204, '#3a3a3a', K.tone, '#c08a40', R, true);
  K.lines.forEach((t, i) => {
    const ty = 120 + i * 66;
    P.say(t, 294, ty, 22, K.tone, 166);
    for (let j = 0; j < 2; j++) P.fill('#b8b4aa', 294, ty + 14 + j * 12, 150 - j * 40 - R() * 20, 5);
  });
}

export function paintLong(g: G, K: Kit, seed: string) {
  const P = pen(g), R = makeRng(5, seed), w = 720, h = 250, ink = '#1a2a5a', red = '#a02a22', green = '#1e6a40';
  P.fill('#eceeec', -4, -4, w + 8, h + 8);
  P.say(K.head, 24, 50, 40, ink, 300, HAND);
  P.line(ink, 3, 24, 62, 310, 60);
  K.lines.forEach((t, i) => { P.dot(i % 2 ? green : red, 32, 102 + i * 52, 5); P.say(t, 48, 112 + i * 52, 30, i === 2 ? red : ink, 270, HAND); });
  motif(P, g, K.motif, 360, 30, 220, 190, ink, red, green, R, false);
  ['#f2dc7a', '#eab0b8', '#b0d8b8'].forEach((c, i) => { P.fill(c, 620 + (i % 2) * 14, 40 + i * 62, 60, 50); P.line('#555555', 2, 630 + (i % 2) * 14, 60 + i * 62, 668 + (i % 2) * 14, 60 + i * 62); P.line('#555555', 2, 630 + (i % 2) * 14, 72 + i * 62, 658 + (i % 2) * 14, 72 + i * 62); });
}

export function paintSide(g: G, K: Kit, seed: string) {
  const P = pen(g), R = makeRng(9, seed), w = 360, h = 240;
  if (K.plain || K.face === 'pin') {
    P.fill('#f6f4ee', -4, -4, w + 8, h + 8); P.fill(K.tone, -4, -4, w + 8, 50);
    P.say('October', 20, 36, 30, '#ffffff', 200);
    for (let i = 0; i < 7; i++) for (let j = 0; j < 4; j++) {
      const cx = 12 + i * 48, cy = 60 + j * 43;
      P.box('#a8a8a0', 1.5, cx, cy, 48, 43);
      P.say(String(i + j * 7 + 1), cx + 5, cy + 15, 12, '#555555', 30, SANS, '');
      if (R() < 0.25) P.line(R() < 0.5 ? '#b03a30' : '#2a4a8a', 4, cx + 8, cy + 28, cx + 38, cy + 28);
    }
    return;
  }
  P.fill('#e8e2d4', -4, -4, w + 8, h + 8);
  P.fill('#f8f3e4', 26, 22, w - 52, h - 44); P.box('#b09050', 3, 36, 32, w - 72, h - 64);
  P.say(K.face === 'chart' && /pulse|tooth|eyechart|spine|paw/.test(K.motif) ? 'License' : 'Certificate', w / 2, 82, 34, K.tone, 240, SERIF, 'italic bold', 'center');
  for (let i = 0; i < 3; i++) P.fill('#a8a090', 90 + i * 15, 106 + i * 18, 180 - i * 30, 4);
  P.dot('#c09a40', 270, 176, 18); P.curve('#3a3a50', 2, 20, (t) => [80 + t * 90, 178 + Math.sin(t * 20) * 5]);
}
