import { isDrivable, inPolygon, yawForward, yawFromDir } from '../../../../core/geo.ts';
import { Buf, solid, type Kit, type P2, type Surf, type V3 } from '../../kit.ts';
import type { Collider, Item, ItemOpts, Site } from '../../site.ts';
import { BRICK, CONCRETE, STONE, pickets, post, wall } from './pieces.ts';
import { MULCH, boulder, density, plant, type Plant, type Trim } from './plants.ts';

const SOFT = new Set(['grass', 'mulch', 'dirt']);
type Obstacle = [x: number, z: number, r: number];

export const out = (o: P2, yaw: number, x: number, z: number): P2 => {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return [o[0] + x * c + z * s, o[1] - x * s + z * c];
};
export const face = (dx: number, dz: number) => yawFromDir(dx, dz);

export interface Cut { x: number; z: number; nx: number; nz: number; hw: number; y: number; tilt?: number; u: number }
export interface Drift { p: Plant; every: number; at?: number; h?: number; group?: [len: number, gap: number, offset?: number]; phase?: number }
export const turns = (a: [Plant, number], b: [Plant, number], at: number, len: number, every = 1, gap = 0): Drift[] => {
  const e = (q: [Plant, number]) => every * (q[0] === 'box' || q[0] === 'yew' ? 1.15 : q[0] === 'reed' ? 0.8 : 0.9);
  return [{ p: a[0], h: a[1], at, every: e(a), group: [len, len + gap * 2, 0] }, { p: b[0], h: b[1], at, every: e(b), group: [len, len + gap * 2, len + gap] }];
};

export interface BedOpts {
  w: number;
  min?: number;
  mix: Drift[];
  cover?: Surf;
  raise?: number;
  edge?: 'concrete' | 'none' | 'brick';
  seek?: number;
  rocks?: number;
  shortest?: number;
}

export class Ground {
  readonly s: Site;
  readonly low: boolean;
  private taken: Obstacle[] = [];
  private signs: Obstacle[] = [];
  private lines: [P2, P2][] = [];
  constructor(s: Site) {
    this.s = s; this.low = s.quality === 'low'; density.models = !this.low;
    for (const p of s.ctx.data.props ?? []) if (p.points && s.inside(p.at[0], p.at[1]) && /fence|wall|hedge|chain/.test(p.kind)) for (let i = 1; i < p.points.length; i++) this.lines.push([p.points[i - 1], p.points[i]]);
    for (const f of s.fronts()) {
      if (f.mode === 'kiosk') this.signs.push([f.center[0], f.center[1], 4.5]);
      for (const c of f.cover ?? []) if (c.bottom === c.top && c.width > 0.5) this.signs.push([c.center[0], c.center[1], Math.max(1, c.width / 2)]);
    }
  }

  soft(x: number, z: number) { return SOFT.has(this.s.surface(x, z)); }

