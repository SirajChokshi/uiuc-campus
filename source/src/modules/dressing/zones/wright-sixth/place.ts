import type { XZ } from '../../../../core/data.ts';
import { isDrivable } from '../../../../core/geo.ts';
import { shade, type Kit, type Surf, type V3 } from '../../kit.ts';
import type { ClearOpts, Collider, Item, Lamp, Site } from '../../site.ts';
import { setDensity } from './plants.ts';

export const N = 0, S = Math.PI, E = -Math.PI / 2, W = Math.PI / 2;

export const toWorld = (x: number, z: number, yaw: number, lx: number, lz: number): XZ => {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return [x + lx * c + lz * s, z - lx * s + lz * c];
};

export interface Piece {
  kind: string; x: number; z: number; yaw?: number;
  w: number; d: number;
  h?: number;
  draw: (k: Kit) => void;
  collide?: Collider[];
  lamps?: Lamp[];
  minor?: boolean;
  clear?: ClearOpts;
  slide?: number;
  walk?: number;
  y?: number;
  join?: boolean;
}
type Fit = { clear?: ClearOpts; walk?: number; join?: boolean };

export type Heights = (lx: number, lz: number) => number;

export class Placer {
  readonly s: Site;
  readonly low: boolean;
  private dens: number;
  private taken: { x: number; z: number; r: number }[] = [];
  constructor(s: Site) { this.s = s; this.low = s.quality === 'low'; this.dens = s.quality === 'low' ? 0.35 : s.quality === 'medium' ? 0.7 : 1; }

  wrap(draw: (k: Kit) => void) { const d = this.dens; return (k: Kit) => { setDensity(d); draw(k); }; }

  private probes(x: number, z: number, yaw: number, w: number, d: number) {
    const r = Math.max(0.2, Math.min(w, d) / 2), span = Math.max(0, Math.max(w, d) - 2 * r), n = Math.ceil(span / Math.max(0.6, r * 1.5));
    const pts: XZ[] = [];
    for (let i = 0; i <= n; i++) { const o = n ? -span / 2 + (span * i) / n : 0; pts.push(w >= d ? toWorld(x, z, yaw, o, 0) : toWorld(x, z, yaw, 0, o)); }
    return { pts, r };
  }
  private nearHome(x: number, z: number) { return (this.s.ctx.data.homes ?? []).some((h) => h.spawn && Math.hypot(h.spawn.at[0] - x, h.spawn.at[1] - z) < 40); }

  why(x: number, z: number, yaw: number, w: number, d: number, o: Fit = {}): string | null {
    if (this.nearHome(x, z)) return 'home';
    const { pts, r } = this.probes(x, z, yaw, w, d), gap = o.walk ?? 0.25;
    for (const [px, pz] of pts) {
      if (!o.join) for (const t of this.taken) if (Math.hypot(t.x - px, t.z - pz) < t.r + r + 0.1) return 'item';
      if (gap >= 0) for (const q of this.s.ctx.geo.roadsNear(px, pz, r + gap + 2.5, (q) => !isDrivable(q) && q.kind !== 'rail')) if (q.dist < r + gap + (q.road.width || 1.6) / 2) return 'walk';
    }
    for (const [px, pz] of pts) { const why = this.s.blocked(px, pz, r, 'solid', o.clear); if (why) return why; }
    return null;
  }

  put(p: Piece): Item | null {
    const yaw = p.yaw ?? 0;
    let first: string | null = null;
    for (let i = 0; i <= Math.round((p.slide ?? 1.5) / 0.5) * 2; i++) {
      const off = Math.ceil(i / 2) * 0.5 * (i % 2 ? 1 : -1), [x, z] = toWorld(p.x, p.z, yaw, off, 0);
      const why = this.why(x, z, yaw, p.w, p.d, p);
      if (why) { first ??= why; continue; }
      const { pts, r } = this.probes(x, z, yaw, p.w, p.d);
      let y = this.s.ground(x, z);
      for (const [px, pz] of pts) y = Math.min(y, (y + this.s.ground(px, pz)) / 2);
      for (const [px, pz] of pts) this.taken.push({ x: px, z: pz, r });
      const h = p.h ?? 0.6;
      return this.s.put({ kind: p.kind, x, z, yaw, y: p.y ?? y, r, footing: 'free', draw: this.wrap(p.draw), lamps: p.lamps, minor: p.minor, collide: p.collide ?? (h > 0 ? { w: p.w, h: h + 0.3, d: p.d, y: -0.3 } : undefined) });
    }
    this.s.refused.push({ kind: p.kind, x: p.x, z: p.z, why: first ?? 'taken' });
    return null;
  }

