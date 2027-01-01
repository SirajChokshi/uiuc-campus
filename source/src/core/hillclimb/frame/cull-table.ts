import * as THREE from 'three/webgpu';
import { idle, type Batch } from '../../batches.ts';
import { Culler } from '../../culling.ts';
import { DRAWN, FOREIGN, GROUPED, Limb } from '../../limbs.ts';
import { partsOf } from '../../ranges.ts';
import { MESH, type FlatScene } from '../../visibility-scene.ts';


const CHUNK = /^(buildings|signage):-?\d+_-?\d+$/;
const SIGNS = new Set(['signage-solid', 'signage-windows', 'signage-signs', 'signage-glow', 'signage-signs-near']);
function familyOf(name: string) {
  if (name === 'heroes' || name === 'landmarks' || name === 'dressing') return name;
  if (name === 'buildings.far') return 'buildings';
  return CHUNK.exec(name)?.[1] ?? '';
}
const plainBefore = THREE.Object3D.prototype.onBeforeRender;
const pushed = (o: THREE.Object3D) => o.name === 'shadow' && o.onBeforeRender !== plainBefore;
const AUDIT = 8;

type Clip = Parameters<Culler['project']>[4];
type Memo = { rev: number; special: boolean };
type Node = THREE.Object3D & {
  isInstancedMesh?: boolean; count?: number; _memo?: Memo; _wall?: number; _cull?: Rec; _batch?: unknown;
  geometry: THREE.InstancedBufferGeometry; material: THREE.Material | THREE.Material[]; boundingSphere?: THREE.Sphere | null;
};
interface Inner {
  eye: THREE.Vector3; planes: Float64Array; flat: FlatScene; limbs: { sync(): readonly Limb[] } | undefined;
  replay(camera: THREE.Camera, list: unknown, clip: Clip, from?: number, n?: number): void;
  tend(l: Limb, camera: THREE.Camera, order: number, list: unknown, clip: Clip): void;
  walk(o: THREE.Object3D, camera: THREE.Camera, order: number, list: unknown, clip: Clip): void;
  emit(o: THREE.Object3D, order: number, list: unknown, clip: Clip): void;
  push(o: THREE.Object3D, order: number, list: unknown, clip: Clip): void;
}

const PACKED = 0, COPIES = 1, MANY = 2, LIVE = 3, HOLDER = 4;
const OTHER_WAY = 1, WALLED = 2, BOXED = 4;
const STRETCH = 2;

const box = new THREE.Box3(), asked = new Float64Array(6), NONE: readonly Limb[] = [];

class Rec {
  table: Table;
  o: Node;
  l: Limb;
  layers: THREE.Layers;
  up: Rec | null = null;
  unit: Rec | null = null;
  kind = HOLDER;
  slot = -1;
  order = 0;
  g: THREE.InstancedBufferGeometry | null = null;
  pass = 0;
  open = true;
  gen = 0;
  base = 0;
  all: Rec[] | null = null;
  seq: number[] | null = null;
  dirty = true;
  held = false;
  family = '';
  from = -1; to = -1;
  constructor(t: Table, l: Limb) { this.table = t; this.o = l.o as Node; this.l = l; this.layers = l.layers; }
}

let links = 0, hooked = false;
function relinked(o: THREE.Object3D) {
  let below: THREE.Object3D | null = null;
  for (let n: THREE.Object3D | null = o; n !== null; below = n, n = n.parent) {
    const r = (n as Node)._cull;
    if (r === undefined || !r.held) continue;
    const u = (below as Node | null)?._cull;
    if (u) u.dirty = true;
    links++;
    return;
  }
}
function hook() {
  if (hooked) return;
  hooked = true;
  const P = THREE.Object3D.prototype as unknown as Record<string, (...a: THREE.Object3D[]) => THREE.Object3D>;
  for (const k of ['add', 'remove', 'attach']) {
    const was = P[k];
    P[k] = function (this: THREE.Object3D, a: THREE.Object3D) {
      const r = arguments.length === 1 ? was.call(this, a) : was.apply(this, arguments as unknown as THREE.Object3D[]);
      relinked(this);
      return r;
    };
  }
}

