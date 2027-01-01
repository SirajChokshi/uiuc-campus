
import * as THREE from 'three/webgpu';
import type { Any } from './api.ts';
import { FLAG, PASS, type GlCarve, type GlCore, type GlModel, type GlPiece, type GlSubmit, type GlView } from './gl-api.ts';
import { freeIndices, indices, VertexBuffer } from './gl-draw.ts';
import { PACKED, pack, unpack } from './gl-pack.ts';
import { ATTR, groupsOf } from './gl-shade.ts';

type Carve = Any; type CullView = Any; type Held = Any; type Level = Any; type Lists = Any; type Looks = Any; type CullCfg = Any; type Shed = Any;
export interface CullKit { core: Any; prep: Any; tiers: Any }

const INSTS = [ATTR.i0, ATTR.i1, ATTR.i2, ATTR.i3];
const PAGE_V = 1 << 19, PAGE_I = 3 << 19;

class Span {
  free: [number, number][]; used = 0; cap: number;
  constructor(cap: number) { this.cap = cap; this.free = [[0, cap]]; }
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
    if (!n) return;
    const F = this.free; this.used -= n;
    let i = 0; while (i < F.length && F[i][0] < at) i++;
    F.splice(i, 0, [at, n]);
    if (i + 1 < F.length && at + n === F[i + 1][0]) { F[i][1] += F[i + 1][1]; F.splice(i + 1, 1); }
    if (i > 0 && F[i - 1][0] + F[i - 1][1] === at) { F[i - 1][1] += F[i][1]; F.splice(i, 1); }
  }
}

interface Page { id: number; vb: VertexBuffer; idx: THREE.BufferAttribute; v: Span; i: Span; ibo: WebGLBuffer; outs: Map<number, Out> }
interface Placed { page: Page | null; v: number; nv: number; i: number; ni: number; tab: number; texels: number }
interface Cmd { n: number; starts: Int32Array; counts: Int32Array; inst: Int32Array; at: Int32Array; total: number }
interface Out { key: number; mesh: THREE.Mesh; instanced: boolean; locs: Int32Array; offs: Int32Array; vao: WebGLBuffer | null }
interface Cam { camera: object; sight: Any; cmds: Map<number, Cmd>; buf: WebGLBuffer | null; cap: number; rows: Float32Array; draws: number; tris: number; version: number; frame: number }
interface ModelAt extends Placed { flip: number; tried: boolean; level: Level; model: GlModel; src: GlPiece; wait: Uint32Array | null;   runs: Int32Array; len: number }
interface PieceAt extends Placed { held: Held; rows: Float32Array | null; fresh: Uint8Array | null; len: number; back?: { F: Float32Array; I: Uint32Array } }

const leafCard = (family: number, param: number) => family === 3 && ((param >>> 20) & 15) === 10 && ((param >>> 8) & 15) === 4;

