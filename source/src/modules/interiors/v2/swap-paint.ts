import { makeRng } from '../../../core/load.ts';
import { MENUS, type MenuId, type Notes, type Sketch, type Slide } from './swap-words.ts';

type G = CanvasRenderingContext2D;
const HAND = '"Segoe Print", "Bradley Hand", "Comic Sans MS", "Chalkboard SE", "Marker Felt", cursive, sans-serif';
const SANS = 'Helvetica, Arial, sans-serif', SERIF = 'Georgia, "Times New Roman", serif';

function pen(g: G) {
  g.lineCap = 'round'; g.lineJoin = 'round'; g.textBaseline = 'alphabetic';
  return {
    fill(c: string | CanvasGradient, x: number, y: number, w: number, h: number) { g.fillStyle = c; g.fillRect(x, y, w, h); },
    say(t: string, x: number, y: number, size: number, c: string, max: number, font = SANS, weight = '', align: CanvasTextAlign = 'left') {
      g.font = `${weight} ${size}px ${font}`;
      const w = g.measureText(t).width;
      if (w > max) g.font = `${weight} ${Math.floor((size * max) / w)}px ${font}`;
      g.fillStyle = c; g.textAlign = align; g.fillText(t, x, y);
    },
    fit(l: string[], size: number, max: number, font = SANS, weight = '') { g.font = `${weight} ${size}px ${font}`; return Math.floor(Math.min(size, ...l.map((t) => (size * max) / (g.measureText(t).width || 1)))); },
    line(c: string, lw: number, ...p: number[]) { g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); },
    ring(c: string, lw: number, x: number, y: number, r: number) { g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke(); },
    dot(c: string, x: number, y: number, r: number) { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); },
    fade(y0: number, y1: number, a: string, b: string) { const q = g.createLinearGradient(0, y0, 0, y1); q.addColorStop(0, a); q.addColorStop(1, b); return q; },
  };
}
type Pen = ReturnType<typeof pen>;

