import type { XZ } from '../../../core/data.ts';
import { Edge, M, edgesOf, mat, type Kit, type Mat, type P2, type V3 } from '../../../modules/landmarks/kit.ts';
import type { Site } from '../../../modules/landmarks/site.ts';

export const glass = mat('glass', 0x46525c, { r: 0.2, m: 0.35 });
export const glow = mat('glass', 0x4a5258, { r: 0.2, m: 0.35, glow: 1.1 });

export const S = (x0: number, x1: number, z: number) => new Edge([x0, z], [x1, z]);
export const N = (x0: number, x1: number, z: number) => new Edge([x1, z], [x0, z]);
export const E = (x: number, z0: number, z1: number) => new Edge([x, z1], [x, z0]);
export const W = (x: number, z0: number, z1: number) => new Edge([x, z0], [x, z1]);

export const row = (a: number, b: number, n: number) => Array.from({ length: n }, (_, i) => a + ((b - a) * (i + 0.5)) / n);

export interface Frame {
  g(e: Edge, u: number, d?: number): number;
  take(x: number, z: number, r?: number): void;
  along(e: Edge, r?: number): number[];
}

export function squared(k: Kit, s: Site, cx: number, cz: number, yaw: number, fn: (f: Frame) => void) {
  const c = Math.cos(yaw), n = Math.sin(yaw);
  const inn = ([x, z]: XZ): XZ => [cx + c * (x - cx) - n * (z - cz), cz + n * (x - cx) + c * (z - cz)];
  const doors = s.doors.map((d) => ({ d, p: inn(d.raw ?? d.at) }));
  k.at(cx, 0, cz, yaw, () => k.at(-cx, 0, -cz, 0, () => fn({
    g(e, u, d = 2.5) { const [x, z] = e.at(u, d), a = x - cx, b = z - cz; return Math.max(-2, Math.min(3, s.ground(cx + c * a + n * b, cz - n * a + c * b))); },
    take(x, z, r = 4) { for (const q of doors) if (Math.hypot(q.p[0] - x, q.p[1] - z) < r) q.d.done = true; },
    along(e, r = 3) {
      const out: number[] = [];
      for (const { d, p } of doors) {
        const u = e.u(...p);
        if (d.done || u < 0.6 || u > e.len - 0.6 || e.nx * d.home.nx + e.nz * d.home.nz < 0.7) continue;
        const w = e.at(u);
        if (Math.hypot(w[0] - p[0], w[1] - p[1]) > r) continue;
        d.done = true; out.push(u);
      }
      return out;
    },
  })));
}

export function mass(k: Kit, m: Mat, r: XZ[], y1: number, top: Mat | null = null, y0 = -3) {
  for (const e of edgesOf(r)) k.wall(m, e, y0, y1);
  if (top) k.cap(top, r, y1);
  if (y0 <= 0) k.solidPrism(r, -3, y1);
  return edgesOf(r);
}

export function slab(k: Kit, m: Mat, x0: number, y0: number, x1: number, y1: number, d = 0.1, z = 0) {
  if (k.hi) k.box(m, x0, y0, z, x1, y1, z + d, 'n');
  else k.panel(m, Math.min(x0, x1), y0, Math.max(x0, x1), y1, z + Math.max(0.025, d * 0.5));
}
export function block(k: Kit, m: Mat, x0: number, y0: number, x1: number, y1: number, d = 0.2, z = 0) {
  if (k.mid) k.box(m, x0, y0, z, x1, y1, z + d, k.hi ? 'n' : 'new');
  else k.panel(m, Math.min(x0, x1), y0, Math.max(x0, x1), y1, z + Math.max(0.05, d * 0.5));
}
export const flat = (k: Kit, m: Mat, pts: P2[], z = 0.05) => k.poly(m, pts.map(([x, y]): V3 => [x, y, z]));

export interface Sash { fr: Mat; sill?: Mat | null; key?: Mat | null; lintel?: Mat | null; cols?: number; rows?: number; lit?: number; z?: number; pad?: number; gl?: Mat }

