import type { P3 } from '../mesh.ts';
import { hex } from '../style.ts';
import type { KitDoor, KitWall, Surf } from './mf-site-kit.ts';
import { ALL, B, L, MAT, R, Section, T, dim, hideDoorLamp, isClose, isCol, levelOf, paint, part, type Brush, type PartOpts } from './mf-parts-core.ts';
import { corbel, defaultTrim, pilaster } from './mf-parts-mould.ts';
import { arc, arch, casingSec, pedimentOn, type Opening, type PedimentKind } from './mf-parts-window.ts';

type DoorLike = Opening & Partial<Pick<KitDoor, 'floor' | 's'>>;
const floorOf = (d: DoorLike) => d.floor ?? d.y0;
function own(w: KitWall, d: DoorLike, o: PartOpts): PartOpts | null {
  if (!o.over && w.storefronts.some((f) => f.s0 < d.s1 && f.s1 > d.s0 && f.y0 < d.y1 && f.y1 > floorOf(d))) return null;
  return { ...o, over: true, o: o.o ?? d.o ?? 0 };
}

export function columnOn(g: Brush, s: number, o: number, y0: number, y1: number, r: number, order: 'tuscan' | 'ionic' | 'square' = 'tuscan') {
  if (order === 'square') {
    g.cube(s - r, s + r, y0, y1, o - r, o + r, 0.012, L | R);
    if (g.hi) { g.cube(s - r * 1.2, s + r * 1.2, y0, y0 + r * 1.2, o - r * 1.2, o + r * 1.2, 0.01, L | R | T); g.cube(s - r * 1.2, s + r * 1.2, y1 - r * 0.6, y1, o - r * 1.2, o + r * 1.2, 0.01, L | R | B); }
    return;
  }
  if (!g.hi) { g.lathe(s, o, [[r, y0], [r * 0.88, y1]], 6); return; }
  const p = r * 1.3, lo = y0 + r * 0.5, hi = y1 - r * 0.4;
  g.cube(s - p, s + p, y0, lo, o - p, o + p, 0.01, L | R | T);
  g.lathe(s, o, [[r * 1.15, lo], [r * 1.25, lo + r * 0.15], [r * 1.15, lo + r * 0.3], [r, lo + r * 0.45], [r * 0.99, lo + (hi - lo) * 0.35], [r * 0.86, hi - r * 0.7], [r * 0.95, hi - r * 0.62], [r * 0.88, hi - r * 0.5], [r * 1.22, hi]], 14);
  g.cube(s - p, s + p, hi, y1, o - p, o + p, 0.01, L | R | B);
  if (order === 'ionic') for (const k of [-1, 1]) g.tube([[s + k * r * 1.15, hi - r * 0.3, o - p * 0.9], [s + k * r * 1.15, hi - r * 0.3, o + p * 0.9]], r * 0.36, 8);
}

export function column(w: KitWall, s: number, out: number, y0: number, y1: number, o: PartOpts & { r?: number; order?: 'tuscan' | 'ionic' | 'square' } = {}) {
  const r = o.r ?? Math.max(0.12, (y1 - y0) / 16);
  return part(w, [s - r, s + r, y0, y1, out - r, out + r], o, (g) => { g.use(o.surf ?? defaultTrim(w)); columnOn(g, s, out, y0, y1, r, o.order); }, (g) => g.solid(s - r, s + r, y0, y1, out - r, out + r));
}