function sketch(P: Pen, k: Sketch, x: number, y: number, w: number, h: number, [a, b, c]: string[], R: () => number) {
  const box = (col: string, X: number, Y: number, W: number, H: number) => P.line(col, 3, X, Y, X + W, Y + 1, X + W - 1, Y + H, X, Y + H - 1, X, Y);
  const mid = x + w / 2;
  switch (k) {
    case 'week': {
      box(a, x, y + 10, w, h - 20);
      for (let i = 0; i < 5; i++) {
        const cx = x + (i * w) / 5;
        if (i) P.line(a, 2, cx, y + 10, cx, y + h - 10);
        P.say('MTWTF'[i], cx + w / 10, y + 36, 20, a, 30, HAND, '', 'center');
        for (let j = 0; j < 3; j++) if (R() < 0.6) P.line(j % 2 ? b : c, 5, cx + 8, y + 75 + j * 32, cx + w / 5 - 8, y + 75 + j * 32);
      }
      P.line(a, 2, x, y + 48, x + w, y + 48);
      return;
    }
    case 'flow':
      for (let i = 0; i < 3; i++) {
        const Y = y + 6 + i * (h / 3), X = x + 20 + (i % 2) * 40, W = w - 80;
        box(i === 1 ? b : a, X, Y, W, h / 3 - 22);
        P.line(c, 3, X + 16, Y + (h / 3 - 22) / 2, X + W - 30, Y + (h / 3 - 22) / 2);
        if (i < 2) P.line(a, 3, X + W / 2, Y + h / 3 - 22, X + W / 2, Y + h / 3);
      }
      return;
    case 'chart':
      P.line(a, 3, x + 10, y + 10, x + 10, y + h - 10, x + w, y + h - 10);
      for (let i = 0; i < 5; i++) { const bh = 30 + i * 22 + R() * 20, bw = (w - 40) / 5; box(c, x + 26 + i * bw, y + h - 10 - bh, bw - 14, bh); }
      P.line(b, 4, x + 26, y + h - 70, x + w * 0.5, y + h * 0.45, x + w - 10, y + 16);
      P.line(b, 4, x + w - 30, y + 18, x + w - 10, y + 16, x + w - 14, y + 36);
      return;
    case 'court':
      box(a, x, y + 20, w, h - 40); P.line(a, 3, mid, y + 20, mid, y + h - 20); P.ring(a, 3, mid, y + h / 2, 22);
      box(a, x, y + h / 2 - 28, 40, 56); box(a, x + w - 40, y + h / 2 - 28, 40, 56);
      for (let i = 0; i < 4; i++) {
        const X = x + 50 + R() * (w - 100), Y = y + 40 + R() * (h - 80);
        if (i % 2) P.ring(b, 3, X, Y, 8); else { P.line(c, 3, X - 7, Y - 7, X + 7, Y + 7); P.line(c, 3, X + 7, Y - 7, X - 7, Y + 7); }
      }
      P.line(b, 3, x + 60, y + h - 40, mid + 20, y + 50, x + w - 50, y + h / 2);
      return;
    case 'table':
      box(a, x, y + 10, w, h - 20);
      P.line(a, 2, x + w * 0.35, y + 10, x + w * 0.35, y + h - 10);
      for (let j = 0; j < 4; j++) {
        const Y = y + 10 + (j * (h - 20)) / 4, m = Y + (h - 20) / 8;
        if (j) P.line(a, 2, x, Y, x + w, Y);
        P.line(a, 4, x + 12, m, x + w * 0.35 - 14, m);
        if (j < 2) P.line(c, 4, x + w * 0.55, m, x + w * 0.62, m + 9, x + w * 0.78, m - 10); else P.line(b, 4, x + w * 0.45, m, x + w * (0.7 + R() * 0.2), m);
      }
      return;
    case 'arch': {
      const r = Math.min(w, h) * 0.2, cy = y + h * 0.42;
      P.ring(b, 4, mid, cy, r);
      for (let i = 0; i < 12; i++) { const t = (i * Math.PI) / 6; P.line(b, 3, mid + Math.cos(t) * (r + 12), cy + Math.sin(t) * (r + 12), mid + Math.cos(t) * (r + 30), cy + Math.sin(t) * (r + 30)); }
      P.line(c, 4, x, y + h - 10, x + w * 0.3, y + h - 40, x + w * 0.6, y + h - 18, x + w, y + h - 36);
      return;
    }
    case 'plant':
      P.line(c, 5, mid, y + h - 20, mid, y + 30);
      for (let i = 0; i < 3; i++) for (const d of [-1, 1]) { const Y = y + h - 60 - i * 40; P.line(c, 4, mid, Y, mid + d * 30, Y - 30, mid + d * 60, Y - 26, mid + d * 30, Y - 4, mid, Y); }
      P.dot(b, mid, y + 26, 14); P.line(a, 4, x + 20, y + h - 20, x + w - 20, y + h - 20);
      return;
    case 'staff':
      for (let s2 = 0; s2 < 2; s2++) {
        const Y = y + 30 + s2 * 90;
        for (let i = 0; i < 5; i++) P.line(a, 2, x, Y + i * 10, x + w, Y + i * 10);
        for (let i = 0; i < 6; i++) { const X = x + 24 + i * ((w - 40) / 6), N = Y + Math.floor(R() * 8) * 5; P.dot(b, X, N, 6); P.line(b, 2, X + 6, N, X + 6, N - 28); }
      }
      return;
    case 'network': {
      const node = (col: string, X: number, Y: number) => { box(col, X - 20, Y - 13, 40, 26); P.line(col, 3, X - 10, Y + 19, X + 10, Y + 19); };
      P.line(a, 3, mid, y + 40, mid, y + 80); P.line(a, 3, x + 24, y + 120, x + 24, y + 80, x + w - 24, y + 80, x + w - 24, y + 120); P.line(a, 3, mid, y + 80, mid, y + 120);
      node(b, mid, y + 26);
      for (const X of [x + 24, mid, x + w - 24]) node(c, X, y + 134);
      return;
    }
    case 'tree': {
      const pts = [[mid, y + 24], [mid - w * 0.25, y + 86], [mid + w * 0.25, y + 86], [x + 16, y + 150], [mid - 20, y + 150], [mid + 20, y + 150], [x + w - 16, y + 150]];
      [[0, 1], [0, 2], [1, 3], [1, 4], [2, 5], [2, 6]].forEach(([i, j]) => P.line(a, 3, ...pts[i], ...pts[j]));
      pts.forEach(([X, Y], i) => { P.dot(i === 0 ? b : i < 3 ? c : a, X, Y, i < 3 ? 13 : 10); });
      return;
    }
    case 'mind': {
      const cy = y + h / 2;
      for (let i = 0; i < 5; i++) {
        const t = (i / 5) * Math.PI * 2 - 1.3, X = mid + Math.cos(t) * w * 0.36, Y = cy + Math.sin(t) * h * 0.38;
        P.line(a, 3, mid, cy, X, Y); P.dot(i % 2 ? b : c, X, Y, 15);
      }
      P.dot(a, mid, cy, 26);
      return;
    }
    case 'curve': {
      P.line(a, 3, x + 10, y + 10, x + 10, y + h - 10, x + w, y + h - 10);
      const at = (t: number) => [x + 20 + t * (w - 30), y + h - 24 - (h - 60) / (1 + Math.exp(-(t - 0.5) * 9))];
      P.line(b, 4, ...Array.from({ length: 21 }, (_, i) => at(i / 20)).flat());
      for (let i = 0; i < 9; i++) { const [X, Y] = at(i / 8); P.dot(c, X, Y + (R() - 0.5) * 26, 5); }
      return;
    }
    case 'wave':
      P.line(a, 2, x, y + h / 2, x + w, y + h / 2);
      P.line(b, 4, ...Array.from({ length: 41 }, (_, i) => [x + (i / 40) * w, y + h / 2 - Math.sin((i / 40) * Math.PI * 4) * h * 0.32]).flat());
      P.line(c, 3, ...Array.from({ length: 41 }, (_, i) => [x + (i / 40) * w, y + h / 2 - Math.sin((i / 40) * Math.PI * 6 + 1) * h * 0.16]).flat());
      return;
    case 'pulse': {
      const cy = y + h / 2, beat = [[0, 0], [0.2, 0], [0.28, -12], [0.36, 0], [0.44, 0], [0.5, 14], [0.58, -70], [0.66, 30], [0.72, 0], [0.84, -16], [1, 0]];
      P.line(b, 4, ...[0, 1].flatMap((k) => beat.flatMap(([t, v]) => [x + ((k + t) / 2) * w, cy + v])));
      P.line(a, 2, x, y + h - 14, x + w, y + h - 14);
      return;
    }
    case 'helix': {
      const at = (t: number, s: number) => mid + s * Math.sin(t * Math.PI * 3) * w * 0.26;
      for (let i = 1; i < 14; i++) { const t = i / 14, Y = y + 8 + t * (h - 16); P.line(c, 3, at(t, 1), Y, at(t, -1), Y); }
      for (const s of [1, -1]) P.line(s > 0 ? a : b, 4, ...Array.from({ length: 31 }, (_, i) => [at(i / 30, s), y + 8 + (i / 30) * (h - 16)]).flat());
      return;
    }
    case 'orbit': {
      const cy = y + h / 2, r = Math.min(w, h) / 2 - 6;
      P.dot(b, mid, cy, 16);
      [0.5, 0.78, 1].forEach((k, i) => { P.ring(a, 2, mid, cy, r * k); const t = R() * 6.28; P.dot(i === 1 ? a : c, mid + Math.cos(t) * r * k, cy + Math.sin(t) * r * k, 7 + i * 2); });
      return;
    }
    case 'beam': {
      const Y = y + h * 0.62, n = 4, s = (w - 16) / n;
      P.line(a, 4, x + 8, Y, x + w - 8, Y); P.line(a, 4, x + 8 + s / 2, Y - 50, x + w - 8 - s / 2, Y - 50);
      for (let i = 0; i < n; i++) P.line(a, 3, x + 8 + i * s, Y, x + 8 + (i + 0.5) * s, Y - 50, x + 8 + (i + 1) * s, Y);
      for (const X of [x + 10, x + w - 10]) P.line(c, 3, X, Y, X + 10, Y + 20, X - 10, Y + 20, X, Y);
      for (const k of [-0.5, 0.5]) { const X = mid + k * s; P.line(b, 4, X, y + 14, X, Y - 58); P.line(b, 4, X - 9, Y - 70, X, Y - 58, X + 9, Y - 70); }
      return;
    }
    case 'plan': {
      box(a, x + 6, y + 16, w - 12, h - 32);
      P.line(a, 4, x + w * 0.55, y + 16, x + w * 0.55, y + h * 0.45); P.line(a, 4, x + w * 0.55, y + h * 0.65, x + w * 0.55, y + h - 16);
      P.line(a, 4, x + 6, y + h * 0.55, x + w * 0.32, y + h * 0.55);
      box(c, x + w * 0.64, y + 34, w * 0.22, 34); P.ring(b, 3, x + w * 0.28, y + h * 0.74, 14);
      P.line(b, 2, x + 6, y + 6, x + w - 6, y + 6);
      return;
    }
    case 'cycle': {
      const cy = y + h / 2, r = Math.min(w, h) * 0.36, at = (t: number) => [mid + Math.cos(t) * r, cy + Math.sin(t) * r];
      for (let i = 0; i < 4; i++) {
        const t = (i * Math.PI) / 2, e = t + 1.2, [X, Y] = at(e);
        P.line(a, 3, ...Array.from({ length: 8 }, (_, j) => at(t + 0.35 + (j / 7) * 0.85)).flat());
        P.line(a, 3, X - Math.cos(e + 1.57 - 0.6) * 14, Y - Math.sin(e + 1.57 - 0.6) * 14, X, Y, X - Math.cos(e + 1.57 + 0.6) * 14, Y - Math.sin(e + 1.57 + 0.6) * 14);
        const [cx, yy] = at(t); P.dot(i % 2 ? b : c, cx, yy, 13);
      }
      return;
    }
    case 'hoops': {
      box(a, x + 6, y + 10, w - 12, h - 20); box(a, mid - 24, y + 10, 48, 70); P.ring(b, 3, mid, y + 24, 7);
      P.line(a, 2, ...Array.from({ length: 17 }, (_, i) => [mid + Math.cos((i / 16) * Math.PI) * (w / 2 - 18), y + 40 + Math.sin((i / 16) * Math.PI) * 80]).flat());
      [[-0.3, 0.5], [0.3, 0.55], [0, 0.8], [-0.2, 0.75]].forEach(([u, v], i) => {
        const X = mid + u * w, Y = y + v * h;
        if (i % 2) P.ring(c, 3, X, Y, 8); else { P.line(b, 3, X - 7, Y - 7, X + 7, Y + 7); P.line(b, 3, X + 7, Y - 7, X - 7, Y + 7); }
      });
      return;
    }
    default: { const never: never = k; return never; }
  }
}

