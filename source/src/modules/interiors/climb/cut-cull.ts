

import * as THREE from 'three/webgpu';
import type { Ctx } from '../../../core/types.ts';

type Any = any;
type List = Uint16Array | Uint32Array;
type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
type Mat = THREE.MeshPhysicalNodeMaterial & { isMeshStandardMaterial?: boolean };

const LEAST = 1000, SMALL = 3;
const CELL = 4, BLOCK = 3;
const LIGHT = 150;
const PAD = 0.2;
const GAIN = 0.1;
const SURPLUS = 0.15;
const BUDGET = 1.5;
const RESTLESS = 8;

interface Walls {
  active: boolean; room?: unknown; revision: number; hidesBox(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): boolean;
  last?: THREE.Matrix4;
  culledElsewhere?: () => boolean;
}

function wallsIn(O: Walls | undefined, vp: THREE.Matrix4) {
  if (!O || !O.active || !O.room || typeof O.hidesBox !== 'function') return null;
  if ((globalThis as Any).__door?.view || (typeof O.culledElsewhere === 'function' && !O.culledElsewhere())) return null;
  return O.last?.isMatrix4 && !O.last.equals(vp) ? null : O;
}

type Obj = THREE.Mesh & { _cells?: Cut };
const proto = THREE.Object3D.prototype;
const stamp = (o: THREE.Object3D) => { const e = o.matrixWorld.elements; return e[12] + e[13] * 3 + e[14] * 7 + e[0] * 11 + e[2] * 13 + e[5] * 17; };
const versionOf = (a: Attr) => ((a as THREE.InterleavedBufferAttribute).data ?? (a as THREE.BufferAttribute)).version;
const listIn = (ix: THREE.BufferAttribute | null): List | null => { const a = ix?.array; return a instanceof Uint16Array || a instanceof Uint32Array ? a : null; };

function grow(B: Float32Array, o: number, x: number, y: number, z: number) {
  if (x < B[o]) B[o] = x; if (y < B[o + 1]) B[o + 1] = y; if (z < B[o + 2]) B[o + 2] = z;
  if (x > B[o + 3]) B[o + 3] = x; if (y > B[o + 4]) B[o + 4] = y; if (z > B[o + 5]) B[o + 5] = z;
}
const empty = (n: number) => { const B = new Float32Array(n * 6); for (let o = 0; o < B.length; o += 6) B.set([Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], o); return B; };

