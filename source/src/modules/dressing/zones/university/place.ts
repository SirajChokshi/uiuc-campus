import type { Road, XZ } from '../../../../core/data.ts';
import { inPolygon, isDrivable, yawForward } from '../../../../core/geo.ts';
import type { StreetProp } from '../../../world/api.ts';
import type { Site } from '../../site.ts';
import { bed, CORTEN, setLeafDensity, type BedStyle, type Palette } from './parts.ts';
import type { Piece } from './pieces.ts';

export const toWorld = (x: number, z: number, yaw: number, lx: number, lz: number): XZ => {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return [x + lx * c + lz * s, z - lx * s + lz * c];
};
export const facing = (dx: number, dz: number) => Math.atan2(-dx, -dz);

export interface Fit {
  kind: string;
  reach?: number;
  slide?: 'x' | 'z';
  road?: number; path?: number; door?: number; prop?: number; gap?: number;
  on?: RegExp;
  extra?: boolean;
  minor?: boolean;
  around?: boolean;
}

interface Box { x: number; z: number; hw: number; hd: number; c: number; s: number; r: number }
interface Seg { a: XZ; b: XZ; clear: number; why: string }
interface Disc { x: number; z: number; r: number; why: string }
interface Hood { x: number; z: number; r: number; segs: Seg[]; discs: Disc[]; rings: XZ[][] }

const SOFT = /grass|dirt|soil|leaves/;
const WALK = /grass|dirt|soil|leaves|sidewalk|concrete|paver|brick|plaza/;
const propR = (p: StreetProp) => p.radius ?? (/shelter/.test(p.kind) ? 2.2 : /bench|rack|share|planter|picnic|cabinet|dumpster|table/.test(p.kind) ? 1.1 : 0.3);

function near(b: Box, x: number, z: number, r: number) {
  const dx = x - b.x, dz = z - b.z, u = Math.max(0, Math.abs(dx * b.c - dz * b.s) - b.hw), v = Math.max(0, Math.abs(dx * b.s + dz * b.c) - b.hd);
  return u * u + v * v < r * r || (u === 0 && v === 0);
}
function crosses(b: Box, p: XZ, q: XZ, r: number) {
  const dx = q[0] - p[0], dz = q[1] - p[1], L = Math.hypot(dx, dz) || 1e-6;
  if (Math.abs((b.x - p[0]) * dz - (b.z - p[1]) * dx) / L > b.r + r) return false;
  const mid = ((b.x - p[0]) * dx + (b.z - p[1]) * dz) / L, lo = Math.max(0, mid - b.r - r), hi = Math.min(L, mid + b.r + r);
  if (lo > hi) return false;
  const n = Math.max(1, Math.ceil((hi - lo) / 0.5));
  for (let i = 0; i <= n; i++) { const t = (lo + ((hi - lo) * i) / n) / L; if (near(b, p[0] + dx * t, p[1] + dz * t, r)) return true; }
  return false;
}
const frame = (x: number, z: number, yaw: number, w: number, d: number): Box => ({ x, z, hw: w / 2, hd: d / 2, c: Math.cos(yaw), s: Math.sin(yaw), r: Math.hypot(w, d) / 2 });

function overlap(a: Box, b: Box, gap: number) {
  const dx = b.x - a.x, dz = b.z - a.z;
  if (dx * dx + dz * dz > (a.r + b.r + gap) ** 2) return false;
  for (const [ax, az] of [[a.c, -a.s], [a.s, a.c], [b.c, -b.s], [b.s, b.c]]) {
    const ext = (q: Box) => q.hw * Math.abs(q.c * ax - q.s * az) + q.hd * Math.abs(q.s * ax + q.c * az);
    if (Math.abs(dx * ax + dz * az) > ext(a) + ext(b) + gap) return false;
  }
  return true;
}

export class Plan {
  readonly s: Site;
  readonly low: boolean;
  private taken: Box[] = [];
  private keep: Disc[] = [{ x: 188, z: -1003.4, r: 3, why: 'sign' }, { x: -29, z: -1031, r: 3, why: 'sign' }];
  private fronts: Seg[] = [];
  private grounds = new Map<number, string>();
  private tagged: Map<string, Record<string, unknown>>;