export function transom(w: KitWall, d: DoorLike, o: PartOpts & { kind?: 'rect' | 'fan'; h?: number; lights?: number; frame?: Surf; y?: number } = {}) {
  const opt = own(w, d, o);
  if (!opt || isCol(w)) return false;
  const W = d.s1 - d.s0, fan = o.kind === 'fan', h = o.h ?? (fan ? W / 2 : 0.5), y = o.y ?? d.y1 + 0.14, c = (d.s0 + d.s1) / 2, fr = o.frame ?? paint(w.raw.style.win.frame);
  const ok = w.pane(d.s0, d.s1, y, y + h, (opt.o ?? 0) + 0.03, { over: true, frame: hex(fr.c), shape: fan ? 'arched' : 'punched', room: 'hall' });
  if (!ok) return false;
  return part(w, [d.s0, d.s1, y, y + h, 0, 0.16], opt, (g) => {
    g.use(fr);
    if (fan) {
      const A = arc(d.s0, d.s1, y, h, g.close ? 12 : g.hi ? 8 : 6);
      g.use(o.surf ?? defaultTrim(w));
      for (let i = 0; i < A.length - 1; i++) g.quad([A[i][0], A[i][1], 0.05, A[i + 1][0], A[i + 1][1], 0.05, A[i + 1][0], y + h + 0.01, 0.05, A[i][0], y + h + 0.01, 0.05], 0, 0, 1);
      g.use(fr).frameOn(A, [[-0.06, 0.03], [-0.06, 0.09], [0.01, 0.09], [0.01, 0.03]], false, 1, true);
      g.box(d.s0, d.s1, y - 0.02, y + 0.06, 0, 0.16, 0.006);
      if (g.close) {
        const n = o.lights ?? 5;
        for (let i = 1; i < n; i++) { const t = (i / n) * Math.PI; g.bar([c - Math.cos(t) * W * 0.12, y + Math.sin(t) * h * 0.24, 0.05], [c - Math.cos(t) * W * 0.48, y + Math.sin(t) * h * 0.96, 0.05], 0.03); }
        g.frameOn(arc(c - W * 0.13, c + W * 0.13, y + 0.04, h * 0.26, 6), [[-0.03, 0.03], [-0.03, 0.07], [0, 0.07], [0, 0.03]]);
      }
      return;
    }
    g.box(d.s0 - 0.04, d.s1 + 0.04, y - 0.04, y + 0.05, 0, 0.18, 0.006);
    g.box(d.s0 - 0.04, d.s1 + 0.04, y + h - 0.05, y + h + 0.02, 0, 0.1, 0.006);
    for (const x of [d.s0 - 0.04, d.s1 - 0.03]) g.box(x, x + 0.07, y, y + h, 0, 0.1, 0.006, L | R);
    if (g.hi) { const n = o.lights ?? Math.max(1, Math.round(W / 0.45)); for (let i = 1; i < n; i++) g.post(d.s0 + (W * i) / n, 0.035, y + 0.05, y + h - 0.05, 0.07, 0.03); }
  });
}