const bigger = <T extends Float64Array | Uint8Array>(a: T, n: number): T => { const b = new (a.constructor as new (n: number) => T)(n); b.set(a); return b; };

class Table {
  recs: (Rec | null)[] = [];
  memos: (Memo | null)[] = [];
  revs = new Float64Array(1024);
  state = new Uint8Array(1024);
  S = new Float64Array(4096);
  B = new Float64Array(6144);
  free: number[] = [];
  used = 0;
  order = new Int32Array(1024);
  n = 0;
  roots: Rec[] = [];
  units: Rec[] = [];
  gen = 0;
  mask = 1;
  links = -1;
  pass = 0;
  readonly dropped = new Set<string>();
  next = 0;

  root(l: Limb) {
    const o = l.o as Node;
    let r = o._cull;
    if (r === undefined || r.table !== this || !r.held) {
      const family = familyOf(o.name);
      if (!family || this.dropped.has(family)) return null;
      r = this.rec(l); r.family = family;
    }
    return r;
  }

  private rec(l: Limb) {
    const o = l.o as Node;
    let r = o._cull;
    if (r === undefined || r.table !== this) r = o._cull = new Rec(this, l);
    return r;
  }

  open(r: Rec): boolean {
    if (r.pass !== this.pass) {
      r.pass = this.pass;
      r.open = r.up === null || (r.o.visible !== false && (r.up.up === null || this.open(r.up)));
    }
    return r.open;
  }

  lay(K: readonly Limb[], mask: number, base: number, again: boolean) {
    const was = this.units, now: Rec[] = [];
    this.gen++; this.mask = mask; this.links = links; this.n = 0;
    for (const r of this.roots) { r.from = r.to = -1; r.held = false; }
    this.roots.length = 0;
    for (let i = 0; i < K.length; i++) {
      const l = K[i], R = this.root(l);
      if (R === null) continue;
      if (R.unit) this.drop(R.unit);
      this.roots.push(R); R.held = true; R.l = l; R.up = null;
      if (l.kind === DRAWN || l.kind === FOREIGN) continue;
      let order = base;
      if (l.kind === GROUPED) {
        if (l.o.renderOrder !== order && !(l.layers.mask & mask & 1)) continue;
        if ((l.layers.mask & mask) !== 0) order = l.o.renderOrder;
      }
      const from = this.n, first = now.length;
      let ok = true;
      for (const k of l.kids) {
        const u = this.rec(k);
        if (again || u.dirty || u.unit !== u || u.all === null || u.up !== R || u.base !== order) {
          this.drop(u);
          u.unit = u; u.all = []; u.seq = []; u.dirty = false; u.base = order; u.held = false;
          if (!this.add(k, R, u, order)) { this.drop(u); ok = false; break; }
        }
        u.gen = this.gen; now.push(u);
        const q = u.seq!;
        if (this.n + q.length > this.order.length) { const b = new Int32Array((this.n + q.length) * 2); b.set(this.order); this.order = b; }
        for (let j = 0; j < q.length; j++) this.order[this.n++] = q[j];
      }
      if (!ok) { this.n = from; for (let j = first; j < now.length; j++) now[j].gen = 0; now.length = first; continue; }
      R.from = from; R.to = this.n;
    }
    for (const u of was) if (u.gen !== this.gen) this.drop(u);
    this.units = now;
  }

  private drop(u: Rec) {
    if (u.unit !== u || !u.all) return;
    for (const r of u.all) if (r.unit === u) {
      if (r.slot >= 0) { this.free.push(r.slot); this.recs[r.slot] = this.memos[r.slot] = null; r.slot = -1; }
      r.unit = null; r.g = null; r.up = null;
    }
    u.all = u.seq = null; u.dirty = true;
  }

