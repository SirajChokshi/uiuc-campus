import type { XZ } from '../../../../core/data.ts';
import { inPolygon, isDrivable, yawFromDir } from '../../../../core/geo.ts';
import type { Surf, V3 } from '../../kit.ts';
import type { ClearOpts, Item, ItemOpts, Site, Wall } from '../../site.ts';

export class Frame {
  readonly x: number; readonly y: number; readonly z: number; readonly yaw: number;
  private c: number; private n: number;
  readonly s: Site;
  constructor(s: Site, x: number, z: number, yaw = 0, y?: number) {
    this.s = s; this.x = x; this.z = z; this.yaw = yaw; this.c = Math.cos(yaw); this.n = Math.sin(yaw);
    this.y = y ?? s.ground(x, z);
  }
  w(x: number, z: number): XZ { return [this.x + x * this.c + z * this.n, this.z - x * this.n + z * this.c]; }
  g(x: number, z: number) { const [a, b] = this.w(x, z); return this.s.ground(a, b) - this.y; }
  top(w: number, d: number, cx = 0, cz = 0) {
    let m = -Infinity;
    for (const a of [-0.5, 0, 0.5]) for (const b of [-0.5, 0, 0.5]) m = Math.max(m, this.g(cx + a * w, cz + b * d));
    return m;
  }
  taken(w: number, d: number, o: ClearOpts = {}, cx = 0, cz = 0) {
    const r = Math.min(w, d, 1.2) / 2, nx = Math.max(1, Math.ceil((w - 2 * r) / 1)), nz = Math.max(1, Math.ceil((d - 2 * r) / 1));
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) {
      const [x, z] = this.w(cx + (i / nx - 0.5) * (w - 2 * r), cz + (j / nz - 0.5) * (d - 2 * r));
      const why = this.s.blocked(x, z, r, 'solid', o) ?? (live(this.s) && this.s.surface(x, z) === 'sidewalk' ? 'walk' : null);
      if (why) return why;
    }
    return null;
  }
}

export const live = (s: Site) => !!s.services.world;

export function group(f: Frame, w: number, d: number, o: Omit<ItemOpts, 'x' | 'z' | 'yaw' | 'y'>): Item | null {
  const why = f.taken(w, d, o.clear);
  if (why) { f.s.refused.push({ kind: o.kind, x: f.x, z: f.z, why }); return null; }
  return f.s.put({ ...o, x: f.x, z: f.z, y: f.y, yaw: f.yaw, r: o.r ?? Math.min(w, d) / 2 });
}

export function wall(s: Site, id: string, nx: number, nz: number, x: number, z: number): Wall | undefined {
  const b = s.building(id);
  if (!b) return undefined;
  const d = (w: Wall) => { const [a, c] = w.at(w.len / 2); return Math.hypot(a - x, c - z); };
  return s.walls(b, 3).filter((w) => w.nx * nx + w.nz * nz > 0.8).sort((p, q) => d(p) - d(q))[0];
}

export const offWall = (s: Site, w: Wall, u: number, out: number) => { const [x, z] = w.at(u, out); return new Frame(s, x, z, w.yaw); };

export function covered(s: Site, w: Wall, u0: number, u1: number, y0: number, y1: number) {
  const [mx, mz] = w.at((u0 + u1) / 2), [ux, uz] = [(w.b[0] - w.a[0]) / w.len, (w.b[1] - w.a[1]) / w.len];
  const hit = (c: XZ, width: number) => {
    const dx = c[0] - w.a[0], dz = c[1] - w.a[1], u = dx * ux + dz * uz;
    return Math.abs(dx * w.nx + dz * w.nz) < 1 && u + width / 2 > u0 && u - width / 2 < u1;
  };
  for (const f of s.services.signage?.near(mx, mz, 40) ?? []) for (const c of f.cover ?? []) if (hit(c.center, c.width) && c.top > y0 - 0.3 && c.bottom < y1 + 0.3) return true;
  return false;
}

