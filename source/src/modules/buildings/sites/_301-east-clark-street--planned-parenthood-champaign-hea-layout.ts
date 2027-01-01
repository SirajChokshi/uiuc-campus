
import { compassOf } from '../model.ts';
import { cover, cutSpans, linings, piece, type Piece } from '../carve.ts';
import type { Cut } from '../mesh.ts';
import { depthOf } from '../realism/facades.ts';
import { drawPlaced, place, type WindowOpts } from '../realism/mf-craft-windows.ts';
import { SiteKit, type KitWall, type KitWindow } from '../realism/mf-site-kit.ts';
import { MODE, TRIM, at, cloneStyle, edgeAB, material, pt2, shade, type City, type Detail, type Edge, type Mass, type MassSite, type MeshBuf, type P3, type Model, type Reg, type XZ, type Site, type Style, type Surf, type Wall, type Win } from './_api.ts';

export interface Look {
  frame?: number; frameW?: number; cols?: number; rows?: number; recess?: number; lit?: number;
    hung?: boolean;
    trim?: number; trimColor?: number;
    wall?: Surf;
    tag?: string;
}
export type Laid1 = KitWindow & { depth: number; tag?: string };

interface Patch { s0: number; s1: number; y0: number; y1: number; id: number; bw: number; fh: number; wall: Surf; n: number }
interface Box4 { s0: number; s1: number; y0: number; y1: number }
const r2 = (v: number) => Math.round(v * 100) / 100;
const PAD = 0.06;
type P2 = [number, number];
function clip(p: P2[], f: (q: P2) => number): P2[] {
  const out: P2[] = [];
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length], u = f(a), v = f(b);
    if (u >= 0) out.push(a);
    if ((u >= 0) !== (v >= 0)) { const t = u / (u - v); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  });
  return out;
}
function minus(p: P2[], h: Box4): P2[][] {
  if (p.every((q) => q[0] <= h.s0) || p.every((q) => q[0] >= h.s1) || p.every((q) => q[1] <= h.y0) || p.every((q) => q[1] >= h.y1)) return [p];
  const mid = clip(clip(p, (q) => q[0] - h.s0), (q) => h.s1 - q[0]);
  return [clip(p, (q) => h.s0 - q[0]), clip(p, (q) => q[0] - h.s1), clip(mid, (q) => h.y0 - q[1]), clip(mid, (q) => q[1] - h.y1)].filter((q) => q.length > 2);
}

const fitOf = (w: Wall) => (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });

export class Face {
  readonly L: Layout; readonly wall: Wall; readonly mass: Mass; readonly detail: Detail; readonly mi: number;
  readonly e: Edge; readonly len: number; readonly side: string; readonly bottom: number; readonly top: number;
  readonly patches: Patch[] = [];
  readonly wins: Laid1[] = [];
    niche?: Box4 & { host: Face; out: number; surf: Surf; cheek: Surf };
  readonly niches: Face[] = [];
    private lofted: P2[][] = [];
  private loftSurf?: Surf;
  private raised = false;
  private holes: Cut[] = [];
  private trims: Cut[] = [];
  private coats: (Box4 & { surf: Surf })[] = [];
  look: Look;
  constructor(L: Layout, mi: number, wall: Wall, e = wall.e, bottom?: number, top?: number) {
    this.L = L; this.mi = mi; this.wall = wall; this.mass = L.m.masses[mi]; this.detail = L.m.detail![mi];
    this.e = e; this.len = e.len; this.side = compassOf(e.nx, e.nz);
    this.bottom = bottom ?? this.mass.y0 - L.m.base; this.top = top ?? this.mass.y1 - L.m.base; this.look = L.look;
  }
  get cuts(): Cut[] { return this.niche ? this.holes : fitOf(this.wall).cuts; }
  get finish() { return this.niche?.surf ?? this.wall.style.wall; }
  get out() { return this.niche?.out ?? 0; }
  s(x: number, z: number) { return (x - this.e.a[0]) * this.e.tx + (z - this.e.a[1]) * this.e.tz; }
  t(v: number) { return Math.abs(this.e.tx) > Math.abs(this.e.tz) ? this.s(v, this.e.a[1]) : this.s(this.e.a[0], v); }
  get doors() { return this.niche ? [] : (this.L.m.doors ?? []).filter((d) => d.wall === this.wall); }
  foot(s: number) {
    if (this.niche) return this.bottom;
    const r = this.wall.runs.find((q) => q.s0 <= s && q.s1 >= s);
    return r ? Math.max(this.bottom, r.hide - this.L.m.base) : this.top;
  }