export interface DoorSurroundOpts extends PartOpts {
  kind?: 'moulded' | 'pilaster' | 'column' | 'quoined' | 'arch';
  head?: PedimentKind | 'cornice' | 'none';
  width?: number; d?: number;
  above?: number;
  keepLamp?: boolean;
}
export function doorSurround(w: KitWall, d: DoorLike, o: DoorSurroundOpts = {}): number {
  const opt = own(w, d, o);
  if (!opt) return 0;
  const kind = o.kind ?? 'pilaster', heavy = kind === 'pilaster' || kind === 'column';
  const W = Math.max(0.16, o.width ?? (heavy ? 0.34 : kind === 'quoined' ? 0.4 : 0.24)), D = Math.max(0.2, o.d ?? (heavy ? 0.24 : 0.2));
  const y0 = floorOf(d), y1 = d.y1 + (o.above ?? 0), a = d.s0, b = d.s1, s = o.surf ?? defaultTrim(w);
  if (o.keepLamp !== true) hideDoorLamp(w, a - W - 0.3, b + W + 0.3, y0 + 1.5, y0 + 2.8);
  if (kind === 'arch') {
    const rise = (b - a) / 2, spring = d.y1 + 0.14;
    transom(w, d, { ...opt, kind: 'fan', y: spring, h: rise, surf: s });
    part(w, [a - W, b + W, y0, spring, 0, D], opt, (g) => {
      g.use(s);
      g.box(a - W, a, y0, spring, 0, D); g.box(b, b + W, y0, spring, 0, D);
      g.box(a, b, d.y1, spring, 0, D, 0.008, B);
    });
    arch(w, { s0: a, s1: b, y0, y1: spring + rise }, { ...opt, surf: s, ring: W, d: D, rise, inside: true, fill: w.finish });
    return spring + rise + W;
  }
  const head = o.head ?? (heavy ? 'triangular' : 'cornice');
  const frieze = head === 'none' ? 0 : heavy ? 0.28 : 0.12, top = y1 + (heavy ? 0.16 : W), e = W + 0.06, rise = (b - a + 2 * e) * (head === 'segmental' ? 0.17 : 0.22);
  if (kind === 'pilaster') for (const x of [a - W / 2, b + W / 2]) pilaster(w, x, y0, top, { ...opt, surf: s, width: W, d: D, kind: 'panelled' });
  const ok = part(w, [a - W, b + W, y0, top + frieze, 0, D], opt, (g) => {
    g.use(s);
    if (kind === 'moulded') {
      g.frameOn([[a, y0], [a, y1], [b, y1], [b, y0]], g.close ? casingSec(W, D) : [[0, 0], [0, D], [W, D], [W, 0]]);
      if (g.hi) for (const x of [a - W - 0.015, b - 0.005]) g.block(x, x + W + 0.02, y0, y0 + 0.3, 0, D * 1.15 + 0.02, 0.01, 1, L | R | T);
    } else if (kind === 'quoined') {
      const n = Math.max(4, Math.round((y1 - y0) / 0.36)), c = (y1 - y0) / n;
      for (let i = 0; i < (g.hi ? n : 1); i++) {
        const q = i % 2 ? W * 0.7 : W, lo = y0 + i * c, hi = g.hi ? lo + c - 0.015 : y1;
        g.box(a - q, a, lo, hi, 0, D, 0.015); g.box(b, b + q, lo, hi, 0, D, 0.015);
      }
      g.box(a - W, b + W, y1, top, 0, D, 0.015);
      if (g.hi) { const c0 = (a + b) / 2; g.use(s, 1.04).slab([[c0 - 0.11, y1 - 0.02], [c0 + 0.11, y1 - 0.02], [c0 + 0.16, top + 0.04], [c0 - 0.16, top + 0.04]], D, D + 0.05); g.use(s); }
    } else {
      g.box(a, b, y1, top, 0, D * 0.85, 0.008, B);
      if (kind === 'column') for (const x of [a - W / 2, b + W / 2]) { g.use(s, 0.92).box(x - W / 2, x + W / 2, y0, top, 0, 0.2, 0.008, L | R); g.use(s); columnOn(g, x, 0.2 + W * 0.42, y0, top, W * 0.4); }
    }
    if (head === 'none') return;
    const F = kind === 'column' ? 0.2 + W * 0.85 : D, y = top + frieze;
    g.use(s, 0.96).box(a - W, b + W, top, y, 0, head === 'cornice' ? F : F - 0.03, 0.01, L | R | B);
    if (head === 'cornice') {
      g.use(s).wrap(a - W, b + W, F, new Section(y).add('cyma', 0.06, 0.05).out(0.1).up(0.08).add('ogee', 0.07, 0.06).up(0.03).close(0.02));
      g.face([[a - W, y + 0.26, 0], [b + W, y + 0.26, 0], [b + W, y + 0.26, F], [a - W, y + 0.26, F]], [0, 1, 0]);
    } else pedimentOn(g, a - W - 0.16, b + W + 0.16, y, head, rise, F + 0.16, s);
  }, kind === 'column' ? (g) => { for (const x of [a - W / 2, b + W / 2]) g.solid(x - W / 2, x + W / 2, y0, top, 0, 0.2 + W * 0.8); } : undefined);
  if (!ok) return 0;
  return head === 'none' ? top : top + frieze + (head === 'cornice' ? 0.26 : 0.2 + rise);
}

