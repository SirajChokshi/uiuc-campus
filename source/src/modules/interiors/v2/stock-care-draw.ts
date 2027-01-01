
import { makeRng } from '../../../core/load.ts';
import type { Atlas } from '../atlas.ts';
import { shade, type Mat, type UV } from '../mesher.ts';
import { showcase } from './stock-draw.ts';
import { face } from './stock-fixtures.ts';
import { Art, BOLD, SANS, SERIF } from './stock-paint.ts';
import { INK, Pen, STEEL, mixc } from './stock-pen.ts';

type Canvas = Pick<Atlas, 'add'>;
const span = (i: number, n: number, w: number) => ((i + 0.5) / n - 0.5) * w;
const SHELL = 0xe4e4e0, GREY = 0x8a8e92, BRASS = 0xc09a50, INKS = [0x1a1a1a, 0xb02a2a, 0x2a5ab0, 0xe0b020, 0x2a8a4a];
const TRADES = new Set(['eyes', 'donor', 'drip', 'ink']);

const picture = (A: Canvas, key: string, W: number, H: number, scale: number, draw: (a: Art) => void): UV =>
  A.add(`care|${key}`, Math.round(W * scale), Math.round(H * scale), (g, w, h) => { g.scale(w / W, h / H); draw(new Art(g, W, H, 0, makeRng(11, key))); });

const eyechart = (A: Canvas, scale: number) => picture(A, 'eyechart', 160, 220, scale, (a) => {
  a.fill(0xf4f4f0);
  let y = 34;
  ['E', 'F P', 'T O Z', 'L P E D', 'P E C F D', 'E D F C Z P', 'F E L O P Z D', 'D E F P O T E C'].forEach((s, i) => {
    const k = [52, 32, 24, 18, 14, 11, 9, 7][i];
    a.say(s, 80, y, 130, k, 0x141414, SERIF);
    if (i === 4) { a.rect(0x2a8a4a, 30, y + 9, 100, 2.5); y += 6; }
    y += k * 0.75 + 7;
  });
});

const poster = (A: Canvas, t: string, k: number, c: number, scale: number) => picture(A, `poster|${t}|${k}|${c}`, 160, 220, scale, (a) => {
  a.fill(0xf0eee8);
  if (t === 'eyes') {
    if (k) {
      a.rect(c, 0, 0, 160, 40); a.say('Healthy Vision', 80, 21, 140, 18, 0xffffff);
      a.dot(0x1a1210, 80, 112, 58); a.ball(0xc8602a, 80, 112, 52);
      for (let i = 0; i < 6; i++) { const s = i % 2 ? 1 : -1, o = (i >> 1) * 14; a.line(0x7a1a14, 2.2, 100, 112, 88 - o, 112 + s * (16 + o), 60 - o / 2, 112 + s * (26 + o / 2)); }
      a.dot(0xf0c890, 100, 112, 9, 10); a.dot('rgba(110,30,20,.6)', 72, 114, 8);
      a.print(0x3a3a3a, 24, 182, 112, 4, 7);
    } else {
      a.rect(c, 0, 0, 160, 40); a.say('Your Eyes', 80, 21, 140, 20, 0xffffff);
      a.dot(0xffffff, 80, 108, 50); a.ring(0x3a4a5a, 80, 108, 50, 3); a.ring(0xc86a4a, 80, 108, 45, 3, 45, -1.6, 1.6);
      a.ring(0x6aa0c8, 34, 108, 18, 3, 22, 1.8, 4.5); a.dot(0xb8d4e4, 50, 108, 8, 18); a.line(0x2a5a8a, 4, 40, 84, 40, 98); a.line(0x2a5a8a, 4, 40, 118, 40, 132);
      a.rect(0xd8b890, 128, 102, 26, 12);
      a.print(0x3a3a3a, 24, 176, 112, 5, 7);
    }
  } else {
    const drip = t === 'drip';
    a.fade(-4, -4, 168, 228, false, c, mixc(c, 0x101010, 0.35));
    a.say(drip ? (k ? 'Restore' : 'Hydrate') : k ? 'Thank You' : 'Give Today', 80, 34, 136, 26, 0xffffff, drip ? SERIF : BOLD);
    a.dot(0xffffff, 80, 122, 34); a.poly(0xffffff, [50, 106, 110, 106, 80, 62]);
    a.dot(c, 80, 124, 24); a.poly(c, [59, 113, 101, 113, 80, 82]);
    a.say(drip ? 'IV Therapy Lounge' : k ? 'Donors' : 'Save Lives', 80, 186, 136, 18, 0xffffff, SANS);
  }
});

