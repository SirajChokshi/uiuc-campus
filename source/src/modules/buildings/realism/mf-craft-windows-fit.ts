import { SURF, mixc, type Surf } from '../mesh.ts';
import { ALL, B, L, R } from './facades-mesh.ts';
import { paint, type Box, type Glazier } from './mf-craft-windows-core.ts';
import { HANG, SLATS } from './mf-craft-windows-slats.ts';

export interface CoolerOpts {
  at?: number;
  width?: number; h?: number;
  d?: number;
  side?: number;
  fill?: number;
  surf?: Surf | number; fillSurf?: Surf | number;
}

const BODY = paint(0xd9d6cc), FILLER = paint(0xdedbd2);
const as = (v: Surf | number | undefined, d: Surf) => (v === undefined ? d : typeof v === 'number' ? paint(v) : v);

export function cooler(P: Glazier, r: Box, g: number, f: number, o: CoolerOpts = {}): number {
  const W = r.s1 - r.s0, H = r.y1 - r.y0;
  const w = Math.min(o.width ?? 0.52, W - 0.02), h = Math.min(o.h ?? 0.34, H - 0.02);
  const side = o.side ?? 0, slack = Math.max(0, (W - w) / 2 - 0.02), c = (r.s0 + r.s1) / 2 + side * slack;
  const a = c - w / 2, b = c + w / 2, y0 = r.y0 + 0.005, y1 = y0 + h, top = Math.min(r.y1, o.fill ? r.y0 + o.fill : y1 + 0.02);
  const out = Math.max(g + (o.d ?? 0.36), Math.min(0.22, g + 0.6)), body = as(o.surf, BODY), filler = as(o.fillSurf, FILLER);
  if (P.tier === 0) return top;
  if (P.tier === 1) {
    P.use(body).block(a, b, y0, y1, 0, Math.max(0.15, out), 0, 1, B);
    return top;
  }
  P.use(filler, 0.95).front(r.s0, r.s1, r.y0, top, Math.max(g + 0.006, f - 0.02), 0.85, 0.8);
  P.use(body);
  if (P.tier === 2) {
    P.block(a, b, y0, y1, g, out, 0, 1, ALL, 0.8);
    P.use(paint(mixc(body.c, 0x3c3e40, 0.4))).front(a + 0.04, b - 0.04, y0 + 0.04, y1 - 0.04, out + 0.006);
    return top;
  }
  P.block(a, b, y0, y1, g, out, 0.014, 1, ALL, 0.75);
  const ga = a + 0.035, gb = b - 0.035, lo = y0 + 0.04, hi = y1 - 0.04;
  P.use(paint(mixc(body.c, 0x3c3e40, 0.55))).front(ga, gb, lo, hi, out + 0.004, 0.85);
  P.use(paint(mixc(body.c, 0x3c3e40, 0.22)));
  const n = 6, pitch = (hi - lo) / n;
  for (let i = 0; i < n; i++) {
    const y = lo + (i + 0.5) * pitch;
    P.quad([ga, y - pitch * 0.25, out + 0.012, gb, y - pitch * 0.25, out + 0.012, gb, y + pitch * 0.25, out + 0.006, ga, y + pitch * 0.25, out + 0.006], 0, 0.6, 1, 0.95);
  }
  P.front(c - 0.01, c + 0.01, lo, hi, out + 0.014);
  P.use(paint(mixc(body.c, 0x55575a, 0.5), SURF.louver));
  const z0 = Math.max(g + 0.08, out - 0.26), z1 = out - 0.07;
  for (const [x, k] of [[a - 0.003, -1], [b + 0.003, 1]]) P.quad([x, y0 + 0.07, z0, x, y0 + 0.07, z1, x, y1 - 0.07, z1, x, y1 - 0.07, z0], k, 0, 0, 0.9);
  if (out > 0.12) {
    P.use(paint(0x6c6e70, SURF.metal));
    for (const x of [a + 0.08, b - 0.08]) P.block(x - 0.012, x + 0.012, y0 - 0.02, y0, Math.max(g, 0), out - 0.06, 0, 0.9, L | R | B);
  }
  return top;
}

