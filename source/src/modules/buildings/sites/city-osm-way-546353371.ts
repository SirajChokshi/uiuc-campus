import * as D from './_city-0-kit.ts';
import { MODE, SURF, at, edgeAB, pt2, shade, type Edge, type MassSite, type P3, type Site, type Surf, type Wall, type Win } from './_api.ts';

const S = (c: number, s: number = SURF.plain): Surf => ({ c, s });
type Q = [number, number];

class F {
  k: MassSite; e: Edge; y0: number; gap: number;
  constructor(k: MassSite, e: Edge, y0: number) { this.k = k; this.e = e; this.y0 = y0; this.gap = [0.015, 0.04, 0.1][k.lod] ?? 0.1; }
  get near() { return this.k.lod === 0; }
  p(u: number, v: number, o = 0): P3 { return at(this.e, u, this.y0 + v, o); }
  ux(x: number) { return (x - this.e.a[0]) / this.e.tx; }
  uz(z: number) { return (z - this.e.a[1]) / this.e.tz; }
  face(c: Surf, pts: [number, number, number][], du: number, dv: number, dout: number) {
    const e = this.e;
    this.k.m.paint(c).faceTo(pts.map(([u, v, o]) => this.p(u, v, o)), e.tx * du + e.nx * dout, dv, e.tz * du + e.nz * dout);
  }
  flat(c: Surf, u0: number, u1: number, v0: number, v1: number, o = this.gap) { this.k.m.paint(c).wall(this.e, u0, u1, this.y0 + v0, this.y0 + v1, u0, v0, o); }
  box(c: Surf, u0: number, u1: number, v0: number, v1: number, o0: number, o1: number, back = o0 > 0.02) {
    const m = this.k.m.paint(c), e = this.e, y0 = this.y0 + v0, y1 = this.y0 + v1;
    m.wall(e, u0, u1, y0, y1, u0, v0, o1);
    const q = (a: P3, b: P3, cc: P3, d: P3, x: number, y: number, z: number) => m.faceTo([a, b, cc, d], x, y, z);
    if (back) q(this.p(u0, v0, o0), this.p(u1, v0, o0), this.p(u1, v1, o0), this.p(u0, v1, o0), -e.nx, 0, -e.nz);
    q(this.p(u0, v1, o0), this.p(u1, v1, o0), this.p(u1, v1, o1), this.p(u0, v1, o1), 0, 1, 0);
    q(this.p(u0, v0, o0), this.p(u1, v0, o0), this.p(u1, v0, o1), this.p(u0, v0, o1), 0, -1, 0);
    q(this.p(u0, v0, o0), this.p(u0, v0, o1), this.p(u0, v1, o1), this.p(u0, v1, o0), -e.tx, 0, -e.tz);
    q(this.p(u1, v0, o0), this.p(u1, v0, o1), this.p(u1, v1, o1), this.p(u1, v1, o0), e.tx, 0, e.tz);
  }
  slab(c: Surf, pts: Q[], o0: number, o1: number, sides = true) {
    this.face(c, pts.map(([u, v]) => [u, v, o1]), 0, 0, 1);
    if (!sides) return;
    let cu = 0, cv = 0;
    for (const [u, v] of pts) { cu += u / pts.length; cv += v / pts.length; }
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      this.face(c, [[a[0], a[1], o0], [b[0], b[1], o0], [b[0], b[1], o1], [a[0], a[1], o1]], (a[0] + b[0]) / 2 - cu, (a[1] + b[1]) / 2 - cv, 0);
    }
  }
  cyl(c: Surf, u: number, o: number, v0: number, v1: number, r0: number, r1 = r0, n = 10) {
    const [x, z] = pt2(this.e, u, o);
    this.k.m.paint(c).cyl(x, this.y0 + v0, z, r0, r1, v1 - v0, n);
  }
  bar(c: Surf, a: [number, number, number], b: [number, number, number], w: number) { this.k.m.paint(c).beam(this.p(...a), this.p(...b), w); }
  pane(u0: number, u1: number, v0: number, v1: number, frame: number, o = this.gap, two = true) {
    const win: Win = { ...this.k.detail.style.win, frame };
    this.k.pane(this.e, u0, u1, this.y0 + v0, this.y0 + v1, o, win, two ? undefined : 1);
  }
  glaze(u0: number, u1: number, v0: number, v1: number, frame: number, cols = 1, rows = 2, o = this.gap, mode: number = MODE.punched, wall: Surf = S(frame)) {
    const w = Math.round((u1 - u0) * 10) / 10, h = Math.round((v1 - v0) * 10) / 10, base = this.k.detail.style.win;
    const id = this.k.kit.id(`s${w}|${h}|${frame}|${base.room}|${cols}|${rows}|${mode}`, { mode, floorH: h, w, h, sill: 0, recess: 0.05, cols, rows, trim: frame, trimBits: 0, frame, frameW: 0.07, seed: 3, lit: 0.6, room: base.room, band: 0, glass: 0x2e3a40, group: 1, shutter: 0, accent: 0, lift: h < 1.6 ? 0.9 : 0.25 });
    this.k.m.paint(wall, id, u1 - u0).wall(this.e, u0, u1, this.y0 + v0, this.y0 + v1, 0, 0, o);
  }
  frame(c: Surf, u0: number, u1: number, v0: number, v1: number, t: number, o: number, d: number, sill = 0.04) {
    if (this.k.lod > 1) return;
    if (!this.near) {
      const q = o + this.gap * 0.5;
      this.flat(c, u0 - t, u0, v0 - t, v1 + t, q); this.flat(c, u1, u1 + t, v0 - t, v1 + t, q);
      this.flat(c, u0, u1, v1, v1 + t, q); this.flat(c, u0, u1, v0 - t, v0, q); return;
    }
    this.box(c, u0 - t, u0, v0, v1, o, o + d, false); this.box(c, u1, u1 + t, v0, v1, o, o + d, false);
    this.box(c, u0 - t, u1 + t, v1, v1 + t, o, o + d, false);
    this.box(c, u0 - t - sill, u1 + t + sill, v0 - t * 0.7, v0, o, o + d + sill, false);
  }
  window(u: number, v: number, w: number, h: number, trim: Surf, frame: number, t = 0.12, d = 0.1) {
    const a = u - w / 2, b = u + w / 2;
    this.pane(a, b, v, v + h, frame, this.gap, w > 1.1);
    if (this.k.lod > 1) return;
    if (!this.near) { this.flat(trim, a - t, b + t, v - t, v + h + t, this.gap * 0.5); return; }
    this.box(trim, a - t, a, v, v + h, 0, d); this.box(trim, b, b + t, v, v + h, 0, d);
    this.box(trim, a - t, b + t, v + h, v + h + t, 0, d);
    this.box(trim, a - t - 0.04, b + t + 0.04, v - t, v, 0, d + 0.05);
  }
}
const wallFacing = (k: MassSite, nx: number, nz: number): Wall | undefined =>
  k.detail.walls.filter((w) => !w.ring && w.e.nx * nx + w.e.nz * nz > 0.9).sort((a, b) => b.e.len - a.e.len)[0];
