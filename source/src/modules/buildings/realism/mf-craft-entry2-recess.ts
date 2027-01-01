import { SURF, pt2 } from '../mesh.ts';
import { inMass, type Model, type Wall } from '../model.ts';
import { joinery } from './fvl/porch-kit/finish.ts';
import { B, L, MAT, R, T, archLine, clamp, emit, fin, frameOf, mannerOf, paint, tone, trimFor, type Common, type EntryFrame, type Finish, type Host, type P2, type Pen, type Surf } from './mf-craft-entry2-core.ts';
import { openWay } from './mf-craft-entry2-hook.ts';
import { fitOf } from './mf-craft-garage-core.ts';
import type { Profile } from './mf-parts-core.ts';
import { casingSec, pedimentOn, type PedimentKind } from './mf-parts-window.ts';

export interface SurroundOpts {
  kind?: 'plain' | 'moulded' | 'pilaster';
    w?: number; d?: number;
    frieze?: number;
  head?: 'none' | 'cornice' | PedimentKind;
  surf?: Finish;
}

export interface RecessOpts extends Common {
  depth?: number;
    width?: number; span?: [number, number];
    height?: number;
    arch?: number;
    splay?: number;
    lining?: Finish;
  back?: Finish; soffit?: Finish; floor?: Finish;
    lights?: number | [number, number];
    mat?: boolean | Finish;
  surround?: boolean | SurroundOpts;
    proud?: number;
    pier?: number; over?: number;
    walk?: boolean;
}

export interface RecessFit { s0: number; s1: number; floor: number; top: number; depth: number;   b0: number; b1: number; arch: number; sill: number;   stepped?: boolean }

export function recessOf(s0: number, s1: number, floor: number, top: number, o: RecessOpts, sill = floor): RecessFit {
  const depth = Math.max(0.05, o.depth ?? (o.proud || 1.2)), k = clamp(o.splay ?? 0, 0, (s1 - s0) / 3);
  return { s0, s1, floor, top, depth, b0: s0 + k, b1: s1 - k, arch: clamp(o.arch ?? 0, 0, Math.min((s1 - s0) / 2, (top - floor) * 0.5)), sill };
}

export function cutRecess(m: Model, w: Wall, Q: RecessFit, walk = true) {
  const q = m.masses[m.detail!.findIndex((d) => d.walls.includes(w))] ?? m.masses[0];
  const low = Math.min(Q.floor, Q.sill) + m.base, y0 = q.grounded && low <= q.y0 + 1.5 ? -1e4 : low, y1 = Q.top + m.base;
  fitOf(w).cuts.push({ s0: Q.s0, s1: Q.s1, y0, y1 });
  if (walk) openWay(w, { s0: Q.s0, s1: Q.s1, y0, y1 });
  return y0 === -1e4;
}

export function surroundOn(g: Pen, a: number, b: number, y0: number, y1: number, arch: number, o: SurroundOpts, dflt: Surf): number {
  const kind = o.kind ?? 'moulded', w = o.w ?? (kind === 'pilaster' ? 0.2 : 0.12), d = o.d ?? (kind === 'pilaster' ? 0.12 : 0.07), s = fin(o.surf, dflt);
  const use = (grain = 1) => (joinery(s) ? g.wood(s, grain) : g.use(s));
  const c = (a + b) / 2, spring = y1 - arch;
  use();
  if (arch > 0.02) {
    if (g.lod > 1) return y1 + w;
    const path: P2[] = [[a, y0], ...archLine(c, (b - a) / 2, spring, arch, g.close ? 16 : g.hi ? 10 : 6), [b, y0]];
    g.frameOn(path, kind === 'plain' || !g.hi ? [[0, 0], [0, d], [w, d], [w, 0]] : casingSec(w, d), false, 1, true);
    return y1 + w;
  }
  const head = o.head ?? (kind === 'pilaster' ? 'cornice' : 'none');
  if (kind === 'pilaster') {
    for (const [p, q] of [[a - w, a], [b, b + w]]) {
      use(2).box(p, q, y0, y1, 0, d, 0.008, L | R);
      if (g.hi) {
        g.box(p - 0.015, q + 0.015, y0, y0 + 0.22, 0, d + 0.02, 0.008, L | R | T);
        g.box(p - 0.02, q + 0.02, y1 - 0.1, y1, 0, d + 0.025, 0.008, L | R | B);
        if (g.close && w > 0.1) {
          const i = w * 0.25, lo = y0 + 0.36, hi = y1 - 0.24;
          g.use(tone(s, 0.93)).front(p + i, q - i, lo, hi, d + 0.003, 0.9, 0.7);
          g.use(tone(s, 0.75)).front(p + i, q - i, hi - 0.015, hi, d + 0.005);
        }
      }
    }
  } else {
    const sec: Profile = kind === 'plain' || !g.hi ? [[0, 0], [0, d], [w, d], [w, 0]] : casingSec(w, d);
    if (g.lod > 1) { g.front(a - w, a, y0, y1 + w, d); g.front(b, b + w, y0, y1 + w, d); g.front(a, b, y1, y1 + w, d); }
    else g.frameOn([[a, y0], [a, y1], [b, y1], [b, y0]], sec);
  }
  const y = kind === 'pilaster' ? y1 : y1 + w;
  if (head === 'none') return y;
  const fr = o.frieze ?? 0.2, p = a - w, q = b + w;
  use().box(p, q, y, y + fr, 0, d, 0.008, L | R | B, 0.92);
  const k = clamp(w / 0.16, 0.7, 1.5), h = 0.12 * k, out = 0.09 * k, F = y + fr;
  if (head === 'cornice') {
    g.wrap(p, q, d, [[0, F], [out * 0.3, F + h * 0.25], [out * 0.8, F + h * 0.4], [out, F + h * 0.7], [out, F + h], [0, F + h + 0.01]]);
    g.flat(p, q, F + h + 0.01, 0, d);
    return F + h;
  }
  const rise = (q - p) * (head === 'segmental' ? 0.16 : 0.2);
  pedimentOn(g, p - 0.08, q + 0.08, F, head, rise, Math.max(0.2, d + 0.12), s);
  return F + rise;
}

