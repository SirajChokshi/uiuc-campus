import { MODE, SURF, TRIM, at, edgeAB, shade, type Door, type Edge, type MassSite, type P3, type Site, type Surf, type Wall } from './_api.ts';

const WHITE: Surf = { s: SURF.metal, c: 0xe6e6e0 };
const FRAME: Surf = { s: SURF.metal, c: 0x3b3832 };
const POST: Surf = { s: SURF.metal, c: 0x3e4246 };
const SLAB: Surf = { s: SURF.concrete, c: 0xa9a59c };
const DOOR: Surf = { s: SURF.door, c: 0x5a5046 };
const NW = 3.6, ND = 1.7;
const r1 = (v: number) => Math.round(v * 20) / 20;
const isEnd = (w: Wall, ws: Wall[]) => w.e.len < Math.max(...ws.map((o) => o.e.len)) - 3;
const notch = (w: Wall, ws: Wall[]) => (isEnd(w, ws) ? NW : ND);

class Face {
  k: MassSite; e: Edge; y: number; H: number; fh: number;
  constructor(k: MassSite, e: Edge) { this.k = k; this.e = e; this.y = k.mass.y0; this.H = k.mass.y1 - k.mass.y0; this.fh = r1(Math.floor(this.H / 3 / 0.05) * 0.05); }
  get m() { return this.k.m; }
  get o() { return this.k.lod === 2 ? 0.06 : 0.02; }
  P(s: number, y: number, o: number): P3 { return at(this.e, s, this.y + y, o); }
  quad(c: Surf, s0: number, s1: number, y0: number, y1: number, o: number) { this.m.paint(c).wall(this.e, s0, s1, this.y + y0, this.y + y1, s0, y0, o); }
  box(c: Surf, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number) { this.m.paint(c).ebox(this.e, s0, s1, this.y + y0, this.y + y1, o0, o1); }
  strip(c: number, n: number, bw: number, j0 = 0, o = this.o, top = this.H) {
    const s0 = c - (n * bw) / 2, s1 = c + (n * bw) / 2, fh = this.fh, sill = 1.15, h = 1.35, y0 = j0 * fh, y1 = 3 * fh;
    const id = this.k.kit.id(`os|${bw}|${fh}`, { ...this.k.detail.style.win, mode: MODE.punched, floorH: fh, w: bw, h, sill, recess: 0.06, cols: 1, rows: 2, trim: FRAME.c, trimBits: TRIM.spandrel, frame: FRAME.c, frameW: 0.06, band: 0, group: 1, accent: 0xe4e4de, uneven: 0 });
    this.m.paint({ s: SURF.plain, c: 0xe4e4de }, id, bw).wall(this.e, s0, s1, this.y + y0, this.y + y1, 0, y0, o);
    if (top > y1 + 0.02) this.quad({ s: SURF.plain, c: 0xd8d8d2 }, s0, s1, y1, top, o);
    if (this.k.lod) return;
    for (let i = 0; i <= n; i++) this.box(FRAME, s0 + i * bw - 0.05, s0 + i * bw + 0.05, y0, top, o, o + 0.05);
    for (let j = j0; j < 3; j++) for (const y of [j * fh + sill, j * fh + sill + h]) this.box(FRAME, s0, s1, y - 0.04, y + 0.04, o, o + 0.04);
    this.box(FRAME, s0, s1, top - 0.08, top, o, o + 0.04);
  }
  rail(s0: number, o0: number, s1: number, o1: number, y: number) {
    const L = Math.hypot(s1 - s0, o1 - o0), lod = this.k.lod;
    const a = this.P(s0, 0, o0), b = this.P(s1, 0, o1), e = edgeAB([a[0], a[2]], [b[0], b[2]]), f = edgeAB([b[0], b[2]], [a[0], a[2]]);
    const bar = (u0: number, u1: number, v0: number, v1: number) => { this.m.wall(e, u0, u1, this.y + v0, this.y + v1, 0, 0); this.m.wall(f, L - u1, L - u0, this.y + v0, this.y + v1, 0, 0); };
    this.m.paint(WHITE);
    if (lod === 2) { bar(0, L, y + 0.1, y + 0.95); return; }
    bar(0, L, y + 0.92, y + 1.0); bar(0, L, y + 0.08, y + 0.14);
    const n = Math.max(1, Math.round(L / (lod ? 0.4 : 0.16))), t = lod ? 0.04 : 0.02;
    for (let i = 0; i < n; i++) { const u = ((i + 0.5) / n) * L; bar(u - t, u + t, y + 0.1, y + 0.95); }
  }
}