const arc = (u: number, v: number, r: number, n: number, a0 = 0, a1 = Math.PI, rv = r): Q[] =>
  Array.from({ length: n + 1 }, (_, i) => { const t = a0 + ((a1 - a0) * i) / n; return [u + Math.cos(t) * r, v + Math.sin(t) * rv] as Q; });

const WHITE = S(0xf2f2ee), FR = 0xf0f0ec, DECK = S(0x8d8f90, SURF.wood), BRICK = S(0x6a4a3e, SURF.brick2);
const A = 0.1, B = 8.0, DEP = 2.3, STEP0 = 0.5, STEP1 = 1.9;

function sash(f: F, w: Wall, u: number, v: number, wd: number, h: number, cols = 1) {
  f.glaze(u - wd / 2, u + wd / 2, v, v + h, FR, cols, 2);
  D.surround(f.k, D.opening(w, u - wd / 2, u + wd / 2, f.y0 + v, f.y0 + v + h), { sill: 'wood', head: 'cap', casing: 0.11, color: WHITE });
}
const stairs = (k: MassSite, w: Wall, y: number) =>
  D.steps(k, w, { s0: STEP0, s1: STEP1, top: k.model.base + y, out: DEP, landing: 0, rails: 'both', rail: 'picket', railColor: WHITE, color: S(0xc4c4c0) });