export function sash(k: Kit, cx: number, y: number, w: number, h: number, o: Sash) {
  const x0 = cx - w / 2, x1 = cx + w / 2, y1 = y + h, z = o.z ?? 0.03, f = o.pad ?? 0.1;
  const g = o.gl ?? k.glassFor({ glass, lit: o.lit ?? 0.3 });
  if (k.lo) { k.panel(g, x0, y, x1, y1, z + 0.05); return; }
  const cols = o.cols ?? 2, rows = o.rows ?? 2;
  if (!k.hi) {
    if (f >= 0.1) k.panel(o.fr, x0 - f * 0.8, y - f * 0.8, x1 + f * 0.8, y1 + f * 0.8, z);
    k.panel(g, x0, y, x1, y1, z + 0.03);
    if (cols > 2 && h > 2.5) k.panel(o.fr, cx - 0.06, y, cx + 0.06, y1, z + 0.06);
    return;
  }
  k.box(o.fr, x0 - f, y - f, z - 0.03, x1 + f, y1 + f, z + 0.02, 'nb');
  const zg = z + 0.035, zb = z + 0.05, t = 0.022;
  k.panel(g, x0 + 0.03, y + 0.03, x1 - 0.03, y1 - 0.03, zg);
  for (let i = 1; i < cols; i++) { const x = x0 + (w * i) / cols, b = i * 2 === cols ? 0.04 : t; k.panel(o.fr, x - b, y, x + b, y1, zb); }
  for (let j = 1; j < rows; j++) { const yy = y + (h * j) / rows; k.panel(o.fr, x0, yy - t, x1, yy + t, zb + 0.005); }
  if (o.sill) k.box(o.sill, x0 - f - 0.06, y - f - 0.12, z - 0.03, x1 + f + 0.06, y - f + 0.02, z + 0.14, 'n');
  if (o.lintel) k.box(o.lintel, x0 - f - 0.08, y1 + f, z - 0.03, x1 + f + 0.08, y1 + f + 0.28, z + 0.08, 'n');
  if (o.key) k.box(o.key, cx - 0.14, y1 + 0.04, z - 0.03, cx + 0.14, y1 + f + 0.32, z + 0.12, 'n');
}

export function farGrid(k: Kit, us: number[], pitch: number, y: number, h: number, rows = 1, storey = h / 0.58, z = 0.08) {
  if (!us.length) return;
  const x0 = Math.min(...us) - pitch / 2, x1 = Math.max(...us) + pitch / 2, y0 = y - storey * 0.22, n = Math.round((x1 - x0) / pitch);
  k.panel({ s: 'facade', c: 0x5a6670, r: 0.3, m: 0.3, glow: 0.5 }, x0, y0, x1, y0 + storey * rows, z, [[0, 0], [n, 0], [n, rows], [0, rows]]);
}

const arc = (cx: number, cy: number, rx: number, ry: number, n: number, a0 = 0, a1 = Math.PI): P2[] =>
  Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]; });

export const disc = (k: Kit, m: Mat, cx: number, cy: number, rx: number, z = 0.05, ry = rx, n = k.pick(14, 8, 6)) => flat(k, m, arc(cx, cy, rx, ry, n, 0, Math.PI * 2).slice(0, n), z);

export function bar(k: Kit, m: Mat, a: P2, b: P2, t = 0.04, z = 0.1) {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ox = (-(b[1] - a[1]) / l) * t, oy = ((b[0] - a[0]) / l) * t;
  flat(k, m, [[a[0] - ox, a[1] - oy], [b[0] - ox, b[1] - oy], [b[0] + ox, b[1] + oy], [a[0] + ox, a[1] + oy]], z);
}

export interface Arch extends Sash { rise?: number; ring?: Mat | null; ringT?: number; impost?: Mat | null; fan?: number; head?: number }

function head(k: Kit, m: Mat, cx: number, y: number, r: number, h: number, z: number, rise: number) {
  flat(k, m, [[cx - r, y], [cx + r, y], ...arc(cx, y + h - rise, r, rise, k.pick(10, 4, 3))], z);
}