function corner(f: Face, d: number) {
  const { k, fh, H } = f, lod = k.lod, c0 = d > 0 ? 0 : f.e.len;
  const S = (u: number) => c0 + d * u, span = (u0: number, u1: number): [number, number] => (d > 0 ? [S(u0), S(u1)] : [S(u1), S(u0)]);
  const wall = k.detail.style.wall, inner: Surf = { s: wall.s, c: shade(wall.c, 0.85) };
  const [a, b] = span(0, NW);
  f.m.paint(inner, 0, k.gr).wall(f.e, a, b, f.y - 1.5, f.y + H, a, f.y - 1.5, -ND);
  const side = (c: Surf, y0: number, y1: number) => f.m.paint(c).faceTo([f.P(S(NW), y0, 0), f.P(S(NW), y0, -ND), f.P(S(NW), y1, -ND), f.P(S(NW), y1, 0)], -d * f.e.tx, 0, -d * f.e.tz);
  side(inner, -1.5, H);
  f.m.paint({ s: SURF.plain, c: 0x6e6a5c }).faceTo([f.P(a, H, 0), f.P(b, H, 0), f.P(b, H, -ND), f.P(a, H, -ND)], 0, -1, 0);
  const [p0, p1] = span(0.05, 0.17);
  if (lod < 2) f.box(POST, p0, p1, -0.5, H, -0.17, -0.05);
  for (let j = 0; j < 3; j++) {
    const y = j * fh + 0.15;
    if (j) {
      f.box({ s: SURF.plain, c: 0xcfcfc8 }, a, b, y - 0.16, y, -ND, 0);
      f.rail(S(0.05), -0.05, S(NW), -0.05, y);
      f.rail(S(0.05), -0.05, S(0.05), -ND, y);
    } else if (lod < 2) f.box(SLAB, a, b, -1, y - 0.05, -ND, 0);
  }
  if (lod < 2) f.strip(S(1.3), 1, 1.6, 0, -ND + 0.02);
  for (let j = 0; j < 3 && lod < 2; j++) {
    const y = j * fh + 0.15, [d0, d1] = span(2.4, 3.3);
    f.quad(DOOR, d0, d1, y, y + 2.05, -ND + 0.03);
    if (!lod) { f.quad(WHITE, d0 - 0.06, d0, y, y + 2.1, -ND + 0.04); f.quad(WHITE, d1, d1 + 0.06, y, y + 2.1, -ND + 0.04); f.quad(WHITE, d0 - 0.06, d1 + 0.06, y + 2.05, y + 2.11, -ND + 0.04); }
  }
}

function longSide(f: Face, door: Door | undefined) {
  const c = f.e.len / 2, gap = 1.5, bw = 1.25, off = gap + 1.5 * bw;
  f.strip(c - off, 3, bw); f.strip(c + off, 3, bw);
  if (!door) return;
  f.strip(c, 1, 1.1, 1);
  if (!f.k.lod) f.box({ s: SURF.lamp, c: 0xffe2b0 }, door.s + 0.75, door.s + 0.9, door.ground + door.rise - f.y + 1.8, door.ground + door.rise - f.y + 2.05, 0, 0.12);
}

function endSide(f: Face) {
  const c = f.e.len / 2, R = f.k.detail.roof, top = f.H + (R.top - R.eave) * 0.55;
  f.strip(c - 0.62, 1, 1.1, 0, f.o, top); f.strip(c + 0.62, 1, 1.1, 0, f.o, top);
  corner(f, 1); corner(f, -1);
}

export default {
  id: 'osm:way/174718431',
  style(st) { st.plinthH = 0; st.cornice = 0; st.bands = false; st.feat = new Set(['no_clutter', 'no_porch', 'no_sign']); },
  arrange(_c, model) {
    const d = model.detail![0], q = model.masses[0];
    if (d.walls.length !== 4) return;
    for (const w of d.walls) {
      const n = notch(w, d.walls);
      const fit = (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });
      for (const [s0, s1] of [[0, n], [w.e.len - n, w.e.len]]) {
        fit.cuts.push({ s0, s1, y0: -1e4, y1: q.y1 + 0.01 });
        fit.portals.push({ s0, s1, top: q.y1, arch: false, trim: false, vault: 0 });
      }
    }
  },
  draw(k) {
    const ws = k.detail.walls;
    if (k.index !== 0 || ws.length !== 4) return;
    for (const w of ws) {
      const f = new Face(k, w.e);
      if (isEnd(w, ws)) endSide(f); else longSide(f, k.doors.find((o) => o.wall === w));
    }
  },
  collide(k) {
    const ws = k.detail.walls;
    if (k.index !== 0 || ws.length !== 4) return;
    const q = k.mass;
    for (const w of ws) if (isEnd(w, ws)) for (const [a, b, s] of [[0, NW, NW], [w.e.len - NW, w.e.len, w.e.len - NW]]) {
      const e = w.e;
      k.m.ebox(e, a, b, q.foot - 1.5, q.y1, -ND - 0.2, -ND);
      k.m.ebox(e, s === NW ? s : s - 0.2, s === NW ? s + 0.2 : s, q.foot - 1.5, q.y1, -ND, 0);
      k.m.ebox(e, a, b, q.y0 - 1, q.y0 + 0.1, -ND, 0);
    }
  },
} satisfies Site;
