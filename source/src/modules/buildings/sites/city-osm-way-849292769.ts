import { SURF, at, type Edge, type MassSite, type P3, type Site, type Surf, type Wall } from './_api.ts';

const MARK = '#b5a898';
const FRAME: Surf = { s: SURF.panel_composite, c: 0xb5a898 };
const STEEL: Surf = { s: SURF.metal, c: 0x2a2c30 };
const STONE: Surf = { s: SURF.dressed, c: 0xbdb3a6 };
const GLOW: Surf = { s: SURF.lamp, c: 0xffd9a0 };
const CORNER = 4.1, WING = 8.5;

const flat = (k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, o: number) => k.m.wall(e, a, b, y0, y1, a, y0 - k.mass.y0, o);

function plate(k: MassSite, e: Edge, a: number, b: number, y: number, o0: number, o1: number) {
  const q: P3[] = [at(e, a, y, o0), at(e, b, y, o0), at(e, b, y, o1), at(e, a, y, o1)];
  k.m.faceTo(q, 0, 1, 0); k.m.faceTo(q, 0, -1, 0);
}

function surrounds(k: MassSite, w: Wall) {
  const { e } = w;
  if (k.lod === 2) return;
  k.m.paint(FRAME, 0, k.gr);
  for (const p of w.fit?.panels ?? []) {
    const win = p.win;
    if (!win || p.src.trimColor !== MARK) continue;
    const sx = Math.min(0.42, (p.bw - win.w) / 2 - 0.15), sy = 0.27;
    for (let r = 0; r < p.rows; r++) for (let i = 0; i < p.n; i++) {
      const c = p.a + (i + 0.5) * p.bw, a = c - win.w / 2, b = c + win.w / 2, y0 = p.base + r * win.floorH + win.sill, y1 = y0 + win.h;
      const put = (s0: number, s1: number, lo: number, hi: number) => (k.lod === 0 ? k.m.relief(e, s0, s1, lo, hi, 0.05, !k.fine) : flat(k, e, s0, s1, lo, hi, 0.05));
      put(a - sx, b + sx, y1, y1 + sy); put(a - sx, b + sx, y0 - sy, y0);
      put(a - sx, a, y0, y1); put(b, b + sx, y0, y1);
    }
  }
}

function trellis(k: MassSite, e: Edge, a: number, b: number, posts: number[]) {
  const m = k.m.paint(STEEL), y = k.mass.y1 - 0.3, d = 1.3;
  if (k.lod === 2) { plate(k, e, a, b, y, 0, d); return; }
  m.ebox(e, a, b, y - 0.08, y + 0.08, d - 0.1, d);
  if (k.lod === 1) { plate(k, e, a, b, y, 0.2, d - 0.5); return; }
  m.ebox(e, a, b, y - 0.08, y + 0.08, 0, 0.1);
  for (let i = 1; i <= 5; i++) { const o = (d * i) / 6; plate(k, e, a, b, y + 0.04, o - 0.05, o + 0.05); }
  for (const s of posts) {
    m.ebox(e, s - 0.05, s + 0.05, y - 0.12, y + 0.06, 0, d);
    m.ebox(e, s - 0.05, s + 0.05, y - 1.3, y, 0, 0.1);
    if (k.fine) m.beam(at(e, s, y - 1.0, 0.08), at(e, s, y - 0.1, 0.95), 0.07);
  }
}

const spaced = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => Math.min(b - 0.1, Math.max(a + 0.1, a + ((b - a) * i) / n)));

function sign(k: MassSite, e: Edge, s: number, y: number, w: number, h: number, text: string, fg: number, bg: number, lit: boolean) {
  k.m.paint({ s: SURF.plain, c: bg }).relief(e, s - w / 2, s + w / 2, y - h / 2, y + h / 2, 0.06, true);
  k.signs.push({ text, p: at(e, s, y, 0.08), nx: e.nx, nz: e.nz, w, h, fg, bg, serif: false, lit });
}

export default {
  id: 'osm:way/849292769',
  keepCorrections: true,
  draw(k) {
    if (k.index !== 0) return;
    const base = k.model.base, G = base + 5.2, m = k.m;
    for (const w of k.detail.walls) {
      const { e } = w, fit = w.fit;
      if (!fit) continue;
      surrounds(k, w);
      const fields = fit.panels.filter((p) => p.win && p.src.trimColor === MARK);
      if (e.nz < -0.9 && e.len > 50) {
        const a = CORNER + WING, b = e.len - a;
        trellis(k, e, CORNER - 0.4, e.len - CORNER + 0.4, [...spaced(CORNER, a, 2), ...spaced(a, b, 8).slice(1), ...spaced(b, e.len - CORNER, 2).slice(1)]);
        if (k.lod < 2) {
          m.paint(STONE, 0, k.gr);
          for (const [s0, s1] of [[CORNER, a], [b, e.len - CORNER]]) m.relief(e, s0, s1, G + 9.6 - 0.32, G + 9.6, 0.12, k.lod === 1);
          m.relief(e, a, b, G - 0.2, G, 0.06, true);
          sign(k, e, e.len - CORNER / 2, k.top + 0.1, 3.9, 0.95, 'THE DEN', 0xf6f6f4, 0x6e6258, true);
          sign(k, e, e.len - 1.55, base + 4.3, 2.2, 0.8, '1007', 0x1c1c1e, 0x9a8878, false);
        }
      } else if (Math.abs(e.nx) > 0.9) for (const p of fields) trellis(k, e, p.s0, p.s1, spaced(p.s0, p.s1, p.n));
      if (k.lod === 0 && k.fine) {
        m.paint(STEEL);
        for (const s of fit.shades) for (const x of [s.s0 + 0.4, s.s1 - 0.4]) m.beam(at(e, x, s.y + s.fascia, s.depth - 0.1), at(e, x, s.y + 1.3, 0), 0.04);
        m.paint(GLOW);
        for (const o of k.doors) if (o.wall === w && e.nz < -0.9) for (const x of [o.s - o.w / 2 - 0.45, o.s + o.w / 2 + 0.45]) m.relief(e, x - 0.08, x + 0.08, base + 1.9, base + 2.2, 0.12);
      }
    }
  },
} satisfies Site;
