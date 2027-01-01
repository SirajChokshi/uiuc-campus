
import { MODE, SURF, at, edgeAB, pt2, shade, type Door, type Edge, type MassSite, type P3, type Site, type Surf, type Wall, type XZ } from './_api.ts';

const GABLES = [-753.8, -737.5], BALC = [-758.8, -749.0, -742.3, -732.5];
const HW = 2.2, OUT = 0.7, RISE = 2.0;
const PALE: Surf = { s: SURF.siding, c: 0xd6cdbf };
const TAUPE: Surf = { s: SURF.plain, c: 0x7a6f66 };
const BLOCK: Surf = { s: SURF.block_split, c: 0xb3aa9a };
const RAIL: Surf = { s: SURF.metal, c: 0x2c2a29 };
const WHITE: Surf = { s: SURF.plain, c: 0xeeeeea };
const CONC: Surf = { s: SURF.concrete, c: 0xc9c6be };
const IRON: Surf = { s: SURF.metal, c: 0x2f2b28 };
const CREAM = 0xf3ead8;
const dim = (f: Surf, k: number): Surf => ({ s: f.s, c: shade(f.c, k) });

const along = (e: Edge, z: number) => (z - e.a[1]) / e.tz;

class F {
  k: MassSite; e: Edge; y: number;
  constructor(k: MassSite, e: Edge) { this.k = k; this.e = e; this.y = k.mass.y0; }
  p(s: number, h: number, o: number): P3 { return at(this.e, s, this.y + h, o); }
  q(f: Surf, a: number, b: number, lo: number, hi: number, o: number) { if (b - a > 0.01 && hi - lo > 0.01) this.k.m.paint(f).wall(this.e, a, b, this.y + lo, this.y + hi, a, lo, o); }
  face(f: Surf, pts: P3[], ds: number, dy: number, dn: number) { const e = this.e; this.k.m.paint(f).faceTo(pts, e.tx * ds + e.nx * dn, dy, e.tz * ds + e.nz * dn); }
  cheek(f: Surf, s: number, lo: number, hi: number, o0: number, o1: number, d: number) { this.face(f, [this.p(s, lo, o0), this.p(s, lo, o1), this.p(s, hi, o1), this.p(s, hi, o0)], d, 0, 0); }
  slab(f: Surf, a: number, b: number, h: number, o0: number, o1: number, d: number) { this.face(f, [this.p(a, h, o0), this.p(b, h, o0), this.p(b, h, o1), this.p(a, h, o1)], 0, d, 0); }
  box(f: Surf, a: number, b: number, lo: number, hi: number, o0: number, o1: number) {
    if (b - a < 0.01 || hi - lo < 0.01) return;
    this.q(f, a, b, lo, hi, o1);
    if (this.k.lod === 2) return;
    this.cheek(f, a, lo, hi, o0, o1, -1); this.cheek(f, b, lo, hi, o0, o1, 1);
    if (this.k.lod === 1 && o1 - o0 < 0.2) return;
    this.slab(f, a, b, hi, o0, o1, 1); this.slab(f, a, b, lo, o0, o1, -1);
  }
  glazed(a: number, b: number, lo: number, hi: number, o: number, rail?: number) {
    const k = this.k;
    k.pane(this.e, a, b, this.y + lo, this.y + hi, o, { ...k.detail.style.win, frame: WHITE.c });
    if (k.lod > 0) return;
    const c = (a + b) / 2;
    this.box(WHITE, c - 0.04, c + 0.04, lo, hi, o, o + 0.05);
    if (rail !== undefined) this.box(WHITE, a, b, rail - 0.04, rail + 0.04, o, o + 0.05);
  }
  casing(f: Surf, a: number, b: number, lo: number, hi: number, o: number, t = 0.12, d = 0.1) {
    if (this.k.lod === 2) return;
    this.box(f, a - t, a, lo, hi, o, o + d); this.box(f, b, b + t, lo, hi, o, o + d);
    this.box(f, a - t, b + t, hi, hi + t, o, o + d);
  }
}