  constructor(s: Site) {
    this.s = s; this.low = s.quality === 'low'; setLeafDensity(this.low ? 0.5 : 1);
    this.tagged = new Map();
    for (const p of s.ctx.data.props) if ((p.kind === 'lamp' || p.kind === 'crossing') && s.inside(p.at[0], p.at[1])) {
      if (p.kind === 'lamp') this.tagged.set(p.id, p.tags ?? {}); else this.keep.push({ x: p.at[0], z: p.at[1], r: 2, why: 'crossing' });
    }
    for (const t of s.ctx.data.transit?.stops ?? []) if (s.inside(t.at[0], t.at[1])) this.keep.push({ x: t.at[0], z: t.at[1], r: 4.5, why: 'bus stop' });
    for (const f of s.fronts()) {
      for (const c of f.cover ?? []) if (c.bottom === c.top) this.keep.push({ x: c.center[0], z: c.center[1], r: c.width / 2 + 0.8, why: 'sign' });
      if (f.mode === 'kiosk') this.keep.push({ x: f.door[0], z: f.door[1], r: 4, why: 'kiosk' });
      else if (f.business?.patio) { const [fx, fz] = yawForward(f.yaw); this.fronts.push({ a: f.center, b: [f.center[0] + fx * 3, f.center[1] + fz * 3], clear: 3.5, why: 'patio' }); }
      else this.keep.push({ x: f.door[0], z: f.door[1], r: 1.5, why: 'shop door' });
    }
  }

  private ground(x: number, z: number) {
    const key = Math.round(x * 4) * 16384 + Math.round(z * 4);
    let g = this.grounds.get(key);
    if (g === undefined) {
      if (this.s.services.world) g = this.s.surface(x, z);
      else { const a = this.s.areaAt(x, z); g = !a || a.kind === 'grass' || a.kind === 'park' || a.kind === 'garden' ? 'grass' : a.kind === 'plaza' ? 'paver' : 'asphalt'; }
      this.grounds.set(key, g);
    }
    return g;
  }
  private soft(x: number, z: number, on?: RegExp) { const g = this.ground(x, z); return SOFT.test(g) || !!on?.test(g); }

  private hood(x: number, z: number, r: number, o: Partial<Fit>): Hood {
    const { s } = this, geo = s.ctx.geo, segs: Seg[] = [], discs: Disc[] = [], rings: XZ[][] = [], R = r + 8;
    const close = (a: number, b: number, m = 0) => Math.abs(a - x) < R + m && Math.abs(b - z) < R + m;
    for (const k of this.keep) if (close(k.x, k.z)) discs.push(k);
    for (const f of this.fronts) if (close(f.a[0], f.a[1])) segs.push(f);
    for (const p of s.props(x, z, R)) discs.push({ x: p.x, z: p.z, r: propR(p) + (o.prop ?? 0.25), why: `prop ${p.kind}` });
    for (const t of s.trees(x, z, R)) {
      const low = t.evergreen || /pine|spruce|cypress/.test(t.species ?? '');
      discs.push({ x: t.x, z: t.z, r: t.trunk + (low ? Math.min(2.4, t.radius * 0.6) : 0.35), why: 'tree' });
    }
    const seen = new Set<Road>();
    for (const h of geo.roadsNear(x, z, r + 14)) {
      const q = h.road;
      if (seen.has(q) || q.tunnel) continue;
      seen.add(q);
      const hw = (q.width || (isDrivable(q) ? 6 : 1.8)) / 2, cross = q.tags?.footway === 'crossing' || !!q.tags?.crossing;
      const clear = q.kind === 'rail' ? 6 : isDrivable(q) ? hw + (o.road ?? 0.35) : cross ? hw + 1.5 : hw + (o.path ?? 0.15);
      for (let i = 1; i < q.points.length; i++) {
        const a = q.points[i - 1], b = q.points[i], m = r + clear;
        if (Math.min(a[0], b[0]) > x + m || Math.max(a[0], b[0]) < x - m || Math.min(a[1], b[1]) > z + m || Math.max(a[1], b[1]) < z - m) continue;
        segs.push({ a, b, clear, why: cross ? 'crossing' : isDrivable(q) ? 'road' : 'path' });
      }
    }
    for (const b of geo.buildingsNear(x, z, r + 7)) {
      if (!(b.height > 0)) continue;
      const ring = b.polygon[0];
      rings.push(ring);
      for (let i = 0; i < ring.length; i++) segs.push({ a: ring[i], b: ring[(i + 1) % ring.length], clear: 0.2, why: 'building' });
      for (const e of s.entrances(b)) if (e.at && close(e.at[0], e.at[1], 3)) {
        const [fx, fz] = yawForward(Number.isFinite(e.yaw) ? e.yaw : 0);
        segs.push({ a: e.at, b: [e.at[0] + fx * 6, e.at[1] + fz * 6], clear: (o.door ?? 1) + Math.max(0, (e.width ?? 1.5) / 2 - 0.6), why: 'door' });
      }
    }
    return { x, z, r, segs, discs, rings };
  }

