import { lampSpot } from '../../../fixes/fv3-doorlamp.ts';
import { at, shade, SURF as S, type MeshBuf, type Surf } from '../../../mesh.ts';
import type { Door, Model } from '../../../model.ts';
import type { Edge } from '../../../poly.ts';
import { beginAround } from './around.ts';
import { factsFor, surveyed } from './facts.ts';
import { planFor, type Plan } from './plan.ts';

interface Host { m: MeshBuf; col: MeshBuf | null; lod: number; fine: boolean; model: Model }
export type Glass = (s0: number, s1: number, y0: number, y1: number, o: number, frame: number, cols: number, home?: boolean) => void;
type Pt = [number, number];

const G = 0.1;
const surf = (c: number, s: number = S.plain): Surf => ({ c, s });
const STEEL = surf(0x8e9295, S.metal), BRASS = surf(0xb09050, S.metal), DARK = surf(0x2e3033, S.metal), CONCRETE = surf(0xa8a49b, S.concrete), PANE = surf(0x3a4448, S.glass);
const woody = (l: string) => l === 'wood' || l === 'glazed_wood';

class Brush {
  m: MeshBuf; e: Edge; lod: number; fine: boolean;
  constructor(m: MeshBuf, e: Edge, lod: number, fine: boolean) { this.m = m; this.e = e; this.lod = lod; this.fine = fine; }
  paint(f: Surf) { this.m.paint(f); return this; }
  flat(s0: number, s1: number, y0: number, y1: number, o: number) { if (s1 - s0 > 1e-3 && y1 - y0 > 1e-3) this.m.wall(this.e, s0, s1, y0, y1, s0, y0, o); }
  box(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number) {
    if (s1 - s0 < 1e-3 || y1 - y0 < 1e-3) return;
    if (this.lod && o1 < 0.25) this.flat(s0, s1, y0, y1, o1);
    else if (o0 <= 0) this.m.relief(this.e, s0, s1, y0, y1, o1);
    else this.m.ebox(this.e, s0, s1, y0, y1, o0, o1 === 0.4 ? 0.401 : o1);
  }
  face(p: Pt[], o: number) { const e = this.e; this.m.faceTo(p.map(([s, y]) => at(e, s, y, o)), e.nx, 0, e.nz); }
  bar([x0, y0]: Pt, [x1, y1]: Pt, w: number, o: number) {
    const l = Math.hypot(x1 - x0, y1 - y0) || 1, nx = (-(y1 - y0) / l) * (w / 2), ny = ((x1 - x0) / l) * (w / 2);
    this.face([[x0 - nx, y0 - ny], [x1 - nx, y1 - ny], [x1 + nx, y1 + ny], [x0 + nx, y0 + ny]], o);
  }
  band(inner: Pt[], outer: Pt[], d: number, back = 0) {
    const e = this.e, m = this.m;
    for (let i = 0; i < inner.length - 1; i++) {
      const [p, q, u, v] = [inner[i], inner[i + 1], outer[i], outer[i + 1]];
      this.face([p, q, v, u], d);
      if (this.lod) continue;
      const dx = u[0] - p[0], dy = u[1] - p[1];
      m.faceTo([at(e, u[0], u[1], back), at(e, v[0], v[1], back), at(e, v[0], v[1], d), at(e, u[0], u[1], d)], e.tx * dx, dy, e.tz * dx);
      m.faceTo([at(e, p[0], p[1], back), at(e, q[0], q[1], back), at(e, q[0], q[1], d), at(e, p[0], p[1], d)], -e.tx * dx, -dy, -e.tz * dx);
    }
  }
  rim(s0: number, s1: number, y0: number, y1: number, w: number, o: number) {
    this.flat(s0, s0 + w, y0, y1, o); this.flat(s1 - w, s1, y0, y1, o);
    this.flat(s0 + w, s1 - w, y0, y0 + w, o); this.flat(s0 + w, s1 - w, y1 - w, y1, o);
  }
}

function curve(c: number, r: number, y: number, rise: number, pointed: boolean, n: number): Pt[] {
  const half: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    let x: number, h: number;
    if (pointed && rise > r) { const R0 = (r * r + rise * rise) / (2 * r), A = Math.acos((R0 - r) / R0) * t; x = r - R0 + R0 * Math.cos(A); h = R0 * Math.sin(A); }
    else { const R0 = (r * r + rise * rise) / (2 * rise), A = Math.asin(Math.min(1, r / R0)) * (1 - t); x = R0 * Math.sin(A); h = rise - R0 + R0 * Math.cos(A); }
    half.push([c + (i === n ? 0 : x), y + h]);
  }
  return [...half, ...half.slice(0, n).reverse().map(([x, h]): Pt => [2 * c - x, h])];
}