export function portico(w: KitWall, d: DoorLike, o: PartOpts & { width?: number; depth?: number; h?: number; columns?: number; order?: 'tuscan' | 'ionic' | 'square'; roof?: 'pediment' | 'flat'; roofSurf?: Surf; ground?: number } = {}) {
  const opt = own(w, d, o);
  if (!opt) return false;
  const c = (d.s0 + d.s1) / 2, W = o.width ?? Math.max(3, d.s1 - d.s0 + 1.8), D = o.depth ?? 1.8, y0 = floorOf(d), y1 = y0 + (o.h ?? d.y1 - y0 + 0.6);
  const r = Math.max(0.12, (y1 - y0) / 17), n = Math.max(2, o.columns ?? (W > 5 ? 4 : 2)), a = c - W / 2, b = c + W / 2, E = Math.max(0.4, r * 3.2), rise = W * 0.2;
  const xs = Array.from({ length: n }, (_, i) => a + r + ((W - 2 * r) * i) / (n - 1)), zo = D - r * 1.2;
  const cols = xs.filter((x) => x + r < d.s0 - 0.05 || x - r > d.s1 + 0.05);
  const low = o.ground ?? d.y0;
  hideDoorLamp(w, a, b, y0 + 1.5, y0 + 2.8);
  return part(w, [a, b, y0, y1 + E, 0, D], opt, (g) => {
    const s = o.surf ?? defaultTrim(w), rs = o.roofSurf ?? w.raw.style.roof;
    g.use(MAT.concrete).box(a - 0.1, b + 0.1, Math.min(low, y0) - 0.5, y0 + 0.07, 0, D + 0.1, 0.01, L | R | T);
    g.use(s);
    for (const x of cols) { columnOn(g, x, zo, y0, y1, r, o.order); if (g.hi) g.block(x - r, x + r, y0, y1, 0, 0.08, 0.01, 0.95, L | R); }
    g.face([[a, y1, 0], [b, y1, 0], [b, y1, D], [a, y1, D]], [0, -1, 0], 0.7);
    g.wrap(a - 0.02, b + 0.02, D, new Section(y1).out(0.02).up(E * 0.18).add('chamfer', E * 0.06, 0.03).up(E * 0.46).add('cyma', E * 0.1, 0.06).out(0.12).up(E * 0.1).add('ogee', E * 0.1, 0.06).close(0));
    const t = y1 + E, l = a - 0.25, rr = b + 0.25, f = D + 0.25;
    if (o.roof === 'flat') { g.face([[a - 0.02, t, 0], [b + 0.02, t, 0], [b + 0.02, t, D], [a - 0.02, t, D]], [0, 1, 0]); return; }
    g.use(s, 0.9).poly([[a, t], [b, t], [c, t + rise]], D - 0.02, 0.85);
    g.use(s).frameOn([[l, t - 0.05], [c, t + rise + 0.12], [rr, t - 0.05]], g.close ? [[-0.2, D - 0.02], [-0.2, D + 0.05], [-0.14, f - 0.05], [-0.06, f - 0.05], [0, f], [0, D - 0.02]] : (g.hi ? [[-0.2, D - 0.02], [-0.2, f], [0, f], [0, D - 0.02]] : [[-0.2, f], [0, f]]));
    g.use(rs);
    g.q([l, t - 0.05, 0], [l, t - 0.05, D], [c, t + rise + 0.12, D], [c, t + rise + 0.12, 0], [-0.5, 1, 0]);
    g.q([rr, t - 0.05, 0], [rr, t - 0.05, D], [c, t + rise + 0.12, D], [c, t + rise + 0.12, 0], [0.5, 1, 0]);
    if (g.hi) g.use(MAT.lamp).cyl(c, D / 2, y1 - 0.04, y1, 0.15, 10);
  }, (g) => { g.solid(a - 0.1, b + 0.1, Math.min(low, y0) - 0.5, y0 + 0.01, 0, D + 0.1); for (const x of cols) g.solid(x - r, x + r, y0, y1, zo - r, zo + r); });
}

