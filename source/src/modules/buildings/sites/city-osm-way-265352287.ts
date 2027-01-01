
import { SURF, at, edgeAB, shade, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const pl = (c: number): Surf => ({ s: SURF.plain, c });
const WHITE = pl(0xf7f5f0), RED = pl(0xa80000), BUN = pl(0xe07a00), BLUE = pl(0x0c2a8a), BODY = pl(0x8d8f94), CAP = pl(0xd2cec6);
const STONE: Surf = { s: SURF.stone_rough, c: 0xbdb3a4 };
const PLANK = 0x8a6446;

const T = 0.27, h = T / 2, H = 1 - h;
const G: Record<string, number[]> = {
  B: [0.72, h, 0, h, 1, h, H, 0.55, H, h, 0.5, 0.58, 0.5, h, h, 0.58, h, 0.55, H, 0.55, 0.5, 0.6, 0.5, 0.6, h],
  U: [0.74, h, 1, h, h, h, h, 0.6, h, 0.6, h, 0.6, 1],
  R: [0.76, h, 0, h, 1, h, H, 0.58, H, 0.58, H, 0.58, 0.5, h, 0.5, 0.58, 0.5, 0.36, 0.5, 0.62, 0],
  G: [0.8, 0.74, H, h, H, h, H, h, h, h, h, 0.66, h, 0.66, h, 0.66, 0.46, 0.42, 0.46, 0.66, 0.46],
  E: [0.64, h, 0, h, 1, h, H, 0.62, H, h, 0.5, 0.54, 0.5, h, h, 0.62, h],
  K: [0.78, h, 0, h, 1, 0.2, 0.45, 0.62, 1, 0.36, 0.62, 0.64, 0],
  I: [0.3, 0.15, 0, 0.15, 1],
  N: [0.8, h, 0, h, 1, 0.66, 0, 0.66, 1, 0.15, 1, 0.65, 0],
};

function word(k: MassSite, e: Edge, c: number, y: number, text: string, width: number, tall: number, o: number) {
  const gap = 0.1, total = [...text].reduce((s, ch) => s + G[ch][0] + gap, -gap), kx = width / total;
  let x = c - width / 2;
  k.m.paint(RED);
  for (const ch of text) {
    const g = G[ch];
    for (let i = 1; i < g.length; i += 4) {
      const ax = g[i], ay = g[i + 1], bx = g[i + 2], by = g[i + 3], l = Math.hypot(bx - ax, by - ay), dx = (bx - ax) / l, dy = (by - ay) / l;
      const P = (u: number, v: number): P3 => at(e, x + u * kx, y + Math.min(1, Math.max(0, v)) * tall, o);
      if (Math.abs(dx) > 0.05 && Math.abs(dy) > 0.05) {
        const q = h / Math.abs(dy);
        k.m.faceTo([P(ax - q, ay), P(bx - q, by), P(bx + q, by), P(ax + q, ay)], e.nx, 0, e.nz);
        continue;
      }
      const ext = (v: number) => (v <= 0 || v >= 1 ? 0 : h * 0.8);
      const e0 = ext(ay), e1 = ext(by);
      const a0 = ax - dx * e0, b0 = ay - dy * e0, a1 = bx + dx * e1, b1 = by + dy * e1;
      k.m.faceTo([P(a0 - dy * h, b0 + dx * h), P(a1 - dy * h, b1 + dx * h), P(a1 + dy * h, b1 - dx * h), P(a0 + dy * h, b0 - dx * h)], e.nx, 0, e.nz);
    }
    x += (g[0] + gap) * kx;
  }
}

function logo(k: MassSite, e: Edge, y: number) {
  const m = k.m, s = e.len / 2, R = 1.12, o = 0.2, n = k.lod ? 14 : 32;
  const P = (u: number, v: number, d: number): P3 => at(e, s + u, y + v, d);
  const ring = (r: number, d: number, a0 = 0, a1 = Math.PI * 2, cnt = n) => Array.from({ length: cnt + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / cnt; return P(Math.cos(a) * r, Math.sin(a) * r, d); });
  const fill = (pts: P3[], f: Surf) => m.paint(f).faceTo(pts, e.nx, 0, e.nz);
  fill(ring(R, o).slice(0, n), WHITE);
  const back = ring(R, 0), face = ring(R, o);
  m.paint(BODY);
  for (let i = 0; i < n; i++) { const a = ((i + 0.5) / n) * Math.PI * 2, du = Math.cos(a); m.faceTo([back[i], back[i + 1], face[i + 1], face[i]], e.tx * du, Math.sin(a), e.tz * du); }
  m.paint(BLUE);
  const cnt = k.lod ? 8 : 18, A = (i: number) => -2.5 + (3.3 * i) / cnt;
  for (let i = 0; i < cnt; i++) {
    const w0 = 0.17 * Math.sin((Math.PI * i) / cnt), w1 = 0.17 * Math.sin((Math.PI * (i + 1)) / cnt), r = 1.05, a = A(i), b = A(i + 1);
    m.faceTo([P(Math.cos(a) * r, Math.sin(a) * r, o + 0.01), P(Math.cos(b) * r, Math.sin(b) * r, o + 0.01), P(Math.cos(b) * (r - w1), Math.sin(b) * (r - w1), o + 0.01), P(Math.cos(a) * (r - w0), Math.sin(a) * (r - w0), o + 0.01)], e.nx, 0, e.nz);
  }
  const bun = (v: number, rx: number, ry: number) => fill(Array.from({ length: 13 }, (_, i) => { const a = (Math.PI * i) / 12; return P(Math.cos(a) * rx - 0.04, v + Math.sin(a) * ry, o + 0.015); }), BUN);
  bun(0.47, 0.7, 0.44); bun(-0.47, 0.68, -0.38);
  if (k.lod) {
    k.signs.push({ text: 'BURGER', lines: ['BURGER', 'KING'], p: P(-0.04, 0, o + 0.05), nx: e.nx, nz: e.nz, w: 1.75, h: 1.0, fg: RED.c, bg: WHITE.c, serif: false, lit: true, bare: { depth: 0.005, layers: 0, markColor: 0xffffff, shadow: 0x888888 } });
    return;
  }
  word(k, e, s - 0.04, y + 0.03, 'BURGER', 1.62, 0.36, o + 0.02);
  word(k, e, s - 0.04, y - 0.4, 'KING', 1.3, 0.37, o + 0.02);
}

function tower(k: MassSite, dir: number) {
  const m = k.m, b = k.model.base, t = k.mass.y1;
  m.paint(CAP).sweep(k.mass.poly[0], k.lod ? [[0.08, t - 0.1], [0.08, t + 0.05]] : [[0, t - 0.1], [0.08, t - 0.1], [0.08, t + 0.05], [-0.1, t + 0.05]]);
  for (const w of k.detail.walls) {
    const e = w.e;
    if (k.lod === 0) {
      let i = 0;
      for (let y = b + 3.2; y < t - 0.15; y += 0.24, i++) {
        const tone = [1, 0.94, 1.05, 0.97, 1.02][(i * 3 + (i >> 2)) % 5];
        m.paint(pl(shade(PLANK, tone))).wall(e, 0, e.len, y, Math.min(y + 0.24, t - 0.1), 0, y, 0.01);
        m.paint(pl(shade(PLANK, 0.55))).wall(e, 0, e.len, y, y + 0.025, 0, y, 0.016);
      }
    }
    if (e.nx * dir > 0.9) logo(k, e, b + 5.6);
  }
}

function side(k: MassSite, e: Edge, s0: number, s1: number, wins: number[], text: string, tw: number) {
  const m = k.m, b = k.model.base, d = 0.16, lite = k.lod > 0;
  m.paint(STONE);
  let s = s0;
  for (const c of wins) { m.relief(e, s, c - 1.25, b - 0.3, b + 2.8, d, lite); s = c + 1.25; }
  m.relief(e, s, s1, b - 0.3, b + 2.8, d, lite);
  m.relief(e, s0, s1, b + 2.8, b + 4.3, d, lite);
  const c = (s0 + s1) / 2, y = b + 3.2;
  if (!lite) m.paint(BODY).ebox(e, c - tw / 2 + 0.2, c + tw / 2 - 0.2, y, y + 0.1, 0.86, 0.94);
  k.signs.push({ text, p: at(e, c, y + 0.3, 1.0), nx: e.nx, nz: e.nz, w: tw, h: 0.62, fg: 0xffffff, bg: 0x6a645c, serif: false, lit: true, bare: { depth: 0.1, layers: lite ? 0 : 3, markColor: 0xffffff, shadow: 0x4a4640 } });
}

export default {
  id: 'osm:way/265352287',
  keepCorrections: true,
  arrange(_city, model) {
    for (const w of model.detail?.[0]?.walls ?? []) for (const r of w.runs) r.street = true;
  },
  draw(k) {
    if (k.lod === 2) return;
    const part = k.mass.part;
    if (part === 1) tower(k, 1);
    else if (part === 2) tower(k, -1);
    else if (part === 0) {
      const E = edgeAB([350, -1005.7], [350, -1024.6]), W = edgeAB([333.5, -1026.9], [333.5, -1005.7]);
      side(k, E, 2.1, 14.5, [4.3, 7.8, 11.3], 'FLAME GRILLING SINCE 1954', 9.4);
      side(k, W, 11.1, 19.7, [13.5, 17.3], 'HOME OF THE WHOPPER', 7.2);
    }
  },
} satisfies Site;