export function paintNotes(g: G, w: number, h: number, N: Notes, chalk: boolean, seed: string) {
  const P = pen(g), R = makeRng(3, seed);
  const [ink, red, green] = chalk ? ['#eceee6', '#f2c48a', '#a8d8c0'] : ['#141f52', '#8e1c18', '#125232'];
  P.fill(chalk ? '#2c3a34' : '#eceeec', -4, -4, w + 8, h + 8);
  g.globalAlpha = chalk ? 0.035 : 0.025;
  for (let i = 0; i < 14; i++) P.line(chalk ? '#ffffff' : '#40506a', 14, R() * w, R() * h, R() * w, R() * h);
  g.globalAlpha = 1;
  const wide = w > 600, left = wide ? w * 0.4 : w * 0.56;
  P.say(N.head, 26, 50, 36, ink, left - 30, HAND, 'bold');
  P.line(ink, 3, 26, 62, Math.min(left - 20, 26 + N.head.length * 20), 60);
  const a = P.fit(N.lines, 25, left - 56, HAND, 'bold');
  N.lines.forEach((t, i) => { P.dot(i % 2 ? green : red, 34, 96 + i * 38, 4); P.say(t, 48, 104 + i * 38, a, i === 3 ? red : ink, left - 56, HAND, 'bold'); });
  const sx = wide ? w * 0.7 : w * 0.6;
  if (wide) sketch(P, N.sketch, w * 0.43, 30, w * 0.23, 180, [ink, red, green], R);
  P.say(N.side, sx, 56, 28, red, w - sx - 20, HAND, 'bold');
  const b = P.fit(N.more, 24, w - sx - 20, HAND, 'bold');
  N.more.forEach((t, i) => P.say(t, sx, 102 + i * 38, b, i === 1 ? green : ink, w - sx - 20, HAND, 'bold'));
  if (!chalk) ['#f6e27a', '#f4a8b8', '#a8dca8'].forEach((c, i) => P.fill(c, w - 130 + i * 36, h - 40, 28, 28));
}