export function blinds(P: Glazier, r: Box, g: number, drop: number, surf: Surf, ao = 0.8, side = 0) {
  if (drop < 0.05 || P.tier === 0) return;
  const seen = paint(mixc(surf.c, 0x4a5258, 0.3), surf.s);
  if (side) { vanes(P, r, g, Math.min(1, drop), seen, ao, side); return; }
  const H = (r.y1 - r.y0) * Math.min(1, drop), y0 = r.y1 - H;
  P.use(seen, 0.8).front(r.s0, r.s1, y0, r.y1, g + 0.004, ao, ao * 0.8);
  if (P.tier < 3) return;
  P.use(seen, 0.72);
  const n = Math.max(2, Math.min(8, Math.round(H / 0.1))), p = H / n;
  for (let i = 0; i < n; i++) P.front(r.s0, r.s1, y0 + (i + 0.5) * p, y0 + (i + 0.8) * p, g + 0.008, ao * 0.95);
  P.use(seen, 0.9).front(r.s0, r.s1, y0, y0 + 0.025, g + 0.012, ao);
}

function vanes(P: Glazier, r: Box, g: number, draw: number, seen: Surf, ao: number, side: number) {
  const W = (r.s1 - r.s0) * draw, s0 = side < 0 ? r.s0 : r.s1 - W, s1 = s0 + W;
  P.use(seen, 0.8).front(s0, s1, r.y0, r.y1, g + 0.004, ao, ao * 0.85);
  if (P.tier < 2) return;
  const rail = Math.min(0.04, (r.y1 - r.y0) * 0.1), top = r.y1 - rail;
  P.use(seen, 0.9).front(r.s0, r.s1, top, r.y1, g + 0.012, ao);
  if (P.tier < 3) return;
  const n = Math.max(2, Math.min(14, Math.round(W / 0.09))), p = W / n;
  P.use(seen, 0.72);
  for (let i = 0; i < n; i++) { const x = s0 + (i + 0.55) * p; P.front(x, x + p * 0.35, r.y0, top, g + 0.008, ao * 0.95); }
}

export function slats(P: Glazier, r: Box, g: number, drop: number, surf: Surf, ao = 0.8, tuck = 0) {
  if (drop < 0.05 || P.tier === 0) return;
  const H = (r.y1 - r.y0) * Math.min(1, drop), y0 = r.y1 - H, y1 = r.y1 + tuck, a = r.s0 - tuck, b = r.s1 + tuck, mid = (a + b) / 2, o = g + 0.004;
  if (H < 0.05 || b - a < 0.05) return;
  P.use(paint(mixc(surf.c, 0x4a5258, 0.3)), 0.8);
  P.m.style = SLATS; P.m.bay = -(HANG + H);
  const at = (s: number, y: number, k: number) => P.v(s, y, o, 0, 0, 1, k, s - mid, y - y0);
  P.m.q(at(a, y0, ao), at(b, y0, ao), at(b, y1, ao * 0.8), at(a, y1, ao * 0.8));
  P.m.style = 0; P.m.bay = 0;
}

export function spans(cells: Box[], solid: Box[]): Box[] {
  if (cells.length < 2) return cells;
  const all = { s0: Math.min(...cells.map((c) => c.s0)), s1: Math.max(...cells.map((c) => c.s1)), y0: Math.min(...cells.map((c) => c.y0)), y1: Math.max(...cells.map((c) => c.y1)) };
  const E = 0.01, GAP = 0.3, same = (p: number, q: number) => Math.abs(p - q) < E;
  if (!solid.some((s) => s.s0 < all.s1 - E && s.s1 > all.s0 + E && s.y0 < all.y1 - E && s.y1 > all.y0 + E)) return [all];
  const join = (list: Box[], up: boolean) => {
    const [lo, hi, a, b] = up ? (['y0', 'y1', 's0', 's1'] as const) : (['s0', 's1', 'y0', 'y1'] as const), out: Box[] = [];
    for (const c of [...list].sort((p, q) => p[lo] - q[lo])) {
      const prev = out.find((p) => same(p[a], c[a]) && same(p[b], c[b]) && c[lo] - p[hi] < GAP);
      if (prev) prev[hi] = c[hi]; else out.push({ ...c });
    }
    return out;
  };
  return join(join(join(cells, false), true), false);
}
