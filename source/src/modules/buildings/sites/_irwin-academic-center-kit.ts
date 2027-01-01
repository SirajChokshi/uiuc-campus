
import { SURF, cloneStyle, material, shade, type CastLight, type Edge, type MassSite, type MeshBuf, type Model, type P3, type Site, type Style, type Surf, type Win, type XZ } from './_api.ts';
import { Face, Plan, doorway, drawGlazed, faceOn, fitOf, groundAt, keepGround, plainWall, bare, type Dir, type Doorway, type Glazed, type Pane, type Side } from '../fixes/foellinger-kit.ts';
import { SiteKit, type KitWall } from '../realism/mf-site-kit.ts';
import { casing as mouldCasing, lintel, sill as washSill } from '../realism/mf-parts-window.ts';
import { FIN } from '../realism/roofwork-kit.ts';
import type { RoofPlan } from '../roof.ts';

export { Face, doorway, faceOn, fitOf, type Dir, type Doorway, type Pane, type Side };

export const paint = (c: number, s: number = SURF.plain): Surf => ({ c, s });
export const dim = (f: Surf, k: number): Surf => ({ c: shade(f.c, k), s: f.s });
export const IRON = paint(0x26282a, SURF.metal);
export const LAMP = paint(0xffcf96, SURF.lamp);
export const CONCRETE = paint(0xb4b0a6, SURF.concrete);
export const DARK = paint(0x1e1f21);

export interface Pen { b: MeshBuf; lod: number; near: boolean; close: boolean; k: MassSite; base: number }

type Draw = (p: Pen) => void;
type KitDraw = (k: SiteKit, wall: (F: Side) => KitWall | undefined) => void;

export interface WinLook {
  pane: Pane;
  frame?: Surf; t?: number; d?: number;
  sill?: Surf; sillD?: number;
  head?: Surf; headH?: number;
  n?: number; mull?: Surf; mt?: number;
  tr?: number;
  inset?: number;
  side?: number;
  corbels?: boolean;
  fine?: { sill?: 'stone' | 'brick' | 'metal'; head?: 'stone' | 'jack' | 'soldier' | 'steel' };
  mid?: boolean;
  sash?: number;
  win?: Win;
}

export class Build extends Plan {
  readonly list = new Map<number, Draw[]>();
  readonly kits: KitDraw[] = [];
  readonly base: number;
  constructor(...a: ConstructorParameters<typeof Plan>) { super(...a); this.base = a[1].base; }

  add(i: number, f: Draw, max = 1) {
    const l = this.list.get(i) ?? [];
    this.list.set(i, l);
    l.push(max >= 2 ? f : (p) => { if (p.lod <= max) f(p); });
  }
  block(i: number, f: (b: MeshBuf) => void) { this.solid(i, (_k, col) => f(col)); }
  both(i: number, look: Surf, f: (b: MeshBuf) => void) { this.add(i, (p) => f(p.b.paint(look)), 2); this.block(i, f); }
  kit(f: KitDraw) { this.kits.push(f); }

  g(x: number, z: number) { return groundAt(this.m, x, z) - this.base; }
  gAt(F: Face, t: number, o = 0.5) { return this.g(...F.xz(t, o)); }
  mat(name: string, color: string, fb: Surf) { return material(name, color, fb); }
  face(dir: Dir, line: number, t0 = 0, t1 = 1) { return faceOn(dir, line, this.base, t0, t1); }
  idx(part: number) { return this.mass(part).i; }

  side(part: number, dir: Dir, t?: number): Side {
    const F = this.wall(part, dir, t);
    if (!F) throw new Error(`no ${dir} wall on part ${part}`);
    return F;
  }
  strip() {
    this.m.masses.forEach((q) => { for (const F of this.walls(q.part)) F.clear(); });
    for (const d of this.m.detail!) {
      d.gables = undefined; d.elements = [];
      const st = cloneStyle(d.style); bare(st); this.reg(d, st); d.style = st;
    }
  }
  coat(F: Side, a: number, c: number, h0: number, h1: number, wall: Surf) {
    F.coat(a, c, h0, h1, wall);
    const cuts = fitOf(F.w).cuts;
    cuts.unshift(cuts.pop()!);
  }
  cut(F: Side, r: { s0: number; s1: number; y0: number; y1: number }) { fitOf(F.w).cuts.push({ s0: r.s0, s1: r.s1, y0: this.base + r.y0, y1: this.base + r.y1 }); }
  doors(): Doorway[] { return (this.m.doors ?? []).map((o) => doorway(this.m, o)!); }
  terraceAt(D: Doorway) { const e = D.f.e; (this.m.terraces ??= []).push({ at: D.f.xz(D.c, 1), tx: e.tx, tz: e.tz, hw: 1.5, hd: 1.5, top: this.base + D.floor }); }