  private add(l: Limb, up: Rec, u: Rec, order: number): boolean {
    const o = l.o as Node, mask = this.mask;
    if (l.kind === FOREIGN) return false;
    if (l.kind === GROUPED) {
      if (o.renderOrder !== order && !(l.layers.mask & mask & 1)) return false;
      if ((l.layers.mask & mask) !== 0) order = o.renderOrder;
    }
    const r = this.rec(l);
    if (r.unit && r.unit !== u) this.drop(r.unit);
    r.up = up; r.unit = u; r.order = order; r.l = l; r.pass = 0;
    r.kind = l.kind === DRAWN ? LIVE : HOLDER; r.family = up.family;
    u.all!.push(r);
    if (l.kind === DRAWN) {
      if (!this.free.length && this.used === this.state.length) {
        const c = this.used * 2;
        this.revs = bigger(this.revs, c); this.state = bigger(this.state, c); this.S = bigger(this.S, c * 4); this.B = bigger(this.B, c * 6);
      }
      r.slot = this.free.pop() ?? this.used++;
      this.recs[r.slot] = r;
      u.seq!.push(r.slot);
      this.read(r);
    }
    for (const k of l.kids) if (!this.add(k, r, u, order)) return false;
    return true;
  }

  read(r: Rec) {
    const o = r.o, g = o.geometry, m = o._memo, i = r.slot;
    r.g = g; r.kind = LIVE; this.memos[i] = null; this.state[i] = OTHER_WAY;
    if (r.family === 'signage' && (!SIGNS.has(o.name) || o.isInstancedMesh || g.isInstancedBufferGeometry)) return;
    if (Array.isArray(o.material) || !o.frustumCulled || !m || m.special || o.matrixWorldAutoUpdate !== true || pushed(o)) return;
    if (partsOf.has(g) || (r.up!.g && partsOf.has(r.up!.g))) return;
    let s: THREE.Sphere, kind = PACKED;
    if (o.isInstancedMesh === true) {
      if (!o.boundingSphere) return;
      s = o.boundingSphere; kind = COPIES;
    } else {
      if (o.boundingSphere !== undefined) return;
      if (g.isInstancedBufferGeometry === true) kind = MANY;
      if (g.boundingSphere === null) g.computeBoundingSphere();
      s = g.boundingSphere!;
    }
    const S = this.S, k = i * 4;
    place(o, s, S, k);
    if (!Number.isFinite(S[k] + S[k + 1] + S[k + 2] + S[k + 3])) return;
    r.kind = kind;
    this.memos[i] = m; this.revs[i] = m.rev;
    this.state[i] = kind === PACKED ? 0 : OTHER_WAY;
  }

  wall(r: Rec) {
    const i = r.slot;
    return (this.state[i] = WALLED | (wallBox(r, this.S, this.B, i * 6) ? BOXED : 0));
  }

  drifted(r: Rec) {
    const o = r.o, g = o.geometry, i = r.slot, k = i * 4, S = this.S;
    if (g !== r.g || !o.frustumCulled || Array.isArray(o.material)) return true;
    if (this.memos[i]!.rev !== this.revs[i]) { this.read(r); return false; }
    const s = r.kind === COPIES ? o.boundingSphere : g.boundingSphere;
    if (!s) return true;
    place(o, s, asked, 0);
    if (asked[0] !== S[k] || asked[1] !== S[k + 1] || asked[2] !== S[k + 2] || asked[3] !== S[k + 3]) return true;
    const f = this.state[i];
    if ((f & WALLED) === 0) return false;
    if (wallBox(r, S, asked, 0) !== ((f & BOXED) !== 0)) return true;
    for (let j = 0; j < 6; j++) if (!Object.is(asked[j], this.B[i * 6 + j])) return true;
    return false;
  }

  distrust(r: Rec) {
    if (this.dropped.has(r.family)) return;
    this.dropped.add(r.family); this.links = -1;
    console.warn(`[culling] ${r.o.name || r.family} changed its bounds in place; ${r.family} is culled live from now on`);
  }

  audit() {
    for (let c = 0; c < AUDIT && this.n > 0; c++) {
      if (this.next >= this.n) this.next = 0;
      const i = this.order[this.next++];
      if (this.memos[i] !== null && this.drifted(this.recs[i]!)) this.distrust(this.recs[i]!);
    }
  }

}