const trimOf = (o: Door, P: Plan): Surf => {
  const st = o.wall.style;
  if (!woody(P.leaf)) return surf(P.color, S.metal);
  return surf(st.trim.s === S.metal && !st.trimGiven ? 0xe4e0d6 : st.trim.c);
};

function light(B: Brush, glass: Glass, fr: Surf, s0: number, s1: number, y0: number, y1: number, cols: number, rows: number) {
  glass(s0, s1, y0, y1, G, fr.c, cols);
  if (B.lod) return;
  B.paint(fr).rim(s0, s1, y0, y1, 0.06, G + 0.03);
  for (let i = 1; i < cols; i++) { const s = s0 + ((s1 - s0) * i) / cols; B.flat(s - 0.025, s + 0.025, y0 + 0.06, y1 - 0.06, G + 0.025); }
  for (let i = 1; i < rows; i++) { const y = y0 + ((y1 - y0) * i) / rows; B.flat(s0 + 0.06, s1 - 0.06, y - 0.02, y + 0.02, G + 0.02); }
}

function leaf(B: Brush, glass: Glass, P: Plan, p: number, q: number, flip: boolean) {
  const { y, top, color, f } = P, lw = q - p, h = top - y, m = B.m, e = B.e;
  const lit = f.lit ?? (P.leaf === 'glazed_wood' ? 'half' : undefined);
  if (P.leaf === 'glass') glass(p, q, y, top, G, color, 1);
  else if (P.leaf === 'metal') {
    B.paint(surf(color, S.metal)).flat(p, q, y, top, G);
    if (!B.lod) {
      B.paint(surf(shade(color, 0.6), S.metal)).rim(p, q, y, top, 0.025, G + 0.01);
      if (B.fine) B.paint(surf(shade(color, 1.25), S.metal)).flat(p + 0.05, q - 0.05, y + 0.04, y + 0.28, G + 0.012);
    }
  } else if (f.face === 'slab' || f.face === 'plank') {
    B.paint(surf(color, f.face === 'plank' ? S.wood : S.plain)).flat(p, q, y, top, G);
    if (!B.lod) {
      B.paint(surf(shade(color, 0.65)));
      B.rim(p, q, y, top, 0.02, G + 0.01);
      if (f.face === 'plank') {
        const k = Math.max(3, Math.round(lw / 0.18));
        for (let i = 1; i < k; i++) { const s = p + (lw * i) / k; B.flat(s - 0.01, s + 0.01, y, top, G + 0.008); }
        B.paint(surf(shade(color, 0.85), S.wood));
        for (const v of [0.35, h - 0.4]) B.flat(p + 0.03, q - 0.03, y + v - 0.07, y + v + 0.07, G + 0.012);
      }
    }
  } else {
    m.paint(surf(color, S.door));
    m.q(m.v(...at(e, p, y, G), e.nx, 0, e.nz, 0, 0), m.v(...at(e, q, y, G), e.nx, 0, e.nz, 1, 0), m.v(...at(e, q, top, G), e.nx, 0, e.nz, 1, 1), m.v(...at(e, p, top, G), e.nx, 0, e.nz, 0, 1));
  }
  if (lit && P.leaf !== 'glass') {
    const inset = lw * (lit === 'small' ? 0.32 : lit === 'full' ? 0.16 : 0.2);
    const lo = y + h * (lit === 'small' ? 0.66 : lit === 'full' ? 0.14 : lit === 'grid' ? 0.4 : 0.5), hi = top - (lit === 'small' ? Math.max(0.25, h * 0.14) : 0.18);
    glass(p + inset, q - inset, lo, hi, G + 0.015, color, lit === 'grid' || (lit === 'half' && lw > 0.8) ? 2 : 1, true);
    if (lit === 'grid' && !B.lod) {
      B.paint(surf(color));
      const rows = Math.max(2, Math.round((hi - lo) / 0.3));
      for (let i = 1; i < rows; i++) { const v = lo + ((hi - lo) * i) / rows; B.flat(p + inset, q - inset, v - 0.018, v + 0.018, G + 0.025); }
    }
  }
  if (B.fine && !B.lod) {
    const k = flip ? p + 0.13 : q - 0.13;
    if (woody(P.leaf)) B.paint(BRASS).box(k - 0.03, k + 0.03, y + 0.95, y + 1.1, G, G + 0.06);
    else if (P.leaf === 'metal') B.paint(STEEL).box(p + lw * 0.15, q - lw * 0.15, y + 0.98, y + 1.04, G, G + 0.06);
    else B.paint(STEEL).box(k - 0.02, k + 0.02, y + 0.8, y + 1.4, G, G + 0.07);
  }
}

