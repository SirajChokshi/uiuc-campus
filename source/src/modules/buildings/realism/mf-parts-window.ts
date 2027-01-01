import { SURF } from '../mesh.ts';
import { parseColor } from '../style.ts';
import type { KitWall, KitWindow, Rect, Surf } from './mf-site-kit.ts';
import { B, L, MAT, R, Section, T, dim, hash, isCol, keyOf, levelOf, paint, part, stamped, type Brush, type P2, type PartOpts, type Profile } from './mf-parts-core.ts';
import { corbel, defaultTrim } from './mf-parts-mould.ts';

export type Opening = Rect & { o?: number };
type Bounds = [number, number, number, number, number, number];
type Made = [Bounds, (g: Brush) => void];
type Shape = (w: KitWall, r: Opening, o: PartOpts, vary: number) => Made;

function onOpening(name: string, w: KitWall, r: Opening, o: PartOpts, shape: Shape, vary = 0): boolean {
  if (isCol(w)) return false;
  const W = r.s1 - r.s0, H = r.y1 - r.y0, [b, draw] = shape(w, { s0: 0, s1: W, y0: 0, y1: H }, o, vary);
  const opt = r.o && o.o === undefined ? { ...o, o: r.o } : o;
  const key = keyOf(name, o, W, H, w.trim, w.finish, vary);
  return stamped(w, key, r.s0, r.y0, [b[0] + r.s0, b[1] + r.s0, b[2] + r.y0, b[3] + r.y0, b[4], b[5]], opt, draw);
}

export function eachWindow(walls: KitWall | KitWall[], fn: (w: KitWall, win: KitWindow, i: number) => unknown, keep?: (win: KitWindow, w: KitWall) => boolean) {
  let n = 0;
  for (const w of Array.isArray(walls) ? walls : [walls]) {
    let i = 0;
    for (const win of w.windows) if (!keep || keep(win, w)) { if (fn(w, win, i) !== false) n++; i++; }
  }
  return n;
}

export function sill(w: KitWall, r: Opening, o: PartOpts & { kind?: 'stone' | 'brick' | 'metal'; h?: number; d?: number; ext?: number; apron?: boolean } = {}) {
  return onOpening('sill', w, r, o, sillShape as Shape);
}
const sillShape = (w: KitWall, r: Opening, o: PartOpts & { kind?: 'stone' | 'brick' | 'metal'; h?: number; d?: number; ext?: number; apron?: boolean }): Made => {
  const kind = o.kind ?? 'stone', h = o.h ?? (kind === 'metal' ? 0.05 : kind === 'brick' ? 0.11 : 0.12), d = o.d ?? (kind === 'metal' ? 0.06 : 0.1), e = o.ext ?? (kind === 'stone' ? 0.08 : 0.02);
  const a = r.s0 - e, b = r.s1 + e, y = r.y0;
  return [[a, b, y - h, y, 0, d], (g) => {
    if (g.lod > 1) return;
    g.use(o.surf ?? (kind === 'brick' ? w.finish : kind === 'metal' ? MAT.steel : defaultTrim(w)));
    if (!g.hi) { g.block(a, b, y - h, y, 0, d, 0, 1, B | T); return; }
    const sec: Profile = kind === 'metal' ? [[0, y - h], [d, y - h - 0.01], [d, y - 0.02], [0, y]]
      : kind === 'brick' ? [[0, y - h], [d, y - h], [d, y - 0.04], [0, y]]
      : !g.close ? [[0, y - h], [d, y - h], [d, y - h * 0.25], [0, y]]
      : [[0, y - h], [d * 0.55, y - h], [d * 0.55, y - h + 0.015], [d * 0.7, y - h + 0.015], [d * 0.7, y - h], [d, y - h], [d, y - h * 0.3], [d - 0.012, y - h * 0.2], [0, y]];
    g.run2(a, b, sec, false);
    if (o.apron) {
      g.block(r.s0, r.s1, y - h - 0.14, y - h, 0, 0.035, 0.01, 0.95, L | R | B);
      for (const x of [r.s0 + 0.1, r.s1 - 0.1]) corbel(g, x, y - h - 0.2, y - h, d * 0.8, 0.1);
    }
  }];
};