export function arched(k: Kit, cx: number, y: number, w: number, h: number, o: Arch) {
  const r = w / 2, rise = o.rise ?? r, ys = y + h - rise, z = o.z ?? 0.03, f = o.pad ?? 0.12;
  const g = o.gl ?? k.glassFor({ glass, lit: o.lit ?? 0.3 });
  const rt = o.ringT ?? 0.3;
  if (o.ring && k.hi) k.archRing(o.ring, cx, ys, r, rt, z + 0.1, rise);
  else if (o.ring && k.mid) flat(k, o.ring, arc(cx, ys, r + rt, rise + rt, 4), z - 0.01);
  if (k.mid) head(k, o.fr, cx, y - f * 0.5, r + f, h + f * 1.5, z, rise + f * 0.6);
  head(k, g, cx, y, r, h, z + 0.03, rise);
  if (k.lo) return;
  if (o.key && k.hi) slab(k, o.key, cx - 0.17, y + h - 0.02, cx + 0.17, y + h + (o.ringT ?? 0.2) + 0.2, 0.16, z);
  if (o.impost && k.hi) for (const d of [-1, 1]) slab(k, o.impost, cx + d * r, ys - 0.12, cx + d * (r + 0.45), ys + 0.12, 0.14, z);
  const zb = z + 0.06, cols = o.cols ?? 2, rows = o.rows ?? 3, top = o.head ?? ys;
  if (o.head !== undefined || rise > 0.5) k.panel(o.fr, cx - r, top - 0.06, cx + r, top + 0.06, zb);
  const c = k.hi ? cols : cols > 1 ? 2 : 1;
  for (let i = 1; i < c; i++) { const x = cx - r + (w * i) / c; k.panel(o.fr, x - 0.04, y, x + 0.04, top, zb); }
  if (!k.hi) return;
  for (let j = 1; j < rows; j++) { const yy = y + ((top - y) * j) / rows; k.panel(o.fr, cx - r, yy - 0.03, cx + r, yy + 0.03, zb + 0.005); }
  if (rise > 0.4) for (let i = 1, n = o.fan ?? 4; i < n; i++) { const a = (Math.PI * i) / n; bar(k, o.fr, [cx, ys], [cx + Math.cos(a) * r, ys + Math.sin(a) * rise], 0.03, zb); }
  if (o.sill) k.box(o.sill, cx - r - 0.2, y - 0.24, z - 0.03, cx + r + 0.2, y - 0.02, z + 0.18, 'n');
}

export function oculus(k: Kit, cx: number, cy: number, rx: number, ring: Mat, fr: Mat, ry = rx, spokes = 8, keys = true) {
  disc(k, ring, cx, cy, rx + 0.2, 0.05, ry + 0.2);
  disc(k, k.glassFor({ glass, lit: 0.15 }), cx, cy, rx, 0.08, ry);
  if (!k.hi) return;
  for (let i = 0; i < spokes / 2; i++) { const a = (Math.PI * 2 * i) / spokes, dx = Math.cos(a) * rx, dy = Math.sin(a) * ry; bar(k, fr, [cx - dx, cy - dy], [cx + dx, cy + dy], 0.03, 0.1); }
  if (keys) for (const [a, b] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) { const x = cx + a * (rx + 0.12), y = cy + b * (ry + 0.12); k.box(ring, x - 0.13, y - 0.17, 0, x + 0.13, y + 0.17, 0.14, 'n'); }
}

export function pediment(k: Kit, cx: number, w: number, y: number, h: number, fill: Mat, trim: Mat, o: { t?: number; d?: number; over?: number; modillions?: boolean } = {}) {
  const t = o.t ?? 0.4, d = o.d ?? 0.5, hw = w / 2 + (o.over ?? 0.3), yb = y - ((hw - w / 2) * h) / (w / 2);
  flat(k, fill, [[cx - w / 2, y], [cx + w / 2, y], [cx, y + h]], 0);
  for (const s of [-1, 1]) {
    const a: P2 = [cx + s * hw, yb], b: P2 = [cx, y + h];
    const q: P2[] = [[a[0], a[1] - t * 0.6], [b[0], b[1] - t * 0.6], [b[0], b[1] + t * 0.4], [a[0], a[1] + t * 0.4]];
    if (s > 0) q.reverse();
    if (k.lo) { flat(k, trim, q, 0.1); continue; }
    k.extrude(trim, q, -0.2, d);
    if (o.modillions && k.hi) {
      const n = Math.floor(hw / 0.7);
      for (let i = 1; i < n; i++) { const u = i / n, x = cx + s * hw * (1 - u), yy = yb + (b[1] - yb) * u - t * 0.6; k.box(trim, x - 0.11, yy - 0.25, 0, x + 0.11, yy + 0.08, d * 0.75, 'nt'); }
    }
  }
}