  loft(surf?: Surf) {
    const r = this.detail.roof, e = this.e, B = this.L.m.base;
    const mine = r.walls.filter((g) => g.e.nx * e.nx + g.e.nz * e.nz > 0.95 && Math.abs((g.e.a[0] - e.a[0]) * e.nx + (g.e.a[1] - e.a[1]) * e.nz) < 0.3);
    if (!mine.length) return this;
    this.lofted = mine.map((g) => g.pts.map((p): P2 => [this.s(p[0], p[2]), p[1] - B]));
    this.loftSurf = surf ?? mine[0].surf ?? this.finish;
    this.detail.roof = { ...r, walls: r.walls.filter((g) => !mine.includes(g)) };
    return this;
  }
  private skinUp(b: MeshBuf, ps: P2[][], gr: number) {
    const e = this.e, B = this.L.m.base;
    b.paint(this.loftSurf!, 0, gr);
    for (const p of ps) {
      let area = 0;
      p.forEach((a, i) => { const c = p[(i + 1) % p.length]; area += a[0] * c[1] - c[0] * a[1]; });
      if (Math.abs(area) < 1e-5) continue;
      const v0 = b.nv;
      for (const [s, y] of area > 0 ? p : [...p].reverse()) b.v(e.a[0] + e.tx * s, y + B, e.a[1] + e.tz * s, e.nx, 0, e.nz, s, y + B - this.mass.y0);
      for (let i = 1; i < p.length - 1; i++) b.tri(v0, v0 + i, v0 + i + 1);
    }
  }
  gable(pts: P2[], surf = this.finish) {
    this.lofted.push(pts); this.loftSurf = surf; this.raised = true;
    return this;
  }
  craft(s: number, y: number, w: number, h: number, o: WindowOpts, tag?: string) {
    const q = { s0: s - w / 2, s1: s + w / 2, y0: y, y1: y + h };
    if (!this.fits(q.s0, q.s1, q.y0, q.y1) || !place(this.L.m, this.wall, q, o, this.mi)) return false;
    this.wins.push({ ...q, s, bay: w, floor: y, o: 0, depth: o.depth ?? 0.12, tag });
    return true;
  }
  trimTo(breaks: number[], top: (s: number) => number) {
    const B = this.L.m.base, b = [...breaks].sort((p, q) => p - q);
    for (let i = 0; i + 1 < b.length; i++) {
      const p = b[i], q = b[i + 1], u = Math.min(this.top, top(p)), v = Math.min(this.top, top(q)), lo = Math.min(u, v);
      if (lo > this.top - 0.01) continue;
      const cut = { s0: i ? p : -1, s1: i + 2 < b.length ? q : this.len + 1, y0: lo + B, y1: this.top + B + 1 };
      this.cuts.push(cut); this.trims.push(cut);
      if (Math.abs(u - v) < 0.01) continue;
      this.lofted.push(u < v ? [[p, lo], [q, lo], [q, v]] : [[p, lo], [q, lo], [p, u]]);
      this.loftSurf = this.finish; this.raised = true;
    }
    return this;
  }
  raise(s0: number, s1: number, y1: number, surf = this.finish) {
    this.lofted.push([[s0, this.top], [s1, this.top], [s1, y1], [s0, y1]]);
    this.loftSurf = surf; this.raised = true;
    return this;
  }
  crest(s: number) {
    let y = this.top;
    for (const p of this.lofted) p.forEach((a, i) => {
      const b = p[(i + 1) % p.length];
      if (Math.abs(b[0] - a[0]) > 1e-4 && s >= Math.min(a[0], b[0]) - 1e-4 && s <= Math.max(a[0], b[0]) + 1e-4) y = Math.max(y, a[1] + ((b[1] - a[1]) * (s - a[0])) / (b[0] - a[0]));
    });
    return y;
  }