function key(g: Brush, s: number, y0: number, y1: number, w: number, d: number) {
  const P: P2[] = [[s - w * 0.36, y0], [s + w * 0.36, y0], [s + w / 2, y1], [s - w / 2, y1]];
  g.slab(P, 0, d);
  if (g.close) g.block(s - w * 0.56, s + w * 0.56, y1 - 0.04, y1 + 0.01, 0, d + 0.02, 0.008);
}
export function keystone(w: KitWall, s: number, y0: number, y1: number, o: PartOpts & { width?: number; d?: number } = {}) {
  const W = o.width ?? (y1 - y0) * 0.75, d = o.d ?? 0.09;
  return part(w, [s - W / 2, s + W / 2, y0, y1, 0, d], o, (g) => { if (g.lod > 1) return; g.use(o.surf ?? defaultTrim(w)); key(g, s, y0, y1, W, d); });
}

export function lintel(w: KitWall, r: Opening, o: PartOpts & { kind?: 'stone' | 'jack' | 'soldier' | 'steel'; h?: number; d?: number; ext?: number; keystone?: boolean } = {}) {
  return onOpening('lintel', w, r, o, lintelShape as Shape);
}
const lintelShape = (w: KitWall, r: Opening, o: PartOpts & { kind?: 'stone' | 'jack' | 'soldier' | 'steel'; h?: number; d?: number; ext?: number; keystone?: boolean }): Made => {
  const kind = o.kind ?? 'stone', h = o.h ?? (kind === 'steel' ? 0.1 : kind === 'jack' ? 0.3 : 0.22), d = o.d ?? (kind === 'soldier' ? 0.025 : kind === 'steel' ? 0.03 : 0.05);
  const e = o.ext ?? (kind === 'soldier' ? 0.05 : 0.12), a = r.s0 - e, b = r.s1 + e, y = r.y1, c = (a + b) / 2;
  return [[a, b, y, y + h, 0, d], (g) => {
    if (g.lod > 1) return;
    const s = o.surf ?? (kind === 'soldier' ? w.finish : kind === 'steel' ? MAT.iron : defaultTrim(w));
    g.use(s);
    if (!g.hi) { g.front(a, b, y, y + h, d); return; }
    if (kind === 'jack') {
      const n = Math.max(5, Math.round((b - a) / 0.2) | 1), flare = h * 0.6;
      if (!g.close) { g.slab([[a, y], [b, y], [b + flare, y + h], [a - flare, y + h]], 0, d); key(g, c, y - 0.02, y + h + 0.03, (b - a) / n + 0.04, d + 0.03); return; }
      g.use(s, 0.6).poly([[a, y], [b, y], [b + flare, y + h], [a - flare, y + h]], d * 0.5);
      for (let i = 0; i < n; i++) {
        const t0 = i / n, t1 = (i + 1) / n, X = (t: number, k: number) => a - k + (b - a + 2 * k) * t, mid = i === (n - 1) / 2;
        g.use(s, 0.94 + hash(i, a) * 0.1).slab([[X(t0, 0) + 0.006, y - (mid ? 0.02 : 0)], [X(t1, 0) - 0.006, y - (mid ? 0.02 : 0)], [X(t1, flare) - 0.006, y + h + (mid ? 0.03 : 0)], [X(t0, flare) + 0.006, y + h + (mid ? 0.03 : 0)]], 0, mid ? d + 0.03 : d);
      }
      return;
    }
    if (kind === 'soldier') {
      if (!g.close) { g.use(s, 0.92).block(a, b, y, y + h, 0, d, 0); return; }
      g.use(s, 0.85).block(a, b, y, y + h, 0, d * 0.7, 0);
      const n = Math.max(3, Math.round((b - a) / 0.1)), p = (b - a) / n;
      for (let i = 0; i < n; i++) g.use(s, 0.9 + hash(i, a + y) * 0.18).block(a + i * p + 0.004, a + (i + 1) * p - 0.004, y + 0.004, y + h - 0.004, d * 0.7, d, 0, 1, L | R);
      return;
    }
    if (kind === 'steel') { g.block(a, b, y, y + h, 0, d, 0.004); return; }
    g.block(a, b, y, y + h, 0, d, 0.012);
    if (o.keystone) { g.use(s, 1.03); key(g, c, y - 0.03, y + h + 0.05, h * 0.8, d + 0.04); }
  }];
};

