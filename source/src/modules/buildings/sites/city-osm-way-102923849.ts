import { SURF, at, shade, type Edge, type MassSite, type P3, type Site, type Surf, type Wall } from './_api.ts';

const BLUE = 0x23408e;
const NAVY: Surf = { s: SURF.plain, c: 0x24479a };
const GLOW = -6400;
const WHITE: Surf = { s: SURF.plain, c: 0xeeeeec };
const BRONZE: Surf = { s: SURF.plain, c: 0x3a3430 };

function oval(k: MassSite, e: Edge) {
  const { m, lod } = k, cs = e.len / 2, cy = k.model.base + 5.3, rx = 2.25, ry = 1.0, D = 0.2;
  const n = lod === 2 ? 12 : lod ? 20 : 40;
  const ring = (f: number, o: number): P3[] => Array.from({ length: n }, (_, i) => { const a = (i / n) * 2 * Math.PI; return at(e, cs + Math.cos(a) * rx * f, cy + Math.sin(a) * ry * (1 - (1 - f) * 2), o); });
  const back = ring(1, 0), rim = ring(1, D);
  m.paint({ s: SURF.plain, c: 0x8a8f99 });
  if (lod < 2) for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, a = ((i + 0.5) / n) * 2 * Math.PI;
    m.faceTo([back[i], back[j], rim[j], rim[i]], e.tx * Math.cos(a), Math.sin(a), e.tz * Math.cos(a));
  }
  m.paint({ s: SURF.lamp, c: 0xf0f0f0 }, GLOW).faceTo(rim, e.nx, 0, e.nz);
  const face = D + (lod ? 0.05 : 0.02);
  m.paint({ s: SURF.lamp, c: BLUE }, GLOW).faceTo(ring(0.955, face), e.nx, 0, e.nz);
  if (lod === 2) return;
  const bare = { depth: 0.06, layers: lod ? 0 : 3, markColor: 0xe9e6df, shadow: shade(BLUE, 0.5) };
  const spot = { nx: e.nx, nz: e.nz, fg: 0xffffff, bg: BLUE, serif: false, lit: true, bare };
  k.signs.push({ ...spot, text: "Culver's", p: at(e, cs - 0.1, cy + 0.22, face + 0.1), w: 3.5, h: 1.15, font: 'script' });
  if (!lod) k.signs.push({ ...spot, text: 'Frozen Custard', lines: ['Frozen Custard', 'ButterBurgers'], p: at(e, cs + 0.45, cy - 0.45, face + 0.1), w: 1.7, h: 0.5, bare: { ...bare, layers: 1 } });
}

const STONES = [0xd8c2a4, 0xc4aa8e, 0xe0d0b6, 0xb09a86, 0xccae90];

function stones(k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, seed: number) {
  const { m } = k;
  let n = seed;
  const rnd = () => { n = (n * 16807) % 2147483647; return n / 2147483647; };
  for (let y = y0; y < y1 - 0.1;) {
    const h = Math.min(y1 - y, 0.14 + rnd() * 0.14);
    for (let s = a; s < b - 0.05;) {
      const w = b - s < 0.6 ? b - s : 0.25 + rnd() * 0.35;
      m.paint({ s: SURF.stone, c: STONES[Math.floor(rnd() * STONES.length)] }).relief(e, s + 0.012, s + w - 0.012, y + 0.012, y + h - 0.012, 0.03 + rnd() * 0.07, rnd() < 0.4);
      s += w;
    }
    y += h;
  }
}

function boards(k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number) {
  const { m } = k;
  m.paint(WHITE).wall(e, a, b, y0, y1, 0, 0, 0.03);
  if (k.lod) return;
  m.paint({ s: SURF.plain, c: 0xb8b8b4 });
  for (let s = a + 0.2; s < b - 0.1; s += 0.2) m.wall(e, s - 0.01, s + 0.01, y0, y1, 0, 0, 0.04);
}

