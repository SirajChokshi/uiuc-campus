import { SURF } from '../mesh.ts';
import { gable } from './fvl/porch-kit/gable.ts';
import { joinery } from './fvl/porch-kit/finish.ts';
import { bracket } from './fvl/porch-kit/parts.ts';
import { B, L, MAT, R, T, archLine, coatOf, emit, fin, frameOf, groundAt, lum, mannerOf, paint, roofFor, tone, trimFor, type Common, type EntryFrame, type Finish, type Host, type P3, type Pen, type Surf } from './mf-craft-entry2-core.ts';
import { lettering } from './mf-craft-signs.ts';

export type CanopyKind = 'slab' | 'moulded' | 'metal' | 'gable' | 'vault' | 'hip' | 'shed' | 'awning' | 'hipped' | 'barrel';
export type Support = 'none' | 'rods' | 'brackets' | 'scroll' | 'knee' | 'posts';

export interface CanopyOpts extends Common {
  kind?: CanopyKind;
  width?: number; at?: number;
    depth?: number;
    thick?: number;
    gap?: number;
    rise?: number;
    eave?: number;
  roof?: Finish; soffit?: Finish; frame?: Finish;
    inset?: number;
    reveals?: number;
  support?: Support;
    post?: number;
  supportSurf?: Finish;
    ground?: number;
    boards?: boolean;
    lights?: boolean | number;
    text?: string; ink?: number;
    arch?: number; archRise?: number;
}

export interface CanopyFit { s0: number; s1: number; y: number; top: number; depth: number; o: number }

const FABRIC = new Set<CanopyKind>(['awning', 'hipped', 'barrel']);

interface Plan { kind: CanopyKind; a: number; b: number; y: number; D: number; t: number; rise: number; eave: number; surf: Surf; roof: Surf; under: Surf; frame: Surf; support: Support; post: number; ground: number; fit: CanopyFit }

export function planCanopy(f: EntryFrame, a: number, b: number, y: number, o: CanopyOpts): Plan {
  const how = mannerOf(f.k.model, f.style), kind = o.kind ?? (how === 'home' ? 'gable' : how === 'modern' ? 'metal' : how === 'classic' ? 'moulded' : 'slab');
  const cloth = FABRIC.has(kind), W = b - a;
  const D = Math.max(0.2, o.depth ?? (kind === 'barrel' || kind === 'hipped' ? 1.8 : kind === 'gable' || kind === 'vault' ? 1.1 : 1.3));
  const t = Math.max(0.04, o.thick ?? (cloth ? 0.25 : kind === 'metal' ? 0.16 : kind === 'moulded' ? 0.22 : kind === 'slab' ? 0.16 : 0.18));
  const rise = o.rise ?? (kind === 'gable' ? W * 0.28 : kind === 'vault' ? W * 0.24 : kind === 'hip' ? Math.min(0.7, D * 0.45) : kind === 'shed' ? D * 0.4 : kind === 'barrel' ? W / 2 : cloth ? Math.min(1, D * 0.6) : 0);
  const surf = fin(o.surf, cloth ? paint(f.style.awning || 0x2f4a3a) : trimFor(f.style, how), kind === 'metal' ? SURF.metal : SURF.plain);
  const frame = fin(o.frame, cloth ? MAT.iron : surf);
  const under = fin(o.soffit, cloth ? tone(surf, 0.8) : kind === 'metal' ? paint(0xc9c8c2) : kind === 'slab' ? tone(surf, 1.05) : surf);
  const support = o.support ?? (cloth ? 'none' : kind === 'gable' || kind === 'hip' || kind === 'shed' ? (how === 'home' ? 'knee' : 'brackets') : 'none');
  const eave = o.eave ?? (kind === 'hip' || kind === 'shed' || kind === 'vault' ? 0.15 : 0.06);
  const top = y + t + (kind === 'gable' || kind === 'vault' || kind === 'hip' || kind === 'shed' || cloth ? rise : 0);
  return { kind, a, b, y, D, t, rise, eave, surf, roof: fin(o.roof, roofFor(f)), under, frame, support, post: o.post ?? (support === 'posts' ? 0.09 : 0.08),
    ground: o.ground ?? (support === 'posts' ? groundAt(f, (a + b) / 2, (o.o ?? 0) + D) : 0), fit: { s0: a, s1: b, y, top, depth: D, o: o.o ?? 0 } };
}