function place(o: Node, s: THREE.Sphere, S: Float64Array, k: number) {
  const e = o.matrixWorld.elements, c = s.center;
  S[k] = e[0] * c.x + e[4] * c.y + e[8] * c.z + e[12]; S[k + 1] = e[1] * c.x + e[5] * c.y + e[9] * c.z + e[13]; S[k + 2] = e[2] * c.x + e[6] * c.y + e[10] * c.z + e[14];
  const sx = e[0] * e[0] + e[1] * e[1] + e[2] * e[2], sy = e[4] * e[4] + e[5] * e[5] + e[6] * e[6], sz = e[8] * e[8] + e[9] * e[9] + e[10] * e[10];
  S[k + 3] = s.radius * Math.sqrt(sx > sy ? (sx > sz ? sx : sz) : sy > sz ? sy : sz);
}
function around(S: Float64Array, i: number, b: Float64Array, j: number) {
  const k = i * 4, x = S[k], y = S[k + 1], z = S[k + 2], m = S[k + 3] + 0.3;
  b[j] = x - m; b[j + 1] = y - m; b[j + 2] = z - m; b[j + 3] = x + m; b[j + 4] = y + m; b[j + 5] = z + m;
}
function wallBox(r: Rec, S: Float64Array, b: Float64Array, j: number) {
  const g = r.g!, G = g.boundingSphere!;
  if (!g.boundingBox && g.attributes.position) g.computeBoundingBox();
  const B = g.boundingBox;
  if (!B || g.morphAttributes.position || B.min.distanceTo(B.max) / 2 < G.radius - 0.05) { around(S, r.slot, b, j); return false; }
  box.copy(B).applyMatrix4(r.o.matrixWorld);
  b[j] = box.min.x - 0.2; b[j + 1] = box.min.y - 0.2; b[j + 2] = box.min.z - 0.2; b[j + 3] = box.max.x + 0.2; b[j + 4] = box.max.y + 0.2; b[j + 5] = box.max.z + 0.2;
  return true;
}

export class StillCuller extends Culler {
  private table = new Table();
  private top: readonly Limb[] | null = null;
  private held: (Rec | null)[] = [];
  private base = 0;
  private inner = this as unknown as Inner;
  private world: THREE.Scene;
  private view0: THREE.Camera;
  private order0 = 0;
  private list0: unknown = null;
  private clip0: Clip = null as never;
  private plainReplay: Inner['replay'];

  constructor(scene: THREE.Scene, cam: THREE.Camera) {
    super(scene, cam); hook();
    this.world = scene; this.view0 = cam;
    const C = this.inner, tree = Limb.follow(scene);
    C.limbs = { sync: () => {
      const K = tree.sync();
      if (this.indoor.active) return K;
      this.tendAll(K, this.view0, this.order0, this.list0, this.clip0);
      return NONE;
    } };
    this.plainReplay = C.replay;
    C.replay = (camera, list, clip, from, n) => this.replayAll(camera, list, clip, from, n);
    const each = this.casters.each;
    this.casters.each = (only, f) => {
      if (this.indoor.active || !C.flat.usable) return each(only, f);
      const { nodes, kinds, orders, n } = C.flat, T = this.table;
      for (let i = 0; i < n; i++) {
        if (kinds[i] !== STRETCH) continue;
        const R = this.held[orders[i]]!;
        if (R.o.visible === false || !only(R.o)) continue;
        for (let j = R.from; j < R.to; j++) {
          const q = T.recs[T.order[j]]!, o = q.o;
          if (o.castShadow === true && o.visible !== false && (q.up!.up === null || this.shown(q.up!))) f(o);
        }
      }
      return each(only, f);
    };
  }

  private shown(r: Rec): boolean {
    for (let q = r; q.up !== null; q = q.up) if (q.o.visible === false) return false;
    return true;
  }

  override project(object: THREE.Object3D, camera: THREE.Camera, groupOrder: number, list: unknown, clip: Clip) {
    if (object === this.world && camera === this.view0) { this.order0 = groupOrder; this.list0 = list; this.clip0 = clip; }
    super.project(object, camera, groupOrder, list, clip);
  }