  fits(s0: number, s1: number, y0: number, y1: number) {
    const B = this.L.m.base, edge = this.niche ? 0.08 : 0.15;
    if (s0 < edge || s1 > this.len - edge || y0 < this.bottom + 0.02) return false;
    if (y1 > this.top - 0.05 && (!this.lofted.length || y1 > Math.min(this.crest(s0), this.crest(s1)) - 0.3)) return false;
    if (!this.niche && !this.wall.runs.some((r) => r.s0 <= s0 + 0.01 && r.s1 >= s1 - 0.01 && r.hide - B <= y0)) return false;
    if (this.doors.some((d) => Math.abs(d.s - (s0 + s1) / 2) < (s1 - s0 + d.w) / 2 + 0.25 && y0 < d.ground + d.rise + d.h - B + 0.25)) return false;
    if (this.wall.fit?.portals.some((p) => !this.niche && p.s0 < s1 && p.s1 > s0 && y0 + B < p.top + 0.1)) return false;
    if (this.cuts.some((c) => !c.coat && c.s0 < s1 + PAD && c.s1 > s0 - PAD && c.y0 < y1 + B + PAD && c.y1 > y0 + B - PAD)) return false;
    return true;
  }

  coat(s0: number, s1: number, y0: number, y1: number, surf: Surf) {
    const B = this.L.m.base, [a, b] = s0 < s1 ? [s0, s1] : [s1, s0];
    this.coats.push({ s0: a, s1: b, y0, y1, surf });
    const c: Cut = { s0: a, s1: b, y0: y0 <= this.bottom + 0.01 && this.mass.grounded ? -1e4 : y0 + B, y1: y1 + B, coat: surf, blank: true };
    const first = this.cuts.findIndex((q) => !q.coat);
    if (first < 0) this.cuts.push(c); else this.cuts.splice(first, 0, c);
    return this;
  }
  surfAt(s: number, y: number) {
    for (let i = this.coats.length - 1; i >= 0; i--) { const c = this.coats[i]; if (s >= c.s0 && s <= c.s1 && y >= c.y0 && y <= c.y1) return c.surf; }
    return y > this.top && this.loftSurf ? this.loftSurf : this.finish;
  }

  recess(s0: number, s1: number, y0: number, y1: number, depth: number, surf = this.finish, cheek: Surf = { s: surf.s, c: shade(surf.c, 0.9) }) {
    const B = this.L.m.base;
    if (s1 < s0) [s0, s1] = [s1, s0];
    if (!this.lofted.length) y1 = Math.min(y1, this.top);
    this.cuts.push(depth > 0 ? { s0, s1, y0: y0 + B, y1: y1 + B } : { s0, s1, y0: y0 + B, y1: y1 + B, coat: surf, blank: true });
    const f = new Face(this.L, this.mi, this.wall, edgeAB(pt2(this.e, s0, -depth), pt2(this.e, s1, -depth)), y0, y1);
    f.niche = { s0, s1, y0, y1, host: this, out: -depth, surf, cheek };
    f.look = this.look;
    this.niches.push(f);
    return f;
  }

  bay(s0: number, s1: number, y0: number, y1: number, depth: number, surf = this.finish) { return this.recess(s0, s1, y0, y1, -depth, surf, surf); }

  win(s: number, y: number, w = 1.2, h = 1.4, look: Look = {}) { return this.grid(s, y, w, h, 1, 0, 1, 0, look) > 0; }

