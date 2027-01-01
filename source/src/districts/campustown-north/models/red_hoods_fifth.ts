import { M, mat, type Kit } from '../../../modules/landmarks/kit.ts';
import type { Model } from '../../../modules/landmarks/site.ts';
import { condensers, farGrid, frame, glassDoors, lite, SIDES } from './_shared.ts';

const grey = mat('plain', 0x84939f, { r: 0.7 });
const seam = mat('plain', 0x78858f, { r: 0.7 });
const charcoal = mat('plain', 0x51565c, { r: 0.7 });
const spandrel = mat('plain', 0x34465a, { r: 0.4, m: 0.2 });
const red = mat('plain', 0xd4143c, { r: 0.5 });
const accent = mat('plain', 0xa9b0a0, { r: 0.5, m: 0.1 });
const brick = mat('brick', 0x4d4748);
const cope = mat('plain', 0x585c61, { r: 0.5, m: 0.3 });
const canopy = mat('plain', 0x26282b, { r: 0.5, m: 0.3 });
const steelDoor = mat('plain', 0x6b6763, { r: 0.6 });
const deck = mat('concrete', 0xb4b7bb);

const FH = 3.2, H = FH * 7, END = 4;
const FLOORS = [1, 2, 3, 4, 5, 6].map((f) => f * FH + 0.75);
const EAST = [9.3, 14.3], SOUTH = [4.2, 9.2, 15.2];
const STRIP = 19.4, STAIR = 21.7, SHAFT = 24.5;

function redBlock(k: Kit, x0: number, y0: number, x1: number, y1: number) {
  if (k.hi) k.box(red, x0, y0, 0, x1, y1, 0.45, 'n');
  else k.panel(red, x0, y0, x1, y1, 0.12);
}

function unit(k: Kit, c: number, y: number, leg: 1 | -1, w = 2.1, h = 1.75) {
  lite(k, c, y, w, h, { cols: 1 });
  if (!k.mid) return;
  const wide = c - leg * w * 0.16, narrow = c + leg * w * 0.32;
  k.panel(spandrel, wide - w * 0.3, y + 0.06, wide + w * 0.3, y + h * 0.38, 0.06);
  k.panel(canopy, c + leg * w * 0.15 - 0.05, y, c + leg * w * 0.15 + 0.05, y + h, 0.07);
  if (k.hi) k.panel(canopy, narrow - w * 0.15, y + h * 0.55, narrow + w * 0.15, y + h * 0.55 + 0.08, 0.07);
}

function hood(k: Kit, x0: number, x1: number, y: number, leg: 1 | -1) {
  const t = 0.34, top = y + 2.25, l = leg < 0 ? x0 : x1 - t;
  redBlock(k, x0, top - 0.28, x1, top);
  redBlock(k, l, y - 0.15, l + t, top - 0.28);
}

