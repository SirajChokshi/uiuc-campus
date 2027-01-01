import type { Item } from '../furnish.ts';
import type { Stage } from '../looks/stage.ts';
import { shade, type Mesher } from '../mesher.ts';
import { Brush } from './tpl-f-shapes.ts';
import { drawSign } from './tpl-leisure-tpl-signs.ts';

export const GEAR = {
  cues: [0.7, 1.6, 0.1, 0],
  shelf: [1.2, 1.6, 0.38, 1],
  media: [1.6, 0.55, 0.42, 1],
  board: [0.7, 0.05, 0.7, 0],
  screen: [1.6, 0.9, 0.06, 0],
  bells: [1.4, 0.8, 0.45, 1],
  mats: [0.9, 0.9, 0.5, 1],
  runner: [0.9, 0.01, 3, 0],
  console: [1.0, 0.8, 0.3, 1],
  hooks: [0.9, 0.9, 0.15, 0],
} satisfies Record<string, [number, number, number, number]>;
export type Gear = keyof typeof GEAR;

const TAG = 'play2:';
export const gearSrc = (g: Gear) => TAG + g;
export const gearOf = (it: Item) => (!it.model && it.src?.startsWith(TAG) ? (it.src.slice(TAG.length) as Gear) : undefined);

const BOXES = [0xa83a30, 0x2e5a8a, 0xd0a030, 0x3e7a50, 0x6a4a80, 0xd06a30, 0x2a2c30, 0x4a8a9a];
const WOOD = 0x7a5436, IRON = 0x2a2c30;
const front = (M: Mesher, m: 'paint' | 'metal' | 'fabric' | 'glow', c: number, x: number, y: number, z: number, w: number, h: number, k = 1, k2 = k) => M.quad(m, c, [x + w / 2, y, z], [-w, 0, 0], [0, h, 0], undefined, k, k2);
const flat = (M: Mesher, m: 'paint' | 'fabric', c: number, x: number, y: number, z: number, w: number, d: number) => M.quad(m, c, [x - w / 2, y, z + d / 2], [w, 0, 0], [0, 0, -d]);

export function drawAllGear(st: Stage, items: Item[]) { for (const i of items) if (gearOf(i)) drawGear(st, i); }