const skin = (g: Pen, s: Surf, grain = 1) => (joinery(s) ? g.wood(s, grain) : g.use(s));

export function hipRoof(g: Pen, a: number, b: number, d: number, y: number, rise: number, roof: Surf) {
  const i = Math.min((b - a) / 2, d);
  g.cover(roof, i * 2 >= b - a - 1e-3 ? [[a, y, d], [b, y, d], [(a + b) / 2, y + rise, 0]] : [[a, y, d], [b, y, d], [b - i, y + rise, 0], [a + i, y + rise, 0]]);
  g.cover(roof, [[a, y, d], [a + i, y + rise, 0], [a, y, 0]]);
  g.cover(roof, [[b, y, d], [b - i, y + rise, 0], [b, y, 0]]);
}

export function gableRoof(g: Pen, a: number, b: number, d: number, y: number, rise: number, roof: Surf, trim: Surf, th = 0.12) {
  const c = (a + b) / 2, k = rise / ((b - a) / 2);
  for (const s of [-1, 1]) {
    const x = s < 0 ? a : b;
    g.cover(roof, [[x, y, 0], [x, y, d], [c, y + rise, d], [c, y + rise, 0]]);
    skin(g, trim, 3).quad([x, y - th, 0, x, y - th, d, c, y + rise - th, d, c, y + rise - th, 0], -s * k, -1, 0, 0.7, 0.85);
    skin(g, trim).quad([x, y - th, d, c, y + rise - th, d, c, y + rise, d, x, y, d], 0, 0, 1);
    g.side(x, y - th, y, 0, d, s);
  }
}