  around(cx: number, cz: number, R: number, clear = 0.35) {
    const s = this.s, { geo, data } = s.ctx, obs: Obstacle[] = [];
    for (const p of s.props(cx, cz, R + 8)) {
      if (Math.abs(p.x - cx) > R + 10 || Math.abs(p.z - cz) > R + 10) continue;
      obs.push([p.x, p.z, (p.radius ?? (/bench|rack|bin|cabinet/.test(p.kind) ? 1.1 : 0.45)) + clear]);
    }
    for (const t of s.trees(cx, cz, R + 3)) obs.push([t.x, t.z, t.trunk + 0.45]);
    for (const t of data.transit?.stops ?? []) if (Math.abs(t.at[0] - cx) < R + 6 && Math.abs(t.at[1] - cz) < R + 6) obs.push([t.at[0], t.at[1], 4.2]);
    for (const o of [...this.signs, ...this.taken]) if (Math.hypot(o[0] - cx, o[1] - cz) < R + o[2] + 1) obs.push(o);
    const doors: { at: P2; f: P2; half: number }[] = [];
    const door = (at: P2, yaw: number, w = 1.5) => doors.push({ at, f: Number.isFinite(yaw) ? yawForward(yaw) : [0, 0], half: 1.2 + Math.max(0, (w - 1.5) / 2) });
    const blds = geo.buildingsNear(cx, cz, R + 4).filter((b) => b.height > 0);
    for (const b of blds) for (const e of s.entrances(b)) door(e.at, e.yaw, e.width);
    for (const f of s.services.signage?.near(cx, cz, R + 20) ?? []) door(f.door, f.yaw);
    const segs: [P2, P2, number][] = [];
    for (const [a, b] of this.lines) if (Math.abs(a[0] - cx) < R + 150 && Math.abs(a[1] - cz) < R + 150) segs.push([a, b, 0.3]);
    for (const b of blds) { const q = b.polygon[0]; for (let i = 0; i < q.length; i++) segs.push([q[i], q[(i + 1) % q.length], 0.2]); }
    for (const { road: r } of geo.roadsNear(cx, cz, R + 30)) {
      if (r.tunnel || r.bridge) continue;
      const cross = r.tags?.footway === 'crossing' || !!r.tags?.crossing;
      const half = (r.width || 3) / 2;
      const pad = isDrivable(r) ? (s.services.world ? (r.kind === 'service' ? Math.min(half, 1.8) : half * 0.8) : half) + clear : r.kind === 'rail' ? (r.width || 3) / 2 + 1.5 : cross ? 1.5 : Math.max(0.95, (r.width || 1.6) / 2) + 0.15;
      for (let i = 1; i < r.points.length; i++) segs.push([r.points[i - 1], r.points[i], pad]);
    }
    const B = 4, X0 = cx - R - 8, Z0 = cz - R - 8, N = Math.ceil((2 * R + 16) / B);
    const grid: [ax: number, az: number, dx: number, dz: number, inv: number, pad2: number][][] = [];
    const put = (seg: [P2, P2, number]) => {
      const [[ax, az], [bx, bz], pad] = seg;
      const x0 = Math.min(ax, bx) - pad, x1 = Math.max(ax, bx) + pad, z0 = Math.min(az, bz) - pad, z1 = Math.max(az, bz) + pad;
      if (x1 < X0 || z1 < Z0 || x0 > X0 + N * B || z0 > Z0 + N * B) return;
      const dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz, e: [number, number, number, number, number, number] = [ax, az, dx, dz, l ? 1 / l : 0, pad * pad];
      const i1 = Math.min(N - 1, Math.floor((x1 - X0) / B)), j1 = Math.min(N - 1, Math.floor((z1 - Z0) / B));
      for (let i = Math.max(0, Math.floor((x0 - X0) / B)); i <= i1; i++) for (let j = Math.max(0, Math.floor((z0 - Z0) / B)); j <= j1; j++) (grid[i * N + j] ??= []).push(e);
    };
    for (const seg of segs) put(seg);
    for (const [x, z, r] of obs) if (r > 0) put([[x, z], [x, z], r]);
    const near = blds.map((b) => b.polygon);
    return (x: number, z: number): boolean => {
      const i = Math.floor((x - X0) / B), j = Math.floor((z - Z0) / B), cell = i >= 0 && j >= 0 && i < N && j < N ? grid[i * N + j] : undefined;
      if (cell) for (const [ax, az, dx, dz, inv, pad2] of cell) {
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) * inv)), ex = x - ax - dx * t, ez = z - az - dz * t;
        if (ex * ex + ez * ez < pad2) return false;
      }
      for (const d of doors) {
        const dx = x - d.at[0], dz = z - d.at[1], m = d.half;
        if (dx * dx + dz * dz > 400) continue;
        const ahead = dx * d.f[0] + dz * d.f[1];
        if (dx * dx + dz * dz < m * m || (ahead > -0.5 && ahead < this.walk && Math.abs(dz * d.f[0] - dx * d.f[1]) < m)) return false;
      }
      for (const q of near) if (inPolygon(q, x, z)) return false;
      return s.inside(x, z);
    };
  }

  claim(x: number, z: number, r: number) { this.taken.push([x, z, r]); }

  private trim: Trim | null = null;
  palette(t: Trim | null) { this.trim = t; }
  private batch(draw: (k: Kit) => void): (k: Kit) => void {
    const t = this.trim;
    return (k) => {
      density.trim = t;
      draw(k);
      density.trim = null;
      fold(k, '@leaf');
      if (!k.near) for (const key of [...k.bufs.keys()]) if (key !== '@solid' && key !== '@spray') fold(k, key);
    };
  }

  put(o: ItemOpts) { return this.s.put({ ...o, draw: this.batch(o.draw) }); }
  walk = 12;

  piece(o: Omit<ItemOpts, 'draw'> & { size?: P2; off?: number }, draw: (k: Kit, G: (x: number, z: number) => number) => void, reach = 3): Item | null {
    const [hx, hz] = o.size ?? [o.r ?? 0.5, o.r ?? 0.5], off = o.off ?? 0, yaw = o.yaw ?? 0, r = Math.max(hx, hz), m = Math.min(hx, hz), ok = this.around(o.x, o.z, reach + r + 4, 0.4);
    const probe: P2[] = [[0, 0], [0.55, 0], [-0.55, 0], ...Array.from({ length: 16 }, (_, i): P2 => [Math.cos((i / 16) * 6.2832), Math.sin((i / 16) * 6.2832)])];
    const fits = (x: number, z: number) => probe.every(([a, b]) => { const [px, pz] = out([x, z], yaw, a * hx, b * hz + off); return ok(px, pz) && this.soft(px, pz); });
    for (let d = 0; d <= reach; d += 0.75) {
      const n = d ? Math.ceil(d * 6) : 1;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2, x = o.x + Math.cos(a) * d, z = o.z + Math.sin(a) * d;
        if (!fits(x, z)) continue;
        const steps = Math.ceil((r - m) / m);
        for (let j = -steps; j <= steps; j++) { const t = steps ? (j / steps) * (r - m) : 0; this.claim(...out([x, z], yaw, hx > hz ? t : 0, (hx > hz ? 0 : t) + off), m); }
        const y = this.s.ground(x, z), G = this.heights([x, z], y, yaw, hx + 1, hz + Math.abs(off) + 1);
        return this.put({ ...o, r: m, x, y, z, footing: 'free', draw: (k) => draw(k, G) });
      }
    }
    this.s.refused.push({ kind: o.kind, x: o.x, z: o.z, why: this.s.blocked(o.x, o.z, m) ?? 'crowded' });
    return null;
  }

  heights(o: P2, y: number, yaw: number, hx: number, hz: number) {
    const q = 1, nx = Math.ceil((2 * hx) / q), nz = Math.ceil((2 * hz) / q);
    let grid: Float32Array | null = null;
    return (x: number, z: number) => {
      if (!grid) { grid = new Float32Array((nx + 1) * (nz + 1)); for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) grid[j * (nx + 1) + i] = this.s.ground(...out(o, yaw, -hx + i * q, -hz + j * q)) - y; }
      const g = grid;
      const fx = Math.max(0, Math.min(nx - 0.001, (x + hx) / q)), fz = Math.max(0, Math.min(nz - 0.001, (z + hz) / q)), i = Math.floor(fx), j = Math.floor(fz), a = fx - i, b = fz - j, c = j * (nx + 1) + i, d = c + nx + 1;
      return (g[c] * (1 - a) + g[c + 1] * a) * (1 - b) + (g[d] * (1 - a) + g[d + 1] * a) * b;
    };
  }

  private runs(path: P2[], o: { w: number; min: number; seek: number; step: number; fixed?: boolean; shortest?: number }): Probe[][] {
    const pts: Probe[] = [];
    let u = 0;
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / o.step));
      for (let j = i === 1 ? 0 : 1; j <= n; j++) pts.push({ p: [a[0] + ((b[0] - a[0]) * j) / n, a[1] + ((b[1] - a[1]) * j) / n], n: [-(b[1] - a[1]) / L, (b[0] - a[0]) / L], u: u + (L * j) / n, b: 0, hw: 0 });
      u += L;
    }
    for (let i = 1; i + 1 < pts.length; i++) {
      const a = pts[i - 1].p, b = pts[i + 1].p, L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      pts[i].n = [-(b[1] - a[1]) / L, (b[0] - a[0]) / L];
    }
    const xs = path.map((p) => p[0]), zs = path.map((p) => p[1]), X0 = Math.min(...xs), X1 = Math.max(...xs), Z0 = Math.min(...zs), Z1 = Math.max(...zs);
    const ok = this.around((X0 + X1) / 2, (Z0 + Z1) / 2, Math.hypot(X1 - X0, Z1 - Z0) / 2 + o.seek + o.w);
    const lim = Math.ceil((o.seek + o.w / 2) * 4);
    let prev = 0, prevHw = 0;
    for (const c of pts) {
      const free = (d: number) => { const x = c.p[0] + c.n[0] * d, z = c.p[1] + c.n[1] * d; return ok(x, z) && this.soft(x, z); };
      if (o.fixed) { if (free(0) && free(0.3) && free(-0.3)) c.hw = 0.05; continue; }
      if (prevHw >= o.w / 2 - 0.01 && free(prev - prevHw) && free(prev + prevHw) && free(prev)) { c.b = prev; c.hw = prevHw; continue; }
      let score = 1e9, start: number | null = null;
      for (let i = -lim; i <= lim + 2; i += 2) {
        const d = i / 4, f = i <= lim && free(d);
        if (f && start === null) start = i > -lim && free(d - 0.25) ? d - 0.25 : d;
        if (f || start === null) continue;
        const lo = start, hi = i - 1 <= lim && free(d - 0.25) ? d - 0.25 : d - 0.5, w = Math.min(o.w, hi - lo);
        if (w < o.min) { start = null; continue; }
        if (w >= o.min) {
          const m = Math.max(lo + w / 2, Math.min(hi - w / 2, prev * 0.7)), sc = Math.abs(m - prev) + Math.abs(m) * 0.5 + (o.w - w);
          if (sc < score) { score = sc; c.b = m; c.hw = w / 2; }
        }
        start = null;
      }
      if (c.hw) { prev = c.b; prevHw = c.hw; } else prevHw = 0;
    }
    const res: Probe[][] = [];
    let cur: Probe[] = [];
    const flush = () => { if (cur.length > 1 && cur[cur.length - 1].u - cur[0].u >= (o.shortest ?? (o.fixed ? 1.8 : 2.3))) res.push(cur); cur = []; };
    for (const c of pts) {
      const l = cur[cur.length - 1];
      if (!c.hw || (l && Math.abs(c.b - l.b) > 0.8)) flush();
      if (c.hw) cur.push(c);
    }
    flush();
    return res;
  }

  private pieces(run: Probe[], max: number, taper: number) {
    const W = run.map((c, i) => {
      const nb = run.slice(Math.max(0, i - 2), i + 3), mid = nb.reduce((s, q) => s + q.b, 0) / nb.length, hw = nb.reduce((s, q) => s + q.hw, 0) / nb.length;
      const lo = Math.max(c.b - c.hw, mid - hw), hi = Math.min(c.b + c.hw, mid + hw), b = hi - lo > 0.3 || c.hw < 0.1 ? (lo + hi) / 2 : c.b;
      return { x: c.p[0] + c.n[0] * b, z: c.p[1] + c.n[1] * b, n: c.n, hw: c.hw < 0.1 ? c.hw : Math.max(0.2, hi - lo > 0.3 ? (hi - lo) / 2 : c.hw), u: c.u };
    });
    const total = W[W.length - 1].u - W[0].u, per = Math.ceil((W.length - 1) / Math.max(1, Math.ceil(total / max)));
    if (taper) for (const w of W) { const e = Math.min(w.u - W[0].u, W[W.length - 1].u - w.u), t = Math.min(1, e / Math.max(1, w.hw * 1.6)); w.hw *= 1 - taper * (1 - t) * (1 - t); }
    const res: { o: P2; y: number; yaw: number; cuts: Cut[]; first: boolean; last: boolean }[] = [];
    for (let i = 0; i < W.length - 1; i += per) {
      const seg = W.slice(i, Math.min(W.length, i + per + 1)), a = seg[0], b = seg[seg.length - 1];
      const o: P2 = [(a.x + b.x) / 2, (a.z + b.z) / 2], yaw = Math.atan2(-(b.z - a.z), b.x - a.x), c = Math.cos(yaw), s = Math.sin(yaw), y = this.s.ground(...o);
      res.push({ o, y, yaw, first: i === 0, last: i + per >= W.length - 1, cuts: seg.map((w) => {
        const dx = w.x - o[0], dz = w.z - o[1], g = this.s.ground(w.x, w.z) - y;
        const e = this.s.ground(w.x - w.n[0] * w.hw, w.z - w.n[1] * w.hw) - this.s.ground(w.x + w.n[0] * w.hw, w.z + w.n[1] * w.hw);
        return { x: dx * c - dz * s, z: dx * s + dz * c, nx: w.n[0] * c - w.n[1] * s, nz: w.n[0] * s + w.n[1] * c, hw: w.hw, y: g, tilt: -e / 2, u: w.u };
      }) });
    }
    return res;
  }

  bed(path: P2[], o: BedOpts) {
    const edge = o.edge ?? 'none', hard = edge === 'brick' || edge === 'concrete';
    const runs = this.runs(path, { w: o.w, min: o.min ?? Math.min(o.w, 0.75), seek: o.seek ?? 1.5, step: 1.2, shortest: o.shortest });
    if (!runs.length) this.s.refused.push({ kind: 'bed', x: path[0][0], z: path[0][1], why: 'crowded' });
    const raise = o.raise ?? (edge === 'brick' ? 0.45 : 0.08);
    for (const run of runs) {
      for (const pc of this.pieces(run, 12, hard ? 0.5 : 0.65)) {
        const collide: Collider[] = [];
        if (raise > 0.3) for (let i = 1; i < pc.cuts.length; i++) {
          const a = pc.cuts[i - 1], b = pc.cuts[i];
          collide.push({ x: (a.x + b.x) / 2, y: Math.min(a.y, b.y) - 0.2, z: (a.z + b.z) / 2, w: Math.hypot(b.x - a.x, b.z - a.z), h: raise + 0.25, d: a.hw + b.hw });
        }
        this.put({ kind: 'bed', x: pc.o[0], y: pc.y, z: pc.o[1], yaw: pc.yaw, r: 0.8, footing: 'free', collide, draw: (k) => drawBed(k, pc.cuts, o, raise, [pc.first, pc.last]) });
      }
      for (const c of run) this.claim(c.p[0] + c.n[0] * c.b, c.p[1] + c.n[1] * c.b, c.hw + 0.3);
    }
  }

  barrier(path: P2[], o: { h: number; style: 'fence' | 'screen'; body?: Surf; every?: number; pier?: (k: Kit, x: number, h: number) => void }) {
    const runs = this.runs(path, { w: 0.1, min: 0.1, seek: 0, fixed: true, step: 2.4 });
    if (!runs.length) this.s.refused.push({ kind: o.style, x: path[0][0], z: path[0][1], why: 'crowded' });
    for (const run of runs) {
      for (const pc of this.pieces(run, 10, 0)) {
        const collide: Collider[] = [], spans: { x: number; z: number; y: number; len: number; yaw: number; i: number }[] = [];
        for (let i = 1; i < pc.cuts.length; i++) {
          const a = pc.cuts[i - 1], b = pc.cuts[i], len = Math.hypot(b.x - a.x, b.z - a.z), yaw = Math.atan2(-(b.z - a.z), b.x - a.x), y = Math.min(a.y, b.y);
          spans.push({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, y, len, yaw, i: i - 1 });
          const slant = Math.abs(Math.sin(yaw)), part = slant > 0.15 ? 1 / 3 : 1;
          for (let t = part / 2; t < 1; t += part) {
            collide.push({ x: a.x + (b.x - a.x) * t, y: y - 0.1, z: a.z + (b.z - a.z) * t, w: Math.max(0.3, len * part * Math.abs(Math.cos(yaw))), h: o.h + 0.1, d: (o.style === 'fence' ? 0.15 : 0.4) + slant * len * part * 0.5 });
          }
        }
        const end = (k: Kit, x: number, big: boolean) => { if (big && o.pier) o.pier(k, x, o.h); else if (o.style === 'fence') post(k, x, 0, o.h); };
        this.put({ kind: o.style, x: pc.o[0], y: pc.y, z: pc.o[1], yaw: pc.yaw, r: 0.5, footing: 'free', collide, draw: (k) => spans.forEach((sp, j) => k.at(sp.x, sp.y, sp.z, sp.yaw, () => {
          const L = sp.len / 2;
          if (o.style === 'fence') pickets(k, -L, L, 0, o.h);
          else { wall(k, sp.len, o.h * 0.45, 0.36, o.body); pickets(k, -L, L, o.h * 0.45 + 0.08, o.h * 0.55); }
          end(k, -L, sp.i % (o.every ?? 2) === 0);
          if (j === spans.length - 1 && pc.last) end(k, L, true);
        })) });
      }
      for (const c of run) this.claim(c.p[0], c.p[1], o.style === 'fence' ? -0.2 : 0.1);
    }
  }
}