  grid(s: number, y: number, w: number, h: number, n: number, pitch: number, m: number, rise: number, look: Look = {}): number {
    w = r2(w); h = r2(h);
    if (n === 1) pitch = w + 2 * PAD;
    if (m === 1) rise = h + 2 * PAD;
    const px = (pitch - w) / 2, py = (rise - h) / 2;
    const s0 = s - pitch / 2, s1 = s0 + n * pitch, y0 = y - py, y1 = y0 + m * rise;
    const fixed = look.wall ?? this.look.wall;
    const surf = fixed ?? this.surfAt(s, y + h / 2);
    const same = !!fixed || (this.surfAt(s0 + 0.01, y0 + 0.01) === surf && this.surfAt(s1 - 0.01, y1 - 0.01) === surf && this.surfAt(s0 + 0.01, y1 - 0.01) === surf);
    const fits = this.fits(s0 + px, s1 - px, y0 + py, y1 - py);
    const roomy = n * m === 1 || (s0 >= 0 && s1 <= this.len && y0 >= this.foot(s0 + 0.01) && y0 >= this.foot(s1 - 0.01) && y1 <= this.top
      && !this.doors.some((d) => Math.abs(d.s - (s0 + s1) / 2) < (s1 - s0 + d.w) / 2 + 0.2 && y0 < d.ground + d.rise + d.h - this.L.m.base + 0.2)
      && !this.cuts.some((c) => !c.coat && c.s0 < s1 && c.s1 > s0 && c.y0 < y1 + this.L.m.base && c.y1 > y0 + this.L.m.base));
    if (!fits || !same || !roomy) {
      if (n * m === 1) return 0;
      let k = 0;
      if (m > 1) for (let j = 0; j < m; j++) k += this.grid(s, y + j * rise, w, h, n, pitch, 1, 0, look);
      else for (let i = 0; i < n; i++) k += this.grid(s + i * pitch, y, w, h, 1, 0, 1, 0, look);
      return k;
    }
    const g = this.L.glass(w, h, py, { ...this.look, ...look }), B = this.L.m.base;
    this.cuts.push({ s0, s1, y0: y0 + B, y1: y1 + B });
    this.patches.push({ s0, s1, y0: y0 + B, y1: y1 + B, id: g.id, bw: pitch, fh: rise, wall: surf, n: this.L.count++ });
    const host = this.niche?.host ?? this, sh = this.niche?.s0 ?? 0;
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
      const c = s + i * pitch + sh, lo = y + j * rise;
      host.wins.push({ s: c, bay: pitch, s0: c - w / 2, s1: c + w / 2, y0: lo, y1: lo + h, floor: lo - py, o: this.out, depth: g.depth, tag: look.tag ?? this.look.tag });
    }
    return n * m;
  }
  col(s: number, y: number, m: number, rise: number, w = 1.2, h = 1.4, look: Look = {}) { return this.grid(s, y, w, h, 1, 0, m, rise, look); }
  row(s0: number, s1: number, n: number, y: number, m: number, rise: number, w = 1.2, h = 1.4, look: Look = {}) {
    const p = (s1 - s0) / n;
    return n > 0 ? this.grid(s0 + p / 2, y, w, h, n, p, m, rise, look) : 0;
  }

  draw(k: MassSite, b: MeshBuf) {
    const B = this.L.m.base, N = this.niche;
    if (k.lod > 1) {
      const e = N?.host.e ?? this.e, sh = N?.s0 ?? 0;
      if (N && N.out < 0) b.paint({ s: N.surf.s, c: shade(N.surf.c, 0.7) }).wall(e, N.s0, N.s1, N.y0 + B, N.y1 + B, N.s0, N.y0, 0);
      if (this.raised) this.skinUp(b, this.lofted, 0);
      for (const p of this.patches) b.paint(p.wall, p.id, p.bw).wall(e, p.s0 + sh, p.s1 + sh, p.y0, p.y1, 0, 0, N ? 0.05 : 0);
      for (const f of this.niches) f.draw(k, b);
      return;
    }
    if (N) {
      const e = N.host.e, P = (s: number, y: number, o: number) => at(e, s, y + B, o);
      b.cuts = { e: this.e, list: this.holes };
      b.paint(N.surf).wall(this.e, 0, this.len, N.y0 + B, N.y1 + B, N.s0, N.y0, 0);
      b.cuts = null;
      const d = N.out < 0 ? 1 : -1;
      b.paint(N.cheek);
      b.faceTo([P(N.s0, N.y0, 0), P(N.s0, N.y0, N.out), P(N.s0, N.y1, N.out), P(N.s0, N.y1, 0)], d * e.tx, 0, d * e.tz);
      b.faceTo([P(N.s1, N.y0, 0), P(N.s1, N.y0, N.out), P(N.s1, N.y1, N.out), P(N.s1, N.y1, 0)], -d * e.tx, 0, -d * e.tz);
      b.paint({ s: N.cheek.s, c: shade(N.cheek.c, d > 0 ? 0.8 : 1) });
      b.faceTo([P(N.s0, N.y1, 0), P(N.s1, N.y1, 0), P(N.s1, N.y1, N.out), P(N.s0, N.y1, N.out)], 0, -d, 0);
      b.paint(N.cheek);
      b.faceTo([P(N.s0, N.y0, 0), P(N.s1, N.y0, 0), P(N.s1, N.y0, N.out), P(N.s0, N.y0, N.out)], 0, d, 0);
    }
    if (this.lofted.length) {
      let ps = this.lofted;
      for (const c of this.cuts) if (!c.coat && !this.trims.includes(c) && (this.trims.length || c.y1 - B > this.top)) ps = ps.flatMap((p) => minus(p, { s0: c.s0, s1: c.s1, y0: c.y0 - B, y1: c.y1 - B }));
      this.skinUp(b, ps, k.gr);
    }
    if (this.patches.length) {
      if (!N && b.facade?.whole) b.facade.enter(this.wall, []); else b.facade?.fittings();
      for (const p of this.patches) b.paint(p.wall, p.id, p.bw).wall(this.e, p.s0, p.s1, p.y0, p.y1, ((p.n * 7) % 23) * p.bw, ((p.n * 3) % 11) * p.fh, 0);
      b.facade?.leave();
    }
    for (const f of this.niches) f.draw(k, b);
  }
}