export function drawTrueDoor(c: Host, o: Door, e: Edge, glass: Glass): boolean {
  if (c.col || !factsFor(c.model, o)) return false;
  const P = planFor(c.model, o);
  if (!P) return false;
  if (P.jamb || P.cover) dress(new Brush(c.m, e, c.lod, c.fine), o, P);
  if (P.own) leaves(c, o, e, P, glass);
  if (P.around) beginAround(c.m, e, o, P, P.around, c.lod);
  return P.own;
}

function leaves(c: Host, o: Door, e: Edge, P: Plan, glass: Glass) {
  const B = new Brush(c.m, e, c.lod, c.fine), { f, y, top, a, b, A, Z } = P, fr = trimOf(o, P);
  const lw = (b - a) / P.n, per = P.n / P.units;
  for (let i = 0; i < P.n; i++) leaf(B, glass, P, a + i * lw, a + (i + 1) * lw, (i % per) % 2 === 1);
  if (P.units > 1 && !c.lod) {
    B.paint(fr);
    for (let i = 1; i < P.units; i++) { const s = a + i * per * lw; B.box(s - 0.07, s + 0.07, y, top, G, G + 0.05); }
  }
  if (P.side) {
    const knee = f.tall ? 0.08 : woody(P.leaf) ? 0.6 : 0.15, rows = f.bars ? 5 : 1;
    for (const [s0, s1] of [[A, a], [b, Z]]) if (s1 - s0 > 0.01) {
      B.paint(fr).flat(s0, s1, y, y + knee, G + 0.01);
      light(B, glass, fr, s0, s1, y + knee, top, 1, rows);
    }
  }
  if (P.rise) {
    const W = Z - A, mid = (A + Z) / 2, crown = P.spring + P.rise;
    if (!P.curved) {
      const cols = f.bars ? Math.max(3, Math.round(W / 0.3)) : Math.max(1, Math.round(W / 0.9));
      light(B, glass, fr, A, Z, P.spring, crown, cols, f.bars ? 2 : 1);
    } else {
      const C = curve(mid, W / 2, P.spring, P.rise, false, c.lod ? 3 : 6);
      if (P.spring < y + o.h - 0.01 && !P.frame?.onTop) {
        B.paint(P.frame?.surf ?? fr);
        for (let i = 0; i < C.length - 1; i++) B.face([C[i], C[i + 1], [C[i + 1][0], crown], [C[i][0], crown]], G);
      }
      B.paint(PANE).face(C, G + 0.01);
      if (!c.lod) {
        B.paint(fr);
        B.flat(A, Z, P.spring - 0.04, P.spring + 0.05, G + 0.03);
        B.band(curve(mid, W / 2 - 0.06, P.spring, P.rise - 0.06, false, 6), C, G + 0.03, G);
        for (const i of [2, 4, 6, 8, 10]) B.bar([mid + (C[i][0] - mid) * 0.25, P.spring + 0.04 + (C[i][1] - P.spring) * 0.25], C[i], 0.04, G + 0.025);
      }
    }
  }
  c.m.style = c.m.bay = 0;
}

