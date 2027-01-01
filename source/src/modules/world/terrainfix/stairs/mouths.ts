
import type { XZ } from '../../../../core/data.ts';
import { outDir, type Edge } from '../../graph.ts';
import { hwAt, isShared, type Layout, type Street } from '../../layout.ts';
import { cutBy, type CurbPlan, type Opening } from '../../realism/curbs-plan.ts';
import { wayOf } from '../../tags.ts';
import { cellKey, clamp, lerp, segX, type Line } from '../../util.ts';

export interface Mouth { host: Street; side: number; s: number; x: number; z: number; walk: Edge; rank: number }

export interface Lender {
  file(m: Mouth, make: () => Opening | null): void;
  own(x: number, z: number, r: number): Opening[];
  ramp(st: Street, s: number, w: number, side: number): Opening | null;
}

const CELL = 32, REACH = 30;
const KEY = 0.3;

const curbed = (st: Street) => st.e.cls === 'drive' && !st.e.hidden && !st.prof && !st.minor && (st.side[0].curb || st.side[1].curb);
const walks = (st: Street) => { const e = st.e; return e.cls === 'walk' && !e.hidden && !e.bridge && !st.prof && e.kind !== 'steps' && e.hw >= 0.7; };

export class Mouths {
  private plan: CurbPlan; private lend: Lender;
  private done = new Set<Street>(); private cells = new Set<number>();

  constructor(plan: CurbPlan, lend: Lender) { this.plan = plan; this.lend = lend; }

  around(x0: number, z0: number, x1: number, z1: number) {
    for (let i = Math.floor((x0 - REACH) / CELL); i <= Math.floor((x1 + REACH) / CELL); i++) for (let j = Math.floor((z0 - REACH) / CELL); j <= Math.floor((z1 + REACH) / CELL); j++) {
      const key = cellKey(i, j);
      if (this.cells.has(key)) continue;
      this.cells.add(key);
      const L = this.plan.lay;
      for (const { e } of L.g.segs.at((i + 0.5) * CELL, (j + 0.5) * CELL)) if (e.cls === 'drive') this.of(L.streets[e.i]);
    }
  }
  of(st: Street) {
    if (this.done.has(st)) return;
    this.done.add(st);
    if (!curbed(st)) return;
    for (const m of mouthsOf(this.plan, st)) this.lend.file(m, () => this.open(m));
  }

  private open(m: Mouth): Opening | null {
    const { host, side, s } = m, [, , tx, tz] = host.e.line.at(s), d = side ? 1 : -1, nx = -tz * d, nz = tx * d;
    const own = this.lend.own(m.x, m.z, 22);
    for (const r of own) {
      if (cutBy(r, m.x, m.z, nx, nz) > 0.6) return null;
      if (r.kind !== 'ramp' || r.nx * nx + r.nz * nz < 0.5 || Math.hypot(r.x - m.x, r.z - m.z) > 7.5) continue;

      const mate = served(this.plan, r);
      if (!mate || mate === m.walk) return null;
      if (bikes(mate) === bikes(m.walk) && (r.key === 2 || r.key === 0.6 || host.e.rank > 1)) return null;
    }
    const o = this.lend.ramp(host, s, Math.max(2.4, m.walk.hw * 2 + 0.4), side);
    if (!o) return null;
    if (Math.hypot(o.x - m.x, o.z - m.z) > 1.2) return null;
    for (const r of own) if (cutBy(r, o.x, o.z, nx, nz) > 0.6) return null;
    if (m.walk.kind === 'cycleway' && m.walk.tags.foot !== 'yes' && m.walk.tags.foot !== 'designated') o.tactile = false;
    o.key = KEY + m.rank * 0.05 + Math.min(m.walk.hw, 4) / 100;
    return o;
  }
}

const bikes = (e: Edge) => e.kind === 'cycleway' || e.tags.bicycle === 'designated';

function served(plan: CurbPlan, r: Opening): Edge | undefined {
  const x = r.x + r.nx * 1.2, z = r.z + r.nz * 1.2;
  for (const h of plan.lay.g.near(x, z, 1, (e) => e.cls === 'walk' && !e.hidden)) if (Math.abs(h.dx * r.nx + h.dz * r.nz) > 0.6) return h.e;
  return undefined;
}

export function beside(o: Opening, r: Opening) {
  if (o.key >= 0.5 || o.kind !== 'ramp' || r.kind !== 'ramp' || !o.depth || o.nx * r.nx + o.nz * r.nz < 0.9) return false;
  return !r.depth || Math.abs((o.x - r.x) * r.tx + (o.z - r.z) * r.tz) >= r.half + o.half + 0.2;
}

