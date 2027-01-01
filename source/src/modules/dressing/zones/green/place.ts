import type { Road, XZ } from '../../../../core/data.ts';
import { isDrivable, yawForward, yawFromDir } from '../../../../core/geo.ts';
import { Buf, type Kit, type V3 } from '../../kit.ts';
import type { ClearOpts, Collider, Item, ItemOpts, Site } from '../../site.ts';

const EAST_LIMIT = -150;

interface Opts extends Omit<ItemOpts, 'kind' | 'x' | 'z' | 'yaw' | 'collide' | 'draw'> {
  hw?: number; hd?: number;
  solid?: number | Collider[] | ((f: Frame) => Collider[]);
  reach?: number;
  curb?: boolean;
}

export class Frame {
  readonly s: Site; readonly x: number; readonly z: number; readonly y: number; readonly yaw: number;
  private c: number; private n: number;
  constructor(s: Site, x: number, z: number, yaw: number, y?: number) {
    this.s = s; this.x = x; this.z = z; this.yaw = yaw; this.y = y ?? s.ground(x, z); this.c = Math.cos(yaw); this.n = Math.sin(yaw);
  }
  xz(u: number, v: number): XZ { return [this.x + u * this.c + v * this.n, this.z - u * this.n + v * this.c]; }
  gy(u: number, v: number) { const [x, z] = this.xz(u, v); return this.s.ground(x, z) - this.y; }
  toLocal(p: V3): V3 { const dx = p[0] - this.x, dz = p[2] - this.z; return [dx * this.c - dz * this.n, p[1] - this.y, dx * this.n + dz * this.c]; }
}

export const yawTo = (x: number, z: number, tx: number, tz: number) => yawFromDir(tx - x, tz - z);
const yawAlong = (a: XZ, b: XZ) => -Math.atan2(b[1] - a[1], b[0] - a[0]);

function untextured(k: Kit) {
  let to = k.bufs.get('@solid');
  for (const [key, b] of [...k.bufs]) {
    if (key.startsWith('@')) continue;
    if (!to) k.bufs.set('@solid', (to = new Buf()));
    const o = to.pos.length / 3;
    for (const f of ['pos', 'nor', 'uv', 'col', 'srf'] as const) for (const v of b[f]) to[f].push(v);
    for (const i of b.idx) to.idx.push(i + o);
    k.bufs.delete(key);
  }
}

export class Planner {
  readonly s: Site;
  readonly low: boolean;
  private keepOut: { x: number; z: number; r: number }[] = [];
  private terraces: { x: number; z: number; ux: number; uz: number; fx: number; fz: number; hw: number; depth: number }[] = [];
  private taken: { x: number; z: number; r: number }[] = [];

  constructor(s: Site) {
    this.s = s; this.low = s.quality === 'low';
    for (const p of s.ctx.data.props ?? []) {
      if (!p.at || p.at[0] < -1080 || p.at[0] > -100 || p.at[1] < -400 || p.at[1] > -220) continue;
      if (p.kind === 'crossing') this.keepOut.push({ x: p.at[0], z: p.at[1], r: 8 });
      else if (p.kind === 'signal_pole' || p.kind === 'parking_entrance') this.keepOut.push({ x: p.at[0], z: p.at[1], r: p.kind === 'signal_pole' ? 1.5 : 4 });
    }
    for (const f of s.ctx.services.signage?.all ?? []) {
      if (!s.inside(f.center[0], f.center[1]) || !f.business.patio) continue;
      const [fx, fz] = yawForward(f.yaw);
      this.terraces.push({ x: f.center[0], z: f.center[1], ux: -fz, uz: fx, fx, fz, hw: f.width / 2 + 0.5, depth: 6 });
    }
  }

  get legendsModelled() { return !!(this.s.services.heroes as { insets?: readonly { id: string }[] } | undefined)?.insets?.some((i) => i.id === 'hero_legends'); }

  reserve(x: number, z: number, r: number) { this.keepOut.push({ x, z, r }); }

  why(x: number, z: number, r: number, o?: ClearOpts, curb = false): string | null {
    const s = this.s;
    if (x > EAST_LIMIT) return 'landmark';
    for (const q of this.keepOut) if (Math.hypot(q.x - x, q.z - z) < q.r + r) return 'kept clear';
    for (const q of this.taken) if (Math.abs(q.x - x) < 4 && Math.abs(q.z - z) < 4 && Math.hypot(q.x - x, q.z - z) < q.r + r) return 'item';
    for (const t of this.terraces) {
      const dx = x - t.x, dz = z - t.z, out = dx * t.fx + dz * t.fz;
      if (out > -1 && out < (curb ? 3.5 : t.depth) + r && Math.abs(dx * t.ux + dz * t.uz) < t.hw + r) return 'terrace';
    }
    for (const h of s.ctx.geo.roadsNear(x, z, 12)) {
      const road = h.road, gap = h.dist - (road.width || 2) / 2 - r;
      if (isDrivable(road)) { if (road.kind === 'service' && gap < 0.6) return 'driveway'; continue; }
      if (road.tags?.footway === 'crossing') { if (gap < 3) return 'crossing'; continue; }
      if (h.dist - Math.max(road.width || 2, 1.9) / 2 - r < (road.kind === 'cycleway' ? 0.6 : 0.05)) return 'walk';
    }
    for (const st of (s.ctx.services.world?.gridStalls ?? s.ctx.services.world?.parkingStalls)?.(x, z, r + 4) ?? []) if (Math.hypot(st.x - x, st.z - z) < r + Math.max(st.width, st.length) * 0.5) return 'parking';
    const hit = s.blocked(x, z, r, 'solid', o);
    if (!curb || (hit !== 'door' && hit !== 'shop door')) return hit;
    const near = s.blocked(x, z, r, 'solid', { ...o, door: 1.3, approach: 1.7 });
    return /door/.test(near ?? '') ? near : s.blocked(x, z, r, 'solid', { ...o, door: -50 });
  }