function rail(f: F, a: Q, b: Q, y: number) {
  const lod = f.k.lod; if (lod > 1) return;
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.2) return;
  const P = (t: number, v: number): [number, number, number] => [a[0] + (b[0] - a[0]) * t, v, a[1] + (b[1] - a[1]) * t];
  f.bar(WHITE, P(0, y + 0.85), P(1, y + 0.85), 0.07);
  f.bar(WHITE, P(0, y + 0.1), P(1, y + 0.1), 0.06);
  const n = Math.floor(L / (f.near ? 0.16 : 0.8)), du = ((b[0] - a[0]) / L) * 0.022, dO = ((b[1] - a[1]) / L) * 0.022;
  for (let i = 1; i < n; i++) {
    const [u, , o] = P(i / n, 0);
    const q: [number, number, number][] = [[u - du, y + 0.1, o - dO], [u + du, y + 0.1, o + dO], [u + du, y + 0.85, o + dO], [u - du, y + 0.85, o - dO]];
    f.face(WHITE, q, -dO, 0, du); f.face(WHITE, q, dO, 0, -du);
  }
}

function post(f: F, u: number, o: number, y0: number, y1: number) {
  if (f.k.lod === 2) { f.box(WHITE, u - 0.15, u + 0.15, y0, y1, o - 0.15, o + 0.15); return; }
  const n = f.near ? 12 : 6;
  f.cyl(WHITE, u, o, y0, y1, 0.19, 0.15, n);
  if (!f.near) return;
  f.box(WHITE, u - 0.24, u + 0.24, y0, y0 + 0.12, o - 0.24, o + 0.24);
  f.cyl(WHITE, u, o, y0 + 0.12, y0 + 0.24, 0.23, 0.2, n);
  f.cyl(WHITE, u, o, y1 - 0.2, y1 - 0.1, 0.16, 0.22, n);
  f.box(WHITE, u - 0.24, u + 0.24, y1 - 0.1, y1, o - 0.24, o + 0.24);
}

function porch(f: F, w: Wall, y: number, roof: Surf) {
  const lod = f.k.lod, top = y + 2.6, eave = top + 0.3, O = DEP - 0.25;
  f.box(BRICK, A, B, -0.6, y - 0.08, 0, DEP);
  f.box(DECK, A - 0.03, B + 0.03, y - 0.08, y, 0, DEP + 0.03);
  const cols = [0.35, 2.1, 4.9, 7.75];
  for (const u of cols) post(f, u, O, y, top);
  f.box(WHITE, A, B, top + 0.12, eave, 0, DEP + 0.05);
  f.box(WHITE, A + 0.1, B - 0.1, top, top + 0.12, O - 0.14, O + 0.14);
  if (f.near) for (const u of [cols[0], cols[3]]) f.box(WHITE, u - 0.14, u + 0.14, top, top + 0.12, 0, O - 0.14);
  if (lod < 2) f.box(WHITE, A - 0.12, B + 0.12, eave - 0.08, eave + 0.06, 0, DEP + 0.2);
  const l = A - 0.15, r = B + 0.15, o = DEP + 0.22, hi = eave + 0.95, k = 2.0;
  f.face(roof, [[l, eave + 0.05, o], [r, eave + 0.05, o], [r - k, hi, 0], [l + k, hi, 0]], 0, 1, 0.5);
  f.face(roof, [[l, eave + 0.05, 0], [l, eave + 0.05, o], [l + k, hi, 0]], -0.5, 1, 0);
  f.face(roof, [[r, eave + 0.05, 0], [r, eave + 0.05, o], [r - k, hi, 0]], 0.5, 1, 0);
  rail(f, [cols[1], O], [cols[2], O], y); rail(f, [cols[2], O], [cols[3], O], y);
  rail(f, [cols[3], O], [cols[3], 0.05], y); rail(f, [cols[0], O], [cols[0], 0.05], y);
  stairs(f.k, w, y);
}