const monitor = (A: Canvas, t: string, scale: number) => picture(A, `monitor|${t}`, 96, 64, scale, (a) => {
  a.fill(0x14202c);
  a.rect(t === 'eyes' ? 0x3a7ab0 : 0x3a9a7a, 0, 0, 96, 12);
  if (t === 'eyes') { a.dot(0x0a0a0a, 30, 38, 20); a.ring(0xd8a040, 30, 38, 14, 6); a.print(0x9ac8e8, 58, 22, 30, 6, 6); }
  else { a.say('72', 28, 36, 44, 26, 0x7ae0a0); a.line(0x7ae0a0, 2, 54, 40, 64, 40, 68, 26, 73, 50, 77, 40, 90, 40); a.rect(0xd8b040, 10, 54, 60, 4); }
});

const flash = (A: Canvas, k: number, scale: number) => picture(A, `flash${k}`, 256, 192, scale, (a) => {
  a.fade(-4, -4, 264, 200, false, 0xc8b48c, 0xb09a72);
  a.grain(500, 0.08, 3);
  a.g.strokeStyle = 'rgba(40,25,15,.6)'; a.g.lineWidth = 3; a.g.strokeRect(8, 8, 240, 176);
  const ink = 0x1e1814, red = 0x8e2e26, gold = 0xb0842c, green = 0x3a5a40, blue = 0x34466a;
  const spots = [[[70, 96, 2.1], [160, 56, 1.1], [214, 70, 0.9], [150, 136, 1.0], [210, 140, 1.0]], [[186, 96, 2.1], [44, 56, 1.0], [100, 66, 0.9], [50, 138, 1.1], [108, 140, 0.85]], [[128, 96, 2.0], [46, 58, 1.0], [48, 136, 1.0], [210, 58, 1.0], [208, 136, 1.0]]][k];
  const order = [[2, 3, 1, 4, 0], [4, 5, 2, 1, 3], [5, 0, 3, 2, 1]][k];
  spots.forEach(([x, y, z], i) => a.turn(x, y, a.r(-0.25, 0.25), () => {
    a.g.scale(z, z);
    const m = order[i];
    if (m === 0) { a.dot(ink, -8, -6, 13); a.dot(ink, 8, -6, 13); a.poly(ink, [-21, -2, 21, -2, 0, 24]); a.dot(red, -8, -6, 10); a.dot(red, 8, -6, 10); a.poly(red, [-17, -2, 17, -2, 0, 19]); a.rect(0xd8ccb0, -22, -4, 44, 9); }
    else if (m === 1) { for (const [c, r] of [[ink, 24], [gold, 19]] as [number, number][]) a.poly(c, Array.from({ length: 10 }, (_, q) => { const t = q * 0.628 - 1.57, s = q % 2 ? r * 0.45 : r; return [Math.cos(t) * s, Math.sin(t) * s]; }).flat()); }
    else if (m === 2) { a.dot(green, -14, 12, 11, 6, 0.6); a.dot(green, 14, 12, 11, 6, -0.6); a.dot(ink, 0, -2, 17); a.dot(red, 0, -2, 14); a.ring(ink, 0, -2, 8, 2.5, 7, 0, 5); a.ring(ink, 1, -1, 3.5, 2, 3, 1, 6); }
    else if (m === 3) { a.poly(ink, [-6, 6, 0, -28, 6, 6]); a.poly(0xb8bcc0, [-3, 5, 0, -22, 3, 5]); a.rect(ink, -14, 5, 28, 6); a.rect(gold, -12, 7, 24, 2); a.rect(ink, -4, 11, 8, 14); }
    else if (m === 4) { a.dot(ink, 0, -6, 17, 16); a.rect(ink, -10, 4, 20, 16); a.dot(0xd8ccb0, 0, -6, 14, 13); a.rect(0xd8ccb0, -8, 2, 16, 15); a.dot(ink, -6, -4, 4.5, 5); a.dot(ink, 6, -4, 4.5, 5); for (let q = -4; q <= 4; q += 4) a.rect(ink, q, 10, 1.5, 8); }
    else { a.poly(ink, [0, -4, -26, -20, -16, 6, 0, 8, 16, 6, 26, -20]); a.poly(blue, [0, -1, -20, -14, -13, 4, 0, 5, 13, 4, 20, -14]); a.poly(ink, [-5, 6, 5, 6, 10, 24, 0, 16, -10, 24]); a.dot(red, 0, 4, 5, 6); }
  }));
  a.rect('rgba(90,60,30,.12)', -4, -4, 264, 200);
});

