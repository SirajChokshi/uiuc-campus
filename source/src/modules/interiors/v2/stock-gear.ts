import { rgb, shade } from '../mesher.ts';
import { cell, part } from './stock-atlas.ts';
import { body, carcass } from './stock-draw.ts';
import { shelve } from './stock-goods.ts';
import { INK, Pen, STEEL, WHITE } from './stock-pen.ts';

const span = (i: number, n: number, w: number) => ((i + 0.5) / n - 0.5) * w;

function drum(p: Pen, c: number, x: number, y: number, z: number, r: number, h: number) {
  p.lathe(c, x, y, z, [[r, 0], [r, h]], { n: 14 });
  for (const e of [0, h - 0.025]) p.lathe(STEEL, x, y + e, z, [[r + 0.006, 0], [r + 0.006, 0.025]], { n: 14, m: 'metal' });
  p.disc(0xe8e4da, x, y + h - 0.004, z, r, 14);
}

export function drawGear(p: Pen, what: string, goods: string, v: number, w: number, h: number, d: number, c: number): boolean {
  const hd = d / 2;
  switch (what) {
    case 'guitars': {
      p.wood(shade(c, 0.8), 0, 0, hd - 0.02, w, h, 0.04); p.wood(shade(c, 0.7), 0, 0, 0, w, 0.12, d);
      if (p.fine) for (let y = 0.3; y < h; y += 0.15) p.plain(shade(c, 0.55), 0, y, hd - 0.043, w, 0.012);
      const n = Math.max(1, Math.floor(w / 0.48)), rows = h > 2.1 ? 2 : 1, H = Math.min(1.0, (h - 0.25) / rows - 0.05);
      for (let r = 0; r < rows; r++) for (let i = 0; i < n; i++) {
        const x = span(i, n, w - 0.1), y = 0.2 + r * (H + 0.06), k = (v * 3 + r * 4 + i) % 8, uv = cell('guitar', k), deep = k < 4 ? 0.1 : 0.045;
        p.box(INK, x, y + H * 0.8, hd / 2, 0.03, 0.03, hd, 'metal');
        for (let s = 1; s <= (p.fine ? 3 : 1); s++) p.pic(uv, x, y, -0.04 + (deep * s) / 3, H * 0.375, H, 0x4a4038);
        p.pic(uv, x, y, -0.04, H * 0.375, H);
      }
      return true;
    }
    case 'keys': {
      const y = Math.min(h, 0.95) - 0.1;
      for (const z of [-0.14, 0.14]) { p.tube(INK, [-0.35, 0, z], [0.35, y, z], 0.016); p.tube(INK, [0.35, 0, z], [-0.35, y, z], 0.016); }
      for (const s of [-1, 1]) { p.tube(INK, [s * 0.35, 0.02, -0.2], [s * 0.35, 0.02, 0.2], 0.018); p.tube(INK, [s * 0.35, y - 0.01, -0.16], [s * 0.35, y - 0.01, 0.16], 0.016); }
      p.M.soft('gloss', v % 3 === 2 ? 0x8a2424 : 0x1e1e22, 0, y, 0, w, 0.09, 0.34, 0.02);
      p.flat(cell('piano'), 0, y + 0.093, 0, w - 0.04, 0.31);
      return true;
    }
    case 'drums': {
      const col = p.of([0x8a2228, 0x2a4a8a, 0xd8d4c8, 0xa86a2a, 0x2e6a54], v, 1);
      p.box(0x3a3a40, 0, 0, 0, w, 0.03, d, 'fabric');
      p.tube(col, [0, 0.32, 0.15], [0, 0.32, -0.25], 0.28, 'gloss', 16);
      for (const [z, r, cc] of [[-0.255, 0.29, STEEL], [-0.26, 0.265, 0x1e1e22], [-0.265, 0.07, 0xd8d4c8]] as const) {
        const b = p.M.buf('paint'), C = rgb(cc), o = p.M.vert(b, 0, 0.32, z, 0, 0, -1, 0, 0, C);
        for (let i = 0; i <= 16; i++) { const a = (i / 16) * 6.2832; p.M.vert(b, Math.cos(a) * r, 0.32 + Math.sin(a) * r, z, 0, 0, -1, 0, 0, C); if (i) b.idx.push(o, o + i + 1, o + i); }
      }
      for (const e of [-1, 1]) { drum(p, col, e * 0.17, 0.66, -0.08, 0.14 + (e > 0 ? 0.015 : 0), 0.2); p.tube(STEEL, [0, 0.58, -0.05], [e * 0.1, 0.72, -0.08], 0.012); }
      drum(p, col, 0.5, 0.2, 0.25, 0.2, 0.38); drum(p, 0xb8bcc0, -0.42, 0.55, 0.3, 0.17, 0.14);
      const post = (x: number, z: number, top: number) => { p.tube(STEEL, [x, 0.2, z], [x, top, z], 0.012); for (let i = 0; i < 3; i++) p.tube(STEEL, [x, 0.25, z], [x + Math.cos(i * 2.1) * 0.2, 0.03, z + Math.sin(i * 2.1) * 0.2], 0.01, 'metal', 4); };
      post(-0.42, 0.3, 0.55);
      for (let i = 0; i < 3; i++) p.tube(STEEL, [0.5 + Math.cos(i * 2.1) * 0.21, 0.03, 0.25 + Math.sin(i * 2.1) * 0.21], [0.5 + Math.cos(i * 2.1) * 0.21, 0.45, 0.25 + Math.sin(i * 2.1) * 0.21], 0.008, 'metal', 4);
      for (const [x, z, top, r] of [[-0.55, -0.3, 1.2, 0.22], [0.6, -0.3, 1.05, 0.25], [-0.72, 0.15, 0.9, 0.17]]) {
        post(x, z, top);
        p.lathe(0xc8a048, x, top, z, [[r, 0], [r * 0.3, 0.025], [0.01, 0.045]], { n: 14, m: 'metal' });
        p.lathe(0xa88038, x, top, z, [[0.01, 0.04], [r * 0.3, 0.02], [r, -0.004]], { n: 14, m: 'metal' });
      }
      p.lathe(INK, 0, 0.5, 0.55, [[0.16, 0], [0.16, 0.07]], { n: 12, m: 'paint', cap: true }); post(0, 0.55, 0.5);
      return true;
    }
    case 'vacuums': {
      p.wood(c, 0, 0, 0, w, 0.12, d);
      const n = Math.max(1, Math.floor(w / 0.42));
      for (let i = 0; i < n; i++) {
        const x = span(i, n, w), k = (v + i) % 4, col = [0x6a4a8a, 0x9a3a34, 0x3a5a7a, 0x5a5e66][k], y = 0.12;
        p.M.soft('gloss', 0x34363a, x, y, -0.05, 0.3, 0.08, 0.26, 0.03);
        if (k % 2) {
          p.tube(STEEL, [x, y + 0.06, 0.02], [x, y + 0.75, 0.1], 0.016);
          p.tube(col, [x, y + 0.72, 0.1], [x, y + 0.9, 0.12], 0.055, 'gloss', 10);
          p.tube(0x9aa4ac, [x, y + 0.66, 0.04], [x, y + 0.8, 0.055], 0.045, 'gloss', 10);
          p.tube(INK, [x, y + 0.88, 0.12], [x, y + 1.0, 0.2], 0.018, 'paint');
        } else {
          p.M.soft('gloss', col, x, y + 0.1, 0.06, 0.22, 0.55, 0.16, 0.05);
          p.lathe(0x8a949c, x, y + 0.25, -0.03, [[0.07, 0], [0.07, 0.25]], { n: 12, cap: true });
          p.tube(STEEL, [x, y + 0.6, 0.08], [x, y + 1.0, 0.14], 0.015);
          p.tube(INK, [x - 0.07, y + 1.0, 0.14], [x + 0.07, y + 1.0, 0.14], 0.02, 'paint');
        }
        p.pic(part(cell('tags'), 0, 0, 0.2, 1), x, 0.04, -hd - 0.004, 0.14, 0.05);
      }
      return true;
    }
    case 'supplies': {
      const { ys, step } = carcass(p, c, w, h, d, hd, 4, 0.6);
      ys.forEach((y, i) => shelve(p, goods === 'remedies' ? 'rx' : 'cartons', v * 7 + i, w - 0.12, y, -hd + 0.04, d - 0.1, step));
      p.plain(WHITE, 0, 0.6, -hd, w - 0.06, h - 0.64, 'glass');
      for (const e of [-1, 1]) p.box(STEEL, e * 0.06, 0.3, -hd - 0.01, 0.02, 0.14, 0.02, 'metal');
      return true;
    }
    case 'cart':
      body(p, 0xd8dce0, w, h, d, 0x8a9aa8);
      for (let i = 0; i < 4; i++) { const y = 0.2 + i * ((h - 0.3) / 4); p.plain(0x5a6a78, 0, y, -hd + 0.034, w - 0.14, 0.012); p.box(STEEL, 0, y + 0.08, -hd + 0.025, 0.2, 0.02, 0.02, 'metal'); }
      shelve(p, 'rx', v, w - 0.1, h, -hd + 0.05, d - 0.1, 0.2);
      return true;
    default: return false;
  }
}