function enters(H: Line, e: Edge, s: number, dir: number, dx: number, dz: number, depth: number) {
  let cur = e, q = s, gone = 0;
  const most = depth * 2 + 2;
  for (let hops = 0; hops < 6; hops++) {
    const left = dir > 0 ? cur.line.len - q : q;
    for (let t = Math.min(0.5, left); ; t = Math.min(left, t + 0.5)) {
      const [x, z] = cur.line.pt(q + dir * t);
      if (H.probeAll(x, z).d <= depth) return true;
      if (gone + t > most) return false;
      if (t >= left) break;
    }
    gone += left;
    const n = dir > 0 ? cur.b : cur.a;
    let next: Edge | undefined, best = 0.5;
    for (const o of n.edges) {
      if (o === cur || o.cls !== 'walk' || o.hidden) continue;
      const [ox, oz] = outDir(o, n, 3), c = ox * dx + oz * dz;
      if (c > best) { best = c; next = o; }
    }
    if (!next) return false;
    cur = next; dir = cur.a === n ? 1 : -1; q = dir > 0 ? 0 : cur.line.len;
  }
  return false;
}

export function mouthsOf(plan: CurbPlan, host: Street): Mouth[] {
  const L: Layout = plan.lay, H = host.e.line, out: Mouth[] = [];
  const lo = host.end[0].junction ? Math.max(0, host.end[0].trim - 3) : 0, hi = H.len - (host.end[1].junction ? Math.max(0, host.end[1].trim - 3) : 0);
  for (let k = 0; k < H.p.length - 1; k++) {
    const a = H.p[k], b = H.p[k + 1], l = H.s[k + 1] - H.s[k];
    if (l < 0.05 || H.s[k + 1] < lo || H.s[k] > hi) continue;
    const tx = (b[0] - a[0]) / l, tz = (b[1] - a[1]) / l, w0 = hwAt(host, H.s[k]), w1 = hwAt(host, H.s[k + 1]), r = Math.max(w0, w1);
    for (const { st: w, k: j } of L.cover.box(Math.min(a[0], b[0]) - r, Math.min(a[1], b[1]) - r, Math.max(a[0], b[0]) + r, Math.max(a[1], b[1]) + r)) {
      const e = w.e;
      if (e.cls !== 'walk') continue;
      const c = e.line.p[j], f = e.line.p[j + 1], m = e.line.s[j + 1] - e.line.s[j];
      if (m < 0.05) continue;
      const ex = (f[0] - c[0]) / m, ez = (f[1] - c[1]) / m, vn = Math.abs(-ex * tz + ez * tx);
      if (vn < 0.65 || !walks(w)) continue;
      for (const side of [0, 1]) {
        const sd = host.side[side];
        if (!sd.curb || sd.walk) continue;
        const d = side ? 1 : -1, g = 0.4, A: XZ = [a[0] - tz * w0 * d - tx * g, a[1] + tx * w0 * d - tz * g], B: XZ = [b[0] - tz * w1 * d + tx * g, b[1] + tx * w1 * d + tz * g];
        const hit = segX(A, B, [c[0] - ex * 0.02, c[1] - ez * 0.02], [f[0] + ex * 0.02, f[1] + ez * 0.02]);
        if (!hit) continue;
        const x = lerp(A[0], B[0], hit[0]), z = lerp(A[1], B[1], hit[0]);
        const s = clamp(H.s[k] - g + (l + 2 * g) * hit[0], 0, H.len), q = clamp(e.line.s[j] - 0.02 + (m + 0.04) * hit[1], 0, e.line.len);
        if (s < lo || s > hi || isShared(host, s, side) || (vn > 0.95 && host.cross.some((o) => Math.abs(o.s - s) < 0.8))) continue;
        const dir = (-ex * tz + ez * tx) * d < 0 ? 1 : -1, ix = ex * dir, iz = ez * dir;
        if (!enters(H, e, q, dir, ix, iz, Math.max(0.8, hwAt(host, s) * 0.4))) continue;
        if (!leads(plan, e, q, -dir)) continue;
        if (plan.inside(x - ix * 1.2, z - iz * 1.2)) continue;
        const role = wayOf(e.tags), rank = role === 'crossing' ? 2 : 1;
        const twin = out.findIndex((o) => o.side === side && Math.abs(o.s - s) < 1.5);
        const mouth = { host, side, s, x, z, walk: e, rank };
        if (twin < 0) out.push(mouth);
        else if (rank > out[twin].rank || (rank === out[twin].rank && e.hw > out[twin].walk.hw)) out[twin] = mouth;
      }
    }
  }
  return out;
}

function leads(plan: CurbPlan, e: Edge, q: number, dir: number) {
  const vis = (o: Edge) => { const w = plan.lay.streets[o.i]; return (plan.paved ? plan.paved.walks(w) : w.vis) ?? []; };
  const probe = q + dir * 1.0;
  if (probe >= 0 && probe <= e.line.len) return vis(e).some(([a, b]) => probe >= a && probe <= b);
  const n = dir > 0 ? e.b : e.a, rest = dir > 0 ? probe - e.line.len : -probe;
  return n.edges.some((o) => {
    if (o === e || o.cls !== 'walk' || o.hidden) return false;
    const t = Math.min(rest, o.line.len), p = o.a === n ? t : o.line.len - t;
    return vis(o).some(([a, b]) => p >= a - 0.05 && p <= b + 0.05);
  });
}
