import type { Bounds, Building, Entrance, XZ } from '../../../../core/data.ts';
import type { Zone } from '../../areas.ts';
import type { Edge } from '../../graph.ts';
import type { Barrier } from '../../props.ts';
import { Grid, area, bbox, edgeDist, inPoly, segDist, type OBB } from '../../util.ts';
import type { InfraPlan } from '../plan.ts';

export const OUT = 0, WAY = 1, BLD = 2, OPEN = 3;

export interface Rect { i0: number; j0: number; i1: number; j1: number }

export class Around {
  buildings = new Grid<Building>(64);
  items = new Grid<XZ>(32);
  trees = new Grid<XZ>(32);
  walls = new Grid<Barrier>(32);
  claims = new Grid<XZ>(64);
  constructor(p: InfraPlan) {
    const M = p.M, put = <T>(g: Grid<T>, t: T, q: XZ) => g.add(t, q[0], q[1]);
    for (const b of M.input.buildings) if (b.polygon?.[0]?.length >= 3) this.buildings.addB(b, bbox(b.polygon[0]));
    for (const it of M.F.items) if (!it.off) put(this.items, [it.x, it.z], [it.x, it.z]);
    const at = new Map<string, XZ>();
    for (const q of M.input.props) { if (!q?.at) continue; if (q.kind === 'tree') put(this.trees, q.at, q.at); if (q.landmark) { put(this.claims, q.at, q.at); at.set(q.id, q.at); } }
    for (const s of M.input.sites ?? []) { const q = s.at ?? at.get(s.prop_id ?? ''); if (q) this.claims.add(q, q[0] - s.r, q[1] - s.r, q[0] + s.r, q[1] + s.r); }
    for (const w of M.F.barriers) if (!w.off && w.pts.length > 1) this.walls.addB(w, bbox(w.pts));
  }
}
export const within = <T>(g: Grid<T>, b: Bounds) => g.box(b.minX, b.minZ, b.maxX, b.maxZ);

export class Field {
  o: OBB; c: number; nu: number; nv: number; u0: number; v0: number; yaw: number;
  kind: Uint8Array;
  clear: Float32Array;
  deep: Float32Array;
  used: Uint8Array;
  bare: Uint8Array;
  region: Int32Array;
  regions: number[] = [0];
  inside = 0; built = 0; open = 0;
  edges: Edge[] = [];
  doors: Entrance[] = [];
  spurs = new Set<Edge>();