class Spots {
  readonly x = new Float64Array(3);
  private a: Attr; private e: ArrayLike<number>; private raw: Float32Array | null; private step: number; private off: number;
  constructor(a: Attr, e: ArrayLike<number>) {
    const il = (a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute ? (a as THREE.InterleavedBufferAttribute) : null;
    this.a = a; this.e = e;
    this.raw = a.array instanceof Float32Array && !a.normalized ? a.array : null;
    this.step = il ? il.data.stride : a.itemSize; this.off = il ? il.offset : 0;
  }
  at(v: number) {
    const R = this.raw, e = this.e, o = v * this.step + this.off, S = this.x;
    const x = R ? R[o] : this.a.getX(v), y = R ? R[o + 1] : this.a.getY(v), z = R ? R[o + 2] : this.a.getZ(v);
    S[0] = e[0] * x + e[4] * y + e[8] * z + e[12]; S[1] = e[1] * x + e[5] * y + e[9] * z + e[13]; S[2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    return S;
  }
}

class Cells {
  readonly home: Uint16Array;
  readonly box: Float32Array; readonly start: Uint32Array; readonly blocks: Float32Array; readonly block: Uint16Array;
  readonly spots: Spots; readonly version: number;

  private constructor(home: Uint16Array, box: Float32Array, start: Uint32Array, spots: Spots, version: number) {
    this.home = home; this.box = box; this.start = start; this.spots = spots; this.version = version;
    this.blocks = empty(start.length - 1); this.block = new Uint16Array(box.length / 6);
    for (let k = 0; k + 1 < start.length; k++) for (let u = start[k]; u < start[k + 1]; u++) { this.block[u] = k; this.widen(u); }
  }

  static of(a: Attr, e: ArrayLike<number>, I: List, n: number): Cells | null {
    const V = a.count, spots = new Spots(a, e), W = new Float32Array(V * 3), cell = new Int32Array(V);
    const ids = new Map<number, number>(), keys: number[] = [];
    let last = NaN, id = 0;
    for (let v = 0; v < V; v++) {
      const S = spots.at(v);
      W[v * 3] = S[0]; W[v * 3 + 1] = S[1]; W[v * 3 + 2] = S[2];
      const k = ((Math.floor(S[0] / CELL) + 4096) * 8192 + Math.floor(S[2] / CELL) + 4096) * 8192 + Math.floor(S[1] / CELL) + 4096;
      if (k !== last) { last = k; const had = ids.get(k); if (had === undefined) { ids.set(k, (id = keys.length)); keys.push(k); } else id = had; }
      cell[v] = id;
    }
    if (keys.length < 2 || keys.length > 65535) return null;
    const weight = new Uint32Array(keys.length);
    for (let i = 0; i + 2 < n; i += 3) { if (I[i] >= V) return null; weight[cell[I[i]]]++; }
    const by = new Map<number, number[]>();
    keys.forEach((k, c) => {
      const y = k % 8192, z = Math.floor(k / 8192) % 8192, x = Math.floor(k / 67108864);
      const b = (Math.floor(x / BLOCK) * 4096 + Math.floor(z / BLOCK)) * 4096 + Math.floor(y / BLOCK);
      const l = by.get(b); if (l) l.push(c); else by.set(b, [c]);
    });
    const unit = new Uint16Array(keys.length), start = new Uint32Array(by.size + 1);
    let u = 0, k = 0;
    for (const l of by.values()) {
      let light = -1;
      for (const c of l) unit[c] = weight[c] >= LIGHT ? u++ : light < 0 ? (light = u++) : light;
      start[++k] = u;
    }
    if (u < 2) return null;
    const home = new Uint16Array(V), box = empty(u);
    for (let v = 0; v < V; v++) grow(box, (home[v] = unit[cell[v]]) * 6, W[v * 3], W[v * 3 + 1], W[v * 3 + 2]);
    return new Cells(home, box, start, spots, versionOf(a));
  }

  reach(u: number, v: number) { const S = this.spots.at(v); grow(this.box, u * 6, S[0], S[1], S[2]); this.widen(u); }
  private widen(u: number) {
    const B = this.box, o = u * 6, q = this.block[u] * 6;
    grow(this.blocks, q, B[o], B[o + 1], B[o + 2]); grow(this.blocks, q, B[o + 3], B[o + 4], B[o + 5]);
  }
}

class Runs {
  src: THREE.BufferAttribute | null = null; version = -1; n = 0;
  end = new Uint32Array(64); unit = new Uint16Array(64); runs = 0;
  readonly len: Uint32Array;
  constructor(units: number) { this.len = new Uint32Array(units); }

  holds(ix: THREE.BufferAttribute, n: number) { return this.src === ix && this.version === ix.version && this.n === n; }

  read(C: Cells, ix: THREE.BufferAttribute, I: List, n: number) {
    const H = C.home, V = H.length, L = this.len;
    L.fill(0); this.src = null;
    let r = 0, cur = -1, from = 0;
    for (let i = 0; i < n; i += 3) {
      const a = I[i], b = I[i + 1], c = I[i + 2];
      if (a >= V || b >= V || c >= V) return false;
      const u = H[a];
      if (H[b] !== u) C.reach(u, b);
      if (H[c] !== u) C.reach(u, c);
      if (u === cur) continue;
      if (cur >= 0) { this.end[r] = i; this.unit[r++] = cur; L[cur] += i - from; }
      if (r === this.end.length) {
        const e = new Uint32Array(r * 2), w = new Uint16Array(r * 2);
        e.set(this.end); w.set(this.unit); this.end = e; this.unit = w;
      }
      cur = u; from = i;
    }
    if (cur >= 0) { this.end[r] = n; this.unit[r++] = cur; L[cur] += n - from; }
    this.runs = r; this.src = ix; this.version = ix.version; this.n = n;
    return true;
  }
}

class Cut {
  readonly o: Obj; readonly pos: Attr; readonly when: () => boolean; readonly own: THREE.BufferAttribute;
  at = NaN; cells: Cells | null = null; dead = false;
  mine: Runs | null = null; other: Runs | null = null; now: Runs | null = null;
  want = new Uint8Array(0); have = new Uint8Array(0);
  list: THREE.BufferAttribute | null = null;
  count = -1; stale = true; rev = -1; shown = true; armed = -1;
  churn = 0; readAt = -9;
  mat: unknown = null; fits = false;
  g: THREE.BufferGeometry | null = null; was: THREE.BufferGeometry | null = null; held: THREE.BufferAttribute | null = null; range = 0;

  constructor(o: Obj, when: () => boolean) { this.o = o; this.when = when; this.pos = o.geometry.attributes.position; this.own = o.geometry.index!; }

  split(I: List, n: number) {
    this.o.updateWorldMatrix(true, false);
    this.at = stamp(this.o);
    const C = (this.cells = Cells.of(this.pos, Float64Array.from(this.o.matrixWorld.elements), I, n));
    if (!C) { this.dead = true; return; }
    const u = C.box.length / 6;
    this.want = new Uint8Array(u); this.have = new Uint8Array(u);
    this.mine = new Runs(u); this.other = null; this.now = null;
  }

  write(m: number) {
    const R = this.now!, W = this.want, I = R.src!.array as List;
    this.have.set(W); this.stale = false; this.count = m;
    if (!this.list || this.list.count < m) {
      this.list?.dispose();
      const size = Math.min(Math.max(R.n, m), Math.ceil((m * 1.4) / 3) * 3);
      this.list = new THREE.BufferAttribute(this.pos.count < 65535 ? new Uint16Array(size) : new Uint32Array(size), 1);
    }
    const out = this.list.array as List, E = R.end, U = R.unit;
    let at = 0, from = 0;
    for (let r = 0; r < R.runs; r++) {
      if (!W[U[r]]) { from = E[r]; continue; }
      while (r + 1 < R.runs && W[U[r + 1]]) r++;
      const to = E[r];
      if (to - from > 96) { out.set(I.subarray(from, to), at); at += to - from; } else for (let i = from; i < to; i++) out[at++] = I[i];
      from = to;
    }
    this.list.clearUpdateRanges(); this.list.addUpdateRange(0, m); this.list.needsUpdate = true;
  }

  restore() {
    if (!this.was) return;
    this.was.index = this.held; this.was.drawRange.count = this.range;
    this.was = this.held = null;
  }

  free() {
    const o = this.o;
    this.restore();
    if (o._cells !== this) return;
    o._cells = undefined;
    if (o.onBeforeRender === (before as Any)) o.onBeforeRender = proto.onBeforeRender;
    if (o.onAfterRender === (after as Any)) o.onAfterRender = proto.onAfterRender;
    this.list?.dispose(); this.list = null; this.cells = null; this.mine = this.other = this.now = null;
  }
}

let live: CellCulling | null = null;
function before(this: THREE.Object3D, _r: unknown, _s: THREE.Scene, cam: THREE.Camera, g: THREE.BufferGeometry) {
  const c = (this as Obj)._cells;
  if (!c || !live || c.armed !== live.frame || cam !== live.cam || c.count < 0 || g !== c.g || c.was) return;
  const R = c.now!, ix = g.index;
  if (!ix || !R.holds(ix, Math.min(g.drawRange.count, ix.count)) || g.drawRange.start !== 0) return;
  c.was = g; c.held = ix; c.range = g.drawRange.count; live.swapped = c;
  g.index = c.list; g.drawRange.count = c.count;
}
function after(this: THREE.Object3D) { (this as Obj)._cells?.restore(); }

const F = new THREE.Frustum(), VP = new THREE.Matrix4();

export class CellCulling {
  enabled = true;
  budget = BUDGET;
  readonly stats = { frames: 0, dropped: 0, saved: 0, ms: 0 };
  readonly cam: THREE.Camera;
  frame = 0;
  swapped: Cut | null = null;
  private held = 0; private until = 0; private worked = false;
  private planes = new Float64Array(16); private last = new THREE.Matrix4();
  private rev = 0; private walls: Walls | null = null; private seen = -1;

  constructor(ctx: Ctx, pipe: Any) {
    this.cam = ctx.camera;
    const project = pipe.project, self = this, scene = ctx.scene, r = ctx.renderer as Any;
    pipe.project = function (o: THREE.Object3D, cam: THREE.Camera, order: number, list: Any, clip: Any) {
      const out = project.call(this, o, cam, order, list, clip);
      if (o !== scene || cam !== self.cam || !self.held) return out;
      self.frame++;
      if (self.swapped) { self.swapped.restore(); self.swapped = null; }
      if (clip?.shadowPass || !self.enabled || !list?.opaque?.length || r._precompilationState || r._renderObjectFunction || scene.overrideMaterial) return out;
      if (r._createObjectPipeline && r._handleObjectFunction === r._createObjectPipeline) return out;
      const t = performance.now();
      self.sift(list.opaque, pipe.occlusion, t);
      self.stats.ms += performance.now() - t;
      return out;
    };
  }

  add(o: Obj, when: () => boolean = () => true): (() => void) | null {
    if (o._cells || !splittable(o)) return null;
    const c = (o._cells = new Cut(o, when));
    this.held++; live = this;
    return () => { if (o._cells === c) { c.free(); this.held--; } };
  }

  private sift(L: Any[], O: Walls | undefined, t: number) {
    const cam = this.cam;
    let any = false;
    for (let i = 0; i < L.length && !any; i++) any = (L[i].object as Obj)._cells !== undefined;
    if (!any) return;
    this.stats.frames++; this.stats.saved = 0;
    this.until = t + this.budget; this.worked = false;
    VP.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    const walls = wallsIn(O, VP);
    if (!VP.equals(this.last)) {
      this.last.copy(VP); this.rev++;
      F.setFromProjectionMatrix(VP, cam.coordinateSystem, (cam as Any).reversedDepth);
      for (let i = 0; i < 4; i++) { const p = F.planes[i], Q = this.planes; Q[i * 4] = p.normal.x; Q[i * 4 + 1] = p.normal.y; Q[i * 4 + 2] = p.normal.z; Q[i * 4 + 3] = p.constant; }
    }
    if (walls !== this.walls || (walls && walls.revision !== this.seen)) { this.walls = walls; this.seen = walls?.revision ?? -1; this.rev++; }
    let w = 0;
    for (let i = 0; i < L.length; i++) {
      const it = L[i], c = (it.object as Obj)._cells;
      if (c !== undefined && !this.judge(c, it.geometry, it.material)) { this.stats.dropped++; continue; }
      L[w++] = it;
    }
    L.length = w;
  }

  private off(B: Float32Array, o: number) {
    const Q = this.planes;
    for (let i = 0; i < 16; i += 4) {
      const x = Q[i], y = Q[i + 1], z = Q[i + 2];
      if (x * (x > 0 ? B[o + 3] + PAD : B[o] - PAD) + y * (y > 0 ? B[o + 4] + PAD : B[o + 1] - PAD) + z * (z > 0 ? B[o + 5] + PAD : B[o + 2] - PAD) + Q[i + 3] < 0) return true;
    }
    return false;
  }

  private seenIn(B: Float32Array, o: number) {
    const O = this.walls;
    return !this.off(B, o) && !(O !== null && O.hidesBox(B[o] - PAD, B[o + 1] - PAD, B[o + 2] - PAD, B[o + 3] + PAD, B[o + 4] + PAD, B[o + 5] + PAD));
  }

  private follow(c: Cut, ix: THREE.BufferAttribute, n: number) {
    if (c.now?.holds(ix, n) && c.cells!.version === versionOf(c.pos)) return true;
    if (c.churn >= RESTLESS || (this.worked && performance.now() > this.until)) return false;
    const I = listIn(ix);
    if (!I || !c.pos.array?.length) return false;
    if (c.cells && c.cells.version !== versionOf(c.pos)) c.cells = null;
    if (!c.cells) {
      this.worked = true;
      c.split(I, n);
      if (!c.cells) return false;
    }
    const C = c.cells!, R = ix === c.own ? c.mine! : (c.other ??= new Runs(c.want.length));
    if (!R.holds(ix, n)) {
      this.worked = true;
      if (R.src) { c.churn = this.frame - c.readAt <= 2 ? c.churn + 1 : 0; c.readAt = this.frame; }
      if (!R.read(C, ix, I, n)) { c.dead = true; return false; }
    }
    c.now = R; c.stale = true; c.rev = -1;
    return true;
  }

  private judge(c: Cut, g: THREE.BufferGeometry, m: unknown) {
    if (c.dead || !c.when() || g.attributes.position !== c.pos || g.drawRange.start !== 0) return true;
    const o = c.o;
    if (o.onBeforeRender !== (before as Any)) {
      if (o.onBeforeRender !== proto.onBeforeRender || o.onAfterRender !== proto.onAfterRender) return true;
      o.onBeforeRender = before as Any; o.onAfterRender = after as Any;
    }
    if (m !== c.mat) { c.mat = m; c.fits = plain(m as Mat); }
    const ix = g.index;
    if (!c.fits || !ix) return true;
    const n = Math.min(g.drawRange.count, ix.count);
    if (n < LEAST * 3 || n % 3 || !this.follow(c, ix, n)) return true;
    if (c.rev !== this.rev) {
      if (stamp(c.o) !== c.at || c.o.userData.noOcclude) return true;
      c.rev = this.rev; c.shown = this.choose(c);
    }
    if (!c.shown) return false;
    if (c.count >= 0) { c.armed = this.frame; c.g = g; this.stats.saved += (n - c.count) / 3; }
    return true;
  }

  private choose(c: Cut) {
    const { box: B, start: S, blocks } = c.cells!, W = c.want, H = c.have, L = c.now!.len, all = c.now!.n;
    let m = 0, extra = 0, covered = c.count >= 0 && !c.stale;
    for (let k = 0; k + 1 < S.length; k++) {
      const from = S[k], to = S[k + 1], on = to - from === 1 || this.seenIn(blocks, k * 6);
      for (let i = from; i < to; i++) {
        const v = on && L[i] > 0 && this.seenIn(B, i * 6) ? 1 : 0;
        W[i] = v;
        if (v) { m += L[i]; if (!H[i]) covered = false; } else if (H[i]) extra += L[i];
      }
    }
    if (!m) return false;
    if (m > all * (1 - GAIN)) { c.count = -1; return true; }
    if (!covered || extra > m * SURPLUS) c.write(m);
    return true;
  }
}

const hosts = new WeakMap<object, CellCulling>();
function hostOf(ctx: Ctx): CellCulling | null {
  const pipe = (ctx.renderer as Any)?.drawingPipeline;
  if (!pipe || typeof pipe.project !== 'function' || !ctx.camera || !ctx.scene) return null;
  let h = hosts.get(pipe);
  if (!h) { hosts.set(pipe, (h = new CellCulling(ctx, pipe))); Object.defineProperty(pipe, 'cellCulling', { value: h, configurable: true }); }
  return h;
}

function plain(m: Mat) {
  if (!m || Array.isArray(m) || !(m.isMeshStandardMaterial || m.isMeshStandardNodeMaterial)) return false;
  if (m.transparent || m.opacity < 1 || m.transmission > 0 || !m.depthWrite || !m.depthTest || m.blending !== THREE.NormalBlending || m.wireframe) return false;
  if (m.positionNode || m.vertexNode || m.depthNode || Object.hasOwn(m, 'setupPosition') || m.displacementMap || m.transmissionNode || m.backdropNode || m.fragmentNode) return false;
  return !m.userData.flame && !m.userData.noOcclude;
}

function splittable(o: THREE.Mesh) {
  const g = o.geometry as THREE.InstancedBufferGeometry, x = o as THREE.InstancedMesh & THREE.SkinnedMesh & THREE.BatchedMesh;
  if (!g || x.isInstancedMesh || x.isSkinnedMesh || x.isBatchedMesh || g.isInstancedBufferGeometry || !o.parent || o.count !== 1 || (o as Any).boundingSphere !== undefined) return false;
  if (!plain(o.material as Mat) || o.userData.noOcclude || !o.frustumCulled) return false;
  if (o.onBeforeRender !== proto.onBeforeRender || o.onAfterRender !== proto.onAfterRender || o.onAfterShadow !== proto.onAfterShadow || o.onBeforeShadow !== proto.onBeforeShadow) return false;
  const P = g.attributes.position;
  if (!listIn(g.index) || g.index!.count < LEAST * 3 || g.morphAttributes.position || !P?.array?.length || g.drawRange.start !== 0 || g.drawRange.count < g.index!.count || (g as Any).indirect) return false;
  for (const k in g.attributes) {
    const a = g.attributes[k] as THREE.InstancedBufferAttribute & { data?: THREE.InstancedInterleavedBuffer };
    if (a.isInstancedBufferAttribute || a.data?.isInstancedInterleavedBuffer) return false;
  }
  if (!g.boundingBox) g.computeBoundingBox();
  if (!g.boundingSphere) g.computeBoundingSphere();
  if (g.boundingBox!.min.distanceTo(g.boundingBox!.max) / 2 < g.boundingSphere!.radius - 0.05) return false;
  return g.boundingSphere!.radius * o.matrixWorld.getMaxScaleOnAxis() > SMALL;
}

export function cullCells(ctx: Ctx, meshes: readonly THREE.Mesh[], made: { dispose(): void }[], when?: () => boolean) {
  const host = hostOf(ctx);
  if (!host) return;
  const users = new Map<THREE.BufferGeometry, number>(), ends: (() => void)[] = [];
  for (const o of meshes) users.set(o.geometry, (users.get(o.geometry) ?? 0) + 1);
  for (const o of meshes) {
    if (users.get(o.geometry) !== 1) continue;
    const end = host.add(o, when);
    if (end) ends.push(end);
  }
  if (ends.length) made.push({ dispose: () => { for (const end of ends.splice(0)) end(); } });
}
