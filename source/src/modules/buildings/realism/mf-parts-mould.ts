import type { KitWall, SiteKit, Surf } from './mf-site-kit.ts';
import { ALL, B, L, MAT, R, Section, T, hash, isCol, part, type Brush, type Curve, type P2, type PartOpts, type Profile } from './mf-parts-core.ts';

export type MouldKind = Curve | 'crown' | 'band' | 'base' | 'bed';

export function profile(kind: MouldKind | Profile, y: number, h: number, d: number): Profile {
  if (Array.isArray(kind)) return kind.map(([o, v]): P2 => [o, y + v]);
  const S = new Section(y), f = Math.min(0.04, h * 0.18);
  switch (kind) {
    case 'ogee': case 'cyma': case 'cavetto': case 'ovolo': case 'chamfer': return S.out(d * 0.25).up(f).add(kind, h - 2 * f, d * 0.75).up(f).close();
    case 'torus': return S.out(d * 0.3).add('torus', h, d * 0.7).close(0);
    case 'fillet': case 'step': return S.out(d - f / 3).add('chamfer', f / 3, f / 3).up(h - f).add('chamfer', f / 2, -f / 2).close();
    case 'band': return S.out(d * 0.7).add('chamfer', h * 0.15, d * 0.3).up(h * 0.6).add('chamfer', h * 0.15, -d * 0.3).close(h * 0.1);
    case 'base': return S.out(d).up(h * 0.7).add('cyma', h * 0.3, -d * 0.8).close(0);
    case 'bed': return S.out(d * 0.15).add('cyma', h * 0.4, d * 0.4).out(d * 0.1).up(h * 0.2).add('ovolo', h * 0.4, d * 0.35).close(0);
    case 'crown': return S.out(d * 0.12).add('cyma', h * 0.25, d * 0.2).out(d * 0.38).up(h * 0.3).out(d * 0.05).add('ogee', h * 0.33, d * 0.25).up(h * 0.12).close();
    default: { const never: never = kind; return never; }
  }
}

export type Along = KitWall | KitWall[] | SiteKit;
export interface RunOpts extends PartOpts {
  s0?: number; s1?: number;
  ends?: 'return' | 'cap';
}

interface Piece { w: KitWall; s0: number; s1: number; prev?: KitWall; next?: KitWall }

const wallsOf = (a: Along): KitWall[] => ('walls' in a ? a.walls.filter((w) => !w.courtyard) : Array.isArray(a) ? a : [a]);
const joins = (a: KitWall, b: KitWall) => a !== b && Math.hypot(a.raw.e.b[0] - b.raw.e.a[0], a.raw.e.b[1] - b.raw.e.a[1]) < 0.05;

function pieces(a: Along, y0: number, y1: number, o: RunOpts): Piece[] {
  const out: Piece[] = [];
  for (const w of wallsOf(a)) {
    let spans: P2[] = [];
    for (const r of w.runs) {
      if (r.y0 > y0 + 0.05) continue;
      const last = spans[spans.length - 1];
      if (last && r.s0 - last[1] < 0.05) last[1] = r.s1; else spans.push([r.s0, r.s1]);
    }
    spans = spans.map(([p, q]): P2 => [Math.max(p, o.s0 ?? 0), Math.min(q, o.s1 ?? w.length)]).filter(([p, q]) => q - p > 0.05);
    for (const [p, q] of spans) for (const [s0, s1] of o.over ? [[p, q]] : w.clear(y0, y1, p, q)) if (s1 - s0 > 0.08) out.push({ w, s0, s1 });
  }
  for (const p of out) if (p.s1 > p.w.length - 0.01) {
    const n = out.find((q) => q.s0 < 0.01 && joins(p.w, q.w));
    if (n) { p.next = n.w; n.prev = p.w; }
  }
  return out;
}