export function canopyOn(g: Pen, P: Plan, o: CanopyOpts) {
  const { kind, a, b, y, D, t, rise, eave, surf } = P, c = (a + b) / 2, W = b - a, top = y + t;
  let face = D, faceY = y + t / 2, faceH = t;
  const boarded = o.boards ?? (kind === 'gable' || kind === 'hip' || kind === 'shed');
  const lights = (p: number, q: number, yy: number, d: number) => {
    const n = o.lights === undefined ? (kind === 'metal' || kind === 'slab' ? Math.max(1, Math.round(W / 1.8)) : 0) : o.lights === true ? Math.max(1, Math.round(W / 1.8)) : o.lights || 0;
    for (let i = 0; i < n; i++) g.downlight(p + ((q - p) * (i + 0.5)) / n, yy, d * 0.55);
  };
  const soffit = (p: number, q: number, d: number, inset: number) => {
    const rim = inset > 0 ? Math.min(0.06, d / 4) : 0;
    if (rim && g.hi) {
      skin(g, surf);
      g.flat(a, b, y, d - rim, d, -1, 0.9); g.flat(a, a + rim, y, 0, d - rim, -1, 0.8, 0.9); g.flat(b - rim, b, y, 0, d - rim, -1, 0.8, 0.9);
      g.back(a + rim, b - rim, y, y + inset, d - rim, 0.7); g.side(a + rim, y, y + inset, 0, d - rim, 1, 0.7); g.side(b - rim, y, y + inset, 0, d - rim, -1, 0.7);
      g.boards(P.under, 3, boarded).soffit(a + rim, b - rim, y + inset, 0, d - rim);
      lights(p, q, y + inset, d);
    } else { g.boards(P.under, 3, boarded).soffit(p, q, y, 0, d); lights(p, q, y, d); }
  };

  switch (kind) {
    case 'slab': case 'metal': case 'moulded': {
      const inset = Math.min(o.inset ?? (kind === 'metal' ? 0.03 : 0), t * 0.5);
      skin(g, surf);
      if (kind === 'moulded' && g.lod < 2) {
        const m = Math.min(0.08, t * 0.35);
        g.wrap(a, b, D, [[-m * 0.6, y], [-m * 0.6, y + t * 0.12], [-m * 0.4, y + t * 0.18], [-m * 0.4, y + t * 0.6], [0, y + t * 0.78], [0, top]]);
        g.flat(a, b, top, 0, D);
        const i = m * 0.6;
        g.boards(P.under, 3, boarded).soffit(a + i, b - i, y, 0, D - i);
        lights(a, b, y, D);
        face = D - m * 0.4; faceY = y + t * 0.39; faceH = t * 0.42;
        break;
      }
      const n = g.hi ? o.reveals ?? 0 : 0;
      if (n > 0) {
        const h = t / (n + 1);
        for (let i = 0; i <= n; i++) g.block(a, b, y + i * h + (i ? 0.008 : 0), y + (i + 1) * h - (i < n ? 0.008 : 0), 0, D, 0.004, 1, L | R | (i === n ? T : 0), 0.85);
        g.use(tone(surf, 0.4)).block(a + 0.01, b - 0.01, y, top - 0.01, 0, D - 0.01, 0, 1, L | R);
      } else g.block(a, b, y, top, 0, D, 0.01, 1, L | R | T, 0.85);
      if (kind === 'metal' && g.close) g.use(tone(surf, 1.2)).block(a - 0.008, b + 0.008, top - 0.03, top + 0.008, 0, D + 0.008, 0.004);
      soffit(a, b, D, inset);
      break;
    }
    case 'gable': {
      skin(g, surf).block(a, b, y, top, 0, D, 0.01, 1, L | R, 0.85);
      if (g.lod < 2) gable(g.latheKit(), { a, b, y: top, d: D, h: rise, roof: P.roof }, mannerOf(g.f.k.model, g.f.style) === 'classic' ? 'crown' : 'eave', coatOf(surf), g.f.style.wall, g.close);
      else { gableRoof(g, a, b, D, top, rise, P.roof, surf); g.use(surf).face([[a, top, D], [b, top, D], [c, top + rise, D]], [0, 0, 1]); }
      g.m.style = 0;
      soffit(a, b, D, 0);
      break;
    }
    case 'vault': {
      const half = Math.min(W / 2 - 0.1, (o.arch ?? W * 0.62) / 2), ar = Math.min(o.archRise ?? Math.min(half, rise * 0.8), t + rise * 0.6 - 0.08);
      vaultOn(g, a, b, D, y, t, rise, eave, half, ar, P.roof, surf, P.under);
      faceH = 0;
      break;
    }
    case 'hip': {
      const p = a - eave, q = b + eave, d = D + eave;
      skin(g, surf).block(p, q, y, top, 0, d, 0.01, 1, L | R, 0.85);
      hipRoof(g, p - 0.03, q + 0.03, d + 0.03, top - 0.01, rise, P.roof);
      soffit(p, q, d, 0);
      face = d;
      break;
    }
    case 'shed': {
      const p = a - eave, q = b + eave, d = D + eave, th = Math.min(t, 0.14), k = rise / d;
      g.cover(P.roof, [[p, top, d], [q, top, d], [q, top + rise, 0], [p, top + rise, 0]]);
      skin(g, surf).front(p, q, top - th, top, d);
      for (const [x, s] of [[p, -1], [q, 1]]) g.quad([x, top - th + rise, 0, x, top + rise, 0, x, top, d, x, top - th, d], s, 0, 0, 0.9, 1);
      g.boards(P.under, 1, boarded).quad([p, top - th + rise, 0, q, top - th + rise, 0, q, top - th, d, p, top - th, d], 0, -1, -k, 0.7, 0.95);
      face = d; faceY = top - th / 2; faceH = th;
      break;
    }
    case 'awning': case 'hipped': case 'barrel': cloth(g, P); break;
    default: { const never: never = kind; return never; }
  }
  if (o.text && faceH > 0.06 && g.lod < 2) lettering(g, o.text, c, faceY, { h: faceH * 0.62, w: W * 0.8, o: face, style: 'flat', color: o.ink ?? (lum(surf.c) > 0.55 ? 0x22262b : 0xf2f0e8), on: surf, keep: 0.2 });
  supports(g, P, o);
}

