
import { RAIL_TOP } from '../../../core/rail-guard.ts';
import type { Polygon, XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import type { InteriorLayout } from '../api.ts';
import { trimFlight, trimRail, type Trim } from '../arch.ts';
import type { Stair } from '../furnish.ts';
import { isGrand } from '../gen/stairs.ts';
import { edgeDist, inPoly, inRect, rPoly, type Rect } from '../geom.ts';
import { shade, type Mat, type Mesher } from '../mesher.ts';
import type { PLink, PRoom, Plan } from '../plan.ts';
import { isFitted } from './cores-flights.ts';
import { upperStorey } from './stairs-shell.ts';

const STEP = 0x9c9a94, NOSE = 0x4a4a4a, RAIL = 0xb0b0b0, POST = 0x8a8a8a, SLAB = 0.3;
type V = [number, number, number];

interface Span { x0: number; x1: number; f0: number; f1: number }
export interface Climb {
  s: Stair; r: PRoom; up?: PLink; down?: PLink;
  rise: number; storey: number;
  over?: Span; under?: Span;
  sink: boolean;
}

const place = (s: Stair, x: number, f: number): XZ => { const [fx, fz] = yawForward(s.yaw); return [s.o[0] - fz * x + fx * f, s.o[1] + fx * x + fz * f]; };
const local = (s: Stair, [x, z]: XZ): XZ => { const [fx, fz] = yawForward(s.yaw), dx = x - s.o[0], dz = z - s.o[1]; return [-fz * dx + fx * dz, fx * dx + fz * dz]; };
export const rectOfSpan = (s: Stair, q: Span): Rect => {
  const a = place(s, q.x0, q.f0), b = place(s, q.x1, q.f1);
  return { x0: Math.min(a[0], b[0]), z0: Math.min(a[1], b[1]), x1: Math.max(a[0], b[0]), z1: Math.max(a[1], b[1]) };
};
const gapTo = (c: { s: Stair; r: PRoom }, x: number, f: number) => { const q = place(c.s, x, f); return edgeDist(c.r.poly, q[0], q[1]); };

function fits(s: Stair, r: PRoom, q: Span) {
  const h = rectOfSpan(s, q);
  return rPoly(h)[0].every(([x, z]) => inPoly(r.poly, x, z) && edgeDist(r.poly, x, z) > 0.01) && !r.poly[0].some(([x, z]) => inRect(h, x, z, -0.01));
}

function widen(s: Stair, r: PRoom, q: Span, left: boolean): Span {
  const c = { s, r }, out = (g: number) => (g < 0.7 ? Math.max(0, g - 0.1) : 0);
  const x0 = left ? q.x0 - out(Math.min(gapTo(c, q.x0, q.f0 + 0.1), gapTo(c, q.x0, q.f1 - 0.1))) : q.x0;
  const x1 = q.x1 + out(Math.min(gapTo(c, q.x1, q.f0 + 0.1), gapTo(c, q.x1, q.f1 - 0.1)));
  const f1 = q.f1 + out(Math.min(gapTo(c, x0 + 0.1, q.f1), gapTo(c, x1 - 0.1, q.f1)));
  const wide = { x0, x1, f0: q.f0, f1 };
  return fits(s, r, wide) ? wide : q;
}

export function climbsOf(p: Plan, L: InteriorLayout, stairs: Stair[], ground: (x: number, z: number) => number = () => -Infinity, blocked: (up: boolean, l: PLink) => boolean = () => false): Climb[] {
  const out: Climb[] = [];
  for (const s of stairs) {
    const r = p.rooms[s.link.room], [fx, fz] = yawForward(s.yaw);
    if (!r || !isFitted(s) || !s.back || !s.half || isGrand(r) || r.src.space || r.poly.length > 1 || r.h < 2.4 || Math.min(Math.abs(fx), Math.abs(fz)) > 0.01) continue;
    const here = p.links.filter((l) => l.room === r.i && l.kind === 'stairs');
    let up = L.floors[p.index + 1] ? (s.link.up ? s.link : here.find((l) => l.up)) : undefined;
    let down = L.floors[p.index - 1] ? (s.link.down ? s.link : here.find((l) => l.down)) : undefined;
    if (up && blocked(true, up)) up = undefined;
    if (down && blocked(false, down)) down = undefined;
    if (!up && !down) continue;
    const far = s.run + s.half, e = s.back + s.w / 2, whole = { x0: -s.w / 2, x1: e, f0: 0, f1: far };
    if (!fits(s, r, whole)) continue;
    const storey = r.h + SLAB, rise = Math.min(storey / 2, s.run * 0.8);
    if (up && storey - rise > s.run * 1.5) continue;
    const c: Climb = { s, r, up, down, rise, storey: up ? storey : rise * 2, sink: false };
    if (up) c.over = widen(s, r, whole, true);
    if (down) {
      c.under = widen(s, r, up ? { ...whole, x0: s.w / 2 } : whole, !up);
      const h = rectOfSpan(s, c.under);
      c.sink = [...rPoly(h)[0], [(h.x0 + h.x1) / 2, (h.z0 + h.z1) / 2]].every(([x, z]) => ground(x, z) < -1.2);
    }
    out.push(c);
  }
  return out;
}

export function opened(poly: Polygon, c: Climb | undefined, roof: boolean): Polygon {
  const q = roof ? c?.over : c?.under;
  return c && q ? [poly[0], rPoly(rectOfSpan(c.s, q))[0]] : poly;
}

export function lightsOff(c: Climb | undefined, pts: XZ[]): XZ[] {
  if (!c?.over) return pts;
  const h = rectOfSpan(c.s, c.over), keep = pts.filter(([x, z]) => !inRect(h, x, z, 0.4));
  if (keep.length) return keep;
  const q = place(c.s, c.s.back / 2, -0.6);
  return [inPoly(c.r.poly, q[0], q[1]) ? q : c.s.at];
}

export function blocksClimb(c: Climb | undefined, a: XZ, b: XZ) {
  if (!c) return false;
  const h = rectOfSpan(c.s, { x0: -c.s.w / 2, x1: c.s.back + c.s.w / 2, f0: -0.5, f1: c.s.run + c.s.half });
  for (let t = 0.25; t <= 1; t += 0.125) if (inRect(h, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 0.15)) return true;
  return false;
}

export function around(all: Rect, holes: Rect[]): Rect[] {
  if (!holes.length) return [all];
  const xs = [...new Set([all.x0, all.x1, ...holes.flatMap((h) => [h.x0, h.x1])])].sort((a, b) => a - b), out: Rect[] = [];
  let prev: Rect[] = [];
  for (let i = 0; i + 1 < xs.length; i++) {
    const x0 = xs[i], x1 = xs[i + 1], m = (x0 + x1) / 2, cut = holes.filter((h) => h.x0 < m && h.x1 > m).sort((a, b) => a.z0 - b.z0), now: Rect[] = [];
    let z = all.z0;
    for (const [a, b] of [...cut.map((h) => [h.z0, h.z1]), [all.z1, all.z1]]) {
      if (a > z + 1e-3) {
        const j = prev.find((q) => q.z0 === z && q.z1 === a);
        if (j) { j.x1 = x1; now.push(j); } else { const q = { x0, x1, z0: z, z1: a }; out.push(q); now.push(q); }
      }
      z = Math.max(z, b);
    }
    prev = now;
  }
  return out;
}

const downLane = (c: Climb) => (c.up ? c.s.back : 0);

export function climbed(c: Climb, q: XZ, y: number): { link: PLink; by: 1 | -1 } | null {
  const { s } = c, [x, f] = local(s, q);
  if (f < 0 || f > s.run + s.half + 0.3 || x < -s.w / 2 - 0.1 || x > s.back + s.w / 2 + 0.1) return null;
  if (c.up && y > c.rise - 0.3 && (f > s.run + 0.05 || (x > s.w / 2 && y > c.rise))) return { link: c.up, by: 1 };
  if (c.down && Math.abs(x - downLane(c)) < s.w / 2 + 0.05 && y < 0.5 && (c.sink ? y < -0.45 || f > Math.min(1.1, s.run - 0.4) : f > 0.4)) return { link: c.down, by: -1 };
  return null;
}

export const offStair = (c: Climb, q: XZ) => { const [x, f] = local(c.s, q); return f < -0.1 || f > c.s.run + c.s.half + 0.3 || x < -c.s.w / 2 - 0.2 || x > c.s.back + c.s.w / 2 + 0.2; };

export interface Solids {
  box(x: number, y0: number, z: number, w: number, h: number, d: number, yaw: number, floor?: boolean): void;
  wedge(pts: V[]): void;
  guard?(x: number, y0: number, z: number, w: number, h: number, d: number, yaw: number): void;
}

export function solidClimb(c: Climb, S: Solids) {
  const { s, rise } = c, far = s.run + s.half, e = s.back + s.w / 2, H = c.r.h;
  const box = (x0: number, x1: number, f0: number, f1: number, y0: number, y1: number, floor = false) => {
    const [x, z] = place(s, (x0 + x1) / 2, (f0 + f1) / 2); S.box(x, y0, z, x1 - x0, y1 - y0, f1 - f0, s.yaw, floor);
  };
  const wedge = (x0: number, x1: number, f0: number, y0: number, f1: number, y1: number, thin = false) => {
    const base = Math.min(y0, y1) - 0.4, pts: V[] = [];
    for (const x of [x0, x1]) for (const [f, y] of [[f0, y0], [f1, y1]]) { const [a, b] = place(s, x, f); pts.push([a, y, b], [a, thin ? y - 0.25 : base, b]); }
    S.wedge(pts);
  };
  const ring = (q: Span, y0: number, y1: number, front: boolean) => {
    box(q.x0 - 0.1, q.x0, q.f0, q.f1, y0, y1); box(q.x1, q.x1 + 0.1, q.f0, q.f1, y0, y1); box(q.x0, q.x1, q.f1, q.f1 + 0.1, y0, y1);
    if (front) box(q.x0, q.x1, q.f0 - 0.1, q.f0, y0, y1);
  };
  if (c.up && c.over) {
    const top = c.storey + 2.6;
    wedge(-s.w / 2, s.w / 2, 0, 0, s.run, rise);
    box(c.over.x0, c.over.x1, s.run, c.over.f1, rise - 0.3, rise, true);
    const f0 = c.down ? 1.6 : 0;
    if (f0 < s.run - 0.2) wedge(s.back - s.w / 2, e, s.run, rise, f0, rise + ((c.storey - rise) * (s.run - f0)) / s.run, true);
    box(s.w / 2, s.back - s.w / 2, 0, s.run, -1, top);
    box(-s.w / 2 - 0.08, -s.w / 2, 0.3, far, 0, top);
    box(e, e + 0.08, 0, far, -1, top);
    box(-s.w / 2, e, far, far + 0.08, -1, top);
    ring(c.over, H - 0.05, top, true);
    box(c.over.x0, c.over.x1, 0, c.over.f1, top, top + 0.3);
    if (!c.down) box(s.back - s.w / 2, e, 0, s.run, 0, rise);
  }
  if (c.down && c.under) {
    const x = downLane(c), stop = Math.min(s.run, c.sink ? 1.5 : 1);
    if (c.sink) { wedge(x - s.w / 2, x + s.w / 2, 0, 0, s.run, -rise); ring(c.under, -rise - 0.5, 0, true); }
    box(x - s.w / 2, x + s.w / 2, stop, stop + 0.1, -1.5, 1.2);
    const over = Math.min(RAIL_TOP, Math.max(H, 2)) - 1.2;
    const raise = (x0: number, x1: number, f0: number, f1: number) => {
      const [a, b] = place(s, (x0 + x1) / 2, (f0 + f1) / 2);
      S.guard?.(a, 1.2, b, x1 - x0, over, f1 - f0, s.yaw);
    };
    if (!c.up) {
      box(-s.w / 2 - 0.08, -s.w / 2, 0, far, -1, 1.2); box(s.w / 2, e, 0, far, -1, 1.2);
      raise(x - s.w / 2, x + s.w / 2, stop, stop + 0.1);
      raise(-s.w / 2 - 0.08, -s.w / 2, 0, far); raise(s.w / 2, e, 0, far);
    }
  }
}

export function drawClimb(M: Mesher, c: Climb, wall: Mat, wc: number, roof: number, trim?: Trim) {
  const { s, r, rise, storey } = c, dy = rise / Math.max(4, Math.round(rise / 0.17)), far = s.run + s.half, e = s.back + s.w / 2, H = r.h, T = 0.2;
  const body: Mat = 'paint', side = shade(STEP, 0.85);
  const box = (m: Mat, col: number, x0: number, x1: number, f0: number, f1: number, y0: number, y1: number, skip = '') => M.box(m, col, (x0 + x1) / 2, y0, -(f0 + f1) / 2, x1 - x0, y1 - y0, f1 - f0, skip);
  const shell = (q: Span, y0: number, y1: number, k0: number, k1: number) => {
    const w = q.x1 - q.x0, d = q.f1 - q.f0, up: V = [0, y1 - y0, 0];
    M.quad(wall, wc, [q.x0, y0, -q.f0], [0, 0, -d], up, undefined, k0, k1);
    M.quad(wall, wc, [q.x1, y0, -q.f1], [0, 0, d], up, undefined, k0, k1);
    M.quad(wall, wc, [q.x0, y0, -q.f1], [w, 0, 0], up, undefined, k0, k1);
    M.quad(wall, wc, [q.x1, y0, -q.f0], [-w, 0, 0], up, undefined, k0, k1);
  };
  const flight = (x: number, f0: number, y0: number, f1: number, y1: number, solid: boolean, o: { k0?: number; k1?: number; x0?: number; x1?: number; kit?: boolean; rails?: number[] } = {}) => {
    const { k0 = 1, k1 = 1, x0 = x - s.w / 2, x1 = x + s.w / 2, rails = [] } = o;
    const dir = Math.sign(f1 - f0), len = Math.abs(f1 - f0), n = Math.max(4, Math.round((y1 - y0) / 0.17)), run = len / n, dy = (y1 - y0) / n;
    const kit = trim && o.kit ? trimFlight(trim, { ...s, run: len, rise: y1 - y0 }, r, { x, y: y0, z: -f0, back: dir < 0, rise: y1 - y0, steps: n, rails }) : null;
    const under = kit?.stepped ? Math.max(0, kit.tread) : 0;
    for (let i = 0; i < n && !kit?.whole; i++) {
      const a = f0 + dir * i * run, b = a + dir * run, lo = y0 + i * dy, hi = lo + dy, col = shade(STEP, k0 + ((k1 - k0) * i) / n);
      if (kit?.stepped) { if (solid) box(body, side, x - s.w / 2 + 0.01, x + s.w / 2 - 0.01, Math.min(a, b), Math.max(a, b), y0, Math.max(y0, hi - under), 'b'); continue; }
      box(body, col, x0, x1, Math.min(a, b), Math.max(a, b), solid ? y0 : lo, hi, 'b');
      const g = a + dir * 0.08;
      box('paint', NOSE, x0, x1, Math.min(a, g), Math.max(a, g), hi, hi + 0.005, 'b');
    }
    if (!solid) {
      const tuck = kit?.stepped ? 0.06 : 0, l = x0 + tuck, h = x1 - tuck, yb = y0 - T - under, col = shade(side, (k0 + k1) / 2), z = -f0, v: V = [0, y1 - y0, -dir * len];
      M.quad(body, col, [dir > 0 ? h : l, yb, z], [dir > 0 ? l - h : h - l, 0, 0], v);
      M.quad(body, col, [h, yb, z], dir > 0 ? v : [0, T, 0], dir > 0 ? [0, T, 0] : v);
      M.quad(body, col, [l, yb, z], dir > 0 ? [0, T, 0] : v, dir > 0 ? v : [0, T, 0]);
    }
    if (!kit?.railed) for (const q of rails) rail(q, f0 + (dir * run) / 2, y0 + dy, f1 - (dir * run) / 2, y1);
    return !!kit?.stepped || !!kit?.whole;
  };
  const rail = (x: number, f0: number, y0: number, f1: number, y1: number) => {
    const k = Math.max(1, Math.round(Math.abs(f1 - f0) / 1.1));
    M.rod('metal', RAIL, [x, y0 + 0.95, -f0], [x, y1 + 0.95, -f1], 0.04);
    for (let i = 0; i <= k; i++) { const t = i / k; M.box('metal', POST, x, y0 + (y1 - y0) * t, -(f0 + (f1 - f0) * t), 0.035, 0.95, 0.035); }
  };
  const guard = (ax: number, af: number, bx: number, bf: number, y = 0) => {
    if (trim && trimRail(trim, s, r, ax, -af, bx, -bf, y)) return;
    const k = Math.max(1, Math.round(Math.hypot(bx - ax, bf - af) / 1));
    for (const h of [1, 0.5]) M.rod('metal', RAIL, [ax, y + h, -af], [bx, y + h, -bf], h === 1 ? 0.04 : 0.03);
    for (let i = 0; i <= k; i++) M.box('metal', POST, ax + ((bx - ax) * i) / k, y, -(af + ((bf - af) * i) / k), 0.035, 1, 0.035);
  };
  const open = (x: number, f: number) => gapTo(c, x, f) > 0.75;
  const g0 = s.w / 2, g1 = s.back - s.w / 2;

  if (c.over) {
    const q = c.over, top = storey + 2.6;
    flight(0, 0, 0, s.run, rise, true, { kit: true, rails: [-s.w / 2 + 0.05, g0 - 0.05] });
    box(body, STEP, q.x0, q.x1, s.run, q.f1, c.down ? rise - T : 0, rise, c.down ? '' : 'b');
    flight(s.back, s.run, rise, 0, storey, false, { kit: true, rails: [g1 + 0.05] });
    if (!c.down) box(body, side, g0, e, 0, s.run, 0, rise, 'b');
    if (open(-s.w / 2, s.run + s.half / 2)) guard(-s.w / 2 + 0.03, s.run, -s.w / 2 + 0.03, far - 0.03, rise);
    if (open(e, s.run + s.half / 2)) guard(e - 0.03, s.run, e - 0.03, far - 0.03, rise);
    if (open(s.back / 2, far)) guard(-s.w / 2 + 0.03, far - 0.03, e - 0.03, far - 0.03, rise);
    upperStorey(M, s, r, q, storey, top, wall, wc, roof, STEP);
    guard(q.x0 + 0.05, 0.06, g0, 0.06, storey);
  }
  if (c.under) {
    const q = c.under, deep = -storey - 0.4, x = downLane(c), o = c.up ? 0 : s.back, l = c.up ? g1 : q.x0, h = c.up ? q.x1 : g0;
    shell(q, deep, 0, 0.55, 0.9);
    M.quad(body, shade(STEP, 0.55), [q.x0, deep, -q.f0], [q.x1 - q.x0, 0, 0], [0, 0, -(q.f1 - q.f0)]);
    const kitted = flight(x, s.run, -rise - dy, 0, -dy, true, { k0: 0.7, k1: 0.95, x0: l, x1: h, kit: true, rails: c.up ? [g1 + 0.05] : [-s.w / 2 + 0.05, g0 - 0.05] });
    if (kitted) {
      const col = shade(STEP, 0.75), f: V = [0, rise, s.run];
      if (x - s.w / 2 - l > 0.01) M.quad(body, col, [x - s.w / 2, -rise - dy, -s.run], [l - (x - s.w / 2), 0, 0], f);
      if (h - (x + s.w / 2) > 0.01) M.quad(body, col, [h, -rise - dy, -s.run], [x + s.w / 2 - h, 0, 0], f);
    }
    box(body, shade(STEP, 0.68), q.x0, q.x1, s.run, q.f1, deep, -rise, 'b');
    box(body, side, g0, g1, 0, s.run, deep, 0.02, 'b');
    if (!c.up) {
      flight(o, 0, -storey, s.run, -rise, true, { k0: 0.55, k1: 0.68, x0: g1, x1: q.x1 });
      guard(g0 + 0.03, 0.03, q.x1 - 0.03, 0.03);
      if (open(q.x0, far / 2)) guard(q.x0 + 0.03, 0.03, q.x0 + 0.03, q.f1 - 0.03);
      if (open(s.back / 2, q.f1)) guard(q.x0 + 0.03, q.f1 - 0.03, q.x1 - 0.03, q.f1 - 0.03);
    }
    if (open(q.x1, far / 2)) guard(q.x1 - 0.03, 0.03, q.x1 - 0.03, q.f1 - 0.03);
  }
}