function mitre(w: KitWall, other: KitWall): P2 {
  const e = w.raw.e, f = other.raw.e, c = f.nx * e.tx + f.nz * e.tz, d = f.nx * e.nx + f.nz * e.nz, k = 1 / Math.max(0.4, 1 + d);
  return [c * k, (1 + d) * k];
}

function sweepPiece(g: Brush, p: Piece, sec: Profile, ends: 'return' | 'cap') {
  const S = g.sec(sec);
  const A: P2 = p.prev ? mitre(p.w, p.prev) : [ends === 'return' ? -1 : 0, 1], C: P2 = p.next ? mitre(p.w, p.next) : [ends === 'return' ? 1 : 0, 1];
  const up = (): [number, number, number] => [0, 1, 0];
  g.sweep(2, S, (i, a, b) => (i ? [p.s1 + C[0] * a, b, C[1] * a] : [p.s0 + A[0] * a, b, A[1] * a]), () => [0, 0, 1], up);
  for (const [s, M, d, linked] of [[p.s0, A, -1, p.prev], [p.s1, C, 1, p.next]] as [number, P2, number, KitWall | undefined][]) {
    if (linked) continue;
    if (ends === 'cap') { if (g.lod < 2) g.endCap(S, (a, b) => [s, b, a], [d, 0, 0]); continue; }
    g.sweep(2, S, (i, a, b) => [s + M[0] * a, b, i ? M[1] * a : 0], () => [d, 0, 0], up);
  }
}

function along(a: Along, y0: number, y1: number, d: number, o: RunOpts, draw: (g: Brush, p: Piece) => void) {
  if (wallsOf(a).some(isCol)) return false;
  let any = false;
  for (const p of pieces(a, y0, y1, o)) any = part(p.w, [p.s0, p.s1, y0, y1, 0, d], o, (g) => draw(g, p)) || any;
  return any;
}
const trimOf = (w: KitWall) => (w.trim.s === MAT.glass.s ? MAT.stone : w.trim);

export function moulding(a: Along, y: number, o: RunOpts & { kind?: MouldKind | Profile; h?: number; d?: number } = {}) {
  const h = o.h ?? 0.25, d = o.d ?? 0.12, sec = profile(o.kind ?? 'crown', y, h, d);
  return along(a, y, y + h, d, o, (g, p) => { g.use(o.surf ?? trimOf(p.w)); sweepPiece(g, p, sec, o.ends ?? 'return'); });
}

export function stringCourse(a: Along, y: number, o: RunOpts & { kind?: 'stone' | 'brick' | 'plain'; h?: number; d?: number } = {}) {
  const kind = o.kind ?? 'stone', h = o.h ?? (kind === 'brick' ? 0.225 : 0.22), d = o.d ?? (kind === 'brick' ? 0.05 : 0.07), y0 = y - h / 2;
  const S = new Section(y0);
  const sec = kind === 'stone' ? S.out(d * 0.35).add('torus', h * 0.22, d * 0.3, 3).out(d * 0.35).up(h * 0.6).add('chamfer', h * 0.08, -d * 0.2).close(h * 0.1)
    : kind === 'brick' ? S.out(d * 0.5).up(h / 3).out(d * 0.5).up(h / 3).out(-d * 0.5).up(h / 3).close(0) : profile('fillet', y0, h, d);
  return along(a, y0, y + h / 2, d, o, (g, p) => { g.use(o.surf ?? (kind === 'brick' ? p.w.finish : trimOf(p.w))); sweepPiece(g, p, sec, o.ends ?? 'return'); });
}

export function spaced(s0: number, s1: number, pitch: number): number[] {
  const n = Math.max(1, Math.round((s1 - s0) / pitch)), out: number[] = [];
  for (let i = 0; i < n; i++) out.push(s0 + ((i + 0.5) * (s1 - s0)) / n);
  return out;
}

