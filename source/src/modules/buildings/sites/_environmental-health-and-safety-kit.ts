import type { Fit } from '../place.ts';
import type { RoofPlan } from '../roof.ts';
import { ALL, B, L, R, T, Brush, hash, type P2 } from '../realism/mf-parts-core.ts';
import { craftDoor, type DoorOpts } from '../realism/mf-craft-doors.ts';
import * as Craft from '../realism/mf-craft-rails.ts';
import * as Signs from '../realism/mf-craft-signs.ts';
import * as CW from '../realism/mf-craft-windows.ts';
import { Face, JOINT, joints } from '../realism/brickwork-kit.ts';
import { soldiers } from '../realism/brickwork-openings.ts';
import { FIN } from '../realism/roofwork-kit.ts';
import * as P from '../realism/mf-parts.ts';
import type { KitWall, SiteKit } from '../realism/mf-site-kit.ts';
import { MeshBuf } from '../mesh.ts';
import { MODE, SURF, at, material, edgeAB, pt2, shade, type Door, type Edge, type MassSite, type Model, type P3, type Site, type Style, type Surf, type Win, type XZ } from './_api.ts';

export { ALL, B, L, R, T, FIN, P as Parts, Craft, hash, shade, type P2 };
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

const ownRoofs = new WeakMap<Model, { faces: P3[][]; ridges: [P3, P3][] }>();
export function ownRoof(model: Model) {
  const faces: P3[][] = [], ridges: [P3, P3][] = [];
  for (const d of model.detail!) { faces.push(...d.roof.faces); ridges.push(...d.roof.ridges); d.roof = { ...d.roof, faces: [], ridges: [] }; }
  ownRoofs.set(model, { faces, ridges });
}
export function drawRoof(c: Kit) {
  const r = ownRoofs.get(c.k.model);
  if (!r) return;
  const s = c.k.detail.style.roof, m = c.k.m;
  m.paint(s, c.col ? 0 : FIN.slope);
  for (const f of r.faces) m.faceTo(f, 0, 1, 0);
  if (!c.col && c.lod < 2) {
    m.paint({ c: shade(s.c, 0.85), s: s.s }, FIN.slope);
    for (const [a, b] of r.ridges) {
      const l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, nx = (-(b[2] - a[2]) / l) * 0.16, nz = ((b[0] - a[0]) / l) * 0.16;
      for (const d of [1, -1]) m.faceTo([[a[0], a[1] + 0.04, a[2]], [b[0], b[1] + 0.04, b[2]], [b[0] + nx * d, b[1] - 0.06, b[2] + nz * d], [a[0] + nx * d, a[1] - 0.06, a[2] + nz * d]], 0, 1, 0);
    }
  }
  m.style = 0;
}

export function takeOver(model: Model, roof?: (old: RoofPlan, i: number) => RoofPlan) {
  model.detail!.forEach((d, i) => {
    for (const w of d.walls) {
      const fit: Fit = { cuts: [{ s0: -1, s1: w.e.len + 1, y0: -1e4, y1: 1e4 }], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [[-1, w.e.len + 1]] };
      w.fit = fit;
    }
    d.elements = [];
    delete d.gables;
    d.roof = roof ? roof(d.roof, i) : { ...d.roof, walls: [], eaves: [] };
  });
  for (const o of model.doors ?? []) { o.kind = 'flush'; o.rise = 0; o.ramp = false; o.seat = 0; delete o.hood; delete o.shade; }
}

function undoor(k: MassSite) {
  const m = k.m, f = m.f, stop = Math.max(0, m.ni - 60000);
  for (const o of k.doors) {
    const e = o.wall.e, a = o.s - o.w / 2 - 0.45, b = o.s + o.w / 2 + 0.65, y0 = o.ground - 1.3, y1 = o.ground + o.rise + o.h + 0.2;
    const inside = (i: number) => {
      const q = i * 10, dx = f[q] - e.a[0], dz = f[q + 2] - e.a[1], s = dx * e.tx + dz * e.tz, d = dx * e.nx + dz * e.nz, y = f[q + 1];
      return s > a && s < b && y > y0 && y < y1 && d > -0.02 && d < 0.7;
    };
    for (let t = m.ni - 3; t >= stop; t -= 3) {
      const i = m.idx[t];
      if (inside(i) && inside(m.idx[t + 1]) && inside(m.idx[t + 2])) m.idx[t + 1] = m.idx[t + 2] = i;
    }
  }
}

export interface Glass { frame?: number; cols?: number; rows?: number; lit?: number; tint?: number; lift?: number; fw?: number }