export function spot(s: Site, o: ItemOpts, reach = 3): Item | null {
  const r = o.r ?? 0.5;
  for (let d = 0; d <= reach; d += 0.5) {
    const n = d ? Math.ceil(d * 8) : 1;
    for (let i = 0; i < n; i++) {
      const x = o.x + Math.cos((i / n) * Math.PI * 2) * d, z = o.z + Math.sin((i / n) * Math.PI * 2) * d;
      if (onWalk(s, x, z, r) || s.blocked(x, z, r, 'solid', o.clear)) continue;
      return s.put({ ...o, x, z });
    }
  }
  s.refused.push({ kind: o.kind, x: o.x, z: o.z, why: s.blocked(o.x, o.z, r, 'solid', o.clear) ?? 'walk' });
  return null;
}

function onWalk(s: Site, x: number, z: number, r: number) {
  if (!live(s)) return s.ctx.geo.roadsNear(x, z, r + 0.8, (q) => !isDrivable(q)).length > 0;
  for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) if (s.surface(x + a * r * 0.8, z + b * r * 0.8) === 'sidewalk') return true;
  return false;
}

export const facing = (x: number, z: number, tx: number, tz: number) => yawFromDir(tx - x, tz - z);

export const inBuilding = (s: Site, x: number, z: number) => s.ctx.geo.buildingsNear(x, z, 1).some((b) => b.height > 0 && inPolygon(b.polygon, x, z));

export function pave(s: Site, line: [XZ, XZ], side: 1 | -1, from: number, to: number, surf: Surf) {
  const [[ax, az], [bx, bz]] = line, L = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / L, dz = (bz - az) / L;
  const nx = -dz * side, nz = dx * side, yaw = yawFromDir(-nx, -nz);
  type Col = { t: number; runs: [number, number][] };
  const cols: Col[] = [], st = 0.2;
  for (let t = 0.25; t < L; t += 0.5) {
    const runs: [number, number][] = [];
    let open = -1, seen = false;
    for (let o = from; o <= to; o += st) {
      const x = ax + dx * t + nx * o, z = az + dz * t + nz * o;
      seen = inBuilding(s, x, z);
      const b = !seen && o < to - st / 2 && s.surface(x, z) === 'grass' && s.lift(x, z) < 0.01;
      if (b && open < 0) open = o;
      if (!b && open >= 0) { runs.push([open - st * 0.6, o + st * 0.2]); open = -1; }
      if (seen) break;
    }
    cols.push({ t, runs: seen ? runs : [] });
  }
  for (let c0 = 0; c0 + 1 < cols.length; c0 += 24) {
    const part = cols.slice(c0, c0 + 25);
    if (!part.some((c) => c.runs.length)) continue;
    const tm = part[part.length >> 1].t, om = (from + to) / 2, x = ax + dx * tm + nx * om, z = az + dz * tm + nz * om;
    if (!s.inside(x, z)) continue;
    const f = new Frame(s, x, z, yaw), cs = Math.cos(yaw), sn = Math.sin(yaw);
    const V = (t: number, o: number): V3 => {
      const wx = ax + dx * t + nx * o - x, wz = az + dz * t + nz * o - z;
      return [wx * cs - wz * sn, s.ground(wx + x, wz + z) - f.y + 0.012, wx * sn + wz * cs];
    };
    const quads: V3[][] = [];
    for (let i = 0; i + 1 < part.length; i++) {
      const A = part[i], B = part[i + 1];
      for (const [a0, a1] of A.runs) {
        const m = B.runs.find(([b0, b1]) => Math.min(a1, b1) - Math.max(a0, b0) > 0.1);
        if (m && Math.abs(m[0] - a0) < 0.5 && Math.abs(m[1] - a1) < 0.5) quads.push([V(A.t, a0), V(B.t, m[0]), V(B.t, m[1]), V(A.t, a1)]);
        else quads.push([V(A.t - 0.25, a0), V(A.t + 0.5, a0), V(A.t + 0.5, a1), V(A.t - 0.25, a1)]);
      }
    }
    if (quads.length) s.put({ kind: 'paving', x, z, y: f.y, yaw, footing: 'free', r: 0.1, draw: (k) => { k.grime = 0; for (const q of quads) k.face(surf, q, { toward: [0, 1, 0] }); } });
  }
}
