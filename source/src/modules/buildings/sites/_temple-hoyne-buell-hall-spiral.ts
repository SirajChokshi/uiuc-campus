
import { tube } from '../realism/roofwork-kit.ts';
import { SURF, type MeshBuf, type P3, type XZ } from './_api.ts';
import { flat, tone } from './_temple-hoyne-buell-hall-pen.ts';

const WHITE = flat(0xeeede6), UNDER = tone(WHITE, 0.86), TREAD = flat(0xc9c6bd, SURF.concrete);
const POST = 0.1, R = 1.7, GUARD = 1.05, DEPTH = 0.22;
const SWEEP = 2.5 * Math.PI;
const LAND = 1.3;

export class Spiral {
  readonly n: number;
  readonly at: XZ; readonly out: XZ; readonly foot: number; readonly top: number;
  private readonly cu = R + 0.2;
  constructor(at: XZ, out: XZ, foot: number, top: number) {
    this.at = at; this.out = out; this.foot = foot; this.top = top;
    this.n = Math.ceil((top - foot) / 0.18 - 1e-6);
  }
  private W(u: number, w: number, y: number): P3 { const [ox, oz] = this.out; return [this.at[0] + ox * u - oz * w, y, this.at[1] + oz * u + ox * w]; }
  private dir(du: number, dw: number): [number, number, number] { const [ox, oz] = this.out; return [ox * du - oz * dw, 0, oz * du + ox * dw]; }
  private A(a: number, r: number, y: number): P3 { return this.W(this.cu + r * Math.cos(a), r * Math.sin(a), y); }
  private angle(t: number) { return Math.PI - (1 - t) * SWEEP; }
  private y(t: number) { return this.foot + (this.top - this.foot) * t; }
  private P(t: number, r: number, dy = 0) { return this.A(this.angle(t), r, this.y(t) + dy); }

  opening(inset: number): [XZ, XZ] {
    const f = (w: number): XZ => { const p = this.W(-inset, w, 0); return [p[0], p[2]]; };
    return [f(0), f(-LAND)];
  }

  private landing(inset: number): [number, number][] {
    const c = this.cu, k = 0.5, o: [number, number][] = [[-inset, 0], [c, 0]];
    for (let i = 0; i <= 4; i++) { const a = (i / 8) * Math.PI; o.push([c - k + k * Math.cos(a), k - LAND - k * Math.sin(a)]); }
    o.push([-inset, -LAND]);
    return o;
  }
  private guards(): [number, number][][] {
    const u = this.cu - R;
    return [[[u, 0], [-0.1, 0]], this.landing(0.1).slice(1)];
  }

  private slab(b: MeshBuf, o: [number, number][], y0: number, y1: number, sides: boolean) {
    const top = o.map(([u, w]) => this.W(u, w, y1));
    b.faceTo(top, 0, 1, 0);
    if (!sides) return;
    b.faceTo(o.map(([u, w]) => this.W(u, w, y0)), 0, -1, 0);
    const mu = o.reduce((s, p) => s + p[0], 0) / o.length, mw = o.reduce((s, p) => s + p[1], 0) / o.length;
    for (let i = 0; i < o.length; i++) {
      const [u0, w0] = o[i], [u1, w1] = o[(i + 1) % o.length];
      b.faceTo([this.W(u0, w0, y0), this.W(u1, w1, y0), this.W(u1, w1, y1), this.W(u0, w0, y1)], ...this.dir((u0 + u1) / 2 - mu, (w0 + w1) / 2 - mw));
    }
  }

