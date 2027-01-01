import type { XZ } from '../../../../core/data.ts';
import { yawFromDir } from '../../../../core/geo.ts';
import type { Kit, Surf, V3 } from '../../kit.ts';
import type { ClearOpts, Collider, Item, Lamp, Site, Wall } from '../../site.ts';

export class Frame {
  readonly x: number; readonly z: number; readonly yaw: number; readonly c: number; readonly s: number;
  constructor(x: number, z: number, yaw: number) { this.x = x; this.z = z; this.yaw = yaw; this.c = Math.cos(yaw); this.s = Math.sin(yaw); }
  static along(a: XZ, b: XZ) { return new Frame(a[0], a[1], Math.atan2(-(b[1] - a[1]), b[0] - a[0])); }
  static facing(x: number, z: number, tx: number, tz: number) { return new Frame(x, z, yawFromDir(tx - x, tz - z)); }
  at(u: number, v: number): XZ { return [this.x + u * this.c + v * this.s, this.z - u * this.s + v * this.c]; }
  sub(u: number, v: number, turn = 0) { const [x, z] = this.at(u, v); return new Frame(x, z, this.yaw + turn); }
  local(x: number, z: number): XZ { const dx = x - this.x, dz = z - this.z; return [dx * this.c - dz * this.s, dx * this.s + dz * this.c]; }
}

export interface Opts {
  h?: number;
  collide?: Collider[];
  clear?: ClearOpts;
  seek?: number;
  lane?: number;
  tight?: boolean;
  r?: number;
  minor?: boolean;
  lamps?: Lamp[];
  y?: number;
}

export class Planner {
  readonly s: Site;
  private taken: { f: Frame; w: number; d: number }[] = [];
  private poles: XZ[];
  constructor(s: Site) {
    this.s = s;
    this.poles = (s.ctx.data.props ?? []).filter((p) => p.at && s.inside(p.at[0], p.at[1]) && (p.kind === 'signal_pole' || p.tags?.signal_pole)).map((p) => p.at);
  }