export function vaultOn(g: Pen, a: number, b: number, D: number, y: number, t: number, rise: number, eave: number, half: number, ar: number, roof: Surf, trim: Surf, under: Surf) {
  const c = (a + b) / 2, top = y + t, n = g.close ? 14 : g.hi ? 8 : 4, sp = y + Math.min(0.08, t * 0.35), A = archLine(c, half, sp, ar, n), back = D - 0.1;
  skin(g, trim);
  g.slab([[a, y], [c - half, y], ...A, [c + half, y], [b, y], [b, top], [c, top + rise], [a, top]], back, D, true);
  g.use(under);
  for (let i = 0; i < n; i++) {
    const [p, q] = [A[i], A[i + 1]], mx = (p[0] + q[0]) / 2 - c;
    g.lit([p[0], p[1], 0, q[0], q[1], 0, q[0], q[1], back, p[0], p[1], back], [-mx / half * 0.6, -0.8, 0.5], [-mx, -1, 0], 0.65, 0.95);
  }
  g.soffit(a, c - half, y, 0, back); g.soffit(c + half, b, y, 0, back);
  g.side(c - half, y, sp, 0, back, 1); g.side(c + half, y, sp, 0, back, -1);
  skin(g, trim, 3).side(a, y, top, 0, back, -1, 0.85, 1); g.side(b, y, top, 0, back, 1, 0.85, 1);
  const k = rise / ((b - a) / 2);
  const lip = D + eave * 0.6, ye = top + 0.08 - eave * k;
  gableRoof(g, a - eave, b + eave, lip, ye, rise + eave * k, roof, trim, 0.1);
  if (g.hi) {
    skin(g, trim);
    for (const x of [a - eave, b + eave]) g.bar([x, ye - 0.05, lip], [c, top + 0.03 + rise, lip], 0.05, 0.12);
  }
}

function cloth(g: Pen, P: Plan) {
  const { kind, a, b, y, D, t, rise, surf } = P, c = (a + b) / 2, v = y + t, hi = v + rise, W = b - a;
  g.use(surf);
  const sheet = (p: number[], n: P3) => { g.use(surf).quad(p, n[0], n[1], n[2]); if (g.lod < 2) g.use(P.under).quad(p, -n[0], -n[1], -n[2], 0.8); g.use(surf); };
  const tri = (p: P3[], n: P3) => { g.use(surf).face(p, n); if (g.lod < 2) g.use(P.under).face(p, [-n[0], -n[1], -n[2]], 0.8); g.use(surf); };
  const seams: [P3, P3][] = [];
  if (kind === 'barrel') {
    const n = g.close ? 16 : g.hi ? 10 : 6, A = archLine(c, W / 2, v, rise, n);
    for (let i = 0; i < n; i++) {
      const [p, q] = [A[i], A[i + 1]], mx = (p[0] + q[0]) / 2 - c, my = (p[1] + q[1]) / 2 - v;
      sheet([p[0], p[1], 0, q[0], q[1], 0, q[0], q[1], D, p[0], p[1], D], [mx, my, 0]);
    }
    const end: P3[] = [[a, y, D], ...A.map(([s, h]): P3 => [s, h, D]), [b, y, D]];
    tri(end, [0, 0, 1]);
    sheet([a, y, 0, a, y, D, a, v, D, a, v, 0], [-1, 0, 0]); sheet([b, y, 0, b, y, D, b, v, D, b, v, 0], [1, 0, 0]);
    if (g.close) {
      g.use(P.frame);
      const k = Math.max(2, Math.round(D / 1.2) + 1);
      for (let i = 1; i <= k; i++) g.tube(A.map(([s, h]): P3 => [c + (s - c) * 0.98, v + (h - v) * 0.97, (D * i) / k - 0.03]), 0.015, 4, false);
      for (const x of [a + 0.02, b - 0.02]) g.tube([[x, v, 0], [x, v, D]], 0.015, 4, false);
    }
    return;
  }
  const hip = kind === 'hipped' ? Math.min(W / 2, rise) : 0;
  if (hip * 2 >= W - 1e-3) tri([[a, v, D], [b, v, D], [c, hi, 0]], [0, 1, 1]);
  else sheet([a, v, D, b, v, D, b - hip, hi, 0, a + hip, hi, 0], [0, D, rise]);
  tri([[a, v, D], [a + hip, hi, 0], [a, v, 0]], [-1, hip ? 1 : 0, 0]);
  tri([[b, v, D], [b - hip, hi, 0], [b, v, 0]], [1, hip ? 1 : 0, 0]);
  sheet([a, y, D, b, y, D, b, v, D, a, v, D], [0, 0, 1]);
  sheet([a, y, 0, a, y, D, a, v, D, a, v, 0], [-1, 0, 0]); sheet([b, y, 0, b, y, D, b, v, D, b, v, 0], [1, 0, 0]);
  if (!g.hi) return;
  if (hip) seams.push([[a, v, D], [a + hip, hi, 0]], [[b, v, D], [b - hip, hi, 0]]);
  if (g.close) {
    const n = Math.max(1, Math.round((W - 2 * hip) / 1.1));
    for (let i = 1; i < n; i++) { const u = i / n; seams.push([[a + W * u, v, D], [a + hip + (W - 2 * hip) * u, hi, 0]]); }
  }
  g.use(tone(surf, 0.85));
  for (const [p, q] of seams) g.tube([[p[0], p[1] + 0.004, p[2] + 0.004], [q[0], q[1] + 0.004, q[2] + 0.004]], 0.008, 4, false);
  g.use(P.frame);
  const i = 0.025;
  g.tube([[a + i, v, 0], [a + i, v, D - i], [b - i, v, D - i], [b - i, v, 0]], 0.014, 4, false);
  if (g.close) for (const [x, s] of [[a + i, 1], [b - i, -1]]) g.tube([[x, v, D - i], [x + s * hip * 0.95, hi - 0.04, 0.02]], 0.012, 4, false);
}

