import type { XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import type { Item } from '../furnish.ts';
import { luma } from '../gen/brands-art.ts';
import { foot } from '../gen/spacing.ts';
import { clamp, inPoly, inset, overlaps, rCenter, rd, rw, segDist, type Rect } from '../geom.ts';
import { shade, type Mat, type Mesher } from '../mesher.ts';
import { chords, disc } from '../ornament.ts';
import { HALF, type Plan, type PRoom } from '../plan.ts';
import type { Room } from './tpl-fixtures-room.ts';

export type Infill = 'slats' | 'lattice' | 'glazed' | 'iron';
export interface Joinery { infill: Infill; wood: number; base: number; baseMat: Mat; trim: number }

export interface Division {
  room: number; alongX: boolean; at: number; from: number; to: number;
  y: number;
  deep: boolean;
  screens: [number, number][];
  way: [number, number];
  look: Joinery;
  blocks: Item[];
}

export const BLOCK = 'eatery_divider';
const THICK = 0.2, BASE = 1.0;

const point = (alongX: boolean, u: number, v: number): XZ => (alongX ? [u, v] : [v, u]);
const box = (alongX: boolean, u0: number, u1: number, v0: number, v1: number): Rect => (alongX ? { x0: u0, x1: u1, z0: v0, z1: v1 } : { x0: v0, x1: v1, z0: u0, z1: u1 });
export const alongOf = (d: { alongX: boolean }, p: XZ) => (d.alongX ? p[0] : p[1]);

export function baysFor(r: PRoom, plan: Plan): number {
  const L = Math.max(rw(r.inner), rd(r.inner)), W = Math.min(rw(r.inner), rd(r.inner));
  if (L < 13 || W < 3.8 || W > 15 || r.h < 2.6) return 1;
  if (L < W * 1.8 && !(r.area > 220 && L > 18 && L > W * 1.5)) return 1;
  const shape = r.src.space?.ceilingShape;
  if ((shape && !/^(flat|beams|joists|exposed)$/.test(shape)) || /sky|glass|dome|vault/.test(plan.ceilOf(r))) return 1;
  return clamp(Math.round(L / clamp(W * 1.3, 9, 12)), 2, 4);
}

function endAt(r: PRoom, p: XZ, y: number): { face: number; door: boolean; glass: boolean; none: boolean } {
  for (const w of r.walls) {
    const s = segDist(p[0], p[1], w.a, w.b);
    if (s.d > 0.15) continue;
    const t = s.t * w.len, near = (pad: number, win: boolean) => w.cuts.some((c) => (c.kind === 'window') === win && c.t0 < t + pad && c.t1 > t - pad);
    return { face: w.left < 0 || w.right < 0 ? 0 : HALF, door: near(0.7, false), glass: near(0.2, true),
      none: !!w.gap || w.cuts.some((c) => c.kind !== 'window' && c.t0 < t + 0.2 && c.t1 > t - 0.2 && (c.kind === 'open' || c.y1 > y - 0.05)) };
  }
  return { face: 0, door: false, glass: false, none: true };
}

function block(r: PRoom, alongX: boolean, at: number, [a, b]: [number, number], h: number): Item {
  const [x, z] = point(alongX, at, (a + b) / 2);
  return { kind: 'custom', src: BLOCK, x, z, y: 0, yaw: alongX ? yawFromDir(1, 0) : 0, w: b - a, h, d: THICK, solid: true, tint: 0, room: r.i };
}

export function divide(R: Room, look: Joinery, joined: (blocks: Item[]) => boolean = () => R.joined()): Division[] {
  const r = R.r, n = baysFor(r, R.f.plan);
  if (n < 2) return [];
  const I = r.inner, alongX = rw(I) >= rd(I), u0 = alongX ? I.x0 : I.z0, L = alongX ? rw(I) : rd(I), W = alongX ? rd(I) : rw(I);
  const mid = alongX ? rCenter(I)[1] : rCenter(I)[0], step = L / n, out: Division[] = [], all: Item[] = [];
  const y = clamp(r.h - 0.5, 2.35, 2.9), deep = r.h - y < 1.3;
  const door = R.door ? (alongX ? R.door.at[1] : R.door.at[0]) : mid;
  let lean = door < mid ? -1 : 1;

  for (let k = 1; k < n; k++) {
    let best: { d: Division; score: number; side: number } | undefined;
    for (const off of [0, 0.5, -0.5, 1, -1, 1.5, -1.5, 2.2, -2.2]) {
      if (Math.abs(off) > step * 0.3) continue;
      const at = u0 + k * step + off;
      const span = chords(r.poly, at, alongX).find(([a, b]) => a < mid && b > mid);
      if (!span) continue;
      const e0 = endAt(r, point(alongX, at, span[0]), y), e1 = endAt(r, point(alongX, at, span[1]), y);
      const from = span[0] + e0.face, to = span[1] - e1.face, S = to - from;
      if (S < 3.6 || S > Math.max(W * 1.5, W + 3) || S > 17) continue;
      if (![-2, 2].every((o) => [0.25, 0.5, 0.75].every((f) => inPoly(r.poly, ...point(alongX, at + o, from + S * f))))) continue;
      const band = box(alongX, at - 2.6, at + 2.6, from, to);
      if (R.items.some((i) => i.solid && /counter|display_case|back_bar|lectern/.test(i.kind) && overlaps(foot(i), band))) continue;
      const gap = clamp(S * 0.3, 1.7, 2.8), most = clamp(S * 0.42, 1.4, 3.6);
      const tries: [number, number][] = S < 6.2
        ? [[lean < 0 ? from : to - gap, lean], [lean < 0 ? to - gap : from, -lean], [(from + to - gap) / 2, lean]]
        : [[(from + to - gap) / 2, lean], [from + S * 0.36 - gap / 2, -1], [from + S * 0.64 - gap / 2, 1], [from, -1], [to - gap, 1]];
      tries.forEach(([w0, side], i) => {
        const way: [number, number] = [w0, w0 + gap];
        const pass = box(alongX, at - 1.1, at + 1.1, way[0] + 0.2, way[1] - 0.2);
        if (R.taken.some((q) => overlaps(q, pass))) return;
        const screens: [number, number][] = [];
        let score = -Math.abs(off) * 0.5 - i * 0.4;
        for (const [a, b, e, low] of [[from, way[0], e0, true], [way[1], to, e1, false]] as [number, number, typeof e0, boolean][]) {
          let len = Math.min(b - a, most);
          if (len < 0.9) continue;
          const cut = e.door || e.none;
          if (cut) len = Math.min(len, b - a - 1.2);
          const fits = (s: [number, number]) => {
            const q = box(alongX, at - THICK / 2, at + THICK / 2, s[0] + 0.1, s[1] - 0.1), room = box(alongX, at - 0.7, at + 0.7, s[0], s[1]);
            return !R.held.some((h) => overlaps(h, q)) && !R.steps.some((h) => overlaps(h, q)) && !R.taken.some((h) => overlaps(h, room));
          };
          const alone = (low ? e1 : e0).none && (low ? way[1] : way[0]) === (low ? to : from);
          for (; len >= 0.9; len -= 0.4) {
            const s: [number, number] = low !== alone ? [b - len, b] : [a, a + len];
            if (!fits(s)) continue;
            screens.push(s);
            score += len + (len >= b - a - 0.01 ? (e.glass ? -0.8 : 0.6) : 0);
            break;
          }
        }
        if (!screens.length) return;
        const a = e0.none ? screens[0][0] : from, b = e1.none ? screens[screens.length - 1][1] : to;
        if (a > from || b < to) score -= a > way[0] - 0.01 || b < way[1] + 0.01 ? 1.2 : 0.5;
        if (best && score <= best.score) return;
        const blocks = screens.map((s) => block(r, alongX, at, s, y));
        best = { score, side, d: { room: r.i, alongX, at, from: a, to: b, y, deep, screens, way, look, blocks } };
      });
      if (best && best.score > 2) break;
    }
    if (!best) continue;
    R.divisions = [...out, best.d];
    if (!joined([...all, ...best.d.blocks])) { R.divisions = out.slice(); continue; }
    const d = best.d;
    out.push(d); all.push(...d.blocks);
    for (const b of d.blocks) R.taken.push(inset(foot(b), -0.05));
    R.held.push(box(alongX, d.at - 1.3, d.at + 1.3, d.way[0] + 0.3, d.way[1] - 0.3));
    for (const w of R.runs) {
      if (Math.abs(d.alongX ? w.n[0] : w.n[1]) > 0.2) continue;
      const p = w.at(0, 0), q = w.at(w.len, 0), t = ((d.at - alongOf(d, p)) / (alongOf(d, q) - alongOf(d, p))) * w.len;
      if (t > -0.3 && t < w.len + 0.3) w.hung.push([t - 0.15, t + 0.15]);
    }
    lean = -best.side;
  }
  return out;
}

export const nearDivision = (list: Division[] | undefined, p: XZ, pad: number) => !!list?.some((d) => Math.abs(alongOf(d, p) - d.at) < pad);

export function besideDivisions(list: Division[] | undefined, w: { a: XZ; dx: number; dz: number }, spans: [number, number][]): [number, number][] {
  let out = spans;
  for (const d of list ?? []) {
    const run = d.alongX ? w.dx : w.dz;
    if (Math.abs(run) < 0.9) continue;
    const t = (d.at - alongOf(d, w.a)) / run, v = d.alongX ? w.a[1] + w.dz * t : w.a[0] + w.dx * t;
    if (Math.min(Math.abs(v - d.from), Math.abs(v - d.to)) > 0.4) continue;
    out = out.flatMap(([p, e]): [number, number][] => (t > p - 0.3 && t < e + 0.3 ? ([[p, t - 0.3], [t + 0.3, e]] as [number, number][]).filter(([m, n]) => n > m) : [[p, e]]));
  }
  return out;
}

export function drawDivision(M: Mesher, d: Division, H: number, fine: boolean) {
  const { infill, wood, base, baseMat, trim } = d.look, c = point(d.alongX, d.at, (d.from + d.to) / 2);
  M.place(c[0], 0, c[1], d.alongX ? -Math.PI / 2 : 0);
  const X = (v: number) => v - (d.from + d.to) / 2;
  const frame: Mat = infill === 'iron' ? 'metal' : 'wood', post = infill === 'iron' ? 0x2a2a2c : wood;
  const B = (m: Mat, col: number, a: number, b: number, y: number, h: number, t: number, z = 0) => M.box(m, col, (X(a) + X(b)) / 2, y, z, b - a, h, t, y < 0.01 ? 'b' : '');
  const y = d.y, beam = 0.24;

  B(frame, post, d.from, d.to, y, beam, 0.26);
  B(frame, shade(post, 0.8), d.from, d.to, y - 0.03, 0.04, 0.2);
  if (d.deep) {
    B('wall_paint', luma(trim) > 0.85 ? 0xd8d2c6 : trim, d.from, d.to, y + beam, H - y - beam, 0.18);
    B(frame, shade(post, 0.9), d.from, d.to, y + beam, 0.05, 0.22);
  } else {
    for (const v of [d.way[0], d.way[1]]) if (v > d.from + 0.3 && v < d.to - 0.3) M.box('metal', 0x2a2a2c, X(v), y + beam, 0, 0.03, H - y - beam, 0.03, 'tb');
  }
  const open = d.way[1] - d.way[0], lamps = d.way[0] < d.from - 0.01 || d.way[1] > d.to + 0.01 ? 0 : open > 2.2 ? 2 : 1;
  for (let i = 0; i < lamps; i++) disc(M, 'glow', 0xd8b888, X(d.way[0] + ((i + 0.5) / lamps) * open), y - 0.035, 0, 0.06, 10);

  for (const [a, b] of d.screens) {
    for (const v of [a + 0.08, b - 0.08]) {
      B(frame, post, v - 0.08, v + 0.08, 0, y, 0.2);
      B(frame, shade(post, 0.8), v - 0.1, v + 0.1, 0, 0.16, 0.24);
      B(frame, shade(post, 0.85), v - 0.1, v + 0.1, y - 0.1, 0.08, 0.24);
    }
    const p = a + 0.16, q = b - 0.16, inner = q - p;
    if (inner < 0.3) continue;
    B(baseMat, base, p, q, 0, BASE, 0.12);
    B('paint', 0x2a2420, p, q, 0, 0.1, 0.14);
    B('wood', shade(wood, 1.1), a + 0.02, b - 0.02, BASE, 0.05, 0.22);
    if (fine && (baseMat === 'wood' || baseMat === 'paint')) {
      const n = Math.max(1, Math.round(inner / 0.6)), s = inner / n;
      for (let i = 0; i < n; i++) for (const z of [-0.065, 0.065]) B(baseMat, shade(base, 0.82), p + i * s + 0.08, p + (i + 1) * s - 0.08, 0.22, BASE - 0.36, 0.012, z);
    }
    const lo = BASE + 0.05, hi = y - 0.03, tall = hi - lo;
    switch (infill) {
      case 'slats': {
        const n = Math.max(2, Math.round(inner / (fine ? 0.17 : 0.34))), s = inner / n;
        for (let i = 0; i < n; i++) { const v = p + (i + 0.5) * s; M.box('wood', shade(wood, [1, 1.08, 0.94][i % 3]), X(v), lo, 0, 0.055, tall, 0.1, 'tb'); }
        break;
      }
      case 'lattice': {
        const n = Math.max(2, Math.round(inner / (fine ? 0.3 : 0.6))), s = inner / n, m = Math.max(2, Math.round(tall / (fine ? 0.3 : 0.6)));
        for (let i = 1; i < n; i++) M.box('wood', wood, X(p + i * s), lo, 0, 0.035, tall, 0.06, 'tb');
        for (let j = 1; j < m; j++) B('wood', shade(wood, 0.92), p, q, lo + (j * tall) / m - 0.017, 0.035, 0.055);
        if (fine) for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) if ((i + j) % 2 === 0) M.box('wood', shade(wood, 1.1), X(p + (i + 0.5) * s), lo + (j * tall) / m, 0, 0.02, tall / m, 0.04, 'tb');
        break;
      }
      case 'glazed': {
        const n = Math.max(1, Math.round(inner / 0.55)), s = inner / n, rail = lo + tall * 0.68;
        for (let i = 1; i < n; i++) M.box('wood', wood, X(p + i * s), lo, 0, 0.04, tall, 0.07, 'tb');
        B('wood', wood, p, q, rail, 0.05, 0.08);
        if (fine) B('wood', wood, p, q, lo + tall * 0.34, 0.03, 0.06);
        M.quad('glass', 0xffffff, [X(p), lo, 0], [inner, 0, 0], [0, tall, 0]);
        M.quad('glass', 0xffffff, [X(q), lo, 0.005], [-inner, 0, 0], [0, tall, 0]);
        break;
      }
      case 'iron': {
        const n = Math.max(3, Math.round(inner / (fine ? 0.16 : 0.4))), s = inner / n;
        for (let i = 0; i < n; i++) M.box('metal', 0x2a2a2c, X(p + (i + 0.5) * s), lo, 0, 0.025, tall, 0.025, 'tb');
        for (const f of [0.15, 0.85]) B('metal', 0x2a2a2c, p, q, lo + tall * f, 0.03, 0.04);
        break;
      }
      default: { const never: never = infill; return never; }
    }
  }
  M.place();
}
