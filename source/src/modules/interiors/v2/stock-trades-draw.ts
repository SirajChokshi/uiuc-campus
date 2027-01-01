import { shade } from '../mesher.ts';
import { cell } from './stock-atlas.ts';
import { carcass, legs } from './stock-draw.ts';
import { INK, Pen, STEEL } from './stock-pen.ts';

const span = (i: number, n: number, w: number) => ((i + 0.5) / n - 0.5) * w;

export function workbench(p: Pen, v: number, w: number, d: number) {
  const top = 0.88;
  legs(p, 0x4a4e54, w - 0.04, d - 0.04, top - 0.04, 0.05);
  p.box(0xa88458, 0, top - 0.04, 0, w, 0.04, d, 'wood');
  p.box(0x6a6e74, 0, 0.2, 0, w - 0.1, 0.03, d - 0.1, 'metal');
  for (let i = 0; i < 3; i++) p.pack(cell('carton', i + v), span(i, 3, w - 0.2), 0.23, 0, 0.4, 0.28, 0.36, { back: true });
  p.box(0x7a6a54, 0, top, 0, w - 0.1, 0.5, 0.03);
  for (const q of [0, 2]) {
    p.side(q);
    const k = v + q, x = -w * 0.12, z = -d * 0.27;
    for (const e of [-1, 1]) p.pic(cell('bench', k + e), e * (w - 0.12) / 4, top + 0.01, -0.019, (w - 0.12) / 2, 0.48);
    p.box(0x3a5a6a, x, top, z, 0.6, 0.008, d * 0.4);
    p.box(0x2a2a2e, x, top + 0.008, z, 0.38, 0.05, d * 0.3);
    p.flat(cell('circuit', k), x, top + 0.061, z, 0.34, d * 0.26);
    const sx = w / 2 - 0.26;
    p.box(0xb8b4a8, sx, top, -0.15, 0.36, 0.23, 0.24);
    p.glow(cell('scope', k), sx, top + 0.005, -0.273, 0.35, 0.22, 0.6);
    p.box(0xc8a030, -w / 2 + 0.18, top, z - 0.05, 0.1, 0.04, 0.16);
    p.box(0x2a4a8a, -w / 2 + 0.2, top, -0.12, 0.16, 0.12, 0.16);
    p.tube(INK, [-w / 2 + 0.2, top + 0.12, -0.14], [-w / 2 + 0.28, top + 0.26, -0.24], 0.012, 'paint', 5);
    p.tube(STEEL, [x - 0.3, top, -0.05], [x - 0.2, top + 0.52, -0.12], 0.01);
    p.tube(STEEL, [x - 0.2, top + 0.52, -0.12], [x, top + 0.44, z], 0.01);
    p.cyl(0xe0e0dc, x, top + 0.4, z, 0.09, 0.05, 0.07, 12);
    p.cyl(0xa8a8a0, x, top + 0.395, z, 0.07, 0.006, 0.07, 12, 'glow');
  }
  p.side(0);
}

export function sets(p: Pen, v: number, w: number, h: number, d: number, c: number) {
  const { ys, step } = carcass(p, c, w, h, d, d / 2, 4, 0.15, false), n = Math.max(2, Math.round(w / 0.6)), s = (w - 0.1) / n;
  ys.forEach((y, j) => {
    for (let i = 0; i < n; i++) {
      const x = span(i, n, w - 0.1), k = [0, 1, 2, 1, 0, 3, 2][(v + i * 3 + j * 2) % 7], dd = Math.min(0.32, d - 0.08), z = -dd / 2 - 0.004;
      if (k === 0) { const bw = s - 0.12, bh = Math.min(step - 0.08, 0.34); p.box(0x5a3a24, x, y, 0, bw, bh, dd, 'wood'); p.pic(cell('grille', i + v), x, y + bh * 0.35, z, bw - 0.06, bh * 0.58); p.plain(0xd8c8a0, x, y + 0.04, z, bw - 0.1, bh * 0.18); }
      else if (k === 1) { const bw = s - 0.16, bh = Math.min(step - 0.08, 0.32); p.box(0x8a8478, x, y, 0, bw, bh, dd); p.plain(0x2a3430, x - bw * 0.08, y + 0.04, z, bw * 0.7, bh - 0.08, 'gloss'); for (let m = 0; m < 2; m++) p.plain(INK, x + bw * 0.38, y + 0.08 + m * 0.1, z, 0.04, 0.04); }
      else if (k === 2) for (let m = 0; m < 3; m++) { p.box(m % 2 ? 0x2a2a2e : 0xa8acb0, x, y + m * 0.1, 0, s - 0.1, 0.095, dd); p.plain(0x1a2a24, x - 0.06, y + m * 0.1 + 0.03, z, 0.16, 0.035, 'gloss'); }
      else { p.box(0xb8b4a8, x, y, 0, s - 0.14, Math.min(step - 0.1, 0.28), dd); p.pic(cell('scope', i), x, y + 0.01, z, s - 0.16, Math.min(step - 0.12, 0.26)); }
    }
  });
}

