import type { XZ } from '../../core/data.ts';
import type { RailClearance } from './api.ts';
import type { Edge, GNode } from './graph.ts';
import type { Layout, Street } from './layout.ts';
import { Grid, clamp } from './util.ts';
import { knownOf } from './infra/bridges/known.ts';

export const RAIL_MARGIN = 2.6;
export const OWN_MARGIN = 2;
const SOFFIT = 1.2;
const OVERHEAD = 4.5;
const ABUTMENT = 0.8;
const TALL = 2.5;

interface Piece { st: Street; ax: number; az: number; dx: number; dz: number; len: number; s: number;   edge?: boolean }
interface Span { lo: number; hi: number }

interface Rect { x: number; z: number; ux: number; uz: number; hu: number; hv: number }

const linked = (n: GNode, e: Edge) => n.edges.some((o) => o !== e && o.cls === 'rail' && o.bridge && !o.hidden);

function rectGap(q: Rect, ax: number, az: number, bx: number, bz: number) {
  const { x, z, ux, uz, hu, hv } = q;
  const au = (ax - x) * ux + (az - z) * uz, av = (az - z) * ux - (ax - x) * uz;
  const du = (bx - ax) * ux + (bz - az) * uz, dv = (bz - az) * ux - (bx - ax) * uz;
  let t0 = 0, t1 = 1, hit = true;
  for (let i = 0; i < 2; i++) {
    const o = i ? av : au, d = i ? dv : du, h = i ? hv : hu;
    if (Math.abs(d) < 1e-9) { if (Math.abs(o) > h) hit = false; continue; }
    const m = (-h - o) / d, n = (h - o) / d;
    t0 = Math.max(t0, Math.min(m, n)); t1 = Math.min(t1, Math.max(m, n));
  }
  if (hit && t0 <= t1) return 0;
  const bu = au + du, bv = av + dv, l2 = du * du + dv * dv || 1e-9;
  const end = (u: number, v: number) => Math.hypot(Math.max(0, Math.abs(u) - hu), Math.max(0, Math.abs(v) - hv));
  let g = Math.min(end(au, av), end(bu, bv));
  for (let i = 0; i < 4; i++) {
    const cu = i & 1 ? hu : -hu, cv = i & 2 ? hv : -hv;
    const t = clamp(((cu - au) * du + (cv - av) * dv) / l2, 0, 1);
    g = Math.min(g, Math.hypot(au + du * t - cu, av + dv * t - cv));
  }
  return g;
}

export class TrackClearance implements RailClearance {
  readonly margin = RAIL_MARGIN;
  private L: Layout;
  private grid = new Grid<Piece>(32);
  private spans = new Map<Street, Span>();

  constructor(L: Layout) {
    this.L = L;
    for (const st of L.streets) {
      const e = st.e;
      if (e.cls !== 'rail' || e.hidden) continue;
      const { p, s, len } = e.line;
      if (e.bridge && st.prof) this.spans.set(st, { lo: linked(e.a, e) ? -Infinity : ABUTMENT, hi: linked(e.b, e) ? Infinity : len - ABUTMENT });
      for (let k = 1; k < p.length; k++) this.piece(st, p[k - 1], p[k], s[k - 1]);
      const wide = e.bridge && st.prof ? knownOf(e.road.id)?.reach : undefined;
      if (wide) for (const si of [0, 1]) {
        const more = Math.min(Math.max(wide[si], Math.min(4.2, (wide[0] + wide[1]) / 2)), 4.2) + 0.5 - RAIL_MARGIN;
        if (more > 0.2) for (let k = 1; k < p.length; k++) {
          const l = s[k] - s[k - 1] || 1, o = si ? more : -more, ox = (-(p[k][1] - p[k - 1][1]) / l) * o, oz = ((p[k][0] - p[k - 1][0]) / l) * o;
          const c = this.piece(st, [p[k - 1][0] + ox, p[k - 1][1] + oz], [p[k][0] + ox, p[k][1] + oz], s[k - 1]);
          if (c) c.edge = true;
        }
      }
      const curve = eased(p, s);
      for (const c of curve) this.piece(st, c.a, c.b, c.s);
    }
  }