export class Shell {
  readonly polys: { p: P3[]; n: P3; surf: Surf; far: boolean }[] = [];
  poly(surf: Surf, p: P3[], n: P3, far = true) { this.polys.push({ p, n, surf, far }); }
  at(f: { e: Edge }, s: number, y: number, o = 0): P3 { return at(f.e, s, y, o); }
  on(f: { e: Edge }, surf: Surf, p: P3[], n: P3) {
    const e = f.e;
    this.poly(surf, p.map(([s, y, o]) => at(e, s, y, o)), [e.tx * n[0] + e.nx * n[2], n[1], e.tz * n[0] + e.nz * n[2]]);
  }
  box(f: { e: Edge }, surf: Surf, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, skip = 'k') {
    if (s1 < s0) [s0, s1] = [s1, s0];
    const q = (c: string, p: P3[], n: P3) => { if (!skip.includes(c)) this.on(f, surf, p, n); };
    q('f', [[s0, y0, o1], [s1, y0, o1], [s1, y1, o1], [s0, y1, o1]], [0, 0, 1]);
    q('k', [[s0, y0, o0], [s1, y0, o0], [s1, y1, o0], [s0, y1, o0]], [0, 0, -1]);
    q('l', [[s0, y0, o0], [s0, y0, o1], [s0, y1, o1], [s0, y1, o0]], [-1, 0, 0]);
    q('r', [[s1, y0, o0], [s1, y0, o1], [s1, y1, o1], [s1, y1, o0]], [1, 0, 0]);
    q('t', [[s0, y1, o0], [s1, y1, o0], [s1, y1, o1], [s0, y1, o1]], [0, 1, 0]);
    q('b', [[s0, y0, o0], [s1, y0, o0], [s1, y0, o1], [s0, y0, o1]], [0, -1, 0]);
  }
  edge(surf: Surf, a: P3, b: P3, t: number, out: [number, number], c?: P3, d?: P3) {
    const dn = (p: P3): P3 => [p[0], p[1] - t, p[2]];
    this.poly(surf, [a, b, dn(b), dn(a)], [out[0], 0, out[1]]);
    if (c && d) this.poly({ s: surf.s, c: shade(surf.c, 0.85) }, [dn(a), dn(b), dn(d), dn(c)], [0, -1, 0], false);
  }
  edgeOn(f: { e: Edge }, surf: Surf, a: P3, b: P3, t: number, out: [number, number], c?: P3, d?: P3) {
    const e = f.e, W = (p: P3) => at(e, p[0], p[1], p[2]);
    this.edge(surf, W(a), W(b), t, [e.tx * out[0] + e.nx * out[1], e.tz * out[0] + e.nz * out[1]], c && W(c), d && W(d));
  }
  draw(b: MeshBuf, base: number, lod: number) {
    for (const q of this.polys) {
      if (lod > 1 && !q.far) continue;
      b.paint(q.surf).faceTo(q.p.map(([x, y, z]): P3 => [x, y + base, z]), q.n[0], q.n[1], q.n[2]);
    }
  }
}

