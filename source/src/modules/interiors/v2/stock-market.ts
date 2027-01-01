import type { Atlas } from '../atlas.ts';
import { shade } from '../mesher.ts';
import { cell, part } from './stock-atlas.ts';
import { legs } from './stock-draw.ts';
import type { Line } from './stock-goods.ts';
import { Pen, WHITE } from './stock-pen.ts';

const span = (i: number, n: number, w: number) => ((i + 0.5) / n - 0.5) * w;
const SACKS: Partial<Record<Line, [number, number, number][]>> = { rice: [[0, 0, 0xdcd8cc], [1, 1, 0xd4c8ac]], lentils: [[2, 2, 0xc4ac80], [3, 3, 0xd4d0c4]], masa: [[5, 0, 0xdcd4bc], [6, 1, 0xc4bca4]] };

export function sacks(p: Pen, l: Line, v: number, w: number, d: number) {
  const kinds = SACKS[l] ?? SACKS.rice!;
  for (let i = 0; i < 3; i++) p.box(0x8a6a44, 0, 0, span(i, 3, d - 0.1), w, 0.1, 0.1, 'wood');
  p.box(0xa88458, 0, 0.1, 0, w, 0.03, d, 'wood');
  const nx = Math.max(1, Math.round(w / 0.65)), nz = Math.max(1, Math.round(d / 0.45)), sw = w / nx, sd = d / nz, t = 0.14;
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const x = span(i, nx, w), z = span(j, nz, d), [fi, si, col] = kinds[(i + v) % kinds.length], side = cell('sackside', si), face = cell('sack', fi);
    const up = 3 + ((i + j + v) % 2) + (j ? 1 : 0);
    for (let u = 0; u < up; u++) {
      const y = 0.13 + u * t, o = (u % 2) * 0.015;
      p.M.soft('fabric', col, x + o, y, z, sw - 0.03, t, sd - 0.03, 0.06);
      if (j === 0) p.pic(side, x + o, y + 0.015, z - sd / 2 + 0.012, sw - 0.12, t - 0.03);
      if (j === nz - 1) { p.side(2); p.pic(side, -x - o, y + 0.015, -z - sd / 2 + 0.012, sw - 0.12, t - 0.03); p.side(0); }
      if (i === 0) { p.side(1); p.pic(side, -z, y + 0.015, x + o - sw / 2 + 0.012, sd - 0.1, t - 0.03); p.side(0); }
      if (i === nx - 1) { p.side(3); p.pic(side, z, y + 0.015, -x - o - sw / 2 + 0.012, sd - 0.1, t - 0.03); p.side(0); }
    }
    p.flat(face, x, 0.13 + up * t + 0.004, z, sw - 0.14, sd - 0.12);
  }
}

const VEG = [0x4a8a34, 0xc8d8a0, 0x4a2a5a, 0xc82a1e, 0xe8a030, 0xb08a5a];
export function greens(p: Pen, v: number, w: number, d: number) {
  const n = Math.max(2, Math.round(w / 0.55)), cw = w / n;
  legs(p, 0x5a3e28, w - 0.08, d - 0.08, 0.62, 0.07);
  p.box(0x6a4a30, 0, 0.56, 0, w - 0.04, 0.06, d - 0.04, 'wood');
  p.box(0x6a4a30, 0, 0.14, 0, w - 0.14, 0.03, d - 0.14, 'wood');
  for (let i = 0; i < n; i++) p.pack(cell('carton', i + v), span(i, n, w - 0.2), 0.17, 0, cw - 0.14, 0.3, d - 0.3, { back: true });
  p.box(0x7a5a3a, 0, 0.62, 0, w - 0.08, 0.3, d * 0.36, 'wood');
  for (const q of [0, 2]) {
    p.side(q);
    for (let i = 0; i < n; i++) for (const tier of [0, 1]) {
      const x = span(i, n, w), y = tier ? 0.92 : 0.62, cd = tier ? d * 0.18 : d * 0.32, z = tier ? -cd / 2 : -d / 2 + cd / 2, k = (v + i * 2 + q + tier * 3) % 6;
      p.box(0xb08a5a, x, y, z, cw - 0.04, 0.1, cd - 0.02, 'wood');
      p.lean(cell('veg', k), x, y + 0.1, z - cd / 2 + 0.02, cw - 0.08, 0.06, cd - 0.04);
      p.lean(part(cell('tags'), 0, 0, 0.25, 1), x, y + 0.03, z - cd / 2 + 0.004, 0.14, 0.05, 0);
      if (p.fine && !tier) for (let m = 0; m < 6; m++) {
        const long = k < 4, px = x + ((m % 3) - 1) * cw * 0.26, pz = z + (m < 3 ? -0.2 : 0.18) * cd;
        p.lump(shade(VEG[k], 0.9 + (m % 3) * 0.1), px, y + 0.15 + (m < 3 ? 0 : 0.02), pz, long ? 0.035 : 0.05, long ? 0.035 : 0.045, long ? Math.min(0.08, cd * 0.25) : 0.05, undefined, 6);
      }
    }
  }
  p.side(0);
}

export function banner(p: Pen, atlas: Pick<Atlas, 'add'>, text: string, w: number, h: number, d: number, c: number, scale: number) {
  const css = (x: number) => `#${x.toString(16).padStart(6, '0')}`, sh = 0.42;
  const uv = atlas.add(`stock|${text}|${c}`, Math.round(320 * scale), Math.round(80 * scale), (g, W, H) => {
    g.scale(W / 320, H / 80);
    g.fillStyle = css(c); g.fillRect(-6, -6, 332, 92);
    g.fillStyle = '#e8c878'; g.fillRect(0, 70, 320, 4); g.fillRect(0, 6, 320, 4);
    g.font = '700 40px Helvetica, Arial, sans-serif';
    const s = Math.min(40, (40 * 290) / Math.max(1, g.measureText(text).width));
    g.font = `700 ${s.toFixed(1)}px Helvetica, Arial, sans-serif`;
    g.fillStyle = '#faf4e6'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text.toUpperCase(), 160, 41);
  });
  p.box(c, 0, 0, 0, w, sh, d);
  for (const q of [0, 2]) { p.side(q); p.pic(uv, 0, 0.01, -d / 2 - 0.004, w - 0.02, sh - 0.02, WHITE, 'sign', 1, 1); }
  p.side(0);
  for (const e of [-1, 1]) if (h > sh) p.M.box('metal', 0x6a6a6a, e * w * 0.38, sh, 0, 0.015, h - sh, 0.015, 'tb');
}