export function doors(p: Pen, v: number, w: number, h: number, d: number, wall: boolean) {
  const n = Math.max(1, Math.round(w / 0.85)), s = w / n, dw = Math.min(0.82, s - 0.04), dh = Math.min(h, 2.05);
  p.box(0x5a4430, 0, 0, 0, w, 0.06, d, 'wood');
  for (const e of [-1, 1]) p.box(0x5a4430, e * (w / 2 - 0.03), 0, wall ? d / 2 - 0.05 : 0, 0.06, dh * 0.8, 0.08, 'wood');
  p.box(0x5a4430, 0, dh * 0.75, wall ? d / 2 - 0.05 : 0, w, 0.08, 0.08, 'wood');
  for (const q of wall ? [0] : [0, 2]) {
    p.side(q);
    const back = wall ? d / 2 - 0.1 : -0.05, deep = Math.min(0.35, back + d / 2 - 0.02);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) {
      const x = span(i, n, w) + (k - 1) * 0.05, z = back - deep * (0.5 + k * 0.25), hh = dh - k * 0.06 - (i % 2) * 0.05;
      p.lean(cell('door', v + i * 2 + k + q), x, 0.06, z, dw - 0.08, hh - 0.06, deep * 0.5, k < 2 ? 0xb0b0b0 : 0xffffff);
    }
  }
  p.side(0);
}

export function sashes(p: Pen, v: number, w: number, d: number) {
  p.box(0x6a4e34, 0, 0, 0, w, 0.3, d, 'wood');
  p.box(0x3a2a1e, 0, 0.3, 0, w - 0.1, 0.005, d - 0.1);
  const n = Math.max(3, Math.floor(d / 0.16)), m = Math.max(1, Math.round(w / 0.9));
  for (let j = 0; j < n; j++) for (let i = 0; i < m; i++) {
    const k = v + i + j * 3, hh = 0.8 + ((k * 7) % 4) * 0.12, x = span(i, m, w - 0.1), z = span(j, n, d - 0.16), sw = (w - 0.1) / m - 0.08;
    p.box(shade(0x8a7a64, 0.8 + (k % 3) * 0.15), x, 0.3, z, sw, hh, 0.035, 'wood');
    p.pic(cell('sash', k), x, 0.3, z - 0.021, sw, hh);
    p.side(2); p.pic(cell('sash', k), -x, 0.3, -z - 0.021, sw, hh); p.side(0);
  }
}

export function timber(p: Pen, v: number, w: number, d: number) {
  const n = Math.max(2, Math.round(d / 0.2));
  for (let j = 0; j < 6; j++) for (let i = 0; i < n; i++) {
    const k = v + i * 3 + j * 5, len = w - ((k * 13) % 5) * 0.08;
    p.box([0x7a5a3e, 0x8a7a68, 0x6a4a32, 0x9a8468, 0x5e4a3a][k % 5], ((k % 3) - 1) * 0.05, j * 0.13, span(i, n, d), len, 0.12, d / n - 0.02, 'wood');
  }
}