  win(F: Side, c: number, w: number, h0: number, h1: number, L: WinLook, wall: Surf = F.w.style.wall) {
    const n = L.n ?? 1;
    const cut = F.win(c, w, h0, h1 - h0, { ...L.pane, lights: L.side ? 1 : n }, wall);
    const look = this.trim(F, c, w, h0, h1, 1, 0, 1, 0, cut ? { ...L, win: cut.win } : !L.inset ? L : { ...L, inset: 0 });
    this.add(F.i, (p) => dress(p, F, c, w, h0, h1, look));
  }
  private trim(F: Face, c: number, w: number, h0: number, h1: number, cols: number, dx: number, rows: number, dy: number, L: WinLook, o = 0): WinLook {
    if (!L.fine) return L;
    const t = L.frame ? L.t ?? 0.1 : 0;
    this.kit((k) => {
      if (!k.walls.length) return;
      if (k.lod > 0 || !k.fine) return;
      const host = k.walls[0], W = k.walls.find((q) => q.raw.e === F.e) ?? Object.assign(Object.create(host) as KitWall, { raw: { ...host.raw, e: F.e }, keep: [] });
      for (let j = 0; j < cols; j++) for (let n = 0; n < rows; n++) {
        const [s0, s1] = F.span(c + j * dx - w / 2, c + j * dx + w / 2), r = { s0, s1, y0: h0 + n * dy, y1: h1 + n * dy };
        if (L.frame) mouldCasing(W, r, { surf: L.frame, width: t, d: L.d ?? 0.05, closed: !L.sill, o, over: true });
        if (L.sill) washSill(W, r, { kind: L.fine!.sill ?? 'stone', surf: L.sill, d: L.sillD ?? 0.1, h: L.fine!.sill === 'metal' ? 0.06 : 0.1, ext: t + 0.05, apron: L.corbels, o, over: true });
        if (L.head) lintel(W, { ...r, y1: r.y1 + t }, { kind: L.fine!.head ?? 'stone', surf: L.head, h: L.headH, ext: t + 0.04, o, over: true });
      }
    });
    return { ...L, mid: true };
  }
  grid(F: Side, c: number, w: number, h0: number, h1: number, cols: number, dx: number, rows: number, dy: number, L: WinLook, wall: Surf = F.w.style.wall) {
    const fitRows = Math.max(0, Math.min(rows, Math.floor((F.top - 0.05 - h1) / (dy || 1)) + 1));
    if (fitRows < rows) {
      if (fitRows) this.grid(F, c, w, h0, h1, cols, dx, fitRows, dy, L, wall);
      for (let n = fitRows; n < rows; n++) for (let j = 0; j < cols; j++) this.win(F, c + j * dx, w, h0 + n * dy, h1 + n * dy, L, wall);
      return;
    }
    if (cols * rows < 2) { this.win(F, c, w, h0, h1, L, wall); return; }
    const padX = cols > 1 ? (dx - w) / 2 : 0.3, padY = rows > 1 ? (dy - (h1 - h0)) / 2 : 0.3;
    const g = this.glazed(F.w.style.win, wall, w, h1 - h0, { base: this.base, ...L.pane, lights: L.n ?? 1 }, padX, padY, cols);
    const fit = fitOf(F.w), a = F.s(c + ((cols - 1) * dx) / 2) - (cols * g.bw) / 2, y0 = F.y(h0) - padY;
    const r = { s0: Math.max(0, a), s1: Math.min(F.e.len, a + cols * g.bw), y0, y1: y0 + rows * g.win.floorH };
    fit.cuts.push(r);
    fit.panels.push({ src: {}, index: this.next(), ...r, wall, depth: 0, win: g.win, id: g.id, rows, n: cols, bw: g.bw, a, base: y0, pattern: 'punched', blank: false });
    const look = this.trim(F, c, w, h0, h1, cols, dx, rows, dy, { ...L, win: g.win });
    this.add(F.i, (p) => { for (let j = 0; j < cols; j++) for (let n = 0; n < rows; n++) dress(p, F, c + j * dx, w, h0 + n * dy, h1 + n * dy, look); });
  }
  skinWin(i: number, F: Face, c: number, w: number, h0: number, h1: number, L: WinLook, wall: Surf, o = 0.02) {
    const like = this.m.detail![i].style.win;
    const G: Glazed = this.glazed(like, wall, w, h1 - h0, { ...L.pane, lights: L.side ? 1 : L.n ?? 1 }, 0.01, 0.01);
    if (L.inset) L = { ...L, inset: 0 };
    L = this.trim(F, c, w, h0, h1, 1, 0, 1, 0, L, o);
    const k = this.next(), a = F.s(c) - G.bw / 2;
    this.add(i, (p) => { drawGlazed(p.b, F.e, a, F.y(h0) - 0.01, o, G, k); if (p.lod < 2) dress(p, F, c, w, h0, h1, L, o); }, 2);
  }

  light(i: number, F: Face, t: number, h: number, o: number, l?: CastLight) {
    this.add(i, (p) => p.k.castLight(F.p(t, h, o), l), 0);
  }
  sign(i: number, F: Face, text: string, t: number, h: number, w: number, tall: number, o: number, fg: number, bg: number, opt: { font?: string; serif?: boolean; lit?: boolean; raised?: boolean; lines?: string[] } = {}) {
    this.add(i, (p) => {
      const small = tall < 0.3, depth = opt.raised && !small ? Math.min(0.08, Math.max(0.04, tall * 0.07)) : 0;
      p.k.signs.push({
        text, p: F.p(t, h, o + (opt.raised ? 0.03 + depth : 0.012)), nx: F.e.nx, nz: F.e.nz, w, h: tall, fg, bg, serif: !!opt.serif, lit: !!opt.lit, font: opt.font, lines: opt.lines,
        bare: opt.raised ? { depth, layers: p.lod || small ? 0 : 3, markColor: 0xe9e6df, shadow: shade(bg, 0.5) } : undefined,
      });
    });
  }
}

const plans = new WeakMap<Model, Build>();
export function built(id: string, parts: number, make: (B: Build) => void, style?: (st: Style) => void): Site {
  const runKit = (B: Build, k: MassSite) => {
    if (k.index !== 0 || !B.kits.length) return;
    const kit = new SiteKit(k);
    const wall = (F: Side) => kit.walls.find((w) => w.raw === F.w);
    for (const f of B.kits) f(kit, wall);
  };
  return {
    id,
    style(st) {
      plainWall(st);
      st.plinthH = 0; st.parapet = 0;
      for (const x of ['brackets', 'columns', 'balconies', 'ac', 'fire_escape', 'awnings']) st.feat.delete(x);
      st.feat.add('no_sign'); st.feat.add('no_clutter');
      style?.(st);
    },
    arrange(city, m, reg) {
      if ((m.b.parts?.length ?? 0) !== parts) return;
      keepGround(city, m);
      const B = new Build(city, m, reg);
      B.strip();
      make(B);
      for (const d of m.detail!) settle(d.roof, d.style.trim);
      plans.set(m, B);
    },
    draw(k) {
      const B = plans.get(k.model);
      if (!B) return;
      B.drawSkins(k);
      const lod = k.lod === 0 && !k.fine ? 1 : k.lod;
      const p: Pen = { b: k.m, lod, near: lod === 0, close: lod === 0 && k.close, k, base: B.base };
      for (const f of B.list.get(k.index) ?? []) f(p);
      if (k.lod < 2) runKit(B, k);
    },
    collide(k) {
      const B = plans.get(k.model);
      if (!B) return;
      for (const f of B.solids.get(k.index) ?? []) f(k, k.col!);
      runKit(B, k);
    },
  };
}

const ours = new WeakSet<RoofPlan>();
function settle(R: RoofPlan, trim: Surf) {
  if (!ours.has(R) || !R.faces.length) return;
  const c: P3 = [R.box.cx, R.eave - 0.5, R.box.cz];
  R.eaves.push({ q: [c, c, c, c], rake: true, inner: true });
  if (R.walls.length) R.slab = { strips: [], depth: 0, y0: R.top + 1.6, y1: R.top + 1.6, side: trim, under: trim };
}