function supports(g: Pen, P: Plan, o: CanopyOpts) {
  const { a, b, y, D, t, support, post } = P, w = post / 2, xs = [a + w + 0.08, b - w - 0.08];
  if (support === 'none' || g.lod > 1) return;
  const s = fin(o.supportSurf, support === 'rods' || support === 'brackets' ? MAT.iron : P.frame);
  const under = (d: number) => (P.kind === 'shed' ? y + t - Math.min(t, 0.14) + P.rise * (1 - d / (D + P.eave)) : y);
  for (const x of xs) {
    switch (support) {
      case 'rods': {
        const up = Math.min(1.3, D * 0.75), A: P3 = [x, y + t + up, 0.02], Z: P3 = [x, y + t, D - 0.12];
        g.use(s).tube([A, Z], g.hi ? 0.013 : 0.025, 6, false);
        if (g.close) { g.block(x - 0.06, x + 0.06, A[1] - 0.08, A[1] + 0.08, 0, 0.025, 0.005); g.block(x - 0.02, x + 0.02, Z[1], Z[1] + 0.05, Z[2] - 0.05, Z[2] + 0.05, 0); }
        break;
      }
      case 'brackets': {
        const d = D * 0.8, h = Math.min(0.6, d * 0.7), u0 = under(0.03), u1 = under(d);
        g.use(s).bar([x, u0 - h, 0.03], [x, u1 - 0.02, d], 0.035);
        g.bar([x, u0 - 0.02, 0.02], [x, u1 - 0.02, d + 0.03], 0.04);
        if (g.hi) g.block(x - 0.04, x + 0.04, u0 - h - 0.08, u0, 0, 0.025, 0);
        break;
      }
      case 'scroll': case 'knee': {
        const len = Math.min(0.7, D * 0.7), u = under(0);
        if (P.kind === 'shed' || !g.hi) { skin(g, s, 3).bar([x, u - len, 0.02], [x, under(len), len], post); break; }
        bracket(g.latheKit(s).frame(x, 0, 0, 1), support, u, len, g.close);
        g.m.style = 0;
        if (g.hi) skin(g, s, 2).block(x - 0.05, x + 0.05, u - len - 0.1, u, 0, 0.04, 0.005, 1, L | R | B);
        break;
      }
      case 'posts': {
        const d = D - w - 0.06;
        skin(g, s, 2).solidBox(x - w, x + w, P.ground - 0.1, under(d), d - w, d + w, 3, 1, 0.006);
        break;
      }
      default: { const never: never = support; return never; }
    }
  }
}

export function canopySolid(g: Pen, P: Plan) {
  if (P.support !== 'posts') return;
  const w = P.post / 2, d = P.D - w - 0.06;
  for (const x of [P.a + w + 0.08, P.b - w - 0.08]) g.solid(x - w, x + w, P.ground, P.y, d - w, d + w);
}

export function entryCanopy(h: Host, s0: number, s1: number, y: number, o: CanopyOpts = {}): CanopyFit {
  const f = frameOf(h), P = planCanopy(f, s0, s1, y, o);
  emit(f, o, (g) => canopyOn(g, P, o), (g) => canopySolid(g, P));
  return P.fit;
}
export type CanopyPlan = Plan;
