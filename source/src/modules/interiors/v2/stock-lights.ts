import { rgb, shade, type Mat } from '../mesher.ts';
import { cell } from './stock-atlas.ts';
import { INK, WHITE, type Pen } from './stock-pen.ts';

const BRASS = 0xb89450;
const warm = (p: Pen, k: number) => shade(p.of([0xffc070, 0xffd090, 0xffb860], k, 4), 0.8);
const metal = (p: Pen, k: number) => p.of([BRASS, 0x2e2e30, 0xa8a8a8, 0x7a5a3a], k, 5);

function under(p: Pen, c: number, x: number, y: number, z: number, r: number, m: Mat = 'glow', n = 14) {
  const b = p.M.buf(m), C = rgb(c), o = p.M.vert(b, x, y, z, 0, -1, 0, 0, 0, C);
  for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2; p.M.vert(b, x + Math.cos(a) * r, y, z + Math.sin(a) * r, 0, -1, 0, 0, 0, C); if (i) b.idx.push(o, o + i, o + i + 1); }
}

export function pendant(p: Pen, h: number, k: number) {
  const g = warm(p, k), m = metal(p, k), s = k % 4, base = 0.05;
  p.cyl(m, 0, h - 0.03, 0, 0.07, 0.03, 0.07, 10, 'metal'); under(p, m, 0, h - 0.03, 0, 0.07, 'metal', 10);
  if (s === 0) {
    const hub = Math.min(base + 0.5, h - 0.05);
    p.tube(m, [0, h, 0], [0, hub, 0], 0.01);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2, x = Math.cos(a) * 0.36, z = Math.sin(a) * 0.36;
      p.tube(m, [0, hub, 0], [x, base + 0.15, z], 0.01);
      p.ball(g, x, base + 0.1, z, 0.08, 0.08, 0.08, 'glow', 12);
    }
  } else if (s === 1) {
    p.tube(INK, [0, h, 0], [0, base + 0.3, 0], 0.006);
    p.lathe(m, 0, base, 0, [[0.3, 0.05], [0.27, 0.16], [0.16, 0.26], [0.04, 0.3]], { n: 14, m: 'metal' });
    under(p, g, 0, base + 0.06, 0, 0.29);
    p.ball(g, 0, base + 0.08, 0, 0.07, 0.07, 0.07, 'glow', 12);
  } else if (s === 2) {
    p.tube(m, [0, h, 0], [0, base + 0.35, 0], 0.01);
    p.cyl(g, 0, base + 0.05, 0, 0.34, 0.3, 0.34, 16, 'glow');
    under(p, shade(g, 1.1), 0, base + 0.05, 0, 0.34);
    p.cyl(m, 0, base + 0.04, 0, 0.345, 0.015, 0.345, 16, 'metal');
  } else {
    for (let i = 0; i < 3; i++) {
      const a = i * 2.1, x = Math.cos(a) * 0.18, z = Math.sin(a) * 0.18, y = base + 0.1 + i * Math.min(0.2, (h - 0.4) / 2);
      p.tube(INK, [x * 0.3, h, z * 0.3], [x, y + 0.1, z], 0.005);
      p.ball(g, x, y, z, 0.11, 0.11, 0.11, 'glow', 14);
    }
  }
}

export function floorLamps(p: Pen, w: number, h: number, d: number, c: number, v: number) {
  p.box(0x8a6444, 0, 0, 0, w, 0.1, d, 'wood');
  const n = Math.max(1, Math.round(w / 0.55));
  for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) / n - 0.5) * w, z = (i % 2 ? 0.12 : -0.1) * d, k = v * 2 + i, g = warm(p, k), m = metal(p, k), top = h - (i % 2) * 0.15, y = 0.1;
    p.cyl(m, x, y, z, 0.14, 0.03, 0.12, 12, 'metal');
    switch (k % 4) {
      case 0: p.tube(m, [x, y, z], [x, top - 0.3, z], 0.012); p.cyl(g, x, top - 0.35, z, 0.22, 0.3, 0.18, 14, 'glow'); break;
      case 1: p.tube(m, [x, y, z], [x, top - 0.3, z], 0.014); p.ball(g, x, top - 0.2, z, 0.16, 0.16, 0.16, 'glow', 16); break;
      case 2:
        for (let j = 0; j < 3; j++) { const a = j * 2.1; p.tube(0x8a6a48, [x + Math.cos(a) * 0.2, y, z + Math.sin(a) * 0.2], [x, top - 0.4, z], 0.014, 'wood'); }
        p.cyl(g, x, top - 0.4, z, 0.22, 0.32, 0.22, 14, 'glow'); break;
      default: p.cyl(g, x, y + 0.25, z, 0.13, top - y - 0.45, 0.13, 12, 'glow'); p.tube(m, [x, y, z], [x, y + 0.25, z], 0.015); for (let j = 0; j <= 4; j++) p.cyl(m, x, y + 0.25 + (j * (top - y - 0.46)) / 4, z, 0.134, 0.012, 0.134, 12, 'metal');
    }
  }
}

export function sconces(p: Pen, w: number, h: number, d: number, c: number, v: number) {
  const hd = d / 2;
  p.box(0xd8d0c4, 0, 0, hd - 0.02, w, h, 0.04); p.wood(c, 0, 0, 0, w, 0.7, d);
  if (h > 2) p.wood(c, 0, h - 0.05, 0, w, 0.05, d);
  const n = Math.max(2, Math.floor(w / 0.5));
  for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) / n - 0.5) * w, k = v * 3 + i, g = warm(p, k), m = metal(p, k), y = 1.15 + (i % 2) * 0.12, z = hd - 0.04;
    if (h > 2) {
      const drop = Math.min(h - 1.85, 0.25 + ((i + v) % 3) * 0.15), b = h - drop - 0.22;
      p.tube(INK, [x, h - 0.05, -0.05], [x, b + 0.2, -0.05], 0.005);
      if (k % 2) p.ball(g, x, b + 0.1, -0.05, 0.11, 0.11, 0.11, 'glow', 14);
      else { p.lathe(m, x, b, -0.05, [[0.16, 0.02], [0.13, 0.12], [0.03, 0.22]], { n: 12, m: 'metal' }); under(p, g, x, b + 0.03, -0.05, 0.15, 'glow', 12); }
    }
    p.ball(m, x, y, z - 0.01, 0.06, 0.06, 0.02, 'metal', 8);
    p.tube(m, [x, y, z], [x, y, z - 0.14], 0.01);
    if (k % 3 === 0) p.cyl(g, x, y - 0.02, z - 0.16, 0.1, 0.16, 0.07, 12, 'glow');
    else if (k % 3 === 1) p.ball(g, x, y + 0.05, z - 0.18, 0.09, 0.09, 0.09, 'glow', 14);
    else p.cyl(g, x, y - 0.14, z - 0.14, 0.045, 0.28, 0.045, 10, 'glow');
  }
  for (let i = 0; i < n; i++) p.pack(cell('bulb', v + i), ((i + 0.5) / n - 0.5) * w, 0.7, 0, 0.13, 0.18, 0.12, { c: WHITE });
}
