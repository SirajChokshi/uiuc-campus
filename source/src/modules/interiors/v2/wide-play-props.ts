
import type { Item } from '../furnish.ts';
import type { Stage } from '../looks/stage.ts';
import { shade, type Mesher } from '../mesher.ts';
import { Brush } from './tpl-f-shapes.ts';

export const PROPS = {
  drums: [1.8, 1.25, 1.4, 1],
  lockers: [2.4, 1.95, 0.6, 1],
  scores: [1.2, 1.5, 0.4, 1],
  keyboard: [1.4, 1.0, 0.5, 1],
  amp: [0.7, 0.6, 0.35, 1],
  guitar: [0.45, 1.05, 0.45, 0],
  monitor: [0.4, 1.5, 0.4, 0],
  rack: [0.6, 1.1, 0.6, 1],
  mics: [1.6, 0.4, 0.9, 0],
  stool: [0.4, 0.62, 0.4, 0],
  bass: [0.7, 1.9, 0.6, 0],
} satisfies Record<string, [number, number, number, number]>;
export type Prop = keyof typeof PROPS;

const TAG = 'play:';
export const propSrc = (p: Prop) => TAG + p;
export const propOf = (it: Item) => (!it.model && it.src?.startsWith(TAG) ? (it.src.slice(TAG.length) as Prop) : undefined);

const BLACK = 0x242528, STEEL = 0x9a9ea4, MAPLE = 0xb48a5c, WALNUT = 0x6a4630, PAPER = 0xeee8da;

const front = (M: Mesher, m: 'paint' | 'glow' | 'fabric' | 'gloss', c: number, x: number, y: number, z: number, w: number, h: number) => M.quad(m, c, [x + w / 2, y, z], [-w, 0, 0], [0, h, 0]);

function guitar(B: Brush, k: number) {
  const body = [0xb8743a, 0x8a2a22, 0xc89a5a, 0x2a3a5a][k % 4];
  B.rod('metal', BLACK, [-0.18, 0, -0.12], [0, 0.55, 0.12], 0.02);
  B.rod('metal', BLACK, [0.18, 0, -0.12], [0, 0.55, 0.12], 0.02);
  B.rod('metal', BLACK, [0, 0, 0.2], [0, 0.55, 0.12], 0.02);
  B.rod('metal', BLACK, [-0.14, 0.1, -0.1], [0.14, 0.1, -0.1], 0.025);
  B.ball('gloss', body, 0, 0.28, -0.02, 0.19, 0.17, 0.055);
  B.ball('gloss', body, 0, 0.5, -0.02, 0.145, 0.13, 0.055);
  B.tube('paint', 0x1a1210, [0, 0.45, -0.07], [0, 0.45, -0.078], 0.05, 0.05, 10);
  B.box('wood', 0x3a2418, 0, 0.27, -0.078, 0.14, 0.025, 0.012);
  B.box('wood', 0x4a2e1e, 0, 0.5, -0.07, 0.05, 0.42, 0.025);
  B.box('wood', 0x3a2418, 0, 0.9, -0.065, 0.08, 0.15, 0.025);
  for (const x of [-0.012, 0.012]) front(B.M, 'paint', 0xc8c0b0, x, 0.29, -0.086, 0.004, 0.62);
}

function keys(B: Brush, y: number, w: number, z: number, d: number) {
  B.box('paint', 0xf0eee8, 0, y, z, w, 0.015, d);
  const n = B.st.low ? 14 : 28, s = w / n;
  for (let i = 0; i < n; i++) if (i % 7 !== 2 && i % 7 !== 6) B.box('paint', 0x18181a, -w / 2 + (i + 1) * s, y + 0.015, z + d * 0.18, s * 0.55, 0.012, d * 0.62);
}

export function drawProps(st: Stage, items: Item[]) { for (const i of items) if (propOf(i)) drawProp(st, i); }