function front(k: MassSite) {
  const w = wallFacing(k, 0, 1); if (!w) return;
  const door = k.doors.find((d) => d.main);
  const f = new F(k, w.e, k.model.base), L = w.e.len, H = k.mass.y1 - k.model.base;
  const y = door ? door.ground + door.rise - k.model.base : 0.7;
  const st = k.detail.style;
  D.budget(k, Infinity);
  porch(f, w, y, st.roof);
  D.entrance(k, door, { kind: 'casing', color: WHITE });
  sash(f, w, 2.0, y + 0.75, 0.85, 1.65);
  sash(f, w, 6.2, y + 0.75, 1.7, 1.65, 2);
  sash(f, w, 2.1, 4.85, 0.85, 1.6); sash(f, w, 6.1, 4.85, 0.85, 1.6);
  const c = L / 2, v = H + 0.45;
  f.glaze(c - 0.45, c + 0.45, v, v + 1.8, FR, 1, 2, f.gap, MODE.arched, st.wall);
  for (const s of [-1, 1]) {
    const u = c + s * 0.85;
    f.glaze(u - 0.2, u + 0.2, v, v + 1.25, FR, 1, 2);
    f.frame(WHITE, u - 0.2, u + 0.2, v, v + 1.25, 0.08, 0, 0.06, 0);
  }
  if (k.lod < 2) {
    const n = f.near ? 8 : 4, i0 = arc(c, v + 1.3, 0.45, n), i1 = arc(c, v + 1.3, 0.57, n);
    for (let i = 0; i < n; i++) f.slab(WHITE, [i0[i], i0[i + 1], i1[i + 1], i1[i]], 0, 0.07, f.near);
    for (const s of [-1, 1]) f.box(WHITE, c + s * 0.51 - 0.06, c + s * 0.51 + 0.06, v, v + 1.3, 0, 0.07);
    f.box(WHITE, c - 1.2, c + 1.2, v - 0.1, v, 0, 0.12);
    const p0 = H - 0.05, p1 = H + 0.3, o = 0.45;
    f.face(st.roof, [[-0.3, p0, o], [L + 0.3, p0, o], [L - 0.3, p1, 0], [0.3, p1, 0]], 0, 1, 1);
    f.box(WHITE, -0.3, L + 0.3, p0 - 0.16, p0, 0, o);
    f.box(WHITE, 0, L, p0 - 0.4, p0 - 0.16, 0, 0.05);
    for (const u of [0, L - 0.16]) f.box(WHITE, u, u + 0.16, 0.7, p0 - 0.4, 0, 0.04);
    f.glaze(c - 0.3, c + 0.3, H + 2.75, H + 3.05, FR, 2, 1);
  }
  k.m.paint(S(0x9a6a58, SURF.brick)).box(-737.6, k.mass.y1 + 1.5, -893.4, 0.7, 2.6, 0.7);
  if (k.lod < 2) k.m.paint(S(0x8f8b83, SURF.concrete)).box(-737.6, k.mass.y1 + 4.1, -893.4, 0.85, 0.12, 0.85, 1, 0, 0);
}

function wing(k: MassSite) {
  const w = wallFacing(k, 0, 1); if (!w) return;
  const f = new F(k, w.e, k.model.base), L = w.e.len;
  D.budget(k, Infinity);
  sash(f, w, L - 1.2, 1.45, 0.85, 1.65); sash(f, w, L - 1.2, 4.6, 0.85, 1.7);
  if (k.lod < 2) f.box(WHITE, L - 0.16, L, 0.7, k.mass.y1 - k.model.base, 0, 0.04);
}

export default {
  id: 'osm:way/546353371',
  keepCorrections: true,
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'main' });
    for (const d of model.doors ?? []) if (d.main) { d.ground += d.rise; d.rise = 0; }
  },
  draw(k) {
    if (k.mass.part === 0) front(k);
    else if (k.mass.part === 1) wing(k);
    if (k.lod === 0) D.eaves(k, D.outerWalls(k).filter((w) => w.e.nz < 0.9), { frieze: 0.25, color: WHITE });
  },
  collide(k) {
    if (k.mass.part !== 0) return;
    const w = wallFacing(k, 0, 1), door = k.doors.find((d) => d.main); if (!w || !door) return;
    const f = new F(k, w.e, k.model.base), y = door.ground + door.rise - k.model.base, O = DEP - 0.25;
    f.box(DECK, A, B, -0.6, y, 0, DEP);
    f.box(WHITE, 2.0, B, y, y + 1, O - 0.1, O + 0.1);
    for (const u of [0.35, 7.75]) f.box(WHITE, u - 0.1, u + 0.1, y, y + 1, 0, O);
    stairs(k, w, y);
  },
} satisfies Site;
