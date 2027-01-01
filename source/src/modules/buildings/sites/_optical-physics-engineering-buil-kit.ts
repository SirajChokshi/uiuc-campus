import { FIN, Frame, poly, tube } from '../realism/roofwork-kit.ts';
import { MODE, SURF, shade, type Door, type Edge, type MassSite, type MeshBuf, type P3, type Surf, type Wall, type Win } from './_api.ts';

export type P2 = [number, number];
export interface Rect { s0: number; s1: number; y0: number; y1: number }
export interface Glass { frame: number; cols?: number; rows?: number; lit?: number; group?: number; tint?: number; bits?: number; fw?: number;   bare?: boolean;   lone?: boolean }

const SET_BACK = 512, PAINTED = 1024;
const cm = (v: number) => Math.round(v * 50) / 50;

const fitOf = (w: Wall) => (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });
export const pierce = (w: Wall, base: number, r: Rect) => { fitOf(w).cuts.push({ s0: r.s0, s1: r.s1, y0: base + r.y0, y1: base + r.y1 }); };
export const recoat = (w: Wall, base: number, r: Rect, coat: Surf) => { fitOf(w).cuts.push({ s0: r.s0, s1: r.s1, y0: base + r.y0, y1: base + r.y1, coat, blank: true }); };

export function takeDoor(d: Door, rise: number, color: number) {
  d.kind = 'store'; d.rise = rise; d.ramp = false; d.leaf = 'wood'; d.color = color; d.hood = undefined; d.shade = undefined;
}

export function between(s0: number, s1: number, gaps: P2[]): P2[] {
  const out: P2[] = [];
  let t = s0;
  for (const [a, b] of [...gaps].sort((p, q) => p[0] - q[0])) { if (a > t + 0.02) out.push([t, Math.min(a, s1)]); t = Math.max(t, b); }
  if (s1 > t + 0.02) out.push([t, s1]);
  return out.filter(([a, b]) => b > a + 0.02);
}

export class Face {
  k: MassSite; e: Edge; m: MeshBuf; f: Frame; len: number;
    tier: number;
  constructor(k: MassSite, e: Edge) {
    this.k = k; this.e = e; this.m = k.m; this.len = e.len;
    this.f = new Frame(k.m, e.a[0], k.model.base, e.a[1], e.tx, e.tz, k.close);
    this.f.lite = k.lod > 0;
    this.tier = k.lod === 0 ? (k.close ? 0 : 1) : k.lod + 1;
  }
  get near() { return this.tier <= 1; }
  get close() { return this.tier === 0; }
  P(s: number, y: number, o = 0): P3 { return this.f.P(s, y, o); }
  ground(s: number, o = 0.3) { const p = this.P(s, 0, o); return this.k.groundY(p[0], p[2]) - this.k.model.base; }

  use(s: Surf, k = 1) { this.m.paint(k === 1 ? s : { c: shade(s.c, k), s: s.s }); return this; }
  wall(s: Surf) { this.m.paint(s, 0, this.k.gr); return this; }
  flat(c: number, s: number = SURF.plain) { this.m.paint({ c, s }); return this; }
  enamel(c: number) { this.m.paint({ c, s: SURF.plain }, FIN.enamel); return this; }
  zinc(c = 0x9da1a4) { this.m.paint({ c, s: SURF.plain }, FIN.zinc); return this; }
  glow(c = 0xffd9a8) { this.m.paint({ c, s: SURF.lamp }); return this; }