function fold(k: Kit, key: string) {
  const b = k.bufs.get(key);
  if (!b) return;
  k.bufs.delete(key);
  const into = k.bufs.get('@solid');
  if (!into) { b.both = false; k.bufs.set('@solid', b); if (!key.startsWith('@')) for (let i = 0; i < b.srf.length; i += 3) b.srf[i] = 0.85; return; }
  const base = into.pos.length / 3, own = key.startsWith('@');
  for (let i = 0; i < b.pos.length; i++) { into.pos.push(b.pos[i]); into.nor.push(b.nor[i]); into.col.push(b.col[i]); into.srf.push(own || i % 3 ? b.srf[i] : 0.85); }
  for (const u of b.uv) into.uv.push(u);
  for (const i of b.idx) into.idx.push(base + i);
}

interface Probe { p: P2; n: P2; u: number; b: number; hw: number }

function on(c: Cut[], u: number, f: number): V3 {
  let i = 1;
  while (i < c.length - 1 && c[i].u < u) i++;
  const a = c[i - 1], b = c[i], t = Math.max(0, Math.min(1, (u - a.u) / (b.u - a.u || 1))), L = (p: number, q: number) => p + (q - p) * t, d = L(a.hw, b.hw) * f;
  return [L(a.x, b.x) + L(a.nx, b.nx) * d, L(a.y, b.y) + L(a.tilt ?? 0, b.tilt ?? 0) * f, L(a.z, b.z) + L(a.nz, b.nz) * d];
}

