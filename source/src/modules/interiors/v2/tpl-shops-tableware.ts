import type { Item } from '../furnish.ts';
import { shade, type Mat, type Mesher } from '../mesher.ts';
import { bottle, turn } from './tpl-shops-goods.ts';

export type Meal = 'fine' | 'plain' | 'bowls' | 'sushi' | 'curry' | 'tacos' | 'mezze' | 'salad';
type Dish = Item & { fix?: string };

const CHINA = 0xf2f0ea, STEEL = 0xb8bcc0, OAK = 0x8a6444, WALNUT = 0x5a3c2a, CRUST = 0xc08440;
const FOOD: Record<Meal, number[]> = {
  fine: [0x6a3a24, 0x5a8a3a, 0xd8b060], plain: [0x9a5a30, 0xe0b850, 0x6a9a40], bowls: [0xe8d8a0, 0x7a4a28, 0x5a9a40], sushi: [0xe88a60, 0xb83a3a, 0x8ab060],
  curry: [0xd07a20, 0xa83a20, 0x6a8a30], tacos: [0xe0b860, 0xc83a2a, 0x7aa040], mezze: [0xd8c090, 0x8a5a30, 0xc84a3a], salad: [0x5a9a40, 0xd04a30, 0xe8c050],
};

export const SIDEBOARD = { bread: ['shelf', [1.6, 1.9, 0.5]], waiter: ['cabinet', [1.3, 0.95, 0.5]], screen: ['partition', [1.8, 1.6, 0.12]] } as const;
export type Sideboard = keyof typeof SIDEBOARD;

export function sideboard(what: Sideboard, room: number): Dish {
  const [kind, [w, h, d]] = SIDEBOARD[what];
  return { kind, src: kind, x: 0, z: 0, y: 0, yaw: 0, w, h, d, solid: true, tint: 0, room, fix: `dine:${what}` };
}

export function laid(meal: Meal, host: Item, y: number, seats: number, tint: number): Dish {
  return { kind: 'table', src: 'table', x: 0, z: 0, y, yaw: 0, w: host.w, h: 0.2, d: host.d, solid: false, tint, room: host.room, fix: `dine:${meal}:${seats}` };
}
export const isLaid = (it: Dish) => !!it.fix?.startsWith('dine:');

const disc = (M: Mesher, m: Mat, c: number, x: number, y: number, z: number, r: number, h: number, r1 = r, n = 12) => turn(M, m, c, x, y, z, [[r, 0], [r1, h], [0, h]], n);