export const casingSec = (W: number, d: number): Profile => [[0, 0], [0, d * 0.55], [W * 0.12, d * 0.65], [W * 0.45, d * 0.7], [W * 0.5, d * 0.85], [W * 0.75, d * 0.9], [W * 0.85, d * 1.15], [W, d * 1.15], [W, 0]];

export function casing(w: KitWall, r: Opening, o: PartOpts & { width?: number; d?: number; closed?: boolean } = {}) {
  return onOpening('casing', w, r, o, casingShape as Shape);
}
const casingShape = (w: KitWall, r: Opening, o: PartOpts & { width?: number; d?: number; closed?: boolean }): Made => {
  const W = o.width ?? 0.14, d = o.d ?? 0.05;
  return [[r.s0, r.s1, r.y0, r.y1, 0, d], (g) => {
    if (g.lod > 1) return;
    g.use(o.surf ?? defaultTrim(w));
    const P: P2[] = [[r.s0, r.y0], [r.s0, r.y1], [r.s1, r.y1], [r.s1, r.y0]];
    g.frameOn(P, g.close ? casingSec(W, d) : g.hi ? [[0, 0], [0, d * 0.7], [W, d], [W, 0]] : [[0, d], [W, d]], !!o.closed);
  }];
};

export function hood(w: KitWall, r: Opening, o: PartOpts & { kind?: 'console' | 'label' | 'plain'; d?: number; gap?: number; ext?: number } = {}) {
  return onOpening('hood', w, r, o, hoodShape as Shape);
}
const hoodShape = (w: KitWall, r: Opening, o: PartOpts & { kind?: 'console' | 'label' | 'plain'; d?: number; gap?: number; ext?: number }): Made => {
  const kind = o.kind ?? 'console', d = o.d ?? (kind === 'label' ? 0.08 : 0.2), e = o.ext ?? 0.18, y = r.y1 + (o.gap ?? (kind === 'label' ? 0.06 : 0.22)), a = r.s0 - e, b = r.s1 + e;
  return [[a, b, r.y1, y + 0.16, 0, d], (g) => {
    if (g.lod > 1) return;
    g.use(o.surf ?? defaultTrim(w));
    if (kind === 'label') {
      g.frameOn([[a + 0.1, y - 0.3], [a + 0.1, y - 0.08], [b - 0.1, y - 0.08], [b - 0.1, y - 0.3]], [[0, 0], [0, d], [0.04, d], [0.1, d * 0.4], [0.1, 0]]);
      return;
    }
    if (y - r.y1 > 0.05 && g.hi) g.block(a + 0.04, b - 0.04, r.y1, y, 0, 0.04, 0.008, 0.92, L | R | B);
    g.run2(a, b, new Section(y).out(0.05).add('cyma', 0.05, 0.04).out(d - 0.13).up(0.07).add('ogee', 0.05, 0.04).up(0.02).close(0.02));
    if (kind === 'console' && g.hi) for (const x of [a + 0.08, b - 0.08]) corbel(g, x, y - 0.32, y + 0.05, d * 0.85, 0.1, 0.03);
  }];
};

export function arc(a: number, b: number, y: number, rise: number, n: number): P2[] {
  const hw = (b - a) / 2, c = a + hw, R0 = (hw * hw + rise * rise) / (2 * rise), cy = y + rise - R0, half = Math.asin(Math.min(1, hw / R0)), out: P2[] = [];
  for (let i = 0; i <= n; i++) { const t = -half + (2 * half * i) / n; out.push([c + Math.sin(t) * R0, cy + Math.cos(t) * R0]); }
  return out;
}