export function paintSlide(g: G, w: number, h: number, S: Slide) {
  const P = pen(g), [a, b] = S.tone;
  P.fill(P.fade(0, h * 1.6, a, '#14181f'), -4, -4, w + 8, h + 8);
  g.globalAlpha = 0.35; P.dot(b, 40, h + 30, 150); g.globalAlpha = 1;
  P.fill(b, 28, 92, 60, 5);
  P.say(S.title, 28, 146, 44, '#ffffff', 250, SANS, 'bold');
  P.say(S.sub, 28, 182, 20, '#dfe6ee', 250);
  P.fill('rgba(255,255,255,0.12)', 296, 24, 164, h - 48);
  S.rows.forEach(([t, what], i) => {
    P.fill(b, 308, 42 + i * 50, 4, 36);
    P.say(t, 320, 56 + i * 50, 14, '#cfd8e2', 132, SANS, 'bold');
    P.say(what, 320, 76 + i * 50, 17, '#ffffff', 132);
  });
}

export function paintService(g: G, w: number, h: number, lines: string[]) {
  const P = pen(g);
  P.fill(P.fade(0, h, '#1c2c4c', '#7a5a6a'), -4, -4, w + 8, h + 8);
  g.globalAlpha = 0.18; P.dot('#ffd890', w / 2, h + 40, 200); g.globalAlpha = 1;
  lines.forEach((t, i) => P.say(t, w / 2, h / 2 + 10 + (i - (lines.length - 1) / 2) * 52, 36, '#fff8ec', w - 60, SERIF, '', 'center'));
}