export default {
  key: 'campustown_north_red_hoods',
  name: '412 East Healey Street',
  ids: ['osm:way/522707709'],
  match: /(?!)/,
  ref: [-460, -480.5, -429.6, -457.6],
  height: H,
  ownCollision: true,
  doors: [{ at: [-439.0, -457.6], main: true }],
  view: [1, 0.4],
  build(k, s) {
    for (const d of s.doors) d.done = true;
    const F = frame(k, -444.8, -469.02, 30.2, 22.55, 0.012);
    F.run(() => {
      k.solid(F.x0, -3, F.z0, F.x1, H, F.z1);
      k.box(cope, F.x0 - 0.08, H - 0.15, F.z0 - 0.08, F.x1 + 0.08, H + 0.15, F.z1 + 0.08, k.lo ? 'b' : '', deck);
      for (const side of SIDES) {
        const e = F.side(side), L = e.len;
        k.wall(brick, e, -3, FH);
        k.wall(grey, e, FH, H);
        k.on(e, () => {
          const z = k.lo ? 0.04 : 0.02;
          const column = (c: number, w: number, h: number, lift = 0) => {
            if (k.lo) { farGrid(k, c - w / 2, FH + 0.6, c + w / 2, H - 0.8, 1, 6); return; }
            for (const y of FLOORS) lite(k, c, y + lift, w, h, { cols: w > 1.2 ? 2 : 1 });
          };
          const street = (c: number, flip: boolean) => {
            if (k.lo) { k.panel(red, c - 1.5, FH + 0.6, c + 1.5, H - 0.3, 0.06); farGrid(k, c - 1.1, FH + 0.6, c + 1.1, H - 0.8, 1, 6, 0.12); return; }
            FLOORS.forEach((y, f) => {
              const leg = (f % 2 === 1) !== flip ? 1 : -1;
              unit(k, c, y, leg);
              hood(k, c - 1.45, c + 1.45, y, leg);
            });
          };
          const corner = (right: boolean) => {
            const leg = right ? -1 : 1, edge = right ? L : 0, c = edge - leg * 1.75;
            if (k.lo) { k.panel(red, c - 1.75, FH + 0.6, c + 1.75, H - 0.3, 0.06); farGrid(k, c - 1.1, FH + 0.6, c + 1.1, H - 0.8, 1, 6, 0.12); return; }
            for (const y of FLOORS) {
              unit(k, c, y, leg, 2.3);
              const over = k.hi ? 0.45 : 0;
              if (right) hood(k, c - 1.65, L + over, y, leg); else hood(k, -over, c + 1.65, y, leg);
            }
          };
          const small = (c: number) => { if (k.mid) for (const y of FLOORS) k.panel(accent, c - 0.4, y + 0.8, c + 0.4, y + 1.6, 0.04); };
          const base = (cs: number[], w = 1.7) => { if (k.mid) for (const c of cs) lite(k, c, 0.75, w, 1.9, { cols: 2 }); };
          if (k.hi && (side === 'E' || side === 'S')) for (const y of FLOORS) k.panel(seam, 0, y - 0.75, L, y - 0.71, 0.01);

          switch (side) {
            case 'E':
              corner(false);
              street(EAST[0], false); street(EAST[1], false); small(11.8);
              k.panel(charcoal, L - END, FH, L, H, z);
              column(L - END / 2, 2.3, 1.75);
              if (k.mid) { k.panel(steelDoor, 2.0, 0, 3.2, 2.4, 0.05); glassDoors(k, 10.0, 0, 1.2, 2.4); }
              base([5.2, 7.3, 18.4, 20.5]);
              break;
            case 'S':
              corner(true);
              SOUTH.forEach((c) => street(c, true));
              small(1.3); small(6.8); small(17.6);
              k.box(brick, STAIR, -3, -0.1, SHAFT, H + 0.15, 0.3, k.lo ? 'nb' : 'n', cope);
              for (const y of FLOORS) lite(k, (STAIR + SHAFT) / 2, y + 0.1, 0.8, 1.6, { cols: 1, z: 0.3 });
              if (k.lo) { farGrid(k, STRIP + 0.4, 0.5, STAIR, H - 0.5, 1, 7); column(SHAFT + 1.1, 0.7, 1.6); }
              else {
                for (const y of FLOORS) {
                  lite(k, (STRIP + STAIR) / 2 + 0.2, y - 0.2, 1.8, 2.3, { cols: 2, rows: 2 });
                  lite(k, SHAFT + 1.1, y + 0.1, 0.7, 1.6, { cols: 1 });
                  lite(k, 12.2, y, 0.9, 1.75, { cols: 1, rows: 2 });
                }
              }
              glassDoors(k, 20.8, 0, 1.6, 2.6);
              if (k.mid) {
                k.box(canopy, 19.6, 2.8, 0, 22.3, 3.0, 1.6, 'n');
                k.light([20.8, 2.7, 1.2]); k.cbox(M.lamp, 20.8, 2.76, 0.9, 1, 0.04, 0.4, 't');
                lite(k, 25.7, 1.4, 0.6, 1.1, { cols: 1 });
                lite(k, 15.9, 1.6, 0.7, 0.8, { cols: 1 });
              }
              base([3.4, 5.4, 9.4, 13.8, 28.5]);
              break;
            case 'N':
              [3.5, 8.5, 13, 18, 22.5, 27].forEach((c, i) => column(c, i % 2 ? 1.2 : 2, 1.7));
              base([6, 15, 25]);
              break;
            case 'W':
              k.panel(charcoal, 0, FH, END + 1, H, z);
              column(2.5, 2.6, 1.75); column(11.5, 1.8, 1.8); column(L - 3, 0.8, 0.8, 0.6);
              base([8, 15]);
              break;
            default: {
              const never: never = side;
              throw new Error(`Unknown side ${never}`);
            }
          }
        });
      }
      const y = H + 0.15;
      for (const [x, z, n] of [[9, -6, 5], [10, 0.5, 4], [10.5, 7, 4], [-1, 6, 5], [-3, -6.5, 5], [-10, 6.5, 4], [-10.5, -6, 4]] as const) condensers(k, x, y, z, n, 'z');
      if (k.mid) { k.cbox(deck, 6, y, 3.5, 3, 2.4, 3); k.box(cope, 4.4, y + 2.4, 1.9, 7.6, y + 2.5, 5.1); }
    });
  },
} satisfies Model;