export function corbelCourse(a: Along, y: number, o: RunOpts & { courses?: number; step?: number; pattern?: 'plain' | 'dentil' | 'dogtooth' } = {}) {
  const n = o.courses ?? 4, st = o.step ?? 0.04, c = 0.075, pat = o.pattern ?? 'dentil', gap = pat === 'plain' ? 0 : 2 * c;
  const S = new Section(y);
  for (let i = 0; i < n; i++) { S.out(st).up(c); if (i === 0 && gap) S.up(gap); }
  const top = S.y, d = S.o, sec = S.close(0.01);
  return along(a, y, top, d, { ends: 'cap', ...o }, (g, p) => {
    const s = o.surf ?? p.w.finish;
    g.use(s, gap && !g.hi ? 0.9 : 1);
    sweepPiece(g, p, sec, o.ends ?? 'cap');
    if (!gap || !g.hi) return;
    const lo = y + c, hi = lo + gap;
    g.use(s, 0.8).front(p.s0, p.s1, lo, hi, st + 0.003, 0.6);
    if (!g.close) { g.use(s); for (const x of spaced(p.s0, p.s1, 0.22)) g.front(x - 0.055, x + 0.055, lo, hi, st + 0.01); return; }
    g.use(s);
    if (pat === 'dentil') for (const x of spaced(p.s0, p.s1, 0.22)) g.block(x - 0.055, x + 0.055, lo, hi, st, st * 2 + 0.01, 0, 0.95, L | R | B, 0.6);
    else for (const x of spaced(p.s0, p.s1, 0.2)) {
      g.quad([x - 0.1, lo, st, x - 0.1, hi, st, x, hi, st + 0.09, x, lo, st + 0.09], -1, 0, 1, 0.65, 1);
      g.quad([x + 0.1, lo, st, x + 0.1, hi, st, x, hi, st + 0.09, x, lo, st + 0.09], 1, 0, 1, 0.65, 1);
      g.face([[x - 0.1, lo, st], [x + 0.1, lo, st], [x, lo, st + 0.09]], [0, -1, 0], 0.7);
    }
  });
}

export function corbel(g: Brush, s: number, y0: number, y1: number, d: number, w: number, o0 = 0) {
  const h = y1 - y0, a = s - w / 2, b = s + w / 2;
  if (!g.hi) { g.block(a, b, y0 + h * 0.3, y1, o0, o0 + d * 0.8, 0, 0.9, L | R | B); return; }
  if (!g.close) { g.cheek([[o0, y0], [o0 + d * 0.25, y0], [o0 + d, y0 + h * 0.8], [o0 + d, y1], [o0, y1]], a, b, 0.95, o0 > 0.001); return; }
  const P: P2[] = [[o0, y0], [o0 + d * 0.18, y0], [o0 + d * 0.26, y0 + h * 0.08], [o0 + d * 0.24, y0 + h * 0.2]];
  for (let i = 1; i <= 5; i++) { const t = i / 5; P.push([o0 + d * (0.24 + 0.62 * (1 - Math.cos((t * Math.PI) / 2))), y0 + h * (0.2 + 0.55 * Math.sin((t * Math.PI) / 2))]); }
  P.push([o0 + d, y0 + h * 0.82], [o0 + d * 0.97, y0 + h * 0.92], [o0 + d * 0.97, y1], [o0, y1]);
  g.cheek(P, a, b, 0.95, true);
  g.block(a - w * 0.12, b + w * 0.12, y1 - h * 0.1, y1, o0, o0 + d * 1.04, 0.006, 0.9, L | R | B);
  g.block(a + w * 0.15, b - w * 0.15, y0 - h * 0.12, y0, o0, o0 + d * 0.16, 0.008, 0.9, L | R | B);
}

export type CorniceKind = 'plain' | 'dentil' | 'modillion' | 'bracket' | 'modern';
export interface CorniceOpts extends RunOpts {
  kind?: CorniceKind;
  y?: number;
  h?: number; d?: number;
  pitch?: number;
  frieze?: Surf;
}

