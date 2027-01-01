import * as THREE from 'three/webgpu';
import type { Any } from './api.ts';
import { C, CLUSTER, HIDE, PASS, type GlCore, type GlDraw, type GlKit, type GlModel, type GlPiece, type GlSubmit, type GlView } from './gl-api.ts';
import { Groups, PACKED, PATTR, pack, unpack } from './gl-pack.ts';
import { ATTR, groupsOf } from './gl-shade.ts';

const LIN = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const ENC = Uint8Array.from({ length: 4096 }, (_, i) => { const x = i / 4095; return Math.round(255 * (x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055)); });
const enc = (x: number) => ENC[Math.max(0, Math.min(4095, Math.round(x * 4095)))];

type Arr = Float32Array | Uint32Array | Uint16Array | Uint8Array;
const stubs = new Map<Any, Arr>();


const pinned = new WeakSet<object>(), guarded = new WeakSet<object>();
function pin(r: Any, a: object) {
  const A = r._geometries.attributes;
  if (!guarded.has(A)) {
    guarded.add(A);
    const drop = A.delete;
    A.delete = function (this: Any, b: object) { return pinned.has(b) ? null : drop.call(this, b); };
  }
  pinned.add(a);
}
const unpin = (r: Any, a: Any) => { pinned.delete(a); r._geometries.attributes.delete(a); };

function resident(r: Any, a: Any, type: 1 | 2, bytes: number, data?: Arr): WebGLBuffer {
  const G = r._geometries, be = r.backend, gl: WebGL2RenderingContext = be.gl, K = a.array.constructor;
  let stub = stubs.get(K);
  if (!stub) stubs.set(K, (stub = new K(8)));
  a.array = stub;
  G.updateAttribute(a, type);
  const d = be.get(a);
  d.byteLength = bytes;
  gl.bindBuffer(gl.COPY_WRITE_BUFFER, d.bufferGPU);
  if (data && data.byteLength === bytes) gl.bufferData(gl.COPY_WRITE_BUFFER, data, gl.STATIC_DRAW);
  else { gl.bufferData(gl.COPY_WRITE_BUFFER, Math.max(4, bytes), gl.STATIC_DRAW); if (data) gl.bufferSubData(gl.COPY_WRITE_BUFFER, 0, data); }
  gl.bindBuffer(gl.COPY_WRITE_BUFFER, null);
  return d.bufferGPU;
}
function send(gl: WebGL2RenderingContext, b: WebGLBuffer, at: number, data: Arr, n = data.length) {
  if (!n) return;
  gl.bindBuffer(gl.COPY_WRITE_BUFFER, b); gl.bufferSubData(gl.COPY_WRITE_BUFFER, at, data, 0, n); gl.bindBuffer(gl.COPY_WRITE_BUFFER, null);
}

export class VertexBuffer {
  main: THREE.InterleavedBuffer;
  attrs: Record<string, THREE.InterleavedBufferAttribute>;
  bytes: number;
  private r: Any; private gpu: WebGLBuffer; private views: THREE.InterleavedBuffer[];
  constructor(r: Any, buf: ArrayBuffer | number, packed = false, keep = false, owned = false) {
    this.r = r;
    const be = r.backend, gl: WebGL2RenderingContext = be.gl, stride = packed ? PACKED : 32;
    const count = typeof buf === 'number' ? buf : buf.byteLength / stride;
    this.bytes = count * stride;
    const main = (this.main = packed ? new THREE.InterleavedBuffer(new Uint16Array(12), 12) : new THREE.InterleavedBuffer(new Float32Array(8), 8));
    (main as Any).count = count;
    this.gpu = resident(r, main, 1, this.bytes, typeof buf === 'number' ? undefined : new Uint8Array(buf));
    if (keep && typeof buf !== 'number') (main as Any).array = new Float32Array(buf);
    const own = be.get(main);
    const view = (a: Any, s: number, type: number) => {
      if (keep && typeof buf !== 'number') a = new a.constructor(buf);
      const b = new THREE.InterleavedBuffer(a, s);
      (b as Any).count = count;
      be.set(b, { ...own, type, bytesPerElement: a.BYTES_PER_ELEMENT, version: b.version, id: `${own.id}.${type}` });
      return b;
    };
    const A = (b: THREE.InterleavedBuffer, k: number, o: number, n = false) => new THREE.InterleavedBufferAttribute(b, k, o, n);
    this.attrs = packed ? {
      [PATTR.q]: A(main, 4, 0), [PATTR.t]: A(main, 2, 4), [PATTR.ids]: A(main, 2, 8), [PATTR.n]: A(main, 2, 10),
      [PATTR.tint]: A(view(new Uint8Array(24), 24, gl.UNSIGNED_BYTE), 4, 12, true),
    } : {
      [ATTR.pos]: A(main, 3, 0), [ATTR.uv]: A(main, 2, 4),
      [ATTR.n]: A(view(new Int8Array(32), 32, gl.BYTE), 4, 12, true),
      [ATTR.tint]: A(view(new Uint8Array(32), 32, gl.UNSIGNED_BYTE), 4, 24, true),
      [ATTR.ids]: A(view(new Uint16Array(32), 16, gl.UNSIGNED_SHORT), 2, 14),
    };
    this.views = [...new Set(Object.values(this.attrs).map((a) => a.data))];
    if (owned) for (const b of this.views) pin(r, b);
  }
  write(at: number, data: ArrayBuffer) { send(this.r.backend.gl, this.gpu, at, new Uint8Array(data)); }
  read(at: number, n: number): ArrayBuffer {
    const gl: WebGL2RenderingContext = this.r.backend.gl, out = new Uint8Array(n);
    gl.bindBuffer(gl.COPY_READ_BUFFER, this.gpu); gl.getBufferSubData(gl.COPY_READ_BUFFER, at, out); gl.bindBuffer(gl.COPY_READ_BUFFER, null);
    return out.buffer;
  }
  attach(g: THREE.BufferGeometry) { for (const k in this.attrs) g.setAttribute(k, this.attrs[k]); return g; }
  dispose() {
    for (const b of this.views) if (b !== this.main) { if (this.r._geometries.attributes.has(b)) unpin(this.r, b); else this.r.backend.delete(b); }
    unpin(this.r, this.main);
  }
}

