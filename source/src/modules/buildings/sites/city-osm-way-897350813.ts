
import { MODE, SURF, pt2, shade, type Door, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const WHITE: Surf = { s: SURF.plain, c: 0xf1efe9 };
const FRAME: Surf = { s: SURF.plain, c: 0xc9ccc8 };
const MAROON: Surf = { s: SURF.plain, c: 0x7c2c2e };
const BRICK: Surf = { s: SURF.brick, c: 0x8a4234 };
const WALK: Surf = { s: SURF.plain, c: 0x9c988f };
const BASE = 1.2, WALK_END = 7.2;

function unlamp(k: MassSite, d: Door) {
  if (k.lod) return;
  const m = k.m, f = m.f, e = d.wall.e, s = d.s + d.w / 2 + 0.45, y = d.ground + d.rise + 1.8;
  const inside = (i: number) => {
    const v = i * 10, sf = m.c[i * 4 + 3], dx = f[v] - e.a[0], dz = f[v + 2] - e.a[1], o = dx * e.nx + dz * e.nz;
    return (sf === SURF.lamp || sf === SURF.metal) && Math.abs(dx * e.tx + dz * e.tz - s) < 0.12 && f[v + 1] > y - 0.03 && f[v + 1] < y + 0.39 && o > -0.03 && o < 0.28;
  };
  for (let i = m.ni - 3; i >= 0; i -= 3) if (inside(m.idx[i]) && inside(m.idx[i + 1]) && inside(m.idx[i + 2])) m.idx[i + 1] = m.idx[i + 2] = m.idx[i];
}

function pair(k: MassSite, e: Edge, c: number, y0: number, w: number, h: number, cols: number, rows: number) {
  const { m, lod } = k, st = k.detail.style, gap = 0.1, a = c - w - gap / 2, b = c + w + gap / 2, y1 = y0 + h, lite = lod > 0;
  const id = k.kit.id(`os-${w}`, { ...st.win, mode: MODE.punched, floorH: h, w, h, sill: 0, recess: 0.05, cols, rows, frame: FRAME.c, frameW: 0.06, group: 1, band: 0, trimBits: 0, lift: 0, deep: undefined, splay: undefined, slab: undefined, base: k.model.base });
  for (const s of [a, c + gap / 2]) m.paint(FRAME, id, w).wall(e, s, s + w, y0, y1, 0, 0, 0.04);
  m.paint(MAROON);
  for (const s of [a - 0.48, b + 0.1]) {
    if (lod === 2) m.wall(e, s, s + 0.38, y0, y1, 0, 0, 0.06); else m.relief(e, s, s + 0.38, y0 - 0.03, y1 + 0.05, 0.07, lite);
  }
  if (lod === 2) return;
  m.paint(FRAME);
  m.relief(e, c - gap / 2, c + gap / 2, y0, y1, 0.07, true);
  for (const x of [a - 0.05, b + 0.05]) m.relief(e, x - 0.05, x + 0.05, y0, y1, 0.08, true);
  m.relief(e, a - 0.1, b + 0.1, y1, y1 + 0.1, 0.09, lite);
}

function build(k: MassSite) {
  if (k.mass.part !== 0) return;
  const d = D.mainDoor(k);
  if (!d) return;
  const { m, lod, mass: q } = k, w = d.wall, e = w.e, y = q.y0 + BASE;
  const f = D.stoop(k, d, { width: 2.3, landing: 0.7, rails: 'both', rail: 'bars', railColor: WHITE, replaceRails: true });
  if (k.col) return;
  unlamp(k, d);
  pair(k, e, 2.1, y + 0.1, 0.66, 1.45, 1, 2);
  pair(k, e, 8.05, y + 0.1, 0.86, 1.45, 2, 3);
  if (lod < 2) {
    const from = (f?.end ?? 1.6) - 0.1, n = lod ? 2 : 8;
    const G = (s: number, o: number): P3 => { const [x, z] = pt2(e, s, o); return [x, k.groundY(x, z) + 0.09, z]; };
    m.paint(WALK);
    for (let i = 0; i < n; i++) {
      const o0 = from + ((WALK_END - from) * i) / n, o1 = from + ((WALK_END - from) * (i + 1)) / n;
      m.faceTo([G(d.s - 0.6, o0), G(d.s + 0.6, o0), G(d.s + 0.6, o1), G(d.s - 0.6, o1)], 0, 1, 0);
    }
  }
  if (lod === 2) return;
  D.entrance(k, d, { kind: 'casing', head: 'plain', width: 0.1, color: WHITE });
  const head = d.ground + d.rise + d.h;
  m.paint({ s: SURF.lamp, c: 0xffe2a8 }).ebox(e, d.s - 0.08, d.s + 0.08, Math.min(head + 0.16, q.y1 - 0.4), Math.min(head + 0.28, q.y1 - 0.28), 0, 0.12);
  m.paint(BRICK);
  for (const v of k.detail.walls) {
    if (v.e.nx > 0.9) continue;
    for (const r of v.runs) {
      if (r.hide > q.y0) continue;
      const spans: [number, number][] = v === w ? [[r.s0, d.s - d.w / 2 - 0.1], [d.s + d.w / 2 + 0.1, r.s1]] : [[r.s0, r.s1]];
      for (const [a, b] of spans) m.relief(v.e, a, b, y - 0.08, y + 0.02, 0.06, lod > 0);
    }
  }
  if (lod) return;
  const wall = k.detail.style.wall, top = q.y1 - 0.3;
  m.paint({ s: SURF.plain, c: shade(wall.c, 0.93) });
  for (const [a, b] of [[0, d.s - d.w / 2 - 0.1], [d.s + d.w / 2 + 0.1, e.len]]) m.wall(e, a, b, y, top, 0, 0, 0.012);
  m.paint({ s: SURF.plain, c: shade(wall.c, 0.8) });
  for (let s = 0.2; s < e.len - 0.1; s += 0.2) if (Math.abs(s - d.s) > d.w / 2 + 0.12) m.wall(e, s - 0.012, s + 0.012, y, top, 0, 0, 0.02);
  m.paint(WHITE);
  m.relief(e, 0, 0.14, y, q.y1, 0.04, true);
  m.relief(e, e.len - 0.14, e.len, y, q.y1, 0.04, true);
}

export default {
  id: 'osm:way/897350813',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main', bands: true }); },
  draw: build,
  collide: build,
} satisfies Site;