function awning(k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, d: number) {
  const { m, lod } = k, lip = y1 - 0.18;
  const P = (s: number, y: number, o: number) => at(e, s, y, o);
  m.paint(NAVY);
  m.wall(e, a, b, y0, lip, 0, 0, d);
  m.faceTo([P(a, lip, d), P(b, lip, d), P(b, y1, 0), P(a, y1, 0)], e.nx * 0.18, d, e.nz * 0.18);
  m.paint({ s: SURF.plain, c: shade(NAVY.c, 0.85) });
  for (const [s, dir] of [[a, -1], [b, 1]]) m.faceTo([P(s, y0, 0), P(s, y0, d), P(s, lip, d), P(s, y1, 0)], e.tx * dir, 0, e.tz * dir);
  if (lod === 2) return;
  m.paint({ s: SURF.plain, c: 0x18264a }).faceTo([P(a, y0, 0), P(b, y0, 0), P(b, y0, d), P(a, y0, d)], 0, -1, 0);
}

function frame(k: MassSite, w: Wall) {
  const p = w.fit?.panels.find((q) => q.win);
  if (!p?.win) return;
  const { m } = k, e = w.e, y0 = p.base + p.win.sill, y1 = y0 + p.win.h, c = p.a + p.bw / 2, a = c - p.win.w / 2, b = c + p.win.w / 2;
  if (!k.lod) {
    m.paint(WHITE);
    for (let i = 0; i <= p.win.cols; i++) { const s = a + (i * (b - a)) / p.win.cols; m.relief(e, s - 0.07, s + 0.07, y0, y1, 0.08); }
    m.relief(e, a - 0.05, b + 0.05, y1 - 0.05, y1 + 0.05, 0.05);
    m.relief(e, a - 0.08, b + 0.08, y0 - 0.08, y0 + 0.03, 0.1);
  }
  return p;
}

function lamp(k: MassSite, e: Edge, s: number, y: number) {
  const { m } = k;
  m.paint(BRONZE);
  m.relief(e, s - 0.08, s + 0.08, y - 0.12, y + 0.12, 0.14);
  m.beam(at(e, s, y, 0.02), at(e, s, y + 0.35, 0.15), 0.04);
  m.beam(at(e, s, y + 0.35, 0.15), at(e, s, y + 0.3, 0.35), 0.04);
  m.beam(at(e, s, y + 0.3, 0.35), at(e, s, y + 0.05, 0.42), 0.04);
  const [x, yy, z] = at(e, s, y - 0.12, 0.42);
  m.cyl(x, yy, z, 0.2, 0.06, 0.18, 8);
  m.paint({ s: SURF.lamp, c: 0xffe2b0 }).cyl(x, yy - 0.04, z, 0.12, 0.16, 0.05, 8, false);
}

export default {
  id: 'osm:way/102923849',
  keepCorrections: true,
  draw(k) {
    const B = k.model.base;
    const w = k.detail.walls.find((q) => q.e.nz < -0.9 && q.fit?.panels.some((p) => p.win));
    if (!w) return;
    const e = w.e, p = frame(k, w);
    if (!p) return;
    if (k.mass.part === 1) {
      oval(k, e);
      const sill = p.base + p.win!.sill;
      if (k.lod < 2) boards(k, e, p.s0, p.s1, B, sill);
      if (!k.lod) { stones(k, e, 0, p.s0 - 0.02, B - 0.1, B + 4.15, 11); stones(k, e, p.s1 + 0.02, e.len, B - 0.1, B + 4.15, 29); }
      awning(k, e, p.s0, p.s1, B + 2.35, B + 3.3, 0.7);
      if (!k.lod) { lamp(k, e, p.s0 / 2, B + 3.05); lamp(k, e, (p.s1 + e.len) / 2, B + 3.05); }
    } else awning(k, e, p.s0 - 0.05, p.s1 + 0.05, B + 2.9, B + 4.0, 0.8);
  },
} satisfies Site;