function surround(B: Brush, o: Door, P: Plan) {
  const F = P.frame!, { A, Z, y } = P, { w, d, surf: f, head } = F, mid = (A + Z) / 2, r = (Z - A) / 2;
  const deep = o.kind === 'recess', back = o.wall.arc ? -0.4 : 0;
  const box = (s0: number, s1: number, y0: number, y1: number, out: number) => B.box(s0, s1, y0, y1, back, out);
  const lid = deep ? y + o.h : F.lid;
  B.paint(f);
  const top = y + o.h;
  if (!B.m.facade && lid < top - 0.01 && !F.arch) box(A, Z, lid, top + 0.13, d - 0.01);
  if (F.kind === 'lintel') {
    const x = deep ? 0.3 : 0.15, y1 = lid + (deep ? head + 0.2 : head);
    box(A - x, Z + x, lid, y1, d);
    if (P.f.key && !B.lod) B.face([[mid - 0.08, lid - 0.03], [mid + 0.08, lid - 0.03], [mid + 0.12, y1 + 0.05], [mid - 0.12, y1 + 0.05]], d + 0.03);
    return;
  }
  const foot = o.rise >= 0.08 && !deep && (o.kind === 'flush' || o.kind === 'stoop') && P.half > o.w / 2 + 0.4 ? o.ground - 0.5 : y;
  if (F.arch) {
    const spring = deep ? lid + head : F.onTop ? P.spring : lid;
    const n = B.lod ? 3 : 7, C = curve(mid, r, spring, F.arch, F.pointed, n), O = curve(mid, r + w, spring, F.arch + w, F.pointed, n);
    box(A - w, A, foot, spring, d); box(Z, Z + w, foot, spring, d);
    if (deep) box(A, Z, lid, spring, d);
    B.band(C, O, d, back);
    if (!F.onTop) B.paint(surf(shade(f.c, 0.78), f.s)).face(C, G);
    if (!B.m.facade && spring < top - 0.01) {
      B.paint(o.wall.style.ground?.wall ?? o.wall.style.wall);
      const cap = top + 0.13, l = o.s - o.w / 2 - 0.13, rr = o.s + o.w / 2 + 0.13;
      for (let i = 0; i < O.length - 1; i++) {
        const [p, q] = [O[i], O[i + 1]];
        if (p[1] < cap && q[1] < cap) B.face([p, q, [q[0], cap], [p[0], cap]], 0.19);
      }
      if (l < A - w) B.flat(l, A - w, y, cap, 0.19);
      if (rr > Z + w) B.flat(Z + w, rr, y, cap, 0.19);
    }
    if (P.f.key && !B.lod) {
      const k = spring + F.arch;
      B.paint(surf(0xcfc6b0, S.dressed)).face([[mid - 0.1, k - 0.04], [mid + 0.1, k - 0.04], [mid + 0.15, k + w + 0.06], [mid - 0.15, k + w + 0.06]], d + 0.04);
    }
    if (F.kind === 'gothic' && P.f.arch === 'seg') {
      const cap = spring + F.arch + w;
      B.paint(surf(shade(f.c, 0.92), f.s));
      for (let i = 0; i < O.length - 1; i++) B.face([O[i], O[i + 1], [O[i + 1][0], cap], [O[i][0], cap]], d - 0.05);
    }
    if (F.kind === 'gothic' && !B.lod) B.paint(f).box(A - w - 0.08, Z + w + 0.08, spring + F.arch + w, spring + F.arch + w + 0.1, back, d + 0.08);
    return;
  }
  box(A - w, A, foot, lid, d); box(Z, Z + w, foot, lid, d);
  if (F.kind === 'classic') {
    if (!B.lod && w > 0.18) {
      box(A - w - 0.03, A, foot, y + 0.35, d + 0.04); box(Z, Z + w + 0.03, foot, y + 0.35, d + 0.04);
      box(A - w - 0.03, A, lid - 0.16, lid, d + 0.04); box(Z, Z + w + 0.03, lid - 0.16, lid, d + 0.04);
    }
    const cap = Math.min(0.14, head * 0.4);
    box(A - w, Z + w, lid, lid + head - cap, d + 0.03);
    box(A - w - 0.08, Z + w + 0.08, lid + head - cap, lid + head, d + 0.12);
    if (F.crown) {
      const hw = r + w + 0.06, base = lid + head, seg = P.f.head === 'seg';
      const C: Pt[] = seg ? curve(mid, hw, base, F.crown, false, B.lod ? 3 : 6) : [[mid + hw, base], [mid, base + F.crown], [mid - hw, base]];
      const t = Math.min(0.14, F.crown * 0.3);
      const I: Pt[] = seg ? curve(mid, hw - t * 2, base, F.crown - t, false, B.lod ? 3 : 6) : [[mid + hw - t * 2.4, base], [mid, base + F.crown - t], [mid - hw + t * 2.4, base]];
      B.paint(surf(shade(f.c, 0.85), f.s)).face(C, d - 0.04);
      B.paint(f);
      if (P.f.broken) {
        const cut = (p: Pt, q: Pt, k: number): Pt => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k];
        const part = (L: Pt[], right: boolean) => {
          const H = right ? L : [...L].reverse();
          return seg ? H.slice(0, Math.max(2, Math.floor(L.length / 2) - 1)) : [H[0], cut(H[0], H[1], 0.7)];
        };
        for (const right of [true, false]) B.band(part(I, right), part(C, right), d + 0.12, back);
      } else B.band(I, C, d + 0.12, back);
    }
    return;
  }
  box(A - w, Z + w, lid, lid + head, d);
  if (F.kind === 'gothic' && !B.lod) {
    box(A - w - 0.08, Z + w + 0.08, lid + head - 0.1, lid + head, d + 0.1);
    box(A - w - 0.08, A - w + 0.04, lid - 0.4, lid + head - 0.1, d + 0.1); box(Z + w - 0.04, Z + w + 0.08, lid - 0.4, lid + head - 0.1, d + 0.1);
  }
  if (deep && !B.lod) B.paint(DARK).box(A, Z, lid - 0.02, lid, 0.01, o.depth - 0.02);
}

