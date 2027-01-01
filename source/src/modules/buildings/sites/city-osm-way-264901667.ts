import { MODE, SURF, at, shade, type Edge, type MassSite, type P3, type Site, type Surf, type Win } from './_api.ts';
import * as D from './_city-0-kit.ts';

const AWNING: Surf = { s: SURF.plain, c: 0x3d5246 };
const FRAME = 0x4a3a2e;

function pane(k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, cols: number) {
  const w = Math.round((b - a) * 10) / 10, h = Math.round((y1 - y0) * 10) / 10;
  const win: Win = { ...k.detail.style.win, mode: MODE.punched, floorH: h, w, h, sill: 0, recess: 0.1, cols, rows: 1, trim: FRAME, trimBits: 0, frame: FRAME, frameW: 0.07, band: 0, glass: 0x3b444b, group: 1, shutter: 0, uneven: 0, lift: 0.25 };
  k.m.paint({ s: SURF.plain, c: FRAME }, k.kit.id(`c303|${w}|${h}|${cols}`, win), b - a).wall(e, a, b, y0, y1, 0, 0, 0.04);
}

function awning(k: MassSite, e: Edge, a: number, b: number, lo: number, hi: number, d: number) {
  const m = k.m.paint(AWNING), v = lo + 0.22;
  const P = (s: number, y: number, o: number): P3 => at(e, s, y, o);
  m.faceTo([P(a, v, d), P(b, v, d), P(b, hi, 0), P(a, hi, 0)], e.nx, 0.5, e.nz);
  m.wall(e, a, b, lo, v, 0, 0, d);
  if (k.lod === 2) return;
  m.paint({ s: SURF.plain, c: shade(AWNING.c, 0.85) });
  m.faceTo([P(a, lo, 0), P(a, lo, d), P(a, v, d), P(a, hi, 0)], -e.tx, 0, -e.tz);
  m.faceTo([P(b, lo, 0), P(b, lo, d), P(b, v, d), P(b, hi, 0)], e.tx, 0, e.tz);
  m.faceTo([P(a, lo, 0), P(b, lo, 0), P(b, lo, d), P(a, lo, d)], 0, -1, 0);
}

function draw(k: MassSite) {
  if (k.mass.part !== 3) return;
  const y = k.model.base, m = k.m, brick = k.detail.style.wall;
  const band: Surf = { s: brick.s, c: shade(brick.c, 0.82) };
  const E = k.detail.walls.find((w) => w.e.nx > 0.9);
  if (E) {
    const e = E.e, L = e.len, pier = 4.2, belt = y + 5.45;
    if (k.lod < 2) {
      m.paint(brick).relief(e, 0, pier, y - 0.5, k.top, 0.18);
      m.relief(e, L - pier, L, y - 0.5, k.top, 0.18);
      m.relief(e, L / 2 - 0.35, L / 2 + 0.35, y - 0.5, belt, 0.1);
      m.paint(band).relief(e, 0, L, belt, belt + 0.28, 0.28);
      m.relief(e, 0, L, belt - 0.14, belt, 0.23);
    }
    for (const c of [L / 2 - 2.75, L / 2 + 2.75]) {
      pane(k, e, c - 1.9, c + 1.9, y + 0.5, y + 2.9, 3);
      if (!k.lod) D.sill(k, D.opening(E, c - 1.9, c + 1.9, y + 0.5, y + 2.9, 0.04), { kind: 'brick', h: 0.14, d: 0.1, color: band });
      awning(k, e, c - 2.05, c + 2.05, y + 2.55, y + 4.3, 0.8);
    }
  }
  const d = D.mainDoor(k);
  if (!d) return;
  const w = d.wall, e = w.e, g = d.ground + d.rise, c = d.s, top = g + d.h;
  const lights: [number, number][] = [[c - 1.6, c - 1.05], [c + 0.68, c + 2.7]];
  if (k.lod < 2) {
    m.paint({ s: SURF.plain, c: FRAME }).wall(e, c - 0.9, c - 0.68, g + 0.35, top, 0, 0, 0.04);
    m.paint({ s: SURF.glass, c: 0x3b444b }).wall(e, c - 0.85, c - 0.73, g + 0.4, top - 0.05, 0, 0, 0.06);
  }
  for (const [a, b] of lights) {
    pane(k, e, a, b, g + 0.35, top, 1);
    if (!k.lod && b - a > 0.3) D.casing(k, D.opening(w, a, b, g + 0.35, top, 0.04), { width: 0.07, d: 0.08, closed: true, color: { s: SURF.plain, c: FRAME } });
  }
  if (k.lod < 2) {
    m.paint({ s: SURF.plain, c: FRAME });
    m.relief(e, c - d.w / 2 - 0.12, c - d.w / 2, g, top + 0.12, 0.18);
    m.relief(e, c + d.w / 2, c + d.w / 2 + 0.12, g, top + 0.12, 0.18);
    m.relief(e, c - d.w / 2, c + d.w / 2, top, top + 0.12, 0.18);
  }
  if (k.lod < 2) {
    m.paint(band).relief(e, e.len - 1.15, e.len, y + 5.45, y + 5.73, 0.12);
    m.paint({ s: SURF.concrete, c: 0xa8a49c }).ebox(e, c + 0.6, c + 4.4, g - 0.5, g + 0.08, 0, 0.9, 1);
  }
}

export default {
  id: 'osm:way/264901667',
  keepCorrections: true,
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { noSign: true });
    for (const d of model.doors ?? []) if (d.main) d.kind = 'store';
  },
  draw,
} satisfies Site;