export interface Age { rows: number[]; step?: number; at: (s: number, y: number) => number }
export function aged(foot: number, top: number, low = 0.18, high = 0.1, vary = 0.05, step = 6, reach = 1.2): Age {
  const rows = [foot, foot + reach, ...(top - foot > 8 ? [(foot + top) / 2] : []), top - reach * 1.5];
  return { rows, step, at: (s, y) => {
    const w = 0.5 + 0.5 * Math.sin(s * 0.83 + 1.3) * Math.cos(s * 0.37 + y * 0.21);
    const up = Math.max(0, 1 - (y - foot) / reach), dn = Math.max(0, 1 - (top - y) / (reach * 1.5));
    return 1 - low * Math.min(1, up) * (0.7 + 0.5 * w) - high * Math.min(1, dn) * (0.5 + w) - vary * w;
  } };
}

export const lap = (hex: string): Surf => material('siding_grooved', hex, sf(parseInt(hex.slice(1), 16), SURF.siding));
export function layCourses(c: Kit, s: Surf, v0: number, pitch = 0.12) {
  const m = c.k.m, f = m.f, k = 1.2192 / 12 / pitch;
  for (let i = v0; i < m.nv; i++) {
    if (m.c[i * 4 + 3] !== s.s) continue;
    const q = i * 10, nx = f[q + 3], nz = f[q + 5], l = Math.hypot(nx, nz);
    if (f[q + 9] !== 0 || l < 0.3) continue;
    f[q + 6] = (f[q + 1] - c.base) * k;
    f[q + 7] = ((f[q] * nz - f[q + 2] * nx) / l) * 0.4;
  }
}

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
  host(): KitWall {
    const st = this.k.detail.style, e = this.e;
    return {
      kit: this.k, raw: { e, style: st }, storefronts: [], windows: [], doors: [], finish: st.wall, trim: st.trim, length: e.len, bottom: 0, top: 6,
      custom: (_a: number, _b: number, _c: number, _d: number, _e: number, _f: number, _o: unknown, draw: (m: MeshBuf, base: number) => void) => { draw(this.k.m, this.base); return true; },
    } as unknown as KitWall;
  }
  craft() { return Craft.frame(this.k, this.e, { base: this.base }); }
  world(): SiteKit { return { walls: [this.host()], roofAt: () => 0 } as unknown as SiteKit; }
  xz(s: number, o = 0) { return pt2(this.e, s, o); }
  s(x: number, z: number) { const e = this.e; return (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz; }
  gy(s: number, o = 0.5) { const p = pt2(this.e, s, o); return this.k.groundY(p[0], p[1]) - this.base; }
  ground(x: number, z: number) { return this.k.groundY(x, z) - this.base; }
  use(s: Coat, k = 1, fin = s.fin ?? 0) { this.g.use(fin === FIN.enamel && s.s === SURF.plain ? { c: s.c, s: SURF.metal } : s, k); if (fin) this.g.m.style = fin; return this.g; }
  coat(s: Coat) { if (s.fin) this.k.m.paint(s, s.fin); else this.k.m.paint(s, 0, s.s === SURF.plain || s.s === SURF.metal ? 0 : this.k.gr); return this.k.m; }

  wall(s: Surf, s0: number, s1: number, y0: number, y1: number, holes: Rect[] = [], o = 0, age?: Age) {
    if (this.col || s1 - s0 < 1e-3 || y1 - y0 < 1e-3) return;
    const m = this.k.m, b = this.base, e = this.e;
    this.coat(s);
    if (holes.length) m.cuts = { e, list: holes.map((h) => ({ s0: h[0], s1: h[1], y0: h[2] + b, y1: h[3] + b })) };
    if (age && this.hi) {
      const v0 = m.nv, ys = [y0, ...age.rows.filter((y) => y > y0 + 0.05 && y < y1 - 0.05), y1], n = Math.max(1, Math.round((s1 - s0) / (age.step ?? 6)));
      for (let j = 0; j + 1 < ys.length; j++) for (let i = 0; i < n; i++) {
        const a = s0 + ((s1 - s0) * i) / n, z = s0 + ((s1 - s0) * (i + 1)) / n;
        m.wall(e, a, z, ys[j] + b, ys[j + 1] + b, a, ys[j], o);
      }
      for (let i = v0; i < m.nv; i++) {
        const q = i * 10, k = age.at(this.s(m.f[q], m.f[q + 2]), m.f[q + 1] - b);
        for (let j = 0; j < 3; j++) m.c[i * 4 + j] = Math.min(255, m.c[i * 4 + j] * k);
      }
    } else m.wall(e, s0, s1, y0 + b, y1 + b, s0, y0, o);
    m.cuts = null;
  }
  tint(v0: number, at: (s: number, y: number) => number) {
    const m = this.k.m;
    for (let i = v0; i < m.nv; i++) { const q = i * 10, k = at(this.s(m.f[q], m.f[q + 2]), m.f[q + 1] - this.base); for (let j = 0; j < 3; j++) m.c[i * 4 + j] = Math.min(255, m.c[i * 4 + j] * k); }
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
  letters(lines: string[], s: number, y: number, w: number, h: number, o: number, fg: number, face: Signs.Face = 'sans', back = false, stretch = 1) {
    if (this.col || !this.hi) return;
    const e = this.e, f = back ? Signs.frame(this.k, { a: e.a, b: e.b, len: e.len, tx: -e.tx, tz: -e.tz, nx: -e.nx, nz: -e.nz }, this.base) : Signs.frame(this.k, e, this.base);
    Signs.lettering(f, lines, back ? -s : s, y, { style: 'flat', face, color: fg, w, box: h, h, o: back ? -o : o, stretch, lead: 1.6 });
  }
  light(s: number, y: number, o = 0.9, intensity = 1.5, range = 9) { if (!this.col) this.k.castLight(at(this.e, s, y + this.base, o), { color: 0xffdcb0, intensity, range }); }
  solid(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number) { if (this.col) this.k.m.ebox(this.e, s0, s1, y0 + this.base, y1 + this.base, o0, o1, 0); }
  floor(p: P3[]) { if (this.col) this.k.m.faceTo(p.map((q) => at(this.e, q[0], q[1] + this.base, q[2])), 0, 1, 0); }
  poly(s: Surf, p: P3[], d: P3 = [0, 1, 0], fin = 0) { if (!this.col) this.k.m.paint(s, fin).faceTo(p.map((q): P3 => [q[0], q[1] + this.base, q[2]]), d[0], d[1], d[2]); }
  flat(s0: number, s1: number, o0: number, o1: number, y: number, up = 1, ao = 1) { this.g.q([s0, y, o0], [s1, y, o0], [s1, y, o1], [s0, y, o1], [0, up, 0], ao); }
  side(s: number, o0: number, o1: number, y0: number, y1: number, d: number, ao = 1) { this.g.q([s, y0, o0], [s, y0, o1], [s, y1, o1], [s, y1, o0], [d, 0, 0], ao); }
  reveal(s: Surf, r: Rect, deep: number, sides = ALL, o = 0) { this.use(s).ring(r[0] - 0.004, r[1] + 0.004, r[2] - 0.004, r[3] + 0.004, o, 0, o - deep, true, 0.85, 0.55, sides, 0.8); }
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


export interface DoorLook { frame?: Surf; leaf?: Surf; glass?: boolean; lite?: boolean; reveal?: Surf; deep?: number; o?: number; leaves?: number; transom?: number; kick?: boolean; square?: boolean; fit?: DoorOpts }

export function door(c: Kit, r: Rect, q: DoorLook = {}) {
  const [a, b, y, top] = r, o = q.o ?? 0, deep = q.deep ?? 0.15, z = o - deep, W = b - a;
  const fr = (q.frame ?? ALU).c, lf = q.leaf?.c ?? fr, n = q.leaves ?? (W < 1.4 ? 1 : 2);
  if (c.col) return null;
  const far = c.lod > 1;
  if (!far) {
    if (q.reveal) c.reveal(q.reveal, r, deep + 0.02, L | R | T, o);
    c.use(CONC); c.flat(a, b, z - 0.02, o, y + 0.005, 1, 0.8);
    if (c.close) c.use(VOID).front(a, b, y, top, z - 0.01);
  }
  const look: DoorOpts = q.glass
    ? { kind: 'storefront', mid: 1.0 }
    : { kind: 'steel', kick: q.kick !== false, closer: true, ...(q.lite ? (q.square ? { layout: [{ h: 0.3, glass: true }, { h: 0.7, flush: true }], stile: 0.24 } : { lights: [1, 1], stile: 0.3 }) : {}) };
  return craftDoor(c.k, { e: c.e, base: c.base, s0: a, s1: b, y0: y, y1: top }, {
    ...look, color: lf, frame: fr, leaves: n, inside: true, keep: true, solid: false, o: far ? o : z,
    ...(q.transom ? { transom: { h: Math.max(0.2, q.transom - 0.1), lights: n } } : {}), ...q.fit,
  });
}

export interface WinLook { frame?: Surf; reveal?: Surf; deep?: number; o?: number; cols?: number; rows?: number; lit?: number; fw?: number; mw?: number; tint?: number; rails?: number[]; posts?: number[]; sill?: Surf; casing?: Surf; cw?: number; sash?: boolean; fit?: CW.WindowOpts }

export function window_(c: Kit, r: Rect, q: WinLook = {}) {
  const [a, b, y0, y1] = r, o = q.o ?? 0, deep = c.lod > 1 ? 0 : q.deep ?? 0.12, z = o - deep, fr = q.frame ?? ALU, g = c.g;
  const cols = q.cols ?? 1, rows = q.rows ?? 1, W = b - a, H = y1 - y0;
  if (!c.hi) {
    if (deep > 0 && q.reveal) c.reveal(q.reveal, r, deep, L | R | T, o);
    c.glass(a, b, y0, y1, c.lod > 1 ? o + 0.03 : z, { frame: fr.c, cols, rows, lit: q.lit, tint: q.tint, fw: 0.06 });
    if (q.casing && c.lod === 1) c.use(q.casing).frame(a - 0.1, b + 0.1, y0 - 0.1, y1 + 0.1, 0.1, o + 0.02, o, 1, ALL, 0.1, false);
    return;
  }
  if (q.fit) {
    const rev = (q.reveal as Coat | undefined)?.fin ? q.reveal!.c : q.reveal;
    CW.window(CW.on(c.k, c.e), { s0: a, s1: b, y0, y1 }, { mount: 'open', o, depth: deep, frame: fr.c, reveal: rev, frameW: q.fw, mullion: q.mw, glass: q.tint, lit: q.lit, sill: false, lights: cols, ...q.fit });
  } else {
  if (q.reveal) c.reveal(q.reveal, r, deep + 0.01, ALL, o);
  c.glass(a, b, y0, y1, z, { frame: fr.c, lit: q.lit, tint: q.tint, fw: 0.02 });
  const fw = q.fw ?? 0.06, mw = q.mw ?? 0.05;
  c.use(fr).frame(a, b, y0, y1, fw, z + 0.05, z);
  if (q.sash && c.close) {
    const mid = (y0 + y1) / 2, w = (W - 2 * fw) / cols;
    for (let i = 0; i < cols; i++) {
      const p = a + fw + i * w;
      g.frame(p, p + w, mid, y1 - fw, 0.035, z + 0.04, z, 0.97);
      g.frame(p, p + w, y0 + fw, mid, 0.035, z + 0.022, z, 0.95);
    }
  } else {
  for (let i = 1; i < cols; i++) g.post(a + (W * i) / cols, mw, y0 + fw, y1 - fw, z + 0.045, z, 1, !c.close);
  for (let i = 1; i < rows; i++) g.rail(y0 + (H * i) / rows, mw, a + fw, b - fw, z + 0.04, z, 1, !c.close);
  for (const t of q.rails ?? []) g.rail(t, mw, a + fw, b - fw, z + 0.04, z, 1, !c.close);
  for (const t of q.posts ?? []) g.post(t, mw, y0 + fw, y1 - fw, z + 0.045, z, 1, !c.close);
  }
  }
  if (q.sill) c.use(q.sill).run(a - 0.04, b + 0.04, [[z, y0 - 0.05], [o + 0.05, y0 - 0.05], [o + 0.05, y0 - 0.01], [z, y0 + 0.02]], true);
  if (q.casing && !c.close) {
    const w = q.cw ?? 0.1;
    c.use(sf(q.casing.c)).frame(a - w, b + w, y0 - w, y1 + w, w, o + 0.03, o, 1, ALL, w, false);
  } else if (q.casing) {
    const w = q.cw ?? 0.1;
    c.use(q.casing);
    g.box(a - w, a, y0, y1, o, o + 0.025, 0.005, L | R); g.box(b, b + w, y0, y1, o, o + 0.025, 0.005, L | R);
    g.box(a - w - 0.02, b + w + 0.02, y1, y1 + w, o, o + 0.035, 0.005);
    g.box(a - w - 0.03, b + w + 0.03, y0 - 0.05, y0, o, o + 0.06, 0.005);
    if (q.sash) {
      g.box(a - w - 0.04, b + w + 0.04, y1 + w, y1 + w + 0.035, o, o + 0.06, 0.005);
      g.box(a - w, b + w, y0 - 0.15, y0 - 0.05, o, o + 0.025, 0, L | R | B);
    }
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
  const n = c.close ? 10 : 8;
  g.lathe(s, o, [[r, y + 0.18], [r, y + h - 0.06], [r * 0.7, y + h], [0, y + h + 0.02]], n);
  c.use(col, 0.62).cyl(s, o, y - 0.3, y + 0.18, r, n, r, false);
  if (c.close) {
    const t = y + 0.45 + 0.25 * hash(s), g2 = c.use(sf(0x6a6258));
    g2.front(s - 0.04, s + 0.03, t, t + 0.05, o + r + 0.004); g2.front(s - 0.01, s + 0.05, t + 0.08, t + 0.1, o + r + 0.004);
    c.side(s + r + 0.004, o - 0.03, o + 0.04, t + 0.15, t + 0.19, 1);
  }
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

export function postSign(c: Kit, name: string[], addr: string, s: number, o: number, W = 1.8, modelled = false) {
  const y0 = c.gy(s, o), H = W * 0.62, lo = y0 + 0.9, hi = lo + H, a = s - W / 2, b = s + W / 2, BG = 0x2e2f32, BLUE = 0x1f3a8a;
  c.solid(a - 0.1, b + 0.1, y0 - 0.4, hi + 0.1, o - 0.05, o + 0.05);
  if (c.col || c.lod > 1) return;
  const g = c.use(metal(0x3a3b3e));
  for (const x of [a - 0.1, b]) g.cube(x, x + 0.1, y0 - 0.4, hi + 0.1, o - 0.05, o + 0.05);
  g.cube(a, b, hi, hi + 0.1, o - 0.05, o + 0.05);
  c.use(sf(BG)).cube(a, b, lo, hi, o - 0.03, o + 0.03, 0, B);
  c.use(sf(BLUE)).cube(a + 0.05, b - 0.05, hi - H * 0.24, hi - 0.05, o - 0.036, o + 0.036, 0, 0);
  for (const back of [false, true]) {
    if (c.hi) for (const x of [a + 0.16, b - 0.16]) blockI(c, x, hi - H * 0.12 - 0.025, H * 0.13, back ? o - 0.042 : o + 0.042, back);
    const zf = back ? o - 0.03 : o + 0.03, zb = back ? o - 0.036 : o + 0.036;
    if (!modelled) {
      const z = back ? o - 0.048 : o + 0.048;
      c.text(['UNIVERSITY OF ILLINOIS'], s, hi - H * 0.12 - 0.025, W - 0.6, H * 0.13, z, 0xffffff, BLUE, undefined, back);
      name.forEach((l, i) => c.text([l], s, lo + H * 0.48 + ((name.length - 1) / 2 - i) * H * 0.17, W * 0.92, H * 0.17, z, 0xf4f4f2, BG, undefined, back));
      c.text([addr], s, lo + H * 0.14, W * 0.6, H * 0.09, z, 0xd0d0cc, BG, undefined, back);
      continue;
    }
    c.letters(['UNIVERSITY OF ILLINOIS'], s, hi - H * 0.12 - 0.025, W - 0.62, H * 0.09, zb, 0xffffff, 'sans', back, 0.85);
    c.letters(name, s, lo + H * 0.47, W * 0.86, H * 0.27, zf, 0xf4f4f2, 'sans', back, 0.8);
    c.letters([addr], s, lo + H * 0.15, W * 0.6, H * 0.06, zf, 0xd0d0cc, 'sans', back);
  }
}

export function reader(c: Kit, s: number, y: number, o = 0) {
  if (!c.hi) return;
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

export function rail(c: Kit, path: P3[], col: Surf = ALU, h = 0.95, more: Craft.HandrailOpts = {}) {
  if (c.col) {
    for (let i = 0; i + 1 < path.length; i++) { const p = path[i], q = path[i + 1]; c.solid(Math.min(p[0], q[0]) - 0.03, Math.max(p[0], q[0]) + 0.03, Math.min(p[1], q[1]), Math.max(p[1], q[1]) + h, Math.min(p[2], q[2]) - 0.03, Math.max(p[2], q[2]) + 0.03); }
    return;
  }
  if (c.lod === 1) { c.use(col); for (let i = 0; i + 1 < path.length; i++) { const p = path[i], q = path[i + 1]; c.g.bar([p[0], p[1] + h, p[2]], [q[0], q[1] + h, q[2]], 0.05); c.g.bar(q, [q[0], q[1] + h, q[2]], 0.05); } }
  else if (c.hi) Craft.handrail(c.craft(), path, { surf: col, h, fill: 'mid', ...more });
}

export function slats(c: Kit, a: number, b: number, lo: number, hi: number, o: number, col: number, pitch = 0.1) {
  if (c.col) return;
  const g = c.g, m = g.m;
  m.paint(sf(col), joints(JOINT.dentil, pitch));
  const V = (x: number, y: number) => g.v(x, y, o, 0, 0, 1, 1, y - lo, x - a);
  m.q(V(a, lo), V(b, lo), V(b, hi), V(a, hi));
  m.style = 0;
}

export function louvre(c: Kit, s: number, y: number, w: number, h: number, col: Surf = ALU, o = 0) {
  if (c.lod > 1) return;
  if (o > 0 && o < 0.1) o = 0.035;
  const a = s - w / 2, b = s + w / 2, lo = y - h / 2, hi = y + h / 2;
  slats(c, a, b, lo, hi, o + 0.03, shade(col.c, 0.85), h > 1.2 ? 0.12 : 0.09);
  if (!c.hi) return;
  const g = c.use(col);
  if (!c.close) { g.frame(a - 0.05, b + 0.05, lo - 0.05, hi + 0.05, 0.06, o + 0.06, o, 1, ALL, 0.06, false); return; }
  g.box(a - 0.05, a, lo - 0.05, hi + 0.05, o, o + 0.08, 0); g.box(b, b + 0.05, lo - 0.05, hi + 0.05, o, o + 0.08, 0);
  g.box(a, b, hi, hi + 0.05, o, o + 0.08, 0, B | T); g.box(a, b, lo - 0.05, lo, o, o + 0.08, 0, B | T);
  const n = Math.ceil(w / 1.5);
  for (let i = 1; i < n; i++) g.post(a + (w * i) / n, 0.05, lo, hi, o + 0.07, o + 0.03);
}

export function condenser(c: Kit, s: number, o = 0.75, col: Surf = metal(0xa8a79f), h = 0.42) {
  const y = c.gy(s, o);
  c.solid(s - h, s + h, y - 0.4, y + 0.95, o - h, o + h);
  if (c.col || c.lod > 1) return;
  c.use(CONC).cube(s - h - 0.1, s + h + 0.1, y - 0.4, y + 0.08, o - h - 0.1, o + h + 0.1);
  c.use(sf(0x5a5c5c, SURF.metal), 1, FIN.coil).cube(s - h, s + h, y + 0.08, y + 0.88, o - h, o + h, 0, L | R);
  const g = c.use(col); g.cube(s - h - 0.02, s + h + 0.02, y + 0.88, y + 0.95, o - h - 0.02, o + h + 0.02);
  if (!c.hi) return;
  const r = h * 0.8;
  c.use(VOID).lathe(s, o, [[r, y + 0.96], [0, y + 0.96]], c.close ? 12 : 6);
  if (c.close) {
    c.use(col); for (const i of [-1, 1]) for (const j of [-1, 1]) g.bar([s + i * h, y + 0.08, o + j * h], [s + i * h, y + 0.9, o + j * h], 0.06);
    g.cube(s - h - 0.01, s + h + 0.01, y + 0.08, y + 0.16, o - h - 0.01, o + h + 0.01, 0, L | R);
    c.use(col, 0.8);
    for (const k of [-0.5, 0, 0.5]) { const t = k * r, w = Math.sqrt(r * r - t * t); c.flat(s - w, s + w, o + t - 0.012, o + t + 0.012, y + 0.975); c.flat(s + t - 0.012, s + t + 0.012, o - w, o + w, y + 0.98); }
    c.use(sf(0x333333)).tube([[s + 0.2, y + 0.3, o - h], [s + 0.2, y + 0.3, 0.05], [s + 0.2, y + 0.7, 0.05], [s + 0.2, y + 0.7, 0]], 0.03, 6);
    c.use(metal(0x8a8d8e)).box(s - 0.4, s - 0.2, y + 1.2, y + 1.5, 0, 0.1);
    g.bar([s - 0.3, y + 0.5, 0.03], [s - 0.3, y + 1.2, 0.03], 0.03);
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

export function sill(c: Kit, s0: number, s1: number, y: number, d = 0.6) {
  if (c.lod > 1 || c.col) return;
  const a = Math.min(y, c.gy(s0, d)) + 0.015, b = Math.min(y, c.gy(s1, d)) + 0.015, g = c.use(CONC);
  g.q([s0, y + 0.01, 0], [s1, y + 0.01, 0], [s1, b, d], [s0, a, d], [0, 1, 0]);
  g.q([s0, a - 0.4, 0], [s0, a - 0.4, d], [s0, a, d], [s0, y + 0.01, 0], [-1, 0, 0], 0.8, 0.9);
  g.q([s1, b - 0.4, 0], [s1, b - 0.4, d], [s1, b, d], [s1, y + 0.01, 0], [1, 0, 0], 0.8, 0.9);
}

export function vault(c: Kit, s: Surf, s0: number, s1: number, sec: P2[], fin: number = FIN.slope, tint?: (s: number, o: number) => number) {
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
    if (tint) [s0, s1].forEach((x, j) => { const t = tint(x, sec[i][0]), q = (m.nv - 2 + j) * 4; m.c[q] = t >> 16; m.c[q + 1] = (t >> 8) & 255; m.c[q + 2] = t & 255; });
  }
  const fwd = sec[n - 1][0] > sec[0][0];
  for (let i = 0; i + 1 < n; i++) { const a = i0 + i * 2; if (fwd) m.q(a, a + 2, a + 3, a + 1); else m.q(a, a + 1, a + 3, a + 2); }
}

export function hood(c: Kit, s0: number, s1: number, y: number, d: number, col: Surf, rods = true) {
  if (c.lod > 1) return;
  P.canopy(c.host(), s0, s1, y, { depth: d, surf: col, rods, thick: 0.16, under: sf(0xa9a69f) });
}

export function stoop(c: Kit, s0: number, s1: number, y: number, land = 1.2, railSurf: Surf = DARK) {
  if (c.lod > 1) return;
  const g0 = c.gy((s0 + s1) / 2, land + 0.6), end = P.steps(c.host(), s0, s1, y, g0, { landing: land, surf: CONC, rails: 'none' });
  if (!end) return;
  for (const s of [s0 + 0.08, s1 - 0.08]) rail(c, [[s, y, 0.12], [s, y, land], [s, g0, end - 0.1]], railSurf, 0.92, { ext: [0, 0.25], ends: ['post', 'loop'], fill: 'low' });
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

export function wallFan(c: Kit, s: number, y: number, r: number, col: Surf = ALU, o = 0) {
  if (c.lod > 1) return;
  const h = r * 1.2, d = o + 0.3;
  if (!c.hi) { c.use(col).front(s - h, s + h, y - h, y + h, o + 0.1); c.use(VOID).front(s - r * 0.8, s + r * 0.8, y - r * 0.8, y + r * 0.8, o + 0.13); return; }
  c.use(col).box(s - h, s + h, y - h, y + h, o, d, 0.01);
  c.use(col, 0.8).cheek([[o, y + h], [d + 0.25, y + h - 0.12], [d + 0.25, y + h - 0.08], [o, y + h + 0.12]], s - h - 0.06, s + h + 0.06);
  c.use(VOID).disc(s, y, d, d + 0.01, r, 12);
  const g = c.use(col, 0.6);
  for (let i = 0; i < 4; i++) {
    const a = i * 1.5708 + 0.4, P = (t: number, q: number): P3 => [s + Math.cos(a + t) * q * r, y + Math.sin(a + t) * q * r, d + 0.02];
    g.q(P(0, 0.2), P(0.1, 0.92), P(0.6, 0.92), P(0.7, 0.2), [0, 0, 1]);
  }
  c.use(col).disc(s, y, d, d + 0.05, r * 0.25, 10);
  c.use(sf(0x2e3032));
  for (let i = -2; i <= 2; i++) { const t = (i * r) / 2.6, w = Math.sqrt(r * r - t * t); g.front(s - w, s + w, y + t - 0.015, y + t + 0.015, d + 0.07); g.front(s + t - 0.015, s + t + 0.015, y - w, y + w, d + 0.075); }
  const x = s + h + 0.3;
  c.use(ALU, 0.8).bar([x, y - 1.6, o + 0.04], [x, y, o + 0.04], 0.04); g.bar([x, y, o + 0.04], [s + h, y, o + 0.04], 0.04);
  c.use(enamel(0x8d918f)).box(x - 0.1, x + 0.1, y - 1.3, y - 1.0, o, o + 0.12, 0);
}

export function stack(c: Kit, s: number, y: number, top: number, r = 0.22, col: Coat = { c: 0xb4b8ba, s: SURF.metal, fin: FIN.zinc }) {
  if (c.lod > 1) return;
  const o = r + 0.25, g = c.use(col);
  if (!c.hi) { g.bar([s, y, o], [s, top, o], r * 1.8); g.bar([s, y, 0], [s, y, o], r * 1.8); return; }
  g.tube([[s, y, 0], [s, y, o - r * 0.6], [s, y + r * 0.5, o], [s, top - 0.3, o]], r, 12, false);
  c.use(VOID).lathe(s, o, [[r * 0.95, top - 0.05], [0, top - 0.05]], 10);
  if (!c.hi) return;
  c.use(col, 0.85);
  g.disc(s, y, 0, 0.05, r * 1.5, 12);
  for (let t = y + 1; t < top - 0.2; t += 1.4) {
    c.use(col, 0.8).cyl(s, o, t, t + 0.08, r + 0.02, 12, r + 0.02, false);
    c.use(DARK).bar([s, t + 0.04, 0], [s, t + 0.04, o - r], 0.06);
  }
  c.use(col, 0.45).cyl(s, o, top - 0.45, top, r + 0.02, 12, r + 0.02, false);
}

export function switchgear(c: Kit, s: number, n = 3, rise = 3.2, o = 0) {
  if (!c.hi) return;
  const y = c.gy(s), col = enamel(0x8d918f), g = c.g;
  for (let i = 0; i < n; i++) {
    const x = s + i * 0.75, h = i % 2 ? 0.8 : 1.2, lo = y + 0.7;
    c.use(col).box(x - 0.3, x + 0.3, lo, lo + h, o, o + 0.25, 0.01);
    if (!c.hi) continue;
    c.use(ALU, 0.8).tube([[x, lo + h, o + 0.08], [x, y + rise, o + 0.08]], 0.03, 6, false);
    g.tube([[x - 0.12, lo, o + 0.1], [x - 0.12, y - 0.2, o + 0.1]], 0.035, 6, false);
    if (c.close) {
      c.use(col, 0.7).frame(x - 0.26, x + 0.26, lo + 0.04, lo + h - 0.04, 0.012, o + 0.256, o + 0.25, 1, ALL, 0.012, false);
      c.use(DARK).box(x + 0.17, x + 0.2, lo + h / 2 - 0.07, lo + h / 2 + 0.07, o + 0.25, o + 0.28, 0);
      c.use(YELLOW).front(x - 0.12, x + 0.04, lo + h - 0.3, lo + h - 0.18, o + 0.258);
    }
  }
  if (c.hi) c.use(ALU, 0.8).tube([[s - 0.05, y + rise, o + 0.08], [s + (n - 1) * 0.75 + 0.05, y + rise, o + 0.08]], 0.04, 6, false);
}

function masonry(c: Kit) { const F = new Face(c.k.m, c.e); F.lite = !c.close; F.gr = c.k.gr; return F; }
export function soldier(c: Kit, b: Surf, s0: number, s1: number, y: number, h = 0.22, d = 0.025) {
  if (!c.hi || s1 - s0 < 0.1) return;
  const F = masonry(c), n = Math.max(1, Math.round(h / 0.22));
  for (let i = 0; i < n; i++) soldiers(F, s0, s1, c.base + y + (h * i) / n, c.base + y + (h * (i + 1)) / n, d, b);
}
export function rowlock(c: Kit, b: Surf, s0: number, s1: number, y: number, back = 0, t = 0.12) {
  if (!c.hi) return;
  const F = masonry(c), Y = c.base + y;
  F.paint(b, joints(JOINT.brick, (s1 - s0) / Math.max(3, Math.round((s1 - s0) / 0.097))), 0.97); F.du = -s0;
  F.run(s0, s1, [[back, Y - t], [0.06, Y - t], [0.06, Y - 0.04], [back, Y + 0.015]], 3);
  c.k.m.style = 0;
}

export function camera(c: Kit, s: number, y: number) {
  if (!c.hi) return;
  const g = c.use(enamel(0xdedede));
  g.box(s - 0.06, s + 0.06, y - 0.06, y + 0.06, 0, 0.04, 0);
  g.bar([s, y, 0.04], [s, y - 0.05, 0.2], 0.04);
  g.bar([s, y - 0.06, 0.14], [s + 0.08, y - 0.14, 0.4], 0.11, 0.1, 1, true);
}

export function fdc(c: Kit, s: number, y: number) {
  if (!c.hi) return;
  const g = c.use(metal(0xb08d4a));
  g.disc(s, y, 0, 0.02, 0.16, 12);
  for (const d of [-0.09, 0.09]) g.disc(s + d, y, 0.02, 0.14, 0.055, 8);
  c.use(enamel(0xa8322a)).front(s - 0.14, s + 0.14, y + 0.22, y + 0.36, 0.012);
}