  private piece(st: Street, [ax, az]: XZ, [bx, bz]: XZ, s: number) {
    const len = Math.hypot(bx - ax, bz - az);
    if (len <= 1e-6) return undefined;
    const q: Piece = { st, ax, az, dx: (bx - ax) / len, dz: (bz - az) / len, len, s };
    this.grid.add(q, Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz));
    return q;
  }

  near(x: number, z: number, r: number) {
    return this.grid.some(x, z, r, (q) => !q.edge && gapTo(q, x, z) < r);
  }

  clear(x: number, z: number, r = 0, height = TALL, y?: number, margin = RAIL_MARGIN) {
    const need = margin + Math.max(0, r);
    const own = margin < RAIL_MARGIN;
    return !this.grid.some(x, z, need, (q) => {
      if (own && q.edge) return false;
      const t = (x - q.ax) * q.dx + (z - q.az) * q.dz, c = clamp(t, 0, q.len);
      return Math.hypot(x - q.ax - q.dx * c, z - q.az - q.dz * c) < need && !this.apart(q, t, c, r, x, z, height, y);
    });
  }

  clearBox(x: number, z: number, yaw: number, width: number, length: number, height = TALL, y?: number, margin = RAIL_MARGIN) {
    return this.clearRect({ x, z, ux: Math.cos(yaw), uz: -Math.sin(yaw), hu: width / 2, hv: length / 2 }, height, y, margin);
  }

  clearRect(q: Rect, height = TALL, y?: number, margin = RAIL_MARGIN) {
    return !this.grid.some(q.x, q.z, Math.hypot(q.hu, q.hv) + margin, (p) => {
      if (p.edge && margin < RAIL_MARGIN) return false;
      if (gapTo(p, q.x, q.z) >= Math.hypot(q.hu, q.hv) + margin) return false;
      if (rectGap(q, p.ax, p.az, p.ax + p.dx * p.len, p.az + p.dz * p.len) >= margin) return false;
      const t = (q.x - p.ax) * p.dx + (q.z - p.az) * p.dz, cos = Math.abs(q.ux * p.dx + q.uz * p.dz);
      return !this.apart(p, t, clamp(t, 0, p.len), q.hu * cos + q.hv * Math.sqrt(Math.max(0, 1 - cos * cos)), q.x, q.z, height, y);
    });
  }

  private apart(q: Piece, t: number, c: number, reach: number, x: number, z: number, height: number, y: number | undefined) {
    const L = this.L, st = q.st, span = this.spans.get(st);
    if (!span && y === undefined) return false;
    const foot = y ?? L.t.at(x, z), deck = L.deck(st, q.s + c);
    if (foot >= deck + OVERHEAD) return true;
    return !!span && foot + height <= deck - SOFFIT && q.s + t - reach >= span.lo && q.s + t + reach <= span.hi;
  }

  gap(x: number, z: number, r: number, height = TALL, y?: number) {
    let best = Infinity;
    this.grid.some(x, z, r, (q) => {
      const t = (x - q.ax) * q.dx + (z - q.az) * q.dz, c = clamp(t, 0, q.len), d = Math.hypot(x - q.ax - q.dx * c, z - q.az - q.dz * c);
      if (!q.edge && d < r && d < best && !this.apart(q, t, c, 0, x, z, height, y)) best = d;
      return false;
    });
    return best;
  }

  closest(x: number, z: number, r: number) {
    let best: { x: number; z: number; y: number; dx: number; dz: number; d: number; st: Street; s: number } | null = null;
    for (const q of this.grid.near(x, z, r)) {
      if (q.edge) continue;
      const c = clamp((x - q.ax) * q.dx + (z - q.az) * q.dz, 0, q.len), px = q.ax + q.dx * c, pz = q.az + q.dz * c, d = Math.hypot(x - px, z - pz);
      if (d <= r && (!best || d < best.d)) best = { x: px, z: pz, y: this.L.deck(q.st, q.s + c), dx: q.dx, dz: q.dz, d, st: q.st, s: q.s + c };
    }
    return best;
  }

  aside(x: number, z: number, r = 0, { height = TALL, y, level, reach = 14, margin = RAIL_MARGIN, fits }: AsideOptions = {}): XZ | null {
    const h = this.closest(x, z, margin + r + reach + 3);
    if (!h) return null;
    const foot = (px: number, pz: number) => (level ? level(px, pz) : y);
    const ok = (px: number, pz: number) => this.clear(px, pz, r + 0.05, height, foot(px, pz), margin) && (!fits || fits(px, pz));
    const [ux, uz] = h.d > 0.2 ? [(x - h.x) / h.d, (z - h.z) / h.d] : [-h.dz, h.dx];
    let best: XZ | null = null, cost = Infinity;
    for (const side of [1, -1]) {
      const ox = ux * side, oz = uz * side, o0 = margin + r + 0.2;
      for (let o = o0; o <= o0 + reach; o += 0.75) {
        if (Math.abs(o - h.d * side) >= cost) break;
        for (let a = 0; a <= reach && a < cost; a += 1.5) for (const sg of a ? [1, -1] : [1]) {
          const px = h.x + ox * o + h.dx * a * sg, pz = h.z + oz * o + h.dz * a * sg, moved = Math.hypot(px - x, pz - z);
          const k = moved + (side < 0 ? 3 : 0);
          if (moved > reach + margin + r || k >= cost || !ok(px, pz)) continue;
          best = [px, pz]; cost = k;
          break;
        }
      }
    }
    return best;
  }
}

