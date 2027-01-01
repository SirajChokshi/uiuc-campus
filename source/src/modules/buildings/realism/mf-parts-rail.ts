import type { P3 } from '../mesh.ts';
import type { KitWall, Surf } from './mf-site-kit.ts';
import { L, MAT, R, Section, T, paint, part, type Brush, type P2, type PartOpts } from './mf-parts-core.ts';
import { corbel, defaultTrim } from './mf-parts-mould.ts';

export type RailKind = 'picket' | 'ornamental' | 'glass' | 'cable' | 'baluster' | 'pipe' | 'wood';
export interface RailOpts extends PartOpts { kind?: RailKind; h?: number;   pitch?: number }

const BALUSTER: P2[] = [[0.065, 0], [0.055, 0.1], [0.095, 0.3], [0.09, 0.44], [0.045, 0.78], [0.045, 0.86], [0.07, 1]];
const LEAN_BALUSTER: P2[] = [[0.07, 0], [0.1, 0.35], [0.045, 0.8], [0.07, 1]];
const GLASS = paint(0x8aa0a6, MAT.glass.s);

export function railOn(g: Brush, path: P3[], o: RailOpts, fallback: Surf) {
  const kind = o.kind ?? 'picket', H = o.h ?? 1.05;
  const s = o.surf ?? (kind === 'baluster' ? fallback : kind === 'wood' ? MAT.white : kind === 'cable' || kind === 'pipe' ? MAT.steel : MAT.iron);
  for (let i = 0; i + 1 < path.length; i++) {
    const a = path[i], b = path[i + 1], len = Math.hypot(b[0] - a[0], b[2] - a[2]);
    if (len < 0.05) continue;
    const A = (t: number, h: number): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + h, a[2] + (b[2] - a[2]) * t];
    const ts = (b[0] - a[0]) / len, to = (b[2] - a[2]) / len, ns = -to, no = ts;
    const panel = (t0: number, t1: number, h0: number, h1: number) => { const p = [A(t0, h0), A(t1, h0), A(t1, h1), A(t0, h1)]; g.face(p, [ns, 0, no]); g.face(p, [-ns, 0, -no]); };
    const bays = Math.max(1, Math.round(len / (o.pitch ?? (kind === 'baluster' ? 3 : kind === 'wood' ? 2 : 1.6))));
    const posts = (w: number, h1 = H) => { for (let j = i ? 1 : 0; j <= bays; j++) g.bar(A(j / bays, 0), A(j / bays, h1), w); };
    const picket = (t: number, h0: number, h1: number, w: number) => {
      if (g.close) { g.bar(A(t, h0), A(t, h1), w); return; }
      const p = A(t, 0); g.strip(p[0], p[1] + h0, p[1] + h1, p[2], w * 1.8, ns, no);
    };
    g.use(s);
    if (kind === 'baluster') {
      g.bar(A(0, H - 0.07), A(1, H - 0.07), 0.26, 0.14, 1, true);
      g.bar(A(0, 0.07), A(1, 0.07), 0.24, 0.14, 1, true);
      if (!g.hi) { g.use(s, 0.8).bar(A(0, H / 2), A(1, H / 2), 0.12, H - 0.28); continue; }
      if (g.close) g.bar(A(0, H - 0.16), A(1, H - 0.16), 0.2, 0.04);
      for (let j = i ? 1 : 0; j <= bays; j++) {
        const p = A(j / bays, 0);
        g.cube(p[0] - 0.15, p[0] + 0.15, p[1], p[1] + H + 0.02, p[2] - 0.15, p[2] + 0.15, 0.015, L | R | T);
        if (g.close) g.cube(p[0] - 0.18, p[0] + 0.18, p[1] + H + 0.02, p[1] + H + 0.08, p[2] - 0.18, p[2] + 0.18, 0.012);
      }
      const span = len / bays - 0.3, n = Math.max(1, Math.round(span / 0.28)), hh = H - (g.close ? 0.32 : 0.28), prof = g.close ? BALUSTER : LEAN_BALUSTER;
      for (let j = 0; j < bays; j++) for (let q = 0; q < n; q++) {
        const p = A((j * (len / bays) + 0.15 + ((q + 0.5) * span) / n) / len, 0.14);
        g.lathe(p[0], p[2], prof.map(([r, y]): P2 => [r, p[1] + y * hh]), g.close ? 7 : 4);
      }
      continue;
    }
    if (g.lod > 1) { if (kind === 'glass' || kind === 'wood') { g.use(kind === 'glass' ? GLASS : s); panel(0, 1, 0.1, H); } continue; }
    if (kind === 'glass') {
      g.use(o.surf ?? MAT.steel).bar(A(0, H), A(1, H), 0.05, 0.04);
      if (g.hi) g.bar(A(0, 0.05), A(1, 0.05), 0.07, 0.1);
      g.use(GLASS);
      for (let j = 0; j < bays; j++) { const e = g.hi ? 0.012 / len : 0; panel(j / bays + e, (j + 1) / bays - e, 0.1, H - 0.02); }
      continue;
    }
    if (!g.hi) {
      g.bar(A(0, H), A(1, H), 0.05); g.bar(A(0, H * 0.5), A(1, H * 0.5), 0.035);
      posts(0.05);
      continue;
    }
    if (kind === 'pipe') {
      g.tube([A(0, H), A(1, H)], 0.024); g.tube([A(0, H / 2), A(1, H / 2)], 0.02, 6, false);
      for (let j = i ? 1 : 0; j <= bays; j++) g.tube([A(j / bays, 0), A(j / bays, H)], 0.024, 6, false);
      continue;
    }
    if (kind === 'cable') {
      g.bar(A(0, H), A(1, H), 0.07, 0.04); posts(0.045);
      if (g.close) for (let j = 1; j < 9; j++) g.bar(A(0, (H * j) / 9), A(1, (H * j) / 9), 0.008);
      else for (let j = 1; j < 4; j++) g.bar(A(0, (H * j) / 4), A(1, (H * j) / 4), 0.015);
      continue;
    }
    if (kind === 'wood') {
      g.bar(A(0, H), A(1, H), 0.12, 0.045); g.bar(A(0, 0.12), A(1, 0.12), 0.08, 0.04); posts(0.1, H + 0.06);
      const n = Math.round(len / 0.14);
      for (let j = 1; j < n; j++) picket(j / n, 0.12, H, 0.04);
      continue;
    }
    g.bar(A(0, H), A(1, H), 0.05, 0.035); g.bar(A(0, 0.1), A(1, 0.1), 0.03); posts(0.045);
    const orn = kind === 'ornamental', top = orn ? H - 0.2 : H;
    if (orn) g.bar(A(0, top), A(1, top), 0.03);
    if (!orn || !g.close) {
      const n = Math.max(2, Math.round(len / (g.close ? 0.12 : 0.2)));
      for (let j = 0; j < n; j++) picket((j + 0.5) / n, 0.1, H, 0.018);
      continue;
    }
    const n = Math.max(2, Math.round(len / 0.2));
    for (let j = 0; j < n; j++) {
      if (j) picket(j / n, 0.1, top, 0.018);
      const c = A((j + 0.5) / n, H - 0.1), r = Math.min(0.085, len / n / 2 - 0.005), ring: P3[] = [];
      for (let q = 0; q <= 8; q++) { const an = (q / 8) * 6.2832, u = Math.cos(an) * r; ring.push([c[0] + ts * u, c[1] + Math.sin(an) * r, c[2] + to * u]); }
      g.tube(ring, 0.009, 3, false);
      picket((j + 0.5) / n, 0.1, top, 0.014);
    }
  }
}

