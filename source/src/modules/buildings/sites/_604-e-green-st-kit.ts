import { MODE, SURF, shade, type Edge, type MassSite, type MeshBuf, type Surf, type Win } from './_api.ts';
import { Brush } from '../realism/mf-parts-core.ts';
import { ALL, B, L, Pen, R, T, type Sec } from '../realism/facades-mesh.ts';
import { MEMBER, PAINTED, PANE } from '../realism/facades.ts';

export { ALL, B, L, R, T, type Sec };
export const paint = (c: number, s: number = SURF.plain): Surf => ({ c, s });
export const dim = (s: Surf, k: number): Surf => ({ c: shade(s.c, k), s: s.s });

const STOREY = 4.4, SILL = 0.9, MARGIN = 0.8;
const r2 = (v: number) => Math.round(v * 100) / 100;

export interface Glass { id: number; member: number; bay: number; du: number; dv: number; g: number; o: number; frame: Surf }
const h = (i: number, seed: number) => {
  let v = Math.imul(i | 0, 0x27d4eb2d) ^ Math.imul(Math.round(seed * 64), 0x165667b1);
  v = Math.imul(v ^ (v >>> 15), 0x85ebca6b); v ^= v >>> 13;
  return (v >>> 0) / 4294967296;
};
export function noise(x: number, seed = 0) {
  const i = Math.floor(x), t = x - i, u = t * t * (3 - 2 * t);
  const a = h(i, seed);
  return a + (h(i + 1, seed) - a) * u;
}
export function dripCols(s0: number, s1: number, n: number, seed: number, half = 0.09, soft = false): [number, number][] {
  if (soft) return [[s0, 0], [s0 + (s1 - s0) * (0.3 + 0.4 * h(Math.round(s0 * 10), seed)), 0.3 + 0.4 * h(Math.round(s0 * 10), seed + 2)], [s1, 0]];
  const out: [number, number][] = [[s0, 0]], step = (s1 - s0) / n;
  for (let i = 0; i < n; i++) {
    const id = Math.round(s0 * 10) + i * 7, hw = Math.min(step * 0.24, half * (0.6 + 0.8 * h(id, seed + 1)));
    const c = s0 + step * (i + 0.5 + 0.44 * (h(id, seed) - 0.5));
    out.push([c - hw, 0], [c, 0.35 + 0.65 * h(id, seed + 2)], [c + hw, 0]);
  }
  out.push([s1, 0]);
  return out;
}
export function soil(c: number, k: number) {
  const f = (sh: number, d: number) => Math.round(((c >> sh) & 255) * (1 - k * d)) << sh;
  return f(16, 0.26) | f(8, 0.27) | f(0, 0.29);
}
export function noise2(x: number, y: number, seed = 0) {
  const j = Math.floor(y), t = y - j, u = t * t * (3 - 2 * t);
  const a = noise(x, seed + j * 17.3), b = noise(x, seed + (j + 1) * 17.3);
  return a + (b - a) * u;
}
export interface Mottle { of: Surf; step: number; tone: (s: number, y: number) => number; tint?: (s: number, y: number) => number }

export interface Hole { s0: number; s1: number; y0: number; y1: number }

export class Face {
  readonly p = new Pen();
  readonly k: MassSite; readonly e: Edge; readonly m: MeshBuf;
  readonly q: number;
  readonly hi: boolean;
  readonly g = new Brush();
  n: number;
  worn = -1;
  mottle: Mottle | null = null;
  constructor(k: MassSite, e: Edge, n = 0) {
    this.k = k; this.e = e; this.m = k.m; this.n = n;
    this.q = k.lod === 0 && !k.fine ? 1 : k.lod;
    this.hi = !this.q && k.close !== false;
    this.p.on(k.m, e);
    this.g.on(k.m, e); this.g.lod = this.q; this.g.hi = !this.q; this.g.close = this.hi;
  }
  brush(s: Surf, k = 1) { return this.g.use(s, k); }
  use(s: Surf) { this.p.paint(s); this.p.member = 0; return this.p; }