  private discs(f: Frame, hw: number, hd: number): [number, number, number][] {
    const r = Math.max(0.2, hd), n = Math.max(1, Math.ceil(((hw - r) * 2) / Math.max(r, 0.6)) + 1), out: [number, number, number][] = [];
    for (let i = 0; i < n; i++) { const u = n === 1 ? 0 : -(hw - r) + ((hw - r) * 2 * i) / (n - 1); out.push([...f.xz(u, 0), r]); }
    return out;
  }

  put(kind: string, x: number, z: number, yaw: number, o: Opts, draw: (k: Kit, f: Frame) => void): Item | null {
    const { reach = 0, hw: HW, hd: HD, solid: col, curb, ...rest } = o;
    const hd = HD ?? o.r ?? 0.4, hw = Math.max(hd, HW ?? hd);
    let first: string | null = null;
    for (let i = 0; i <= reach / 0.5; i++) for (const sg of i ? [1, -1] : [1]) {
      const shift = i * 0.5 * sg, base = new Frame(this.s, x, z, yaw, 0), [px, pz] = base.xz(shift, 0);
      const f = new Frame(this.s, px, pz, yaw, o.y);
      const ds = this.discs(f, hw, hd);
      const why = ds.map((d) => this.why(d[0], d[1], d[2], o.clear, curb)).find(Boolean);
      if (why) { first ??= why; continue; }
      for (const d of ds) this.taken.push({ x: d[0], z: d[1], r: d[2] });
      const collide = typeof col === 'number' ? { y: -0.2, w: hw * 2, d: hd * 2, h: col + 0.2 } : typeof col === 'function' ? col(f) : col;
      return this.free(kind, px, pz, yaw, draw, { ...rest, y: f.y, r: hd, collide });
    }
    this.s.refused.push({ kind, x, z, why: first ?? 'blocked' });
    return null;
  }

  group(kind: string, x: number, z: number, yaw: number, parts: [number, number, number][], draw: (k: Kit, f: Frame) => void, o: Partial<ItemOpts> & { h?: number; curb?: boolean } = {}) {
    const f = new Frame(this.s, x, z, yaw), { h = 0.6, curb, ...rest } = o;
    const ds = parts.map(([u, v, r]): [number, number, number] => [...f.xz(u, v), r]);
    for (const d of ds) {
      const why = this.why(d[0], d[1], d[2], rest.clear, curb);
      if (why) { this.s.refused.push({ kind, x: d[0], z: d[1], why }); return null; }
    }
    for (const d of ds) this.taken.push({ x: d[0], z: d[1], r: d[2] });
    return this.free(kind, x, z, yaw, draw, { collide: h ? parts.map(([u, v, r]) => ({ x: u, y: f.gy(u, v) - 0.2, z: v, w: r * 2, h: h + 0.2, round: true })) : [], ...rest });
  }

  free(kind: string, x: number, z: number, yaw: number, draw: (k: Kit, f: Frame) => void, o: Partial<ItemOpts> = {}) {
    const f = new Frame(this.s, x, z, yaw, o.y);
    return this.s.put({ kind, x, z, yaw, y: f.y, r: 0.5, footing: 'free', ...o, draw: (k) => { draw(k, f); if (!k.near) untextured(k); } });
  }

  along(kind: string, a: XZ, b: XZ, o: Omit<Opts, 'solid'> & { solid: (f: Frame, len: number) => Collider[] }, draw: (k: Kit, len: number, f: Frame) => void) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return this.put(kind, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, yawAlong(a, b), { hw: len / 2, hd: 0.15, ...o, solid: (f) => o.solid(f, len) }, (k, f) => draw(k, len, f));
  }

  verge(x: number, side: 1 | -1) {
    const s = this.s, hit = s.road(x, -308, 12, (r) => r.name === 'East Green Street' && isDrivable(r));
    if (!hit) return null;
    const dir = hit.dx >= 0 ? 1 : -1, dx = hit.dx * dir, dz = hit.dz * dir, nx = -dz * side, nz = dx * side;
    const c = s.curb(hit.x, hit.z, nx, nz, hit.road);
    const walk = s.road(hit.x + nx * (c + 3), hit.z + nz * (c + 3), 8, (r: Road) => !isDrivable(r) && r.kind !== 'rail');
    if (!walk) return null;
    let edge = (walk.x - hit.x) * nx + (walk.z - hit.z) * nz - c - Math.max(walk.road.width || 2, 1.9) / 2 - 0.1;
    const lawn = (d: number) => s.surface(hit.x + nx * (c + d), hit.z + nz * (c + d)) === 'grass';
    if (s.services.world && lawn(1)) {
      for (let d = 1; d < edge; d += 0.25) if (!lawn(d)) { edge = d - 0.1; break; }
    }
    const at = (d: number): XZ => [hit.x + nx * (c + d), hit.z + nz * (c + d)];
    return { width: edge, at, yaw: yawFromDir(-nx, -nz) };
  }
}