  draw(b: MeshBuf, lod: number, close: boolean) {
    const n = this.n, rise = (this.top - this.foot) / n, da = SWEEP / n, seg = lod > 1 ? 7 : lod ? 12 : n;
    const c = this.W(this.cu, 0, 0);
    b.paint(WHITE).cyl(c[0], this.foot - 0.1, c[2], POST, POST, this.top - this.foot + GUARD + 0.1, lod ? 6 : 12);

    if (lod) {
      for (let i = 0; i < seg; i++) {
        const t0 = i / seg, t1 = (i + 1) / seg;
        b.paint(TREAD).faceTo([this.P(t0, POST), this.P(t0, R), this.P(t1, R), this.P(t1, POST)], 0, 1, 0);
        b.paint(UNDER).faceTo([this.P(t0, POST, -0.15), this.P(t0, R, -0.15), this.P(t1, R, -0.15), this.P(t1, POST, -0.15)], 0, -1, 0);
      }
    } else for (let i = 0; i < n; i++) {
      const a0 = this.angle(i / n), a1 = a0 + da, y = this.foot + (i + 0.5) * rise, th = 0.05;
      const ring = (h: number) => [this.A(a0, POST * 0.8, h), this.A(a0, R, h), this.A(a0 + da / 2, R, h), this.A(a1, R, h), this.A(a1, POST * 0.8, h)];
      b.paint(TREAD).faceTo(ring(y), 0, 1, 0);
      b.paint(UNDER).faceTo(ring(y - th), 0, -1, 0);
      b.paint(WHITE).faceTo([this.A(a0, POST, y - th), this.A(a0, R, y - th), this.A(a0, R, y), this.A(a0, POST, y)], ...this.dir(Math.sin(a0), -Math.cos(a0)));
      if (close) b.faceTo([this.A(a1, POST, y - th), this.A(a1, R, y - th), this.A(a1, R, y), this.A(a1, POST, y)], ...this.dir(-Math.sin(a1), Math.cos(a1)));
    }

    const band = (h0: number, h1: number, r: number, both = true) => {
      for (let i = 0; i < seg; i++) {
        const t0 = i / seg, t1 = (i + 1) / seg, a = this.angle((t0 + t1) / 2), q = [this.P(t0, r, h0), this.P(t1, r, h0), this.P(t1, r, h1), this.P(t0, r, h1)];
        b.faceTo(q, ...this.dir(Math.cos(a), Math.sin(a)));
        if (both) b.faceTo(q, ...this.dir(-Math.cos(a), -Math.sin(a)));
      }
    };
    b.paint(WHITE);
    band(-DEPTH, 0.1, R + 0.02);
    if (!lod) {
      band(-DEPTH, 0.1, R - 0.02);
      for (let i = 0; i < seg; i++) b.faceTo([this.P(i / seg, R - 0.02, 0.1), this.P(i / seg, R + 0.02, 0.1), this.P((i + 1) / seg, R + 0.02, 0.1), this.P((i + 1) / seg, R - 0.02, 0.1)], 0, 1, 0);
    }
    const [first, second] = this.guards(), G = (g: [number, number][], h: number) => g.map(([u, w]) => this.W(u, w, this.top + h));
    const helix = (h: number) => [...Array.from({ length: seg + 1 }, (_, i) => this.P(i / seg, R, h)), ...G(first, h).slice(1)];
    if (lod > 1) band(GUARD - 0.06, GUARD, R, false);
    else {
      if (lod) band(GUARD - 0.06, GUARD, R);
      else { tube(b, helix(GUARD), 0.024, close ? 6 : 4); tube(b, G(second, GUARD), 0.024, close ? 6 : 4); }
      const bars = close ? 7 : lod ? 2 : 5, around: [number, number][][] = lod ? [[second[0], [this.cu, -LAND], second[second.length - 1]]] : [first, second];
      for (let k = lod ? 0 : 1; k <= bars; k++) {
        const h = k ? 0.1 + ((GUARD - 0.1) * k) / (bars + 1) : GUARD - 0.03, e = !lod ? 0.012 : k ? 0.025 : 0.03;
        if (k) band(h - e, h + e, R);
        for (const g of around) for (let i = 1; i < g.length; i++) {
          const [u0, w0] = g[i - 1], [u1, w1] = g[i], q = [this.W(u0, w0, this.top + h - e), this.W(u1, w1, this.top + h - e), this.W(u1, w1, this.top + h + e), this.W(u0, w0, this.top + h + e)];
          b.faceTo(q, ...this.dir(w0 - w1, u1 - u0)); b.faceTo(q, ...this.dir(w1 - w0, u0 - u1));
        }
      }
      if (!lod) for (let i = 0; i <= n; i += 4) b.beam(this.P(i / n, R, 0.05), this.P(i / n, R, GUARD), 0.04);
    }

    const L = this.landing(0.1);
    b.paint(WHITE); this.slab(b, L, this.top - DEPTH, this.top - 0.01, lod < 2);
    if (lod < 2) b.paint(TREAD).faceTo(L.map(([u, w]) => this.W(u, w, this.top)), 0, 1, 0);
  }

  collide(b: MeshBuf) {
    const seg = 40, c = this.W(this.cu, 0, 0);
    for (let i = 0; i < seg; i++) {
      const t0 = i / seg, t1 = (i + 1) / seg, a = this.angle((t0 + t1) / 2);
      b.faceTo([this.P(t0, POST), this.P(t0, R), this.P(t1, R), this.P(t1, POST)], 0, 1, 0);
      const q = [this.P(t0, R, -DEPTH), this.P(t1, R, -DEPTH), this.P(t1, R, GUARD), this.P(t0, R, GUARD)];
      b.faceTo(q, ...this.dir(-Math.cos(a), -Math.sin(a)));
      b.faceTo(q, ...this.dir(Math.cos(a), Math.sin(a)));
    }
    b.cyl(c[0], this.foot - 0.1, c[2], POST + 0.1, POST + 0.1, this.top - this.foot + GUARD + 0.1, 8);
    this.slab(b, this.landing(0.1), this.top - DEPTH, this.top, false);
    for (const g of this.guards()) for (let i = 1; i < g.length; i++) {
      const [u0, w0] = g[i - 1], [u1, w1] = g[i], q = [this.W(u0, w0, this.top - DEPTH), this.W(u1, w1, this.top - DEPTH), this.W(u1, w1, this.top + GUARD), this.W(u0, w0, this.top + GUARD)];
      b.faceTo(q, ...this.dir(w0 - w1, u1 - u0)); b.faceTo(q, ...this.dir(w1 - w0, u0 - u1));
    }
  }
}