function place(M: Mesher, meal: Meal, x: number, z: number, k: number, fine: boolean, state: number) {
  const F = FOOD[meal], a = F[k % 3], b = F[(k + 1) % 3], n = fine ? 14 : 6, fed = fine && state === 1;
  if (state !== 2) switch (meal) {
    case 'bowls': case 'curry': case 'salad':
      if (meal === 'curry') { disc(M, 'metal', 0xc8a860, x, 0, z, 0.12, 0.012, 0.14, n); if (fed) disc(M, 'paint', 0xf0e6c8, x - 0.04, 0.012, z, 0.06, 0.015, 0.05, 8); }
      turn(M, 'gloss', meal === 'curry' ? 0xb87a40 : CHINA, meal === 'curry' ? x + 0.05 : x, meal === 'curry' ? 0.012 : 0, z, meal === 'curry' ? [[0.03, 0], [0.055, 0.04], [0.05, 0.04]] : [[0.045, 0], [0.08, 0.03], [0.1, 0.075], [0.092, 0.075]], n);
      if (meal === 'curry') { if (fed) turn(M, 'paint', a, x + 0.05, 0.045, z, [[0.05, 0], [0, 0.005]], 8); }
      else if (!fed) turn(M, 'gloss', shade(CHINA, 0.85), x, 0.02, z, [[0.06, 0], [0, 0]], n);
      else {
        turn(M, meal === 'salad' ? 'paint' : 'gloss', meal === 'salad' ? F[0] : shade(a, 0.8), x, 0.06, z, [[0.09, 0], [0, 0]], n);
        { M.ball('paint', b, x + 0.03, 0.065, z, 0.035, 0.015, 0.03, 6); M.ball('paint', F[2], x - 0.03, 0.065, z + 0.02, 0.03, 0.012, 0.025, 6); if (meal === 'bowls') M.box('wood', 0x3a2a20, x, 0.076, z - 0.02, 0.22, 0.008, 0.012); }
      }
      break;
    case 'sushi':
      M.box('wood', 0xc8a070, x, 0, z, 0.26, 0.025, 0.14);
      if (fed) for (let i = 0; i < 3 + (k % 2); i++) { M.box('paint', 0xf4f2ea, x - 0.09 + i * 0.06, 0.025, z, 0.04, 0.022, 0.06); M.box('gloss', F[(i + k) % 3], x - 0.09 + i * 0.06, 0.047, z, 0.045, 0.01, 0.07); }
      break;
    case 'fine': case 'plain': case 'tacos': case 'mezze':
      turn(M, 'gloss', CHINA, x, 0, z, [[0.08, 0], [0.13, 0.018], [0.09, 0.008], [0, 0.008]], n);
      if (fed) { M.ball('paint', a, x - 0.025, 0.02, z, 0.05, 0.025, 0.04, 8); M.ball('paint', b, x + 0.04, 0.018, z + 0.02, 0.035, 0.02, 0.035, 6); }
      break;
    default: { const never: never = meal; return never; }
  }
  if (!fine || (state === 0 && k % 3 === 0)) return;
  const gx = x + (k % 2 ? 0.15 : -0.15), gz = z + (k % 3 - 1) * 0.08;
  if (meal === 'fine') { turn(M, 'glass', 0xd8e4ea, gx, 0, gz, [[0.03, 0], [0.005, 0.01], [0.005, 0.08], [0.035, 0.12], [0.03, 0.18]], 8); disc(M, 'gloss', 0x5a1020, gx, 0.1, gz, 0.02, 0.03, 0.03, 8); }
  else if (meal === 'bowls' || meal === 'sushi') disc(M, 'gloss', 0x6a7a68, gx, 0, gz, 0.028, 0.07, 0.035, 8);
  else disc(M, 'gloss', meal === 'curry' ? 0xe8b040 : 0xc8dce8, gx, 0, gz, 0.03, 0.11, 0.037, 8);
}

function table(M: Mesher, meal: Meal, seats: number, w: number, d: number, t: number, fine: boolean) {
  const spots: [number, number][] = [];
  if (w > 1.25) {
    const per = Math.max(2, Math.min(3, Math.floor(w / 0.65)));
    for (let i = 0; i < per; i++) for (const s of [-1, 1]) spots.push([((i + 0.5) / per - 0.5) * w * 0.92, s * (d / 2 - 0.18)]);
  } else {
    const ox = Math.max(0.14, w / 2 - 0.17), oz = Math.max(0.14, d / 2 - 0.17);
    spots.push([ox, 0], [-ox, 0]);
    if (seats > 2) spots.push([0, oz], [0, -oz]);
  }
  const mix = (i: number) => { const v = Math.sin((i + 1) * 12.9898 + t * 78.233) * 43758.5453; return v - Math.floor(v); };
  const served = t % 3 !== 0;
  spots.forEach(([x, z], i) => {
    const q = mix(i), state = served ? (q < 0.7 ? 1 : q < 0.85 ? 0 : 2) : q < 0.8 ? 0 : 2;
    place(M, meal, x + (mix(i + 20) - 0.5) * 0.06, z + (mix(i + 40) - 0.5) * 0.06, i + t + Math.floor(q * 7), fine, state);
  });
  if (!fine || (meal !== 'fine' && (!served || t % 2))) return;
  if (meal === 'fine') {
    disc(M, 'metal', 0xb89248, 0, 0, 0, 0.04, 0.02, 0.02, 8);
    disc(M, 'paint', 0xf4ecd8, 0, 0.02, 0, 0.018, 0.14, 0.018, 8);
    M.ball('glow', 0xffc060, 0, 0.18, 0, 0.01, 0.02, 0.01, 6);
  } else if (meal === 'bowls') { disc(M, 'gloss', 0x3a2018, 0, 0, 0.04, 0.025, 0.1, 0.02, 8); disc(M, 'gloss', 0xc02818, 0, 0.1, 0.04, 0.015, 0.02, 0.015, 8); }
  else if (meal === 'curry' || meal === 'mezze') { disc(M, 'wood', 0xb08850, 0, 0, 0, 0.07, 0.04, 0.09, 10); M.ball('paint', 0xe0c088, 0, 0.045, 0, 0.08, 0.015, 0.08, 8); }
}