export type PedimentKind = 'triangular' | 'segmental' | 'broken';
export function pedimentOn(g: Brush, a: number, b: number, y: number, kind: PedimentKind, rise: number, d: number, s: Surf) {
  const c = (a + b) / 2, t = Math.min(0.22, Math.max(0.1, (b - a) * 0.07)), k = t / 0.14;
  const back = Math.max(0.05, d - 0.13 * k), P = d - back;
  g.use(s).wrap(a + P, b - P, back, new Section(y).add('cyma', 0.04 * k, P * 0.25).out(P * 0.45).up(0.05 * k).add('ogee', 0.05 * k, P * 0.3).close(0));
  g.face([[a + P, y, 0], [b - P, y, 0], [b - P, y, back], [a + P, y, back]], [0, -1, 0], 0.7);
  const y0 = y + t;
  const line: P2[] = kind === 'segmental' ? arc(a, b, y0, rise, g.close ? 10 : g.hi ? 6 : 4) : [[a, y0], [c, y0 + rise], [b, y0]];
  g.use(s, 0.9).poly(line, back, 0.85);
  const rake: Profile = g.close ? [[-t, back], [-t, back + P * 0.25], [-t * 0.75, d - P * 0.3], [-t * 0.4, d - P * 0.3], [-t * 0.1, d], [0, d], [0, 0]] : g.hi ? [[-t, back], [-t, d], [0, d], [0, 0]] : [[-t, d], [0, d], [0, 0]];
  g.use(s);
  if (kind === 'broken') {
    const f = 0.72, L0: P2 = [a + (c - a) * f, y0 + rise * f], R0: P2 = [b - (b - c) * f, y0 + rise * f];
    g.frameOn([[a, y0], L0], rake); g.frameOn([R0, [b, y0]], rake);
    if (g.close) { const u = t * 0.9; g.block(c - u * 0.7, c + u * 0.7, y0, y0 + u, back, back + u, 0.01); g.lathe(c, back + u * 0.6, [[0, y0 + u], [u * 0.4, y0 + u], [u * 0.25, y0 + u * 1.3], [u * 0.6, y0 + u * 1.9], [u * 0.5, y0 + u * 2.5], [u * 0.2, y0 + u * 2.9], [0, y0 + u * 3.4]], 10); }
  } else g.frameOn(line, rake, false, 1, kind === 'segmental');
}

export function pediment(w: KitWall, r: Opening, o: PartOpts & { kind?: PedimentKind; rise?: number; d?: number; gap?: number; ext?: number } = {}) {
  return onOpening('pediment', w, r, o, pedimentShape as Shape);
}
const pedimentShape = (w: KitWall, r: Opening, o: PartOpts & { kind?: PedimentKind; rise?: number; d?: number; gap?: number; ext?: number }): Made => {
  const e = o.ext ?? 0.2, a = r.s0 - e, b = r.s1 + e, y = r.y1 + (o.gap ?? 0.2), kind = o.kind ?? 'triangular', rise = o.rise ?? (b - a) * (kind === 'segmental' ? 0.18 : 0.24), d = o.d ?? 0.2;
  return [[a, b, r.y1, y + rise, 0, d], (g) => {
    const s = o.surf ?? defaultTrim(w);
    if (y - r.y1 > 0.03) g.use(s, 0.95).box(a + 0.06, b - 0.06, r.y1, y, 0, d * 0.35, 0.008, L | R | B);
    pedimentOn(g, a, b, y, kind, rise, d, s);
  }];
};