  constructor(p: InfraPlan, A: Around, z: Zone, o: OBB, allowSpurs: boolean) {
    const M = p.M, L = M.L;
    this.o = o; this.yaw = Math.atan2(-o.uz, o.ux);
    this.c = Math.max(1, Math.min(4, Math.sqrt((o.hl * o.hw * 4) / 6000)));
    this.nu = Math.ceil((o.hl * 2) / this.c) + 4; this.nv = Math.ceil((o.hw * 2) / this.c) + 4;
    this.u0 = (-this.nu * this.c) / 2; this.v0 = (-this.nv * this.c) / 2;
    const N = this.nu * this.nv;
    this.kind = new Uint8Array(N); this.used = new Uint8Array(N); this.bare = new Uint8Array(N); this.region = new Int32Array(N);
    this.clear = new Float32Array(N); this.deep = new Float32Array(N);
    const b: Bounds = { minX: z.b.minX - 15, minZ: z.b.minZ - 15, maxX: z.b.maxX + 15, maxZ: z.b.maxZ + 15 };
    const inb = (q: XZ) => q[0] > b.minX && q[0] < b.maxX && q[1] > b.minZ && q[1] < b.maxZ;
    const each = (a: XZ, e: XZ, r: number, f: (n: number) => void) => {
      const [au, av] = this.local(a[0], a[1]), [eu, ev] = this.local(e[0], e[1]);
      const i0 = Math.max(0, Math.floor((Math.min(au, eu) - r - this.u0) / this.c)), i1 = Math.min(this.nu - 1, Math.floor((Math.max(au, eu) + r - this.u0) / this.c));
      const j0 = Math.max(0, Math.floor((Math.min(av, ev) - r - this.v0) / this.c)), j1 = Math.min(this.nv - 1, Math.floor((Math.max(av, ev) + r - this.v0) / this.c));
      const A: XZ = [au, av], E: XZ = [eu, ev];
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (segDist(this.u0 + (i + 0.5) * this.c, this.v0 + (j + 0.5) * this.c, A, E) <= r) f(j * this.nu + i);
    };
    const fill = (poly: XZ[][], f: (n: number) => void) => {
      const rings = poly.map((r) => r.map((q) => this.local(q[0], q[1]))), xs: number[] = [];
      let lo = 1e9, hi = -1e9;
      for (const q of rings[0]) { lo = Math.min(lo, q[1]); hi = Math.max(hi, q[1]); }
      for (let j = Math.max(0, Math.floor((lo - this.v0) / this.c)); j < this.nv && this.v0 + j * this.c < hi; j++) {
        const v = this.v0 + (j + 0.5) * this.c; xs.length = 0;
        for (const r of rings) for (let i = 0, k = r.length - 1; i < r.length; k = i++) { const a = r[k], e = r[i]; if (a[1] > v !== e[1] > v) xs.push(a[0] + ((v - a[1]) / (e[1] - a[1])) * (e[0] - a[0])); }
        xs.sort((m, n) => m - n);
        for (let s = 0; s + 1 < xs.length; s += 2) for (let i = Math.max(0, Math.ceil((xs[s] - this.u0) / this.c - 0.5)); i < this.nu && this.u0 + (i + 0.5) * this.c < xs[s + 1]; i++) f(j * this.nu + i);
      }
    };
    const meets = (q: Bounds) => q.maxX > b.minX && q.minX < b.maxX && q.maxZ > b.minZ && q.minZ < b.maxZ;
    const claimed = within(A.claims, b).length > 0;
    fill(z.poly, (n) => { this.kind[n] = OPEN; this.inside++; });
    for (const q of M.zones.grid.box(z.b.minX, z.b.minZ, z.b.maxX, z.b.maxZ)) if (q !== z && q.pri > z.pri && q.a.kind !== 'construction' && meets(q.b)) fill(q.poly, (n) => { if (this.kind[n]) this.kind[n] = WAY; });
    const block = (n: number) => { if (this.kind[n] === OPEN) this.kind[n] = WAY; };
    const soft = (n: number) => { this.used[n] = 1; };
    for (const bl of within(A.buildings, b)) {
      fill([bl.polygon[0]], (n) => { if (this.kind[n] && this.kind[n] !== BLD) { this.kind[n] = BLD; this.built++; } });
      for (const d of bl.entrances ?? []) if (d?.at && inb(d.at)) this.doors.push(d);
    }
    const segs = M.g.segs.box(b.minX, b.minZ, b.maxX, b.maxZ).filter((sg) => !sg.e.hidden);
    const spur = (e: Edge) => allowSpurs && e.kind === 'footway' && !e.tags.footway && e.line.len < 60 && [e.a, e.b].some((g) => g.edges.length === 1 && inPoly(z.poly, g.x, g.z) && !this.doors.some((d) => Math.hypot(d.at[0] - g.x, d.at[1] - g.z) < 15));
    const seen = new Set<Edge>();
    for (const sg of segs) {
      const e = sg.e;
      if (spur(e)) { this.spurs.add(e); continue; }
      seen.add(e);
      each(e.line.p[sg.k], e.line.p[sg.k + 1], e.hw + this.c * 0.7 + 0.3, block);
    }
    this.edges = [...seen].sort((m, n) => m.i - n.i);
    const cand = new Uint8Array(N);
    for (const sg of segs) if (sg.e.cls === 'drive') each(sg.e.line.p[sg.k], sg.e.line.p[sg.k + 1], sg.e.hw + 10, (n) => { cand[n] = 1; });
    for (let n = 0; n < N; n++) {
      if (this.kind[n] !== OPEN || (!cand[n] && !claimed)) continue;
      const [x, y] = this.world(n % this.nu, Math.floor(n / this.nu));
      if ((cand[n] && (L.onRoad(x, y, 0.6) || L.band(x, y))) || (claimed && p.claimed(x, y))) this.kind[n] = WAY;
    }
    for (const d of this.doors) {
      each(d.at, d.at, 3.5, block);
      const q: XZ = [d.at[0] - Math.sin(d.yaw ?? 0) * 4, d.at[1] - Math.cos(d.yaw ?? 0) * 4];
      each(d.at, q, 1.8, block);
      const rank = (h: { e: Edge; d: number }) => h.d + (h.e.cls === 'walk' ? 0 : 15);
      const h = M.g.near(q[0], q[1], 40, (e) => !e.hidden && e.cls !== 'rail').sort((m, n) => rank(m) - rank(n))[0];
      if (h) each(q, [h.x, h.z], 1.8, block);
    }

    const outer = (q: XZ) => edgeDist(z.poly, q[0], q[1]) < 4;
    for (const q of within(A.items, b)) each(q, q, 1.5 + this.c * 0.5, soft);
    for (const q of within(A.trees, b)) { if (inPoly(z.poly, q[0], q[1]) && outer(q)) each(q, q, 3.2, block); else each(q, q, 1.8, soft); }
    for (const br of within(A.walls, b)) if (!br.off && !p.took.cleared.has(br)) for (let i = 1; i < br.pts.length; i++) if (inb(br.pts[i]) || inb(br.pts[i - 1])) each(br.pts[i - 1], br.pts[i], 0.8 + this.c * 0.5, soft);
    for (let n = 0; n < N; n++) if (this.kind[n] === OPEN) this.open++;
    const s = Math.max(2, Math.round(3 / this.c));
    if (!this.spurs.size) for (let j = 1; j < this.nv - 1; j += s) for (let i = 1; i < this.nu - 1; i += s) {
      const n = j * this.nu + i;
      if ([0, 1, -1, this.nu, -this.nu].some((q) => this.kind[n + q] !== OPEN)) continue;
      const [x, y] = this.world(i, j);
      if (!this.used[n] && !p.free(x, y, 0.1)) each([x, y], [x, y], 2.5, soft);
    }
    this.distances(this.deep, (k) => k === OPEN || k === BLD);
    this.distances(this.clear, (k) => k === OPEN);
    this.label();
  }