export interface AsideOptions {
  height?: number; y?: number; reach?: number; margin?: number;
  level?: (x: number, z: number) => number;
  fits?: (x: number, z: number) => boolean;
}

function gapTo(q: Piece, x: number, z: number) {
  const c = clamp((x - q.ax) * q.dx + (z - q.az) * q.dz, 0, q.len);
  return Math.hypot(x - q.ax - q.dx * c, z - q.az - q.dz * c);
}

function eased(p: XZ[], s: readonly number[]) {
  const out: { a: XZ; b: XZ; s: number }[] = [];
  for (let i = 1; i < p.length - 1; i++) {
    const a = p[i - 1], b = p[i], c = p[i + 1], la = s[i] - s[i - 1], lc = s[i + 1] - s[i];
    if (la < 1e-6 || lc < 1e-6) continue;
    const ux = (b[0] - a[0]) / la, uz = (b[1] - a[1]) / la, vx = (c[0] - b[0]) / lc, vz = (c[1] - b[1]) / lc;
    const ang = Math.acos(clamp(ux * vx + uz * vz, -1, 1));
    if (ang < 0.004 || ang > 1.2) continue;
    const r = Math.min(la * 0.45, lc * 0.45, 0.5 / Math.max(Math.sin(ang / 2) / 2, 1e-3), 40);
    if ((r * Math.sin(ang / 2)) / 2 < 0.05) continue;
    const at = (f: number): XZ => {
      const w0 = (1 - f) ** 2, w1 = 2 * f * (1 - f), w2 = f * f;
      return [(b[0] - ux * r) * w0 + b[0] * w1 + (b[0] + vx * r) * w2, (b[1] - uz * r) * w0 + b[1] * w1 + (b[1] + vz * r) * w2];
    };
    for (let k = 0; k < 6; k++) out.push({ a: at(k / 6), b: at((k + 1) / 6), s: s[i] - r + (2 * r * k) / 6 });
  }
  return out;
}

const made = new WeakMap<Layout, TrackClearance>();
export function tracksOf(L: Layout) {
  let t = made.get(L);
  if (!t) made.set(L, (t = new TrackClearance(L)));
  return t;
}