export function doorHood(w: KitWall, d: DoorLike, o: PartOpts & { kind?: 'gable' | 'shed' | 'flat'; width?: number; depth?: number; gap?: number; roofSurf?: Surf } = {}) {
  const opt = own(w, d, o);
  if (!opt) return false;
  const kind = o.kind ?? 'gable', c = (d.s0 + d.s1) / 2, W = o.width ?? d.s1 - d.s0 + 0.9, D = o.depth ?? 0.9, y = d.y1 + (o.gap ?? 0.35), a = c - W / 2, b = c + W / 2;
  hideDoorLamp(w, a - 0.3, b + 0.3, y - 0.8, y + 0.3);
  return part(w, [a, b, y, y + 0.3, 0, D], opt, (g) => {
    const s = o.surf ?? defaultTrim(w), rs = o.roofSurf ?? w.raw.style.roof;
    g.use(s);
    if (g.lod < 2) for (const x of [a + 0.15, b - 0.15]) corbel(g, x, y - 0.6, y, D * 0.8, 0.1);
    if (kind === 'shed') {
      const k = D * 0.4;
      g.cheek([[0, y + k], [D, y], [D, y + 0.12], [0, y + k + 0.12]], a, b);
      if (g.lod < 2) for (const x of [a + 0.15, b - 0.15]) g.cheek([[0, y], [D * 0.8, y], [D * 0.8, y + k * 0.2], [0, y + k]], x - 0.045, x + 0.045);
      g.use(rs).q([a - 0.03, y + k + 0.14, 0], [b + 0.03, y + k + 0.14, 0], [b + 0.03, y + 0.13, D + 0.04], [a - 0.03, y + 0.13, D + 0.04], [0, 1, 0.4]);
      return;
    }
    g.box(a, b, y, y + 0.16, 0, D, 0.012);
    if (kind === 'flat') { g.use(s).wrap(a, b, D, new Section(y + 0.1).out(0.06).up(0.08).add('chamfer', 0.03, -0.02).close(0)); return; }
    const rise = W * 0.28, t = y + 0.16;
    g.use(s, 0.92).poly([[a, t], [b, t], [c, t + rise]], D - 0.06, 0.85);
    g.use(s).frameOn([[a - 0.08, t - 0.04], [c, t + rise + 0.06], [b + 0.08, t - 0.04]], [[-0.14, D - 0.06], [-0.14, D + 0.06], [0, D + 0.06], [0, D - 0.06]]);
    g.use(rs);
    g.q([a - 0.08, t - 0.04, 0], [a - 0.08, t - 0.04, D], [c, t + rise + 0.06, D], [c, t + rise + 0.06, 0], [-0.5, 1, 0]);
    g.q([b + 0.08, t - 0.04, 0], [b + 0.08, t - 0.04, D], [c, t + rise + 0.06, D], [c, t + rise + 0.06, 0], [0.5, 1, 0]);
  });
}