  skin(s: Surf, s0: number, s1: number, y0: number, y1: number, a0 = 1, a1 = a0, o = 0) {
    const p = this.use(s);
    p.grid = true; p.du = 0; p.dv = -this.k.mass.y0;
    if (y0 < 2.5) this.m.bay = this.k.gr;
    const M = this.mottle;
    if (M && !this.q && s.s === M.of.s && s.c === M.of.c && o === 0) this.mottled(M, s0, s1, y0, y1, a0, a1);
    else p.front(s0, s1, y0, y1, o, a0, a1);
    p.grid = false; this.m.bay = 0;
  }
  around(s: Surf, s0: number, s1: number, y0: number, y1: number, holes: Hole[], o = 0) {
    const hs = holes.filter((h) => h.s1 > s0 && h.s0 < s1 && h.y1 > y0 && h.y0 < y1).sort((a, b) => a.y0 - b.y0);
    if (!hs.length) { this.skin(s, s0, s1, y0, y1, 1, 1, o); return; }
    const cuts = [s0, s1];
    for (const h of hs) { if (h.s0 > s0) cuts.push(h.s0); if (h.s1 < s1) cuts.push(h.s1); }
    cuts.sort((a, b) => a - b);
    let from = s0, cur: number[] = [];
    const flush = (to: number) => { for (let j = 0; j < cur.length; j += 2) this.skin(s, from, to, cur[j], cur[j + 1], 1, 1, o); };
    for (let i = 0; i + 1 < cuts.length; i++) {
      if (cuts[i + 1] === cuts[i]) continue;
      const mid = (cuts[i] + cuts[i + 1]) / 2, next: number[] = [];
      let y = y0;
      for (const h of hs) if (h.s0 < mid && h.s1 > mid) { if (h.y0 > y) next.push(y, h.y0); y = Math.max(y, h.y1); }
      if (y < y1) next.push(y, y1);
      if (next.length === cur.length && next.every((v, j) => v === cur[j])) continue;
      flush(cuts[i]); from = cuts[i]; cur = next;
    }
    flush(s1);
  }
  pierced(s: Surf, s0: number, s1: number, y0: number, y1: number, hs: Hole[], o = 0) {
    if (!hs.length) { this.skin(s, s0, s1, y0, y1, 1, 1, o); return; }
    const { y0: lo, y1: hi } = hs[0], p = this.use(s);
    p.grid = true; p.du = 0; p.dv = -this.k.mass.y0;
    p.front(s0, s1, y0, lo, o); p.front(s0, s1, hi, y1, o);
    let x = s0;
    for (const h of hs) { p.front(x, h.s0, lo, hi, o); x = h.s1; }
    p.front(x, s1, lo, hi, o);
    p.grid = false;
  }