export function strip(p: Pen, F: Face, a: number, c: number, h0: number, h1: number, d = 0.05, o0 = 0) {
  if (p.lod) { F.quad(p.b, a, c, h0, h1, o0 + Math.max(0.03, d * 0.6)); return; }
  if (o0 <= 0) { F.bar(p.b, a, c, h0, h1, d); return; }
  const [s0, s1] = F.span(a, c);
  if (s1 - s0 > 1e-3 && h1 - h0 > 1e-3) p.b.ebox(F.e, s0, s1, F.y(h0), F.y(h1), o0, o0 + d);
}

export function strut(p: Pen, F: Face, ta: number, ha: number, tb: number, hb: number, w = 0.16, d = 0.05, o0 = 0) {
  F.strut(p.b, ta, ha, tb, hb, w, o0 + (p.lod ? Math.max(0.03, d * 0.6) : d), o0, p.lod > 0);
}

export function dress(p: Pen, F: Face, c: number, w: number, h0: number, h1: number, L: WinLook, o0 = 0) {
  if (L.mid && p.near) L = { ...L, frame: undefined, sill: undefined, head: undefined, mull: L.mull ?? L.frame };
  const a = c - w / 2, z = c + w / 2, t = L.frame ? L.t ?? 0.1 : 0, d = L.d ?? 0.05, n = L.n ?? 1;
  if (p.lod && L.frame) {
    p.b.paint(L.frame);
    F.quad(p.b, a - t, a, h0 - t, h1 + t, o0 + 0.04); F.quad(p.b, z, z + t, h0 - t, h1 + t, o0 + 0.04);
    F.quad(p.b, a, z, h1, h1 + t, o0 + 0.04); if (!L.mid) F.quad(p.b, a, z, h0 - t, h0, o0 + 0.04);
    return;
  }
  if (L.frame) {
    p.b.paint(L.frame);
    strip(p, F, a - t, a, h0, h1, d, o0); strip(p, F, z, z + t, h0, h1, d, o0);
    if (!L.head) strip(p, F, a - t, z + t, h1, h1 + t, d, o0);
    if (!L.sill) strip(p, F, a - t, z + t, h0 - t, h0, d, o0);
  }
  if (L.head) { p.b.paint(L.head); strip(p, F, a - t - 0.04, z + t + 0.04, h1, h1 + (L.headH ?? 0.18), d + 0.01, o0); }
  if (L.sill) {
    p.b.paint(L.sill); strip(p, F, a - t - 0.06, z + t + 0.06, h0 - 0.1, h0, L.sillD ?? 0.1, o0);
    if (L.corbels && p.near) for (const u of [a + 0.15, z - 0.15]) F.box(p.b, u - 0.07, u + 0.07, h0 - 0.3, h0 - 0.1, o0, o0 + (L.sillD ?? 0.1) * 0.75, 2);
  }
  const seat = L.inset && L.win && p.b.facade ? -p.b.facade.seat(L.win) : 0, back = o0 - seat - 0.05, deep = seat > 0 ? Math.min(0.1, seat) : 0;
  const bar = (u: number, v: number, q: number, r: number, dd: number) => {
    if (deep > 0) { const [s0, s1] = F.span(u, v); p.b.ebox(F.e, s0, s1, F.y(q), F.y(r), back, back + 0.05 + deep); } else strip(p, F, u, v, q, r, dd, o0);
  };
  if (L.sash && p.near && deep > 0) {
    const s = L.sash;
    p.b.paint(L.mull ?? paint(L.pane.frame ?? 0xdddddd));
    const [s0, s1] = F.span(a, z), y0 = F.y(h0), y1 = F.y(h1), f = back + 0.1;
    p.b.ebox(F.e, s0, s0 + s, y0, y1, back, f, 3); p.b.ebox(F.e, s1 - s, s1, y0, y1, back, f, 3); p.b.ebox(F.e, s0 + s, s1 - s, y0, y0 + s, back, f); p.b.ebox(F.e, s0 + s, s1 - s, y1 - s, y1, back, f);
  }
  if (L.tr && p.near) { p.b.paint(L.mull ?? L.frame ?? paint(L.pane.frame ?? 0xdddddd)); bar(a, z, h1 - L.tr - 0.05, h1 - L.tr + 0.05, Math.max(0.02, d * 0.5)); }
  if (n > 1 && p.near) {
    const mt = L.mt ?? 0.1;
    p.b.paint(L.mull ?? L.frame ?? paint(L.pane.frame ?? 0xdddddd));
    for (let j = 1; j < n; j++) {
      const u = L.side ? a + L.side + ((w - L.side) * (j - 1)) / (n - 1) : a + (w * j) / n;
      bar(u - mt / 2, u + mt / 2, h0, h1, Math.max(0.02, d * 0.6));
    }
  }
}

export function sheet(b: MeshBuf, F: Face, o = 0, flip = false) {
  const e = F.e, k = flip ? -1 : 1, nx = e.nx * k, nz = e.nz * k, seen = new Map<string, number>();
  const ccw = (e.tx * nz - e.tz * nx) * F.sgn > 0;
  const v = (t: number, h: number) => {
    const key = `${Math.round(t * 500)},${Math.round(h * 500)}`;
    let i = seen.get(key);
    if (i === undefined) { const [x, y, z] = F.p(t, h, o); seen.set(key, (i = b.v(x, y, z, nx, 0, nz, x * nz - z * nx, y))); }
    return i;
  };
  const quad = (p: XZ, q: XZ, r: XZ, s: XZ) => {
    const A = v(p[0], p[1]), C = v(q[0], q[1]), D = v(r[0], r[1]), E = v(s[0], s[1]);
    if (ccw) b.q(A, C, D, E); else b.q(C, A, E, D);
  };
  return Object.assign((a: number, c: number, ha: number, hc: number, top: number) => quad([a, ha], [c, hc], [c, top], [a, top]), { quad });
}

export type Head = boolean | 'tudor';

export function archPts(a: number, c: number, h0: number, rise: number, n: number, pointed: Head = false): XZ[] {
  const H = archCurve(a, c, h0, rise, pointed);
  return stations(a, c, n).map((t, i, T): XZ => { const u = i === 0 ? a : i === T.length - 1 ? c : t; return [u, H(u)]; });
}