export function canopy(w: KitWall, s0: number, s1: number, y: number, o: Omit<PartOpts, 'under'> & { kind?: 'metal' | 'glass' | 'slat'; depth?: number; thick?: number; rods?: boolean; lights?: boolean; under?: Surf | boolean } = {}) {
  const under = typeof o.under === 'object' ? o.under : undefined;
  const kind = o.kind ?? 'metal', D = o.depth ?? 1.5, t = o.thick ?? (kind === 'glass' ? 0.08 : 0.18);
  return part(w, [s0, s1, y, y + t, 0, D], { ...o, under: undefined }, (g) => {
    const s = o.surf ?? MAT.iron;
    g.use(s);
    if (kind === 'metal' || !g.hi) {
      g.use(kind === 'glass' && !g.hi ? MAT.glass : s).block(s0, s1, y, y + t, 0, D, g.hi ? 0.012 : 0, 1, L | R | T);
      g.use(under ?? (kind === 'glass' ? MAT.glass : dim(s, 1.6))).face([[s0, y, 0], [s1, y, 0], [s1, y, D], [s0, y, D]], [0, -1, 0], 0.8);
      if (g.hi) g.use(s, 1.25).block(s0 - 0.01, s1 + 0.01, y + t - 0.035, y + t + 0.01, 0, D + 0.01, 0.005);
    } else {
      g.cube(s0, s1, y, y + t, D - 0.08, D, 0.006); g.box(s0, s1, y, y + t, 0, 0.08, 0.006);
      g.cube(s0, s0 + 0.08, y, y + t, 0.08, D - 0.08, 0.006); g.cube(s1 - 0.08, s1, y, y + t, 0.08, D - 0.08, 0.006);
      if (kind === 'glass') {
        const n = Math.max(1, Math.round((s1 - s0) / 1.2));
        for (let i = 1; i < n; i++) { const x = s0 + ((s1 - s0) * i) / n; g.cube(x - 0.025, x + 0.025, y, y + t, 0.08, D - 0.08, 0); }
        g.use(under ?? MAT.glass);
        const P: P3[] = [[s0 + 0.08, y + t / 2, 0.08], [s1 - 0.08, y + t / 2, 0.08], [s1 - 0.08, y + t / 2, D - 0.08], [s0 + 0.08, y + t / 2, D - 0.08]];
        g.face(P, [0, 1, 0]); g.face(P, [0, -1, 0], 0.85);
      } else {
        const n = Math.max(3, Math.round((D - 0.16) / 0.16));
        g.use(under ?? MAT.wood);
        for (let i = 0; i < n; i++) { const p = 0.12 + (i * (D - 0.24)) / n; g.cube(s0 + 0.08, s1 - 0.08, y + 0.03, y + t - 0.03, p, p + 0.09, 0, B | T); }
      }
    }
    if ((o.rods ?? true) && g.lod < 2) {
      const n = Math.max(2, Math.round((s1 - s0) / 3) + 1), up = Math.min(1.4, D * 0.75);
      g.use(s);
      for (let i = 0; i < n; i++) {
        const x = s0 + 0.25 + ((s1 - s0 - 0.5) * i) / (n - 1), A: P3 = [x, y + t + up, 0.03], Z: P3 = [x, y + t, D - 0.12];
        if (!g.close) { g.bar(A, Z, 0.03); continue; }
        g.tube([A, Z], 0.014, 6, false);
        const M = (k: number): P3 => [x, A[1] + (Z[1] - A[1]) * k, A[2] + (Z[2] - A[2]) * k];
        g.tube([M(0.42), M(0.56)], 0.026, 6);
        g.block(x - 0.07, x + 0.07, A[1] - 0.1, A[1] + 0.1, 0, 0.03, 0.006);
        g.block(x - 0.02, x + 0.02, Z[1], Z[1] + 0.06, Z[2] - 0.05, Z[2] + 0.05, 0);
      }
    }
    if ((o.lights ?? kind === 'metal') && g.hi) {
      const n = Math.max(1, Math.round((s1 - s0) / 1.5));
      g.use(MAT.lamp);
      for (let i = 0; i < n; i++) g.lathe(s0 + ((s1 - s0) * (i + 0.5)) / n, D * 0.55, [[0, y - 0.015], [0.09, y - 0.015], [0.09, y]], 8);
    }
  });
}