function bounds(path: P3[], H: number): [number, number, number, number, number, number] {
  const c = (i: number) => path.map((p) => p[i]);
  return [Math.min(...c(0)), Math.max(...c(0)), Math.min(...c(1)), Math.max(...c(1)) + H, Math.min(...c(2)), Math.max(...c(2))];
}
function railSolid(g: Brush, path: P3[], H: number) {
  for (let i = 0; i + 1 < path.length; i++) {
    const a = path[i], b = path[i + 1], p: P3[] = [a, b, [b[0], b[1] + H, b[2]], [a[0], a[1] + H, a[2]]], n: P3 = [-(b[2] - a[2]), 0, b[0] - a[0]];
    g.face(p, n); g.face(p, [-n[0], 0, -n[2]]);
  }
}

export function railing(w: KitWall, path: P3[], o: RailOpts = {}) {
  const H = o.h ?? 1.05;
  return part(w, bounds(path, H), o, (g) => railOn(g, path, o, defaultTrim(w)), (g) => railSolid(g, path, H));
}
export function balustrade(w: KitWall, s0: number, s1: number, y: number, o: RailOpts & { out?: number } = {}) {
  const z = o.out ?? -0.15;
  return railing(w, [[s0, y, z], [s1, y, z]], { kind: 'baluster', h: 0.95, ...o });
}