  at(i: number, j: number) { return i < 0 || j < 0 || i >= this.nu || j >= this.nv ? OUT : this.kind[j * this.nu + i]; }
  local(x: number, z: number): XZ { const dx = x - this.o.cx, dz = z - this.o.cz; return [dx * this.o.ux + dz * this.o.uz, -dx * this.o.uz + dz * this.o.ux]; }
  pt(u: number, v: number): XZ { return [this.o.cx + u * this.o.ux - v * this.o.uz, this.o.cz + u * this.o.uz + v * this.o.ux]; }
  world(i: number, j: number) { return this.pt(this.u0 + (i + 0.5) * this.c, this.v0 + (j + 0.5) * this.c); }
  cell(u: number, v: number) { const i = Math.floor((u - this.u0) / this.c), j = Math.floor((v - this.v0) / this.c); return i < 0 || j < 0 || i >= this.nu || j >= this.nv ? -1 : j * this.nu + i; }
  cellAt(x: number, z: number) { const [u, v] = this.local(x, z); return this.cell(u, v); }

  private distances(d: Float32Array, ok: (k: number) => boolean) {
    const W = this.nu, H = this.nv, a = this.c, g = this.c * Math.SQRT2;
    for (let n = 0; n < d.length; n++) d[n] = ok(this.kind[n]) ? 1e6 : 0;
    for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) { const n = j * W + i; if (d[n]) d[n] = Math.min(d[n], d[n - 1] + a, d[n - W] + a, d[n - W - 1] + g, d[n - W + 1] + g); }
    for (let j = H - 2; j > 0; j--) for (let i = W - 2; i > 0; i--) { const n = j * W + i; if (d[n]) d[n] = Math.min(d[n], d[n + 1] + a, d[n + W] + a, d[n + W + 1] + g, d[n + W - 1] + g); }
  }

  rim() { return this.c * 1.9; }
  private label() {
    const W = this.nu, rim = this.rim(), st: number[] = [];
    const ok = (n: number) => this.deep[n] >= rim && !this.region[n];
    for (let s = 0; s < this.deep.length; s++) {
      if (!ok(s)) continue;
      const id = this.regions.length; let cnt = 0;
      this.region[s] = id; st.push(s);
      while (st.length) {
        const n = st.pop()!;
        if (this.kind[n] === OPEN) cnt++;
        for (const m of [n - 1, n + 1, n - W, n + W]) if (ok(m)) { this.region[m] = id; st.push(m); }
      }
      this.regions.push(cnt * this.c * this.c);
    }
  }

  private box(u: number, v: number, w: number, d: number, pad: number) {
    this.r[0] = Math.floor((u - w / 2 - pad - this.u0) / this.c); this.r[1] = Math.floor((u + w / 2 + pad - this.u0) / this.c);
    this.r[2] = Math.floor((v - d / 2 - pad - this.v0) / this.c); this.r[3] = Math.floor((v + d / 2 + pad - this.v0) / this.c);
    return this.r;
  }
  private r = [0, 0, 0, 0];
  fits(u: number, v: number, w: number, d: number, pad = 0.5) {
    const [i0, i1, j0, j1] = this.box(u, v, w, d, pad), gap = 0.9;
    if (i0 < 1 || j0 < 1 || i1 >= this.nu - 1 || j1 >= this.nv - 1) return false;
    for (let j = j0; j <= j1; j++) for (let n = j * this.nu + i0, e = j * this.nu + i1; n <= e; n++) if (this.used[n] || !this.region[n] || this.clear[n] < gap) return false;
    return true;
  }
  take(u: number, v: number, w: number, d: number, pad = 0.5) {
    const [i0, i1, j0, j1] = this.box(u, v, w, d, pad);
    for (let j = Math.max(0, j0); j <= Math.min(this.nv - 1, j1); j++) this.used.fill(1, j * this.nu + Math.max(0, i0), j * this.nu + Math.min(this.nu - 1, i1) + 1);
  }
  private spots: { u: Float32Array; v: Float32Array; n: Int32Array } | null = null;
  find(u: number, v: number, w: number, d: number, pad = 0.5, limit = 1e3, turn = true): { u: number; v: number; rot: boolean } | null {
    if (!this.spots) {
      const st = Math.max(1, Math.round(1.5 / this.c)), list: number[] = [];
      for (let j = 0; j < this.nv; j += st) for (let i = 0; i < this.nu; i += st) { const n = j * this.nu + i; if (this.region[n] && this.clear[n] >= 1) list.push(n); }
      this.spots = { n: Int32Array.from(list), u: Float32Array.from(list, (n) => this.u0 + ((n % this.nu) + 0.5) * this.c), v: Float32Array.from(list, (n) => this.v0 + (Math.floor(n / this.nu) + 0.5) * this.c) };
    }
    const sp = this.spots, need = Math.min(w, d) / 2;
    turn &&= w !== d;
    let best = Math.min(limit, 1e4) ** 2, pick: { u: number; v: number; rot: boolean } | null = null;
    if (this.fits(u, v, w, d, pad)) return { u, v, rot: false };
    for (let i = 0; i < sp.n.length; i++) {
      const du = sp.u[i] - u, dv = sp.v[i] - v, s = du * du + dv * dv;
      if (s >= best) continue;
      const n = sp.n[i];
      if (this.used[n] || this.clear[n] < need) continue;
      if (this.fits(sp.u[i], sp.v[i], w, d, pad)) { best = s; pick = { u: sp.u[i], v: sp.v[i], rot: false }; }
      else if (turn && this.fits(sp.u[i], sp.v[i], d, w, pad)) { best = s; pick = { u: sp.u[i], v: sp.v[i], rot: true }; }
    }
    return pick;
  }

  largest(gap: number, only?: (n: number) => boolean, overUsed = false): Rect | null {
    const W = this.nu, h = new Int32Array(W + 1), st: number[] = [];
    let best: Rect | null = null, top = 0;
    for (let j = 0; j < this.nv; j++) {
      for (let i = 0; i < W; i++) { const n = j * W + i; h[i] = (overUsed || !this.used[n]) && this.region[n] && this.clear[n] >= gap && (!only || only(n)) ? h[i] + 1 : 0; }
      st.length = 0;
      for (let i = 0; i <= W; i++) {
        while (st.length && h[st[st.length - 1]] > h[i]) {
          const hh = h[st.pop()!], i0 = st.length ? st[st.length - 1] + 1 : 0, w = i - i0;
          const score = w * hh - Math.abs(w - hh) * 0.5;
          if (Math.min(w, hh) * this.c >= 8 && score > top) { top = score; best = { i0, i1: i, j0: j - hh + 1, j1: j + 1 }; }
        }
        if (i < W) st.push(i);
      }
    }
    return best;
  }
  rectOf(r: Rect) { return { u: this.u0 + ((r.i0 + r.i1) / 2) * this.c, v: this.v0 + ((r.j0 + r.j1) / 2) * this.c, w: (r.i1 - r.i0) * this.c, d: (r.j1 - r.j0) * this.c }; }

  contours(has: (n: number) => boolean): XZ[][] {
    const W = this.nu, H = this.nv, next = new Map<number, number>();
    const K = (i: number, j: number) => j * (W + 1) + i, on = (i: number, j: number) => i >= 0 && j >= 0 && i < W && j < H && has(j * W + i);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      if (!on(i, j)) continue;
      if (!on(i, j - 1)) next.set(K(i + 1, j), K(i, j));
      if (!on(i - 1, j)) next.set(K(i, j), K(i, j + 1));
      if (!on(i, j + 1)) next.set(K(i, j + 1), K(i + 1, j + 1));
      if (!on(i + 1, j)) next.set(K(i + 1, j + 1), K(i + 1, j));
    }
    const out: XZ[][] = [];
    while (next.size) {
      const s = next.keys().next().value!; let k = s; const r: XZ[] = [];
      while (next.has(k)) { const q = next.get(k)!; next.delete(k); r.push([this.u0 + (k % (W + 1)) * this.c, this.v0 + Math.floor(k / (W + 1)) * this.c]); k = q; if (k === s) break; }
      if (k === s && Math.abs(area(r)) > 20) out.push(simplify(r, this.c * 0.72));
    }
    return out;
  }
  tidy(mask: Uint8Array) {
    const W = this.nu, k = this.c < 2 ? 1 : 0;
    const orig = mask.slice();
    for (const src of [0, 1]) for (let it = 0; it <= k; it++) {
      const m = mask.slice();
      for (let n = W; n < m.length - W; n++) { const sum = m[n - 1] + m[n + 1] + m[n - W] + m[n + W]; mask[n] = src ? (orig[n] && (m[n] || sum) ? 1 : 0) : m[n] && sum === 4 ? 1 : 0; }
    }
    for (let pass = 0; pass < 2; pass++) for (let j = 1; j < this.nv - 1; j++) for (let i = 1; i < W - 1; i++) {
      const n = j * W + i;
      if (mask[n] && mask[n - 1] + mask[n + 1] + mask[n - W] + mask[n + W] < 2) mask[n] = 0;
      if (mask[n] && mask[n + W + 1] && !mask[n + 1] && !mask[n + W]) mask[n + W + 1] = 0;
      if (mask[n + 1] && mask[n + W] && !mask[n] && !mask[n + W + 1]) mask[n + W] = 0;
    }
    return mask;
  }
}

function simplify(r: XZ[], tol: number): XZ[] {
  let f = 0, fd = -1;
  r.forEach((p, i) => { const d = Math.hypot(p[0] - r[0][0], p[1] - r[0][1]); if (d > fd) { fd = d; f = i; } });
  const dp = (pts: XZ[]): XZ[] => {
    let m = 0, md = tol;
    for (let i = 1; i < pts.length - 1; i++) { const d = segDist(pts[i][0], pts[i][1], pts[0], pts[pts.length - 1]); if (d > md) { md = d; m = i; } }
    return m ? [...dp(pts.slice(0, m + 1)), ...dp(pts.slice(m))] : [pts[0]];
  };
  const o = [...dp(r.slice(0, f + 1)), ...dp([...r.slice(f), r[0]])];
  return o;
}
