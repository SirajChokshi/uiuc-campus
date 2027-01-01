import { SURF, at, shade, type Edge, type MassSite, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const SPANDREL: Surf = { s: SURF.plain, c: 0x1b1c1f }, FRAME: Surf = { s: SURF.plain, c: 0x2c2d30 };
const SHARE = 0.4, PANES = 3;

const flat = (k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => k.m.wall(e, s0, s1, y0, y1, s0, y0, o);

function block(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, skip = 0) {
  const m = k.m;
  flat(k, e, s0, s1, y0, y1, o1);
  if (!(skip & 2)) m.faceTo([at(e, s0, y1, o0), at(e, s1, y1, o0), at(e, s1, y1, o1), at(e, s0, y1, o1)], 0, 1, 0);
  if (!(skip & 1)) m.faceTo([at(e, s0, y0, o0), at(e, s1, y0, o0), at(e, s1, y0, o1), at(e, s0, y0, o1)], 0, -1, 0);
  if (!(skip & 4)) m.faceTo([at(e, s0, y0, o0), at(e, s0, y0, o1), at(e, s0, y1, o1), at(e, s0, y1, o0)], -e.tx, 0, -e.tz);
  if (!(skip & 8)) m.faceTo([at(e, s1, y0, o0), at(e, s1, y0, o1), at(e, s1, y1, o1), at(e, s1, y1, o0)], e.tx, 0, e.tz);
}

function glassAt(k: MassSite, o: D.Opening) {
  const m = k.m;
  if (!m.facade?.whole) return 0;
  const e = o.wall.e, f = m.f, idx = m.idx, s = o.s0 + o.width * 0.2, y = o.y0 + o.height * 0.3;
  let best = 0;
  for (let i = 0; i < m.ni; i += 3) {
    const a = idx[i] * 10;
    if (f[a + 3] * e.nx + f[a + 5] * e.nz < 0.8) continue;
    const off = (f[a] - e.a[0]) * e.nx + (f[a + 2] - e.a[1]) * e.nz;
    if (off > -0.05 || off < -0.6 || off >= best) continue;
    const b = idx[i + 1] * 10, c = idx[i + 2] * 10;
    const xa = (f[a] - e.a[0]) * e.tx + (f[a + 2] - e.a[1]) * e.tz, xb = (f[b] - e.a[0]) * e.tx + (f[b + 2] - e.a[1]) * e.tz, xc = (f[c] - e.a[0]) * e.tx + (f[c + 2] - e.a[1]) * e.tz;
    if (Math.min(xa, xb, xc) <= s && Math.max(xa, xb, xc) >= s && Math.min(f[a + 1], f[b + 1], f[c + 1]) <= y && Math.max(f[a + 1], f[b + 1], f[c + 1]) >= y) best = off;
  }
  return best;
}

function side(k: MassSite, ws: D.Opening[]) {
  const m = k.m, e = ws[0].wall.e, wall = ws[0].wall.style.wall, y0 = k.mass.y0;
  const g = glassAt(k, ws[0]), sunk = g < -0.05;
  const seat = sunk ? g + 0.035 : [0.015, 0.04, 0.08][k.lod] ?? 0.08;
  const inset = sunk ? 0.05 : 0;
  for (const w of ws) {
    const top = w.y0 + w.height * SHARE;
    m.paint(SPANDREL);
    flat(k, e, w.s0 + inset, w.s1 - inset, w.y0 + inset, top, seat);
    if (k.lod) {
      if (k.lod === 1) { m.paint(FRAME); for (let i = 1; i < PANES; i++) { const s = w.s0 + (w.width * i) / PANES; flat(k, e, s - 0.04, s + 0.04, w.y0, top, seat + 0.02); } }
      continue;
    }
    m.paint(FRAME);
    const rail = sunk ? g + 0.09 : 0.05;
    block(k, e, w.s0 + inset, w.s1 - inset, top - 0.04, top + 0.05, g, rail, 12);
    for (let i = 1; i < PANES; i++) {
      const s = w.s0 + (w.width * i) / PANES;
      block(k, e, s - 0.035, s + 0.035, w.y0 + inset, top - 0.04, g, rail, 3);
    }
    if (!sunk) block(k, e, w.s0, w.s1, w.y0, w.y0 + 0.06, 0, 0.04, 13);
  }
  if (!k.close) return;
  m.paint({ s: SURF.plain, c: shade(wall.c, 0.86) });
  for (const w of ws) for (let i = 1; i < PANES; i++) {
    const s = w.s0 + (w.width * i) / PANES;
    flat(k, e, s - 0.01, s + 0.01, y0 + 0.02, w.y0 - 0.04, 0.006);
  }
}

export default {
  id: 'osm:way/643246834',
  keepCorrections: true,
  draw(k) {
    for (const w of k.detail.walls) {
      const ws = D.windows(k, w);
      if (ws.length) side(k, ws);
    }
  },
} satisfies Site;