export function cornice(a: Along, o: CorniceOpts = {}) {
  const kind = o.kind ?? 'dentil', first = wallsOf(a)[0];
  if (!first) return false;
  const top = o.y ?? first.crown, h = o.h ?? (kind === 'bracket' ? 1.1 : kind === 'modillion' ? 0.9 : kind === 'modern' ? 0.4 : 0.7), d = o.d ?? (kind === 'modern' ? 0.15 : h * 0.6), y = top - h;
  if (kind === 'modern') {
    const sec = new Section(y).out(d).up(h * 0.85).add('chamfer', h * 0.08, -0.02).close(h * 0.07);
    return along(a, y, top, d, o, (g, p) => { g.use(o.surf ?? trimOf(p.w)); sweepPiece(g, p, sec, o.ends ?? 'return'); });
  }
  const orn = kind === 'plain' ? 0 : kind === 'dentil' ? 0.16 : kind === 'modillion' ? 0.2 : 0.5;
  const fr = (0.62 - orn) * h * (kind === 'bracket' ? 0.6 : 1), f = d * 0.1, soffit = y + fr + orn * h, cap = top - soffit;
  const bed = Math.min(0.08, fr * 0.5), lower = new Section(y).out(f * 0.5).add('cyma', bed, f * 0.6).out(-f * 0.5).up(fr - bed).close(0);
  const upper = new Section(soffit).out(f * 0.6).add('ovolo', cap * 0.2, d * 0.14).out(d * 0.55).up(cap * 0.32).out(d * 0.04).add('ogee', cap * 0.34, d * 0.21).up(cap * 0.1).close(cap * 0.04);
  const back = new Section(y + fr).out(f * 0.6).up(orn * h).close(0);
  const reach = d * 0.7;
  return along(a, y, top, d, o, (g, p) => {
    const s = o.surf ?? trimOf(p.w), ends = o.ends ?? 'return';
    g.use(o.frieze ?? s, o.frieze ? 1 : 0.95); sweepPiece(g, p, lower, ends);
    if (orn) { g.use(s, g.hi ? 0.82 : 0.75); sweepPiece(g, p, back, ends); }
    g.use(s); sweepPiece(g, p, upper, ends);
    if (!orn || g.lod > 1) return;
    const lo = y + fr, hi = soffit + cap * 0.2, r0 = f * 0.6;
    if (kind === 'dentil') {
      if (g.hi) for (const x of spaced(p.s0, p.s1, Math.max(0.12, orn * h * 1.3))) {
        const w = orn * h * 0.38;
        if (g.close) g.block(x - w, x + w, lo, hi, r0, r0 + d * 0.2, 0, 0.95, L | R | B, 0.6); else g.front(x - w, x + w, lo, hi, r0 + d * 0.1, 0.95);
      }
    } else if (kind === 'modillion') {
      for (const x of spaced(p.s0 + 0.1, p.s1 - 0.1, o.pitch ?? Math.max(0.45, h * 0.7))) {
        const w = Math.max(0.06, h * 0.08);
        if (!g.hi) { g.block(x - w, x + w, lo, hi, r0, reach * 0.85, 0, 0.9, L | R | B); continue; }
        const H = hi - lo;
        if (!g.close) { g.cheek([[r0, lo], [reach, lo + H * 0.65], [reach, hi], [r0, hi]], x - w, x + w, 0.92, true); continue; }
        g.cheek([[r0, lo], [r0 + d * 0.12, lo], [r0 + d * 0.3, lo + H * 0.45], [reach - d * 0.08, lo + H * 0.55], [reach, lo + H * 0.75], [reach, hi], [r0, hi]], x - w, x + w, 0.92, true);
        g.block(x - w - 0.02, x + w + 0.02, hi - H * 0.25, hi, r0, reach + 0.02, 0, 0.9, L | R | B);
      }
    } else {
      for (const x of spaced(p.s0 + 0.15, p.s1 - 0.15, o.pitch ?? 1.2)) corbel(g, x, lo + 0.06, hi, reach - r0, Math.max(0.12, h * 0.14), r0);
    }
  });
}

