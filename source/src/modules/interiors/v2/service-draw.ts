import type { Item } from '../furnish.ts';
import type { Stage } from '../looks/stage.ts';
import type { Mesher } from '../mesher.ts';
import type { Kit } from './service-stock.ts';

export const REACH_IN = 'reach_in_refrigerator', CANOPY = 'exhaust_hood';
const WALK_IN = 'walk_in_cooler', FRYER = 'deep_fryer', SPLASH = 'backsplash', SCREEN = 'urinal_screen';
const STEEL = 0xb9bdc0, BRIGHT = 0xd0d3d5, DARK = 0x3a3d40, SEAM = 0x24272a;

const made = (name: string, src: string, w: number, h: number, d: number, o: Partial<Kit> = {}): Kit => ({ name, kind: 'custom', src, w, h, d, y: 0, solid: true, front: 1, side: 0, n: 1, ...o });
export const reachIn = made('reachIn', REACH_IN, 1.36, 2.05, 0.84, { n: 2 });
export const reachIn1 = made('reachIn', REACH_IN, 0.72, 2.05, 0.82);
export const walkIn = made('walkIn', WALK_IN, 2.6, 2.5, 2.2, { front: 1.2, n: 4 });
export const fryer = made('fryer', FRYER, 0.42, 1.15, 0.8, { front: 1.1 });
export const splash = (w: number) => made('splash', SPLASH, w, 0.48, 0.012, { y: 0.92, solid: false, front: 0 });
export const screen = made('screen', SCREEN, 0.03, 1.1, 0.45, { y: 0.35, solid: false, front: 0 });
export const canopy = (w: number) => made('canopy', CANOPY, w, 0.5, 1.1, { y: 2.05, solid: false, front: 0 });

function fridge(M: Mesher, { w, h, d }: Item) {
  const f = -d / 2 + 0.07, body = d - 0.07, doors = w > 1 ? 2 : 1, dw = (w - 0.04) / doors;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) M.cyl('metal', DARK, sx * (w / 2 - 0.08), 0, 0.035 + sz * (body / 2 - 0.08), 0.03, 0.14, 0.03, 8);
  M.box('metal', STEEL, 0, 0.14, 0.05, w, h - 0.14, body - 0.03);
  M.box('paint', SEAM, 0, 0.18, f + 0.035, w - 0.03, 1.56, 0.01);
  for (let i = 0; i < doors; i++) {
    const x = -w / 2 + 0.02 + dw * (i + 0.5), hx = x + (doors === 2 && i === 0 ? 1 : -1) * (dw / 2 - 0.07);
    for (const [y0, hh] of [[0.2, 0.75], [0.97, 0.75]]) {
      M.box('metal', BRIGHT, x, y0, f + 0.02, dw - 0.02, hh, 0.03);
      M.box('metal', 0x8c9094, hx, y0 + 0.2, f - 0.04, 0.025, 0.36, 0.025);
      for (const y of [0.22, 0.52]) M.box('metal', 0x8c9094, hx, y0 + y, f - 0.015, 0.02, 0.02, 0.05);
    }
  }
  M.box('metal', STEEL, 0, 1.76, f + 0.02, w - 0.02, h - 1.77, 0.03);
  for (let i = 0; i < 5; i++) M.box('paint', DARK, -0.08, 1.81 + i * 0.04, f + 0.002, w * 0.55, 0.018, 0.01);
  M.box('paint', SEAM, w / 2 - 0.13, 1.86, f + 0.002, 0.12, 0.08, 0.012);
  M.box('glow', 0x7fd0ff, w / 2 - 0.13, 1.885, f - 0.005, 0.07, 0.03, 0.005);
}

function hood(M: Mesher, { w, h, d }: Item, above: number) {
  const f = -d / 2;
  M.box('metal', STEEL, 0, 0, f + 0.02, w, h, 0.04);
  M.box('metal', STEEL, 0, h - 0.04, 0, w, 0.04, d);
  for (const s of [-1, 1]) M.box('metal', STEEL, s * (w / 2 - 0.02), 0, 0, 0.04, h, d);
  M.box('metal', BRIGHT, 0, 0.02, f - 0.005, w, 0.05, 0.012);
  M.box('metal', 0x6f7377, 0, h - 0.1, d * 0.15, w - 0.1, 0.06, d * 0.55);
  const n = Math.max(1, Math.round(w / 0.9));
  for (let i = 0; i < n; i++) M.box('glow', 0xfff0d8, ((i + 0.5) / n - 0.5) * w, h - 0.07, f + 0.22, 0.3, 0.03, 0.14);
  if (above > 0.05) M.box('metal', 0xa4a8ab, 0, h, d * 0.2, Math.min(0.6, w * 0.5), above, 0.45, 'tb');
  M.box('metal', 0xaeb2b5, 0, -1.1, d / 2 - 0.01, w, 1.1 + h, 0.02);
}

