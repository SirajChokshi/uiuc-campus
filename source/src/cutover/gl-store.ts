import type { Any } from './api.ts';
import { C, CLUSTER, FLAG, HIDE, PASS, type GlCarve, type GlCpuVertex, type GlMaterial, type GlModel, type GlPiece, type GlShade, type GlStore, type GlSubmit } from './gl-api.ts';
import type { Handover } from './gl-thin.ts';

const NONE = 0xffffffff, ENDLESS = 1e30;
const WHOLE: Handover = { was: Infinity, at: 0, first: false };
const q8 = (x: number) => Math.round(Math.max(-1, Math.min(1, x)) * 127);

type Model = GlModel & { box: { lo: number[]; hi: number[] } | null };
interface Hooks { eye(): ArrayLike<number>; redraw(lo: number[], hi: number[]): void }

export interface StoreOptions {   lod: number;   shadows: boolean }

export class Store implements GlStore {
  pieces = new Map<number, GlPiece>();
  models = new Map<number, GlModel>();
  version = 0;
  bytes = 0;
  submit: GlSubmit | null = null;
  hide: Any = null;
  private next = 1;
  private lifted = 0x7fffff00;
  private mats: GlMaterial[];
  private layerAt: (id: number) => string;
  private shade: GlShade;
  private cv: GlCpuVertex = { x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0, u: 0, v: 0, r: 0, g: 0, b: 0, a: 0, extra: 0, id: 0 };
  carved: GlCarve | null = null;
  private watchers = new Set<(p: GlPiece, added: boolean) => void>();
  watch(f: (p: GlPiece, added: boolean) => void) { this.watchers.add(f); return () => { this.watchers.delete(f); }; }

  private splits: boolean;
  private opt: StoreOptions;

  constructor(mats: GlMaterial[], layerAt: (id: number) => string, shade: GlShade, opt: StoreOptions = { lod: 1, shadows: true }) {
    this.mats = mats; this.layerAt = layerAt; this.shade = shade; this.opt = opt;
    this.splits = !!shade.classify;
  }

  geometry(p: GlPiece) {
    if (p.verts.byteLength || !p.nVerts) return { verts: p.verts, index: p.index };
    return this.submit?.restore?.(p) ?? null;
  }

  hiding(H: Any, app: Any, hooks: Hooks) {
    const shared = H.hiding(app);
    this.hide = H.createHide(app.layers, {
      casts: true,
      eye: () => hooks.eye(),
      clusters: (p: GlPiece, w: Uint32Array, from: number, n: number) => {
        for (let k = from; k < from + n; k++) {
          const t = k * 16;
          p.hidden[k] = w[t + 5] === 0 ? HIDE.off : (w[t + 13] & 3) === 3 && p.clusters[k * CLUSTER + C.pass] < 3 ? HIDE.shadowOnly : HIDE.shown;
        }
        this.touch(p, 'clusters', from, n);
      },
      instances: (p: GlPiece, w: Uint32Array, from: number, n: number) => {
        p.instU.set(w.subarray(from * 16, (from + n) * 16), from * 16);
        for (let k = from; k < from + n; k++) p.instHidden[k] = w[k * 16 + 12] === NONE ? HIDE.off : w[k * 16 + 15] & 1 ? HIDE.shadowOnly : HIDE.shown;
        this.touch(p, 'instances', from, n);
      },
      model: (id: number) => (this.models.get(id) as Model | undefined)?.box ?? null,
      redraw: (lo: number[], hi: number[]) => hooks.redraw(lo, hi),
      lift: (rec: Uint32Array) => this.lift(rec),
    }, shared);
    return this.hide;
  }

  private touch(p: GlPiece, what: 'clusters' | 'instances', from: number, n: number) {
    this.version++;
    if (this.live.has(p.id)) this.submit?.changed(p, what, from, n);
  }