export function arch(w: KitWall, r: Opening, o: PartOpts & { kind?: 'stone' | 'brick'; rise?: number; ring?: number; d?: number; inside?: boolean; fill?: Surf; keystone?: boolean } = {}) {
  return onOpening('arch', w, r, o, archShape as Shape);
}
const archShape = (w: KitWall, r: Opening, o: PartOpts & { kind?: 'stone' | 'brick'; rise?: number; ring?: number; d?: number; inside?: boolean; fill?: Surf; keystone?: boolean }): Made => {
  const kind = o.kind ?? 'stone', W = r.s1 - r.s0, rise = Math.min(W / 2, o.rise ?? W / 2), ring = o.ring ?? (kind === 'brick' ? 0.23 : Math.max(0.2, W * 0.18)), d = o.d ?? (kind === 'brick' ? 0.03 : 0.06);
  const spring = o.inside ? r.y1 - rise : r.y1, c = (r.s0 + r.s1) / 2, hw = W / 2, R0 = (hw * hw + rise * rise) / (2 * rise), cy = spring + rise - R0, half = Math.asin(Math.min(1, hw / R0));
  const P = (t: number, rr: number): P2 => [c + Math.sin(t) * rr, cy + Math.cos(t) * rr];
  return [[r.s0 - ring, r.s1 + ring, o.inside ? r.y1 : spring, spring + rise + ring, 0, d], (g) => {
    if (g.lod > 1) return;
    const s = o.surf ?? (kind === 'brick' ? w.finish : defaultTrim(w)), n = g.hi ? Math.max(7, Math.round((2 * half * R0) / (kind === 'brick' ? 0.09 : 0.28)) | 1) : 5;
    const inner: P2[] = [], outer: P2[] = [];
    const m = g.close ? 12 : g.hi ? 8 : 5;
    for (let i = 0; i <= m; i++) { const t = -half + (2 * half * i) / m; inner.push(P(t, R0)); outer.push(P(t, R0 + ring)); }
    g.use(o.fill ?? (o.inside ? w.finish : dim(w.finish, 0.85)));
    if (o.inside) for (let i = 0; i < m; i++) { const p = inner[i], q = inner[i + 1]; g.quad([p[0], p[1], 0.02, q[0], q[1], 0.02, q[0], r.y1 + 0.01, 0.02, p[0], r.y1 + 0.01, 0.02], 0, 0, 1); }
    else g.poly(inner, 0.012, 0.8);
    g.use(s, g.close ? 0.62 : 1);
    const z = g.close ? d * 0.5 : d;
    for (let i = 0; i < m; i++) g.quad([inner[i][0], inner[i][1], z, outer[i][0], outer[i][1], z, outer[i + 1][0], outer[i + 1][1], z, inner[i + 1][0], inner[i + 1][1], z], 0, 0, 1);
    if (!g.hi) return;
    if (!g.close) {
      g.loop(inner, d, inner, 0, false, 0.9, 0.7, false); g.loop(outer, d, outer, 0, true, 0.95, 0.7, false);
      if (o.keystone ?? kind === 'stone') { g.use(kind === 'brick' ? defaultTrim(w) : s, 1.03); key(g, c, spring + rise - 0.03, spring + rise + ring + 0.06, Math.max(0.2, ring), d + 0.04); }
      return;
    }
    const gap = 0.006 / R0;
    for (let i = 0; i < n; i++) {
      const t0 = -half + (2 * half * i) / n + gap, t1 = -half + (2 * half * (i + 1)) / n - gap;
      g.use(s, (kind === 'brick' ? 0.86 : 0.95) + hash(i, c) * (kind === 'brick' ? 0.24 : 0.08));
      g.slab([P(t0, R0), P(t0, R0 + ring), P(t1, R0 + ring), P(t1, R0)], d * 0.5, d);
    }
    if (o.keystone ?? kind === 'stone') { g.use(kind === 'brick' ? defaultTrim(w) : s, 1.03); key(g, c, spring + rise - 0.03, spring + rise + ring + 0.06, Math.max(0.2, ring), d + 0.04); }
    if (kind === 'stone') { g.use(s); for (const [x0, x1] of [[r.s0 - ring - 0.04, r.s0 + 0.03], [r.s1 - 0.03, r.s1 + ring + 0.04]]) g.block(x0, x1, spring - 0.1, spring, 0, d + 0.03, 0.01); }
  }];
};

