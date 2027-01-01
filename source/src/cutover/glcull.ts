
import * as THREE from 'three/webgpu';
import type { Any } from './api.ts';
import { FLAG, PASS, type GlCarve, type GlCore, type GlModel, type GlPiece, type GlSubmit, type GlView } from './gl-api.ts';
import { freeIndices, indices, VertexBuffer } from './gl-draw.ts';
import { Shelves, narrow, type Block } from './glcull-arena.ts';
import { PACKED, pack, unpack } from './gl-pack.ts';
import { ATTR, groupsOf } from './gl-shade.ts';
import { Culler, Sight, type Carve, type CullView, type Held, type Level, type Lists } from './glcull-core.ts';
import { place, vertsOf, type Verts } from './glcull-merge.ts';
import { UI, passOf, prepModel, prepStatic, variantOf, type Looks } from './glcull-prep.ts';
import { chainOf, classOf, overrides, settings, wallsOf, type CullCfg, type Shed } from './glcull-tiers.ts';

const INSTS = [ATTR.i0, ATTR.i1, ATTR.i2, ATTR.i3];

interface Page { vb: VertexBuffer; vbo: WebGLBuffer; idx: THREE.BufferAttribute; ibo: WebGLBuffer; outs: Map<number, Out> }
interface Blk extends Block { tab: number; texels: number; len: number; rel: Uint16Array | Uint32Array; owner: Held | null }
interface Cmd { n: number; starts: Int32Array; counts: Int32Array; inst: Int32Array; at: Int32Array; total: number }
interface Out { key: number; mesh: THREE.Mesh; instanced: boolean; locs: Int32Array; offs: Int32Array; vao: WebGLBuffer | null }
interface Cam { again: boolean; camera: object; sight: Sight; cmds: Map<number, Cmd>; buf: WebGLBuffer | null; cap: number; rows: Float32Array; draws: number; tris: number; version: number; frame: number }
interface ModelAt { at: Blk | null; nv: number; ni: number; level: Level; model: GlModel; src: GlPiece; from: Int32Array; merge: Merge | null; uid: number }
interface PieceAt { held: Held; at: Blk | null; rows: Float32Array | null; fresh: Uint8Array | null; moved: Uint8Array | null; copies: Map<number, Copy> | null }
interface Merge { V: Verts; I: Uint32Array; K: Float32Array; copies: Set<Copy>; crowd: number }
interface Copy { A: ModelAt; P: PieceAt; key: number; b: Blk; used: number }

const leafCard = (family: number, param: number) => family === 3 && ((param >>> 20) & 15) === 10 && ((param >>> 8) & 15) === 4;

export function cullSettings(gl: GlCore): CullCfg {
  return gl.shared.glcullCfg ?? settings(gl.config.tier, overrides(gl.query, { ...gl.config.more.glcull }));
}