function gable(f: F, c: number, out: number, wall: Surf, rise: number, reach: number) {
  const k = f.k, top = k.mass.y1 - f.y, a = c - HW, b = c + HW, lod = k.lod;
  f.face(wall, [f.p(a, top - 0.02, out), f.p(b, top - 0.02, out), f.p(c, top + rise, out)], 0, 0, 1);
  const R = k.detail.style.roof, pitch = rise / HW, ov = 0.45, front = out + reach, backO = -6.2, lift = 0.08;
  for (const d of [-1, 1]) {
    const s = c + d * (HW + ov), lo = top - ov * pitch + lift, hi = top + rise + lift;
    const up = [f.p(s, lo, front), f.p(c, hi, front), f.p(c, hi, backO), f.p(s, lo, backO)];
    f.face(R, up, d * pitch, 1, 0);
    if (lod < 2) {
      const dn = up.map((p): P3 => [p[0], p[1] - 0.2, p[2]]);
      f.face(dim(TAUPE, 0.85), dn, -d * pitch, -1, 0);
      f.face(TAUPE, [up[0], up[1], dn[1], dn[0]], 0, 0, 1);
      f.face(TAUPE, [up[0], up[3], dn[3], dn[0]], d, 0, 0);
      f.face(wall, [f.p(c + d * HW, top - 0.05, out), f.p(c, top + rise - 0.05, out), f.p(c, hi - 0.1, out), f.p(c + d * HW, top + 0.02, out)], 0, 0, 1);
    }
  }
  if (lod === 2) return;
  const n = lod ? 6 : 12, vh = top + rise * 0.36;
  const disc = (r: number, o: number) => Array.from({ length: n }, (_, i) => f.p(c + Math.cos((i / n) * 6.2832) * r, vh + Math.sin((i / n) * 6.2832) * r, o));
  if (lod === 0) f.face(TAUPE, disc(0.36, out + 0.03), 0, 0, 1);
  f.face({ s: SURF.louver, c: 0x5f574f }, disc(0.27, out + 0.06), 0, 0, 1);
  if (reach < 0.6) return;
  const t = front - 0.2, m = k.m.paint(TAUPE), tie = top + 0.15;
  if (lod === 0) {
    m.beam(f.p(a + 0.1, tie, t), f.p(b - 0.1, tie, t), 0.16);
    m.beam(f.p(c, tie, t), f.p(c, top + rise - 0.1, t), 0.14);
    for (const d of [-1, 1]) {
      m.beam(f.p(c, tie + 0.1, t), f.p(c + d * 1.05, top + rise - 1.05 * pitch - 0.1, t), 0.12);
      m.beam(f.p(c + d * (HW - 0.15), top - 0.7, out), f.p(c + d * (HW - 0.15), tie, t), 0.12);
    }
  } else f.q(TAUPE, a + 0.1, b - 0.1, tie - 0.08, tie + 0.08, t);
}

function sign(f: F, text: string, c: number, h: number, w: number, ht: number, o: number, serif: boolean) {
  f.box(dim(TAUPE, 0.8), c - w / 2 - 0.06, c + w / 2 + 0.06, h - ht / 2 - 0.06, h + ht / 2 + 0.06, o, o + 0.06);
  f.box(IRON, c - w / 2, c + w / 2, h - ht / 2, h + ht / 2, o + 0.06, o + 0.08);
  if (f.k.lod === 0) f.k.signs.push({ text, p: f.p(c, h, o + 0.095), nx: f.e.nx, nz: f.e.nz, w, h: ht, fg: CREAM, bg: IRON.c, serif, lit: true });
}

function entrance(f: F, d: Door, a: number, b: number) {
  const k = f.k, lod = k.lod, fl = d.ground + d.rise - f.y, l = d.s - d.w / 2, r = d.s + d.w / 2;
  sign(f, '208', (a + 0.3 + l - 0.12) / 2, fl + 1.7, 0.64, 0.4, OUT, false);
  if (lod === 0) {
    const s = (r + 0.12 + b - 0.3) / 2;
    f.box({ s: SURF.metal, c: 0x9a9c9c }, s - 0.09, s + 0.09, fl + 1.15, fl + 1.47, OUT, OUT + 0.05);
    f.q(IRON, s - 0.05, s + 0.05, fl + 1.2, fl + 1.32, OUT + 0.055);
  }
  if (lod === 2) return;
  const G = (s: number, o: number, up: number): P3 => { const p = at(f.e, s, 0, o); return [p[0], k.groundY(p[0], p[2]) + up, p[2]]; };
  const w = 0.85, end = (at(f.e, d.s, 0)[0] - 423.3) / -f.e.nx, o0 = OUT + 0.6, up = 0.03;
  const n = lod ? 1 : 3;
  for (let i = 0; i < n; i++) {
    const p = o0 + ((end - o0) * i) / n, q = o0 + ((end - o0) * (i + 1)) / n - (lod ? 0 : 0.015);
    f.face(CONC, [G(d.s - w, p, up), G(d.s + w, p, up), G(d.s + w, q, up), G(d.s - w, q, up)], 0, 1, 0);
  }
  for (const s of [-1, 1]) f.face(dim(CONC, 0.85), [G(d.s + s * w, o0, -0.2), G(d.s + s * w, end, -0.2), G(d.s + s * w, end, up), G(d.s + s * w, o0, up)], s, 0, 0);
  if (lod === 0) f.face(dim(CONC, 0.7), [G(d.s - w, o0, up - 0.01), G(d.s + w, o0, up - 0.01), G(d.s + w, end, up - 0.01), G(d.s - w, end, up - 0.01)], 0, 1, 0);
}