export function indices(r: Any, data: Uint32Array | Uint16Array | null, cap = data!.length, own = false) {
  const a = new THREE.BufferAttribute(data ?? new Uint32Array(1), 1);
  (a as Any).count = cap;
  const gpu = resident(r, a, 2, cap * a.array.BYTES_PER_ELEMENT, data ?? undefined);
  if (own) pin(r, a);
  return { a, gpu };
}

export const freeIndices = (r: Any, a: THREE.BufferAttribute) => unpin(r, a);

function instAttrs(g: THREE.BufferGeometry, a: Float32Array) {
  const b = new THREE.InstancedInterleavedBuffer(a, 16, 1);
  [ATTR.i0, ATTR.i1, ATTR.i2, ATTR.i3].forEach((k, i) => g.setAttribute(k, new THREE.InterleavedBufferAttribute(b, 4, i * 4)));
  return b;
}

function boundless<G extends THREE.BufferGeometry>(g: G): G {
  g.boundingBox = new THREE.Box3(new THREE.Vector3(-1e5, -1e5, -1e5), new THREE.Vector3(1e5, 1e5, 1e5));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
  return g;
}

export function makeKit(gl: GlCore, parent: THREE.Object3D = gl.root): GlKit {
  const owned = new WeakMap<THREE.BufferGeometry, () => void>();
  return {
    geometry(verts, instances, piece) {
      const g = boundless(instances ? new THREE.InstancedBufferGeometry() : new THREE.BufferGeometry());
      const G = piece && groupsOf.get(gl), P = G && pack(G, verts, piece.nVerts, piece.index, piece.clusters, piece.nClusters);
      if (P) {
        G.flush();
        new VertexBuffer(gl.renderer, P.verts, true).attach(g);
        g.userData.index = P.index; g.userData.packed = true;
        owned.set(g, () => G.release(P.at, P.texels));
      } else { new VertexBuffer(gl.renderer, verts, false, true).attach(g); g.userData.index = piece?.index; g.userData.packed = false; }
      if (instances) instAttrs(g, instances);
      return g;
    },
    putInstance(out, slot, p, i, model) {
      const o = slot * 16, s = i * 16, t = p.instU[s + 13];
      for (let k = 0; k < 12; k++) out[o + k] = p.inst[s + k];
      out[o + 12] = LIN[t & 255]; out[o + 13] = LIN[(t >>> 8) & 255]; out[o + 14] = LIN[(t >>> 16) & 255]; out[o + 15] = model.height;
    },
    mesh(g, draw) {
      const m = new THREE.Mesh(g, gl.material(draw));
      m.name = `gl.${draw.pass}`; m.frustumCulled = false; m.matrixAutoUpdate = false;
      m.castShadow = draw.pass !== PASS.blend && gl.config.shadows; m.receiveShadow = true;
      m.raycast = () => {};
      m.userData.glDraw = draw;
      if (draw.pass === PASS.blend) m.renderOrder = -1;
      parent.add(m);
      return m;
    },
    free(mesh, keep = []) {
      mesh.removeFromParent();
      const g = mesh.geometry;
      for (const k of keep) g.deleteAttribute(k);
      const G = (gl.renderer as Any)._geometries;
      if (!G.has(g)) G.initGeometry(g);
      g.dispose(); owned.get(g)?.(); owned.delete(g);
    },
  };
}


const PAGE = 1 << 19;

class Page {
  cap: number; vb: VertexBuffer; free: [number, number][]; used = 0;
  lists = new Map<number, List>();
  constructor(r: Any, cap: number, packed: boolean) {
    this.cap = cap; this.vb = new VertexBuffer(r, cap, packed, false, true); this.free = [[0, cap]];
  }
  alloc(n: number) {
    for (let i = 0; i < this.free.length; i++) {
      const r = this.free[i];
      if (r[1] < n) continue;
      const at = r[0]; r[0] += n; r[1] -= n; if (!r[1]) this.free.splice(i, 1);
      this.used += n; return at;
    }
    return -1;
  }
  release(at: number, n: number) {
    this.used -= n;
    let i = 0; while (i < this.free.length && this.free[i][0] < at) i++;
    this.free.splice(i, 0, [at, n]);
    if (i + 1 < this.free.length && at + n === this.free[i + 1][0]) { this.free[i][1] += this.free[i + 1][1]; this.free.splice(i + 1, 1); }
    if (i > 0 && this.free[i - 1][0] + this.free[i - 1][1] === at) { this.free[i - 1][1] += this.free[i][1]; this.free.splice(i, 1); }
  }
}

interface Block { page: Page; at: number; nv: number; index: Uint32Array | Uint16Array; tab: number; texels: number;   back?: Float32Array; units: Float32Array; n: number; casts: Uint8Array;   src: Int32Array; baked: boolean; owner: GlPiece; lo: number[]; hi: number[];   g: number[] }