  free(f: Frame, w: number, d: number, o: Opts = {}): string | null {
    for (const q of this.poles) { const [a, b] = f.local(q[0], q[1]); if (Math.abs(a) < w / 2 + 0.6 && Math.abs(b) < d / 2 + 0.6) return 'signal'; }
    const r = o.r ?? Math.min(0.6, Math.max(0.15, Math.min(w, d) / 2)), hu = Math.max(0, w / 2 - r), hv = Math.max(0, d / 2 - r);
    const nu = Math.max(1, Math.ceil((2 * hu) / Math.max(0.8, r * 1.6)) + 1), nv = Math.max(1, Math.ceil((2 * hv) / Math.max(0.8, r * 1.6)) + 1);
    if (!o.tight) for (const t of this.taken) {
      if (Math.hypot(t.f.x - f.x, t.f.z - f.z) > (t.w + t.d + w + d) / 2) continue;
      for (let i = 0; i <= 2; i++) for (let j = 0; j <= 2; j++) {
        const [a, b] = t.f.local(...f.at(((i - 1) * w) / 2, ((j - 1) * d) / 2)), [c, e] = f.local(...t.f.at(((i - 1) * t.w) / 2, ((j - 1) * t.d) / 2));
        if ((Math.abs(a) < t.w / 2 + 0.05 && Math.abs(b) < t.d / 2 + 0.05) || (Math.abs(c) < w / 2 + 0.05 && Math.abs(e) < d / 2 + 0.05)) return 'neighbour';
      }
    }
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      if (i > 0 && i < nu - 1 && j > 0 && j < nv - 1 && (i + j) % 2) continue;
      const [x, z] = f.at(nu > 1 ? -hu + (2 * hu * i) / (nu - 1) : 0, nv > 1 ? -hv + (2 * hv * j) / (nv - 1) : 0);
      const why = this.s.blocked(x, z, r, 'solid', o.lane ? { path: o.lane, ...o.clear } : o.clear);
      if (why) return why;
    }
    return null;
  }

  put(kind: string, f: Frame, w: number, d: number, draw: (k: Kit) => void, o: Opts = {}): Item | null {
    let at = f, why = this.free(f, w, d, o);
    const first = why;
    if (why && o.seek) search: for (let q = 0.5; q <= o.seek; q += 0.5) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]]) {
      const g = f.sub(a * q, b * q);
      if (!this.free(g, w, d, o)) { at = g; why = null; break search; }
    }
    if (why) { this.s.refused.push({ kind, x: f.x, z: f.z, why: first! }); return null; }
    this.taken.push({ f: at, w, d });
    const h = o.h ?? 0.9;
    return this.s.put({ kind, x: at.x, z: at.z, y: o.y, yaw: at.yaw, r: Math.min(w, d) / 2, footing: 'free', draw, minor: o.minor, lamps: o.lamps, collide: o.collide ?? (h ? [{ w, h, d }] : []) });
  }
  hold(f: Frame, w: number, d: number) { this.taken.push({ f, w, d }); }

  run(kind: string, a: XZ, b: XZ, step: number, depth: number, draw: (k: Kit, len: number, i: number) => void, o: Opts & { fill?: number } = {}) {
    const f = Frame.along(a, b), L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / step)), len = (L / n) * (o.fill ?? 1);
    let made = 0;
    for (let i = 0; i < n; i++) if (this.put(kind, f.sub((L / n) * (i + 0.5), 0), len, depth, (k) => draw(k, len, i), { tight: true, ...o })) made++;
    return made;
  }

  rel(f: Frame, y0: number) { return (u: number, v: number) => this.s.ground(...f.at(u, v)) - y0; }

  pave(kind: string, f: Frame, u0: number, v0: number, u1: number, v1: number, s: Surf, lift = 0.04, edge?: Surf) {
    const c = f.sub((u0 + u1) / 2, (v0 + v1) / 2), y0 = this.s.ground(c.x, c.z), H = this.rel(c, y0), w = u1 - u0, d = v1 - v0;
    const nu = Math.max(1, Math.round(w / 1.5)), nv = Math.max(1, Math.round(d / 1.5)), g: V3[][] = [];
    for (let i = 0; i <= nu; i++) {
      const row: V3[] = [];
      for (let j = 0; j <= nv; j++) { const u = -w / 2 + (w * i) / nu, v = -d / 2 + (d * j) / nv; row.push([u, Math.max(H(u, v), H(u + 0.4, v + 0.4), H(u - 0.4, v - 0.4), H(u + 0.4, v - 0.4), H(u - 0.4, v + 0.4)) + lift, v]); }
      g.push(row);
    }
    return this.s.put({ kind, x: c.x, z: c.z, y: y0, yaw: c.yaw, footing: 'flat', clear: { buildings: false, onRoad: true }, draw: (k) => {
      k.grime = 0.05; k.grid(s, g);
      if (edge) {
        for (const line of [g.map((r) => r[0]), g[nu], g.map((r) => r[nv]), g[0]]) for (let i = 1; i < line.length; i++) {
          const p = line[i - 1], q = line[i];
          k.face(edge, [p, q, [q[0], q[1] - 0.3, q[2]], [p[0], p[1] - 0.3, p[2]]], { toward: [p[0] + q[0], 0, p[2] + q[2]] });
        }
      }
    } });
  }

  span(kind: string, pts: V3[], draw: (k: Kit, p: V3[]) => void, lamps: Lamp[] = []) {
    const x = pts.reduce((m, p) => m + p[0], 0) / pts.length, z = pts.reduce((m, p) => m + p[2], 0) / pts.length, y = this.s.ground(x, z);
    return this.s.put({ kind, x, z, y, footing: 'overhead', r: 1, draw: (k) => draw(k, pts.map((p): V3 => [p[0] - x, p[1] - y, p[2] - z])), lamps: lamps.map((l) => ({ ...l, at: [l.at[0] - x, l.at[1] - y, l.at[2] - z] as V3 })) });
  }

  wall(id: string, nx: number, nz: number, min = 3): Wall | undefined {
    const b = this.s.building(id);
    if (!b) return undefined;
    return this.s.walls(b, min).filter((w) => w.nx * nx + w.nz * nz > 0.8).sort((p, q) => q.len - p.len)[0];
  }
  bare(w: Wall, u: number, width: number, y0: number, y1: number) {
    const [x, z] = w.at(u), g = this.s.ground(...w.at(u, 0.5));
    for (const f of this.s.services.signage?.near(x, z, 60) ?? []) {
      const covers = f.cover ?? [{ center: f.center, yaw: f.yaw, width: f.width, bottom: f.y, top: f.y + 4 }];
      for (const c of covers) {
        if (Math.cos(c.yaw - w.yaw) < 0.8) continue;
        const dx = c.center[0] - x, dz = c.center[1] - z, along = dx * w.nz - dz * w.nx;
        if (Math.abs(dx * w.nx + dz * w.nz) < 2 && Math.abs(along) < (c.width + width) / 2 + 0.3 && c.bottom < g + y1 + 0.2 && c.top > g + y0 - 0.2) return false;
      }
    }
    for (const e of this.s.entrances(w.building)) {
      const dx = e.at[0] - x, dz = e.at[1] - z;
      if (y0 < 3 && Math.abs(dx * w.nx + dz * w.nz) < 2.5 && Math.abs(dx * w.nz - dz * w.nx) < width / 2 + (e.width ?? 1.5) / 2 + 0.3) return false;
    }
    return true;
  }
}