function bay(f: F, c: number, door?: Door) {
  const k = f.k, top = k.mass.y1 - f.y, a = c - HW, b = c + HW, lod = k.lod;
  const side = dim(PALE, 0.95);
  const gap = door ? door.w / 2 + 0.14 : 0, mid = door ? door.s : c;
  if (lod < 2) {
    f.box(BLOCK, a - 0.02, mid - gap, -0.6, 0.85, 0, OUT + 0.03);
    f.box(BLOCK, mid + gap, b + 0.02, -0.6, 0.85, 0, OUT + 0.03);
    f.box(BLOCK, a - 0.03, a + 0.3, 0.85, 2.85, 0, OUT + 0.04);
    f.box(BLOCK, b - 0.3, b + 0.03, 0.85, 2.85, 0, OUT + 0.04);
  }
  f.box(TAUPE, a - 0.05, b + 0.05, 2.85, 3.25, 0, OUT + 0.07);
  if (door) entrance(f, door, a, b);

  const nw = door ? 0.9 : 0.8, n0 = c - nw, n1 = c + nw, h0 = door ? 4.05 : 3.55, h1 = door ? 5.95 : 5.8, up = 6.0, back = 0.3;
  if (lod === 2) { f.q(PALE, a, b, 3.25, up, OUT); k.pane(f.e, n0, n1, f.y + h0, f.y + h1, OUT + 0.04, k.detail.style.win, MODE.punched); }
  else {
    f.q(PALE, a, n0, 3.25, up, OUT); f.q(PALE, n1, b, 3.25, up, OUT); f.q(PALE, n0, n1, 3.25, h0, OUT); f.q(PALE, n0, n1, h1, up, OUT);
    const dark = dim(PALE, 0.75);
    f.cheek(dark, n0, h0, h1, back, OUT, 1); f.cheek(dark, n1, h0, h1, back, OUT, -1);
    f.slab(dark, n0, n1, h1, back, OUT, -1); f.slab(TAUPE, n0, n1, h0, back, OUT, 1);
    f.glazed(n0, n1, h0, h1, back, h1 - 0.5);
    f.casing(TAUPE, n0, n1, h0, h1, OUT, 0.1, 0.05);
    f.box(TAUPE, n0 - 0.14, n1 + 0.14, h0 - 0.08, h0, OUT, OUT + 0.1);
    f.box(TAUPE, a - 0.06, a + 0.1, 3.25, top, 0, OUT + 0.05); f.box(TAUPE, b - 0.1, b + 0.06, 3.25, top, 0, OUT + 0.05);
    f.box(TAUPE, a - 0.04, b + 0.04, 6.05, 6.22, 0, OUT + 0.04);
  }
  f.cheek(side, a, 3.25, up, 0, OUT, -1); f.cheek(side, b, 3.25, up, 0, OUT, 1);
  if (door) sign(f, 'The Foundry', c, 3.61, 3.1, 0.52, OUT, true);
  gable(f, c, OUT, PALE, RISE, 0.9);
}

