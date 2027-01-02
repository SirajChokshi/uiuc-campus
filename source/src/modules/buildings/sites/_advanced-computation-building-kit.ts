import type { Fit } from '../place.ts';
import type { RoofPlan } from '../roof.ts';
import { ALL, B, L, R, T, Brush, hash, type P2 } from '../realism/mf-parts-core.ts';
import { railOn, type RailKind } from '../realism/mf-parts-rail.ts';
import { FIN } from '../realism/roofwork-kit.ts';
import { MeshBuf } from '../mesh.ts';
import { MODE, SURF, at, edgeAB, pt2, shade, type Door, type Edge, type MassSite, type Model, type P3, type Site, type Style, type Surf, type Win, type XZ } from './_api.ts';

export { ALL, B, L, R, T, FIN, hash, shade, type P2 };
export const sf = (c: number, s: number = SURF.plain): Surf => ({ c, s });
export type Coat = Surf & { fin?: number };
export const enamel = (c: number): Coat => ({ c, s: SURF.metal, fin: FIN.enamel });
export const metal = (c: number) => sf(c, SURF.metal);
export const CONC = sf(0xa6a298, SURF.concrete);
export const ALU = metal(0xb9bcbd);
export const DARK = metal(0x2c2e30);
export const BRONZE = metal(0x3b342d);
export const YELLOW = enamel(0xc8a12a);
export const GLOW = sf(0xffe0b0, SURF.lamp);
export const VOID = sf(0x1a1b1c);
export type Rect = [number, number, number, number];

let sink: MeshBuf | undefined;

export function quiet(st: Style) {
  st.plinthH = 0; st.baseCourse = false; st.cornice = 0; st.bands = false; st.trimGiven = false;
  st.feat = new Set(['no_clutter', 'no_sign', 'no_cornice']);
  delete st.ground; delete st.top; delete st.second;
  st.win = { ...st.win, mode: MODE.none };
  st.exact = true; st.door = 'flush'; st.steps = 0;
}

export interface Seat { deep: number; w: number; h: number }

export function takeOver(model: Model, roof?: (old: RoofPlan, i: number) => RoofPlan, seatOf?: (o: Door) => Seat | undefined) {
  model.detail!.forEach((d, i) => {
    for (const w of d.walls) {
      const fit: Fit = { cuts: [{ s0: -1, s1: w.e.len + 1, y0: -1e4, y1: 1e4 }], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [[-1, w.e.len + 1]] };
      w.fit = fit;
    }
    d.elements = [];
    delete d.gables;
    d.roof = roof ? roof(d.roof, i) : { ...d.roof, walls: [], eaves: [] };
  });
  for (const o of model.doors ?? []) {
    const seat = seatOf?.(o);
    o.kind = 'flush'; o.rise = 0; o.ramp = false; o.seat = seat ? -seat.deep : 0; delete o.hood; delete o.shade;
    if (seat) { o.w = seat.w; o.h = seat.h; }
  }
}

function undoor(k: MassSite) {
  const m = k.m, f = m.f, stop = Math.max(0, m.ni - 60000);
  for (const o of k.doors) {
    const e = o.wall.e, a = o.s - o.w / 2 - 0.45, b = o.s + o.w / 2 + 0.65, y0 = o.ground - 1.3, y1 = o.ground + o.rise + o.h + 0.2;
    const inside = (i: number) => {
      const q = i * 10, dx = f[q] - e.a[0], dz = f[q + 2] - e.a[1], s = dx * e.tx + dz * e.tz, d = dx * e.nx + dz * e.nz - (o.seat ?? 0), y = f[q + 1];
      return s > a && s < b && y > y0 && y < y1 && d > -0.02 && d < 0.7;
    };
    for (let t = m.ni - 3; t >= stop; t -= 3) {
      const i = m.idx[t];
      if (inside(i) && inside(m.idx[t + 1]) && inside(m.idx[t + 2])) m.idx[t + 1] = m.idx[t + 2] = i;
    }
  }
}

export interface Glass { frame?: number; cols?: number; rows?: number; lit?: number; tint?: number; lift?: number; fw?: number }

