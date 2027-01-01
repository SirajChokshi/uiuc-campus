import { MODE, SURF, shade, type MassSite, type Site, type Win } from './_api.ts';
import * as D from './_city-0-kit.ts';

const COLS = 9, ROWS = 7, W = 1.9, H = 1.5;

function draw(k: MassSite) {
  if (k.mass.part !== 0) return;
  const w = k.detail.walls.find((q) => q.e.nz > 0.9);
  if (!w) return;
  const e = w.e, m = k.m, y = k.model.base, L = e.len;
  const win: Win = { ...k.detail.style.win, mode: MODE.punched, floorH: H, w: W, h: H, sill: 0, recess: 0.08, cols: COLS, rows: ROWS, barred: true, trim: 0x8f918c, trimBits: 0, frame: 0x8f918c, frameW: 0.025, band: 0, glass: 0x66706f, group: 1, shutter: 0, uneven: 0, lift: 0.25 };
  const id = k.kit.id('paca-block', win);
  for (const back of [4.1, 1.8]) {
    const c = L - back, a = c - W / 2, b = c + W / 2, y0 = y + 0.6, y1 = y0 + H;
    m.paint({ s: SURF.plain, c: 0x8f918c }, id, W).wall(e, a, b, y0, y1, 0, 0, 0.03);
    if (!k.lod) m.paint({ s: SURF.plain, c: 0x4a3a33 }).wall(e, a - 0.06, b + 0.06, y1, y1 + 0.08, 0, 0, 0.03);
  }
  if (k.lod) return;
  const brick = k.detail.style.wall;
  for (const o of D.windows(k, w, { all: true })) {
    const hw = o.width / 2 + 0.1, n = 6;
    m.paint({ s: brick.s, c: shade(brick.c, 1.18) });
    const rise = (t: number) => 0.16 * (1 - t * t);
    for (let i = 0; i < n; i++) {
      const t0 = -1 + (2 * i) / n, t1 = -1 + (2 * (i + 1)) / n;
      m.wall(e, o.s + t0 * hw, o.s + t1 * hw, o.y1 + rise(t0), o.y1 + rise(t0) + 0.2, 0, 0, 0.03, o.y1 + rise(t1) + 0.2, o.y1 + rise(t1));
    }
  }
}

export default { id: 'osm:way/284559538', keepCorrections: true, draw } satisfies Site;