export function paintVitals(g: G, w: number, h: number) {
  const P = pen(g);
  P.fill('#0c1014', -4, -4, w + 8, h + 8);
  ([['#58e07a', '72', 'HR'], ['#58c8f0', '98', 'SpO2'], ['#f0d058', '16', 'RESP']] as const).forEach(([c, v, l], i) => {
    const y = 60 + i * 84, p: number[] = [];
    for (let x = 0; x <= 330; x += 5) {
      const t = (x % 80) / 80;
      p.push(14 + x, y + (i === 0 ? (Math.abs(t - 0.5) < 0.04 ? -40 : Math.abs(t - 0.56) < 0.03 ? 14 : 0) : Math.sin((x / (i === 1 ? 80 : 160)) * Math.PI * 2) * 14));
    }
    P.line(c, 3, ...p);
    P.say(l, 364, y - 22, 14, c, 100); P.say(v, 460, y + 20, 44, c, 100, SANS, 'bold', 'right');
  });
}

export function paintMenu(g: G, id: MenuId) {
  const P = pen(g);
  P.fill('#22262a', -4, -4, 728, 338);
  MENUS[id].split('|').forEach((panel, i) => {
    const [head, list] = panel.split(': '), x = i * 240;
    g.strokeStyle = 'rgba(240,230,210,0.35)'; g.lineWidth = 2; g.strokeRect(x + 10, 10, 220, 310);
    P.say(head, x + 120, 62, 34, '#f4d58a', 196, SERIF, 'italic bold', 'center');
    P.line('#f4d58a', 2, x + 60, 80, x + 180, 80);
    const rows = list.split(', '), size = P.fit(rows.map((q) => q.replace(/ \d+$/, '')), 20, 160);
    rows.forEach((row, j) => {
      const m = /^(.*?) (\d+)$/.exec(row), y = 126 + j * 40;
      if (m) { P.say(m[1], x + 22, y, size, '#f2efe6', 160); P.say(m[2], x + 218, y, 20, '#f4d58a', 34, SANS, 'bold', 'right'); }
      else P.say(row, x + 120, y, 21, '#f2efe6', 196, SANS, '', 'center');
    });
  });
}

export function paintSpecials(g: G, w: number, h: number, id: MenuId) {
  const P = pen(g);
  P.fill('#262b2a', -4, -4, w + 8, h + 8);
  const panels = MENUS[id].split('|'), cw = w / 3;
  panels.forEach((panel, i) => {
    const [head, list] = panel.split(': '), x = i * cw;
    P.say(head, x + cw / 2, 46, 32, '#f4d58a', cw - 30, SERIF, 'italic bold', 'center');
    list.split(', ').slice(0, 5).forEach((row, j) => {
      const m = /^(.*?) (\d+)$/.exec(row), y = 88 + j * 32;
      P.say(m ? m[1] : row, x + 22, y, 21, '#f2efe6', cw - 80);
      if (m) P.say(m[2], x + cw - 22, y, 21, '#f4d58a', 34, SANS, 'bold', 'right');
    });
  });
}