export function ribbon(k: Kit, surf: Surf, c: Cut[], prof: [number, number, number][], caps: [boolean, boolean] = [false, false], soft = false) {
  const off = (q: Cut, [f, inset]: [number, number, number]) => f * Math.max(0.02, q.hw - inset);
  const P = (q: Cut, p: [number, number, number]): V3 => { const d = off(q, p); return [q.x + q.nx * d, q.y + p[2] + (q.tilt ?? 0) * p[0], q.z + q.nz * d]; };
  if (soft) k.grid(surf, c.map((q) => prof.map((p) => P(q, p))));
  else for (let i = 1; i < c.length; i++) for (let j = 1; j < prof.length; j++) {
    const a = prof[j - 1], b = prof[j], q = c[i - 1], r = c[i], across = off(q, b) - off(q, a), up = b[2] - a[2];
    k.face(surf, [P(q, a), P(r, a), P(r, b), P(q, b)], { toward: [-q.nx * up, across, -q.nz * up] });
  }
  if (caps[0]) k.face(surf, prof.map((p) => P(c[0], p)), { toward: [c[0].x - c[1].x, 0, c[0].z - c[1].z] });
  const n = c.length - 1;
  if (caps[1]) k.face(surf, prof.map((p) => P(c[n], p)), { toward: [c[n].x - c[n - 1].x, 0, c[n].z - c[n - 1].z] });
}