export function drawGear(st: Stage, it: Item) {
  const g = gearOf(it);
  if (!g) return;
  const { w, h, d } = it, k = Math.abs(it.tint), M = st.M, B = new Brush(st, k * 11 + 5);
  M.place(it.x, it.y, it.z, it.yaw);
  switch (g) {
    case 'cues':
      B.box('wood', 0x5a3a26, 0, 0, d / 2 - 0.01, w, h, 0.02);
      for (const y of [0.05, 1.15]) B.box('wood', 0x5a3a26, 0, y, -0.01, w, 0.06, 0.08);
      for (let i = 0; i < 6; i++) { const x = -w / 2 + 0.1 + (i * (w - 0.2)) / 5; B.cyl('wood', 0x3a2418, x, 0.11, -0.02, 0.016, 0.6, 0.013); B.cyl('wood', 0xd8b888, x, 0.71, -0.02, 0.013, 0.85, 0.007); }
      return;
    case 'shelf': {
      B.box('wood', shade(WOOD, 0.75), 0, 0, d / 2 - 0.01, w, h, 0.02);
      for (const s of [-1, 1]) B.box('wood', WOOD, s * (w / 2 - 0.015), 0, 0, 0.03, h, d);
      for (let j = 0; j <= 4; j++) B.box('wood', WOOD, 0, j === 4 ? h - 0.03 : 0.05 + j * 0.38, 0, w, 0.03, d);
      for (let j = 0; j < 4; j++) for (let i = 0; i < 3; i++) {
        let y = 0.08 + j * 0.38;
        for (let q = 0; q < 2 + ((i + j + k) % 3); q++) {
          const t = 0.06 + ((i + q + j) % 2) * 0.02, bw = 0.28 + ((q + i) % 3) * 0.03, x = (i - 1) * 0.37;
          B.box('paint', BOXES[(i * 3 + j + q * 5 + k) % 8], x, y, -0.02, bw, t, 0.27);
          front(M, 'paint', 0xeee6d4, x, y + t * 0.35, -0.158, bw * 0.5, t * 0.3);
          y += t;
        }
      }
      return;
    }
    case 'media':
      B.box('wood', 0x5e4230, 0, 0.1, 0, w, h - 0.1, d);
      for (const a of [-1, 1]) for (const b of [-1, 1]) B.box('metal', IRON, a * (w / 2 - 0.1), 0, b * (d / 2 - 0.08), 0.04, 0.1, 0.04);
      for (const s of [-1, 1]) front(M, 'paint', 0x6e5038, s * w * 0.33, 0.14, -d / 2 - 0.004, w * 0.28, h - 0.18);
      front(M, 'paint', 0x1e1a18, 0, 0.14, -d / 2 - 0.004, w * 0.32, h - 0.18);
      B.box('gloss', 0x18181a, 0.3, h, 0, 0.32, 0.07, 0.26);
      front(M, 'glow', 0x60a0e0, 0.3, h + 0.03, -0.134, 0.06, 0.01);
      B.box('paint', 0x202024, -0.25, h, -0.05, 0.7, 0.07, 0.09);
      return;
    case 'board': {
      B.box('paint', [0xe8dcc0, 0x3a6a8a, 0xd8c8a0][k % 3], 0, 0, 0, 0.5, 0.012, 0.5);
      for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) if ((i + j) % 2 || k % 3 === 0) flat(M, 'paint', k % 3 === 0 ? BOXES[(i * 2 + j) % 8] : 0x2a2624, -0.2 + i * 0.08, 0.014, -0.2 + j * 0.08, 0.07, 0.07);
      for (let i = 0; i < 6; i++) B.cyl('gloss', BOXES[i % 4], -0.16 + ((i * 3 + k) % 5) * 0.08, 0.014, -0.16 + ((i * 2 + k) % 5) * 0.08, 0.015, 0.04, 0.008);
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) flat(M, 'paint', 0xf4f0e6, -0.1 + i * 0.08, 0.004, s * 0.33, 0.06, 0.09);
      return;
    }
    case 'screen': return drawSign(st, w, h, d, k);
    case 'bells':
      for (const s of [-1, 1]) B.box('metal', IRON, s * (w / 2 - 0.03), 0, 0, 0.05, h, d);
      for (const y of [0.12, 0.5]) {
        B.box('metal', IRON, 0, y, 0, w, 0.04, d);
        for (let i = 0; i < 5; i++) {
          const x = -w / 2 + 0.18 + i * ((w - 0.36) / 4), r = 0.08 + i * 0.008;
          B.ball('paint', [0x2a2c30, 0x2a2c30, 0x8a3a30, 0x2e4a7a][(i + k + (y > 0.3 ? 1 : 0)) % 4], x, y + 0.04 + r, 0, r, r * 0.95, r);
          B.rod('metal', IRON, [x - 0.05, y + 0.04 + r * 1.7, 0], [x - 0.05, y + 0.12 + r * 1.9, 0], 0.025);
          B.rod('metal', IRON, [x + 0.05, y + 0.04 + r * 1.7, 0], [x + 0.05, y + 0.12 + r * 1.9, 0], 0.025);
          B.rod('metal', IRON, [x - 0.06, y + 0.12 + r * 1.9, 0], [x + 0.06, y + 0.12 + r * 1.9, 0], 0.025);
        }
      }
      return;
    case 'mats':
      for (const a of [-1, 1]) for (const b of [-1, 1]) B.box('metal', IRON, a * (w / 2), 0, b * (d / 2), 0.025, 0.6, 0.025);
      for (const y of [0.05, 0.3, 0.58]) { for (const b of [-1, 1]) B.box('metal', IRON, 0, y, b * (d / 2), w, 0.02, 0.02); for (const a of [-1, 1]) B.box('metal', IRON, a * (w / 2), y, 0, 0.02, 0.02, d); }
      for (let i = 0; i < 5; i++) for (let j = 0; j < 2; j++) B.cyl('fabric', [0x4a6a8a, 0x7a5a8a, 0x4a7a6a, 0x3a3c40][(i + j * 2 + k) % 4], -0.32 + i * 0.16, 0.05, j ? 0.1 : -0.1, 0.07, 0.65 + ((i + j) % 2) * 0.15);
      return;
    case 'runner': {
      const [a, b] = [[0x6e4a40, 0x9a8470], [0x4a5260, 0x84888c], [0x5e5a4c, 0x948c78]][k % 3];
      flat(M, 'fabric', a, 0, 0.008, 0, w, d);
      flat(M, 'fabric', b, 0, 0.01, 0, w - 0.14, d - 0.14);
      flat(M, 'fabric', a, 0, 0.012, 0, w - 0.2, d - 0.2);
      flat(M, 'fabric', shade(a, 1.15), 0, 0.014, 0, w - 0.4, d - 0.4);
      return;
    }
    case 'console':
      B.box('wood', WOOD, 0, h - 0.04, 0, w, 0.04, d);
      B.legs('wood', shade(WOOD, 0.85), w, d, h - 0.04, 0.04);
      B.box('wood', WOOD, 0, 0.18, 0, w - 0.06, 0.03, d - 0.06);
      B.cyl('gloss', 0x4e6e78, -0.25, h, 0, 0.06, 0.2, 0.04);
      B.cyl('wood', 0xb08a5a, 0.2, h, 0, 0.08, 0.05, 0.12);
      return;
    case 'hooks':
      B.box('wood', WOOD, 0, h - 0.12, d / 2 - 0.015, w, 0.12, 0.03);
      for (let i = 0; i < 4; i++) {
        const x = -w / 2 + 0.12 + (i * (w - 0.24)) / 3;
        B.rod('metal', IRON, [x, h - 0.07, d / 2 - 0.03], [x, h - 0.03, -0.02], 0.02);
        if ((i + k) % 2 === 0) M.soft('fabric', [0x3a4a5a, 0x8a6a4a, 0x5a6a4a, 0x7a3a34][(i + k) % 4], x, 0.1 + (i % 2) * 0.1, 0, 0.3, h - 0.2, 0.12, 0.05);
      }
      return;
    default: { const never: never = g; return never; }
  }
}