export function coping(a: Along, o: RunOpts & { kind?: 'stone' | 'metal' | 'tile'; h?: number; lip?: number; thick?: number; y?: number } = {}) {
  const kind = o.kind ?? 'stone', first = wallsOf(a)[0];
  if (!first) return false;
  const h = o.h ?? (kind === 'metal' ? 0.1 : 0.14), lip = o.lip ?? (kind === 'metal' ? 0.03 : 0.05), t = o.thick ?? 0.3, y = (o.y ?? first.crown) - h * 0.5;
  const sec: Profile = kind === 'metal' ? [[0, y], [lip + 0.012, y], [lip, y + 0.02], [lip, y + h], [-t - lip, y + h - 0.02], [-t - lip, y + 0.02], [-t, y + 0.02]]
    : kind === 'tile' ? [[0, y], [lip, y], [lip, y + h * 0.4], [-t / 2, y + h * 1.2], [-t - lip, y + h * 0.4], [-t - lip, y], [-t, y]]
    : [[0, y], [lip, y], [lip, y + h * 0.75], [lip - 0.02, y + h], [-t - lip + 0.02, y + h - 0.02], [-t - lip, y + h * 0.65], [-t - lip, y + 0.02], [-t, y + 0.02]];
  return along(a, y, y + h, lip, { ends: 'cap', ...o }, (g, p) => {
    const s = o.surf ?? (kind === 'metal' ? MAT.steel : trimOf(p.w));
    g.use(s); sweepPiece(g, p, g.hi ? sec : [[0, y], [lip, y], [lip, y + h], [-t, y + h]], o.ends ?? 'cap');
    if (g.close && kind !== 'tile') { g.use(s, 0.6); for (const x of spaced(p.s0, p.s1, kind === 'metal' ? 3 : 1.5).slice(1)) { const j = x - (kind === 'metal' ? 1.5 : 0.75); g.front(j - 0.006, j + 0.006, y + 0.02, y + h * 0.7, lip + 0.003); } }
  });
}

export function quoins(w: KitWall, o: PartOpts & { end?: 'left' | 'right' | 'both'; y0?: number; y1?: number; long?: number; short?: number; h?: number; d?: number } = {}) {
  const lg = o.long ?? 0.6, sh = o.short ?? 0.36, h = o.h ?? 0.32, d = o.d ?? 0.035, y0 = o.y0 ?? w.bottom, y1 = o.y1 ?? w.top;
  let any = false;
  for (const right of o.end === 'left' ? [false] : o.end === 'right' ? [true] : [false, true]) {
    const a = right ? w.length - lg : 0, b = a + lg;
    any = part(w, [a, b, y0, y1, 0, d], o, (g) => {
      const s = o.surf ?? trimOf(w);
      g.use(s);
      if (!g.hi) { const m = (lg + sh) / 2; g.front(right ? w.length - m : 0, right ? w.length : m, y0, y1, 0.02); return; }
      const n = Math.max(1, Math.round((y1 - y0) / h)), c = (y1 - y0) / n;
      for (let i = 0; i < n; i++) {
        const len = (i % 2 === 0) !== right ? lg : sh, lo = y0 + i * c + 0.012, hi = y0 + (i + 1) * c - 0.012;
        g.use(s, 0.96 + hash(i, w.length) * 0.06);
        if (right) g.block(w.length - len, w.length + d, lo, hi, 0, d, 0.018, 1, L | B | T);
        else g.block(-d, len, lo, hi, 0, d, 0.018, 1, R | B | T);
      }
    }) || any;
  }
  return any;
}