export const ROCK = solid(0x6f685e, { rough: 0.85 });
export const hash = (n: number) => { const v = Math.sin(n * 12.9898) * 43758.5453; return v - Math.floor(v); };

function drawBed(k: Kit, all: Cut[], o: BedOpts, raise: number, caps: [boolean, boolean]) {
  const c = k.near ? all : all.filter((_, i) => i % 2 === 0 || i === all.length - 1), cover = o.cover ?? MULCH, edge = o.edge ?? 'none';
  let base = raise * 0.9;
  if (edge === 'concrete' || edge === 'brick') {
    const t = edge === 'brick' ? 0.3 : 0.15, top = raise + 0.04, inset = edge === 'brick' ? 0.04 : 0;
    base = top;
    if (edge === 'brick') {
      ribbon(k, BRICK, c, [[-1, inset, -0.4], [-1, inset, raise - 0.07], [1, inset, raise - 0.07], [1, inset, -0.4]], caps);
      ribbon(k, STONE, c, [[-1, 0, raise - 0.07], [-1, 0, top - 0.02], [-1, 0.02, top], [1, 0.02, top], [1, 0, top - 0.02], [1, 0, raise - 0.07]], caps);
    } else ribbon(k, CONCRETE, c, [[-1, 0, -0.4], [-1, 0, top - 0.03], [-1, 0.03, top], [1, 0.03, top], [1, 0, top - 0.03], [1, 0, -0.4]], caps);
    const inner = c.map((q) => ({ ...q }));
    const pull = (a: Cut, b: Cut) => { const L = Math.hypot(b.x - a.x, b.z - a.z) || 1; a.x += ((b.x - a.x) / L) * t; a.z += ((b.z - a.z) / L) * t; };
    if (caps[0]) pull(inner[0], inner[1]);
    if (caps[1]) pull(inner[inner.length - 1], inner[inner.length - 2]);
    ribbon(k, cover, inner, [[-1, t, top + 0.012], [0, t, top + 0.06], [1, t, top + 0.012]], [false, false], true);
  } else {
    ribbon(k, cover, c, [[-1, -0.12, -0.05], [-0.85, 0, raise * 0.7], [-0.35, 0, raise * 1.15], [0.35, 0, raise * 1.15], [0.85, 0, raise * 0.7], [1, -0.12, -0.05]], caps, true);
  }
  const u0 = all[0].u, u1 = all[all.length - 1].u, thin = !k.near ? 2 : density.models ? 1 : 1.8;
  o.mix.forEach((d, di) => {
    const ph = d.phase ?? 0, every = d.every * thin;
    for (let m = Math.ceil((u0 - ph) / every); m * every + ph < u1; m++) {
      const u = m * every + ph, R = hash(m * 7.13 + di * 31.7), R2 = hash(m * 3.71 + di * 11.3 + 5);
      if (d.group) { const [len, gap, off = 0] = d.group, T = len + gap, v = (((u - off) % T) + T) % T; if (v > len) continue; }
      const uu = Math.min(u1, Math.max(u0, u + (R - 0.5) * every * 0.3));
      if ((caps[0] && uu - u0 < 0.4) || (caps[1] && u1 - uu < 0.4)) continue;
      const at = d.at ?? 0, p = on(all, uu, Math.max(-0.7, Math.min(0.7, at + (d.p === 'hedge' ? 0 : (R2 - 0.5) * 0.16))));
      const h = (d.h ?? 0.8) * (d.p === 'hedge' ? 0.97 + R2 * 0.06 : (0.85 + R2 * 0.3) * (k.near ? 1 : 1.15));
      if (d.p === 'hedge') { const a = on(all, Math.max(u0, uu - 0.5), 0), b = on(all, Math.min(u1, uu + 0.5), 0); plant(k, 'hedge', p[0], p[1] + base, p[2], h, Math.atan2(a[2] - b[2], b[0] - a[0]), 1.9 * thin, 0.85); }
      else plant(k, d.p, p[0], p[1] + base, p[2], h);
    }
  });
  if (o.rocks && k.near) for (let m = Math.ceil(u0 / o.rocks); m * o.rocks < u1 - 0.5; m++) {
    const p = on(all, m * o.rocks + 0.4, (hash(m) - 0.5) * 0.5), r = 0.25 + hash(m + 9) * 0.25;
    boulder(k, ROCK, p[0], p[1] + base - 0.02, p[2], r);
    boulder(k, ROCK, p[0] + r * 1.6, p[1] + base - 0.03, p[2] + 0.12, r * 0.5);
  }
}