export function shutters(w: KitWall, r: Opening, o: PartOpts & { kind?: 'louvred' | 'panel' | 'board'; width?: number } = {}) {
  return onOpening('shutters', w, r, o.surf ? o : { ...o, surf: paint(parseColor(w.kit.model.b.facade?.shutterColor) ?? 0x2f3d33) }, shuttersShape as Shape);
}
const shuttersShape = (w: KitWall, r: Opening, o: PartOpts & { kind?: 'louvred' | 'panel' | 'board'; width?: number }): Made => {
  const kind = o.kind ?? 'louvred', W = o.width ?? Math.min(0.6, (r.s1 - r.s0) / 2), H = r.y1 - r.y0, d = 0.045;
  return [[r.s0 - W, r.s1 + W, r.y0, r.y1, 0, d], (g) => {
    if (g.lod > 1) return;
    const s = o.surf!;
    for (const a of [r.s0 - W - 0.02, r.s1 + 0.02]) {
      const b = a + W, y0 = r.y0, y1 = r.y1, f = 0.06;
      if (!g.hi) { g.use(s).front(a, b, y0, y1, d); continue; }
      if (!g.close) { g.use(s, 0.92).block(a, b, y0, y1, 0, d, 0); g.use(s, 0.75).front(a + f, b - f, y0 + f * 1.5, y1 - f * 1.2, d + 0.004); continue; }
      g.use(s, 0.7).block(a, b, y0, y1, 0.01, d * 0.5, 0, 0.85);
      g.use(s);
      if (kind === 'board') {
        const n = 3;
        for (let i = 0; i < n; i++) g.use(s, 0.95 + hash(i, a) * 0.1).block(a + (i * W) / n + 0.004, a + ((i + 1) * W) / n - 0.004, y0, y1, d * 0.5, d, 0);
        g.use(s, 0.92);
        for (const y of [y0 + H * 0.18, y1 - H * 0.18]) g.block(a + 0.03, b - 0.03, y - 0.05, y + 0.05, d, d + 0.02, 0.005);
        g.bar([a + 0.08, y0 + H * 0.18 + 0.05, d + 0.01], [b - 0.08, y1 - H * 0.18 - 0.05, d + 0.01], 0.02, 0.09);
        continue;
      }
      g.block(a, a + f, y0, y1, d * 0.5, d, 0); g.block(b - f, b, y0, y1, d * 0.5, d, 0);
      const mid = y0 + H * 0.5;
      for (const [p, q] of [[y0, y0 + f * 1.5], [mid - f * 0.6, mid + f * 0.6], [y1 - f * 1.2, y1]]) g.block(a + f, b - f, p, q, d * 0.5, d, 0, 1, B | T);
      for (const [p, q] of [[y0 + f * 1.5, mid - f * 0.6], [mid + f * 0.6, y1 - f * 1.2]]) {
        if (kind === 'panel') { g.block(a + f + 0.04, b - f - 0.04, p + 0.04, q - 0.04, d * 0.5, d, 0.02); continue; }
        const n = Math.max(2, Math.round((q - p) / 0.06)), st = (q - p) / n;
        for (let i = 0; i < n; i++) g.quad([a + f, p + i * st, d, b - f, p + i * st, d, b - f, p + (i + 1) * st, d * 0.55, a + f, p + (i + 1) * st, d * 0.55], 0, 1, 1, 1, 0.6);
      }
    }
  }];
};

const BLOOMS = [0xc23b4a, 0xe8c547, 0xe9e4dc, 0xd9679a, 0x8a5bb5];
export function flowerBox(w: KitWall, r: Opening, o: PartOpts & { d?: number; bloom?: number } = {}) {
  return onOpening('flowerBox', w, r, o, flowerBoxShape as Shape, Math.floor(hash(r.s0, r.y0) * BLOOMS.length));
}
const flowerBoxShape = (w: KitWall, r: Opening, o: PartOpts & { d?: number; bloom?: number }, vary = 0): Made => {
  const d = o.d ?? 0.26, y = r.y0 - 0.13, a = r.s0, b = r.s1;
  return [[a, b, y - 0.22, y, 0, d], (g) => {
    if (g.lod > 1) return;
    const s = o.surf ?? MAT.wood;
    g.use(s).box(a, b, y - 0.22, y, 0, d, 0.01);
    if (!g.close) { g.use(MAT.leaf).box(a + 0.03, b - 0.03, y, y + 0.14, 0.03, d - 0.03); return; }
    g.use(s, 0.9).block(a - 0.015, b + 0.015, y - 0.04, y, 0, d + 0.015, 0.006);
    for (const x of [a + 0.15, b - 0.15]) g.use(MAT.iron).bar([x, y - 0.45, 0], [x, y - 0.22, d * 0.85], 0.025);
    const n = Math.max(3, Math.round((b - a) / 0.22)), bloom = o.bloom ?? BLOOMS[vary];
    for (let i = 0; i < n; i++) {
      const x = a + 0.08 + ((b - a - 0.16) * i) / (n - 1), h1 = hash(i, a + y), h2 = hash(i + 9, y);
      g.use(MAT.leaf, 0.8 + h1 * 0.4).ball(x, y + 0.05 + h2 * 0.05, d * (0.35 + h1 * 0.35), 0.12 + h2 * 0.03, 6, 0.8, 3);
      g.use(paint(i % 3 === 2 ? 0xeee8dc : bloom)).ball(x + (h2 - 0.5) * 0.08, y + 0.13 + h1 * 0.06, d * (0.5 + h2 * 0.4), 0.045, 4, 1, 2);
    }
  }];
};