  reserve(x: number, z: number, r: number) { this.taken.push({ x, z, r }); }

  hang(kind: string, x: number, z: number, yaw: number, draw: (k: Kit) => void, o: { y?: number; lamps?: Lamp[]; collide?: Collider[] } = {}) {
    return this.s.put({ kind, x, z, yaw, footing: 'overhead', draw: this.wrap(draw), r: 1, y: o.y, lamps: o.lamps, collide: o.collide });
  }

  run(a: XZ, b: XZ, len: number, gap: number, each: (x: number, z: number, L: number, i: number, yaw: number) => void) {
    const T = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round((T + gap) / (len + gap))), L = (T - gap * (n - 1)) / n;
    const ux = (b[0] - a[0]) / T, uz = (b[1] - a[1]) / T, yaw = Math.atan2(-uz, ux);
    for (let i = 0; i < n; i++) { const t = L / 2 + i * (L + gap); each(a[0] + ux * t, a[1] + uz * t, L, i, yaw); }
  }

  heights(x: number, z: number, yaw: number, base: number): Heights {
    return (lx, lz) => { const [a, b] = toWorld(x, z, yaw, lx, lz); return this.s.ground(a, b) - base; };
  }
}

export function field(h: Heights, w: number, d: number, lift: number | Heights): { nx: number; nz: number; at: Heights } {
  const nx = Math.max(1, Math.ceil(w / 1.5)), nz = Math.max(1, Math.ceil(d / 1.5)), g: number[] = [];
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const a = (i / nx - 0.5) * w, b = (j / nz - 0.5) * d; g.push(h(a, b) + (typeof lift === 'number' ? lift : lift(a, b))); }
  return {
    nx, nz,
    at: (lx, lz) => {
      const u = Math.min(nx - 1e-6, Math.max(0, (lx / w + 0.5) * nx)), v = Math.min(nz - 1e-6, Math.max(0, (lz / d + 0.5) * nz));
      const i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j, q = (a: number, b: number) => g[(j + b) * (nx + 1) + i + a];
      return (q(0, 0) * (1 - fu) + q(1, 0) * fu) * (1 - fv) + (q(0, 1) * (1 - fu) + q(1, 1) * fu) * fv;
    },
  };
}

export const UP: V3[] = [[0, 1, 0], [0, 1, 0], [0, 1, 0], [0, 1, 0]];

export function patch(k: Kit, s: Surf, at: Heights, x0: number, z0: number, x1: number, z1: number, up = 0) {
  const nx = Math.max(1, Math.ceil((x1 - x0) / 1.5)), nz = Math.max(1, Math.ceil((z1 - z0) / 1.5));
  const P = (i: number, j: number): V3 => { const x = x0 + ((x1 - x0) * i) / nx, z = z0 + ((z1 - z0) * j) / nz; return [x, at(x, z) + up, z]; };
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) k.face(s, [P(i, j), P(i, j + 1), P(i + 1, j + 1), P(i + 1, j)], { toward: [0, 1, 0], soft: UP });
}

export function skirt(k: Kit, s: Surf, at: Heights, w: number, d: number) {
  const c: [number, number][] = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]], e = 0.3;
  for (let q = 0; q < 4; q++) {
    const a = c[q], b = c[(q + 1) % 4], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(L / 1.5);
    const ox = (b[1] - a[1]) / L, oz = -(b[0] - a[0]) / L;
    for (let i = 0; i < n; i++) {
      const p = (t: number, o: number, dy: number): V3 => {
        const x = a[0] + ((b[0] - a[0]) * t) / n, z = a[1] + ((b[1] - a[1]) * t) / n, m = t === 0 ? -1 : t === n ? 1 : 0;
        return [x + (ox + (-oz * m)) * o, at(x, z) + dy, z + (oz + ox * m) * o];
      };
      const up: V3 = [ox * 0.25, 0.97, oz * 0.25];
      k.face(shade(s, 0.85), [p(i, e, -0.13), p(i + 1, e, -0.13), p(i + 1, 0, 0), p(i, 0, 0)], { toward: [ox, 1, oz], soft: [up, up, up, up] });
    }
  }
}