export function arcade(b: MeshBuf, F: Face, a: number, c: number, h0: number, h1: number, holes: XZ[], spring: number, rise: number, o0: number, o1: number, n: number, pointed: Head = false, lined = false) {
  const arcs = holes.map(([u, v]) => archPts(u, v, spring, rise, n, pointed));
  for (const [o, flip] of [[o1, false], [o0, true]] as [number, boolean][]) {
    const put = sheet(b, F, o, flip);
    let t = a;
    for (const A of arcs) {
      if (A[0][0] > t + 1e-3) put(t, A[0][0], h0, h0, h1);
      for (let i = 0; i + 1 < A.length; i++) put(A[i][0], A[i + 1][0], A[i][1], A[i + 1][1], h1);
      t = A[A.length - 1][0];
    }
    if (c > t + 1e-3) put(t, c, h0, h0, h1);
  }
  const e = F.e, side = (t: number, s: number, lo: number, hi: number) => { const q = s * F.sgn; b.faceTo([F.p(t, lo, o0), F.p(t, lo, o1), F.p(t, hi, o1), F.p(t, hi, o0)], e.tx * q, 0, e.tz * q); };
  if (!lined) for (const A of arcs) {
    soffit(b, F, A, o0, o1);
    side(A[0][0], 1, h0, spring); side(A[A.length - 1][0], -1, h0, spring);
  }
  side(a, -1, h0, h1); side(c, 1, h0, h1);
}

function soffit(b: MeshBuf, F: Face, A: XZ[], o0: number, o1: number, up = -1) {
  const e = F.e;
  for (let i = 0; i + 1 < A.length; i++) {
    const [p, hp] = A[i], [q, hq] = A[i + 1], dt = (hq - hp) * F.sgn * -up;
    b.faceTo([F.p(p, hp, o0), F.p(q, hq, o0), F.p(q, hq, o1), F.p(p, hp, o1)], e.tx * dt, (q - p) * up, e.tz * dt);
  }
}

export function archCurve(a: number, c: number, h0: number, rise: number, pointed: Head = false) {
  const mid = (a + c) / 2, hw = (c - a) / 2;
  if (pointed === 'tudor') {

    const t = 1.0, al = 0.36, c = Math.cos(t), sn = Math.sin(t);
    const a1 = 1 - c, b1 = c - Math.sin(al), a2 = -sn, b2 = sn - Math.cos(al), det = a1 * b2 - a2 * b1;
    const r = (hw * b2 + rise * b1) / det, R = (-a1 * rise - a2 * hw) / det;
    const jx = r * (1 - c), cx = r + (R - r) * c, cy = (R - r) * sn;
    return (u: number) => {
      const x = hw - Math.min(hw, Math.abs(u - mid));
      if (x < jx) return h0 + Math.sqrt(Math.max(0, r * r - (r - x) ** 2));
      return h0 + Math.sqrt(Math.max(0, R * R - (cx - x) ** 2)) - cy;
    };
  }
  if (pointed) {
    const r = (hw * hw + rise * rise) / (2 * hw);
    return (t: number) => { const u = Math.min(hw, Math.abs(t - mid)), x = r - hw + u; return h0 + Math.sqrt(Math.max(0, r * r - x * x)); };
  }
  const R = (hw * hw + rise * rise) / (2 * rise);
  return (t: number) => h0 + rise - R + Math.sqrt(Math.max(0, R * R - (t - mid) ** 2));
}

function stations(a: number, c: number, n: number) {
  const mid = (a + c) / 2, hw = (c - a) / 2, m = Math.max(4, n + (n % 2));
  return Array.from({ length: m + 1 }, (_, i) => mid - hw * Math.cos((Math.PI * i) / m));
}

export function spandrel(b: MeshBuf, F: Face, a: number, c: number, h0: number, rise: number, h1: number, o0: number, o1: number, n = 12, pointed: Head = false, under?: Surf) {
  const A = archPts(a, c, h0, rise, n, pointed), keep: Surf = { c: b.col, s: b.surf };
  for (const [o, flip] of [[o1, false], [o0, true]] as [number, boolean][]) {
    const put = sheet(b, F, o, flip);
    for (let i = 0; i + 1 < A.length; i++) put(A[i][0], A[i + 1][0], A[i][1], A[i + 1][1], h1);
  }
  if (under) b.paint(under);
  soffit(b, F, A, o0, o1);
  b.paint(keep);
  return archCurve(a, c, h0, rise, pointed);
}

export function archRing(p: Pen, F: Face, a: number, c: number, h0: number, rise: number, ring: number, d: number, o0 = 0, pointed: Head = false, back = false) {
  const n = p.close ? 16 : p.near ? 10 : 6, I = archPts(a, c, h0, rise, n, pointed), O = archPts(a - ring, c + ring, h0, rise + ring, n, pointed);
  const o1 = o0 + d, b = p.b;
  for (const [o, flip] of (back ? [[o1, false], [o0, true]] : [[o1, false]]) as [number, boolean][]) {
    const put = sheet(b, F, o, flip);
    for (let i = 0; i + 1 < I.length; i++) put.quad(I[i], I[i + 1], O[i + 1], O[i]);
  }
  if (!p.near) return;
  soffit(b, F, I, o0, o1);
  soffit(b, F, O, o0, o1, 1);
}

export function lunette(p: Pen, F: Face, a: number, c: number, h0: number, rise: number, o: number, pointed: Head = false) {
  const H = archCurve(a, c, h0, rise, pointed), T = stations(a, c, p.near ? 12 : 6);
  p.b.faceTo(T.map((t) => F.p(t, H(t), o)), F.e.nx, 0, F.e.nz);
}

export function vault(b: MeshBuf, F: Face, a: number, c: number, h0: number, rise: number, th: number, o0: number, o1: number, n: number, top: Surf, edge: Surf, under: Surf) {
  const I = archPts(a, c, h0, rise, n), O = I.map(([t, h]): XZ => [t, h + th]), e = F.e;
  soffit(b.paint(top), F, O, o0, o1, 1);
  soffit(b.paint(under), F, I, o0, o1);
  b.paint(edge);
  for (const [o, flip] of [[o1, false], [o0, true]] as [number, boolean][]) {
    const put = sheet(b, F, o, flip);
    for (let i = 0; i + 1 < I.length; i++) put.quad(I[i], I[i + 1], O[i + 1], O[i]);
  }
  for (const [t, s] of [[a, -1], [c, 1]]) { const k = s * F.sgn; b.faceTo([F.p(t, h0, o0), F.p(t, h0, o1), F.p(t, h0 + th, o1), F.p(t, h0 + th, o0)], e.tx * k, 0, e.tz * k); }
}

export function lantern(p: Pen, F: Face, t: number, h: number, o = 0) {
  if (!p.near) return;
  const b = p.b.paint(IRON);
  F.box(b, t - 0.06, t + 0.06, h - 0.16, h + 0.16, o, o + 0.03);
  F.box(b, t - 0.02, t + 0.02, h - 0.02, h + 0.02, o, o + 0.12, 3);
  F.box(b.paint(LAMP), t - 0.08, t + 0.08, h - 0.14, h + 0.12, o + 0.1, o + 0.26);
  F.box(b.paint(IRON), t - 0.11, t + 0.11, h + 0.12, h + 0.17, o + 0.07, o + 0.29);
  F.box(b, t - 0.06, t + 0.06, h + 0.17, h + 0.22, o + 0.12, o + 0.24, 1);
  if (p.close) F.box(b, t - 0.09, t + 0.09, h - 0.18, h - 0.14, o + 0.09, o + 0.27);
}