  private sync(K: readonly Limb[], mask: number, order: number) {
    const T = this.table, again = T.mask !== mask || this.base !== order;
    let lay = again || T.links !== links;
    if (!lay && K === this.top) return;
    if (!lay) {
      let j = 0;
      for (let i = 0; i < K.length && !lay; i++) if (T.root(K[i]) !== null && T.roots[j++]?.l !== K[i]) lay = true;
      if (j !== T.roots.length) lay = true;
    }
    if (lay) { this.base = order; T.lay(K, mask, order, again); }
    this.top = K;
    const H = this.held;
    H.length = K.length;
    for (let i = 0; i < K.length; i++) {
      const r = (K[i].o as Node)._cull;
      H[i] = r !== undefined && r.held && r.from >= 0 ? r : null;
    }
  }

  private tendAll(K: readonly Limb[], camera: THREE.Camera, order: number, list: unknown, clip: Clip) {
    this.table.audit();
    this.sync(K, camera.layers.mask, order);
    const C = this.inner, H = this.held, F = C.flat;
    this.table.pass++;
    for (let i = 0; i < K.length; i++) {
      const R = H[i], from = F.n;
      if (R === null) C.tend(K[i], camera, order, list, clip);
      else {
        F.push(R.o, STRETCH, i);
        if (R.o.visible !== false) this.view(R.from, R.to, list, clip);
      }
      this.span(K[i].o, from);
    }
  }

  private view(from: number, to: number, list: unknown, clip: Clip) {
    const T = this.table, C = this.inner, P = C.planes, S = T.S, st = T.state, M = T.memos, R = T.revs, Q = T.order, O = this.occlusion, mask = T.mask;
    const ex = C.eye.x, ey = C.eye.y, ez = C.eye.z, tiny = this.tiny, walls = O.active;
    const a0 = P[0], a1 = P[1], a2 = P[2], a3 = P[3], b0 = P[4], b1 = P[5], b2 = P[6], b3 = P[7];
    const c0 = P[8], c1 = P[9], c2 = P[10], c3 = P[11], d0 = P[12], d1 = P[13], d2 = P[14], d3 = P[15];
    const e0 = P[16], e1 = P[17], e2 = P[18], e3 = P[19], f0 = P[20], f1 = P[21], f2 = P[22], f3 = P[23];
    const V = this._projScreenMatrix.elements, v2 = V[2], v6 = V[6], v10 = V[10], v14 = V[14];
    for (let j = from; j < to; j++) {
      const i = Q[j];
      let m = M[i];
      if (m !== null && m.rev !== R[i]) { T.read(T.recs[i]!); m = M[i]; }
      const k = i * 4, x = S[k], y = S[k + 1], z = S[k + 2], r = S[k + 3], n = -r;
      let out = false;
      if (m !== null) {
        if (a0 * x + a1 * y + a2 * z + a3 < n || b0 * x + b1 * y + b2 * z + b3 < n || c0 * x + c1 * y + c2 * z + c3 < n
          || d0 * x + d1 * y + d2 * z + d3 < n || e0 * x + e1 * y + e2 * z + e3 < n || f0 * x + f1 * y + f2 * z + f3 < n) out = true;
        else { const dx = x - ex, dy = y - ey, dz = z - ez; out = r < Math.sqrt(dx * dx + dy * dy + dz * dz) * tiny; }
        if (out && (walls || (st[i] & OTHER_WAY) === 0)) continue;
      }
      const q = T.recs[i]!, o = q.o;
      if (o.visible === false || (q.layers.mask & mask) === 0 || (q.up!.up !== null && !T.open(q.up!))) continue;
      let f = st[i];
      if (out) {
        if (o._batch && (q.kind === COPIES ? o.count !== 0 : q.g!.instanceCount !== 0)) idle(o as unknown as Batch);
        continue;
      }
      if ((f & OTHER_WAY) !== 0) { C.emit(o, q.order, list, clip); continue; }
      const g = o.geometry;
      if (g !== q.g || !o.frustumCulled) { T.distrust(q); C.emit(o, q.order, list, clip); continue; }
      const mat = o.material as THREE.NodeMaterial;
      if (walls && !(r > 2500) && !o.userData.noOcclude && !mat.userData.noOcclude) {
        if ((f & WALLED) === 0) f = T.wall(q);
        let hidden: boolean;
        if ((f & BOXED) !== 0 && mat.positionNode) { around(S, i, asked, 0); hidden = O.hidesAt(asked, 0, o._wall ?? -1); }
        else hidden = O.hidesAt(T.B, i * 6, o._wall ?? -1);
        if (hidden) { O.stats.culled++; continue; }
        o._wall = O.witness;
      }
      if (mat.visible) this.pushRenderItem(list as never, o, g, mat, q.order, v2 * x + v6 * y + v10 * z + v14 * 1, null, clip);
    }
  }