function cover(B: Brush, o: Door, P: Plan) {
  const K = P.cover!, { hw, y, d } = K, e = B.e, m = B.m, c = o.s;
  B.paint(K.surf);
  if (P.f.cover === 'curved') {
    const rise = Math.max(0.3, P.peak - y), n = B.lod ? 3 : 6;
    B.band(curve(c, hw - 0.1, y, rise, false, n), curve(c, hw, y, rise + 0.12, false, n), d);
    if (!B.lod) for (const s of [c - hw + 0.06, c + hw - 0.06]) B.box(s - 0.06, s + 0.06, y - 0.3, y, 0, d * 0.6);
    return;
  }
  B.box(c - hw, c + hw, y, y + 0.16, 0, d);
  if (P.f.cover === 'flat') return;
  const t = y + 0.16, h = 0.44;
  m.paint(o.wall.style.roof);
  if (P.f.cover === 'gable') {
    for (const s of [c - hw, c + hw]) m.faceTo([at(e, s, t, 0), at(e, s, t, d), at(e, c, t + h, d), at(e, c, t + h, 0)], 0, 1, 0);
    B.paint(K.surf).face([[c - hw, t], [c + hw, t], [c, t + h]], d);
  } else {
    const k = Math.max(0, hw - d);
    m.faceTo([at(e, c - hw, t, d), at(e, c + hw, t, d), at(e, c + k, t + h, 0), at(e, c - k, t + h, 0)], 0, 1, 0);
    for (const s of [-1, 1]) m.faceTo([at(e, c + s * hw, t, 0), at(e, c + s * hw, t, d), at(e, c + s * k, t + h, 0)], 0, 1, 0);
  }
}

function dress(B: Brush, o: Door, P: Plan) {
  if (P.frame) surround(B, o, P);
  else if (P.jamb) {
    const top = P.spring + P.rise, st = o.wall.style;
    B.paint(st.arch === 'house' ? st.trim : surf(shade(st.trim.c, 0.8), S.metal));
    if (P.curved && P.spring >= P.y + o.h) {
      const mid = (P.A + P.Z) / 2, r = (P.Z - P.A) / 2;
      B.box(P.A - 0.12, P.A, P.y, P.spring, 0, 0.18); B.box(P.Z, P.Z + 0.12, P.y, P.spring, 0, 0.18);
      B.band(curve(mid, r, P.spring, P.rise, false, 6), curve(mid, r + 0.12, P.spring, P.rise + 0.12, false, 6), 0.18);
    } else {
      B.box(P.A - 0.12, P.A, P.y, top, 0, 0.18); B.box(P.Z, P.Z + 0.12, P.y, top, 0, 0.18); B.box(P.A - 0.12, P.Z + 0.12, top, top + 0.12, 0, 0.18);
    }
  }
  if (P.A < o.s - o.w / 2 - 0.01 && o.rise >= 0.08 && o.kind !== 'porch' && o.kind !== 'portico') B.paint(CONCRETE).box(P.A - 0.1, P.Z + 0.1, o.ground - 0.5, P.y - 0.005, 0, 0.2);
  if (P.cover) cover(B, o, P);
}

export function trueJamb(M: Model, o: Door): number | undefined | null {
  if (!surveyed(M)) return null;
  const P = planFor(M, o);
  if (!P?.jamb) return P?.cover || ownLamps(M, o) ? undefined : null;
  if (ownLamps(M, o)) return -1;
  return o.kind === 'recess' ? -1 : lampSpot(M, o, o.s + Math.max(o.w / 2 + 0.45, P.half + 0.28), P.y + 1.8) ?? -1;
}

export const ownLamps = (M: Model, o: Door) => !!factsFor(M, o) && !!planFor(M, o)?.around?.lamps.length;

export const bareStoop = (M: Model, o: Door) => !!factsFor(M, o) && !!planFor(M, o)?.bare;