export type Order = 'plain' | 'tuscan' | 'panelled' | 'fluted' | 'brick';
export function pilaster(w: KitWall, s: number, y0: number, y1: number, o: PartOpts & { kind?: Order; width?: number; d?: number } = {}) {
  const kind = o.kind ?? 'tuscan', W = o.width ?? 0.5, d = o.d ?? (kind === 'brick' ? 0.12 : 0.1), a = s - W / 2, b = s + W / 2;
  return part(w, [a, b, y0, y1, 0, d], o, (g) => {
    const sf = o.surf ?? (kind === 'brick' ? w.finish : trimOf(w));
    g.use(sf);
    if (kind === 'plain' || g.lod > 1) { g.box(a, b, y0, y1, 0, d, 0.01); return; }
    const base = Math.min(0.5, W * 0.8), cap = Math.min(0.4, W * 0.6), e = kind === 'brick' ? 0.04 : W * 0.08;
    if (!g.hi) { g.box(a, b, y0, y1, 0, d); g.use(sf, 0.92).box(a - e, b + e, y1 - cap * 0.5, y1, 0, d + e); return; }
    if (kind === 'brick') {
      g.block(a - e, b + e, y0, y0 + base, 0, d + e, 0.008, 1, L | R | T);
      g.block(a, b, y0 + base, y1 - 0.225, 0, d, 0.008, 1, L | R);
      for (let i = 0; i < 3; i++) { const k = (i + 1) * e * 0.7; g.block(a - k, b + k, y1 - 0.225 + i * 0.075, y1 - 0.15 + i * 0.075, 0, d + k, 0, 1, i === 2 ? ALL : L | R | B); }
      return;
    }
    g.block(a - e, b + e, y0, y0 + base * 0.6, 0, d + e, 0.01, 1, L | R | T);
    g.wrap(a, b, d, new Section(y0 + base * 0.6).out(e * 0.7).add('torus', base * 0.18, e * 0.3, 3).add('chamfer', base * 0.12, -e * 0.7).p);
    const lo = y0 + base * 0.9, hi = y1 - cap;
    if (kind === 'panelled') {
      const m = W * 0.16, r = d - 0.025;
      g.block(a, b, lo, hi, 0, r, 0, 0.9, L | R);
      g.block(a, a + m, lo, hi, r, d, 0.006, 1, L | R); g.block(b - m, b, lo, hi, r, d, 0.006, 1, L | R);
      g.block(a + m, b - m, lo, lo + m * 1.5, r, d, 0.006, 1, T); g.block(a + m, b - m, hi - m * 1.5, hi, r, d, 0.006, 1, B);
    } else if (kind === 'fluted' && g.close) {
      const n = 5, m = W * 0.1, r = d - 0.02, pitch = (W - 2 * m) / n;
      g.block(a, b, lo, hi, 0, r, 0, 0.75, L | R);
      g.block(a, a + m, lo, hi, r, d, 0, 1, L | R); g.block(b - m, b, lo, hi, r, d, 0, 1, L | R);
      g.block(a + m, b - m, lo, lo + 0.15, r, d, 0, 1, T); g.block(a + m, b - m, hi - 0.15, hi, r, d, 0, 1, B);
      for (let i = 1; i < n; i++) g.post(a + m + i * pitch, pitch * 0.3, lo + 0.15, hi - 0.15, d, r);
    } else g.block(a, b, lo, hi, 0, d, 0.01, 1, L | R);
    g.wrap(a, b, d, new Section(hi).out(0.015).add('torus', cap * 0.15, 0.015, 3).out(-0.015).up(cap * 0.3).add('ovolo', cap * 0.3, e).out(0.01).up(cap * 0.25).close(0));
    g.face([[a, y1, 0], [b, y1, 0], [b, y1, d], [a, y1, d]], [0, 1, 0]);
  });
}

export const defaultTrim = trimOf;