function cooler(M: Mesher, { w, h, d }: Item) {
  const f = -d / 2 + 0.08, x = -0.3;
  M.box('paint', 0xd9dbd8, 0, 0, 0.04, w, h, d - 0.08, 'b');
  for (let i = 1; i < 3; i++) M.box('paint', 0xb4b7b5, -w / 2 + (w * i) / 3, 0, f - 0.003, 0.012, h, 0.006);
  M.box('metal', STEEL, 0, 0, f - 0.004, w, 0.3, 0.008);
  M.box('paint', SEAM, x, 0, f - 0.01, 1.02, 2.06, 0.012);
  M.box('paint', 0xe4e6e3, x, 0.02, f - 0.025, 0.94, 2, 0.03);
  M.box('metal', BRIGHT, x, 0.04, f - 0.043, 0.9, 0.5, 0.008);
  for (const y of [0.4, 1.5]) M.box('metal', 0x8c9094, x - 0.47, y, f - 0.05, 0.16, 0.08, 0.03);
  M.box('metal', 0x8c9094, x + 0.42, 1.05, f - 0.06, 0.22, 0.06, 0.04);
  M.box('paint', SEAM, 0.75, 1.5, f - 0.01, 0.2, 0.14, 0.02);
  M.box('glow', 0xff8a70, 0.75, 1.55, f - 0.022, 0.12, 0.04, 0.005);
}

function deepFryer(M: Mesher, { w, h, d }: Item) {
  const f = -d / 2 + 0.03;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) M.box('metal', DARK, sx * (w / 2 - 0.05), 0, 0.015 + sz * (d / 2 - 0.08), 0.04, 0.15, 0.04);
  M.box('metal', STEEL, 0, 0.15, 0.015, w, 0.75, d - 0.03);
  M.box('paint', SEAM, 0, 0.2, f - 0.002, w - 0.06, 0.55, 0.006);
  M.box('metal', BRIGHT, 0, 0.21, f - 0.01, w - 0.08, 0.53, 0.012);
  M.box('metal', 0x8c9094, 0, 0.68, f - 0.025, 0.2, 0.025, 0.02);
  M.box('gloss', 0x6a4a1c, 0, 0.9, -0.05, w - 0.08, 0.01, d - 0.3);
  M.box('metal', STEEL, 0, 0.9, d / 2 - 0.08, w, h - 0.9, 0.16);
  for (const s of [-1, 1]) {
    M.box('metal', 0x77797c, s * 0.09, 0.91, -0.05, 0.15, 0.08, 0.34);
    M.box('paint', 0xa8322a, s * 0.09, 0.97, -0.3, 0.03, 0.03, 0.16);
  }
}

function tiles(M: Mesher, { w, h, d }: Item) {
  M.box('paint', 0xc9c5bc, 0, 0, 0, w, h, d, 'tb');
  const rows = 4, th = h / rows, n = Math.max(1, Math.round(w / 0.24)), tw = w / n;
  for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) {
    const x1 = -w / 2 + (i + 1) * tw - 0.005;
    M.quad('gloss', (i + j) % 3 ? 0xeeece6 : 0xe6e3dc, [x1, j * th + 0.005, -d / 2 - 0.002], [-(tw - 0.01), 0, 0], [0, th - 0.01, 0]);
  }
}

function divider(M: Mesher, { w, h, d }: Item) {
  M.box('paint', 0x7d858c, 0, 0, 0, w, h, d);
  for (const y of [0.15, h - 0.2]) M.box('metal', BRIGHT, 0, y, d / 2 - 0.02, w + 0.03, 0.06, 0.04);
}

const DRAW: Record<string, (M: Mesher, it: Item, above: number) => void> = { [REACH_IN]: fridge, [CANOPY]: hood, [WALK_IN]: cooler, [FRYER]: deepFryer, [SPLASH]: tiles, [SCREEN]: divider };

export function drawService(stage: Stage) {
  const { M, plan } = stage;
  for (const it of plan.items) {
    if (it.kind !== 'custom' || it.model || !it.src || !Object.hasOwn(DRAW, it.src)) continue;
    DRAW[it.src](M.place(it.x, it.y, it.z, it.yaw), it, plan.rooms[it.room].h - it.y - it.h);
  }
}