  private lift(rec: Uint32Array) {
    const n = rec.length / 16, src = n ? this.byHandle.get(rec[6]) : null;
    if (!src) return null;
    const G = this.geometry(src);
    if (!G) return null;
    const clusters = new Float32Array(n * CLUSTER), casts = new Uint8Array(n), material = new Uint32Array(n);
    const id = this.lifted--;
    const L = this.blank(src.layer, id, 0, ENDLESS);
    const own = G.verts !== src.verts, map = new Map<number, number>(), idx: number[] = [];
    for (let i = 0; i < n; i++) {
      const k = rec[i * 16 + 12], o = i * CLUSTER;
      clusters.set(src.clusters.subarray(k * CLUSTER, k * CLUSTER + CLUSTER), o);
      clusters[o + C.near] = 0; clusters[o + C.far] = ENDLESS;
      casts[i] = src.casts[k]; material[i] = src.material[k];
      if (!own) continue;
      const a = clusters[o + C.first], c = clusters[o + C.count];
      clusters[o + C.first] = idx.length;
      for (let j = a; j < a + c; j++) { const v = G.index[j]; let w = map.get(v); if (w === undefined) map.set(v, (w = map.size)); idx.push(w); }
    }
    if (own) {
      const from = new Uint32Array(G.verts), to = new Uint32Array(map.size * 8);
      for (const [v, w] of map) to.set(from.subarray(v * 8, v * 8 + 8), w * 8);
      Object.assign(L, { verts: to.buffer, nVerts: map.size, index: Uint32Array.from(idx) });
    } else Object.assign(L, { verts: src.verts, nVerts: src.nVerts, index: src.index, shared: src });
    Object.assign(L, { clusters, nClusters: n, hidden: new Uint8Array(n), casts, material });
    this.bound(L);
    const P = this.blank(src.layer, -1, 0, ENDLESS);
    P.inst = new Float32Array(16); P.instU = new Uint32Array(P.inst.buffer); P.nInst = 1; P.instHidden = new Uint8Array(1);
    P.inst.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]); P.instModel = Uint32Array.of(id); P.instU[12] = id; P.instU[13] = NONE; P.inst[15] = ENDLESS;
    this.join(L); this.enter(L); this.enter(P);
    return {
      place: (m: ArrayLike<number>, off: boolean) => {
        P.inst.set(m); P.instU[12] = off ? NONE : id; P.instHidden[0] = off ? HIDE.off : HIDE.shown;
        this.touch(P, 'instances', 0, 1);
      },
      free: () => { this.drop(P.id); this.drop(L.id); },
    };
  }
  private live = new Set<number>();
  private byHandle = new Map<number, GlPiece>();

  private blank(layer: string, model: number, near: number, far: number): GlPiece & Any {
    const inst = new Float32Array(0);
    return { id: this.next++, layer, model, near, far, verts: new ArrayBuffer(0), nVerts: 0, index: new Uint32Array(0), clusters: new Float32Array(0), nClusters: 0,
      hidden: new Uint8Array(0), casts: new Uint8Array(0), material: new Uint32Array(0), inst, instU: new Uint32Array(inst.buffer), nInst: 0, instModel: new Uint32Array(0), instHidden: new Uint8Array(0),
      lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity], user: null, shared: null };
  }

  private bound(p: GlPiece) {
    const c = p.clusters;
    for (let o = 0; o < p.nClusters * CLUSTER; o += CLUSTER) for (let a = 0; a < 3; a++) {
      p.lo[a] = Math.min(p.lo[a], c[o + a] - c[o + 3]); p.hi[a] = Math.max(p.hi[a], c[o + a] + c[o + 3]);
    }
  }

  private convert(src: Any, base: number, p: GlPiece, H: boolean, open: Handover | null = null) {
    const { buf } = src, nv = src.vert.count, ni = src.index.count, nc = src.cluster.count;
    const sf = new Float32Array(buf, src.vert.off, nv * 8), su = new Uint32Array(buf, src.vert.off, nv * 8), sb = new Uint8Array(buf, src.vert.off, nv * 32), ss = new Int16Array(buf, src.vert.off, nv * 16);
    const out = (p.verts = new ArrayBuffer(nv * 32)); p.nVerts = nv;
    const f = new Float32Array(out), u = new Uint32Array(out), b = new Uint8Array(out), s8 = new Int8Array(out), h = new Uint16Array(out);
    const conv = this.shade.convert, v = this.cv, last = this.mats.length - 1;
    for (let i = 0, o = 0, q = 0; i < nv; i++, o += 8, q += 32) {
      let x = ss[o * 2 + 6] / 32767, y = ss[o * 2 + 7] / 32767;
      const z = 1 - Math.abs(x) - Math.abs(y), t = z < 0 ? -z : 0;
      x += x >= 0 ? -t : t; y += y >= 0 ? -t : t;
      const l = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
      const id = Math.min(last, base + (su[o + 7] & 0xffff));
      f[o] = sf[o]; f[o + 1] = sf[o + 1]; f[o + 2] = sf[o + 2];
      s8[q + 12] = q8(x * l); s8[q + 13] = q8(y * l); s8[q + 14] = q8(z * l); s8[q + 15] = id >> 16;
      f[o + 4] = sf[o + 4]; f[o + 5] = sf[o + 5]; u[o + 6] = su[o + 6];
      h[o * 2 + 14] = id & 0xffff; h[o * 2 + 15] = su[o + 7] >>> 16;
      if (conv) {
        v.x = f[o]; v.y = f[o + 1]; v.z = f[o + 2]; v.nx = x * l; v.ny = y * l; v.nz = z * l; v.u = f[o + 4]; v.v = f[o + 5];
        v.r = sb[q + 24]; v.g = sb[q + 25]; v.b = sb[q + 26]; v.a = sb[q + 27]; v.extra = h[o * 2 + 15]; v.id = id;
        conv(this.mats[id], v);
        f[o] = v.x; f[o + 1] = v.y; f[o + 2] = v.z; s8[q + 12] = q8(v.nx); s8[q + 13] = q8(v.ny); s8[q + 14] = q8(v.nz);
        f[o + 4] = v.u; f[o + 5] = v.v; b[q + 24] = v.r; b[q + 25] = v.g; b[q + 26] = v.b; b[q + 27] = v.a; h[o * 2 + 15] = v.extra;
        if (v.id !== id) { h[o * 2 + 14] = v.id & 0xffff; s8[q + 15] = v.id >> 16; }
      }
    }
    const si = new Uint32Array(buf, src.index.off, ni), cu = new Uint32Array(buf, src.cluster.off, nc * 12), cf = new Float32Array(buf, src.cluster.off, nc * 12);
    const index = new Uint32Array(ni);
    let cap = nc, K = new Float32Array(cap * CLUSTER), casts = new Uint8Array(cap), mat = new Uint32Array(cap);
    let rec = H ? new Uint32Array(cap * 16) : null, rf = rec && new Float32Array(rec.buffer), from = H ? new Uint32Array(cap) : null;
    const grow = <A extends Float32Array | Uint8Array | Uint32Array>(a: A, k: number): A => { const b = new (a.constructor as Any)(k); b.set(a); return b; };
    let n = 0, at = 0;
    const matOf = (i: number, vb: number) => Math.min(last, base + (su[(vb + si[i]) * 8 + 7] & 0xffff));
    const emit = (c: number, id: number, start: number, cnt: number) => {
      if (n === cap) {
        cap = cap * 2 + 8; K = grow(K, cap * CLUSTER); casts = grow(casts, cap); mat = grow(mat, cap);
        if (rec && from) { rec = grow(rec, cap * 16); rf = new Float32Array(rec.buffer); from = grow(from, cap); }
      }
      const s = c * 12, M = this.mats[id], kind = M.kind;
      let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
      for (let i = start; i < start + cnt; i++) {
        const o = index[i] * 8, x = f[o], y = f[o + 1], z = f[o + 2];
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
      }
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2, ex = (x1 - x0) / 2 + 0.005, ey = (y1 - y0) / 2 + 0.005, ez = (z1 - z0) / 2 + 0.005;
      const r = Math.sqrt(ex * ex + ey * ey + ez * ez);
      let pass = cu[s + 7];
      if (pass === PASS.shadow && M.flags & FLAG.shadowCut) pass = PASS.shadowCut;
      if (pass > PASS.shadowCut) pass &= 3;
      if (kind.pass !== undefined && pass < 3) pass = kind.pass;
      let near = cf[s + 8], far = cf[s + 9] > 0 ? cf[s + 9] : ENDLESS;
      if (open?.first) far = Math.min(far, open.at);
      else if (open && near > 0 && near < open.was + 1) near = Math.min(near, open.at);
      if (p.model >= 0) { near = Math.max(near, p.near); far = Math.min(far, p.far); }
      const o = n * CLUSTER;
      K[o] = cx; K[o + 1] = cy; K[o + 2] = cz; K[o + 3] = r + kind.pad; K[o + 4] = start; K[o + 5] = cnt; K[o + 6] = pass;
      K[o + 7] = near; K[o + 8] = far; K[o + 9] = cf[s + 10]; K[o + 10] = cf[s + 11]; K[o + 11] = kind.variant;
      casts[n] = pass >= 3 || (pass < 2 && kind.casts) ? 1 : 0; mat[n] = id;
      if (rec && rf && from) {
        const t = n * 16, k = 255 / r;
        rf[t] = cx; rf[t + 1] = cy; rf[t + 2] = cz; rf[t + 3] = r; rec[t + 4] = start; rec[t + 5] = cnt; rec[t + 6] = p.id; rec[t + 7] = id;
        rf[t + 8] = near / this.opt.lod; rf[t + 9] = far < ENDLESS ? far / this.opt.lod : far;
        rf[t + 10] = cf[s + 10]; rf[t + 11] = cf[s + 11]; rec[t + 12] = n; rec[t + 13] = Math.min(pass, 3);
        rec[t + 14] = Math.min(255, Math.ceil(ex * k)) | (Math.min(255, Math.ceil(ey * k)) << 8) | (Math.min(255, Math.ceil(ez * k)) << 16);
        from[n] = c;
      }
      n++;
    };
    const sig = (id: number) => { const k = this.mats[id].kind; return k.skip ? -1 : k.variant * 16 + ((k.pass ?? 7) * 2) + (k.casts ? 1 : 0); };
    for (let c = 0; c < nc; c++) {
      const s = c * 12, first = cu[s + 4], cnt = cu[s + 5] - (cu[s + 5] % 3), vb = cu[s + 6];
      if (!cnt || first + cnt > ni || (!this.opt.shadows && cu[s + 7] === PASS.shadow)) continue;
      const id = matOf(first, vb), g0 = sig(id);
      let mixed = false;
      if (this.splits) for (let i = first + 3; i < first + cnt; i += 3) { const j = matOf(i, vb); if (j !== id && sig(j) !== g0) { mixed = true; break; } }
      if (!mixed) {
        if (g0 < 0) continue;
        const start = at;
        for (let i = first; i < first + cnt; i++) index[at++] = vb + si[i];
        emit(c, id, start, cnt);
        continue;
      }
      const groups = new Map<number, number[]>();
      for (let i = first; i < first + cnt; i += 3) { const g = sig(matOf(i, vb)); if (g >= 0) (groups.get(g) ?? groups.set(g, []).get(g)!).push(i); }
      for (const list of groups.values()) {
        const start = at;
        for (const i of list) { index[at++] = vb + si[i]; index[at++] = vb + si[i + 1]; index[at++] = vb + si[i + 2]; }
        emit(c, matOf(list[0], vb), start, at - start);
      }
    }
    p.index = index.subarray(0, at);
    if (at < ni && at > 0) this.compact(p);
    else if (!at) { p.verts = new ArrayBuffer(0); p.nVerts = 0; }
    p.clusters = K.subarray(0, n * CLUSTER); p.nClusters = n;
    p.casts = casts.subarray(0, n); p.material = mat.subarray(0, n); p.hidden = new Uint8Array(n);
    this.bound(p);
    return rec && from ? { rec: rec.slice(0, n * 16), from: from.subarray(0, n) } : null;
  }

  private compact(p: GlPiece) {
    const I = p.index, map = new Int32Array(p.nVerts).fill(-1);
    let n = 0;
    for (let i = 0; i < I.length; i++) { const v = I[i]; if (map[v] < 0) map[v] = n++; I[i] = map[v]; }
    const from = new Uint32Array(p.verts), to = new Uint32Array(n * 8);
    for (let v = 0; v < map.length; v++) if (map[v] >= 0) { const a = v * 8, b = map[v] * 8; for (let k = 0; k < 8; k++) to[b + k] = from[a + k]; }
    p.verts = to.buffer; p.nVerts = n; p.index = I.slice();
  }

  private size(p: GlPiece & Any) { return (p.bytes ??= (p.shared ? 0 : p.verts.byteLength + p.index.byteLength) + p.clusters.byteLength + p.inst.byteLength); }
  private enter(p: GlPiece) {
    this.pieces.set(p.id, p); this.byHandle.set(p.id, p); this.bytes += this.size(p); this.version++;
    for (const f of this.watchers) f(p, true);
    this.live.add(p.id); this.submit?.add(p);
  }

  addPiece(src: Any, { matBase = 0, modelBase = 0, tagged = null, first = 0, open = null }: Any = {}) {
    const p = this.blank(this.layerAt(matBase), -1, 0, ENDLESS);
    const R = this.convert(src, matBase, p, !!this.hide, open);
    const ni = src.inst.count;
    if (ni) {
      p.inst = new Float32Array(src.buf.slice(src.inst.off, src.inst.off + ni * 64)); p.instU = new Uint32Array(p.inst.buffer);
      p.nInst = ni; p.instHidden = new Uint8Array(ni); p.instModel = new Uint32Array(ni);
      for (let o = 0; o < ni * 16; o += 16) { p.instModel[o >> 4] = p.instU[o + 12] += modelBase; if (!(p.inst[o + 15] > 0)) p.inst[o + 15] = ENDLESS; p.instU[o + 15] &= ~1; }
    }
    if (this.hide) {
      this.byHandle.set(p.id, p);
      this.hide.add(p.id, { tagged, first, ca: p, rec: R!.rec, from: R!.from, ia: p, inst: ni ? p.instU.slice() : null });
    }
    this.enter(p);
    return p.id;
  }

  addModel(src: Any, { matBase = 0, model = 0, near = 0, far = 1e9, open = false }: Any = {}) {
    const p = this.blank(this.layerAt(matBase), model, near ?? 0, far > 0 ? far : ENDLESS);
    this.convert(src, matBase, p, false, open ? WHOLE : null);
    this.join(p);
    this.enter(p);
    return p.id;
  }

  private join(p: GlPiece) {
    let m = this.models.get(p.model) as Model | undefined;
    if (!m) this.models.set(p.model, (m = { id: p.model, levels: [], center: [0, 0, 0], radius: 0, near: 0, far: 0, height: 0.1, user: null, box: null } as Model));
    m.levels.push(p); this.fit(m);
  }
  private fit(m: Model) {
    const L = m.levels.filter((l) => l.nClusters);
    if (!L.length) { m.box = null; m.near = m.far = 0; return; }
    const lo = [0, 1, 2].map((a) => Math.min(...L.map((l) => l.lo[a]))), hi = [0, 1, 2].map((a) => Math.max(...L.map((l) => l.hi[a])));
    m.box = { lo, hi };
    m.center = [0, 1, 2].map((a) => (lo[a] + hi[a]) / 2) as GlModel['center'];
    m.radius = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2;
    m.near = Math.min(...L.map((l) => l.near)); m.far = Math.max(...L.map((l) => l.far));
    m.height = Math.max(m.center[1] + m.radius * 0.6, 0.1);
  }

  drop(id: number) {
    const p = this.pieces.get(id);
    if (!p) return;
    this.hide?.drop(id);
    for (const f of this.watchers) f(p, false);
    this.submit?.drop(p);
    this.live.delete(id); this.pieces.delete(id); this.byHandle.delete(id); this.bytes -= this.size(p); this.version++;
    if (p.model >= 0) {
      const m = this.models.get(p.model) as Model;
      m.levels.splice(m.levels.indexOf(p), 1);
      if (m.levels.length) this.fit(m); else this.models.delete(p.model);
    }
  }
}

export function carveOf(v: { x0: number; z0: number; cell: number; w: number; h: number; data: Float32Array }): GlCarve {
  const { x0, z0, cell, w, h, data } = v, x1 = x0 + w * cell, z1 = z0 + h * cell, k = 1 / cell;
  return {
    x0, z0, cell, w, h, data,
    near: (x, z, r) => x + r >= x0 && x - r <= x1 && z + r >= z0 && z - r <= z1,
    clears(ax, ay, az, bx, by, bz, cx, cy, cz) {
      const i = Math.floor(((ax + bx + cx) / 3 - x0) * k), j = Math.floor(((az + bz + cz) / 3 - z0) * k);
      if (i < 0 || j < 0 || i >= w || j >= h) return false;
      const o = (j * w + i) * 4, y = (ay + by + cy) / 3;
      if (!(y >= data[o] && y <= data[o + 1])) return false;
      if (y > data[o + 3]) return true;
      const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      return !(Math.abs(ny) > 0.7 * Math.hypot(nx, ny, nz));
    },
  };
}