export function spout(p: Pen, F: Face, t: number, h0: number, h1: number, out = 0.1) {
  const b = p.b;
  if (!p.near) { F.quad(b, t - 0.05, t + 0.05, h0, h1, 0.1); return; }
  const top = out > 0.2 ? h1 - 0.4 : h1;
  F.box(b, t - 0.045, t + 0.045, h0 + 0.15, top, 0.04, 0.12, 3);
  if (out > 0.2) b.beam(F.p(t, top - 0.03, 0.08), F.p(t, h1, out), 0.09);
  b.beam(F.p(t, h0 + 0.2, 0.08), F.p(t, h0 + 0.08, 0.35), 0.09);
  if (p.close) for (let h = h0 + 1.2; h < top - 0.5; h += 2.4) F.box(b, t - 0.06, t + 0.06, h, h + 0.04, 0, 0.135);
}


export function wbox(b: MeshBuf, base: number, x0: number, x1: number, h0: number, h1: number, z0: number, z1: number, open = 1) {
  if (x1 - x0 < 1e-3 || z1 - z0 < 1e-3 || h1 - h0 < 1e-3) return;
  b.box((x0 + x1) / 2, base + h0, (z0 + z1) / 2, x1 - x0, h1 - h0, z1 - z0, 1, 0, open);
}

export function slab(p: Pen, q: P3[], th: number, top: Surf, edge: Surf, under: Surf = edge) {
  const b = p.b;
  b.paint(top, top.s === SURF.shingle || top.s === SURF.slate ? FIN.slope : 0).faceTo(q, 0, 1, 0);
  if (p.lod > 1) return;
  const lo = q.map(([x, y, z]): P3 => [x, y - th, z]);
  let cx = 0, cz = 0;
  for (const v of q) { cx += v[0] / q.length; cz += v[2] / q.length; }
  b.paint(edge);
  for (let i = 0; i < q.length; i++) { const j = (i + 1) % q.length; b.faceTo([q[i], q[j], lo[j], lo[i]], (q[i][0] + q[j][0]) / 2 - cx, 0, (q[i][2] + q[j][2]) / 2 - cz); }
  if (p.near) b.paint(under).faceTo(lo, 0, -1, 0);
}

export function rail(p: Pen, pts: P3[], tall = 1, pitch = 0.14, mid = false) {
  if (p.lod > 1) return;
  const b = p.b, Y = p.base;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [x0, h0, z0] = pts[i], [x1, h1, z1] = pts[i + 1], L = Math.hypot(x1 - x0, z1 - z0);
    if (L < 0.05) continue;
    const P = (u: number, up: number): P3 => [x0 + (x1 - x0) * u, Y + h0 + (h1 - h0) * u + up, z0 + (z1 - z0) * u];
    b.beam(P(0, tall), P(1, tall), 0.05);
    const posts = Math.max(1, Math.round(L / 1.8));
    for (let j = i ? 1 : 0; j <= posts; j++) b.beam(P(j / posts, 0), P(j / posts, tall), 0.05);
    if (!p.near) continue;
    if (mid) { b.beam(P(0, tall / 2), P(1, tall / 2), 0.04); continue; }
    b.beam(P(0, 0.1), P(1, 0.1), 0.035);
    const n = Math.max(1, Math.round(L / (p.close ? pitch : pitch * 2))), ux = ((x1 - x0) / L) * 0.012, uz = ((z1 - z0) / L) * 0.012;
    for (let j = 1; j < n; j++) {
      const [x, y, z] = P(j / n, 0.1), q: P3[] = [[x - ux, y, z - uz], [x + ux, y, z + uz], [x + ux, y + tall - 0.1, z + uz], [x - ux, y + tall - 0.1, z - uz]];
      b.face(q); b.face([...q].reverse());
    }
  }
}
export function railBlock(b: MeshBuf, base: number, pts: P3[], tall = 1) {
  for (let i = 0; i + 1 < pts.length; i++) {
    const [x0, h0, z0] = pts[i], [x1, h1, z1] = pts[i + 1];
    const q: P3[] = [[x0, base + h0, z0], [x1, base + h1, z1], [x1, base + h1 + tall, z1], [x0, base + h0 + tall, z0]];
    b.face(q); b.face([...q].reverse());
  }
}

export function chimney(p: Pen, x: number, z: number, sx: number, sz: number, h0: number, h1: number, body: Surf, cap: Surf, pots = 0) {
  const b = p.b.paint(body), Y = p.base;
  b.box(x, Y + h0, z, sx, h1 - h0 - 0.15, sz);
  if (p.lod > 1) return;
  if (p.near) b.box(x, Y + h1 - 0.45, z, sx + 0.1, 0.3, sz + 0.1, 1, 0, 2);
  b.paint(cap).box(x, Y + h1 - 0.15, z, sx + 0.2, 0.15, sz + 0.2, 1, 0, 0);
  for (let j = 0; j < pots && p.near; j++) {
    const u = (j - (pots - 1) / 2) * 0.5, along = sx >= sz;
    b.paint(paint(0x9a5a44, SURF.terracotta)).cyl(x + (along ? u : 0), Y + h1, z + (along ? 0 : u), 0.17, 0.14, 0.4, 8);
  }
}

export function flight(B: Build, i: number, F: Face, c: number, w: number, o: number, top: number, g: number, look: Surf = CONCRETE, tread = 0.32) {
  const rise = top - g;
  if (rise < 0.06) return o;
  const n = Math.max(1, Math.ceil(rise / 0.175 - 1e-6)), r = rise / n, a = c - w / 2, z = c + w / 2, end = o + (n - 1) * tread;
  B.add(i, (p) => {
    p.b.paint(look);
    if (p.lod > 1) { p.b.faceTo([F.p(a, top, o), F.p(z, top, o), F.p(z, g, end + tread), F.p(a, g, end + tread)], 0, 1, 0); return; }
    for (let j = 1; j < n; j++) F.box(p.b, a, z, g - 0.6, top - j * r, o + (j - 1) * tread, o + j * tread, 1);
  }, 2);
  B.block(i, (b) => {
    const out = end + tread;
    b.faceTo([F.p(a, top, o), F.p(z, top, o), F.p(z, g, out), F.p(a, g, out)], 0, 1, 0);
    for (const [t, s] of [[a, -1], [z, 1]]) b.faceTo([F.p(t, g - 0.5, o), F.p(t, top, o), F.p(t, g, out), F.p(t, g - 0.5, out)], F.e.tx * s * F.sgn, 0, F.e.tz * s * F.sgn);
  });
  return end + tread;
}


