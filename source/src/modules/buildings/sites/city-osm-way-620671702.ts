import { MODE, SURF, type Door, type Edge, type MassSite, type Site, type Surf, type Wall } from './_api.ts';

const paint = (c: number, s: number = SURF.plain): Surf => ({ s, c });
const STACK = paint(0xe4e3de, SURF.stucco), CROWN = paint(0xc9c8c3, SURF.concrete), CAP = paint(0x2c2d2f, SURF.metal);
const BLACK = paint(0x1f1f21), SHUTTER = paint(0x262628, SURF.louver), GRILLE = paint(0xe8e8e4), VENT = paint(0x55585a, SURF.louver);

const STACK_Z = 162.8;

function stack(k: MassSite, x: number, z: number) {
  const { m, lod } = k, R = k.detail.roof, w = 0.5, top = R.top + 0.5;
  const foot = Math.min(R.heightAt(x - w / 2, z), R.heightAt(x + w / 2, z)) - 0.1;
  m.paint(STACK).box(x, foot, z, w, top - foot, w);
  if (lod === 2) return;
  m.paint(CROWN).box(x, top, z, w + 0.06, 0.06, w + 0.06, 1, 0, 0);
  m.paint(CAP);
  if (lod) { m.box(x, top + 0.06, z, 0.24, 0.16, 0.24); return; }
  m.cyl(x, top + 0.06, z, 0.1, 0.1, 0.12, 8, false);
  m.box(x, top + 0.18, z, 0.3, 0.04, 0.3, 1, 0, 0);
  m.box(x, top + 0.22, z, 0.2, 0.04, 0.2);
}

function board(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, d: number) {
  if (k.lod) k.m.wall(e, s0, s1, y0, y1, 0, 0, d);
  else k.m.relief(e, s0, s1, y0, y1, d);
}

function frame(k: MassSite, d: Door) {
  const { m, lod } = k, e = d.wall.e, y = d.ground + d.rise, a = d.s - d.w / 2, b = d.s + d.w / 2, t = y + d.h, j = 0.13;
  m.paint(BLACK);
  if (lod) m.wall(e, a - j, b + j, y, t + j, 0, 0, 0.08);
  else {
    m.relief(e, a - j, a + 0.01, y, t, 0.19);
    m.relief(e, b - 0.01, b + j, y, t, 0.19);
    m.relief(e, a - j, b + j, t - 0.01, t + j, 0.19);
  }
  const w = 0.5, h = 0.85, g0 = d.s - w / 2, h0 = t - 0.2 - h, o = 0.115;
  const id = k.kit.id('city702|door', { ...k.detail.style.win, mode: MODE.punched, floorH: h, w, h, sill: 0, cols: 3, rows: 3, group: 1, trimBits: 0, trim: GRILLE.c, frame: GRILLE.c, frameW: 0.04, band: 0, lift: 0.9, uneven: 0, barred: true, slab: undefined, splay: 0, recess: 0.05 });
  m.paint(GRILLE, id, w).wall(e, g0, g0 + w, h0, h0 + h, 0, 0, o);
  if (lod) return;
  m.paint(GRILLE);
  const r = 0.02;
  for (let i = 0; i <= 3; i++) {
    const s = g0 + (w * i) / 3, v = h0 + (h * i) / 3;
    m.wall(e, s - r, s + r, h0 - r, h0 + h + r, 0, 0, o + 0.012);
    m.wall(e, g0 - r, g0 + w + r, v - r, v + r, 0, 0, o + 0.015);
  }
}

function shutters(k: MassSite, wall: Wall) {
  const { m } = k, e = wall.e, sw = 0.36, gap = 0.04;
  for (const p of wall.fit?.panels ?? []) {
    if (!p.win || !p.n) continue;
    const y0 = p.base + p.win.sill, y1 = y0 + p.win.h, inset = (p.bw - p.win.w) / 2;
    const s0 = p.a + inset, s1 = p.a + p.n * p.bw - inset;
    m.paint(k.detail.style.trim);
    for (let i = 1; i < p.n; i++) { const s = p.a + i * p.bw; board(k, e, s - inset - 0.01, s + inset + 0.01, y0, y1, 0.02); }
    board(k, e, s0 - 0.04, s1 + 0.04, y0 - 0.06, y0, 0.05);
    m.paint(SHUTTER);
    board(k, e, s0 - gap - sw, s0 - gap, y0 - 0.04, y1 + 0.04, 0.04);
    board(k, e, s1 + gap, s1 + gap + sw, y0 - 0.04, y1 + 0.04, 0.04);
  }
}

export default {
  id: 'osm:way/620671702',
  keepCorrections: true,
  draw(k) {
    const R = k.detail.roof, ridge = R.ridges.find(([a, b]) => Math.abs(a[2] - b[2]) > 1);
    if (k.index || !ridge) return;
    stack(k, (ridge[0][0] + ridge[1][0]) / 2 - 0.1, STACK_Z);
    if (k.lod === 2) return;
    const d = k.doors.find((o) => o.main);
    if (d) { frame(k, d); shutters(k, d.wall); }
    for (const { e, pts } of R.walls) {
      const peak = pts.reduce((p, q) => (q[1] > p[1] ? q : p));
      const s = (peak[0] - e.a[0]) * e.tx + (peak[2] - e.a[1]) * e.tz, y = peak[1] - 1.3;
      k.m.paint(k.detail.style.trim).wall(e, s - 0.2, s + 0.2, y - 0.05, y + 0.6, 0, 0, 0.02);
      k.m.paint(VENT).wall(e, s - 0.15, s + 0.15, y, y + 0.55, 0, 0, 0.03);
    }
  },
} satisfies Site;