export function acUnit(w: KitWall, r: Opening, o: PartOpts & { width?: number; h?: number; d?: number } = {}) {
  return onOpening('acUnit', w, r, o, acUnitShape as Shape);
}
const acUnitShape = (w: KitWall, r: Opening, o: PartOpts & { width?: number; h?: number; d?: number }): Made => {
  const W = Math.min(o.width ?? 0.62, r.s1 - r.s0 - 0.06), H = o.h ?? 0.4, d = o.d ?? 0.4, c = (r.s0 + r.s1) / 2, a = c - W / 2, b = c + W / 2, y = r.y0 + 0.03;
  return [[a, b, y, y + H, 0, d], (g) => {
    if (g.lod > 1) return;
    const s = o.surf ?? paint(0xc9c6bc, SURF.metal);
    g.use(s).box(a, b, y, y + H, 0, d, 0.015);
    if (!g.hi) return;
    g.use(MAT.dark).front(a + 0.05, b - 0.05, y + 0.05, y + H - 0.05, d + 0.003);
    if (!g.close) return;
    g.use(s, 0.85);
    for (let i = 0; i < 7; i++) g.rail(y + 0.075 + (i * (H - 0.15)) / 6, 0.022, a + 0.05, b - 0.05, d + 0.015, d, 1, true);
    g.use(MAT.dark);
    for (const [x, k] of [[a - 0.003, -1], [b + 0.003, 1]]) for (let i = 0; i < 5; i++) { const p = 0.08 + i * 0.055; g.quad([x, y + 0.08, p, x, y + 0.08, p + 0.03, x, y + H - 0.08, p + 0.03, x, y + H - 0.08, p], k, 0, 0); }
    g.use(MAT.iron);
    for (const x of [a + 0.1, b - 0.1]) g.bar([x, y - 0.35, 0], [x, y, d * 0.9], 0.025);
  }];
};

export interface SurroundOpts extends PartOpts {
  sill?: 'stone' | 'brick' | 'metal' | false;
  head?: 'stone' | 'jack' | 'soldier' | 'steel' | 'keystone' | 'hood' | 'label' | 'pediment' | 'segmental' | 'arch' | false;
  casing?: boolean | number;
  shutters?: 'louvred' | 'panel' | 'board';
  shutterSurf?: Surf;
  apron?: boolean;
}
export function surround(w: KitWall, r: Opening, o: SurroundOpts = {}) {
  if (isCol(w) || levelOf(w) > 1) return false;
  const base: PartOpts = { surf: o.surf, o: o.o, over: o.over }, cw = o.casing === true ? 0.13 : o.casing || 0;
  const outer: Opening = { s0: r.s0 - cw, s1: r.s1 + cw, y0: r.y0, y1: r.y1 + cw, o: r.o };
  let ok = false;
  if (cw) ok = casing(w, r, { ...base, width: cw }) || ok;
  const sl = o.sill ?? 'stone';
  if (sl) ok = sill(w, outer, { ...base, surf: sl === 'stone' ? o.surf : undefined, kind: sl, apron: o.apron }) || ok;
  const hd = o.head ?? 'stone';
  if (hd === 'hood' || hd === 'label') ok = hood(w, outer, { ...base, kind: hd === 'hood' ? 'console' : 'label', ext: cw ? 0.05 : 0.18 }) || ok;
  else if (hd === 'pediment' || hd === 'segmental') ok = pediment(w, outer, { ...base, kind: hd === 'pediment' ? 'triangular' : 'segmental', ext: cw ? 0.06 : 0.2 }) || ok;
  else if (hd === 'arch') ok = arch(w, r, base) || ok;
  else if (hd) ok = lintel(w, outer, { ...base, surf: hd === 'soldier' || hd === 'steel' ? undefined : o.surf, kind: hd === 'keystone' ? 'stone' : hd, keystone: hd === 'keystone', ext: cw ? 0.03 : undefined }) || ok;
  if (o.shutters) ok = shutters(w, { ...outer, y1: r.y1 }, { ...base, surf: o.shutterSurf, kind: o.shutters }) || ok;
  return ok;
}