export interface StepsOpts extends PartOpts {
  landing?: number;
  tread?: number;
  rails?: 'both' | 'left' | 'right' | 'none';
  railSurf?: Surf;
  cheeks?: boolean;
}
export function steps(w: KitWall, s0: number, s1: number, top: number, ground: number, o: StepsOpts = {}): number {
  const rise = top - ground;
  if (rise < 0.08) return 0;
  const n = Math.ceil(rise / 0.17 - 1e-6), r = rise / n, t = o.tread ?? 0.32, land = o.landing ?? 1, end = land + n * t, foot = ground - 0.4, ck = o.cheeks ? 0.25 : 0;
  const ok = part(w, [s0, s1, ground, top, 0, end], { over: true, ...o }, (g) => {
    const s = o.surf ?? MAT.concrete;
    g.use(s);
    if (!g.hi && n <= 2) for (let i = 0; i < n; i++) g.block(s0, s1, foot, top - i * r, i ? land + (i - 1) * t : 0, land + i * t, 0, 1, L | R | T);
    else if (!g.hi) {
      g.cheek([[0, foot], [end - t, foot], [end - t, ground + r / 2 + 0.02], [land, top], [0, top]], s0, s1);
    } else for (let i = 0; i < n; i++) {
      const y = top - i * r, p = i ? land + (i - 1) * t : 0, q = land + i * t;
      g.use(s, 0.93).block(s0, s1, foot, y - 0.04, p, q, 0, 0.95, L | R, 0.85);
      g.use(s).block(s0 - 0.015, s1 + 0.015, y - 0.04, y, p, q + 0.025, 0.01, 1, ALL, 0.95);
    }
    if (ck) { g.use(s, 0.95); for (const x of [s0 - ck, s1]) g.cheek([[0, foot], [end, foot], [end, ground + 0.35], [land, top + 0.25], [0, top + 0.25]], x, x + ck); }
    const rails = o.rails ?? (n >= 2 ? 'both' : 'none');
    if (rails === 'none' || g.lod > 1) return;
    g.use(o.railSurf ?? MAT.iron);
    for (const [side, x] of [['left', s0 + 0.08], ['right', s1 - 0.08]] as const) {
      if (rails !== 'both' && rails !== side) continue;
      const H = 0.92, z1 = land + (n - 0.5) * t, yb = top - (n - 1) * r;
      const path: P3[] = [[x, top + H, 0.05], [x, top + H, land], [x, yb + H, z1], [x, yb + H, z1 + 0.15]];
      if (!g.hi) { g.bar(path[0], path[1], 0.05); g.bar(path[1], path[2], 0.05); continue; }
      g.tube(path, 0.022, 6);
      g.tube([[x, top + 0.1, 0.1], [x, top + 0.1, land], [x, yb + 0.12, z1]], 0.012, 4, false);
      for (const [z, y] of [[0.1, top], [land, top], [z1, yb]]) g.bar([x, y, z], [x, y + H, z], 0.04);
      const m = Math.max(1, Math.floor((z1 - 0.1) / 0.13));
      for (let i = 1; i < m; i++) {
        const z = 0.1 + ((z1 - 0.1) * i) / m, k = Math.max(0, (z - land) / (z1 - land)), y = top + (yb - top) * k;
        if (g.close) g.bar([x, y + 0.11, z], [x, y + H, z], 0.016); else if (i % 2 === 0) g.strip(x, y + 0.11, y + H, z, 0.03, 1, 0);
      }
    }
  }, (g) => {
    g.ramp(s0, s1, top, top, 0, land); g.ramp(s0, s1, top, ground, land, end);
    for (const [x, k] of [[s0 - ck, -1], [s1 + ck, 1]]) g.face([[x, foot, 0], [x, foot, end], [x, ground, end], [x, top, land], [x, top, 0]], [k, 0, 0]);
  });
  return ok ? end : 0;
}

export function stoop(w: KitWall, d: KitDoor, o: StepsOpts & { width?: number; ground?: number } = {}): number {
  const raw = w.kit.model.doors?.find((q) => q.wall === w.raw && Math.abs(q.s - d.s) < 0.01);
  const ground = o.ground ?? (raw ? raw.ground - w.kit.model.base : d.y0), rise = d.floor - ground;
  if (rise < 0.08) return 0;
  const broad = raw?.kind === 'surround' || raw?.kind === 'arch', W = Math.max(o.width ?? d.s1 - d.s0 + 1.2, d.s1 - d.s0 + (broad ? 2.1 : 1.3));
  const land = Math.max(1.25, o.landing ?? 0, raw?.kind === 'porch' || raw?.kind === 'portico' ? raw.depth + 0.25 : 0);
  const a = d.s - W / 2, b = d.s + W / 2;
  hideDoorLamp(w, a, b, ground, d.floor + 1, land + (rise / 0.17) * 0.32 + 0.3);
  return steps(w, a, b, d.floor + 0.02, ground + 0.02, { ...o, landing: land + 0.02, tread: 0.32, o: o.o ?? d.o });
}