function backing(g: Pen, f: EntryFrame, Q: RecessFit, low: number, ao: number) {
  const q = f.k.mass, z = -Q.depth - 0.03, at = g.off + z, Y = f.base;
  if (at > -0.02 || !q || f.k.detail.hollows?.length) return;
  const y0 = Math.min(low, Q.floor - 0.5), y1 = Math.max(Q.top, Math.min(Q.top + 1.5, q.y1 - Y - 0.3));
  let a = 0.4, b = f.e.len - 0.4;
  const fit = f.wall?.fit;
  if (fit) {
    const shallow = (c: { s0: number; s1: number; y1: number }) => fit.panels.some((p) => p.s0 === c.s0 && p.s1 === c.s1 && p.y1 === c.y1 && p.depth > at + 0.02);
    for (const c of [...fit.cuts.filter((c) => !c.coat && !shallow(c))]) {
      if (Math.abs(c.s0 - Q.s0) < 0.01 && Math.abs(c.s1 - Q.s1) < 0.01) continue;
      if (c.y1 - Y < y0 || c.y0 - Y > y1) continue;
      if (c.s1 <= Q.s0 + 0.01) a = Math.max(a, c.s1 + 0.2); else if (c.s0 >= Q.s1 - 0.01) b = Math.min(b, c.s0 - 0.2);
    }
  }
  const inside = (s: number) => { const p = pt2(f.e, s, at - 0.3); return inMass(q, p[0], p[1]); };
  while (a < Q.s0 && !inside(a)) a += 1;
  while (b > Q.s1 && !inside(b)) b -= 1;
  g.front(Math.min(a, Q.s0), Math.max(b, Q.s1), Math.min(y0, y1 - 3.2), y1, z, ao);
}