  quad(p: P3[], d: P3, k?: number | number[]) { poly(this.m, p.map((v) => this.P(v[0], v[1], v[2])), this.f.D(d[0], d[1], d[2]), k); return this; }
  panel(s0: number, s1: number, y0: number, y1: number, o: number, k?: number | number[]) { return this.quad([[s0, y0, o], [s1, y0, o], [s1, y1, o], [s0, y1, o]], [0, 0, 1], k); }
  box(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, skip = 16, ao = 0.92, ch = 0) {
    if (this.tier >= 2) return this.panel(s0, s1, y0, y1, o1);
    this.f.box(s0, y0, o0, s1, y1, o1, skip, ao, this.close ? ch : 0);
    return this;
  }
  mass(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, skip = 16, ao = 0.9) { this.f.box(s0, y0, o0, s1, y1, o1, skip, ao); return this; }
  reveal(s0: number, s1: number, y0: number, y1: number, o0: number, o1 = 0, floor = true) {
    this.quad([[s0, y0, o0], [s0, y0, o1], [s0, y1, o1], [s0, y1, o0]], [1, 0, 0], [0.62, 0.9, 0.85, 0.55]);
    this.quad([[s1, y0, o1], [s1, y0, o0], [s1, y1, o0], [s1, y1, o1]], [-1, 0, 0], [0.9, 0.62, 0.55, 0.85]);
    this.quad([[s0, y1, o0], [s1, y1, o0], [s1, y1, o1], [s0, y1, o1]], [0, -1, 0], 0.5);
    if (floor) this.quad([[s0, y0, o1], [s1, y0, o1], [s1, y0, o0], [s0, y0, o0]], [0, 1, 0], [1, 1, 0.8, 0.8]);
    return this;
  }
  run(prof: P2[], s0: number, s1: number, caps = 3, back = 0) {
    for (let i = 0; i < prof.length - 1; i++) {
      const [a, y] = prof[i], [b, z] = prof[i + 1];
      this.quad([[s0, y, a], [s1, y, a], [s1, z, b], [s0, z, b]], [0, a - b, z - y], b > a && z - y < 0.01 ? 0.7 : 1);
      if (z - y < 1e-4) continue;
      if (caps & 1) this.quad([[s0, y, back], [s0, y, a], [s0, z, b], [s0, z, back]], [-1, 0, 0], 0.9);
      if (caps & 2) this.quad([[s1, y, back], [s1, y, a], [s1, z, b], [s1, z, back]], [1, 0, 0], 0.9);
    }
    return this;
  }
  slab(path: P2[], o: number, d: number, sides = true) {
    this.quad(path.map(([s, y]): P3 => [s, y, o + d]), [0, 0, 1]);
    if (sides && this.near) for (let i = 0; i < path.length; i++) {
      const p = path[i], q = path[(i + 1) % path.length];
      this.quad([[p[0], p[1], o], [q[0], q[1], o], [q[0], q[1], o + d], [p[0], p[1], o + d]], [q[1] - p[1], p[0] - q[0], 0], 0.8);
    }
    return this;
  }
  pipe(p: P3[], r: number, n = 6) { tube(this.m, p.map((v) => this.P(v[0], v[1], v[2])), r, this.close ? n + 2 : this.near ? n : 4); return this; }
  bar(a: P3, b: P3, w: number) { this.m.beam(this.P(...a), this.P(...b), w); return this; }
  lathe(s: number, o: number, prof: P2[], n = 10) { this.f.lathe(s, o, prof, n); return this; }
  globe(s: number, y: number, o: number, r: number, n = 10) {
    const prof: P2[] = [];
    for (let i = 0; i <= 6; i++) { const t = -Math.PI / 2 + (i / 6) * Math.PI; prof.push([Math.max(0, Math.cos(t) * r), y + Math.sin(t) * r]); }
    return this.lathe(s, o, prof, n);
  }
  casing(s0: number, s1: number, y0: number, y1: number, w: number, o0: number, o1: number) {
    if (this.tier >= 2) {
      this.panel(s0, s0 + w, y0, y1, o1).panel(s1 - w, s1, y0, y1, o1).panel(s0 + w, s1 - w, y1 - w, y1, o1).panel(s0 + w, s1 - w, y0, y0 + w, o1);
      return this;
    }
    this.box(s0, s0 + w, y0, y1, o0, o1, 16 | 7).box(s1 - w, s1, y0, y1, o0, o1, 16 | 11);
    return this.box(s0 + w, s1 - w, y1 - w, y1, o0, o1, 16 | 14).box(s0 + w, s1 - w, y0, y0 + w, o0, o1, 16 | 13);
  }

  glass(s0: number, s1: number, y0: number, y1: number, o: number, g: Glass, cell = 0) {
    const k = this.k, base = k.detail.style.win, w = cm(s1 - s0), h = cm(y1 - y0);
    const cols = g.cols ?? 1, rows = g.rows ?? 1, lit = g.lit ?? 0.4, group = g.group ?? 1, tint = g.tint ?? base.glass, fw = g.fw ?? 0.05;
    const bits = (g.bits ?? 0) | (g.bare ? SET_BACK : SET_BACK | PAINTED);
    const lift = g.lone ? 0.5 : 0, bay = g.lone ? w : w + 0.8, sill = g.lone ? 0 : 0.9, fh = g.lone ? h : h + sill + 0.8;
    const win: Win = { mode: MODE.punched, floorH: fh, w, h, sill, recess: 0.1, cols, rows, trim: g.frame, trimBits: bits, frame: g.frame, frameW: fw, seed: base.seed, lit, room: base.room, band: 0, glass: tint, group, shutter: 0, accent: 0, lift, base: k.model.base };
    const id = k.kit.id(`own${k.model.id}|${w}|${h}|${g.frame}|${cols}|${rows}|${lit}|${group}|${tint}|${bits}|${fw}|${lift}`, win);
    const u = (cell % 40) * bay + (bay - w) / 2, v = (Math.floor(cell / 40) % 8) * fh + sill, off = Math.abs(o) < 1e-3 ? 1e-3 : o;
    this.m.paint({ c: g.frame, s: SURF.plain }, id, bay).wall(this.e, s0, s1, y0 + k.model.base, y1 + k.model.base, u, v, off);
    this.m.paint({ c: g.frame, s: SURF.plain });
    return this;
  }
  sign(text: string, s: number, y: number, o: number, w: number, h: number, fg: number, bg: number, serif = false) {
    if (this.k.lod) return;
    const lines = text.split('\n');
    this.k.signs.push({ text: lines[0], ...(lines.length > 1 && { lines }), p: this.P(s, y, o), nx: this.e.nx, nz: this.e.nz, w, h, fg, bg, serif, lit: false });
  }
}

export function stairCollider(f: Face, s0: number, s1: number, top: number, foot: number, land: number, out: number) {
  f.quad([[s0, top, -0.5], [s1, top, -0.5], [s1, top, land], [s0, top, land]], [0, 1, 0]);
  f.quad([[s0, top, land], [s1, top, land], [s1, foot, out], [s0, foot, out]], [0, 1, 0]);
}