export function makeSubmit(gl: GlCore): GlSubmit {
  const r: Any = gl.renderer, be = r.backend, G = gl.gl, Q = gl.query, S = cullSettings(gl);
  const multi: Any = Q.get('glcull.multi') === '0' ? null : G.getExtension('WEBGL_multi_draw');
  const cull = new Culler(S, { batch: 6, casting: gl.config.shadows, occlusion: Q.get('glcull.occ') !== '0', govern: Q.get('glcull.govern') !== '0', margin: Q.has('glcull.margin') ? +Q.get('glcull.margin')! : undefined });
  const base = gl.config.lod || 1, shed: Shed | undefined = gl.shared.glcullShed;

  const mats = gl.materials;
  const solid = Uint8Array.from(mats, (m) => (m.family !== 3 && m.family !== 5 && m.family !== 99 && !(m.flags & (FLAG.twoSided | FLAG.wind | FLAG.displace)) && m.color[3] > 0.99 && !m.kind.pad ? 1 : 0));
  const looks: Looks = { solid: (i) => solid[i] === 1, pad: (i) => mats[i]?.kind.pad ?? 0 };

  const named: Any[] = [];
  for (const L of gl.layers) for (const m of (L.models ?? []) as Any[]) named.push(m);

  const upload = (buf: WebGLBuffer, at: number, a: ArrayBufferView, from = 0, n = 0) => {
    G.bindBuffer(G.COPY_WRITE_BUFFER, buf);
    G.bufferSubData(G.COPY_WRITE_BUFFER, at, a, from, n);
    G.bindBuffer(G.COPY_WRITE_BUFFER, null);
  };

  const groups = groupsOf.get(gl) ?? null, stride = groups ? PACKED : 32;
  const byMesh = new WeakMap<object, Out>();
  const st = { cullMs: 0, prepMs: 0, shadowMs: 0, uploadKB: 0, shadowTris: 0, calls: 0 };
  const pages: (Page | undefined)[] = [];
  let wide = new Uint32Array(1 << 16), cpu = 0;
  function send(b: Blk) {
    const I = b.rel, n = I.length;
    if (!n) return;
    if (wide.length < n) wide = new Uint32Array(n * 2);
    for (let k = 0; k < n; k++) wide[k] = I[k] + b.v;
    upload(pages[b.page]!.ibo, b.i * 4, wide, 0, n);
  }
  const dropPage = (id: number) => {
    const p = pages[id]; if (!p) return;
    for (const O of p.outs.values()) {
      gl.kit.free(O.mesh, INSTS); byMesh.delete(O.mesh);
      for (const M of [cams, shades]) for (const C of M.values()) C.cmds.delete(O.key);
    }
    freeIndices(r, p.idx); p.vb.dispose(); pages[id] = undefined;
  };
  const budget = (Q.has('glcull.geoMB') ? +Q.get('glcull.geoMB')! : gl.config.geoMB * S.room) * 1e6;
  const sizeV = Math.max(1 << 18, Math.round(budget / 10 / (stride + 8.4) / 32768) * 32768);
  const shelves = new Shelves<Blk>(sizeV, Math.round(sizeV * 2.1), {
    open(s) {
      const vb = new VertexBuffer(r, s.v.cap, !!groups, false, true), { a, gpu } = indices(r, null, s.i.cap, true);
      pages[s.id] = { vb, vbo: be.get(vb.main).bufferGPU, idx: a, ibo: gpu, outs: new Map() };
    },
    close: (s) => dropPage(s.id),
    move(b, page, v) {
      if (b.nv) {
        G.bindBuffer(G.COPY_READ_BUFFER, pages[page]!.vbo); G.bindBuffer(G.COPY_WRITE_BUFFER, pages[b.page]!.vbo);
        G.copyBufferSubData(G.COPY_READ_BUFFER, G.COPY_WRITE_BUFFER, v * stride, b.v * stride, b.nv * stride);
        G.bindBuffer(G.COPY_READ_BUFFER, null); G.bindBuffer(G.COPY_WRITE_BUFFER, null);
      }
      send(b);
      if (b.owner) { uncarve(b.owner.id); cull.rebase(b.owner, b.i, b.page); }
    },
  });
  const bytes = () => shelves.capV * stride + shelves.capI * 4;

  function encode(verts: ArrayBuffer, nv: number, index: Uint32Array, K: Float32Array, n: number) {
    if (!groups) return { verts, n: nv, index, at: 0, texels: 0 };
    const P = pack(groups, verts, nv, index, K, n);
    if (!P) gl.app.roam?.cramped?.();
    return P;
  }
  const decode = (b: Blk) => { const d = pages[b.page]!.vb.read(b.v * stride, b.nv * stride); return groups ? unpack(groups, d, b.nv) : d; };
  function store(E: NonNullable<ReturnType<typeof encode>>, I: Uint32Array, len: number, kind = 0): Blk {
    const b: Blk = { kind, page: 0, v: 0, nv: E.n, i: 0, ni: I.length, tab: E.at, texels: E.texels, len, rel: narrow(I, E.n), owner: null };
    shelves.take(b);
    if (E.n) pages[b.page]!.vb.write(b.v * stride, E.verts.byteLength === E.n * stride ? E.verts : E.verts.slice(0, E.n * stride));
    send(b);
    cpu += b.rel.byteLength;
    if (shelves.usedV * stride + shelves.usedI * 4 > budget) gl.app.roam?.cramped?.();
    return b;
  }
  function free(b: Blk) { shelves.give(b); groups?.release(b.tab, b.texels); cpu -= b.rel.byteLength; }
  const empty = (P: GlPiece, nv: number) => { P.verts = new ArrayBuffer(0); P.index = new Uint32Array(0); P.nVerts = nv; };

  const mergeMost = Q.has('glcull.merge') ? +Q.get('glcull.merge')! : S.merge;
  let uids = 0;
  function addModel(L: GlPiece) {
    const model = gl.store.models.get(L.model), d = named[L.model];
    if (!L.nClusters || L.user || !model || !L.index.length) return;
    let card = false, own = false;
    for (let k = 0; k < L.nClusters; k++) {
      const m = mats[L.material[k]]; if (!m) continue;
      if (leafCard(m.family, m.param)) card = own = true;
      else if (m.kind.instanced) { own = true; if (m.kind.pad > 0) card = true; }
    }
    const lifted = L.model > 0x7f000000, cls = lifted ? classOf(L.layer) : classOf(L.layer, d ?? {});
    const merges = !!multi && !lifted && !own && !L.shared && cls !== 'grass' && L.index.length <= mergeMost * 3;
    let shape, at: Blk | null = null, merge: Merge | null = null;
    if (merges) {
      shape = prepModel(L, looks);
      const K = new Float32Array(shape.parts.length * 12);
      shape.parts.forEach((p, i) => { K[i * 12 + 4] = p.first; K[i * 12 + 5] = p.count; });
      merge = { V: vertsOf(L.verts), I: shape.index, K, copies: new Set(), crowd: 0 };
    } else {
      const E = encode(L.verts, L.nVerts, L.index, L.clusters, L.nClusters);
      if (!E) return;
      shape = prepModel(L, looks, { round: card, index: E.index });
      if (!shape.index.length) { groups?.release(E.at, E.texels); return; }
      at = store(E, shape.index, L.index.length, 1);
      if (!L.shared) empty(L, E.n);
    }
    if (!shape.index.length) return;
    const A: ModelAt = { at, nv: L.nVerts, ni: shape.index.length, level: null!, model, src: L, from: shape.from, merge, uid: ++uids };
    shape.index = new Uint32Array(0);
    A.level = cull.addModel(L.model, shape, { cls, chain: lifted ? '' : chainOf(d?.name), r: d?.r ?? model.radius, user: A });
    L.user = A;
  }
  function resident(A: ModelAt) {
    if (A.at) return A.at;
    const M = A.merge!, E = encode(A.src.verts, A.nv, M.I, M.K, M.K.length / 12);
    return E && (A.at = store(E, E.index, M.I.length, 1));
  }
  function addPiece(P: GlPiece) {
    for (let k = 0; k < P.nInst; k++) { const m = gl.store.models.get(P.instModel[k]); if (m) for (const L of m.levels) if (!L.user) addModel(L); }
    const at: PieceAt = { held: null!, at: null, rows: P.nInst ? new Float32Array(P.nInst * 16) : null, fresh: P.nInst ? new Uint8Array(P.nInst) : null, moved: null, copies: null };
    let shape = null;
    if (P.nClusters && P.index.length) {
      const E = encode(P.verts, P.nVerts, P.index, P.clusters, P.nClusters);
      if (E) {
        shape = prepStatic(P, looks, { walls: wallsOf(P.layer), index: E.index });
        if (shape.index.length) {
          at.at = store(E, shape.index, P.index.length, P.clusters[8] > 900 ? 2 : 0); shape.index = new Uint32Array(0); empty(P, E.n); }
        else { groups?.release(E.at, E.texels); shape = null; }
      }
    }
    at.held = cull.addPiece(shape, P, P, { cls: classOf(P.layer), base: at.at?.i ?? 0, arena: at.at?.page ?? 0, user: P, opens: shed?.opens.get(P.layer) });
    if (at.at) at.at.owner = at.held;
    held.set(at.held.id, at.held);
    P.user = at;
  }

  const POOL_V = Math.round((S.poolMB * 1e6) / (stride + 10));
  let pooled = 0, fills = 0, allowance = 0, mayEvict = false, evicted = -1;
  let scratch = new ArrayBuffer(1 << 16), scratchV = vertsOf(scratch);
  const copies = new Set<Copy>();
  function unmerge(c: Copy) {
    free(c.b); pooled -= c.b.nv;
    copies.delete(c); c.A.merge!.copies.delete(c); c.P.copies!.delete(c.key);
  }
  function evict(share: number, before = fills) {
    const old = [...copies].filter((c) => c.used < before).sort((a, b) => a.used - b.used);
    let freed = 0;
    for (const c of old) { if (freed > POOL_V * share) break; freed += c.b.nv; unmerge(c); }
    if (freed) for (const M of [cams, shades]) for (const C of M.values()) C.version = -1;
  }
  function copyOf(A: ModelAt, P: PieceAt, i: number): Copy | null {
    const key = i * 1048576 + A.uid, had = P.copies?.get(key);
    if (had) { had.used = fills; return had; }
    if (allowance <= 0 || P.moved?.[i]) return null;
    const M = A.merge!, n = M.I.length;
    if (pooled + A.nv > POOL_V) {
      if (!mayEvict || evicted === fills) return null;
      evicted = fills; evict(0.25);
      if (pooled + A.nv > POOL_V) return null;
    }
    if (scratch.byteLength < A.nv * 32) { scratch = new ArrayBuffer(A.nv * 64); scratchV = vertsOf(scratch); }
    const flip = place(M.V, A.nv, scratchV, 0, P.rows!, i * 16);
    const E = encode(scratch, A.nv, M.I, M.K, M.K.length / 12);
    if (!E) return null;
    let I = E.index;
    if (flip) { I = new Uint32Array(n); for (let k = 0; k < n; k += 3) { I[k] = E.index[k]; I[k + 1] = E.index[k + 2]; I[k + 2] = E.index[k + 1]; } }
    const b = store(E, I, n, 3);
    allowance -= A.nv; pooled += E.n;
    st.uploadKB += (E.n * stride + n * 4) / 1024;
    const c: Copy = { A, P, key, b, used: fills };
    (P.copies ??= new Map()).set(key, c); M.copies.add(c); copies.add(c);
    return c;
  }


  interface Cut { at: number; n: number; own: boolean }
  let carved: { of: GlCarve; c: Carve; cuts: Map<number, Map<number, Cut>> } | null = null;
  const held = new Map<number, Held>();
  const uncarve = (id?: number) => {
    if (!carved) return;
    for (const [k, cuts] of carved.cuts) {
      if (id !== undefined && k !== id) continue;
      const sh = shelves.shelves[(held.get(k)!.user.user as PieceAt).at!.page]!;
      for (const c of cuts.values()) if (c.own) sh.i.release(c.at, c.n);
      carved.cuts.delete(k);
    }
  };
  const got: [number, number] = [0, 0];
  function carveFor(V: GlCarve | null): Carve | null {
    if ((carved?.of ?? null) === V) return carved?.c ?? null;
    uncarve(); carved = null;
    if (!V) return null;
    const cuts = new Map<number, Map<number, Cut>>(), back = new Map<number, Float32Array>();
    const c: Carve = {
      near: V.near, clears: V.clears,
      cut(H, first, count) {
        let mine = cuts.get(H.id);
        if (!mine) cuts.set(H.id, (mine = new Map()));
        const A: Blk = H.user.user.at, o = first - A.i;
        let C = mine.get(o);
        if (!C) {
          let F = back.get(H.id);
          if (!F) back.set(H.id, (F = new Float32Array(decode(A))));
          const I = A.rel, keep: number[] = [];
          for (let i = o; i < o + count; i += 3) {
            const p = I[i] * 8, q = I[i + 1] * 8, w = I[i + 2] * 8;
            if (!V.clears(F[p], F[p + 1], F[p + 2], F[q], F[q + 1], F[q + 2], F[w], F[w + 1], F[w + 2])) keep.push(I[i] + A.v, I[i + 1] + A.v, I[i + 2] + A.v);
          }
          C = { at: first, n: count, own: false };
          if (!keep.length) C.n = 0;
          else if (keep.length < count) {
            const at = shelves.shelves[A.page]!.i.alloc(keep.length);
            if (at >= 0) { upload(pages[A.page]!.ibo, at * 4, Uint32Array.from(keep)); C = { at, n: keep.length, own: true }; }
          }
          mine.set(o, C);
        }
        got[0] = C.at; got[1] = C.n;
        return got;
      },
    };
    carved = { of: V, c, cuts };
    return c;
  }

  const dummy = new THREE.InstancedInterleavedBuffer(new Float32Array(16), 16, 1);
  r._geometries.updateAttribute(dummy, 1);
  function out(page: number, bucket: number, instanced: boolean): Out {
    const key = (page * 4096 + bucket) * 2 + (instanced ? 1 : 0), p = pages[page]!;
    let O = p.outs.get(key);
    if (O) return O;
    const g = instanced ? new THREE.InstancedBufferGeometry() : new THREE.BufferGeometry();
    g.boundingBox = new THREE.Box3(new THREE.Vector3(-1e5, -1e5, -1e5), new THREE.Vector3(1e5, 1e5, 1e5));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    p.vb.attach(g); g.setIndex(p.idx);
    if (instanced) { INSTS.forEach((k, i) => g.setAttribute(k, new THREE.InterleavedBufferAttribute(dummy, 4, i * 4))); (g as THREE.InstancedBufferGeometry).instanceCount = 1; }
    g.setDrawRange(0, 3);
    const mesh = gl.kit.mesh(g, { pass: passOf(bucket), variant: variantOf(bucket), instanced, packed: !!groups });
    mesh.userData.noOcclude = true;
    mesh.visible = false;
    O = { key, mesh, instanced, locs: new Int32Array(4), offs: new Int32Array(4), vao: null };
    p.outs.set(key, O); byMesh.set(mesh, O);
    return O;
  }

  const cams = new Map<object, Cam>(), shades = new Map<object, Cam>();
  let current: Cam | null = null, main: Cam | null = null, drawing: Any = null;
  const camOf = (c: object, isMain: boolean, shadow: boolean) => {
    const M = shadow ? shades : cams;
    let C = M.get(c);
    if (!C) {
      if (M.size > 12) for (const [k, o] of M) if (o !== main && gl.frame.n - o.frame > 300) { if (o.buf) G.deleteBuffer(o.buf); M.delete(k); }
      M.set(c, (C = { again: false, camera: c, sight: new Sight(isMain), cmds: new Map(), buf: null, cap: 0, rows: new Float32Array(16 * 1024), draws: 0, tris: 0, version: -1, frame: 0 }));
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

  const made: Blk[] = [];
  function fill(C: Cam, L: Lists) {
    C.again = false;
    for (const c of C.cmds.values()) { c.n = 0; c.total = 0; }
    for (let b = 0; b < L.ranges.length; b++) {
      const R = L.ranges[b];
      if (!R || !R.n) continue;
      let at = -1, c: Cmd | null = null;
      for (let i = 0; i < R.n; i++) {
        if (R.arena[i] !== at) { at = R.arena[i]; c = cmdOf(C, out(at, b, false), R.n - i); }
        c!.starts[c!.n] = R.first[i] * 4; c!.counts[c!.n++] = R.count[i]; c!.total += R.count[i];
      }
    }
    let rows = 0;
    for (const B of L.batches) rows += B.n;
    if (rows * 16 > C.rows.length) C.rows = new Float32Array(Math.ceil(rows * 1.5) * 16);
    let w = 0;
    fills++;

    mayEvict = C.sight.main;
    allowance = !C.draws ? POOL_V : 60000;
    for (const B of L.batches) {
      const A: ModelAt = B.level.user, pass = passOf(B.bucket);
      const M = A.merge;
      if (M && C.sight.main && B.n * M.I.length > mergeMost * 12) M.crowd = fills + 600;
      if (M && fills >= M.crowd) {
        let done = true;
        for (let k = 0; k < B.n && done; k++) {
          const id = B.ids[k], H = cull.owner[id]!, P: GlPiece = H.user, Q: PieceAt = P.user, i = id - H.at;
          if (!Q.fresh![i]) { gl.kit.putInstance(Q.rows!, i, P, i, A.model); Q.fresh![i] = 1; }
          const c = copyOf(A, Q, i);
          if (c) made[k] = c.b; else done = false;
        }
        if (done) {
          let at = -1, c: Cmd | null = null;
          for (let k = 0; k < B.n; k++) {
            if (made[k].page !== at) { at = made[k].page; c = cmdOf(C, out(at, B.bucket, false), B.n - k); }
            const f = (made[k].i + B.first) * 4, j = c!.n - 1;
            if (j >= 0 && c!.starts[j] + c!.counts[j] * 4 === f) c!.counts[j] += B.count;
            else { c!.starts[c!.n] = f; c!.counts[c!.n++] = B.count; }
            c!.total += B.count;
          }
          continue;
        }
        if (allowance <= 0) C.again = true;
      }
      const mirrored = B.mirrored && (pass === PASS.opaque || pass === PASS.blend), R = resident(A);
      if (!R) continue;
      const c = cmdOf(C, out(R.page, B.bucket, true), 1);
      c.starts[c.n] = (R.i + B.first) * 4; c.counts[c.n] = B.count; c.inst[c.n] = mirrored ? -B.n : B.n; c.at[c.n] = w * 64; c.total += B.count * B.n; c.n++;
      const dst = C.rows;
      for (let k = 0; k < B.n; k++) {
        const id = B.ids[k], H = cull.owner[id]!, P: GlPiece = H.user, Q: PieceAt = P.user, i = id - H.at, src = Q.rows!;
        if (!Q.fresh![i]) { gl.kit.putInstance(src, i, P, i, A.model); Q.fresh![i] = 1; }
        for (let j = 0, a = i * 16, b = w++ * 16; j < 16; j++) dst[b + j] = src[a + j];
      }
    }
    rows = w;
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
      const cw = !!be.state.currentFlipSided;
      let turned = false;
      for (let i = 0; i < c.n; i++) {
        const at = c.at[i], k0 = c.inst[i];
        for (let k = 0; k < 4; k++) if (O.locs[k] >= 0) G.vertexAttribPointer(O.locs[k], 4, G.FLOAT, false, 64, at + O.offs[k]);
        if ((k0 < 0) !== turned) { turned = !turned; G.frontFace(cw !== turned ? G.CW : G.CCW); }
        G.drawElementsInstanced(mode, c.counts[i], G.UNSIGNED_INT, c.starts[i], k0 < 0 ? -k0 : k0);
      }
      if (turned) G.frontFace(cw ? G.CW : G.CCW);
      G.bindBuffer(G.ARRAY_BUFFER, null);
      st.calls += c.n;
    }
    r.info.update(object, c.total, 1);
  };
  be.draw = hookDraw; be._draw = hookInner;

  const M4 = new THREE.Matrix4(), eyeAt = [0, 0, 0];
  const cv: CullView = { kind: 'main', planes: [], eye: [], viewProj: null, cam: eyeAt, lod: 1, minK: 0, minRadius: 0, far: 0 };
  let shadowFrame = -1;
  let ownMap = false, counted = false, seen = -1, asked = 0, held0 = 0, tended = 0, mark = 0;
  function tend() {
    const now = performance.now();
    if (now - tended < 1000) return;
    tended = now;
    if (++ticks % 10 === 0) { evict(1, mark); mark = fills; }
    shelves.plan();
  }
  let ticks = 0;
  const stale = () => { for (const M of [cams, shades]) for (const C of M.values()) C.version = -1; };

  function prepare(v: GlView) {
    const t = performance.now(), cam = v.camera as Any, shadow = v.kind === 'shadow', isMain = v.kind === 'main';
    if (shadowFrame !== gl.frame.n) { shadowFrame = gl.frame.n; st.shadowTris = 0; st.shadowMs = 0; }
    const C = camOf(cam, isMain, shadow);
    C.frame = gl.frame.n;
    let lod = v.lod;
    if (isMain) {

      if (seen !== gl.frame.n) { seen = gl.frame.n; held0 = asked; asked = lod; tend(); }
      else if (lod > asked) asked = lod;
      lod = Math.max(lod, asked, held0);
      if (shelves.draining && shelves.step(40000)) stale();
    }
    const e = cam.matrixWorld.elements;
    eyeAt[0] = e[12]; eyeAt[1] = e[13]; eyeAt[2] = e[14];
    cv.kind = v.kind; cv.planes = v.planes; cv.eye = v.eye;
    cv.viewProj = !shadow && cam.isPerspectiveCamera ? M4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).elements : null;
    cv.lod = lod / base; cv.minK = v.minK; cv.minRadius = v.minRadius; cv.far = v.far;
    cv.carve = shadow ? null : carveFor(v.carve ?? null);
    if (cv.viewProj && (gl.ctx.services as Any).interiors?.inside) cv.viewProj = null;
    if (shadow) {
      const own = !!ownMap;
      if (!own || cv.lod === 1) cv.lod *= S.shadow.lod;
      if (!own || !v.minRadius) cv.minRadius = Math.max(v.minRadius, S.shadow.min);
      else if (cam.isOrthographicCamera) cv.minRadius = Math.max(v.minRadius, S.shadow.min + Math.max(0, cam.right - 60) * 0.008);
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
    if (C.again || C.version !== C.sight.lists.version) { fill(C, C.sight.lists); C.version = C.sight.lists.version; }
    groups?.flush();
    current = C;
    for (const p of pages) if (p) for (const O of p.outs.values()) O.mesh.visible = (C.cmds.get(O.key)?.n ?? 0) > 0;
    const ms = performance.now() - t;
    if (isMain) { main = C; st.cullMs = ms; }
    else if (shadow) {
      if (!(ownMap && counted)) { st.shadowTris += C.tris; counted = ownMap; }
      st.shadowMs += ms;
    }
  }

  gl.shared.glcull = {
    culler: cull, settings: S,  
    compact: (force = false) => { const n = shelves.plan(force) ? shelves.step(Infinity) : 0; if (n) stale(); return n; },
    join() {
      const casters = gl.casters;
      if (casters) gl.casters = (c, draw, o) => { ownMap = true; counted = false; try { casters(c, draw, o); } finally { ownMap = false; } };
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
        if (A.merge) for (const c of [...A.merge.copies]) unmerge(c);
        if (A.at) free(A.at);
      } else {
        const A: PieceAt | null = p.user; if (!A) return;
        uncarve(A.held.id); held.delete(A.held.id);
        if (A.copies) for (const c of [...A.copies.values()]) unmerge(c);
        cull.dropPiece(A.held);
        if (A.at) free(A.at);
      }
      p.user = null;
    },
    changed(p, what, from, n) {
      const A: PieceAt | null = p.user; if (!A) return;
      if (what === 'clusters') cull.hideClusters(A.held, from, n); else {
        for (let i = from; i < from + n; i++) {
          if (!A.fresh![i]) continue;
          for (let k = 0; k < 12; k++) if (A.rows![i * 16 + k] !== p.inst[i * 16 + k]) { (A.moved ??= new Uint8Array(p.nInst))[i] = 1; break; }
        }
        if (A.moved && A.copies) for (const c of [...A.copies.values()]) if (A.moved[Math.floor(c.key / 1048576)]) unmerge(c);
        A.fresh?.fill(0, from, from + n); cull.moveInstances(A.held, from, n);
      }
    },
    restore(p) {
      const H: Blk = p.user.at, I = H.rel, K = p.clusters, index = new Uint32Array(H.len);
      const put = (c: number, f: number) => { const o = c * 12; for (let i = K[o + 4], e = i + K[o + 5]; i < e; i++) index[i] = I[f++]; return f; };
      if (p.model >= 0) (p.user as ModelAt).from.forEach((f, c) => { if (f >= 0) put(c, f); });
      else {
        const st = (p.user as PieceAt).held.st!;
        for (let u = 0; u < st.n; u++) { let f = st.ui[u * UI]; for (let m = st.start[u]; m < st.start[u + 1]; m++) f = put(st.members[m], f); }
      }
      return { verts: decode(H), index };
    },
    prepare,
    stats() {
      const L = main?.sight.lists, fresh = shadowFrame === gl.frame.n;
      return { draws: main?.draws ?? 0, tris: Math.round(main?.tris ?? 0), shadowTris: fresh ? Math.round(st.shadowTris) : 0,
        geoMB: Math.round((bytes() + (groups?.bytes ?? 0)) / 1e6), usedMB: Math.round((shelves.usedV * stride + shelves.usedI * 4) / 1e6), cpuMB: Math.round(cpu / 1e6), pages: shelves.live.length, freed: shelves.closed, movedMB: Math.round((shelves.moved * stride) / 1e6), packed: !!groups,
        cullMs: +st.cullMs.toFixed(3), shadowMs: fresh ? +st.shadowMs.toFixed(3) : 0, prepMs: Math.round(st.prepMs), uploadKB: Math.round(st.uploadKB), calls: st.calls,
        units: L?.units ?? 0, hidden: L?.hidden ?? 0, occluders: cull.depth.drawn, stretch: +cull.stretch.toFixed(3), closeness: +cull.closeness.toFixed(2), merged: copies.size, mergedMB: Math.round((pooled * (stride + 10)) / 1e6), selects: cull.selects, relevels: cull.relevels,
        meshes: pages.reduce((a, p) => a + (p?.outs.size ?? 0), 0), multiDraw: !!multi, shedCells: shed?.cells ?? 0, culler: 'glcull' };
    },
    dispose() {
      if (be.draw === hookDraw) be.draw = draw;
      if (be._draw === hookInner) be._draw = inner;
      pages.forEach((_, id) => dropPage(id));
      r._geometries.attributes.delete(dummy);
      for (const C of [...cams.values(), ...shades.values()]) if (C.buf) G.deleteBuffer(C.buf);
      cams.clear(); shades.clear();
    },
  };
}