function heightIn(p: P3[], x: number, z: number) {
  let sign = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length], c = (b[0] - a[0]) * (z - a[2]) - (b[2] - a[2]) * (x - a[0]);
    if (Math.abs(c) < 1e-6) continue;
    if (sign && sign * c < 0) return undefined;
    sign = c;
  }
  const [a, b, c] = p, u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const nx = u[1] * v[2] - u[2] * v[1], ny = u[2] * v[0] - u[0] * v[2], nz = u[0] * v[1] - u[1] * v[0];
  return Math.abs(ny) < 1e-9 ? undefined : a[1] - (nx * (x - a[0]) + nz * (z - a[2])) / ny;
}

export class Layout {
  readonly shell = new Shell();
  private slopes = new Map<number, P3[][]>();
  readonly city: City; readonly m: Model; readonly look: Look;
  readonly faces: Face[] = [];
  readonly byWall = new Map<Wall, Face>();
  readonly named = new Map<string, Face>();
  count = 0;
  private ids = new Map<string, number>();
  private reg: Reg;
  constructor(city: City, m: Model, reg: Reg, look: Look) { this.city = city; this.m = m; this.reg = reg; this.look = look; }

  mat(name: string, color: string): Surf { return material(name, color, { s: 0, c: 0xb0aca4 }); }
  ground(x: number, z: number) { return this.city.groundY(x, z) - this.m.base; }
  carve(outlines: XZ[][], top: number, floor: number) {
    const ks: Piece[] = outlines.map((o) => piece(o)), B = this.m.base;
    this.m.masses.forEach((q, j) => {
      if (q.y0 - B > 1) return;
      const roof = cover(q.poly, ks);
      if (!roof.length) return;
      const d = this.m.detail![j];
      d.hollows = [...(d.hollows ?? []), { ground: this.city.groundY, kind: 'passage', top: top + B, floor: floor + B, pieces: ks, roof, sides: linings(q.poly, ks), posts: [], postSurf: { s: 3, c: 0xb0aca4 } }];
      for (const w of d.walls) for (const [a, b] of cutSpans(w.e, ks)) {
        const fit = fitOf(w);
        fit.cuts.push({ s0: a, s1: b, y0: -1e4, y1: top + B });
        fit.portals.push({ s0: a, s1: b, top: top + B, arch: false, vault: 0, trim: false });
      }
    });
  }
  detailOf(part: number) { return this.m.detail![this.m.masses.findIndex((q) => q.part === part)]; }
  reroof(part: number) {
    const mi = this.m.masses.findIndex((q) => q.part === part);
    if (mi < 0) return;
    const d = this.m.detail![mi], r = d.roof, faces: P3[][] = [];
    this.slopes.set(part, faces);
    d.gables = undefined;
    for (const w of d.walls) fitOf(w).crossings.push([0, w.e.len]);
    d.roof = { ...r, faces, walls: [], eaves: [], ridges: [], flat: [], backs: undefined, withGable: undefined,
      heightAt: (x, z) => { let y = -Infinity; for (const f of faces) y = Math.max(y, heightIn(f, x, z) ?? -Infinity); return y > -Infinity ? y : r.eave; } };
  }
  lift(part: number, top: number) {
    const q = this.m.masses.find((x) => x.part === part);
    if (q) q.y1 = top + this.m.base;
  }
  slope(part: number, p: P3[]) { this.slopes.get(part)?.push(p.map(([x, y, z]): P3 => [x, y + this.m.base, z])); }

  glass(w: number, h: number, sill: number, o: Look) {
    const base = this.m.detail![0].style.win;
    const win: Win = {
      mode: MODE.punched, floorH: h + 2 * sill, w, h, sill, recess: o.recess ?? 0.14, deep: true,
      cols: o.cols ?? (w > 1.1 ? 2 : 1), rows: o.rows ?? 1, trim: o.trimColor ?? 0xd8d4cc, trimBits: (o.trim ?? 0) | (o.hung ? TRIM.rail : 0),
      frame: o.frame ?? 0xe8e6e0, frameW: o.frameW ?? 0.05, seed: this.m.seed % 997, lit: o.lit ?? 0.45, room: base.room, band: 0, glass: 0x34404a,
      group: 1, shutter: 0, accent: 0, lift: 0, fit: 0, uneven: 0, barred: true, base: this.m.base,
    };
    const key = JSON.stringify(win);
    let id = this.ids.get(key);
    if (id === undefined) this.ids.set(key, (id = this.city.addStyle(win)));
    return { id, depth: depthOf(win) };
  }