export function makeCulled(gl: GlCore, kit: CullKit): GlSubmit {
  const { Culler, Sight } = kit.core, { UI, passOf, prepModel, prepStatic, variantOf } = kit.prep, { chainOf, classOf, wallsOf } = kit.tiers;
  const T = groupsOf.get(gl) ?? null, stride = T ? PACKED : 32;
  const r: Any = gl.renderer, be = r.backend, G = gl.gl, Q = gl.query, S: CullCfg = gl.shared.glcullCfg;
  const multi: Any = Q.get('glcull.multi') === '0' ? null : G.getExtension('WEBGL_multi_draw');
  const cull = new Culler(S, { batch: 6, casting: gl.config.shadows, occlusion: Q.get('glcull.occ') !== '0', govern: Q.get('glcull.govern') !== '0', margin: Q.has('glcull.margin') ? +Q.get('glcull.margin')! : undefined });
  const base = gl.config.lod || 1, shed: Shed | undefined = gl.shared.glcullShed;

  const mats = gl.materials;
  const solid = Uint8Array.from(mats, (m) => (m.family !== 3 && m.family !== 5 && m.family !== 99 && !(m.flags & (FLAG.twoSided | FLAG.wind | FLAG.displace)) && m.color[3] > 0.99 && !m.kind.pad ? 1 : 0));
  const looks: Looks = { solid: (i: number) => solid[i] === 1, pad: (i: number) => mats[i]?.kind.pad ?? 0 };

  const named: Any[] = [];
  for (const L of gl.layers) for (const m of (L.models ?? []) as Any[]) named.push(m);

  const upload = (buf: WebGLBuffer, at: number, a: ArrayBufferView, from = 0, n = 0) => {
    G.bindBuffer(G.COPY_WRITE_BUFFER, buf);
    G.bufferSubData(G.COPY_WRITE_BUFFER, at, a, from, n);
    G.bindBuffer(G.COPY_WRITE_BUFFER, null);
  };

  const pages: Page[] = [], outs: Out[] = [], byMesh = new WeakMap<object, Out>();
  const st = { cullMs: 0, prepMs: 0, shadowMs: 0, uploadKB: 0, shadowTris: 0, calls: 0 };
  function page(nv: number, ni: number): Page {
    for (const p of pages) if (p.v.cap - p.v.used >= nv && p.i.cap - p.i.used >= ni && p.v.free.some((f) => f[1] >= nv) && p.i.free.some((f) => f[1] >= ni)) return p;
    const cv = Math.max(PAGE_V, nv), ci = Math.max(PAGE_I, ni);
    const vb = new VertexBuffer(r, cv, !!T, false, true), { a, gpu } = indices(r, null, ci, true);
    const p: Page = { id: pages.length, vb, idx: a, v: new Span(cv), i: new Span(ci), ibo: gpu, outs: new Map() };
    pages.push(p);
    return p;
  }
  function squeeze(P: GlPiece) {
    if (!T) return { verts: P.verts, n: P.nVerts, index: P.index, at: 0, texels: 0 };
    const q = pack(T, P.verts, P.nVerts, P.index, P.clusters, P.nClusters);
    if (!q) gl.app.roam?.cramped?.();
    return q;
  }
  function putIndex(p: Page, a: Uint32Array) {
    const at = p.i.alloc(a.length);
    if (at >= 0 && a.length) upload(p.ibo, at * 4, a);
    return at;
  }
  function place(A: Placed, q: NonNullable<ReturnType<typeof squeeze>>, I: Uint32Array) {
    const p = (A.page = page(q.n, I.length));
    A.nv = q.n; A.v = p.v.alloc(q.n); A.tab = q.at; A.texels = q.texels; A.ni = I.length;
    if (q.n) p.vb.write(A.v * stride, q.verts);
    for (let k = 0; k < I.length; k++) I[k] += A.v;
    A.i = Math.max(0, putIndex(p, I));
  }
  function unplace(A: Placed) {
    if (!A.page) return;
    A.page.v.release(A.v, A.nv); A.page.i.release(A.i, A.ni); T?.release(A.tab, A.texels);
  }
  function fetch(A: Placed) {
    const p = A.page!, b = p.vb.read(A.v * stride, A.nv * stride), I = new Uint32Array(A.ni);
    G.bindBuffer(G.COPY_READ_BUFFER, p.ibo); G.getBufferSubData(G.COPY_READ_BUFFER, A.i * 4, I); G.bindBuffer(G.COPY_READ_BUFFER, null);
    return { verts: T ? unpack(T, b, A.nv) : b, I };
  }

  function addModel(L: GlPiece) {
    const model = gl.store.models.get(L.model), d = named[L.model];
    if (!L.nClusters || L.user || !model) return;
    let card = false;
    for (let k = 0; k < L.nClusters && !card; k++) { const m = mats[L.material[k]]; card = !!m && (leafCard(m.family, m.param) || !!m.kind.instanced); }
    const shape = prepModel(L, looks, { round: card });
    if (!shape.index.length) return;
    const at = { page: null, v: 0, nv: L.nVerts, i: 0, ni: 0, tab: 0, texels: 0, flip: -1, tried: false, model, src: L, wait: shape.index, runs: new Int32Array(0), len: L.index.length } as ModelAt;
    shape.index = new Uint32Array(0);
    const lifted = L.model > 0x7f000000;
    at.level = cull.addModel(L.model, shape, { cls: lifted ? classOf(L.layer) : classOf(L.layer, d ?? {}), chain: lifted ? '' : chainOf(d?.name), r: d?.r ?? model.radius, user: at });
    L.user = at;
  }
  function resident(A: ModelAt, mirrored: boolean) {
    if (!A.page) {
      const L = A.src, q = squeeze(L);
      if (!q) return;
      const pos = new Uint32Array(L.index.length); for (let k = 0; k < pos.length; k++) pos[k] = k;
      const where: Uint32Array = prepModel({ ...L, index: pos }, looks).index, K = L.clusters, runs: number[] = [];
      const startOf = new Map<number, number>();
      for (let c = 0; c < L.nClusters; c++) if (K[c * 12 + 5]) startOf.set(K[c * 12 + 4], K[c * 12 + 5]);
      for (let k = 0; k < where.length;) { const n = startOf.get(where[k]) ?? 3; runs.push(where[k], n, k); k += n; }
      A.runs = Int32Array.from(runs);
      const I = A.wait!;
      for (let k = 0; k < I.length; k++) I[k] = q.index[where[k]];
      place(A, q, I); A.wait = null;
      L.verts = new ArrayBuffer(0); L.index = new Uint32Array(0); L.nVerts = q.n;
    }
    if (mirrored && !A.tried) {
      A.tried = true;
      const n = A.ni, I = new Uint32Array(n), F = new Uint32Array(n);
      G.bindBuffer(G.COPY_READ_BUFFER, A.page!.ibo); G.getBufferSubData(G.COPY_READ_BUFFER, A.i * 4, I); G.bindBuffer(G.COPY_READ_BUFFER, null);
      for (let k = 0; k < n; k += 3) { F[k] = I[k]; F[k + 1] = I[k + 2]; F[k + 2] = I[k + 1]; }
      A.flip = putIndex(A.page!, F);
    }
  }
  function addPiece(P: GlPiece) {
    for (let k = 0; k < P.nInst; k++) { const m = gl.store.models.get(P.instModel[k]); if (m) for (const L of m.levels) if (!L.user) addModel(L); }
    const at: PieceAt = { held: null!, page: null, v: 0, nv: 0, i: 0, ni: 0, tab: 0, texels: 0, rows: P.nInst ? new Float32Array(P.nInst * 16) : null, fresh: P.nInst ? new Uint8Array(P.nInst) : null, len: 0 };
    let shape = null;
    const q = P.nClusters && P.index.length ? squeeze(P) : null;
    if (q) {
      shape = prepStatic(P, looks, { walls: wallsOf(P.layer), base: 0 });
      const I: Uint32Array = shape.index, K = P.clusters;
      if (T) for (let u = 0; u < shape.n; u++) {
        let f = shape.ui[u * UI];
        for (let m = shape.start[u]; m < shape.start[u + 1]; m++) { const o = shape.members[m] * 12; for (let i = K[o + 4], e = i + K[o + 5]; i < e; i++) I[f++] = q.index[i]; }
      }
      place(at, q, I);
      shape.index = new Uint32Array(0);
      at.len = P.index.length; P.verts = new ArrayBuffer(0); P.index = new Uint32Array(0); P.nVerts = q.n;
    }
    at.held = cull.addPiece(shape, P, P, { cls: classOf(P.layer), base: at.i, arena: at.page?.id ?? 0, user: P, opens: shed?.opens.get(P.layer) });
    held.set(at.held.id, at.held);
    P.user = at;
  }

  let carved: { of: GlCarve; c: Carve; cuts: Map<number, Map<number, [number, number]>> } | null = null;
  const uncarve = (id?: number) => {
    if (!carved) return;
    for (const [k, cuts] of carved.cuts) {
      if (id !== undefined && k !== id) continue;
      const H = held.get(k), A: PieceAt | undefined = H?.user.user;
      if (A?.page) for (const [f, [at, n]] of cuts) if (n && at !== f) A.page.i.release(at, n);
      if (A) A.back = undefined;
      carved.cuts.delete(k);
    }
  };
  const held = new Map<number, Held>();
  function carveFor(V: GlCarve | null): Carve | null {
    if ((carved?.of ?? null) === V) return carved?.c ?? null;
    uncarve(); carved = null;
    if (!V) return null;
    const cuts = new Map<number, Map<number, [number, number]>>();
    const c: Carve = {
      near: V.near, clears: V.clears,
      cut(H: Held, first: number, count: number) {
        let mine = cuts.get(H.id);
        if (!mine) cuts.set(H.id, (mine = new Map()));
        let got = mine.get(first);
        if (got) return got;
        const A: PieceAt = H.user.user, pg = A.page!, keep: number[] = [];
        if (!A.back) { const b = fetch(A); A.back = { F: new Float32Array(b.verts), I: b.I }; }
        const { F, I } = A.back, o = first - A.i;
        for (let i = o; i < o + count; i += 3) {
          const p = (I[i] - A.v) * 8, q = (I[i + 1] - A.v) * 8, w = (I[i + 2] - A.v) * 8;
          if (!V.clears(F[p], F[p + 1], F[p + 2], F[q], F[q + 1], F[q + 2], F[w], F[w + 1], F[w + 2])) keep.push(I[i], I[i + 1], I[i + 2]);
        }
        got = [first, count];
        if (!keep.length) got = [first, 0];
        else if (keep.length < count) {
          const at = putIndex(pg, Uint32Array.from(keep));
          if (at >= 0) got = [at, keep.length];
        }
        mine.set(first, got);
        return got;
      },
    };
    carved = { of: V, c, cuts };
    return c;
  }

  const dummy = new THREE.InstancedInterleavedBuffer(new Float32Array(16), 16, 1);
  function out(p: Page, bucket: number, instanced: boolean): Out {
    const key = (p.id * 4096 + bucket) * 2 + (instanced ? 1 : 0);
    let O = p.outs.get(key);
    if (O) return O;
    const g = instanced ? new THREE.InstancedBufferGeometry() : new THREE.BufferGeometry();
    g.boundingBox = new THREE.Box3(new THREE.Vector3(-1e5, -1e5, -1e5), new THREE.Vector3(1e5, 1e5, 1e5));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    p.vb.attach(g); g.setIndex(p.idx);
    if (instanced) { INSTS.forEach((k, i) => g.setAttribute(k, new THREE.InterleavedBufferAttribute(dummy, 4, i * 4))); (g as THREE.InstancedBufferGeometry).instanceCount = 1; }
    g.setDrawRange(0, 3);
    const mesh = gl.kit.mesh(g, { pass: passOf(bucket), variant: variantOf(bucket), instanced, packed: !!T });
    mesh.userData.noOcclude = true;
    mesh.visible = false;
    O = { key, mesh, instanced, locs: new Int32Array(4), offs: new Int32Array(4), vao: null };
    p.outs.set(key, O); outs.push(O); byMesh.set(mesh, O);
    return O;
  }

  const cams = new Map<object, Cam>(), shades = new Map<object, Cam>();
  let current: Cam | null = null, main: Cam | null = null, drawing: Any = null;
  const camOf = (c: object, isMain: boolean, shadow: boolean) => {
    const M = shadow ? shades : cams;
    let C = M.get(c);
    if (!C) {
      if (M.size > 12) for (const [k, o] of M) if (o !== main && gl.frame.n - o.frame > 300) { if (o.buf) G.deleteBuffer(o.buf); M.delete(k); }
      M.set(c, (C = { camera: c, sight: new Sight(isMain), cmds: new Map(), buf: null, cap: 0, rows: new Float32Array(16 * 1024), draws: 0, tris: 0, version: -1, frame: 0 }));
    }
    return C;
  };
  const cmdOf = (C: Cam, O: Out, need: number) => {
    let c = C.cmds.get(O.key);
    if (!c) C.cmds.set(O.key, (c = { n: 0, starts: new Int32Array(64), counts: new Int32Array(64), inst: new Int32Array(O.instanced ? 64 : 0), at: new Int32Array(O.instanced ? 64 : 0), total: 0 }));
    if (c.n + need > c.starts.length) {
      const g = (a: Int32Array) => { const b = new Int32Array(Math.max(a.length * 2, c!.n + need)); b.set(a); return b; };
      c.starts = g(c.starts); c.counts = g(c.counts);
      if (O.instanced) { c.inst = g(c.inst); c.at = g(c.at); }
    }
    return c;
  };

  function fill(C: Cam, L: Lists) {
    for (const c of C.cmds.values()) { c.n = 0; c.total = 0; }
    for (let b = 0; b < L.ranges.length; b++) {
      const R = L.ranges[b];
      if (!R || !R.n) continue;
      let arena = -1, c: Cmd | null = null;
      for (let i = 0; i < R.n; i++) {
        if (R.arena[i] !== arena) { arena = R.arena[i]; c = cmdOf(C, out(pages[arena], b, false), R.n - i); }
        c!.starts[c!.n] = R.first[i] * 4; c!.counts[c!.n] = R.count[i]; c!.total += R.count[i]; c!.n++;
      }
    }
    let rows = 0;
    for (const B of L.batches) rows += B.n;
    if (rows * 16 > C.rows.length) C.rows = new Float32Array(Math.ceil(rows * 1.5) * 16);
    let w = 0;
    for (const B of L.batches) {
      const A: ModelAt = B.level.user, pass = passOf(B.bucket), mirrored = B.mirrored && (pass === PASS.opaque || pass === PASS.blend);
      if (!A.page || (mirrored && !A.tried)) resident(A, mirrored);
      if (!A.page) continue;
      const c = cmdOf(C, out(A.page!, B.bucket, true), 1);
      c.starts[c.n] = ((mirrored && A.flip >= 0 ? A.flip : A.i) + B.first) * 4; c.counts[c.n] = B.count; c.inst[c.n] = B.n; c.at[c.n] = w * 64; c.total += B.count * B.n; c.n++;
      const dst = C.rows;
      for (let k = 0; k < B.n; k++) {
        const id = B.ids[k], H = cull.owner[id]!, P: GlPiece = H.user, Q: PieceAt = P.user, i = id - H.at, src = Q.rows!;
        if (!Q.fresh![i]) { gl.kit.putInstance(src, i, P, i, A.model); Q.fresh![i] = 1; }
        for (let j = 0, a = i * 16, b = w++ * 16; j < 16; j++) dst[b + j] = src[a + j];
      }
    }
    if (rows) {
      if (!C.buf) C.buf = G.createBuffer();
      G.bindBuffer(G.COPY_WRITE_BUFFER, C.buf);
      if (rows > C.cap) { C.cap = C.rows.length / 16; G.bufferData(G.COPY_WRITE_BUFFER, C.cap * 64, G.DYNAMIC_DRAW); }
      G.bufferSubData(G.COPY_WRITE_BUFFER, 0, C.rows, 0, rows * 16);
      G.bindBuffer(G.COPY_WRITE_BUFFER, null);
      st.uploadKB += (rows * 64) / 1024;
    }
    C.draws = 0; C.tris = L.tris;
    for (const c of C.cmds.values()) if (c.n) C.draws++;
  }

  const draw = be.draw, inner = be._draw;
  const hookDraw = function (this: Any, ro: Any, info: Any) {
    if (!byMesh.has(ro.object)) return draw.call(this, ro, info);
    const was = drawing; drawing = ro;
    try { return draw.call(this, ro, info); } finally { drawing = was; }
  };
  const hookInner = function (this: Any, object: Any, br: Any, first: number, count: number, n: number, prog: Any) {
    const O = byMesh.get(object);
    if (!O) return inner.call(this, object, br, first, count, n, prog);
    const cam = drawing?.camera, C = (current && current.camera === cam ? current : cams.get(cam) ?? shades.get(cam)) ?? current, c = C?.cmds.get(O.key);
    if (!C || !c || !c.n || !drawing) return;
    const mode = br.mode ?? G.TRIANGLES;
    if (!O.instanced) {
      if (multi && c.n > 1) multi.multiDrawElementsWEBGL(mode, c.counts, 0, G.UNSIGNED_INT, c.starts, 0, c.n);
      else for (let i = 0; i < c.n; i++) G.drawElements(mode, c.counts[i], G.UNSIGNED_INT, c.starts[i]);
      st.calls += multi ? 1 : c.n;
    } else {
      const vao = be.state.currentVAO;
      if (O.vao !== vao) {
        O.locs.fill(-1);
        const attrs: Any[] = drawing.getAttributes();
        attrs.forEach((a, i) => { if (a.data === dummy) { O.locs[a.offset / 4] = i; O.offs[a.offset / 4] = a.offset * 4; } });
        O.vao = vao;
      }
      G.bindBuffer(G.ARRAY_BUFFER, C.buf);
      for (let i = 0; i < c.n; i++) {
        const at = c.at[i];
        for (let k = 0; k < 4; k++) if (O.locs[k] >= 0) G.vertexAttribPointer(O.locs[k], 4, G.FLOAT, false, 64, at + O.offs[k]);
        G.drawElementsInstanced(mode, c.counts[i], G.UNSIGNED_INT, c.starts[i], c.inst[i]);
      }
      G.bindBuffer(G.ARRAY_BUFFER, null);
      st.calls += c.n;
    }
    r.info.update(object, c.total, 1);
  };
  be.draw = hookDraw; be._draw = hookInner;

  const M4 = new THREE.Matrix4(), eyeAt = [0, 0, 0];
  const cv: CullView = { kind: 'main', planes: [], eye: [], viewProj: null, cam: eyeAt, lod: 1, minK: 0, minRadius: 0, far: 0 };
  let shadowFrame = -1;
  let ownMap = false;

  function prepare(v: GlView) {
    const t = performance.now(), cam = v.camera as Any, shadow = v.kind === 'shadow', isMain = v.kind === 'main';
    if (shadowFrame !== gl.frame.n) { shadowFrame = gl.frame.n; st.shadowTris = 0; st.shadowMs = 0; }
    const C = camOf(cam, isMain, shadow);
    C.frame = gl.frame.n;
    const e = cam.matrixWorld.elements;
    eyeAt[0] = e[12]; eyeAt[1] = e[13]; eyeAt[2] = e[14];
    cv.kind = v.kind; cv.planes = v.planes; cv.eye = v.eye;
    cv.viewProj = !shadow && cam.isPerspectiveCamera ? M4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).elements : null;
    cv.lod = v.lod / base; cv.minK = v.minK; cv.minRadius = v.minRadius; cv.far = v.far;
    cv.carve = shadow ? null : carveFor(v.carve ?? null);
    if (cv.viewProj && (gl.ctx.services as Any).interiors?.inside) cv.viewProj = null;
    if (shadow) {
      const own = !!ownMap;
      if (!own || cv.lod === 1) cv.lod *= S.shadow.lod;
      if (!own || !v.minRadius) cv.minRadius = Math.max(v.minRadius, S.shadow.min);
      if (!own) {
        let reach = S.shadow.reach;
        const splits: number[] | undefined = (gl.ctx.services.env as Any)?.sun?.cascades?.splits;
        if (splits && v.index >= 0 && splits[v.index]) {
          reach = Math.min(reach, splits[v.index] * 1.3 + 40);
          if (v.index > 0) cv.minRadius = Math.max(cv.minRadius, S.shadow.min + splits[v.index - 1] * 0.03);
        }
        cv.far = v.far > 0 ? Math.min(v.far, reach) : reach;
      }
    }
    cull.select(C.sight, cv);
    if (C.version !== C.sight.lists.version) { fill(C, C.sight.lists); C.version = C.sight.lists.version; }
    T?.flush();
    current = C;
    for (const O of outs) O.mesh.visible = (C.cmds.get(O.key)?.n ?? 0) > 0;
    const ms = performance.now() - t;
    if (isMain) { main = C; st.cullMs = ms; }
    else if (shadow) { st.shadowTris += C.tris; st.shadowMs += ms; }
  }

  gl.shared.glcull = {
    culler: cull, settings: S,
    join() {
      const casters = gl.casters;
      if (casters) gl.casters = (c, draw, o) => { ownMap = true; try { casters(c, draw, o); } finally { ownMap = false; } };
    },
  };

  return {
    add(p) {
      const t = performance.now();
      if (p.model >= 0) addModel(p); else addPiece(p);
      st.prepMs += performance.now() - t;
    },
    drop(p) {
      if (p.model >= 0) {
        const A: ModelAt | null = p.user; if (!A) return;
        cull.dropModel(A.level);
        unplace(A); if (A.page && A.flip >= 0) A.page.i.release(A.flip, A.ni);
      } else {
        const A: PieceAt | null = p.user; if (!A) return;
        uncarve(A.held.id); held.delete(A.held.id);
        cull.dropPiece(A.held);
        unplace(A);
      }
      p.user = null;
    },
    changed(p, what, from, n) {
      const A: PieceAt | null = p.user; if (!A) return;
      if (what === 'clusters') cull.hideClusters(A.held, from, n); else { A.fresh?.fill(0, from, from + n); cull.moveInstances(A.held, from, n); }
    },
    restore(p) {
      if (p.model >= 0) {
        const M: ModelAt = p.user, { verts, I } = fetch(M), index = new Uint32Array(M.len);
        for (let j = 0; j < M.runs.length; j += 3) for (let k = 0; k < M.runs[j + 1]; k++) index[M.runs[j] + k] = I[M.runs[j + 2] + k] - M.v;
        return { verts, index };
      }
      const A: PieceAt = p.user, st = A.held.st!, { verts, I } = fetch(A), K = p.clusters, index = new Uint32Array(A.len);
      for (let u = 0; u < st.n; u++) {
        let f = st.ui[u * UI];
        for (let m = st.start[u]; m < st.start[u + 1]; m++) { const o = st.members[m] * 12; for (let i = K[o + 4], e = i + K[o + 5]; i < e; i++) index[i] = I[f++] - A.v; }
      }
      return { verts, index };
    },
    prepare,
    stats() {
      const L = main?.sight.lists, fresh = shadowFrame === gl.frame.n;
      return { draws: main?.draws ?? 0, tris: Math.round(main?.tris ?? 0), shadowTris: fresh ? Math.round(st.shadowTris) : 0,
        geoMB: Math.round(pages.reduce((a, p) => a + p.v.cap * stride + p.i.cap * 4, T?.bytes ?? 0) / 1e6), usedMB: Math.round(pages.reduce((a, p) => a + p.v.used * stride + p.i.used * 4, 0) / 1e6), packed: !!T,
        cullMs: +st.cullMs.toFixed(3), shadowMs: fresh ? +st.shadowMs.toFixed(3) : 0, prepMs: Math.round(st.prepMs), uploadKB: Math.round(st.uploadKB), calls: st.calls,
        units: L?.units ?? 0, hidden: L?.hidden ?? 0, occluders: cull.depth.drawn, stretch: +cull.stretch.toFixed(3), selects: cull.selects, relevels: cull.relevels,
        pages: pages.length, meshes: outs.length, multiDraw: !!multi, shedCells: shed?.cells ?? 0, culler: 'glcull' };
    },
    dispose() {
      if (be.draw === hookDraw) be.draw = draw;
      if (be._draw === hookInner) be._draw = inner;
      for (const O of outs) { O.mesh.geometry.setIndex(null); gl.kit.free(O.mesh, INSTS); }
      for (const p of pages) { freeIndices(r, p.idx); p.vb.dispose(); }
      for (const C of [...cams.values(), ...shades.values()]) if (C.buf) G.deleteBuffer(C.buf);
      pages.length = 0; outs.length = 0; cams.clear(); shades.clear();
    },
  };
}