  blk(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, bev = 0.012, sides = ALL, ao = 1) {
    if (this.q) {
      if (o1 - Math.max(o0, 0) < 0.13) this.p.front(s0, s1, y0, y1, o1, ao);
      else this.p.block(s0, s1, y0, y1, o0, o1, 0, ao, sides & ~T);
      return;
    }
    this.p.block(s0, s1, y0, y1, o0, o1, this.hi ? bev : 0, ao, sides);
  }
  run(s0: number, s1: number, sec: Sec[], lite?: Sec[], caps = true, ao = 1) {
    let S = this.q && lite ? lite : this.g.sec(sec);
    if (this.q && !lite && S.length > 2) {
      const [r, y0] = S[0], out = Math.max(...S.map(([o]) => o)), top = Math.max(...S.map(([, y]) => y));
      if (out - Math.max(0, r) < 0.3) {
        const lip = S.find(([o]) => o > out - 0.03)![1];
        S = out - Math.max(0, r) < 0.12 ? [[out, y0], [out, top]] : [[r, y0], [out, Math.min(lip, top - 0.04)], [out, top]];
        caps = false;
      }
    }
    if (this.wears()) this.mould(S, () => s0, () => s1, ao);
    else this.p.run(s0, s1, S, false, ao);
    if (caps && s1 - s0 > 1e-3 && (!this.q || S.some(([o]) => o > 0.15))) for (const [s, d] of [[s0, -1], [s1, 1]]) this.g.endCap(S, (o, y) => [s, y, o], [d, 0, 0], ao * 0.88);
  }
  wrap(s0: number, s1: number, sec: Sec[], left: boolean, right: boolean, ao = 1) {
    const p = this.p, A = (o: number) => (left ? s0 - o : s0), C = (o: number) => (right ? s1 + o : s1);
    sec = this.g.sec(sec);
    if (this.wears()) this.mould(sec, A, C, ao);
    else for (let i = 0; i < sec.length - 1; i++) {
      const [oa, ya] = sec[i], [ob, yb] = sec[i + 1], l = Math.hypot(ob - oa, yb - ya);
      if (l < 1e-5) continue;
      const ny = -(ob - oa) / l, no = (yb - ya) / l, k = ao * (ny < -0.3 ? 0.78 : 1);
      p.quad([A(oa), ya, oa, C(oa), ya, oa, C(ob), yb, ob, A(ob), yb, ob], 0, ny, no, k * (oa <= 0.005 ? 0.72 : 1), k * (ob <= 0.005 ? 0.72 : 1));
    }
    for (const [on, s, d] of [[!left, s0, -1], [!right, s1, 1]] as [boolean, number, number][]) {
      if (on) this.g.endCap(sec, (o, y) => [s, y, o], [d, 0, 0], ao * 0.88);
    }
  }
  wears() { return !this.q && this.worn >= 0 && this.m.surf === this.worn && !this.m.style; }
  tint(s: number, y: number, o: number, ny: number, no: number, ao: number, base: number, k: number) {
    this.m.col = soil(base, Math.min(1, Math.max(0, k)));
    const i = this.p.v(s, y, o, 0, ny, no, ao);
    this.m.col = base;
    return i;
  }
  mottled(M: Mottle, s0: number, s1: number, y0: number, y1: number, a0: number, a1: number) {
    const step = this.hi ? M.step : M.step * 2.6, base = this.m.col, m = this.m;
    const cuts = (a: number, b: number) => {
      const out = [a];
      for (let v = (Math.floor(a / step) + 1) * step; v < b - step * 0.3; v += step) if (v > a + step * 0.3) out.push(v);
      out.push(b);
      return out;
    };
    const X = cuts(s0, s1), Y = cuts(Math.max(y0, Math.min(y1, -0.6)), y1);
    if (Y[0] > y0) Y.unshift(y0);
    const i0 = m.nv, w = X.length;
    for (const y of Y) for (const x of X) {
      if (M.tint) m.col = M.tint(x, y);
      this.p.v(x, y, 0, 0, 0, 1, (a0 + ((a1 - a0) * (y - y0)) / (y1 - y0)) * (1 - M.tone(x, y)));
    }
    m.col = base;
    for (let j = 0; j + 1 < Y.length; j++) for (let i = 0; i + 1 < w; i++) { const v = i0 + j * w + i; m.q(v, v + 1, v + 1 + w, v + w); }
  }
  wash(s: number, s0: number, s1: number, y0: number, y1: number, o: number, c: [number, number, number, number], a = 1, b = a) {
    this.use({ s, c: c[0] });
    const m = this.m, i = this.p.v(s0, y0, o, 0, 0, 1, a);
    m.col = c[1]; this.p.v(s1, y0, o, 0, 0, 1, a);
    m.col = c[2]; this.p.v(s1, y1, o, 0, 0, 1, b);
    m.col = c[3]; this.p.v(s0, y1, o, 0, 0, 1, b);
    m.q(i, i + 1, i + 2, i + 3);
    m.col = c[0];
  }
  mould(S: Sec[], A: (o: number) => number, C: (o: number) => number, ao: number) {
    const base = this.m.col, root = Math.min(S[0][0], S[S.length - 1][0]), deep = Math.max(0.05, ...S.map(([o]) => o - root));
    const dirt = (o: number) => 0.55 * Math.max(0, 1 - Math.max(0, o - root) / (deep * 0.45));
    for (let i = 0; i < S.length - 1; i++) {
      const [oa, ya] = S[i], [ob, yb] = S[i + 1], l = Math.hypot(ob - oa, yb - ya);
      if (l < 1e-5) continue;
      const ny = -(ob - oa) / l, no = (yb - ya) / l, k = ao * (ny < -0.3 ? 0.85 : 1), up = ny > 0.6 ? 0.15 : 0;
      const ka = k * (oa <= 0.005 ? 0.8 : 1), kb = k * (ob <= 0.005 ? 0.8 : 1);
      const j = this.tint(A(oa), ya, oa, ny, no, ka, base, up + dirt(oa));
      this.tint(C(oa), ya, oa, ny, no, ka, base, up + dirt(oa));
      this.tint(C(ob), yb, ob, ny, no, kb, base, up + dirt(ob));
      this.tint(A(ob), yb, ob, ny, no, kb, base, up + dirt(ob));
      this.m.q(j, j + 1, j + 2, j + 3);
    }
  }
  slab(pts: Sec[], o0: number, o1: number, ao = 1) {
    if (pts.length > 4) this.g.sheet(pts, o1, 1, ao); else this.p.poly(pts, o1, ao);
    if (this.q && o1 - o0 < 0.08) return;
    let area = 0;
    for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; area += a[0] * b[1] - b[0] * a[1]; }
    const ccw = area > 0 ? pts : [...pts].reverse();
    this.p.loop(ccw, o0, ccw, o1, false, ao * 0.7, ao * 0.95, true, false);
  }
  back(s0: number, s1: number, y0: number, y1: number, o: number, ao = 0.85) {
    this.p.quad([s0, y0, o, s1, y0, o, s1, y1, o, s0, y1, o], 0, 0, -1, ao * 0.8, ao);
  }
  glass(s0: number, s1: number, y0: number, y1: number, g: number, frame: Surf, lit = 0.6, face = 0, pts?: Sec[], cell?: number): Glass {
    const w = r2(s1 - s0), h = r2(y1 - y0), bay = Math.max(3.6, w + 2 * MARGIN), depth = r2(face - g);
    const own = this.k.detail.style.win;
    const win: Win = {
      ...own, mode: MODE.punched, floorH: STOREY, w, h, sill: SILL, recess: depth, cols: 1, rows: 1, trim: frame.c, trimBits: PANE | PAINTED,
      frame: frame.c, frameW: 0, seed: 604, lit, band: 0, group: 1, shutter: 0, accent: 0, lift: 0, uneven: 0, slab: undefined, splay: undefined, base: this.k.model.base,
    };
    const key = `g604|${w}|${h}|${depth}|${own.room}|${lit}|${frame.c}`;
    const id = this.k.kit.id(key, win);
    const member = this.q ? 0 : this.k.kit.id(`${key}|m`, { ...win, recess: Math.max(0.03, depth - 0.06), trimBits: PANE | MEMBER });
    const G: Glass = { id, member, bay, du: (this.n++ * 3) * bay + (bay - w) / 2 - s0, dv: SILL - y0, g, o: g + (this.q ? 0.02 : 0.055), frame };
    if (cell !== undefined) G.du = cell * bay + (bay - w) / 2 - s0;
    const p = this.p;
    p.member = 0; this.m.paint(frame, id, bay);
    p.grid = true; p.du = G.du; p.dv = G.dv;
    p.poly(pts ?? [[s0, y0], [s1, y0], [s1, y1], [s0, y1]], g);
    p.grid = false; this.m.style = 0; this.m.bay = 0;
    return G;
  }
  bar(G: Glass, s: Surf = G.frame) {
    const p = this.use(s);
    if (G.member) { p.member = G.member; p.memberBay = G.bay; p.du = G.du; p.dv = G.dv; }
    return p;
  }
  frame(G: Glass, s0: number, s1: number, y0: number, y1: number, w = 0.06, sides = ALL) {
    if (!this.q) this.bar(G).frame(s0, s1, y0, y1, w, G.o, G.g, 0.92, sides, w * 1.3, this.hi);
  }
  post(G: Glass, s: number, w: number, y0: number, y1: number) {
    const p = this.bar(G);
    if (this.q) p.front(s - w / 2, s + w / 2, y0, y1, G.o - 0.005, 0.9); else p.post(s, w, y0, y1, G.o - 0.004, G.g, 0.95, !this.hi);
  }
  rail(G: Glass, y: number, h: number, s0: number, s1: number) {
    const p = this.bar(G);
    if (this.q) p.front(s0, s1, y - h / 2, y + h / 2, G.o - 0.01, 0.9); else p.rail(y, h, s0, s1, G.o - 0.01, G.g, 0.95, !this.hi);
  }
  reveal(s: Surf, s0: number, s1: number, y0: number, y1: number, o: number, g: number, sides = ALL) {
    if (!this.q) this.use(s).ring(s0, s1, y0, y1, o, 0, g, true, 0.9, 0.62, sides, 0.8);
  }
  flatGlass(h: Hole, o: number, frame: Surf, lit: number, fw: number, tall = Infinity, cell?: number): Glass {
    this.use(frame).front(h.s0, h.s1, h.y0, h.y1, o + 0.02, 0.92);
    return this.glass(h.s0 + fw, h.s1 - fw, Math.max(h.y0 + fw, h.y1 - fw - tall), h.y1 - fw, o + 0.04, frame, lit, o + 0.2, undefined, cell);
  }
  box(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, sides = ALL, ao = 1) {
    if (this.q) this.blk(s0, s1, y0, y1, o0, o1, 0, sides, ao); else this.p.block(s0, s1, y0, y1, o0, o1, 0, ao, sides);
  }
  side(s: number, y0: number, y1: number, o0: number, o1: number, d: number, ao = 0.9) {
    this.p.quad([s, y0, o0, s, y1, o0, s, y1, o1, s, y0, o1], d, 0, 0, ao);
  }
  lid(s0: number, s1: number, y: number, o0: number, o1: number, d = 1, ao = 1) {
    this.p.quad([s0, y, o0, s1, y, o0, s1, y, o1, s0, y, o1], 0, d, 0, ao);
  }
  runoff(s: Surf, s0: number, s1: number, y0: number, y1: number, o: number, drip = 0.25, a = 1, b = 0.95) {
    this.use(s);
    const n = this.hi ? Math.max(1, Math.round((s1 - s0) / 0.45)) : 1, i0 = this.m.nv;
    for (let i = 0; i <= n; i++) {
      const x = s0 + ((s1 - s0) * i) / n;
      this.tint(x, y0, o, 0, 1, a, s.c, 0.04);
      this.tint(x, y1, o, 0, 1, b, s.c, 0.04 + drip * (n > 1 ? 0.3 + 0.7 * noise(x * 1.4, y1) : 0.5));
      if (i) { const v = i0 + 2 * i; this.m.q(v - 2, v, v + 1, v - 1); }
    }
  }
  sunk(s: Surf, s0: number, s1: number, y0: number, y1: number, o: number, d = 0.04, w = 0.06) {
    const p = this.use({ s: s.s, c: soil(s.c, 0.7) });
    p.ring(s0, s1, y0, y1, o, w, o - d, true, 0.95, 0.75, ALL, 0.85);
    this.use({ s: s.s, c: soil(s.c, 0.15) }).front(s0 + w, s1 - w, y0 + w, y1 - w, o - d, 0.95, 0.88);
  }
  field(s: number, s0: number, s1: number, lo: (x: number) => number, hi: (x: number) => number, o: number, nx: number, ny: number, at: (x: number, y: number, t: number) => [number, number]) {
    this.use({ s, c: 0 });
    const m = this.m, i0 = m.nv, w = ny + 1;
    for (let i = 0; i <= nx; i++) {
      const x = s0 + ((s1 - s0) * i) / nx, a = lo(x), b = hi(x);
      for (let j = 0; j <= ny; j++) {
        const t = j / ny, y = a + (b - a) * t, [c, ao] = at(x, y, t);
        m.col = c; this.p.v(x, y, o, 0, 0, 1, ao);
        if (i && j) { const v = i0 + i * w + j; m.q(v - w - 1, v - 1, v, v - w); }
      }
    }
  }
  drips(s: number, cols: Sec[], rows: number[], lo: (x: number) => number, hi: (x: number) => number, o: number, at: (x: number, y: number, t: number, drip: number) => [number, number], joint = 0, x0 = 0) {
    const p = this.use({ s, c: 0 }), m = this.m, i0 = m.nv, w = rows.length;
    p.grid = true; p.du = -x0; p.dv = -this.k.mass.y0; m.style = joint;
    cols.forEach(([x, d], i) => {
      const a = lo(x), b = hi(x);
      rows.forEach((t, j) => {
        const y = a + (b - a) * t, [c, ao] = at(x, y, t, d);
        m.col = c; p.v(x, y, o, 0, 0, 1, ao);
        if (i && j) { const v = i0 + i * w + j; m.q(v - w - 1, v - 1, v, v - w); }
      });
    });
    p.grid = false; m.style = 0;
  }
  levelJoint(s0: number, s1: number, y0: number, y1: number, o: number, y: number, c0: number, c1: number, style: number, pitch: number) {
    const p = this.use({ s: SURF.plain, c: c0 }), m = this.m, i = m.nv;
    m.style = style;
    for (const [x, h, c] of [[s0, y0, c0], [s1, y0, c0], [s1, y1, c1], [s0, y1, c1]]) { m.col = c; p.v(x, h, o, 0, 0, 1, 1, h - y + pitch, x); }
    m.q(i, i + 1, i + 2, i + 3); m.style = 0;
  }
  cornice(X: number[], S: Sec[], du: number, look: (i: number) => [number, number, number, number], age: (x: number) => number) {
    const base = this.m.col, m = this.m;
    let v = 0;
    for (let i = 0; i < S.length - 1; i++) {
      const [oa, ya] = S[i], [ob, yb] = S[i + 1], l = Math.hypot(ob - oa, yb - ya);
      let ny = -(ob - oa) / l, no = (yb - ya) / l;
      if (ny < -0.05) { ny *= 0.55; no = Math.max(no, 0.6); const q = Math.hypot(no, ny); no /= q; ny /= q; }
      const [k0, k1, dirt, style] = look(i), v0 = m.nv;
      m.style = style;
      X.forEach((x, j) => {
        m.col = soil(base, Math.min(1, dirt + age(x)));
        this.p.v(x, ya, oa, 0, ny, no, k0, x + du, v); this.p.v(x, yb, ob, 0, ny, no, k1, x + du, v + l);
        if (j) { const c = v0 + 2 * j; m.q(c - 2, c, c + 1, c - 1); }
      });
      v += l;
    }
    m.col = base; m.style = 0;
    for (const [s, d] of [[X[0], -1], [X[X.length - 1], 1]]) this.g.endCap(S, (o, y) => [s, y, o], [d, 0, 0], 0.88);
  }
  teeth(s: Surf, s0: number, s1: number, y0: number, y1: number, o: number, x0: number, style: number) {
    const p = this.use(s), i = this.m.nv;
    this.m.style = style;
    for (const [x, y] of [[s0, y0], [s1, y0], [s1, y1], [s0, y1]]) p.v(x, y, o, 0, 0, 1, 1, x - x0, y - y0);
    this.m.q(i, i + 1, i + 2, i + 3); this.m.style = 0;
  }
  under(s0: number, s1: number, y: number, o0: number, o1: number) {
    const i = this.p.v(s0, y, o1, 0, -0.5, 0.86, 0.9);
    this.p.v(s0, y, o0, 0, -0.5, 0.86, 0.72); this.p.v(s1, y, o0, 0, -0.5, 0.86, 0.72); this.p.v(s1, y, o1, 0, -0.5, 0.86, 0.9);
    this.m.q(i, i + 1, i + 2, i + 3);
  }
  wornRun(s0: number, s1: number, sec: Sec[], step: number, dirt: (x: number) => number, caps = true) {
    const S = this.g.sec(sec), base = this.m.col, n = Math.max(1, Math.round((s1 - s0) / step));
    const D = Array.from({ length: n + 1 }, (_, i) => dirt(s0 + ((s1 - s0) * i) / n));
    for (let i = 0; i < S.length - 1; i++) {
      const [oa, ya] = S[i], [ob, yb] = S[i + 1], l = Math.hypot(ob - oa, yb - ya);
      if (l < 1e-5) continue;
      const ny = -(ob - oa) / l, no = (yb - ya) / l, k = ny < -0.3 ? 0.8 : 1, more = ny < -0.3 ? 0.25 : ny > 0.6 ? 0.2 : 0;
      const v0 = this.m.nv;
      for (let j = 0; j <= n; j++) {
        const x = s0 + ((s1 - s0) * j) / n;
        this.tint(x, ya, oa, ny, no, k, base, D[j] + more); this.tint(x, yb, ob, ny, no, k, base, D[j] + more);
        if (j) { const v = v0 + 2 * j; this.m.q(v - 2, v, v + 1, v - 1); }
      }
    }
    if (caps) for (const [s, d] of [[s0, -1], [s1, 1]]) this.g.endCap(S, (o, y) => [s, y, o], [d, 0, 0], 0.88);
  }
}