export interface RoofOpts {
  over?: [number, number];
  ends?: [number, number];
  edge: Surf; under?: Surf; th?: number;
  gable?: Surf;
  skip?: Dir[];
  riser?: Surf;
  deck?: boolean;
  gutter?: Surf;
}

export const dirOf = (e: Edge): Dir => (Math.abs(e.nx) > Math.abs(e.nz) ? (e.nx > 0 ? 'E' : 'W') : e.nz > 0 ? 'S' : 'N');

export function profileAt(prof: XZ[]) {
  return (t: number) => {
    let j = 0;
    while (j < prof.length - 2 && t > prof[j + 1][0]) j++;
    const [t0, h0] = prof[j], [t1, h1] = prof[j + 1];
    return t1 - t0 < 1e-6 ? Math.max(h0, h1) : h0 + ((h1 - h0) * (t - t0)) / (t1 - t0);
  };
}

export function roof(B: Build, i: number, axis: 0 | 1, prof: XZ[], o: RoofOpts) {
  const q = B.m.masses[i], d = B.m.detail![i], base = B.base, X = q.box;
  const [a0, a1] = axis ? [X.minX, X.maxX] : [X.minZ, X.maxZ];
  const [ov0, ov1] = o.over ?? [0, 0], [en0, en1] = o.ends ?? [0, 0], th = o.th ?? 0.18;
  const P = (a: number, t: number, h: number): P3 => (axis ? [a, base + h, t] : [t, base + h, a]);
  const H = profileAt(prof), foot = q.y1 - base, last = prof.length - 1;
  const ext = prof.map((v): XZ => [v[0], v[1]]);
  if (ov0 > 0) { ext[0] = [prof[0][0] - ov0, H(prof[0][0] - ov0)]; }
  if (ov1 > 0) { ext[last] = [prof[last][0] + ov1, H(prof[last][0] + ov1)]; }
  const A0 = a0 - en0, A1 = a1 + en1;
  const R: RoofPlan = { shape: 'gabled', lopsided: true, eave: q.y1, top: base + Math.max(...prof.map((v) => v[1])), faces: [], walls: [], flat: [], flatY: q.y1, ridges: [], eaves: [], box: d.roof.box, heightAt: (x, z) => base + H(axis ? z : x) };
  const dirT = (s: number): XZ => (axis ? [0, s] : [s, 0]), dirA = (s: number): XZ => (axis ? [s, 0] : [0, s]);
  const risers: { q: P3[]; n: XZ }[] = [];
  for (let j = 0; j < last; j++) {
    const [t0, h0] = ext[j], [t1, h1] = ext[j + 1];
    if (t1 - t0 < 1e-6) { risers.push({ q: [P(a0, t0, h0), P(a1, t0, h0), P(a1, t0, h1), P(a0, t0, h1)], n: dirT(h1 > h0 ? -1 : 1) }); continue; }
    if (o.deck && Math.abs(h1 - h0) < 1e-6) {
      const r: XZ[] = [P(a0, t0, h0), P(a1, t0, h0), P(a1, t1, h0), P(a0, t1, h0)].map((v): XZ => [v[0], v[2]]);
      R.flat.push([r]); R.flatY = base + h0; R.decked = true;
      continue;
    }
    R.faces.push([P(A0, t0, h0), P(A1, t0, h0), P(A1, t1, h1), P(A0, t1, h1)]);
  }
  for (const { e } of d.walls) {
    if (o.skip?.includes(dirOf(e))) continue;
    const ta = e.a[axis], tb = e.b[axis], len = tb - ta;
    const on = (u: number, h: number): P3 => [e.a[0] + (e.b[0] - e.a[0]) * u, base + h, e.a[1] + (e.b[1] - e.a[1]) * u];
    if (Math.abs(len) < 1e-6) {
      const outward = (axis ? e.nz : e.nx) > 0;
      const k = prof.findIndex((v, j) => j < last && Math.abs(v[0] - ta) < 1e-3 && Math.abs(prof[j + 1][0] - ta) < 1e-3);
      const h = k >= 0 ? prof[outward ? k : k + 1][1] : H(ta);
      if (h - foot > 0.01) R.walls.push({ e, pts: [on(0, foot), on(1, foot), on(1, h), on(0, h)], surf: o.gable });
      continue;
    }
    for (let j = 0; j < last; j++) {
      const [t0, h0] = prof[j], [t1, h1] = prof[j + 1];
      if (t1 - t0 < 1e-6 || Math.max(h0, h1) - foot < 0.01) continue;
      R.walls.push({ e, pts: [on((t0 - ta) / len, foot), on((t1 - ta) / len, foot), on((t1 - ta) / len, h1), on((t0 - ta) / len, h0)], surf: o.gable });
    }
  }
  d.roof = R; d.gables = undefined; ours.add(R);
  const dn = (v: P3, k = th): P3 => [v[0], v[1] - k, v[2]];
  B.add(i, (p) => {
    const b = p.b;
    for (const r of risers) b.paint(o.riser ?? o.gable ?? d.style.wall).faceTo(r.q, r.n[0], 0, r.n[1]);
    if (p.lod > 1) return;
    const band = (u: P3, v: P3, n: XZ) => b.paint(o.edge).faceTo([u, v, dn(v), dn(u)], n[0], 0, n[1]);
    const soffit = (s: P3[]) => { if (p.near) b.paint(o.under ?? o.edge).faceTo(s.map((v) => dn(v)), 0, -1, 0); };
    for (let j = 0; j < last; j++) {
      const [t0, h0] = ext[j], [t1, h1] = ext[j + 1];
      if (t1 - t0 < 1e-6) continue;
      if (en0 > 0) { band(P(A0, t0, h0), P(A0, t1, h1), dirA(-1)); soffit([P(A0, t0, h0), P(a0, t0, h0), P(a0, t1, h1), P(A0, t1, h1)]); }
      if (en1 > 0) { band(P(A1, t0, h0), P(A1, t1, h1), dirA(1)); soffit([P(a1, t0, h0), P(A1, t0, h0), P(A1, t1, h1), P(a1, t1, h1)]); }
    }
    for (const [ov, s, inner, outer] of [[ov0, -1, prof[0], ext[0]], [ov1, 1, prof[last], ext[last]]] as [number, number, XZ, XZ][]) {
      if (ov <= 0) continue;
      band(P(A0, outer[0], outer[1]), P(A1, outer[0], outer[1]), dirT(s));
      soffit([P(a0, inner[0], inner[1]), P(a1, inner[0], inner[1]), P(a1, outer[0], outer[1]), P(a0, outer[0], outer[1])]);
      if (o.gutter && p.near) {
        const g0 = outer[0], g1 = outer[0] + s * 0.13, lo = Math.min(g0, g1), hi = Math.max(g0, g1), h = outer[1] - 0.15;
        b.paint(o.gutter);
        if (axis) wbox(b, base, A0, A1, h, h + 0.13, lo, hi, 0); else wbox(b, base, lo, hi, h, h + 0.13, A0, A1, 0);
      }
    }
  }, 2);
  return H;
}