  walls(side?: string, part?: number): Face[] {
    const out: Face[] = [];
    this.m.detail!.forEach((d, mi) => {
      const q = this.m.masses[mi];
      if (part !== undefined && q.part !== part) return;
      if (d.style.arch === 'canopy') return;
      for (const w of d.walls) {
        if (w.ring || w.arc || !w.runs.some((r) => r.hide < q.y1 - 0.5)) continue;
        if (side && compassOf(w.e.nx, w.e.nz) !== side) continue;
        out.push(this.byWall.get(w) ?? new Face(this, mi, w));
      }
    });
    return out.sort((a, b) => b.len - a.len);
  }

  take(f: Face | undefined, look?: Look, name?: string): Face | undefined {
    if (!f) return undefined;
    if (!this.byWall.has(f.wall)) {
      const st: Style = cloneStyle(f.wall.style);
      st.win = { ...st.win, mode: MODE.none }; st.pattern = 'none'; st.bays = undefined; st.ground = st.top = st.second = undefined;
      st.bands = false; st.exact = true;
      this.reg(f.detail, st);
      f.wall.style = st;
      this.byWall.set(f.wall, f); this.faces.push(f);
    }
    if (look) f.look = { ...f.look, ...look };
    if (name) this.named.set(name, f);
    return f;
  }
  on(side: string, part?: number, look?: Look, name = side + (part ?? '')) { return this.take(this.walls(side, part)[0], look, name); }
  near(x: number, z: number, side?: string, look?: Look, name?: string) {
    let best: Face | undefined, bd = 1e9;
    for (const f of this.walls(side)) {
      const s = f.s(x, z), o = (x - f.e.a[0]) * f.e.nx + (z - f.e.a[1]) * f.e.nz, d = Math.hypot(o, Math.max(0, -s, s - f.len));
      if (d < bd) { bd = d; best = f; }
    }
    return this.take(best, look, name);
  }
  kit(k: SiteKit, name: string): KitWall | undefined {
    const f = this.named.get(name);
    return f && k.walls.find((w) => w.raw === f.wall);
  }
}

export interface Laid {
  id: string;
  look?: Look;
  lay(L: Layout): void;
  build(k: SiteKit, L: Layout): void;
  style?: Site['style'];
  noPosters?: boolean;
}

export const winsOf = (L: Layout, w: KitWall): (KitWindow & { tag?: string })[] => L.byWall.get(w.raw)?.wins ?? w.windows;
export const tOf = (w: KitWall, v: number) => { const e = w.raw.e; return Math.abs(e.tx) > Math.abs(e.tz) ? (v - e.a[0]) * e.tx : (v - e.a[1]) * e.tz; };

const waiting = new WeakMap<object, Map<number, (() => void)[]>>();
const held = new WeakSet<object>();
export function afterMass(k: MassSite, mi: number, f: () => void) {
  if (mi <= k.index || !held.has(k.m)) { f(); return; }
  let q = waiting.get(k.m);
  if (!q) waiting.set(k.m, (q = new Map()));
  const l = q.get(mi);
  if (l) l.push(f); else q.set(mi, [f]);
}

export function laid({ id, look = {}, lay, build, style, noPosters }: Laid): Site {
  const all = new WeakMap<Model, Layout>();
  const first = (k: MassSite) => k.model.detail!.findIndex((d) => d.style.arch !== 'canopy') === k.index;
  return {
    id, style, noPosters,
    arrange(city, m, reg) { const L = new Layout(city, m, reg, look); lay(L); all.set(m, L); },
    draw(k) {
      const L = all.get(k.model);
      if (!L) return;
      for (const f of L.faces) if (f.mi === k.index) f.draw(k, k.m);
      drawPlaced(k);
      if (L.shell.polys.length && first(k)) L.shell.draw(k.m, k.model.base, k.lod);
      if (k.lod >= 2) return;
      if (first(k)) {
        waiting.delete(k.m); held.add(k.m);
        try { build(new SiteKit(k), L); } finally { held.delete(k.m); }
      } else {
        const l = waiting.get(k.m)?.get(k.index);
        if (l) { waiting.get(k.m)!.delete(k.index); for (const f of l) f(); }
      }
    },
    collide(k) {
      const L = all.get(k.model);
      if (L && first(k)) build(new SiteKit(k), L);
    },
  };
}