function loaf(M: Mesher, x: number, y: number, z: number, k: number, fine: boolean) {
  const c = shade(CRUST, 0.85 + (k % 3) * 0.12);
  if (!fine) { M.box('paint', c, x, y, z, 0.24, 0.1, 0.16, 'b'); return; }
  if (k % 3 === 0) M.ball('paint', c, x, y + 0.06, z, 0.11, 0.075, 0.11, 10);
  else if (k % 3 === 1) M.ball('paint', c, x, y + 0.06, z, 0.15, 0.07, 0.08, 10);
  else for (const o of [-0.05, 0.05]) M.ball('paint', c, x, y + 0.035, z + o, 0.17, 0.035, 0.035, 8);
}

export function drawTableware(M: Mesher, it: Dish, fine = true): boolean {
  if (!isLaid(it)) return false;
  const [, what, seats] = it.fix!.split(':'), { w, h, d, tint } = it;
  switch (what) {
    case 'bread':
      for (const s of [-1, 1]) M.box('wood', OAK, s * (w / 2 - 0.025), 0, 0, 0.05, h, d, 'b');
      M.box('wood', shade(OAK, 0.8), 0, 0, d / 2 - 0.015, w, h, 0.03, 'b');
      M.box('wood', OAK, 0, 0, 0, w, 0.5, d, 'b');
      for (let i = 0; i < 4; i++) {
        const y = 0.5 + i * 0.36;
        if (i) M.box('wood', OAK, 0, y - 0.03, 0, w - 0.1, 0.03, d - 0.04);
        for (let j = 0; j < 4; j++) loaf(M, ((j + 0.5) / 4 - 0.5) * (w - 0.15), y, -0.05, i + tint + (j >> 1), fine);
      }
      M.box('wood', OAK, 0, h - 0.04, 0, w, 0.04, d);
      return true;
    case 'waiter':
      M.box('wood', WALNUT, 0, 0, 0.02, w - 0.04, h - 0.04, d - 0.04, 'b');
      M.box('wood', shade(WALNUT, 1.2), 0, h - 0.04, 0, w, 0.04, d);
      for (const s of [-1, 1]) M.box('wood', shade(WALNUT, 1.25), s * w / 4, 0.12, -d / 2 + 0.035, w / 2 - 0.12, h - 0.3, 0.01);
      for (const s of [-1, 1]) M.box('metal', 0xb89248, s * 0.1, h - 0.35, -d / 2 + 0.025, 0.02, 0.1, 0.02);
      disc(M, 'gloss', CHINA, -w * 0.28, h, 0, 0.12, 0.12, 0.13);
      M.box('fabric', CHINA, 0.05, h, -0.05, 0.2, 0.06, 0.16, 'b');
      if (fine) for (let i = 0; i < 3; i++) disc(M, 'gloss', 0xc8dce8, w * 0.22 + (i % 2) * 0.1, h, (i >> 1) * 0.1 - 0.05, 0.03, 0.11, 0.037, 8);
      if (fine && tint % 2) bottle(M, 0x2a3a24, 0xeee8da, -0.1, h, 0.12, 0.3);
      return true;
    case 'screen':
      for (const s of [-1, 1]) M.box('wood', WALNUT, 0, s < 0 ? 0 : h - 0.05, 0, w, 0.05, d);
      for (let i = 0, n = Math.round(w / 0.12); i < n; i++) M.box('wood', OAK, ((i + 0.5) / n - 0.5) * w, 0.05, 0, 0.05, h - 0.1, d * 0.7);
      return true;
    default:
      table(M, what as Meal, Number(seats), w, d, tint, fine);
      return true;
  }
}