export function shed(p: Pen, axis: 0 | 1, a0: number, a1: number, prof: XZ[], th: number, top: Surf, edge: Surf, under: Surf = edge) {
  const P = (a: number, t: number, h: number): P3 => (axis ? [a, p.base + h, t] : [t, p.base + h, a]);
  for (let j = 0; j + 1 < prof.length; j++) slab(p, [P(a0, prof[j][0], prof[j][1]), P(a1, prof[j][0], prof[j][1]), P(a1, prof[j + 1][0], prof[j + 1][1]), P(a0, prof[j + 1][0], prof[j + 1][1])], th, top, edge, under);
}

export function infill(b: MeshBuf, F: Face, prof: XZ[], h0: number, o = 0, two = false) {
  for (let j = 0; j + 1 < prof.length; j++) {
    const [t0, u0] = prof[j], [t1, u1] = prof[j + 1];
    const q = [F.p(t0, h0, o), F.p(t1, h0, o), F.p(t1, u1, o), F.p(t0, u0, o)];
    b.faceTo(q, F.e.nx, 0, F.e.nz);
    if (two) b.faceTo(q, -F.e.nx, 0, -F.e.nz);
  }
}

export function barge(p: Pen, F: Face, prof: XZ[], w: number, d: number, o0 = 0) {
  const drop = prof.map(([t, h], j) => {
    const A = prof[Math.max(0, j - 1)], C = prof[Math.min(prof.length - 1, j + 1)];
    const g0 = j ? (h - A[1]) / (t - A[0]) : (C[1] - h) / (C[0] - t), g1 = j < prof.length - 1 ? (C[1] - h) / (C[0] - t) : g0;
    return (w * (Math.hypot(1, g0) + Math.hypot(1, g1))) / 2;
  });
  for (let j = 0; j + 1 < prof.length; j++) {
    const [t0, h0] = prof[j], [t1, h1] = prof[j + 1];
    F.prism(p.b, [[t0, h0 - drop[j]], [t1, h1 - drop[j + 1]], [t1, h1], [t0, h0]], p.lod ? o0 + d : o0, o0 + d);
  }
}

export function lift(B: Build, D: Doorway, y: number): Doorway {
  D.o.rise = Math.max(0, y - D.o.ground); D.o.ramp = false;
  return doorway(B.m, D.o)!;
}

export function gaps(a: number, c: number, h0: number, h1: number, holes: number[][]): XZ[] {
  const out: XZ[] = [];
  let t = a;
  for (const r of holes.filter((r) => r[2] < h1 && r[3] > h0 && r[1] > a && r[0] < c).sort((p, q) => p[0] - q[0])) {
    if (r[0] > t + 0.05) out.push([t, r[0]]);
    t = Math.max(t, r[1]);
  }
  if (c > t + 0.05) out.push([t, c]);
  return out;
}
export function gapsUp(t: number, h0: number, h1: number, holes: number[][]): XZ[] {
  return gaps(h0, h1, t - 0.05, t + 0.05, holes.map((r) => [r[2], r[3], r[0], r[1]]));
}

export function studs(p: Pen, F: Face, a: number, c: number, h0: number, top: (t: number) => number, pitch: number, holes: number[][], w = 0.16, d = 0.05) {
  const n = Math.max(1, Math.round((c - a) / pitch));
  for (let j = 0; j <= n; j++) {
    const t = a + ((c - a) * j) / n, h1 = Math.min(top(t - w / 2), top(t + w / 2));
    for (const [u, v] of gapsUp(t, h0, h1, holes)) if (v - u > 0.15) strip(p, F, t - w / 2, t + w / 2, u, v, d);
  }
}
export function girt(p: Pen, F: Face, a: number, c: number, h: number, holes: number[][], w = 0.18, d = 0.06) {
  for (const [u, v] of gaps(a, c, h - w / 2, h + w / 2, holes)) strip(p, F, u, v, h - w / 2, h + w / 2, d);
}

export function casing(p: Pen, D: Doorway, look: Surf, w = 0.18, d = 0.22) {
  const F = D.f, hw = D.o.w / 2;
  p.b.paint(look);
  for (const s of [-1, 1]) F.box(p.b, D.c + s * hw, D.c + s * (hw + w), D.floor - 0.3, D.head, 0, d, 1);
  F.box(p.b, D.c - hw - w, D.c + hw + w, D.head, D.head + w, 0, d);
}

export function noLamp(B: Build, D: Doorway) {
  B.add(D.i, (p) => {
    if (!p.near) return;
    const m = p.b, f = m.f, c = m.c, [cx, cy, cz] = D.f.p(D.c, D.floor + 1.95, 0.1);
    for (let t = m.ni - 3, stop = Math.max(0, m.ni - 400000); t >= stop; t -= 3) {
      const a = m.idx[t], sf = c[a * 4 + 3];
      if (sf !== SURF.lamp && sf !== SURF.metal) continue;
      if (sf !== SURF.lamp && (c[a * 4] !== 0x2e || c[a * 4 + 1] !== 0x30)) continue;
      const q = a * 10;
      if (Math.abs(f[q] - cx) < 2.4 && Math.abs(f[q + 2] - cz) < 2.4 && Math.abs(f[q + 1] - cy) < 0.7) m.idx[t + 1] = m.idx[t + 2] = a;
    }
  }, 0);
}

