import { SURF, at, type Edge, type MassSite, type Site, type Surf, type Wall } from './_api.ts';

const P = (c: number, s: number = SURF.plain): Surf => ({ s, c });

const facing = (k: MassSite, nx: number, nz: number) =>
  k.detail.walls.filter((w) => !w.ring && w.e.nx * nx + w.e.nz * nz > 0.9).sort((a, b) => b.e.len - a.e.len)[0];

const S = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;


function say(k: MassSite, e: Edge, c: number, y: number, o: number, w: number, h: number, text: string, fg: number, bg: number, lit = false, font?: string) {
  k.signs.push({ text, p: at(e, c, y, o), nx: e.nx, nz: e.nz, w, h, fg, bg, serif: false, lit, font });
}


function eachWindow(w: Wall, f: (c: number, y: number, wd: number, h: number) => void) {
  for (const p of w.fit?.panels ?? []) {
    if (!p.win || p.depth) continue;
    for (let r = 0; r < p.rows; r++) for (let i = 0; i < p.n; i++) f(p.a + (i + 0.5) * p.bw, p.base + r * p.win.floorH + p.win.sill, p.win.w, p.win.h);
  }
}


const BLACK = P(0x1e1c1c, SURF.metal), WHITE = P(0xf6f6f4), BAND = P(0xc8302c), KICK = P(0x4a3c36), STRIPE = P(0xe0403a);

function shopWindow(k: MassSite, e: Edge, c: number, y: number, w: number, h: number, n: number) {
  const m = k.m, a = c - w / 2, b = c + w / 2;
  m.paint(KICK).relief(e, a, b, y, y + 0.5, 0.05);
  m.paint(BAND).relief(e, a, b, y + h - 0.5, y + h, 0.05);
  m.paint(BLACK);
  for (let i = 0; i <= n; i++) { const s = a + (w * i) / n; m.relief(e, s - 0.05, s + 0.05, y, y + h, 0.12); }
  for (const t of [y - 0.04, y + 0.48, y + h - 0.54, y + h - 0.02]) m.relief(e, a - 0.05, b + 0.05, t, t + 0.07, 0.12);
}

export default {
  id: 'osm:way/593415955',
  keepCorrections: true,
  arrange(_city, model) {
    model.b = { ...model.b, yearBuilt: 2010 };
  },
  draw(k) {
    const south = facing(k, 0, 1), east = facing(k, 1, 0);
    if (k.index !== 0 || !south || !east) return;
    const e = south.e, c = S(e, -1395.5, 223.8), y0 = k.mass.y0 + 2.85, y1 = k.top + 0.1, hw = 2.25, d = 0.45, m = k.m;
    m.paint(BLACK).ebox(e, c - hw, c + hw, y0, y1, 0, d);
    m.paint(WHITE).wall(e, c - hw + 0.1, c + hw - 0.1, y0 + 0.1, y1 - 0.1, 0, 0, d + 0.01);
    if (k.lod === 2) return;
    const mid = (y0 + y1) / 2;
    say(k, e, c, mid + 0.38, d + 0.02, 4.2, 0.7, 'SiMPLIFIED', 0x151313, WHITE.c, true);
    say(k, e, c, mid - 0.38, d + 0.02, 4.2, 0.7, 'COMPUTERS', 0x151313, WHITE.c, true);
    m.paint(STRIPE).wall(e, c - 1.7, c + 1.7, mid - 0.03, mid + 0.03, 0, 0, d + 0.03);
    eachWindow(south, (s, y, w, h) => shopWindow(k, e, s, y, w, h, 3));
    eachWindow(east, (s, y, w, h) => shopWindow(k, east.e, s, y, w, h, 1));
    if (k.lod) return;
    ['COMPUTER SYSTEMS', 'GAMING COMPUTERS', 'REPAIR AND SUPPORT'].forEach((t, i) => say(k, e, c + (i - 1) * 1.4, k.mass.y0 + 2.47, 0.06, 1.1, 0.4, t, 0xffffff, BAND.c));
  },
} satisfies Site;