export function drawProp(st: Stage, it: Item) {
  const p = propOf(it);
  if (!p) return;
  const { w, h, d } = it, k = Math.abs(it.tint), M = st.M, B = new Brush(st, k * 7 + 3);
  M.place(it.x, it.y, it.z, it.yaw);
  switch (p) {
    case 'drums': {
      const shell = [0x7a1e24, 0x1e3a6a, 0x8a5a2a][k % 3];
      const shellOf = (o: [number, number, number], ax: [number, number, number], r: number, len: number, c = shell) => {
        B.lathe('gloss', c, o, ax, [[r, 0], [r, len]], 16);
        B.lathe('paint', 0xe6dcc4, o, ax, [[0, 0.004], [r, 0.004]], 16);
        B.lathe('paint', 0xe6dcc4, o, ax, [[r, len - 0.004], [0, len - 0.004]], 16);
        for (const q of [0, len - 0.025]) B.lathe('metal', STEEL, [o[0] + ax[0] * q, o[1] + ax[1] * q, o[2] + ax[2] * q], ax, [[r + 0.008, 0], [r + 0.008, 0.025]], 16);
      };
      const tripod = (x: number, z: number, top: number) => {
        B.rod('metal', STEEL, [x, 0.1, z], [x, top, z], 0.022);
        for (let i = 0; i < 3; i++) B.rod('metal', STEEL, [x, 0.25, z], [x + Math.cos(i * 2.1) * 0.2, 0, z + Math.sin(i * 2.1) * 0.2], 0.018);
      };
      shellOf([0, 0.29, -0.4], [0, 0, 1], 0.28, 0.42);
      for (const x of [-0.16, 0.16]) { shellOf([x, 0.66, -0.2], [0, 1, 0], 0.14, 0.18); B.rod('metal', STEEL, [0, 0.55, -0.2], [x, 0.68, -0.2], 0.02); }
      shellOf([-0.42, 0.58, 0.15], [0, 1, 0], 0.18, 0.14, 0xb0b4ba); tripod(-0.42, 0.15, 0.58);
      shellOf([0.45, 0.25, 0.15], [0, 1, 0], 0.2, 0.36);
      for (let i = 0; i < 3; i++) B.rod('metal', STEEL, [0.45 + Math.cos(i * 2.1) * 0.21, 0.4, 0.15 + Math.sin(i * 2.1) * 0.21], [0.45 + Math.cos(i * 2.1) * 0.25, 0, 0.15 + Math.sin(i * 2.1) * 0.25], 0.018);
      for (const [x, z, y, r] of [[-0.62, -0.3, 1.2, 0.24], [0.62, -0.3, 1.05, 0.27], [-0.7, 0.2, 0.9, 0.18]]) { tripod(x, z, y); B.cyl('metal', 0xc8a050, x, y, z, r, 0.03, 0.04); }
      tripod(0, 0.5, 0.45); B.cyl('fabric', BLACK, 0, 0.45, 0.5, 0.18, 0.08);
      return;
    }
    case 'lockers': {
      const wood = k % 2 ? MAPLE : 0x9a7048, t = 0.03;
      B.box('wood', shade(wood, 0.7), 0, 0, d / 2 - 0.01, w, h, 0.02);
      B.box('wood', wood, 0, 0, 0, w, 0.08, d);
      B.box('wood', wood, 0, h - t, 0, w, t, d);
      const cols = Math.max(3, Math.round(w / 0.6)), cw = w / cols;
      for (let i = 0; i <= cols; i++) B.box('wood', wood, -w / 2 + t / 2 + (i * (w - t)) / cols, 0.08, 0, t, h - 0.08 - t, d);
      for (let i = 0; i < cols; i++) {
        const x = -w / 2 + (i + 0.5) * cw, rows = (i + k) % 3 === 0 ? 2 : (i + k) % 3 === 1 ? 3 : 4, rh = (h - 0.11) / rows;
        for (let j = 0; j < rows; j++) {
          const y = 0.08 + j * rh;
          if (j) B.box('wood', wood, x, y - t, 0, cw - t, t, d - 0.02);
          if ((i * 5 + j * 3 + k) % 5 === 4) continue;
          const c = [BLACK, 0x3a2a22, 0x2c3444, 0x5a3a26, BLACK][(i + j * 2 + k) % 5];
          if (rows === 2) { B.box('gloss', c, x, y, 0, cw * 0.62, rh * 0.85, d * 0.7); front(M, 'paint', 0xc8a050, x, y + rh * 0.5, -d * 0.35 - 0.004, 0.08, 0.03); }
          else { B.box('gloss', c, x, y, 0, cw * 0.78, Math.min(rh * 0.6, 0.3), d * 0.75); front(M, 'paint', 0xc8c8c8, x, y + 0.1, -d * 0.375 - 0.004, 0.12, 0.025); }
        }
      }
      return;
    }
    case 'scores': {
      B.box('wood', shade(WALNUT, 0.8), 0, 0, d / 2 - 0.01, w, h, 0.02);
      for (const s of [-1, 1]) B.box('wood', WALNUT, s * (w / 2 - 0.015), 0, 0, 0.03, h, d);
      const rows = 5, rh = (h - 0.1) / rows;
      for (let j = 0; j <= rows; j++) B.box('wood', WALNUT, 0, 0.06 + j * rh, 0, w, 0.03, d);
      for (let j = 0; j < rows; j++) for (let i = 0; i < 3; i++) {
        const x = (i - 1) * (w / 3.2), y = 0.09 + j * rh, n = 2 + ((i + j + k) % 3);
        for (let q = 0; q < n; q++) B.box('paint', [PAPER, 0x8a3a34, 0x3a4a6a, 0xd8c8a0, 0x4a6a50][(i * 2 + j + q + k) % 5], x, y + q * 0.05, -0.02, 0.3, 0.048, 0.26);
      }
      return;
    }
    case 'keyboard':
      for (const x of [-0.4, 0.4]) { B.rod('metal', BLACK, [x, 0, -0.2], [x, 0.78, 0.18], 0.03); B.rod('metal', BLACK, [x, 0, 0.2], [x, 0.78, -0.18], 0.03); }
      B.box('gloss', k % 2 ? 0x8a2424 : 0x2a2b2f, 0, 0.78, 0, w, 0.08, 0.36);
      keys(B, 0.86, w - 0.16, -0.08, 0.16);
      B.box('paint', 0x1a1a1c, 0, 0.86, 0.14, 0.5, 0.2, 0.015);
      front(M, 'glow', 0x5a9ad0, 0.3, 0.8, -0.183, 0.12, 0.03);
      return;
    case 'amp':
      M.soft('fabric', 0x26262a, 0, 0.02, 0, w, h - 0.02, d, 0.03);
      front(M, 'fabric', k % 2 ? 0x8a7a5a : 0x4a4a4e, 0, 0.07, -d / 2 - 0.004, w - 0.1, h - 0.22);
      front(M, 'paint', 0xb8a878, 0, h - 0.12, -d / 2 - 0.004, w - 0.1, 0.07);
      for (let i = 0; i < 5; i++) front(M, 'paint', BLACK, -0.2 + i * 0.1, h - 0.1, -d / 2 - 0.008, 0.03, 0.03);
      B.box('paint', 0x141416, 0, h, 0, 0.25, 0.025, 0.04);
      return;
    case 'guitar': return guitar(B, k);
    case 'bass':
      B.rod('metal', STEEL, [0, 0, 0], [0, 0.2, 0], 0.015);
      B.ball('gloss', 0x7a3e1e, 0, 0.5, 0, 0.32, 0.32, 0.12);
      B.ball('gloss', 0x7a3e1e, 0, 0.98, 0, 0.25, 0.27, 0.11);
      B.ball('gloss', 0x6e381a, 0, 0.75, 0, 0.19, 0.2, 0.1);
      B.box('wood', 0x5a2e18, 0, 1.15, 0, 0.07, 0.65, 0.06);
      B.box('gloss', 0x1c1816, 0, 0.85, -0.12, 0.07, 0.85, 0.02);
      B.box('wood', 0xd8c098, 0, 0.6, -0.13, 0.14, 0.02, 0.06);
      B.box('gloss', 0x1c1816, 0, 0.3, -0.125, 0.08, 0.22, 0.02);
      B.ball('wood', 0x5a2e18, 0, 1.84, 0, 0.06);
      return;
    case 'monitor':
      B.box('metal', BLACK, 0, 0, 0, 0.34, 0.02, 0.34);
      B.box('metal', BLACK, 0, 0.02, 0, 0.06, 1.08, 0.06);
      B.box('metal', BLACK, 0, 1.1, 0, 0.26, 0.02, 0.28);
      B.box('paint', 0x2c2d31, 0, 1.12, 0, 0.24, 0.36, 0.28);
      B.tube('paint', 0xd8c890, [0, 1.24, -0.14], [0, 1.24, -0.15], 0.085, 0.085, 12);
      B.tube('paint', BLACK, [0, 1.24, -0.15], [0, 1.24, -0.158], 0.03, 0.03, 8);
      B.tube('paint', 0x55585e, [0, 1.4, -0.14], [0, 1.4, -0.15], 0.035, 0.035, 8);
      return;
    case 'rack': {
      B.box('wood', WALNUT, 0, 0, 0, w, h, d);
      front(M, 'paint', 0x141416, 0, 0.08, -d / 2 - 0.004, w - 0.1, h - 0.16);
      for (let i = 0; i < 8; i++) {
        const y = 0.12 + i * ((h - 0.24) / 8);
        front(M, 'paint', [0x3a3c42, 0x8a8e94, 0x2a4a7a, 0x3a3c42][(i + k) % 4], 0, y, -d / 2 - 0.008, w - 0.14, 0.08);
        front(M, 'glow', i % 2 ? 0x60c070 : 0xe0a040, 0.12, y + 0.03, -d / 2 - 0.012, 0.08, 0.02);
        for (let q = 0; q < 3; q++) front(M, 'paint', 0xd0d0d0, -0.16 + q * 0.07, y + 0.025, -d / 2 - 0.012, 0.03, 0.03);
      }
      return;
    }
    case 'mics': {
      const n = w > 1.4 ? 2 : 1;
      for (const s of [-1, 1]) for (let i = 0; i < n; i++) {
        const x = ((i + 0.5) / n - 0.5) * (w - 0.2), z0 = s * (d / 2 - 0.3), z1 = s * (d / 2 - 0.12);
        B.cyl('metal', BLACK, x + 0.15, 0, z0, 0.07, 0.02);
        B.rod('metal', BLACK, [x + 0.15, 0.02, z0], [x + 0.12, 0.36, z0], 0.018);
        B.rod('metal', BLACK, [x + 0.12, 0.36, z0], [x, 0.34, z1 - s * 0.06], 0.018);
        B.tube('paint', 0x1e1e22, [x, 0.34, z1 - s * 0.12], [x, 0.32, z1 + s * 0.06], 0.035, 0.035, 8);
        B.lie(B.pic({ k: 'score', i: (i + k + (s > 0 ? 1 : 0)) % 4 }), x - 0.22, 0.006, s * (d / 2 - 0.2), 0.21, 0.28, s > 0 ? Math.PI : 0);
      }
      B.box('paint', 0x2a2b2f, 0, 0, 0, 0.4, 0.05, 0.28);
      for (let i = 0; i < 6; i++) B.box('glow', i % 3 ? 0x50b0e0 : 0xe08040, -0.15 + i * 0.06, 0.05, 0, 0.03, 0.008, 0.03);
      return;
    }
    case 'stool':
      B.cyl('wood', MAPLE, 0, h - 0.04, 0, 0.18, 0.04);
      for (let i = 0; i < 4; i++) {
        const a = i * 1.5708 + 0.78, c = Math.cos(a), s = Math.sin(a);
        B.rod('wood', shade(MAPLE, 0.85), [c * 0.2, 0, s * 0.2], [c * 0.11, h - 0.04, s * 0.11], 0.035);
        const b = a + 1.5708;
        B.rod('wood', shade(MAPLE, 0.85), [c * 0.17, 0.22, s * 0.17], [Math.cos(b) * 0.17, 0.22, Math.sin(b) * 0.17], 0.025);
      }
      return;
    default: { const never: never = p; return never; }
  }
}
