import { SURF, at, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const STUCCO: Surf = { s: SURF.stucco, c: 0xc8bfae };
const BLACK: Surf = { s: SURF.plain, c: 0x1a1a1c };
const RED: Surf = { s: SURF.plain, c: 0xd8303a };
const WHITE: Surf = { s: SURF.plain, c: 0xdcdcd8 };
const IRON: Surf = { s: SURF.metal, c: 0x2a2a2c };

const MASSES: [number, number, number, number][] = [[1.7, 3.5, 4.95, 0.9], [3.7, 7.7, 4.6, 1.0], [8.0, 10.7, 4.6, 1.0], [11.0, 13.6, 4.6, 1.0]];

type Stroke = [number, number, number, number];
const GLYPH: Record<string, Stroke[]> = {
  A: [[0.08, 0, 0.5, 1], [0.92, 0, 0.5, 1], [0.25, 0.32, 0.75, 0.32]],
  X: [[0.1, 0, 0.9, 1], [0.9, 0, 0.1, 1]],
  E: [[0.18, 0, 0.18, 1], [0.1, 0.93, 0.88, 0.93], [0.1, 0.5, 0.75, 0.5], [0.1, 0.07, 0.9, 0.07]],
  B: [[0.18, 0, 0.18, 1], [0.1, 0.93, 0.78, 0.93], [0.1, 0.52, 0.8, 0.52], [0.1, 0.07, 0.82, 0.07], [0.76, 0.52, 0.76, 0.93], [0.82, 0.07, 0.82, 0.52]],
  R: [[0.18, 0, 0.18, 1], [0.1, 0.93, 0.82, 0.93], [0.1, 0.5, 0.82, 0.5], [0.8, 0.5, 0.8, 0.93], [0.5, 0.5, 0.88, 0]],
};

function blade(k: MassSite, e: Edge, s: number, o0: number, y0: number, g = 1) {
  const m = k.m, w = 1.05, h = 4.3, t = 0.09;
  m.paint(BLACK).ebox(e, s - t, s + t, y0, y0 + h * g, o0, o0 + w * g);
  if (k.lod === 2) return;
  m.paint(IRON);
  for (const y of [y0 + 0.5, y0 + h * g - 0.6]) m.ebox(e, s - 0.04, s + 0.04, y, y + 0.08, o0 - 0.2, o0);
  for (const side of [1, -1]) {
    const nx = e.tx * side, nz = e.tz * side;
    const P = (u: number, v: number, lift = 0.012): P3 => at(e, s + side * (t + lift), y0 + v * g, o0 + (w / 2 - side * u) * g);
    const quad = (a: number, b: number, c: number, d: number, lift?: number) => m.faceTo([P(a, b, lift), P(c, b, lift), P(c, d, lift), P(a, d, lift)], nx, 0, nz);
    const stroke = (ax: number, ay: number, bx: number, by: number, th: number, lift = 0.015) => {
      const l = Math.hypot(bx - ax, by - ay) || 1, px = (-(by - ay) / l) * th / 2, py = ((bx - ax) / l) * th / 2;
      m.faceTo([P(ax - px, ay - py, lift), P(bx - px, by - py, lift), P(bx + px, by + py, lift), P(ax + px, ay + py, lift)], nx, 0, nz);
    };
    m.paint(WHITE);
    quad(-w / 2 + 0.04, 0.04, w / 2 - 0.04, 0.2);
    quad(-w / 2 + 0.04, h - 0.2, w / 2 - 0.04, h - 0.04);
    m.paint(RED);
    quad(-w / 2 + 0.07, 0.35, -w / 2 + 0.17, h - 0.35);
    quad(w / 2 - 0.17, 0.35, w / 2 - 0.07, h - 0.35);
    const gw = 0.36, gh = 0.42;
    const letter = (c: string, v: number) => {
      for (const [a, b, c2, d] of GLYPH[c]) stroke((a - 0.5) * gw, v + b * gh, (c2 - 0.5) * gw, v + d * gh, 0.085);
    };
    ['A', 'X', 'E'].forEach((c, i) => letter(c, h - 0.85 - i * 0.53));
    ['B', 'A', 'R'].forEach((c, i) => letter(c, 1.42 - i * 0.53));
    m.paint(WHITE);
    const cy = 2.17;
    stroke(-0.28, cy - 0.2, 0.22, cy + 0.18, 0.05);
    stroke(0.28, cy - 0.2, -0.22, cy + 0.18, 0.05);
    stroke(0.12, cy + 0.24, 0.28, cy + 0.06, 0.11);
    stroke(-0.12, cy + 0.24, -0.28, cy + 0.06, 0.11);
  }
}

function draw(k: MassSite) {
  const y = k.model.base;
  if (k.mass.part === 1) {
    const w = k.detail.walls.find((q) => q.e.nx < -0.9);
    if (!w) return;
    const e = w.e;
    for (const [a, b, lo, d] of MASSES) {
      k.m.paint(STUCCO).ebox(e, a, b, y + lo, k.top, -0.05, d);
      if (k.lod) continue;
      k.m.paint(IRON);
      for (const c of b - a > 3 ? [a + 1, b - 1] : [(a + b) / 2]) {
        const o = d * 0.55, r = 0.11, v = y + lo - 0.01;
        k.m.faceTo([at(e, c - r, v, o - r), at(e, c + r, v, o - r), at(e, c + r, v, o + r), at(e, c - r, v, o + r)], 0, -1, 0);
      }
    }
    blade(k, e, 7.85, 1.1, y + 5.0);
  } else if (k.mass.part === 0) {
    const w = k.detail.walls.find((q) => q.e.nx > 0.8);
    if (w) blade(k, w.e, 2.2, 0.15, y + 4.0, 0.88);
  }
}

export default { id: 'osm:way/585465882', keepCorrections: true, draw } satisfies Site;