const soft = (p: Pen, m: Mat, c: number, x: number, y: number, z: number, w: number, h: number, d: number, r = 0.04) => (p.fine ? p.M.soft(m, c, x, y, z, w, h, d, r) : p.box(c, x, y, z, w, h, d, m));
function pad(p: Pen, c: number, x: number, y: number, z: number, w: number, len: number, t: number, a: number) {
  const b = p.M.buf('fabric'), n0 = b.n, cs = Math.cos(a), sn = Math.sin(a);
  soft(p, 'fabric', c, x, -t / 2, 0, w, t, len, Math.min(0.04, t / 2.5));
  for (let i = n0 * 3; i < b.pos.length; i += 3) {
    const Y = b.pos[i + 1], Z = b.pos[i + 2], ny = b.nor[i + 1], nz = b.nor[i + 2];
    b.pos[i + 1] = y + Y * cs + Z * sn; b.pos[i + 2] = z + Z * cs - Y * sn;
    b.nor[i + 1] = ny * cs + nz * sn; b.nor[i + 2] = nz * cs - ny * sn;
  }
}
function bottle(p: Pen, c: number, x: number, y: number, z: number, h = 0.18, r = 0.03) {
  p.cyl(c, x, y, z, r, h * 0.8, r, 6, 'gloss');
  p.box(c === 0x2a2a2e || c === 0x1e1e20 ? BRASS : INK, x, y + h * 0.8, z, r * 0.8, h * 0.25, r * 0.8);
  if (p.fine) p.plain(0xe8e4dc, x, y + h * 0.25, z - r - 0.002, r * 1.2, h * 0.35);
}

function framed(p: Pen, uv: UV, c: number, x: number, y: number, z: number, w: number, h: number) {
  p.box(c, x, y - 0.03, z, w + 0.06, h + 0.06, 0.03);
  face(p, uv, x, y, z - 0.019, w, h);
}

function screen(p: Pen, uv: UV, x: number, y: number, z: number, w: number, h: number) {
  p.box(INK, x, y - 0.02, z, w + 0.04, h + 0.04, 0.03);
  face(p, uv, x, y, z - 0.019, w, h);
}