  private cast(from: number, to: number, list: unknown, clip: Clip) {
    const T = this.table, C = this.inner, P = C.planes, S = T.S, st = T.state, M = T.memos, R = T.revs, Q = T.order;
    const V = this._projScreenMatrix.elements, v2 = V[2], v6 = V[6], v10 = V[10], v14 = V[14];
    next: for (let j = from; j < to; j++) {
      const i = Q[j];
      let m = M[i];
      if (m !== null && m.rev !== R[i]) { T.read(T.recs[i]!); m = M[i]; }
      const k = i * 4, x = S[k], y = S[k + 1], z = S[k + 2];
      if (m !== null) {
        const n = -S[k + 3];
        for (let p = 0; p < 24; p += 4) if (P[p] * x + P[p + 1] * y + P[p + 2] * z + P[p + 3] < n) continue next;
      }
      const q = T.recs[i]!, o = q.o;
      if (o.castShadow !== true || o.visible === false || (o.layers.mask & 1) === 0 || (q.up!.up !== null && !T.open(q.up!))) continue;
      const g = o.geometry;
      if ((st[i] & OTHER_WAY) !== 0) { C.emit(o, q.order, list, clip); continue; }
      if (g !== q.g || !o.frustumCulled) { T.distrust(q); C.emit(o, q.order, list, clip); continue; }
      const mat = o.material as THREE.Material;
      if (mat.visible) this.pushRenderItem(list as never, o, g, mat, q.order, v2 * x + v6 * y + v10 * z + v14 * 1, null, clip);
    }
  }

  private replayAll(camera: THREE.Camera, list: unknown, clip: Clip, from = 0, n = this.inner.flat.n) {
    if (this.indoor.active) { this.plainReplay.call(this.inner, camera, list, clip, from, n); return; }
    const C = this.inner, { nodes, kinds, orders } = C.flat, P = C.planes, mask = camera.layers.mask;
    this.table.pass++;
    next: for (let i = from; i < n; i++) {
      const o = nodes[i] as Node, kind = kinds[i];
      if (kind === STRETCH) { if (o.visible !== false) { const R = this.held[orders[i]]!; this.cast(R.from, R.to, list, clip); } continue; }
      if (kind !== MESH) { if (o.visible !== false) C.walk(o, camera, orders[i], list, clip); continue; }
      if (o.castShadow !== true || o.visible === false || (o.layers.mask & mask) === 0) continue;
      if (o.isInstancedMesh === true && o.count === 0) continue;
      if (o.frustumCulled) {
        let s = o.boundingSphere;
        if (s === undefined) { const g = o.geometry; if ((s = g.boundingSphere) === null) { g.computeBoundingSphere(); s = g.boundingSphere; } }
        else if (s === null) { (o as unknown as THREE.InstancedMesh).computeBoundingSphere(); s = o.boundingSphere; }
        const e = o.matrixWorld.elements, c = s!.center;
        const x = e[0] * c.x + e[4] * c.y + e[8] * c.z + e[12], y = e[1] * c.x + e[5] * c.y + e[9] * c.z + e[13], z = e[2] * c.x + e[6] * c.y + e[10] * c.z + e[14];
        const sx = e[0] * e[0] + e[1] * e[1] + e[2] * e[2], sy = e[4] * e[4] + e[5] * e[5] + e[6] * e[6], sz = e[8] * e[8] + e[9] * e[9] + e[10] * e[10];
        const r = -(s!.radius * Math.sqrt(sx > sy ? (sx > sz ? sx : sz) : sy > sz ? sy : sz));
        for (let k = 0; k < 24; k += 4) if (P[k] * x + P[k + 1] * y + P[k + 2] * z + P[k + 3] < r) continue next;
      }
      C.push(o, orders[i], list, clip);
    }
  }
}