export function mailbox(w: KitWall, s: number, y: number, o: PartOpts & { cols?: number; rows?: number } = {}) {
  if (!isClose(w)) return false;
  const cols = o.cols ?? 1, rows = o.rows ?? 1, one = cols * rows === 1, cw = one ? 0.28 : 0.26, ch = one ? 0.36 : 0.16, W = cols * cw, H = rows * ch, a = s - W / 2, y0 = y - H / 2, D = one ? 0.12 : 0.16;
  return part(w, [a, a + W, y0, y0 + H, 0, D], o, (g) => {
    const sf = o.surf ?? (one ? MAT.iron : MAT.steel);
    g.use(sf).block(a, a + W, y0, y0 + H, 0, D, 0.01);
    if (one) {
      g.use(sf, 1.15).cheek([[0, y0 + H], [D + 0.03, y0 + H], [D + 0.03, y0 + H + 0.02], [0, y0 + H + 0.08]], a - 0.015, a + W + 0.015);
      g.use(MAT.dark).front(a + 0.05, a + W - 0.05, y0 + H - 0.1, y0 + H - 0.075, D + 0.003);
      g.use(MAT.brass).block(s - 0.02, s + 0.02, y0 + 0.08, y0 + 0.11, D, D + 0.015, 0);
      return;
    }
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const x = a + i * cw, v = y0 + j * ch;
      g.use(sf, 1.08).block(x + 0.012, x + cw - 0.012, v + 0.012, v + ch - 0.012, D, D + 0.008, 0);
      g.use(MAT.white).front(x + 0.04, x + 0.13, v + ch - 0.06, v + ch - 0.035, D + 0.011);
      g.use(MAT.dark).front(x + cw - 0.06, x + cw - 0.04, v + 0.06, v + 0.08, D + 0.011);
    }
  });
}

export function intercom(w: KitWall, s: number, y: number, o: PartOpts & { buttons?: number } = {}) {
  if (!isClose(w)) return false;
  const n = o.buttons ?? 6, H = 0.2 + Math.ceil(n / 2) * 0.045, W = 0.18, a = s - W / 2, y0 = y - H / 2, D = 0.04;
  return part(w, [a, a + W, y0, y0 + H, 0, D], o, (g) => {
    g.use(o.surf ?? MAT.steel).block(a, a + W, y0, y0 + H, 0, D, 0.006);
    g.use(MAT.dark);
    for (let i = 0; i < 5; i++) g.front(a + 0.04, a + W - 0.04, y0 + H - 0.04 - i * 0.018, y0 + H - 0.032 - i * 0.018, D + 0.002);
    g.use(MAT.brass);
    for (let i = 0; i < n; i++) { const x = s + (i % 2 ? 0.04 : -0.04), v = y0 + 0.05 + Math.floor(i / 2) * 0.045; g.block(x - 0.012, x + 0.012, v - 0.012, v + 0.012, D, D + 0.01, 0); }
  });
}

export function houseNumber(w: KitWall, text: string, s: number, y: number, o: PartOpts & { h?: number; color?: string; plaque?: boolean } = {}) {
  if (levelOf(w) > 0 || isCol(w)) return false;
  const h = o.h ?? 0.16, W = Math.max(h * 1.4, text.length * h * 0.68 + h * 0.5), off = o.o ?? 0, plaque = o.plaque ?? true, bg = o.surf ?? (plaque ? MAT.dark : w.finish);
  const D = plaque ? 0.025 : 0;
  if (plaque && !part(w, [s - W / 2, s + W / 2, y - h * 0.7, y + h * 0.7, 0, D], o, (g) => g.use(bg).block(s - W / 2 - 0.02, s + W / 2 + 0.02, y - h * 0.7, y + h * 0.7, 0, D, 0.006))) return false;
  return w.sign(text, s, y, W, h * 1.25, { o: off + D + 0.008, fg: o.color ?? (plaque ? '#e8d9a8' : '#1e1e1e'), bg: hex(bg.c), serif: true, over: o.over });
}