export function drawCare(p: Pen, what: string, v: number, w: number, h: number, d: number, c: number, t: string, A: Canvas, scale: number): boolean {
  if (!TRADES.has(t)) return false;
  const hw = w / 2, hd = d / 2, skin = mixc(c, 0x2a2e34, 0.35);
  switch (what) {
    case 'eyechair': {
      p.cyl(SHELL, 0, 0, 0.05, 0.34, 0.08, 0.32, 14, 'gloss'); p.cyl(GREY, 0, 0.08, 0.05, 0.14, 0.3, 0.12, 10, 'metal');
      soft(p, 'fabric', skin, 0, 0.36, 0, 0.56, 0.12, 0.56);
      pad(p, skin, 0, 0.8, 0.32, 0.54, 0.72, 0.12, 1.4);
      pad(p, skin, 0, 1.26, 0.38, 0.28, 0.2, 0.1, 1.4);
      for (const s of [-1, 1]) { soft(p, 'fabric', shade(skin, 0.85), s * 0.33, 0.66, 0.02, 0.09, 0.06, 0.42); p.box(SHELL, s * 0.33, 0.4, 0.15, 0.04, 0.27, 0.05); }
      p.box(GREY, 0, 0.12, -0.42, 0.4, 0.03, 0.2, 'metal'); p.tube(GREY, [0, 0.36, -0.2], [0, 0.13, -0.4], 0.025);
      const sx = 0.62, sz = 0.15;
      p.box(SHELL, sx, 0, sz, 0.36, 0.06, 0.5); p.box(SHELL, sx, 0.06, sz, 0.2, 1.0, 0.26, 'gloss'); p.box(INK, sx, 0.9, sz - 0.14, 0.14, 0.1, 0.02);
      p.cyl(SHELL, sx, 1.06, sz + 0.05, 0.04, 0.6, 0.04, 8, 'gloss');
      const rx = 0.42, rz = -0.05;
      p.tube(SHELL, [sx, 1.6, sz + 0.05], [rx, 1.6, rz], 0.025, 'gloss'); p.tube(GREY, [rx, 1.6, rz], [rx, 1.42, rz], 0.012);
      for (const s of [-1, 1]) {
        p.tube(0x3a3e44, [rx + s * 0.1, 1.3, rz - 0.04], [rx + s * 0.1, 1.3, rz + 0.04], 0.1, 'gloss', 12);
        p.box(0x3a3e44, rx + s * 0.1, 1.23, rz, 0.14, 0.14, 0.082, 'gloss');
        p.box(STEEL, rx + s * 0.06, 1.28, rz - 0.044, 0.04, 0.04, 0.01, 'metal');
        if (p.fine) p.box(STEEL, rx + s * 0.15, 1.34, rz - 0.05, 0.03, 0.03, 0.02, 'metal');
      }
      p.box(0x3a3e44, rx, 1.38, rz, 0.2, 0.05, 0.06, 'gloss');
      p.tube(SHELL, [sx, 0.85, sz - 0.1], [sx + 0.05, 0.85, -0.4], 0.025, 'gloss');
      p.box(SHELL, sx + 0.05, 0.86, -0.45, 0.4, 0.04, 0.36, 'gloss');
      p.box(GREY, sx + 0.05, 0.9, -0.48, 0.16, 0.08, 0.2); p.box(SHELL, sx + 0.05, 0.98, -0.5, 0.08, 0.3, 0.08, 'gloss');
      p.tube(INK, [sx + 0.05, 1.12, -0.5], [sx + 0.05, 1.14, -0.66], 0.03);
      for (const s of [-1, 1]) p.box(STEEL, sx + 0.05 + s * 0.12, 0.9, -0.32, 0.015, 0.36, 0.015, 'metal');
      p.box(STEEL, sx + 0.05, 1.25, -0.32, 0.26, 0.015, 0.015, 'metal');
      return true;
    }
    case 'eyechart': framed(p, eyechart(A, scale), INK, 0, 0.03, 0, w - 0.06, h - 0.06); return true;
    case 'careposter': framed(p, poster(A, t, v % 2, c, scale), 0x4a4038, 0, 0.03, 0, w - 0.06, h - 0.06); return true;
    case 'scanner': {
      p.box(GREY, 0, 0, 0, w - 0.1, 0.05, d - 0.1); p.box(SHELL, 0, 0.05, 0, 0.18, 0.7, 0.18); p.box(SHELL, 0, 0.75, 0, w, 0.04, d, 'gloss');
      soft(p, 'gloss', SHELL, 0, 0.79, 0, 0.34, 0.16, 0.4, 0.05);
      soft(p, 'gloss', SHELL, 0, 0.93, 0.02, 0.3, 0.36, 0.3, 0.08);
      p.box(INK, 0, 1.05, -0.135, 0.14, 0.14, 0.02, 'gloss');
      for (const s of [-1, 1]) p.box(GREY, s * 0.15, 0.79, -0.24, 0.02, 0.5, 0.02, 'metal');
      p.box(GREY, 0, 1.28, -0.24, 0.32, 0.02, 0.03, 'metal'); p.box(INK, 0, 0.98, -0.24, 0.12, 0.02, 0.06);
      p.side(2); screen(p, monitor(A, t, scale), 0, 1.02, -0.19, 0.22, 0.15); p.side(0);
      return true;
    }
    case 'fitting': {
      p.box(0xe8e4dc, 0, h - 0.04, 0, w, 0.04, d, 'gloss');
      for (const s of [-1, 1]) p.box(0x8a6a4c, s * (hw - 0.06), 0, 0, 0.06, h - 0.04, d - 0.1, 'wood');
      p.box(0x8a6a4c, 0, 0.35, 0, w - 0.14, 0.35, 0.03, 'wood');
      p.box(INK, -0.2, h, 0, 0.4, 0.02, 0.26);
      if (p.fine) for (let i = 0; i < 4; i++) for (const s of [-1, 1]) p.box([0x6a3a2a, 0x2a4a7a, 0xa08a50, 0x7a2a3a][i], -0.29 + (i % 2) * 0.18 + s * 0.035, h + 0.02, -0.06 + (i >> 1) * 0.12, 0.05, 0.015, 0.04, 'gloss');
      p.cyl(STEEL, 0.3, h, 0, 0.08, 0.02, 0.08, 10, 'metal'); p.cyl(STEEL, 0.3, h, 0, 0.012, 0.15, 0.012, 6, 'metal');
      p.box(STEEL, 0.3, h + 0.14, 0, 0.26, 0.3, 0.02, 'metal'); p.plain(0xc8d4dc, 0.3, h + 0.16, -0.014, 0.22, 0.26, 'metal');
      return true;
    }
    case 'recliner': {
      const drip = t === 'drip', up = drip ? mixc(c, 0x8a8478, 0.55) : skin;
      p.box(drip ? 0x4a4038 : GREY, 0, 0, 0.05, 0.56, 0.3, 0.7, drip ? 'wood' : 'paint');
      soft(p, 'fabric', up, 0, 0.3, 0, 0.6, 0.17, 0.6, 0.05);
      pad(p, up, 0, 0.76, 0.42, 0.6, 0.78, 0.15, 1.15);
      pad(p, drip ? 0xd8d0c0 : 0xe8e8e4, 0, 1.04, 0.46, 0.36, 0.2, 0.07, 1.15);
      pad(p, up, 0, 0.3, -0.48, 0.52, 0.5, 0.12, 0.5);
      for (const s of [-1, 1]) {
        if (drip) soft(p, 'fabric', shade(up, 0.92), s * 0.37, 0.1, 0.08, 0.15, 0.58, 0.8, 0.05);
        else { soft(p, 'fabric', shade(up, 0.9), s * 0.4, 0.62, -0.02, 0.16, 0.07, 0.6, 0.03); p.box(SHELL, s * 0.36, 0.3, 0.1, 0.05, 0.33, 0.08); }
      }
      return true;
    }
    case 'collector': {
      p.box(GREY, 0, 0, 0, w - 0.06, 0.08, d - 0.06);
      soft(p, 'gloss', SHELL, 0, 0.08, 0, w - 0.08, 0.8, d - 0.08, 0.04);
      p.plain(c, 0, 0.55, -hd + 0.036, w - 0.16, 0.08);
      p.box(GREY, 0, 0.88, 0, w - 0.04, 0.03, d - 0.04);
      p.box(0x8a1a1e, -0.08, 0.91, -0.06, 0.14, 0.04, 0.18, 'gloss');
      p.box(GREY, 0.1, 0.91, 0.1, 0.04, 0.14, 0.04);
      screen(p, monitor(A, t, scale), 0.05, 1.05, 0.08, 0.26, 0.18);
      p.tube(STEEL, [-hw + 0.06, 0.9, hd - 0.06], [-hw + 0.06, 1.6, hd - 0.06], 0.012);
      p.box(0xd8e4ea, -hw + 0.1, 1.36, hd - 0.08, 0.1, 0.18, 0.03, 'gloss');
      return true;
    }
    case 'dripstand': {
      for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2 + 0.78; p.tube(GREY, [0, 0.06, 0], [Math.cos(a) * 0.22, 0.04, Math.sin(a) * 0.22], 0.015); }
      p.tube(STEEL, [0, 0.05, 0], [0, 1.9, 0], 0.013); p.tube(STEEL, [-0.14, 1.88, 0], [0.14, 1.88, 0], 0.01);
      soft(p, 'gloss', 0xe8d890, 0.12, 1.62, 0, 0.11, 0.2, 0.04, 0.015); soft(p, 'gloss', 0xd8e6ec, -0.12, 1.64, 0, 0.1, 0.18, 0.04, 0.015);
      p.box(SHELL, 0, 1.1, -0.04, 0.14, 0.18, 0.08, 'gloss'); p.plain(0x3a8a6a, 0, 1.18, -0.083, 0.08, 0.06, 'glow');
      return true;
    }
    case 'canteen': {
      p.box(0xc8c4bc, 0, 0, 0, w, 0.88, d); p.box(SHELL, 0, 0.88, 0, w + 0.02, 0.04, d + 0.02, 'gloss');
      const n = Math.max(2, Math.round(w / 0.5));
      for (let i = 0; i < n; i++) { p.plain(0xd8d4cc, span(i, n, w), 0.1, -hd - 0.003, w / n - 0.04, 0.7); p.box(STEEL, span(i, n, w), 0.72, -hd - 0.01, 0.12, 0.015, 0.015, 'metal'); }
      for (let i = 0; i < 6; i++) bottle(p, [0xe8902a, 0xa82a3a, 0x9ac0d8][i >> 1], -hw + 0.15 + i * 0.1, 0.92, 0.05, 0.2, 0.035);
      for (let i = 0; i < 3; i++) {
        const x = hw - 0.25 - i * 0.3;
        p.box(0x9a7a50, x, 0.92, 0, 0.26, 0.08, 0.3, 'wood');
        if (p.fine) for (let j = 0; j < 3; j++) p.box([0xc83a2a, 0xe0b030, 0x3a7a4a][(i + j) % 3], x, 1.0, -0.09 + j * 0.09, 0.16, 0.12, 0.04);
      }
      return true;
    }
    case 'supply': {
      const wood = t === 'eyes' || t === 'drip';
      p.box(wood ? 0xa88a68 : 0xc8ccd0, 0, 0, 0, w, 0.88, d, wood ? 'wood' : 'paint'); p.box(SHELL, 0, 0.88, 0, w + 0.02, 0.04, d + 0.02, 'gloss');
      const n = Math.max(2, Math.round(w / 0.5));
      for (let i = 0; i < n; i++) { p.plain(wood ? 0xb89878 : 0xd8dce0, span(i, n, w), 0.1, -hd - 0.003, w / n - 0.04, 0.7, wood ? 'wood' : 'paint'); p.box(STEEL, span(i, n, w), 0.72, -hd - 0.01, 0.12, 0.015, 0.015, 'metal'); }
      p.box(wood ? 0xa88a68 : 0xc8ccd0, 0, 1.5, hd - 0.17, w, 0.6, 0.34, wood ? 'wood' : 'paint');
      for (let i = 0; i < n; i++) p.plain(wood ? 0xb89878 : 0xd8dce0, span(i, n, w), 1.53, hd - 0.343, w / n - 0.04, 0.54, wood ? 'wood' : 'paint');
      p.box(INK, -w * 0.25, 0.92, 0, 0.4, 0.06, 0.28);
      for (let i = 0; i < 4; i++) bottle(p, [0x6a9ac0, 0xe8e8e0, 0xc88a4a, 0x7aa88a][i], w * 0.1 + i * 0.09, 0.92, 0.05, 0.14, 0.03);
      p.box(0x5a8ac0, w * 0.3, 0.92, -0.12, 0.24, 0.08, 0.12);
      return true;
    }
    case 'rollstool': {
      p.cyl(INK, 0, 0, 0, 0.2, 0.04, 0.18, 10, 'metal'); p.cyl(STEEL, 0, 0.04, 0, 0.03, h - 0.12, 0.03, 8, 'metal');
      p.cyl(0x2e2e32, 0, h - 0.09, 0, 0.19, 0.09, 0.19, 12, 'fabric');
      return true;
    }
    case 'flash': framed(p, flash(A, v % 3, scale), 0x1a1a1a, 0, 0.03, 0, w - 0.06, h - 0.06); return true;
    case 'inkbed': {
      p.box(INK, 0, 0, 0.1, 0.5, 0.05, 0.8, 'metal'); p.cyl(STEEL, 0, 0.05, 0.1, 0.07, 0.5, 0.07, 10, 'metal');
      const skin = 0x4a3a3c;
      soft(p, 'fabric', skin, 0, 0.55, 0.05, 0.6, 0.12, 0.6);
      pad(p, skin, 0, 0.92, 0.5, 0.6, 0.72, 0.12, 1.05);
      pad(p, skin, 0, 1.3, 0.7, 0.3, 0.22, 0.1, 1.05);
      pad(p, skin, 0, 0.5, -0.52, 0.5, 0.62, 0.11, 0.35);
      for (const s of [-1, 1]) { soft(p, 'fabric', 0x2a2a2e, s * 0.4, 0.8, 0.1, 0.14, 0.07, 0.5); p.tube(STEEL, [s * 0.28, 0.6, 0.2], [s * 0.4, 0.82, 0.2], 0.015); }
      return true;
    }
    case 'inkcart': {
      p.box(INK, 0, 0.05, 0, w, 0.8, d, 'metal');
      for (let i = 0; i < 4; i++) { p.plain(i === 0 ? 0x8a1e1e : 0x3a3a3e, 0, 0.12 + i * 0.18, -hd - 0.003, w - 0.06, 0.15); p.box(STEEL, 0, 0.22 + i * 0.18, -hd - 0.01, w * 0.5, 0.015, 0.015, 'metal'); }
      p.box(STEEL, 0, 0.85, 0, w + 0.02, 0.03, d + 0.02, 'metal'); p.box(0x3a6a9a, 0, 0.88, 0, w - 0.1, 0.005, d - 0.1);
      if (p.fine) for (let i = 0; i < 5; i++) bottle(p, INKS[(i + v) % 5], span(i, 5, w - 0.15), 0.885, hd - 0.1, 0.1, 0.02);
      p.box(INK, -0.1, 0.885, -0.08, 0.14, 0.08, 0.1); p.plain(0x3a8ad8, -0.1, 0.91, -0.133, 0.06, 0.03, 'glow');
      p.tube(STEEL, [hw - 0.05, 0.88, hd - 0.05], [hw - 0.05, 1.7, hd - 0.05], 0.012); p.tube(STEEL, [hw - 0.05, 1.7, hd - 0.05], [0, 1.75, -hd], 0.012);
      p.cyl(INK, 0, 1.7, -hd, 0.12, 0.05, 0.08, 12); p.cyl(0xc8c8c0, 0, 1.695, -hd, 0.1, 0.005, 0.1, 12, 'glow');
      return true;
    }
    case 'piercing': showcase(p, 'jewelry', v, w, 1.02, d, 0x1e1e20); return true;
    case 'divider': {
      p.box(0x6a4e3c, 0, 0, 0, w, h, d, 'wood');
      p.box(0x2a2422, 0, h, 0, w + 0.02, 0.04, d + 0.04);
      for (const q of [0, 2]) { p.side(q); framed(p, flash(A, (v + q) % 3, scale), 0x1a1a1a, 0, h - 0.68, -hd - 0.015, 0.76, 0.57); }
      p.side(0);
      return true;
    }
    default: return false;
  }
}