export class Canopy {
  readonly R: RoofPlan;
  private readonly B: Build; private readonly i: number;
  private readonly hs: ((x: number, z: number) => number)[] = [];
  constructor(B: Build, i: number) {
    this.B = B; this.i = i;
    const q = B.m.masses[i], d = B.m.detail![i];
    this.R = { shape: 'gabled', lopsided: true, eave: q.y1, top: q.y1, faces: [], walls: [], flat: [], flatY: q.y1, ridges: [], eaves: [], box: d.roof.box, heightAt: (x, z) => B.base + this.at(x, z) };
    d.roof = this.R; d.gables = undefined; ours.add(this.R);
  }
  at(x: number, z: number) { let h = this.R.eave - this.B.base; for (const f of this.hs) h = Math.max(h, f(x, z)); return h; }
  P([x, h, z]: P3): P3 { return [x, this.B.base + h, z]; }
  face(...q: P3[]) { this.R.faces.push(q.map((v) => this.P(v))); for (const v of q) this.R.top = Math.max(this.R.top, this.B.base + v[1]); }
  wall(F: Face, pts: XZ[], surf?: Surf) { this.R.walls.push({ e: F.e, pts: pts.map(([t, h]) => F.p(t, h)), surf }); }
  deck(x0: number, z0: number, x1: number, z1: number, h: number) {
    this.R.flat.push([[[x0, z0], [x1, z0], [x1, z1], [x0, z1]]]); this.R.flatY = this.B.base + h; this.R.decked = true;
    this.R.top = Math.max(this.R.top, this.R.flatY);
    this.hs.push((x, z) => (x >= x0 && x <= x1 && z >= z0 && z <= z1 ? h : -1));
  }
  prism(axis: 0 | 1, a0: number, a1: number, prof: XZ[]) {
    const P = (a: number, [t, h]: XZ): P3 => (axis ? [a, h, t] : [t, h, a]);
    for (let j = 0; j + 1 < prof.length; j++) this.face(P(a0, prof[j]), P(a1, prof[j]), P(a1, prof[j + 1]), P(a0, prof[j + 1]));
    return this.under(axis, a0, a1, prof);
  }
  under(axis: 0 | 1, a0: number, a1: number, prof: XZ[]) {
    const H = profileAt(prof);
    this.hs.push((x, z) => { const [a, t] = axis ? [x, z] : [z, x]; return a >= a0 && a <= a1 && t >= prof[0][0] && t <= prof[prof.length - 1][0] ? H(t) : -1; });
    return H;
  }
  eave(u: P3, v: P3, back: P3, look: Surf, th = 0.2, under: Surf = look) {
    const A = this.P(u), C = this.P(v), dn = (q: P3): P3 => [q[0], q[1] - th, q[2]], bk = (q: P3): P3 => [q[0] + back[0], q[1] + back[1] - th, q[2] + back[2]];
    this.B.add(this.i, (p) => {
      p.b.paint(look).faceTo([A, C, dn(C), dn(A)], -back[0], 0, -back[2]);
      if (p.near) p.b.paint(under).faceTo([dn(A), dn(C), bk(C), bk(A)], 0, -1, 0);
    });
  }
  cheek(x0: number, z0: number, x1: number, z1: number, lo0: number, lo1: number, hi0: number, hi1: number, nx: number, nz: number, look: Surf) {
    const q = ([[x0, lo0, z0], [x1, lo1, z1], [x1, hi1, z1], [x0, hi0, z0]] as P3[]).map((v) => this.P(v));
    this.B.add(this.i, (p) => p.b.paint(look).faceTo(q, nx, 0, nz), 2);
  }
}

export function archFrame(p: Pen, F: Face, c: number, w: number, h0: number, spring: number, rise: number, t: number, d: number, o0 = 0) {
  const a = c - w / 2, z = c + w / 2;
  strip(p, F, a - t, a, h0, spring, d, o0); strip(p, F, z, z + t, h0, spring, d, o0);
  archRing(p, F, a, z, spring, rise, t, d, o0);
}

export function pipe(p: Pen, x: number, h: number, z: number, tall = 0.5, r = 0.06) {
  p.b.cyl(x, p.base + h - 0.15, z, r, r, tall + 0.15, 6);
}

export function flood(p: Pen, F: Face, t: number, h: number) {
  F.box(p.b.paint(paint(0x8a8478, SURF.metal)), t - 0.16, t + 0.16, h - 0.12, h + 0.12, 0, 0.18);
  if (p.near) F.quad(p.b.paint(LAMP), t - 0.12, t + 0.12, h - 0.08, h + 0.08, 0.19);
}

export function hood(p: Pen, F: Face, c: number, w: number, h: number, out: number, top: Surf, edge: Surf) {
  const a = c - w / 2, z = c + w / 2;
  slab(p, [F.p(a, h + 0.35, 0), F.p(z, h + 0.35, 0), F.p(z, h, out), F.p(a, h, out)], 0.1, top, edge);
  if (!p.near) return;
  p.b.paint(edge);
  for (const t of [a + 0.15, z - 0.15]) {
    p.b.beam(F.p(t, h - 0.12, 0), F.p(t, h - 0.12, out - 0.05), 0.07);
    p.b.beam(F.p(t, h - 0.9, 0.03), F.p(t, h - 0.12, 0.03), 0.07);
    p.b.beam(F.p(t, h - 0.8, 0.03), F.p(t, h - 0.12, out * 0.75), 0.06);
  }
}

export function bow(p: Pen, F: Face, ta: number, ha: number, tb: number, hb: number, k: number, w = 0.2, d = 0.06, o0 = 0) {
  const n = p.close ? 7 : p.near ? 5 : 3, L = Math.hypot(tb - ta, hb - ha);
  const at = (u: number): XZ => { const q = (4 * u * (1 - u) * k) / L; return [ta + (tb - ta) * u - (hb - ha) * q, ha + (hb - ha) * u + (tb - ta) * q]; };
  for (let j = 0; j < n; j++) { const a = at(j / n), c = at((j + 1) / n); strut(p, F, a[0], a[1], c[0], c[1], w, d, o0); }
}

export function pierced(b: MeshBuf, F: Face, a: number, c: number, h0: number, top: (t: number) => number, breaks: number[], holes: number[][], o = 0) {
  const put = sheet(b, F, o), T = [...new Set([a, c, ...breaks, ...holes.flatMap((r) => [r[0], r[1]])].filter((t) => t >= a && t <= c))].sort((p, q) => p - q);
  for (let j = 0; j + 1 < T.length; j++) {
    const u = T[j], v = T[j + 1], m = (u + v) / 2, tu = top(u), tv = top(v);
    if (v - u < 1e-3) continue;
    let h = h0;
    for (const r of holes.filter((r) => r[0] <= m && r[1] >= m).sort((p, q) => p[2] - q[2])) {
      if (r[2] > h + 1e-3) put(u, v, h, h, r[2]);
      h = Math.max(h, r[3]);
    }
    if (Math.max(tu, tv) > h + 1e-3) put.quad([u, h], [v, h], [v, Math.max(h, tv)], [u, Math.max(h, tu)]);
  }
}