function balcony(f: F, c: number) {
  const k = f.k, lod = k.lod, hw = 1.6, fl = 3.25, straight = 0.8, bow = 0.6, n = lod === 0 ? 8 : lod === 1 ? 4 : 2;
  const wall = k.detail.style.wall;
  f.glazed(c - 1.0, c + 1.0, fl, fl + 2.15, 0.03);
  f.casing(TAUPE, c - 1.0, c + 1.0, fl, fl + 2.15, 0, 0.13, 0.14);
  const arc: XZ[] = [];
  for (let i = 0; i <= n; i++) { const u = -1 + (2 * i) / n; arc.push([c + u * hw, straight + bow * (1 - u * u)]); }
  const ring: XZ[] = [[c - hw, 0], ...arc, [c + hw, 0]];
  const lo = fl - 0.32;
  f.face(dim(TAUPE, 0.9), ring.map(([s, o]) => f.p(s, fl, o)), 0, 1, 0);
  f.face(dim(TAUPE, 0.75), ring.map(([s, o]) => f.p(s, lo, o)), 0, -1, 0);
  for (let i = 0; i + 1 < ring.length; i++) {
    const e = edgeAB(pt2(f.e, ...ring[i]), pt2(f.e, ...ring[i + 1]));
    k.m.paint(TAUPE).wall(e, 0, e.len, f.y + lo, f.y + fl, 0, 0);
  }
  for (const d of [-1, 1]) {
    const s = c + d * hw;
    f.box(wall, Math.min(s, s - d * 0.12), Math.max(s, s - d * 0.12), fl, fl + 1.1, 0, straight);
    if (lod === 0) f.box(TAUPE, Math.min(s + d * 0.02, s - d * 0.14), Math.max(s + d * 0.02, s - d * 0.14), fl + 1.1, fl + 1.17, 0, straight + 0.02);
  }
  const rails = lod === 0 ? [0.2, 0.4, 0.6, 0.8, 1.0] : lod === 1 ? [0.35, 0.7, 1.0] : [0.9];
  for (let i = 0; i < n; i++) {
    const e = edgeAB(pt2(f.e, arc[i][0], arc[i][1] - 0.05), pt2(f.e, arc[i + 1][0], arc[i + 1][1] - 0.05)), r = edgeAB(e.b, e.a);
    for (const h of rails) {
      const t = lod === 0 ? (h === 1 ? 0.035 : 0.02) : 0.04;
      k.m.paint(RAIL).wall(e, 0, e.len, f.y + fl + h - t, f.y + fl + h + t, 0, 0);
      if (lod < 2) k.m.wall(r, 0, r.len, f.y + fl + h - t, f.y + fl + h + t, 0, 0);
      if (lod === 0 && h === 1) k.m.faceTo([at(e, 0, f.y + fl + h + t, 0.02), at(e, e.len, f.y + fl + h + t, 0.02), at(e, e.len, f.y + fl + h + t, -0.04), at(e, 0, f.y + fl + h + t, -0.04)], 0, 1, 0);
    }
    if (lod === 0 && i % 4 === 0 && i) { const p = at(e, 0, 0); k.m.box(p[0], f.y + fl, p[2], 0.05, 1.02, 0.05, e.tx, e.tz, 3); }
  }
}

function plant(k: MassSite) {
  if (k.lod === 2) return;
  const m = k.m, x = 438.4, z = -745.6, L = 12.4, W = 1.7, R = k.detail.roof;
  const hi = R.heightAt(x - W / 2, z), lo = R.heightAt(x + W / 2, z), deck = hi - 0.12;
  m.paint({ s: SURF.membrane, c: 0x4c4a48 }).box(x, lo - 0.2, z, W, deck - lo + 0.2, L);
  const curb: Surf = { s: SURF.metal, c: 0x625e5a };
  m.paint(curb).box(x + W / 2, lo - 0.2, z, 0.1, deck - lo + 0.75, L + 0.1);
  m.box(x - W / 2, deck - 0.2, z, 0.1, 0.75, L + 0.1);
  for (const d of [-1, 1]) m.box(x, lo - 0.2, z + d * L / 2, W, deck - lo + 0.75, 0.1);
  if (k.lod === 1) { m.paint({ s: SURF.louver, c: 0x77787a }).box(x, deck, z, 0.8, 0.5, L - 0.8, 1, 0, 1); return; }
  for (let i = 0; i < 10; i++) {
    const zz = z - 5.4 + i * 1.2;
    m.paint({ s: SURF.louver, c: 0x7d7f80 }).box(x, deck, zz, 0.78, 0.5, 0.78, 1, 0, 1);
    m.paint({ s: SURF.metal, c: 0x2e3032 }).cyl(x, deck + 0.5, zz, 0.3, 0.3, 0.02, 8);
  }
}

const sides = (k: MassSite) => k.detail.walls.filter((w) => !w.ring && Math.abs(w.e.nx) > 0.9 && w.e.len > 20);
const doorIn = (k: MassSite, w: Wall, c: number) => k.doors.find((o) => o.wall === w && Math.abs(o.s - c) < HW + 0.5);

export default {
  id: 'osm:way/556890508',
  keepCorrections: true,
  draw(k) {
    if (k.index !== 0) return;
    for (const w of sides(k)) {
      const f = new F(k, w.e);
      for (const z of GABLES) {
        const c = along(w.e, z);
        if (w.e.nx < 0) bay(f, c, doorIn(k, w, c));
        else gable(f, c, 0.02, k.detail.style.wall, 1.6, 0.55);
      }
      if (w.e.nx < 0) for (const z of BALC) balcony(f, along(w.e, z));
    }
    plant(k);
  },
  collide(k) {
    if (k.index !== 0) return;
    for (const w of sides(k)) if (w.e.nx < 0) for (const z of GABLES) {
      const c = along(w.e, z);
      if (!doorIn(k, w, c)) k.m.ebox(w.e, c - HW, c + HW, k.mass.y0 - 0.5, k.mass.y0 + 3, 0, OUT);
    }
  },
} satisfies Site;
