import type { KitWall, SiteKit } from '../realism/mf-site-kit.ts';
import { MODE, at, mixc, shade, type Edge, type MeshBuf, type P3, type Surf } from './_api.ts';

export const surf = (s: number, c: number): Surf => ({ s, c });
export const dim = (f: Surf, k: number): Surf => ({ s: f.s, c: shade(f.c, k) });
export const hash = (a: number, b = 0) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };

export class Pen {
  readonly m: MeshBuf; readonly e: Edge; readonly Y: number; readonly lod: number; readonly close: boolean; readonly len: number;
  readonly k: SiteKit; readonly w: KitWall;
  constructor(k: SiteKit, w: KitWall) {
    this.k = k; this.w = w; this.m = k.raw.m; this.e = w.raw.e; this.Y = k.raw.model.base; this.lod = k.lod; this.close = k.close && k.lod === 0; this.len = w.length;
  }
  p(s: number, y: number, o: number): P3 { return at(this.e, s, y + this.Y, o); }
  ground(s: number, o = 0.5) { const [x, , z] = this.p(s, 0, o); return this.k.groundAt(x, z); }
  poly(f: Surf, pts: P3[], d: P3) {
    const e = this.e;
    this.m.paint(f).faceTo(pts.map(([s, y, o]) => this.p(s, y, o)), e.tx * d[0] + e.nx * d[2], d[1], e.tz * d[0] + e.nz * d[2]);
  }
  face(f: Surf, s0: number, s1: number, y0: number, y1: number, o: number) {
    if (s1 - s0 > 1e-3 && y1 - y0 > 1e-3) this.m.paint(f, 0, this.Y || 1e-3).wall(this.e, s0, s1, y0 + this.Y, y1 + this.Y, s0, y0, o || 1e-4);
  }
  private vert(s: number, y: number, o: number, u: number, v: number, c: number) {
    const e = this.e, m = this.m;
    m.col = c;
    return m.v(e.a[0] + e.tx * s + e.nx * o, y + this.Y, e.a[1] + e.tz * s + e.nz * o, e.nx, 0, e.nz, u, v);
  }
  private quad(a: number, b: number, c: number, d: number) {
    const e = this.e;
    if (-e.tz * e.nx + e.tx * e.nz < 0) this.m.q(a, d, c, b); else this.m.q(a, b, c, d);
  }
  tiled(f: Surf, s0: number, s1: number, y0: number, y1: number, o: number, ku: number, kv = ku, lo = 1, hi = 1, v0 = 0) {
    if (s1 - s0 < 1e-3 || y1 - y0 < 1e-3) return;
    this.m.paint(f, 0, this.Y || 1e-3);
    const c0 = lo === 1 ? f.c : shade(f.c, lo), c1 = hi === 1 ? f.c : shade(f.c, hi);
    const v = (s: number, y: number, c: number) => this.vert(s, y, o, s * ku, (y - v0) * kv, c);
    this.quad(v(s0, y0, c0), v(s1, y0, c0), v(s1, y1, c1), v(s0, y1, c1));
  }
  glaze(f: Surf, xs: number[], ys: number[], o: number, ku: number, kv: number, v0: number, look: (s: number, y: number) => [number, number, number]) {
    const e = this.e, m = this.m.paint(f, 0, this.Y || 1e-3), n = ys.length;
    let first = 0;
    for (let i = 0; i < xs.length; i++) {
      const s = xs[i], x = e.a[0] + e.tx * s + e.nx * o, z = e.a[1] + e.tz * s + e.nz * o;
      for (let j = 0; j < n; j++) {
        const y = ys[j], [k, tip, lean] = look(s, y), l = 1 / Math.hypot(1, tip, lean);
        m.col = shade(f.c, k);
        const v = m.v(x, y + this.Y, z, (e.nx + e.tx * lean) * l, tip * l, (e.nz + e.tz * lean) * l, s * ku, (y - v0) * kv);
        if (!i && !j) first = v;
        if (i && j) { const d = first + (i - 1) * n + j; this.quad(d - 1, v - 1, v, d); }
      }
    }
  }
  skin(f: Surf, xs: number[], ys: number[], o: number, dirt: number, grime: (s: number, y: number) => number) {
    this.m.paint(f, 0, this.Y || 1e-3);
    const id = xs.map((s) => ys.map((y) => this.vert(s, y, o, s, y, mixc(f.c, dirt, Math.min(0.8, Math.max(0, grime(s, y)))))));
    for (let i = 0; i + 1 < xs.length; i++) for (let j = 0; j + 1 < ys.length; j++) this.quad(id[i][j], id[i + 1][j], id[i + 1][j + 1], id[i][j + 1]);
  }
  lid(f: Surf, s0: number, s1: number, y: number, o0: number, o1: number, up = 1) { this.poly(f, [[s0, y, o0], [s1, y, o0], [s1, y, o1], [s0, y, o1]], [0, up, 0]); }
  side(f: Surf, s: number, y0: number, y1: number, o0: number, o1: number, dir: number) { this.poly(f, [[s, y0, o0], [s, y0, o1], [s, y1, o1], [s, y1, o0]], [dir, 0, 0]); }
  box(f: Surf, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, skip = '') {
    if (s1 - s0 < 1e-3 || y1 - y0 < 1e-3) return;
    this.face(f, s0, s1, y0, y1, o1);
    if (!skip.includes('t')) this.lid(f, s0, s1, y1, o0, o1, 1);
    if (!skip.includes('b')) this.lid(f, s0, s1, y0, o0, o1, -1);
    if (!skip.includes('l')) this.side(f, s0, y0, y1, o0, o1, -1);
    if (!skip.includes('r')) this.side(f, s1, y0, y1, o0, o1, 1);
    if (skip.includes('k')) this.poly(f, [[s0, y0, o0], [s1, y0, o0], [s1, y1, o0], [s0, y1, o0]], [0, 0, -1]);
  }
  bar(f: Surf, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number) {
    if (!this.close) { this.face(f, s0, s1, y0, y1, o1); return; }
    this.box(f, s0, s1, y0, y1, o0, o1, s1 - s0 > y1 - y0 ? 'lr' : 'tb');
  }
  pane(s0: number, s1: number, y0: number, y1: number, o: number, frame: number) {
    if (s1 - s0 < 0.1 || y1 - y0 < 0.1) return;
    this.k.raw.pane(this.e, s0, s1, y0 + this.Y, y1 + this.Y, o, { ...this.w.raw.style.win, frame }, MODE.punched);
  }
}