export function recessOn(g: Pen, f: EntryFrame, Q: RecessFit, o: RecessOpts, deep = true, fill?: { s0: number; s1: number; y1: number }) {
  const { s0, s1, b0, b1, floor, top, depth, arch } = Q, z = -depth, spring = top - arch, low = deep ? Math.min(floor, Q.sill) - 1.6 : Q.sill;
  const wall = fin(o.surf, f.style.wall), lining = fin(o.lining, wall), back = fin(o.back, lining);
  const how = mannerOf(f.k.model, f.style), under = fin(o.soffit, arch || depth < 0.5 ? lining : paint(0xd9d5cc)), pave = fin(o.floor, MAT.concrete, SURF.concrete);
  const dark = clamp(0.95 - depth * 0.25, 0.45, 0.9), c = (s0 + s1) / 2;
  const coat = (s: Surf) => (joinery(s) ? g.wood(s) : g.use(s));

  coat(lining);
  const foot = Math.min(floor, Q.sill) - 0.05;
  g.lit([s0, foot, 0, s0, spring, 0, b0, spring, z, b0, foot, z], [1, 0, 0.35], [1, 0, 0.1], 1, dark);
  g.lit([s1, foot, 0, s1, spring, 0, b1, spring, z, b1, foot, z], [-1, 0, 0.35], [-1, 0, 0.1], 1, dark);
  if (g.lod < 2) { g.use(back); backing(g, f, Q, low, dark); }
  coat(back);
  if (fill && g.lod < 2) {
    g.front(b0, fill.s0, foot, spring, z, dark, dark * 0.85); g.front(fill.s1, b1, foot, spring, z, dark, dark * 0.85);
    g.front(Math.max(b0, fill.s0), Math.min(b1, fill.s1), fill.y1, spring, z, dark, dark * 0.8);
    if (foot < floor - 0.06 || Q.stepped) g.front(Math.max(b0, fill.s0), Math.min(b1, fill.s1), foot, floor, z, dark);
  } else g.front(b0, b1, foot, spring, z, dark, dark * 0.85);

  if (arch > 0.02) {
    const n = g.close ? 16 : g.hi ? 10 : g.lod > 1 ? 4 : 6, A = archLine(c, (s1 - s0) / 2, spring, arch, n), Z = archLine(c, (b1 - b0) / 2, spring, arch, n);
    g.use(wall);
    for (let i = 0; i < n; i++) g.quad([A[i][0], A[i][1], 0, A[i + 1][0], A[i + 1][1], 0, A[i + 1][0], top, 0, A[i][0], top, 0], 0, 0, 1);
    coat(back).face(Z.map(([s, y]) => [s, y, z]), [0, 0, 1], dark * 0.85);
    coat(under);
    for (let i = 0; i < n; i++) {
      const mx = (A[i][0] + A[i + 1][0]) / 2 - c, my = (A[i][1] + A[i + 1][1]) / 2 - spring;
      g.lit([A[i][0], A[i][1], 0, A[i + 1][0], A[i + 1][1], 0, Z[i + 1][0], Z[i + 1][1], z, Z[i][0], Z[i][1], z], [-mx, -my, 0.4 * arch], [-mx, -my - 0.01, 0], 0.95, dark);
    }
  } else (under.s === SURF.wood ? g.boards(under, 3) : coat(under)).lit([b0, top, z, b1, top, z, s1, top, 0, s0, top, 0], [0, -0.85, 0.55], [0, -1, 0], dark, 0.95);

  g.use(pave);
  if (!Q.stepped) g.quad([b0, floor, z, b1, floor, z, s1, floor, 0, s0, floor, 0], 0, 1, 0, dark, 1);
  g.front(s0, s1, low, floor, 0, 0.8, 0.95);
  if (o.mat && !Q.stepped && g.hi && depth > 0.5) {
    const m = fin(o.mat === true ? undefined : o.mat, paint(0x3a3836)), mw = Math.min((b1 - b0) / 2 - 0.1, fill ? (fill.s1 - fill.s0) / 2 : 1.2), mc = fill ? (fill.s0 + fill.s1) / 2 : c;
    g.use(m).flat(mc - mw, mc + mw, floor + 0.008, z + 0.2, Math.min(-0.1, z + 1.4), 1, dark, 0.9);
  }
  const [across, rows] = Array.isArray(o.lights) ? o.lights : [o.lights ?? (depth >= 0.7 && !arch ? Math.max(1, Math.round((b1 - b0) / 1.6)) : 0), 1];
  for (let i = 0; i < across; i++) for (let j = 0; j < rows; j++) g.downlight(b0 + ((b1 - b0) * (i + 0.5)) / across, top, z + (depth * (j + 0.5)) / rows);
  if (o.proud) {
    const p = o.pier ?? 0.45, h = top + (o.over ?? 0.3), z0 = -o.proud;
    g.use(wall);
    g.front(s0 - p, s0, low, h, 0, 0.85, 1); g.front(s1, s1 + p, low, h, 0, 0.85, 1); g.front(s0, s1, top, h, 0);
    g.side(s0 - p, low, h, z0, 0, -1, 0.8, 1); g.side(s1 + p, low, h, z0, 0, 1, 0.8, 1);
    g.flat(s0 - p, s1 + p, h, z0, 0);
  }
  if (o.surround) surroundOn(g, s0, s1, floor, top, arch, o.surround === true ? {} : o.surround, trimFor(f.style, how));
}

export function recessSolid(g: Pen, Q: RecessFit, o?: RecessOpts) {
  if (o?.proud) { const p = o.pier ?? 0.45; g.solid(Q.s0 - p, Q.s0, Q.floor - 1, Q.top, -o.proud, 0); g.solid(Q.s1, Q.s1 + p, Q.floor - 1, Q.top, -o.proud, 0); }
  const { s0, s1, b0, b1, floor, top } = Q, z = -Q.depth, low = Math.min(floor, Q.sill) - 1.6;
  g.quad([s0, low, 0, s0, top, 0, b0, top, z, b0, low, z], 1, 0, 0);
  g.quad([s1, low, 0, s1, top, 0, b1, top, z, b1, low, z], -1, 0, 0);
  g.front(b0, b1, low, top, z);
  if (!Q.stepped) { g.quad([b0, floor, z, b1, floor, z, s1, floor, 0, s0, floor, 0], 0, 1, 0); g.front(s0, s1, low, floor, 0); }
  g.flat(s0, s1, top, z, 0, -1);
}

export function entryRecess(h: Host, Q: RecessFit, o: RecessOpts = {}) {
  const f = frameOf(h);
  return emit(f, o.proud ? { ...o, o: (o.o ?? 0) + o.proud } : o, (g) => recessOn(g, f, Q, o), (g) => recessSolid(g, Q, o));
}

export function entrySurround(h: Host, s0: number, s1: number, y0: number, y1: number, o: SurroundOpts & { o?: number; arch?: number } = {}) {
  const f = frameOf(h);
  let top = y1;
  emit(f, o, (g) => { top = surroundOn(g, s0, s1, y0, y1, o.arch ?? 0, o, trimFor(f.style, mannerOf(f.k.model, f.style))); });
  return top;
}