interface Pick { B: Block; ks: number[]; d: number }
interface Out { mesh: THREE.Mesh; g: THREE.BufferGeometry; idx: WebGLBuffer; cap: number; sig: number; want: number; count: number }
interface List { draw: GlDraw; outs: (Out | undefined)[]; total: number; pick: Pick[]; used: number; n: number; sig: number }

const key = (pass: number, variant: number) => variant * 8 + pass;

interface Inst { level: GlPiece; model: GlModel; parts: { draw: GlDraw; index: THREE.BufferAttribute; tris: number; near: number; far: number; casts: boolean; outs: (IOut | undefined)[] }[]; vb: VertexBuffer; tab: number; texels: number; refs: Group[]; source?: () => Uint32Array }
interface Group { p: GlPiece; is: number[]; x0: number; z0: number; x1: number; z1: number; reach: number; near: number; far: number }
interface IOut { mesh: THREE.Mesh; g: THREE.InstancedBufferGeometry; b: THREE.InstancedInterleavedBuffer; cap: number }
interface Held { blocks: Block[]; refs: Inst[];   rest: Float32Array | null }

export function defaultSubmit(gl: GlCore): GlSubmit {
  const kit = gl.kit, pages: Page[] = [], blocks = new Set<Block>(), insts = new Set<Inst>();
  const G = groupsOf.get(gl) ?? null, stride = G ? PACKED : 32, R = gl.renderer;
  const bakeMax = gl.config.more.bakeTris ?? 100;
  let scratch = new Uint32Array(1 << 16);
  const shadowK = gl.config.more.shadowK ?? 2;
  let rev = 0, slot = 0, frame = -1, kept = false;
  const st = { draws: 0, tris: 0, shadowTris: 0, units: 0, rebuilds: 0, cullMs: 0, baked: 0 };
  const last: { rev: number; m: Float32Array; eye: Float32Array; lod: number; carve: Any; min: number }[] = [0, 1].map(() => ({ rev: -1, m: new Float32Array(24), eye: new Float32Array(3), lod: 0, carve: null, min: 0 }));
  const counts = [{ draws: 0, tris: 0 }, { draws: 0, tris: 0 }];

  const place = (n: number): [Page, number] => {
    for (const p of pages) { const at = p.alloc(n); if (at >= 0) return [p, at]; }
    const p = new Page(R, Math.max(PAGE, n), !!G); pages.push(p);
    return [p, p.alloc(n)];
  };
  const listOf = (page: Page, pass: number, variant: number) => {
    const k = key(pass, variant);
    let l = page.lists.get(k);
    if (!l) page.lists.set(k, (l = { draw: { pass, variant, instanced: false, packed: !!G }, outs: [], total: 0, pick: [], used: 0, n: 0, sig: 0 }));
    return l;
  };
  const open = () => [Infinity, Infinity, -Infinity, -Infinity, Infinity, 0];
  const enter = (B: Block) => {
    blocks.add(B); st.units += B.n;
    const g = B.g, U = B.units;
    for (let o = 0; o < B.n * CLUSTER; o += CLUSTER) {
      g[0] = Math.min(g[0], U[o + 9]); g[1] = Math.min(g[1], U[o + 10]); g[2] = Math.max(g[2], U[o + 9]); g[3] = Math.max(g[3], U[o + 10]);
      g[4] = Math.min(g[4], U[o + 7]); g[5] = Math.max(g[5], U[o + 8]);
    }
    for (let o = 0; o < B.n * CLUSTER; o += CLUSTER) listOf(B.page, B.units[o + C.pass], B.units[o + C.variant]).total += B.units[o + C.count];
  };
  const leave = (B: Block) => {
    blocks.delete(B); st.units -= B.n;
    for (let o = 0; o < B.n * CLUSTER; o += CLUSTER) listOf(B.page, B.units[o + C.pass], B.units[o + C.variant]).total -= B.units[o + C.count];
    B.page.release(B.at, B.nv); G?.release(B.tab, B.texels);
    for (const L of B.page.lists.values()) L.pick.length = 0;
    if (!B.page.used && pages.length > 1) { dropPage(B.page); pages.splice(pages.indexOf(B.page), 1); }
  };

  function store(verts: ArrayBuffer, nv: number, index: Uint32Array, K: Float32Array, n: number) {
    if (!G) return { verts, n: nv, index, tab: 0, texels: 0 };
    const P = pack(G, verts, nv, index, K, n);
    if (!P) { gl.app.roam?.cramped?.(); return null; }
    return { verts: P.verts, n: P.n, index: P.index, tab: P.at, texels: P.texels };
  }
  const narrow = (I: Uint32Array, n: number) => (n <= 65536 ? Uint16Array.from(I) : I.slice());
  function put(verts: ArrayBuffer, nv: number, index: Uint32Array, K: Float32Array, n: number) {
    const S = store(verts, nv, index, K, n);
    if (!S) return null;
    const [page, at] = place(S.n);
    page.vb.write(at * stride, S.verts);
    return { page, at, nv: S.n, index: narrow(S.index, S.n), tab: S.tab, texels: S.texels };
  }
  const fetch = (vb: VertexBuffer, at: number, n: number) => { const b = vb.read(at * stride, n * stride); return G ? unpack(G, b, n) : b; };

  function merge(p: GlPiece): Block | null {
    const S = put(p.verts, p.nVerts, p.index, p.clusters, p.nClusters);
    if (!S) return null;
    p.verts = new ArrayBuffer(0); p.index = new Uint32Array(0); p.nVerts = S.nv;
    const src = new Int32Array(p.nClusters); for (let i = 0; i < src.length; i++) src[i] = i;
    return { ...S, units: p.clusters, n: p.nClusters, casts: p.casts, src, baked: false, owner: p, lo: p.lo, hi: p.hi, g: open() };
  }

  const bakes = (L: GlPiece) => {
    if (L.shared || !L.index.length || L.model > 0x7ff00000 || L.index.length / 3 > bakeMax) return false;
    for (let k = 0; k < L.nClusters; k++) if (gl.materials[L.material[k]].kind.instanced) return false;
    return true;
  };

  function bake(p: GlPiece, todo: [number, GlPiece][]): Block | null {
    let nv = 0, ni = 0, nu = 0;
    for (const [, L] of todo) { nv += L.nVerts; ni += L.index.length; nu += L.nClusters; }
    const buf = new ArrayBuffer(nv * 32), page = { f: new Float32Array(buf), u: new Uint32Array(buf), b: new Uint8Array(buf), s: new Int8Array(buf) };
    const index = new Uint32Array(ni), units = new Float32Array(nu * CLUSTER), casts = new Uint8Array(nu), src = new Int32Array(nu);
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    let v = 0, w = 0, n = 0;
    for (const [i, L] of todo) {
      const X = p.inst, s = i * 16, t = p.instU[s + 13], tr = LIN[t & 255], tg = LIN[(t >>> 8) & 255], tb = LIN[(t >>> 16) & 255], white = (t & 0xffffff) === 0xffffff;
      const a0 = X[s], a1 = X[s + 1], a2 = X[s + 2], a3 = X[s + 3], b0 = X[s + 4], b1 = X[s + 5], b2 = X[s + 6], b3 = X[s + 7], c0 = X[s + 8], c1 = X[s + 9], c2 = X[s + 10], c3 = X[s + 11];
      const det = a0 * (b1 * c2 - b2 * c1) - a1 * (b0 * c2 - b2 * c0) + a2 * (b0 * c1 - b1 * c0);
      const F = new Float32Array(L.verts), U = new Uint32Array(L.verts), S = new Int8Array(L.verts), By = new Uint8Array(L.verts);
      const base = v, first = n;
      for (let k = 0; k < L.nVerts; k++, v++) {
        const o = k * 8, d = v * 8, x = F[o], y = F[o + 1], z = F[o + 2];
        page.f[d] = a0 * x + a1 * y + a2 * z + a3; page.f[d + 1] = b0 * x + b1 * y + b2 * z + b3; page.f[d + 2] = c0 * x + c1 * y + c2 * z + c3;
        const q = o * 4 + 12, e = d * 4 + 12, nx = S[q], ny = S[q + 1], nz = S[q + 2];
        const mx = a0 * nx + a1 * ny + a2 * nz, my = b0 * nx + b1 * ny + b2 * nz, mz = c0 * nx + c1 * ny + c2 * nz, l = 127 / (Math.sqrt(mx * mx + my * my + mz * mz) || 1);
        page.s[e] = Math.round(mx * l); page.s[e + 1] = Math.round(my * l); page.s[e + 2] = Math.round(mz * l); page.s[e + 3] = S[q + 3];
        page.u[d + 4] = U[o + 4]; page.u[d + 5] = U[o + 5]; page.u[d + 7] = U[o + 7];
        if (white) page.u[d + 6] = U[o + 6];
        else { page.b[e + 12] = enc(LIN[By[q + 12]] * tr); page.b[e + 13] = enc(LIN[By[q + 13]] * tg); page.b[e + 14] = enc(LIN[By[q + 14]] * tb); page.b[e + 15] = By[q + 15]; }
      }
      const sc = Math.max(Math.hypot(a0, b0, c0), Math.hypot(a1, b1, c1), Math.hypot(a2, b2, c2)), K = L.clusters;
      for (let k = 0; k < L.nClusters; k++) {
        const o = k * CLUSTER, near = Math.max(K[o + C.near], X[s + 14]), far = Math.min(K[o + C.far], X[s + 15]);
        if (near >= far) continue;
        const d = n * CLUSTER, x = K[o], y = K[o + 1], z = K[o + 2], r = K[o + 3] * sc, q = d - CLUSTER;
        const X0 = a0 * x + a1 * y + a2 * z + a3, Y0 = b0 * x + b1 * y + b2 * z + b3, Z0 = c0 * x + c1 * y + c2 * z + c3;
        lo[0] = Math.min(lo[0], X0 - r); lo[1] = Math.min(lo[1], Y0 - r); lo[2] = Math.min(lo[2], Z0 - r);
        hi[0] = Math.max(hi[0], X0 + r); hi[1] = Math.max(hi[1], Y0 + r); hi[2] = Math.max(hi[2], Z0 + r);
        const join = n > first && units[q + 6] === K[o + 6] && units[q + 7] === near && units[q + 8] === far && units[q + 11] === K[o + 11] && casts[n - 1] === L.casts[k];
        if (join) {
          const ux = X0 - units[q], uy = Y0 - units[q + 1], uz = Z0 - units[q + 2], gap = Math.sqrt(ux * ux + uy * uy + uz * uz), r0 = units[q + 3];
          if (gap + r > r0) {
            if (gap + r0 <= r) { units[q] = X0; units[q + 1] = Y0; units[q + 2] = Z0; units[q + 3] = r; }
            else { const R = (gap + r + r0) / 2, t = (R - r0) / gap; units[q] += ux * t; units[q + 1] += uy * t; units[q + 2] += uz * t; units[q + 3] = R; }
          }
          units[q + 5] += K[o + 5];
        } else {
          units[d] = X0; units[d + 1] = Y0; units[d + 2] = Z0; units[d + 3] = r;
          units[d + 4] = w; units[d + 5] = K[o + 5]; units[d + 6] = K[o + 6]; units[d + 7] = near; units[d + 8] = far; units[d + 9] = a3; units[d + 10] = c3; units[d + 11] = K[o + 11];
        }
        for (let j = K[o + 4], e = j + K[o + 5]; j < e; j += 3) {
          index[w++] = L.index[j] + base;
          index[w++] = L.index[j + (det < 0 ? 2 : 1)] + base; index[w++] = L.index[j + (det < 0 ? 1 : 2)] + base;
        }
        if (!join) { casts[n] = L.casts[k]; src[n++] = i; }
      }
    }
    st.baked += todo.length;
    const S = put(buf, nv, index.subarray(0, w), units, n);
    return S && { ...S, units: units.slice(0, n * CLUSTER), n, casts, src, baked: true, owner: p, lo, hi, g: open() };
  }

  function instOf(L: GlPiece): Inst | null {
    if (L.user) return L.user;
    const model = gl.store.models.get(L.model)!;
    const groups = new Map<string, number[]>();
    const K = L.clusters;
    for (let k = 0; k < L.nClusters; k++) {
      const o = k * CLUSTER, g = `${K[o + 6]}|${K[o + 11]}|${K[o + 7]}|${K[o + 8]}|${L.casts[k]}`;
      (groups.get(g) ?? groups.set(g, []).get(g)!).push(k);
    }
    const S = store(L.verts, L.nVerts, L.index, K, L.nClusters);
    if (!S) return null;
    const I: Inst = { level: L, model, vb: new VertexBuffer(R, S.verts, !!G, false, true), tab: S.tab, texels: S.texels, refs: [], parts: [] };
    for (const ks of groups.values()) {
      const o = ks[0] * CLUSTER, n = ks.reduce((s, k) => s + K[k * CLUSTER + 5], 0), idx = new Uint32Array(n);
      let w = 0;
      for (const k of ks) { const a = K[k * CLUSTER + 4], c = K[k * CLUSTER + 5]; idx.set(S.index.subarray(a, a + c), w); w += c; }
      I.parts.push({ draw: { pass: K[o + 6], variant: K[o + 11], instanced: true, packed: !!G }, index: indices(R, narrow(idx, S.n), undefined, true).a, tris: n / 3, near: K[o + 7], far: K[o + 8], casts: !!L.casts[ks[0]], outs: [] });
    }
    if (!bakes(L)) {
      const runs: [WebGLBuffer, number, number, number, number][] = [];
      let pi = 0;
      for (const ks of groups.values()) {
        const P = I.parts[pi++], gpu = (R as Any).backend.get(P.index).bufferGPU, size = P.index.array.BYTES_PER_ELEMENT;
        let w = 0;
        for (const k of ks) { runs.push([gpu, size, w, K[k * CLUSTER + 4], K[k * CLUSTER + 5]]); w += K[k * CLUSTER + 5]; }
      }
      const total = L.index.length;
      I.source = () => {
        const out = new Uint32Array(total), c = gl.gl, seen = new Map<WebGLBuffer, Uint32Array | Uint16Array>();
        for (const [gpu, size, w, a, n] of runs) {
          let d = seen.get(gpu);
          if (!d) {
            c.bindBuffer(c.COPY_READ_BUFFER, gpu);
            const len = c.getBufferParameter(c.COPY_READ_BUFFER, c.BUFFER_SIZE) / size;
            d = size === 2 ? new Uint16Array(len) : new Uint32Array(len);
            c.getBufferSubData(c.COPY_READ_BUFFER, 0, d); c.bindBuffer(c.COPY_READ_BUFFER, null); seen.set(gpu, d);
          }
          out.set(d.subarray(w, w + n), a);
        }
        return out;
      };
    }
    L.user = I; insts.add(I);
    return I;
  }

  const waiting = new Set<GlPiece>();
  function attach(p: GlPiece, H: Held, force = false) {
    const todo: [number, GlPiece][] = [], groups = new Map<Inst, Group>();
    for (let i = 0; i < p.nInst; i++) {
      const m = gl.store.models.get(p.instModel[i]);
      if (!m) { waiting.add(p); continue; }
      for (const L of m.levels) {
        if (!L.nClusters || Math.max(L.near, p.inst[i * 16 + 14]) >= Math.min(L.far, p.inst[i * 16 + 15])) continue;
        if (!force && bakes(L)) todo.push([i, L]);
        else {
          const I = instOf(L), X = p.inst, s = i * 16;
          if (!I) continue;
          let G = groups.get(I);
          if (!G) { groups.set(I, (G = { p, is: [], x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity, reach: 0, near: Infinity, far: 0 })); I.refs.push(G); H.refs.push(I); }
          G.is.push(i);
          G.x0 = Math.min(G.x0, X[s + 3]); G.x1 = Math.max(G.x1, X[s + 3]); G.z0 = Math.min(G.z0, X[s + 11]); G.z1 = Math.max(G.z1, X[s + 11]);
          G.near = Math.min(G.near, X[s + 14]); G.far = Math.max(G.far, X[s + 15]);
          const M = I.model, sc = Math.hypot(X[s], X[s + 4], X[s + 8]);
          G.reach = Math.max(G.reach, (M.radius + Math.hypot(M.center[0], M.center[1], M.center[2])) * sc);
        }
      }
    }
    const B = todo.length ? bake(p, todo) : null;
    if (B) { enter(B); H.blocks.push(B); H.rest = p.inst.slice(); }
  }
  function detach(p: GlPiece, H: Held) {
    for (const B of H.blocks) if (B.baked) leave(B);
    H.blocks = H.blocks.filter((B) => !B.baked);
    for (const I of H.refs) I.refs = I.refs.filter((r) => r.p !== p);
    H.refs = []; H.rest = null;
  }

  function out(page: Page, L: List, s: number, need: number): Out {
    let O = L.outs[s];
    if (O && O.cap >= need) return O;
    if (O) kit.free(O.mesh);
    const cap = Math.max(3072, Math.ceil(need * 1.3));
    const g = page.vb.attach(boundless(new THREE.BufferGeometry()));
    const { a, gpu } = indices(R, null, cap);
    g.setIndex(a); g.setDrawRange(0, 0);
    O = L.outs[s] = { mesh: kit.mesh(g, L.draw), g, idx: gpu, cap, sig: -1, want: -1, count: 0 };
    return O;
  }
  function iout(I: Inst, P: Inst['parts'][0], s: number, need: number): IOut {
    let O = P.outs[s];
    if (O && O.cap >= need) return O;
    if (O) { O.g.setIndex(null); kit.free(O.mesh); }
    const cap = Math.max(8, 1 << Math.ceil(Math.log2(need)));
    const g = I.vb.attach(boundless(new THREE.InstancedBufferGeometry())) as THREE.InstancedBufferGeometry;
    const b = instAttrs(g, new Float32Array(cap * 16));
    g.setIndex(P.index); g.instanceCount = 0;
    O = P.outs[s] = { mesh: kit.mesh(g, P.draw), g, b, cap };
    return O;
  }

  const inside = (pl: Float32Array, x: number, y: number, z: number, r: number) => {
    for (let i = 0; i < 24; i += 4) if (pl[i] * x + pl[i + 1] * y + pl[i + 2] * z + pl[i + 3] < -r) return false;
    return true;
  };

  function show(s: number) {
    const vis = (O: { mesh: THREE.Mesh } | undefined, on: boolean) => { if (O) O.mesh.visible = on; };
    for (const p of pages) for (const L of p.lists.values()) for (let k = 0; k < 2; k++) vis(L.outs[k], k === s && (L.outs[k]?.count ?? 0) > 0);
    for (const I of insts) for (const P of I.parts) for (let k = 0; k < 2; k++) vis(P.outs[k], k === s && (P.outs[k]?.g.instanceCount ?? 0) > 0);
    slot = s;
  }

  const visP: GlPiece[] = [], visI: number[] = [];
  function cull(v: GlView, s: number) {
    const shadow = v.kind === 'shadow', ex = v.eye[0], ey = v.eye[1], ez = v.eye[2], pl = v.planes, lod = v.lod, minK = shadow ? v.minK * shadowK : v.minK, minR = v.minRadius, far = v.far;
    for (const p of pages) for (const L of p.lists.values()) { L.used = 0; L.n = 0; L.sig = (rev * 2 + (v.carve ? 1 : 0)) | 0; }
    for (const B of blocks) {
      const cx = (B.lo[0] + B.hi[0]) / 2, cy = (B.lo[1] + B.hi[1]) / 2, cz = (B.lo[2] + B.hi[2]) / 2;
      const hx = B.hi[0] - cx, hy = B.hi[1] - cy, hz = B.hi[2] - cz;
      if (!B.n) continue;
      const g = B.g;
      const nx = Math.max(g[0] - ex, 0, ex - g[2]), nz = Math.max(g[1] - ez, 0, ez - g[3]);
      if (Math.sqrt(nx * nx + nz * nz) * lod >= g[5]) continue;
      const fx = Math.max(Math.abs(g[0] - ex), Math.abs(g[2] - ex)), fz = Math.max(Math.abs(g[1] - ez), Math.abs(g[3] - ez));
      if (Math.sqrt(fx * fx + fz * fz) * lod < g[4]) continue;
      if (!inside(pl, cx, cy, cz, Math.sqrt(hx * hx + hy * hy + hz * hz))) continue;
      const U = B.units, H = B.baked ? B.owner.instHidden : B.owner.hidden, S = B.src, K = B.casts;
      let cur: Pick | null = null, L: List | null = null, curKey = -1;
      for (let k = 0, o = 0; k < B.n; k++, o += CLUSTER) {
        const dx = U[o + 9] - ex, dz = U[o + 10] - ez, d = Math.sqrt(dx * dx + dz * dz) * lod;
        if (d < U[o + 7] || d >= U[o + 8]) continue;
        const pass = U[o + 6], h = H[S[k]];
        if (shadow ? !K[k] || h === HIDE.off : pass > 2 || h !== HIDE.shown) continue;
        const x = U[o], y = U[o + 1], z = U[o + 2], r = U[o + 3];
        if (r < minR) continue;
        const ax = x - ex, ay = y - ey, az = z - ez, dist = Math.sqrt(ax * ax + ay * ay + az * az);
        if (r < dist * minK || (far > 0 && dist - r > far)) continue;
        if (!inside(pl, x, y, z, r)) continue;
        const kk = key(pass, U[o + 11]);
        if (kk !== curKey) {
          L = B.page.lists.get(kk)!; curKey = kk;
          cur = L.used && L.pick[L.used - 1].B === B ? L.pick[L.used - 1] : null;
          if (!cur) {
            cur = L.pick[L.used] ?? (L.pick[L.used] = { B, ks: [], d: 0 }); L.used++;
            cur.B = B; cur.ks.length = 0; cur.d = (cx - ex) ** 2 + (cz - ez) ** 2;
          }
        }
        cur!.ks.push(k); L!.n += U[o + 5]; L!.sig = (Math.imul(L!.sig, 31) + k + B.at) | 0;
      }
    }
    let draws = 0, tris = 0;
    for (const p of pages) for (const L of p.lists.values()) {
      if (!L.used) { const O = L.outs[s]; if (O) O.count = 0; continue; }
      const n = L.n, O = out(p, L, s, n);
      if (O.sig !== L.sig || O.want !== n) {
        let a = L.pick;
        if (L.draw.pass === PASS.blend) a = a.slice(0, L.used).sort((m, q) => q.d - m.d);
        if (scratch.length < n) scratch = new Uint32Array(Math.ceil(n * 1.5));
        const dst = scratch, V = v.carve; let w = 0;
        for (let e = 0; e < L.used; e++) {
          const { B, ks } = a[e], U = B.units, I = B.index, at = B.at;
          for (let j = 0; j < ks.length; j++) {
            const o = ks[j] * CLUSTER, f = U[o + 4], c = U[o + 5];
            if (!V || !V.near(U[o], U[o + 2], U[o + 3])) {
              for (let i = f, end = f + c; i < end; i++) dst[w++] = I[i] + at;
              continue;
            }
            const F = (B.back ??= new Float32Array(fetch(B.page.vb, at, B.nv)));
            for (let i = f; i < f + c; i += 3) {
              const p0 = I[i] * 8, p1 = I[i + 1] * 8, p2 = I[i + 2] * 8;
              if (V.clears(F[p0], F[p0 + 1], F[p0 + 2], F[p1], F[p1 + 1], F[p1 + 2], F[p2], F[p2 + 1], F[p2 + 2])) continue;
              dst[w++] = I[i] + at; dst[w++] = I[i + 1] + at; dst[w++] = I[i + 2] + at;
            }
          }
        }
        send(gl.gl, O.idx, 0, dst, w);
        O.g.setDrawRange(0, w); O.sig = L.sig; O.want = n; O.count = w; st.rebuilds++;
      }
      if (O.count) draws++; tris += O.count / 3;
    }
    for (const I of insts) {
      const M = I.model, [mx, my, mz] = M.center;
      for (const P of I.parts) {
        const O0 = P.outs[s];
        if (shadow ? !P.casts : P.draw.pass > 2) { if (O0) O0.g.instanceCount = 0; continue; }
        let nv = 0;
        const V = v.carve;
        for (const G of I.refs) {
          const lo = Math.max(P.near, G.near), hi = Math.min(P.far, G.far);
          const nx = Math.max(G.x0 - ex, 0, ex - G.x1), nz = Math.max(G.z0 - ez, 0, ez - G.z1);
          if (Math.sqrt(nx * nx + nz * nz) * lod >= hi) continue;
          if (lo > 0) { const fx = Math.max(Math.abs(G.x0 - ex), Math.abs(G.x1 - ex)), fz = Math.max(Math.abs(G.z0 - ez), Math.abs(G.z1 - ez)); if (Math.sqrt(fx * fx + fz * fz) * lod < lo) continue; }
          const p = G.p, X = p.inst, Hd = p.instHidden, is = G.is;
          if (is.length > 3 && !inside(pl, (G.x0 + G.x1) / 2, X[is[0] * 16 + 7], (G.z0 + G.z1) / 2, Math.sqrt((G.x1 - G.x0) ** 2 + (G.z1 - G.z0) ** 2) / 2 + G.reach + 60)) continue;
          for (let j = 0; j < is.length; j++) {
            const i = is[j], o = i * 16, h = Hd[i];
            if (h !== HIDE.shown && (h === HIDE.off || !shadow)) continue;
            const dx = X[o + 3] - ex, dz = X[o + 11] - ez, d = Math.sqrt(dx * dx + dz * dz) * lod;
            if (d < P.near || d >= P.far || d < X[o + 14] || d >= X[o + 15]) continue;
            const r = M.radius * Math.sqrt(X[o] * X[o] + X[o + 4] * X[o + 4] + X[o + 8] * X[o + 8]);
            if (r < minR) continue;
            const x = X[o] * mx + X[o + 1] * my + X[o + 2] * mz + X[o + 3], y = X[o + 4] * mx + X[o + 5] * my + X[o + 6] * mz + X[o + 7], z = X[o + 8] * mx + X[o + 9] * my + X[o + 10] * mz + X[o + 11];
            const ax = x - ex, ay = y - ey, az = z - ez, dist = Math.sqrt(ax * ax + ay * ay + az * az);
            if (r < dist * minK || (far > 0 && dist - r > far)) continue;
            if (V && V.near(x, z, 0) && V.clears(x, y, z, x, y + 1, z, x + 1, y, z)) continue;
            if (inside(pl, x, y, z, r)) { visP[nv] = p; visI[nv++] = i; }
          }
        }
        if (!nv) { if (O0) O0.g.instanceCount = 0; continue; }
        const O = iout(I, P, s, nv), arr = O.b.array as Float32Array;
        for (let j = 0; j < nv; j++) kit.putInstance(arr, j, visP[j], visI[j], M);
        O.b.clearUpdateRanges(); O.b.addUpdateRange(0, nv * 16); O.b.needsUpdate = true;
        O.g.instanceCount = nv;
        draws++; tris += nv * P.tris;
      }
    }
    visP.length = 0;
    counts[s].draws = draws; counts[s].tris = tris;
  }

  const dropPage = (p: Page) => { for (const L of p.lists.values()) for (const O of L.outs) if (O) kit.free(O.mesh); p.vb.dispose(); };
  const moved = new WeakSet<GlPiece>();
  const loosen = (p: GlPiece, H: Held) => { for (const I of H.refs) for (const G of I.refs) if (G.p === p) { G.x0 = G.z0 = -1e7; G.x1 = G.z1 = 1e7; } };
  const dropInst = (I: Inst) => {
    for (const P of I.parts) { for (const O of P.outs) if (O) { O.g.setIndex(null); kit.free(O.mesh); } unpin(R, P.index); }
    I.vb.dispose(); G?.release(I.tab, I.texels); insts.delete(I); I.level.user = null;
  };

  return {
    add(p) {
      rev++;
      if (p.model >= 0) {
        for (const w of [...waiting]) { waiting.delete(w); const H: Held = w.user; detach(w, H); attach(w, H, moved.has(w)); if (moved.has(w)) loosen(w, H); }
        const I = p.nClusters && !p.shared && !bakes(p) ? instOf(p) : null;
        if (I) { p.verts = new ArrayBuffer(0); p.index = new Uint32Array(0); p.nVerts = I.vb.bytes / stride; }
        return;
      }
      const H: Held = (p.user = { blocks: [], refs: [], rest: null });
      if (p.nClusters) { const B = merge(p); if (B) { enter(B); H.blocks.push(B); } }
      attach(p, H);
    },
    drop(p) {
      rev++;
      if (p.model >= 0) { if (p.user) dropInst(p.user); return; }
      const H: Held = p.user; waiting.delete(p);
      detach(p, H); H.blocks.forEach(leave); p.user = null;
    },
    restore(p) {
      if (p.model >= 0) { const I: Inst = p.user; return { verts: fetch(I.vb, 0, I.vb.bytes / stride), index: I.source!() }; }
      const B = (p.user as Held).blocks[0];
      return { verts: fetch(B.page.vb, B.at, B.nv), index: Uint32Array.from(B.index) };
    },
    changed(p, what, from, n) {
      rev++;
      if (what !== 'instances' || moved.has(p)) return;
      const H: Held = p.user;
      let carried = false;
      if (H.rest) { for (let i = from; i < from + n && !carried; i++) for (let k = 0; k < 12; k++) if (H.rest[i * 16 + k] !== p.inst[i * 16 + k]) { carried = true; break; } }
      else for (const I of H.refs) {
        const G = I.refs.find((g) => g.p === p)!;
        for (let i = from; i < from + n && !carried; i++) { const x = p.inst[i * 16 + 3], z = p.inst[i * 16 + 11]; carried = x < G.x0 || x > G.x1 || z < G.z0 || z > G.z1; }
        if (carried) break;
      }
      if (!carried) return;
      moved.add(p); detach(p, H); attach(p, H, true);
      loosen(p, H);
    },
    prepare(v) {
      const s = v.kind === 'shadow' ? 1 : 0, L = last[s];
      let same = L.rev === rev && L.lod === v.lod && L.carve === v.carve && L.min === v.minRadius;
      for (let i = 0; same && i < 24; i++) same = L.m[i] === v.planes[i];
      for (let i = 0; same && i < 3; i++) same = L.eye[i] === v.eye[i];
      G?.flush();
      if (s === 0 && !v.carve && kept) { kept = false; for (const B of blocks) B.back = undefined; }
      if (v.carve) kept = true;
      if (frame !== gl.frame.n) { frame = gl.frame.n; st.shadowTris = 0; }
      if (!same) {
        const t = performance.now();
        cull(v, s);
        st.cullMs = performance.now() - t;
        L.rev = rev; L.lod = v.lod; L.carve = v.carve; L.min = v.minRadius; L.m.set(v.planes); L.eye.set(v.eye);
        show(s);
      } else if (slot !== s) show(s);
      if (s === 0) { st.draws = counts[0].draws; st.tris = counts[0].tris; } else st.shadowTris += counts[1].tris;
    },
    stats: () => {
      let gpu = G?.bytes ?? 0, cpu = scratch.byteLength + (G?.bytes ?? 0);
      for (const p of pages) { gpu += p.vb.bytes; for (const L of p.lists.values()) for (const O of L.outs) if (O) gpu += O.cap * 4; }
      for (const I of insts) { gpu += I.vb.bytes; for (const P of I.parts) { gpu += P.tris * 3 * P.index.array.BYTES_PER_ELEMENT; for (const O of P.outs) if (O) { gpu += O.cap * 64; cpu += O.cap * 64; } } }
      for (const B of blocks) cpu += B.index.byteLength + (B.baked ? B.units.byteLength : 0);
      return { ...st, pages: pages.length, instanced: insts.size, packed: !!G, geoMB: Math.round(gpu / 1e6), cpuMB: Math.round(cpu / 1e6) };
    },
    dispose() {
      for (const I of [...insts]) dropInst(I);
      pages.forEach(dropPage);
      pages.length = 0; blocks.clear();
    },
  };
}