export function cornice(k: Kit, m: Mat, u0: number, u1: number, y: number, d = 0.6, frieze = 0.8, step = 0, ext = 0) {
  if (k.lo) { k.panel(m, u0, y - frieze, u1, y, 0.1); return; }
  k.panel(m, u0, y - frieze, u1, y - 0.25, 0.06);
  k.box(m, u0 - ext, y - 0.28, 0, u1 + ext, y, d, k.hi || ext > 0.5 ? 'n' : 'new');
  if (step && k.hi) for (const u of row(u0, u1, Math.max(1, Math.round((u1 - u0) / step)))) k.box(m, u - 0.1, y - 0.5, 0.08, u + 0.1, y - 0.28, d * 0.8, 'nt');
}

export function quoins(k: Kit, m: Mat, x: number, dir: number, y0: number, y1: number, long = 0.9, pitch = 0.9, d = 0.08) {
  if (k.lo) { if (m.s !== 'brick') k.panel(m, Math.min(x, x + dir * long * 0.8), y0, Math.max(x, x + dir * long * 0.8), y1, 0.06); return; }
  if (!k.hi) { if (m.s !== 'brick') k.panel(m, Math.min(x, x + dir * long * 0.8), y0, Math.max(x, x + dir * long * 0.8), y1, 0.05); return; }
  const n = Math.round((y1 - y0) / pitch), p = (y1 - y0) / n;
  for (let i = 0; i < n; i++) k.box(m, x - dir * d, y0 + i * p, 0, x + dir * (i % 2 ? long * 0.62 : long), y0 + (i + 1) * p - p * 0.2, d, 'n');
}

export function leaves(k: Kit, cx: number, y: number, w = 1.9, h = 2.4, leaf: Mat = M.darkFrame, n = 2, solid = 0.35, z = 0.08) {
  k.panel(glow, cx - w / 2, y, cx + w / 2, y + h, z);
  if (!k.hi) { if (k.mid && solid > 0.3) k.panel(leaf, cx - w / 2, y, cx + w / 2, y + solid, z + 0.03); return; }
  const zz = z + 0.05;
  for (let i = 0; i < n; i++) {
    const a = cx - w / 2 + (w * i) / n, b = a + w / n, t = 0.1;
    k.box(leaf, a, y, z, a + t, y + h, zz, 'ntb'); k.box(leaf, b - t, y, z, b, y + h, zz, 'ntb');
    k.box(leaf, a, y, z, b, y + solid, zz, 'nb'); k.box(leaf, a, y + h - t, z, b, y + h, zz, 'n');
    k.panel(M.steel, a + 0.15, y + 1, b - 0.15, y + 1.06, zz + 0.02);
  }
}

export function doorway(k: Kit, cx: number, y: number, trim: Mat, w = 1.9, h = 2.5, leaf: Mat = M.darkFrame) {
  if (k.lo) return;
  slab(k, trim, cx - w / 2 - 0.3, y, cx + w / 2 + 0.3, y + h + 0.4, 0.1, 0.05);
  leaves(k, cx, y, w, h, leaf, w > 1.3 ? 2 : 1, 0.35, 0.17);
}

export function flight(k: Kit, m: Mat, cx: number, w: number, y: number, g: number, d0: number, run = 0.34) {
  const rise = y - g, x0 = cx - w / 2, x1 = cx + w / 2, base = Math.min(g, y) - 1.2;
  if (d0 > 0) { k.box(m, x0, base, 0, x1, y, d0, 'bn'); k.solid(x0, base, 0, x1, y, d0); }
  if (rise < 0.1) return d0;
  const n = Math.max(1, Math.round(rise / 0.16)), end = d0 + n * run;
  if (k.lo) k.quad(m, [x0, g, end], [x1, g, end], [x1, y, d0], [x0, y, d0]);
  else for (let i = 0; i < n; i++) k.box(m, x0, base, d0 + i * run, x1, y - (rise * i) / n, d0 + (i + 1) * run, 'bn');
  k.ramp(x0, x1, d0, end + 0.3, y, g - 0.1);
  return end;
}
export function handrail(k: Kit, x: number, y: number, d0: number, g: number, d1: number) {
  if (k.hi && d1 > d0 + 0.3) k.rail(M.iron, [x, y, d0], [x, g, d1], 0.95);
}