  private test(H: Hood, b: Box, o: Partial<Fit>): string | null {
    if (!this.s.inside(b.x, b.z) || b.z + b.hd > -880.5) return 'outside zone';
    for (const t of this.taken) if (overlap(t, b, o.gap ?? 0.25)) return 'taken';
    for (const d of H.discs) if (near(b, d.x, d.z, d.r)) return d.why;
    for (const q of H.segs) if (crosses(b, q.a, q.b, q.clear)) return q.why;
    for (const g of H.rings) if (inPolygon([g], b.x, b.z)) return 'building';
    const nu = Math.ceil(b.hw * 2 / 2), nv = Math.ceil(b.hd * 2 / 2);
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      if (i > 0 && i < nu && j > 0 && j < nv && (i + j) % 2) continue;
      const u = (i / nu * 2 - 1) * Math.max(0, b.hw - 0.15), v = (j / nv * 2 - 1) * Math.max(0, b.hd - 0.15);
      if (!this.soft(b.x + u * b.c + v * b.s, b.z - u * b.s + v * b.c, o.on)) return 'hard';
    }
    return null;
  }

  put(p: Piece, x: number, z: number, yaw: number, o: Fit) {
    if (o.extra && this.low) return null;
    const reach = o.reach ?? 0, H = this.hood(x, z, reach + Math.hypot(p.w, p.d) / 2, o), tries: XZ[] = [[0, 0]];
    const step = Math.max(0.4, Math.min(1.5, Math.min(p.w, p.d) * 0.4));
    if (o.slide) for (let r = step; r <= reach; r += step) for (const g of [1, -1]) tries.push(o.slide === 'x' ? [r * g, 0] : [0, r * g]);
    else for (let r = step; r <= reach + 1e-6; r += step) {
      const n = Math.ceil((6.283 * r) / step);
      for (let i = 0; i < n; i++) tries.push([Math.cos((i / n) * 6.283) * r, Math.sin((i / n) * 6.283) * r]);
    }
    for (const [u, v] of tries) {
      const [X, Z] = toWorld(x, z, yaw, u, v), b = frame(X, Z, yaw, p.w, p.d);
      if (this.test(o.around ? { ...H, discs: H.discs.filter((d) => Math.hypot(d.x - X, d.z - Z) > 0.5 || d.why !== 'tree') } : H, b, o)) continue;
      if (!p.link) return this.force(p, b, yaw, o);
      const s = p.sway ?? 0;
      for (const at of s ? [0, s / 2, -s / 2, s, -s] : [0]) {
        const link = this.toWalk(b, yaw, at);
        const way = frame(...toWorld(X, Z, yaw, at, -b.hd - link / 2), yaw, 2.6, link);
        if (link <= 0 || !H.discs.some((t) => (t.why === 'tree' || t.why.startsWith('prop')) && near(way, t.x, t.z, t.r))) return this.force(p, b, yaw, o, link, at);
      }
    }
    this.s.refused.push({ kind: o.kind, x, z, why: this.test(H, frame(x, z, yaw, p.w, p.d), o) ?? '' });
    return null;
  }

  private toWalk(b: Box, yaw: number, at: number, max = 6) {
    if (!this.s.services.world) return 0;
    for (let t = -0.5; t <= max; t += 0.25) for (const u of [0, -1, 1]) {
      const g = this.ground(...toWorld(b.x, b.z, yaw, at + u, -b.hd - t));
      if (/sidewalk|paver|plaza|brick/.test(g)) return t + 0.9;
      if (!WALK.test(g)) return 0;
    }
    return 0;
  }

  private force(p: Piece, b: Box, yaw: number, o: Fit, link = 0, at = 0) {
    const { x, z } = b, y = this.s.ground(x, z);
    const gy = (lx: number, lz: number) => this.s.ground(...toWorld(x, z, yaw, lx, lz)) - y;
    this.taken.push(b);
    return this.s.put({ kind: o.kind, x, y, z, yaw, r: Math.min(p.w, p.d) / 2, footing: 'free', collide: p.collide, lamps: p.lamps, minor: o.minor, draw: (k) => p.draw(k, gy, link, at) });
  }

  private line(a: XZ, b: XZ, seg: number) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / seg)), len = L / n, ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
    return { n, len, ux, uz, yaw: Math.atan2(-uz, ux), at: (i: number): XZ => [a[0] + ux * (i + 0.5) * len, a[1] + uz * (i + 0.5) * len] };
  }

  run(a: XZ, b: XZ, seg: number, make: (len: number, i: number, last: boolean) => Piece, o: Fit) {
    if (o.extra && this.low) return;
    const l = this.line(a, b, seg), L = l.n * l.len, mid = l.at(l.n / 2 - 0.5), H = this.hood(mid[0], mid[1], L / 2 + 3, o), q = { ...o, gap: -0.2 };
    const proto = make(l.len, 0, false), ok = Array.from({ length: l.n }, (_, i) => !this.test(H, frame(...l.at(i), l.yaw, proto.w, proto.d), q));
    ok.forEach((v, i) => { if (v) this.force(make(l.len, i, !ok[i + 1]), frame(...l.at(i), l.yaw, proto.w, proto.d), l.yaw, q); });
    if (!ok.some(Boolean)) this.s.refused.push({ kind: o.kind, x: a[0], z: a[1], why: this.test(H, frame(...l.at(0), l.yaw, proto.w, proto.d), q) ?? '' });
  }

  verge(a: XZ, b: XZ, depth: number, pal: Palette, style: BedStyle, o: { tall?: number; edge?: boolean; every?: number; look?: number; seg?: number; inset?: number; door?: number } = {}) {
    const l = this.line(a, b, o.seg ?? 3), mid = l.at(l.n / 2 - 0.5), q: Fit = { kind: 'bed', gap: -0.2, door: o.door, road: 0.3, prop: 0.15, path: 0.15, minor: true };
    const H = this.hood(mid[0], mid[1], (l.n * l.len) / 2 + 8, q), fx = -l.uz, fz = l.ux, w = l.len - 0.25, look = o.look ?? 7, inset = o.inset ?? 0.2;
    const strip = (x: number, z: number): XZ | null => {
      let t0 = -1;
      for (let t = 0; t <= look; t += 0.3) {
        const g = this.soft(x + fx * t, z + fz * t);
        if (g && t0 < 0) t0 = t;
        if (t0 >= 0 && (!g || t - t0 > depth + 2 * inset + 1.5)) return [t0, t - 0.3];
      }
      return t0 >= 0 ? [t0, look] : null;
    };
    let placed = 0;
    for (let i = 0; i < l.n; i++) {
      if ((o.every && i % o.every === o.every - 1) || (this.low && i % 2)) continue;
      const [x, z] = l.at(i), A = strip(x - l.ux * w * 0.4, z - l.uz * w * 0.4), B = strip(x + l.ux * w * 0.4, z + l.uz * w * 0.4);
      if (!A || !B) continue;
      const t0 = Math.max(A[0], B[0]) + inset, t1 = Math.min(A[1], B[1]) - inset, d = Math.min(depth, t1 - t0);
      if (d < 0.6) continue;
      for (let t = t0; t + d <= t1 + 1e-6; t += 0.4) {
        const bx = frame(x + fx * (t + d / 2), z + fz * (t + d / 2), l.yaw, w, d);
        if (this.test(H, bx, q)) continue;
        this.force({ w, d, draw: (k) => bed(k, w, d, pal, style, { tall: o.tall, edge: o.edge ? CORTEN : undefined }) }, bx, l.yaw, q);
        placed++; break;
      }
    }
    if (!placed) this.s.refused.push({ kind: 'verge', x: a[0], z: a[1], why: 'none' });
  }

  lamps(x: number, z: number, r: number) {
    const d = (p: StreetProp) => Math.hypot(p.x - x, p.z - z);
    return this.s.props(x, z, r, /^(lamp|post_lamp)$/).sort((a, b) => d(a) - d(b)).flatMap((p) => {
      const g = this.tagged.get(p.id);
      if (!g || g.banner || g.signal_pole || g.lamp_use === 'landscape' || g.lamp_use === 'parking_lot') return [];
      const hit = this.s.road(p.x, p.z, 20, (q) => isDrivable(q) && q.kind !== 'service');
      return hit ? [{ p, yaw: Math.atan2(-(p.z - hit.z), p.x - hit.x), tall: p.kind === 'lamp' }] : [];
    });
  }
}