export class Kit {
  k: MassSite; g: Brush; col: boolean; lod: number; hi: boolean; close: boolean; base: number; e: Edge; n = 0;
  constructor(k: MassSite) {
    this.k = k; this.col = !!k.col; this.base = k.model.base;
    this.lod = k.lod > 0 ? Math.min(2, k.lod) : k.fine ? 0 : 1; this.hi = this.lod === 0; this.close = this.hi && k.close;
    this.e = k.detail.walls[0].e;
    const g = (this.g = new Brush());
    if (this.col) { sink ??= new MeshBuf(256); sink.nv = sink.ni = 0; }
    g.on(this.col ? sink! : k.m, this.e);
    g.base = this.base; g.lod = this.lod; g.hi = this.hi; g.close = this.close; g.col = this.col; g.off = 0;
  }
  on(a: XZ | Edge, b?: XZ) { this.e = b ? edgeAB(a as XZ, b) : (a as Edge); this.g.on(this.g.m, this.e); return this.g; }
  get len() { return this.e.len; }
  turned(s: number, o: number, dir: 1 | -1, f: (g: Brush) => void) {
    const e = this.e, p = pt2(e, s, o);
    const tx = -dir * e.nx, tz = -dir * e.nz;
    this.on({ a: p, b: [p[0] + tx, p[1] + tz], len: 1, tx, tz, nx: -tz, nz: tx });
    f(this.g);
    this.on(e);
  }
  xz(s: number, o = 0) { return pt2(this.e, s, o); }
  s(x: number, z: number) { const e = this.e; return (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz; }
  gy(s: number, o = 0.5) { const p = pt2(this.e, s, o); return this.k.groundY(p[0], p[1]) - this.base; }
  ground(x: number, z: number) { return this.k.groundY(x, z) - this.base; }
  use(s: Coat, k = 1, fin = s.fin ?? 0) { this.g.use(fin === FIN.enamel && s.s === SURF.plain ? { c: s.c, s: SURF.metal } : s, k); if (fin) this.g.m.style = fin; return this.g; }
  coat(s: Coat) { if (s.fin) this.k.m.paint(s, s.fin); else this.k.m.paint(s, 0, s.s === SURF.plain || s.s === SURF.metal ? 0 : this.k.gr); return this.k.m; }

  wall(s: Surf, s0: number, s1: number, y0: number, y1: number, holes: Rect[] = [], o = 0) {
    if (this.col || s1 - s0 < 1e-3 || y1 - y0 < 1e-3) return;
    const m = this.k.m, b = this.base, e = this.e;
    this.coat(s);
    if (holes.length) m.cuts = { e, list: holes.map((h) => ({ s0: h[0], s1: h[1], y0: h[2] + b, y1: h[3] + b })) };
    m.wall(e, s0, s1, y0 + b, y1 + b, s0, y0, o);
    m.cuts = null;
  }
  slope(s: Surf, s0: number, s1: number, y0: number, t0: number, t1: number, o = 0) {
    if (this.col || s1 - s0 < 1e-3) return;
    this.coat(s).wall(this.e, s0, s1, y0 + this.base, t0 + this.base, s0, y0, o, t1 + this.base);
  }
  glass(s0: number, s1: number, y0: number, y1: number, o: number, q: Glass = {}) {
    if (this.col) return;
    const W = s1 - s0, H = y1 - y0;
    if (W < 0.1 || H < 0.1) return;
    const w = Math.max(0.2, Math.round(W * 10) / 10), h = Math.max(0.3, Math.round(H * 10) / 10);
    const frame = q.frame ?? 0x3a3c3e, cols = q.cols ?? 1, rows = q.rows ?? 1, lit = q.lit ?? 0.45, tint = q.tint ?? 0x2e3a40, lift = q.lift ?? (h < 1.6 ? 0.9 : 0.3), fw = q.fw ?? 0.04;
    const room = this.k.detail.style.win.room;
    const win: Win = { mode: MODE.punched, floorH: h, w, h, sill: 0, recess: 0.05, cols, rows, trim: frame, trimBits: 0, frame, frameW: fw, seed: 3, lit, room, band: 0, glass: tint, group: 1, shutter: 0, accent: 0, lift, barred: true };
    const id = this.k.kit.id(`oe${w}|${h}|${frame}|${cols}|${rows}|${lit}|${tint}|${lift}|${fw}|${room}`, win);
    const m = this.k.m, e = this.e, b = this.base, v0 = m.nv, u = ((this.n++ * 7) % 31) * W;
    m.paint(sf(frame), id, W).wall(e, s0, s1, y0 + b, y1 + b, u, 0, o || 1e-4);
    for (let i = v0; i < m.nv; i++) m.f[i * 10 + 7] *= h / H;
    m.style = 0; m.bay = 0;
  }
  text(lines: string[], s: number, y: number, w: number, h: number, o: number, fg: number, bg: number, font?: string, back = false) {
    if (this.col || this.k.lod > 0) return;
    const e = this.e, d = back ? -1 : 1;
    this.k.signs.push({ text: lines[0], ...(lines.length > 1 ? { lines } : {}), p: at(e, s, y + this.base, o), nx: e.nx * d, nz: e.nz * d, w, h, fg, bg, serif: false, lit: false, ...(font ? { font } : {}) });
  }
  light(s: number, y: number, o = 0.9, intensity = 1.5, range = 9) { if (!this.col) this.k.castLight(at(this.e, s, y + this.base, o), { color: 0xffdcb0, intensity, range }); }
  solid(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number) { if (this.col) this.k.m.ebox(this.e, s0, s1, y0 + this.base, y1 + this.base, o0, o1, 0); }
  floor(p: P3[]) { if (this.col) this.k.m.faceTo(p.map((q) => at(this.e, q[0], q[1] + this.base, q[2])), 0, 1, 0); }
  poly(s: Surf, p: P3[], d: P3 = [0, 1, 0], fin = 0) { if (!this.col) this.k.m.paint(s, fin).faceTo(p.map((q): P3 => [q[0], q[1] + this.base, q[2]]), d[0], d[1], d[2]); }
  flat(s0: number, s1: number, o0: number, o1: number, y: number, up = 1, ao = 1) { this.g.q([s0, y, o0], [s1, y, o0], [s1, y, o1], [s0, y, o1], [0, up, 0], ao); }
  side(s: number, o0: number, o1: number, y0: number, y1: number, d: number, ao = 1) { this.g.q([s, y0, o0], [s, y0, o1], [s, y1, o1], [s, y1, o0], [d, 0, 0], ao); }
  reveal(s: Surf, r: Rect, deep: number, sides = ALL, o = 0) { this.use(s).ring(r[0], r[1], r[2], r[3], o, 0, o - deep, true, 0.85, 0.55, sides, 0.8); }
}

export function shell(id: string, o: { style?: Site['style']; arrange?: Site['arrange']; draw: (c: Kit) => void; collide?: (c: Kit) => void; bare?: boolean }): Site {
  return {
    id, style: o.style, arrange: o.arrange,
    draw(k) {
      if (o.bare) { const m = k.m; for (let t = m.ni - 3, stop = Math.max(0, m.ni - 20000); t >= stop; t -= 3) if (m.f[m.idx[t] * 10 + 9] === FIN.enamel) m.idx[t + 1] = m.idx[t + 2] = m.idx[t]; }
      undoor(k); if (k.index === k.model.masses.length - 1) o.draw(new Kit(k)); },
    collide(k) { if (k.index === 0 && o.collide) o.collide(new Kit(k)); },
  };
}

export const doorAt = (c: Kit, x: number, z: number): Door => {
  let best = c.k.model.doors![0], bd = Infinity;
  for (const o of c.k.model.doors!) { const d = Math.hypot(o.src.at[0] - x, o.src.at[1] - z); if (d < bd) { bd = d; best = o; } }
  return best;
};


export interface DoorLook { frame?: Surf; leaf?: Surf; glass?: boolean; lite?: boolean; reveal?: Surf; deep?: number; o?: number; leaves?: number; transom?: number; kick?: boolean }

export function door(c: Kit, r: Rect, q: DoorLook = {}) {
  const [a, b, y, top] = r, o = q.o ?? 0, deep = q.deep ?? 0.15, z = o - deep, W = b - a;
  const fr = q.frame ?? ALU, lf = q.leaf ?? fr, n = q.leaves ?? (W < 1.4 ? 1 : 2), lw = W / n, g = c.g;
  const head = top - (q.transom ?? 0);
  if (q.reveal) c.reveal(q.reveal, r, deep + 0.02, L | R | T, o);
  c.use(CONC); c.flat(a, b, z - 0.02, o, y + 0.005, 1, 0.8);
  if (q.transom) c.glass(a, b, head, top, z, { frame: fr.c, cols: n, lit: 0.9 });
  if (q.glass) {
    for (let i = 0; i < n; i++) c.glass(a + i * lw, a + (i + 1) * lw, y, head, z, { frame: lf.c, lit: 0.9, lift: 0.25 });
    if (c.lod > 1) return;
    c.use(lf);
    for (let i = 0; i < n; i++) {
      const p = a + i * lw;
      g.frame(p, p + lw, y, head, 0.1, z + 0.04, z, 1, ALL, 0.25, c.hi);
      if (c.hi) {
        g.rail(y + 1.0, 0.08, p + 0.1, p + lw - 0.1, z + 0.035, z);
        if (c.close) {
          c.use(ALU);
          g.tube([[p + 0.14, y + 1.0, z + 0.1], [p + lw - 0.14, y + 1.0, z + 0.1]], 0.018, 6);
          for (const t of [0.17, lw - 0.17]) g.bar([p + t, y + 1, z + 0.03], [p + t, y + 1, z + 0.1], 0.025);
          c.use(lf);
        }
      }
    }
  } else {
    c.use(lf).front(a, b, y, head, z, 0.85, 1);
    if (c.lod > 1) return;
    for (let i = 0; i < n; i++) {
      const p = a + i * lw, mid = p + lw / 2;
      if (q.lite) {
        c.glass(mid - 0.12, mid + 0.12, y + 1.2, y + 1.85, z + 0.01, { frame: lf.c, lit: 0.9 });
        if (c.hi) c.use(lf, 0.8).frame(mid - 0.16, mid + 0.16, y + 1.16, y + 1.89, 0.04, z + 0.025, z);
      }
      if (!c.hi) continue;
      if (i) c.use(lf, 0.45).front(p - 0.007, p + 0.007, y, head, z + 0.005);
      c.use(ALU, 0.85);
      if (q.kick !== false) g.front(p + 0.08, p + lw - 0.08, y + 0.03, y + 0.28, z + 0.006);
      const h = i === 0 ? p + lw - 0.13 : p + 0.13, dir = i === 0 ? -1 : 1;
      g.box(h - 0.03, h + 0.03, y + 0.96, y + 1.08, z, z + 0.05, 0);
      if (c.close) {
        g.bar([h, y + 1.02, z + 0.06], [h + dir * 0.13, y + 1.02, z + 0.06], 0.025, 0.025, 1, true);
        const hg = i === 0 ? p + 0.06 : p + lw - 0.06;
        for (const t of [0.3, 1.1, 1.9]) g.box(hg - 0.012, hg + 0.012, y + t, y + t + 0.11, z, z + 0.03, 0);
      }
    }
  }
  c.use(fr);
  if (q.transom) g.rail(head, 0.1, a, b, z + 0.06, z, 1, !c.hi);
  g.frame(a, b, y, top, 0.06, z + 0.07, z, 1, L | R | T, 0, c.hi);
  if (c.hi) c.use(ALU, 0.8).box(a, b, y, y + 0.015, z - 0.02, z + 0.1, 0, T);
}

export interface WinLook { frame?: Surf; reveal?: Surf; deep?: number; o?: number; cols?: number; rows?: number; lit?: number; fw?: number; mw?: number; tint?: number; rails?: number[]; posts?: number[]; sill?: Surf; casing?: Surf; cw?: number }

export function window_(c: Kit, r: Rect, q: WinLook = {}) {
  const [a, b, y0, y1] = r, o = q.o ?? 0, deep = c.lod > 1 ? 0 : q.deep ?? 0.12, z = o - deep, fr = q.frame ?? ALU, g = c.g;
  const cols = q.cols ?? 1, rows = q.rows ?? 1, W = b - a, H = y1 - y0;
  if (!c.hi) {
    if (deep > 0 && q.reveal) c.reveal(q.reveal, r, deep, L | R | T, o);
    c.glass(a, b, y0, y1, c.lod > 1 ? o + 0.03 : z, { frame: fr.c, cols, rows, lit: q.lit, tint: q.tint, fw: 0.06 });
    if (q.casing && c.lod === 1) c.use(q.casing).frame(a - 0.1, b + 0.1, y0 - 0.1, y1 + 0.1, 0.1, o + 0.02, o, 1, ALL, 0.1, false);
    return;
  }
  if (q.reveal) c.reveal(q.reveal, r, deep + 0.01, ALL, o);
  c.glass(a, b, y0, y1, z, { frame: fr.c, lit: q.lit, tint: q.tint, fw: 0.02 });
  const fw = q.fw ?? 0.06, mw = q.mw ?? 0.05;
  c.use(fr).frame(a, b, y0, y1, fw, z + 0.05, z);
  for (let i = 1; i < cols; i++) g.post(a + (W * i) / cols, mw, y0 + fw, y1 - fw, z + 0.045, z, 1, !c.close);
  for (let i = 1; i < rows; i++) g.rail(y0 + (H * i) / rows, mw, a + fw, b - fw, z + 0.04, z, 1, !c.close);
  for (const t of q.rails ?? []) g.rail(t, mw, a + fw, b - fw, z + 0.04, z, 1, !c.close);
  for (const t of q.posts ?? []) g.post(t, mw, y0 + fw, y1 - fw, z + 0.045, z, 1, !c.close);
  if (q.sill) c.use(q.sill).run(a - 0.04, b + 0.04, [[z, y0 - 0.05], [o + 0.05, y0 - 0.05], [o + 0.05, y0 - 0.01], [z, y0 + 0.02]], true);
  if (q.casing) {
    const w = q.cw ?? 0.1;
    c.use(q.casing);
    g.box(a - w, a, y0, y1, o, o + 0.025, 0.005, L | R); g.box(b, b + w, y0, y1, o, o + 0.025, 0.005, L | R);
    g.box(a - w - 0.02, b + w + 0.02, y1, y1 + w, o, o + 0.035, 0.005);
    g.box(a - w - 0.03, b + w + 0.03, y0 - 0.05, y0, o, o + 0.06, 0.005);
  }
}

export function overhead(c: Kit, r: Rect, leaf: Surf, trim: Surf, reveal: Surf, deep = 0.2, lights = -1) {
  const [a, b, y, top] = r, g = c.g, z = -deep, n = Math.max(4, Math.round((top - y) / 0.6)), st = (top - y) / n;
  if (!c.hi) { c.use(leaf).front(a, b, y, top, c.lod > 1 ? 0.03 : z); if (c.lod === 1) c.reveal(reveal, r, deep, L | R | T); return; }
  c.reveal(reveal, r, deep + 0.03, L | R | T);
  c.use(CONC); c.flat(a, b, z - 0.03, 0, y + 0.005);
  c.use(leaf, 0.75).front(a, b, y, top, z - 0.02);
  for (let i = 0; i < n; i++) {
    const lo = y + i * st;
    c.use(leaf).box(a, b, lo + 0.015, lo + st - 0.015, z - 0.02, z, 0, B | T);
    if (i === lights) for (let j = 0; j < 4; j++) { const w = (b - a) / 4; c.glass(a + j * w + 0.15, a + (j + 1) * w - 0.15, lo + 0.13, lo + st - 0.13, z + 0.01, { frame: 0x333333, lit: 0.6 }); }
    else if (c.close) { c.use(leaf, 0.9); for (const f of [0.33, 0.66]) g.front(a + 0.06, b - 0.06, lo + st * f - 0.012, lo + st * f + 0.012, z + 0.008); }
  }
  c.use(VOID).front(a, b, y, y + 0.05, z + 0.015);
  c.use(trim);
  g.box(a - 0.1, a + 0.02, y, top + 0.1, 0, 0.04, 0.005);
  g.box(b - 0.02, b + 0.1, y, top + 0.1, 0, 0.04, 0.005);
  g.box(a + 0.02, b - 0.02, top - 0.02, top + 0.1, 0, 0.04, 0.005, B | T);
}


export function wallPack(c: Kit, s: number, y: number, body: Surf = BRONZE, o = 0) {
  if (c.lod > 1) return;
  const g = c.use(body);
  if (!c.hi) { g.front(s - 0.17, s + 0.17, y - 0.14, y + 0.14, o + 0.15); return; }
  g.cheek([[o, y - 0.14], [o + 0.1, y - 0.14], [o + 0.24, y - 0.02], [o + 0.24, y + 0.06], [o + 0.12, y + 0.14], [o, y + 0.14]], s - 0.17, s + 0.17);
  c.use(GLOW).q([s - 0.13, y - 0.15, o + 0.1], [s + 0.13, y - 0.15, o + 0.1], [s + 0.13, y - 0.03, o + 0.25], [s - 0.13, y - 0.03, o + 0.25], [0, -1, 1]);
}

export function bollard(c: Kit, s: number, o: number, col: Surf = YELLOW, h = 1.2, r = 0.09) {
  const y = c.gy(s, o);
  c.solid(s - r, s + r, y - 0.3, y + h, o - r, o + r);
  if (c.col || c.lod > 1) return;
  const g = c.use(col);
  if (!c.hi) { g.cyl(s, o, y - 0.2, y + h, r, 5, r, false); return; }
  g.lathe(s, o, [[r, y - 0.3], [r, y + h - 0.06], [r * 0.7, y + h], [0, y + h + 0.02]], 12);
  if (c.close) c.use(col, 0.7).cyl(s, o, y - 0.05, y + 0.12, r + 0.004, 12, r + 0.004, false);
}

function blockI(c: Kit, s: number, y: number, h: number, o: number, back = false) {
  const u = h / 10, g = c.use(sf(0xe84a27));
  const f = (a: number, b: number, p: number, q: number) => (back ? g.q([a, p, o], [b, p, o], [b, q, o], [a, q, o], [0, 0, -1]) : g.front(a, b, p, q, o));
  f(s - 3 * u, s + 3 * u, y + 3 * u, y + 5 * u); f(s - 3 * u, s + 3 * u, y - 5 * u, y - 3 * u); f(s - 1.4 * u, s + 1.4 * u, y - 3 * u, y + 3 * u);
}

export function plaque(c: Kit, name: string[], addr: string, s: number, y: number, W = 1.2, o = 0) {
  if (c.lod > 1 || c.col) return;
  const NAVY = 0x1d2433, H = W * 0.72, a = s - W / 2, b = s + W / 2, lo = y - H / 2, hi = y + H / 2, z = o + 0.04;
  c.use(sf(NAVY)).box(a, b, lo, hi, o, z, 0.006);
  if (c.k.lod > 0) return;
  blockI(c, a + W * 0.13, hi - H * 0.15, H * 0.16, z + 0.006);
  if (c.close) { c.use(ALU); for (const i of [a + 0.04, b - 0.04]) for (const j of [lo + 0.04, hi - 0.04]) c.g.disc(i, j, z, z + 0.008, 0.012, 6); }
  c.text(['University of Illinois'], s + W * 0.08, hi - H * 0.15, W * 0.7, H * 0.13, z + 0.01, 0xf2f2f0, NAVY);
  name.forEach((l, i) => c.text([l], s, y - H * 0.03 + ((name.length - 1) / 2 - i) * H * 0.2, W * 0.94, H * 0.2, z + 0.01, 0xf2f2f0, NAVY, 'condensed'));
  c.text([addr], s, lo + H * 0.13, W * 0.7, H * 0.1, z + 0.01, 0xd8d8d4, NAVY, 'condensed');
}

export function postSign(c: Kit, name: string[], addr: string, s: number, o: number, W = 1.8) {
  const y0 = c.gy(s, o), H = W * 0.62, lo = y0 + 0.9, hi = lo + H, a = s - W / 2, b = s + W / 2, BG = 0x2e2f32, BLUE = 0x1f3a8a;
  c.solid(a - 0.1, b + 0.1, y0 - 0.4, hi + 0.1, o - 0.05, o + 0.05);
  if (c.col || c.lod > 1) return;
  const g = c.use(metal(0x3a3b3e));
  for (const x of [a - 0.1, b]) g.cube(x, x + 0.1, y0 - 0.4, hi + 0.1, o - 0.05, o + 0.05);
  g.cube(a, b, hi, hi + 0.1, o - 0.05, o + 0.05);
  c.use(sf(BG)).cube(a, b, lo, hi, o - 0.03, o + 0.03, 0, B);
  c.use(sf(BLUE)).cube(a + 0.05, b - 0.05, hi - H * 0.24, hi - 0.05, o - 0.036, o + 0.036, 0, 0);
  for (const back of [false, true]) {
    const z = back ? o - 0.048 : o + 0.048;
    if (c.hi) for (const x of [a + 0.16, b - 0.16]) blockI(c, x, hi - H * 0.12 - 0.025, H * 0.13, back ? o - 0.042 : o + 0.042, back);
    c.text(['UNIVERSITY OF ILLINOIS'], s, hi - H * 0.12 - 0.025, W - 0.6, H * 0.13, z, 0xffffff, BLUE, undefined, back);
    name.forEach((l, i) => c.text([l], s, lo + H * 0.48 + ((name.length - 1) / 2 - i) * H * 0.17, W * 0.92, H * 0.17, z, 0xf4f4f2, BG, undefined, back));
    c.text([addr], s, lo + H * 0.14, W * 0.6, H * 0.09, z, 0xd0d0cc, BG, undefined, back);
  }
}

export function reader(c: Kit, s: number, y: number, o = 0) {
  if (!c.close) return;
  c.use(DARK).box(s - 0.05, s + 0.05, y - 0.08, y + 0.08, o, o + 0.035, 0.005);
  c.use(sf(0x40c060, SURF.lamp)).front(s - 0.015, s + 0.015, y + 0.04, y + 0.055, o + 0.04);
}
export function accessPlate(c: Kit, s: number, y: number, o = 0) {
  if (!c.hi) return;
  const blue = sf(0x2a4f8a);
  c.use(blue).box(s - 0.12, s + 0.12, y - 0.15, y + 0.15, o, o + 0.012, 0);
  if (!c.close) return;
  const g = c.use(sf(0xe8e8e8));
  g.disc(s, y + 0.08, o + 0.012, o + 0.016, 0.025, 8);
  g.front(s - 0.02, s + 0.02, y - 0.03, y + 0.05, o + 0.017);
  g.front(s - 0.02, s + 0.06, y - 0.04, y - 0.01, o + 0.018);
  g.disc(s - 0.02, y - 0.06, o + 0.012, o + 0.015, 0.06, 10);
  c.use(blue).disc(s - 0.02, y - 0.06, o + 0.015, o + 0.0165, 0.042, 10);
}

export function ribs(c: Kit, s: Surf, s0: number, s1: number, y0: number, top: (s: number) => number, holes: Rect[] = [], o = 0, pitch = 0.305) {
  if (!c.hi) return;
  const n = Math.max(1, Math.round((s1 - s0) / pitch)), st = (s1 - s0) / n, g = c.use(s), f = 0.018, r = 0.045, d = o + 0.03;
  const seg = (x: number, lo: number, hi: number) => {
    if (hi - lo < 0.08) return;
    if (!c.close) { g.q([x - r, lo, o], [x, lo, d], [x, hi, d], [x - r, hi, o], [-1, 0, 1], 0.8, 0.8); g.q([x, lo, d], [x + r, lo, o], [x + r, hi, o], [x, hi, d], [1, 0, 1], 0.8, 0.8); return; }
    g.front(x - f, x + f, lo, hi, d);
    g.q([x - r, lo, o], [x - f, lo, d], [x - f, hi, d], [x - r, hi, o], [-1, 0, 1], 0.8, 0.8);
    g.q([x + f, lo, d], [x + r, lo, o], [x + r, hi, o], [x + f, hi, d], [1, 0, 1], 0.8, 0.8);
  };
  for (let i = 0; i < n; i++) {
    const x = s0 + (i + 0.5) * st;
    let lo = y0;
    for (const h of holes) if (x > h[0] - r && x < h[1] + r && h[3] > lo) { seg(x, lo, h[2]); lo = h[3]; }
    seg(x, lo, top(x));
  }
}

export function leader(c: Kit, s: number, y1: number, out: number, col: Surf, o = 0.1) {
  if (c.lod > 1) return;
  const y0 = c.gy(s, 0.3), g = c.use(col);
  if (!c.hi) { g.post(s, 0.1, y0 + 0.2, y1, o + 0.05, o - 0.05, 1, true); return; }
  const k = Math.max(0, out - o);
  const P: P3[] = k > 0.05 ? [[s, y1, out], [s, y1 - 0.12, out], [s, y1 - 0.12 - k, o]] : [[s, y1, o]];
  P.push([s, y0 + 0.35, o], [s, y0 + 0.15, o + 0.25]);
  for (let i = 0; i + 1 < P.length; i++) g.bar(P[i], P[i + 1], 0.1, 0.08, 1, true);
  if (c.close) { c.use(col, 0.85); for (let y = y0 + 1.2; y < y1 - 0.8; y += 1.8) g.box(s - 0.07, s + 0.07, y, y + 0.04, 0, o + 0.05, 0); }
}

export function gutter(c: Kit, s0: number, s1: number, y: number, col: Surf, o = 0) {
  if (c.lod > 1) return;
  const g = c.use(col);
  if (!c.hi) { g.run(s0, s1, [[o, y - 0.18], [o + 0.16, y - 0.18], [o + 0.18, y], [o, y]], false); return; }
  g.run(s0, s1, [[o, y - 0.18], [o + 0.12, y - 0.18], [o + 0.17, y - 0.1], [o + 0.18, y], [o, y]], true);
  if (c.close) { c.use(col, 0.55); c.flat(s0 + 0.02, s1 - 0.02, o + 0.02, o + 0.16, y + 0.004); }
}

export function rail(c: Kit, path: P3[], col: Surf = ALU, kind: RailKind = 'pipe', h = 0.95) {
  if (c.col) {
    for (let i = 0; i + 1 < path.length; i++) { const p = path[i], q = path[i + 1]; c.solid(Math.min(p[0], q[0]) - 0.03, Math.max(p[0], q[0]) + 0.03, Math.min(p[1], q[1]), Math.max(p[1], q[1]) + h, Math.min(p[2], q[2]) - 0.03, Math.max(p[2], q[2]) + 0.03); }
    return;
  }
  if (c.lod < 2) railOn(c.g, path, { kind, surf: col, h }, col);
}

export function louvre(c: Kit, s: number, y: number, w: number, h: number, col: Surf = ALU, o = 0) {
  if (c.lod > 1) return;
  const a = s - w / 2, b = s + w / 2, lo = y - h / 2, hi = y + h / 2;
  if (!c.close) { c.use(sf(shade(col.c, 0.8), SURF.louver)).box(a, b, lo, hi, o, o + 0.05, 0); return; }
  c.use(VOID).front(a, b, lo, hi, o + 0.01);
  const g = c.use(col), n = Math.max(3, Math.round(h / 0.1)), st = h / n;
  for (let i = 0; i < n; i++) { const t = lo + i * st; g.q([a, t, o + 0.06], [b, t, o + 0.06], [b, t + st, o + 0.01], [a, t + st, o + 0.01], [0, 1, 1]); }
  g.box(a - 0.04, a, lo - 0.04, hi + 0.04, o, o + 0.07, 0); g.box(b, b + 0.04, lo - 0.04, hi + 0.04, o, o + 0.07, 0);
  g.box(a, b, hi, hi + 0.04, o, o + 0.07, 0, B | T); g.box(a, b, lo - 0.04, lo, o, o + 0.07, 0, B | T);
}

export function condenser(c: Kit, s: number, o = 0.75, col: Surf = metal(0xa8a79f)) {
  const y = c.gy(s, o), h = 0.42;
  c.solid(s - h, s + h, y - 0.4, y + 0.95, o - h, o + h);
  if (c.col || c.lod > 1) return;
  c.use(CONC).cube(s - h - 0.1, s + h + 0.1, y - 0.4, y + 0.08, o - h - 0.1, o + h + 0.1);
  c.use(sf(0x5a5c5c, SURF.louver)).cube(s - h, s + h, y + 0.08, y + 0.88, o - h, o + h, 0, L | R);
  const g = c.use(col); g.cube(s - h - 0.02, s + h + 0.02, y + 0.88, y + 0.95, o - h - 0.02, o + h + 0.02);
  if (!c.hi) return;
  c.use(VOID).lathe(s, o, [[h * 0.8, y + 0.96], [0, y + 0.96]], 12);
  if (c.close) {
    c.use(col); for (const i of [-1, 1]) for (const j of [-1, 1]) g.bar([s + i * h, y + 0.08, o + j * h], [s + i * h, y + 0.9, o + j * h], 0.06);
    c.use(sf(0x333333)).tube([[s + 0.2, y + 0.3, o - h], [s + 0.2, y + 0.3, 0.05], [s + 0.2, y + 1.1, 0.05], [s + 0.2, y + 1.1, 0]], 0.03, 6);
    c.use(metal(0x8a8d8e)).box(s - 0.4, s - 0.2, y + 1.2, y + 1.5, 0, 0.1);
  }
}

export function transformer(c: Kit, s: number, o: number) {
  const y = c.gy(s, o), col = sf(0x4a5746);
  c.solid(s - 0.8, s + 0.8, y - 0.4, y + 1.45, o - 0.7, o + 0.65);
  if (c.col || c.lod > 1) return;
  c.use(CONC).cube(s - 0.95, s + 0.95, y - 0.4, y + 0.12, o - 0.85, o + 0.85);
  const g = c.use(col, 1, FIN.enamel);
  g.cube(s - 0.75, s + 0.75, y + 0.12, y + 1.35, o - 0.65, o + 0.6, 0.02);
  g.cheek([[o - 0.68, y + 1.35], [o + 0.64, y + 1.35], [o + 0.64, y + 1.4], [o - 0.68, y + 1.48]], s - 0.78, s + 0.78, 1, true);
  if (c.hi) {
    c.use(col, 0.6).front(s - 0.01, s + 0.01, y + 0.2, y + 1.3, o + 0.606);
    c.use(YELLOW).front(s + 0.2, s + 0.45, y + 0.9, y + 1.1, o + 0.608);
    c.use(ALU).box(s - 0.08, s - 0.03, y + 0.7, y + 0.85, o + 0.6, o + 0.64, 0);
  }
}

export function pad(c: Kit, s0: number, s1: number, y: number, d = 1.5) {
  if (c.lod > 1 || c.col) return;
  const n = c.hi ? Math.max(1, Math.ceil(d / 0.8)) : 1, up = 0.07, g = c.use(CONC);
  const Y = (s: number, o: number) => Math.max(c.gy(s, o), o < 0.01 ? y : -1e9) + up;
  let pa = Y(s0, 0), pb = Y(s1, 0);
  for (let i = 1; i <= n; i++) {
    const o0 = (d * (i - 1)) / n, o1 = (d * i) / n, qa = Y(s0, o1), qb = Y(s1, o1);
    g.q([s0, pa, o0], [s1, pb, o0], [s1, qb, o1], [s0, qa, o1], [0, 1, 0.1]);
    g.q([s0, pa - 0.5, o0], [s0, qa - 0.5, o1], [s0, qa, o1], [s0, pa, o0], [-1, 0, 0], 0.8, 0.9);
    g.q([s1, pb - 0.5, o0], [s1, qb - 0.5, o1], [s1, qb, o1], [s1, pb, o0], [1, 0, 0], 0.8, 0.9);
    pa = qa; pb = qb;
  }
  g.q([s0, pa - 0.5, d], [s1, pb - 0.5, d], [s1, pb, d], [s0, pa, d], [0, 0, 1], 0.8, 0.9);
}

export function vault(c: Kit, s: Surf, s0: number, s1: number, sec: P2[], fin: number = FIN.slope) {
  if (c.col) return;
  const g = c.use(s, 1, fin), m = g.m, i0 = m.nv, n = sec.length;
  let acc = 0;
  for (let i = 0; i < n; i++) {
    const p = sec[Math.max(0, i - 1)], q = sec[Math.min(n - 1, i + 1)];
    let no = -(q[1] - p[1]), ny = q[0] - p[0];
    if (ny < 0) { no = -no; ny = -ny; }
    const l = Math.hypot(no, ny) || 1;
    if (i) acc += Math.hypot(sec[i][0] - sec[i - 1][0], sec[i][1] - sec[i - 1][1]);
    g.v(s0, sec[i][1], sec[i][0], 0, ny / l, no / l, 1, s0, acc);
    g.v(s1, sec[i][1], sec[i][0], 0, ny / l, no / l, 1, s1, acc);
  }
  const fwd = sec[n - 1][0] > sec[0][0];
  for (let i = 0; i + 1 < n; i++) { const a = i0 + i * 2; if (fwd) m.q(a, a + 2, a + 3, a + 1); else m.q(a, a + 1, a + 3, a + 2); }
}

export function hood(c: Kit, s0: number, s1: number, y: number, d: number, col: Surf, rods = true) {
  if (c.lod > 1) return;
  c.use(col).box(s0, s1, y, y + 0.14, 0, d, 0.01);
  if (!c.hi) return;
  c.use(GLOW); c.flat((s0 + s1) / 2 - 0.25, (s0 + s1) / 2 + 0.25, d * 0.45, d * 0.45 + 0.15, y - 0.01, -1);
  if (rods) { c.use(col); for (const s of [s0 + 0.15, s1 - 0.15]) c.g.bar([s, y + 0.14, d - 0.1], [s, y + 0.14 + d * 0.7, 0], 0.03); }
}

export function stoop(c: Kit, s0: number, s1: number, y: number, land = 1.2) {
  const g0 = c.gy((s0 + s1) / 2, land + 0.6), rise = y - g0, n = Math.max(1, Math.ceil(rise / 0.17)), r = rise / n, end = land + (n - 1) * 0.32;
  if (c.col) {
    c.floor([[s0, y, 0], [s1, y, 0], [s1, y, land], [s0, y, land]]);
    c.floor([[s0, y, land], [s1, y, land], [s1, g0, end + 0.4], [s0, g0, end + 0.4]]);
    return;
  }
  if (c.lod > 1) return;
  const g = c.use(CONC);
  for (let i = 0; i < n; i++) g.box(s0, s1, g0 - 0.8, y - i * r, i ? land + (i - 1) * 0.32 : 0, land + i * 0.32, 0.01, L | R | T);
}

export function eave(c: Kit, s0: number, s1: number, y: number, d: number, col: Surf, h = 0.22) {
  const g = c.use(col);
  g.front(s0, s1, y - h, y + 0.01, d);
  if (c.lod > 1) return;
  c.flat(s0, s1, -0.02, d, y - h, -1, 0.75);
  c.side(s0, -0.02, d, y - h, y, -1); c.side(s1, -0.02, d, y - h, y, 1);
  gutter(c, s0, s1, y - 0.01, col, d);
}
export function rake(c: Kit, s0: number, y0: number, s1: number, y1: number, d: number, col: Surf, h = 0.22) {
  const g = c.use(col);
  g.q([s0, y0 - h, d], [s1, y1 - h, d], [s1, y1 + 0.01, d], [s0, y0 + 0.01, d], [0, 0, 1]);
  if (c.lod > 1) return;
  g.q([s0, y0 - h, -0.02], [s1, y1 - h, -0.02], [s1, y1 - h, d], [s0, y0 - h, d], [0, -1, 0], 0.75);
}
export function between(s0: number, s1: number, y: number, holes: Rect[], pad = 0): [number, number][] {
  const out: [number, number][] = [];
  let s = s0;
  for (const h of holes.filter((h) => h[2] < y && h[3] > y).sort((p, q) => p[0] - q[0])) { if (h[0] - pad - s > 0.02) out.push([s, h[0] - pad]); s = Math.max(s, h[1] + pad); }
  if (s1 - s > 0.02) out.push([s, s1]);
  return out;
}
export const cuts = (c: Kit, holes: Rect[], foot = -3): Rect[] => (c.lod > 1 ? [] : holes.map((h): Rect => (h[2] < 0.8 ? [h[0], h[1], foot, h[3]] : h)));