export function balcony(w: KitWall, s0: number, s1: number, y: number, o: RailOpts & { depth?: number; slab?: Surf; thick?: number; brackets?: boolean } = {}) {
  const D = o.depth ?? 1.3, t = o.thick ?? 0.18, e = o.kind === 'baluster' ? 0.16 : 0.06, path: P3[] = [[s0 + e, y, 0], [s0 + e, y, D - e], [s1 - e, y, D - e], [s1 - e, y, 0]];
  return part(w, [s0, s1, y - t, y + 1, 0, D], o, (g) => {
    const sl = o.slab ?? MAT.concrete;
    g.use(sl);
    if (g.hi) {
      g.wrap(s0, s1, D - 0.03, new Section(y - t).out(0.01).add('chamfer', 0.02, 0.02).up(t - 0.04).add('chamfer', 0.02, -0.02).close(0));
      g.face([[s0, y, 0], [s1, y, 0], [s1, y, D - 0.03], [s0, y, D - 0.03]], [0, 1, 0]);
      g.face([[s0, y - t, 0], [s1, y - t, 0], [s1, y - t, D - 0.03], [s0, y - t, D - 0.03]], [0, -1, 0], 0.75);
    } else g.block(s0, s1, y - t, y, 0, D, 0);
    if (o.brackets && g.lod < 2) for (const x of [s0 + 0.3, s1 - 0.3]) corbel(g, x, y - t - 0.6, y - t, D * 0.75, 0.16);
    railOn(g, path, o, defaultTrim(w));
  }, (g) => { g.solid(s0, s1, y - t, y, 0, D); railSolid(g, path, o.h ?? 1.05); });
}

export function fireEscape(w: KitWall, s0: number, s1: number, floors: number[], o: PartOpts & { depth?: number } = {}) {
  if (!floors.length) return false;
  const D = o.depth ?? 1.2, F = [...floors].sort((a, b) => a - b), run = Math.min(s1 - s0 - 1.4, 3.2), c = (s0 + s1) / 2;
  return part(w, [s0, s1, F[0] - 0.1, F[F.length - 1] + 1, 0, D], o, (g) => {
    const s = o.surf ?? paint(0x2b2a29, MAT.iron.s);
    F.forEach((y, i) => {
      g.use(s);
      const rail: P3[] = [[s0, y, 0], [s0, y, D], [s1, y, D], [s1, y, 0]];
      if (!g.hi) g.block(s0, s1, y - 0.08, y, 0, D, 0);
      else {
        for (let k = 0; k < 3; k++) g.bar([rail[k][0], y - 0.05, rail[k][2]], [rail[k + 1][0], y - 0.05, rail[k + 1][2]], 0.05, 0.1);
        const gap = g.close ? 0.12 : 0.3;
        for (let z = 0.1; z < D - 0.05; z += gap) g.bar([s0, y - 0.02, z], [s1, y - 0.02, z], gap * 0.6, 0.025);
        for (let x = s0 + 0.2; x <= s1; x += Math.max(1.5, (s1 - s0 - 0.4) / 3)) g.bar([x, y - 0.9, 0], [x, y - 0.08, D - 0.05], 0.04);
      }
      railOn(g, rail, { kind: 'picket', h: 0.95, surf: s, pitch: 1.2 }, s);
      g.use(s);
      if (i + 1 < F.length && run > 1) {
        const y2 = F[i + 1], dir = i % 2 ? -1 : 1, x0 = c - (dir * run) / 2, x1 = c + (dir * run) / 2, z0 = D - 0.7, z1 = D - 0.12;
        for (const z of [z0, z1]) g.bar([x0, y, z], [x1, y2, z], 0.03, 0.16);
        if (g.hi) {
          const n = Math.round((y2 - y) / (g.close ? 0.22 : 0.4));
          for (let k = 1; k < n; k++) { const t = k / n, x = x0 + (x1 - x0) * t, v = y + (y2 - y) * t; g.bar([x, v, z0], [x, v, z1], 0.16, 0.025); }
          g.bar([x0, y + 0.85, z0], [x1, y2 + 0.85, z0], 0.03);
          g.bar([x0, y, z0], [x0, y + 0.85, z0], 0.03);
        } else g.bar([x0, y, (z0 + z1) / 2], [x1, y2, (z0 + z1) / 2], z1 - z0, 0.05);
      }
    });
    if (g.lod < 2) {
      const x = s1 - 0.5, y = F[0], z = D - 0.3, lo = Math.max(w.bottom + 1.8, y - 2.2);
      g.use(s);
      for (const k of [-0.22, 0.22]) g.bar([x + k, lo, z], [x + k, y + 0.9, z], 0.03);
      if (g.close) for (let v = lo + 0.2; v < y + 0.9; v += 0.3) g.bar([x - 0.22, v, z], [x + 0.22, v, z], 0.02);
    }
  });
}