export function railing(k: Kit, m: Mat, x0: number, x1: number, y: number, z: number, h = 1, kind: 'bars' | 'cross' = 'bars') {
  if (k.lo) return;
  const both = (a: P2, b: P2, t: number) => { bar(k, m, a, b, t, z); bar(k, m, b, a, t, z - 0.01); };
  both([x0, y + h], [x1, y + h], 0.05);
  if (!k.hi) { both([x0, y + h * 0.5], [x1, y + h * 0.5], 0.04); return; }
  both([x0, y + 0.12], [x1, y + 0.12], 0.035);
  const n = Math.max(1, Math.round((x1 - x0) / (kind === 'bars' ? 0.24 : h)));
  for (let i = 0; i <= n; i++) { const x = x0 + ((x1 - x0) * i) / n; both([x, y], [x, y + h], kind === 'bars' ? 0.018 : 0.035); }
  if (kind === 'cross') for (let i = 0; i < n; i++) {
    const a = x0 + ((x1 - x0) * i) / n, b = x0 + ((x1 - x0) * (i + 1)) / n;
    both([a, y + 0.12], [b, y + h], 0.035); both([a, y + h], [b, y + 0.12], 0.035);
  }
}

export function dormer(k: Kit, wallM: Mat, roof: Mat, cx: number, y: number, z: number, w = 1.6, h = 1.9, depth = 3.2, curved = false) {
  if (k.lo) return;
  const hw = w / 2, rise = curved ? w * 0.2 : w * 0.42;
  k.box(roof, cx - hw, y - 1.2, z - depth, cx + hw, y + h, z, 'nsb');
  const gl = k.glassFor({ glass, lit: 0.25 });
  const pf: P2[] = curved ? arc(cx, y + h, hw, rise, k.pick(6, 3, 2)).reverse() : [[cx - hw, y + h], [cx, y + h + rise], [cx + hw, y + h]];
  if (curved) flat(k, wallM, [[cx - hw, y - 0.3], [cx + hw, y - 0.3], ...[...pf].reverse()], z);
  else flat(k, wallM, [[cx - hw, y - 0.3], [cx + hw, y - 0.3], [cx + hw, y + h], [cx, y + h + rise], [cx - hw, y + h]], z);
  const q: P2[] = pf.map(([x, yy]) => [cx + (x - cx) * 1.18, yy + 0.1]);
  for (let i = 0; i < q.length - 1; i++) {
    const [a, b] = [q[i], q[i + 1]];
    k.quad(curved ? wallM : roof, [a[0], a[1], z + 0.15], [b[0], b[1], z + 0.15], [b[0], b[1], z - depth], [a[0], a[1], z - depth]);
  }
  const gw = w * 0.62, ww = h * 0.78, gy = y + h * 0.12;
  if (curved) k.panel(gl, cx - gw / 2, gy, cx + gw / 2, gy + ww, z + 0.04);
  else head(k, gl, cx, gy, gw / 2, ww, z + 0.04, gw / 2);
  if (k.hi) { k.panel(wallM, cx - 0.03, gy, cx + 0.03, gy + ww, z + 0.06); k.panel(wallM, cx - gw / 2, gy + ww / 2 - 0.03, cx + gw / 2, gy + ww / 2 + 0.03, z + 0.065); }
}

export function roofA(k: Kit, m: Mat, axis: 'x' | 'z', l0: number, l1: number, a0: number, a1: number, y0: number, y1: number, c = (a0 + a1) / 2, yc0 = y0) {
  const P = (l: number, a: number, y: number): V3 => (axis === 'x' ? [l, y, a] : [a, y, l]);
  k.polyTo(m, [P(l0, a0, yc0), P(l1, a0, yc0), P(l1, c, y1), P(l0, c, y1)], [0, 1, 0]);
  k.polyTo(m, [P(l0, a1, y0), P(l1, a1, y0), P(l1, c, y1), P(l0, c, y1)], [0, 1, 0]);
}
export const slope = (k: Kit, m: Mat, pts: V3[]) => k.polyTo(m, pts, [0, 1, 0]);

export function chimney(k: Kit, m: Mat, capM: Mat, x: number, z: number, y0: number, y1: number, w: number, d: number) {
  k.cbox(m, x, y0, z, w, y1 - y0 - 0.4, d, 'bt');
  if (k.lo) { k.cap(capM, [[x - w / 2, z - d / 2], [x + w / 2, z - d / 2], [x + w / 2, z + d / 2], [x - w / 2, z + d / 2]], y1 - 0.4); return; }
  k.cbox(capM, x, y1 - 0.5, z, w + 0.24, 0.5, d + 0.24, k.hi ? '' : 'b');
}
