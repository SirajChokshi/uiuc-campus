import * as THREE from 'three/webgpu';
import { hostEnclosure } from './enclosure-view.ts';
import { idle, inSight, testable, type Batch } from './batches.ts';
import { Limb, DRAWN, GROUPED, FOREIGN } from './limbs.ts';
import { IndoorView, type FloorView } from './indoors.ts';
import { Occlusion, bindOcclusion } from './occlusion.ts';
import { wallsApply } from './seamless/threshold.ts';
import { FlatScene, MESH, OTHER, packPlanes } from './visibility-scene.ts';

type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
type Node = THREE.Object3D & {
  isInstancedMesh?: boolean; count?: number; instanceMatrix?: THREE.InstancedBufferAttribute;
  geometry?: THREE.InstancedBufferGeometry; material?: THREE.Material | THREE.Material[];
  boundingSphere?: THREE.Sphere | null; computeBoundingSphere?: () => void;
  _wall?: number;
  _outdoor?: boolean;
  _seen?: { rev: number; version: number; n: number; seen: boolean };
};
interface Placements { at: string; scale: string; bounded?: boolean }

const sph = new THREE.Sphere(), v4 = new THREE.Vector4(), box = new THREE.Box3(), fwd = new THREE.Vector3();

function bounds(o: Node) {
  let s: THREE.Sphere;
  if (o.boundingSphere !== undefined) { if (o.boundingSphere === null) o.computeBoundingSphere!(); s = o.boundingSphere!; }
  else { const g = o.geometry!; if (g.boundingSphere === null) g.computeBoundingSphere(); s = g.boundingSphere!; }
  const e = o.matrixWorld.elements, c = s.center;
  sph.center.set(e[0] * c.x + e[4] * c.y + e[8] * c.z + e[12], e[1] * c.x + e[5] * c.y + e[9] * c.z + e[13], e[2] * c.x + e[6] * c.y + e[10] * c.z + e[14]);
  const sx = e[0] * e[0] + e[1] * e[1] + e[2] * e[2], sy = e[4] * e[4] + e[5] * e[5] + e[6] * e[6], sz = e[8] * e[8] + e[9] * e[9] + e[10] * e[10];
  sph.radius = s.radius * Math.sqrt(sx > sy ? (sx > sz ? sx : sz) : sy > sz ? sy : sz);
  return sph;
}

const asked = new Float64Array(6);
function grow(a: THREE.Vector3, b: THREE.Vector3, m: number) {
  asked[0] = a.x - m; asked[1] = a.y - m; asked[2] = a.z - m; asked[3] = b.x + m; asked[4] = b.y + m; asked[5] = b.z + m;
}

const raw = (a: Attr) => ('data' in a ? { arr: a.data.array, stride: a.data.stride, off: a.offset, version: a.data.version } : { arr: a.array, stride: a.itemSize, off: 0, version: a.version });

function below(o: Node, f: (o: THREE.Object3D) => void) {
  if (o.castShadow && o.geometry) f(o);
  const ch = o.children;
  for (let i = 0; i < ch.length; i++) if (ch[i].visible !== false) below(ch[i], f);
}

type Clip = Parameters<THREE.StandardDrawingPipeline['project']>[4];
type Stack = { camera?: THREE.Camera }[];

export class Culler extends THREE.StandardDrawingPipeline {
  readonly indoor = new IndoorView();
  readonly occlusion = new Occlusion();
  tiny = 0.001;
  floor: () => FloorView | null | undefined = () => null;
  room: () => string | undefined = () => undefined;
  ground: (x: number, z: number) => number = () => 0;
  readonly casters: { only: ((root: THREE.Object3D) => boolean) | null; listed: ((cam: THREE.Camera) => void) | null; each: (only: (root: THREE.Object3D) => boolean, f: (o: THREE.Object3D) => void) => boolean } = {
    only: null, listed: null,
    each: (only, f) => {
      if (!this.flat.usable) return false;
      const { nodes, kinds } = this.flat;
      for (let k = 0; k + 1 < this.spans.length; k += 2) {
        if (!only(this.roots[k >> 1])) continue;
        for (let i = this.spans[k]; i < this.spans[k + 1]; i++) {
          const o = nodes[i] as Node;
          if (kinds[i] === MESH) { if (o.castShadow) f(o); } else if (kinds[i] === OTHER && o.visible !== false) below(o, f);
        }
      }
      return true;
    },
  };
  private listing: unknown = null;
  private lister: THREE.Camera | null = null;

  override finishRenderList(list: Parameters<THREE.StandardDrawingPipeline['finishRenderList']>[0]) {
    super.finishRenderList(list);
    if (list === this.listing && this.casters.listed) { this.listing = null; this.casters.listed(this.lister!); }
  }

  private eye = new THREE.Vector3();
  private scene: THREE.Scene;
  private cam: THREE.Camera;
  private shadow = false;
  private outdoor = false;

  constructor(scene: THREE.Scene, cam: THREE.Camera) {
    super(); this.scene = scene; this.cam = cam;
    this.occlusion.allowed = () => wallsApply(cam, this.floor());
    bindOcclusion(cam, this.occlusion);
    hostEnclosure(scene, this.occlusion.enclosed);
  }

  markOutdoor(o: THREE.Object3D) { (o as Node)._outdoor = true; }

  private prepare() {
    const e = this.eye, f = this.floor(), v = this.indoor, W = this.cam.matrixWorld;
    e.setFromMatrixPosition(W);
    v.update(f, e.x, e.y, e.z, f ? e.y - this.ground(e.x, e.z) : 0, f ? this.room() : undefined);
    if (!v.active) return;
    fwd.set(0, 0, -1).transformDirection(W);
    const c = Math.atan2(fwd.z, fwd.x), P = this.cam.projectionMatrix.elements;
    let half = Math.abs(fwd.y) > 0.7 ? Math.PI : 0;
    for (let i = 0; i < 4 && half < Math.PI; i++) {
      fwd.set((i & 1 ? 1 : -1) / P[0], (i & 2 ? 1 : -1) / P[5], -1).transformDirection(W);
      const a = Math.atan2(fwd.z, fwd.x) - c;
      half = Math.max(half, Math.abs(Math.atan2(Math.sin(a), Math.cos(a))));
    }
    v.face(c, half);
  }

  override project(object: THREE.Object3D, camera: THREE.Camera, groupOrder: number, list: unknown, clip: Clip) {
    if (object !== this.scene) { super.project(object, camera, groupOrder, list, clip); return; }
    const shadow = (clip as unknown as { shadowPass: boolean }).shadowPass;
    this.listing = shadow ? null : list; this.lister = camera;
    if (camera !== this.cam && !shadow) { super.project(object, camera, groupOrder, list, clip); return; }
    this.shadow = shadow;
    const calls = (this.renderer as unknown as { info?: { _calls?: Stack } } | null)?.info?._calls;
    this.quick = !hooked(this);
    this.recording = false;
    const only = shadow ? this.casters.only : null;
    if (shadow) {
      if (this.quick && this.flat.usable && calls && calls.length > this.level + 1 && calls[this.level] === this.pass && camera.layers.mask === 1) {
        packPlanes(this._frustum, this.planes);
        if (only) for (let k = 0; k + 1 < this.spans.length; k += 2) { if (only(this.roots[k >> 1])) this.replay(camera, list, clip, this.spans[k], this.spans[k + 1]); }
        else this.replay(camera, list, clip, 0, this.flat.n);
        return;
      }
      if (only) {
        const ch = object.children;
        this.quick = this.outdoor = false;
        for (let i = 0; i < ch.length; i++) if (only(ch[i])) this.walk(ch[i], camera, groupOrder, list, clip);
        return;
      }
    } else { this.flat.usable = false; this.pass = null; }
    if (!shadow) {
      this.prepare();
      this.occlusion.stats.culled = this.occlusion.stats.copies = 0;
      this.occlusion.update(camera);
      this.occlusion.hold(null);
      if (this.quick && calls?.length && calls[calls.length - 1].camera === camera) {
        this.calls = calls; this.level = calls.length - 1; this.pass = calls[this.level];
        this.occlusion.hold(this.inside);
        packPlanes(this._frustum, this.planes);
        this.flat.begin(); this.recording = true;
      }
    }
    const sealed = !shadow && this.indoor.active && this.indoor.sealed, ch = object.children;
    if (this.recording) {
      this.roots.length = this.spans.length = 0;
      const K = (this.limbs ??= Limb.follow(object)).sync();
      for (let i = 0; i < K.length; i++) {
        const from = this.flat.n;
        this.outdoor = (K[i].o as Node)._outdoor === true;
        if (sealed && this.outdoor) this.flat.push(K[i].o, OTHER, groupOrder); else this.tend(K[i], camera, groupOrder, list, clip);
        this.span(K[i].o, from);
      }
      if (this.recording) { this.recording = false; this.flat.end(); }
      return;
    }
    for (let i = 0; i < ch.length; i++) {
      this.outdoor = (ch[i] as Node)._outdoor === true;
      if (!(sealed && this.outdoor)) this.walk(ch[i], camera, groupOrder, list, clip);
    }
  }

  private quick = false;
  private recording = false;
  private flat = new FlatScene();
  private limbs: Limb | undefined;
  private planes = new Float64Array(24);
  private calls: Stack | undefined;
  private level = 0;
  private pass: unknown = null;
  private inside = () => this.calls !== undefined && this.calls.length === this.level + 1 && this.calls[this.level] === this.pass;

  private roots: THREE.Object3D[] = [];
  private spans: number[] = [];

  protected span(root: THREE.Object3D, from: number) {
    if (this.casters.listed !== null && this.flat.n > from) { this.roots.push(root); this.spans.push(from, this.flat.n); }
  }

  private replay(camera: THREE.Camera, list: unknown, clip: Clip, from = 0, n = this.flat.n) {
    const { nodes, kinds, orders } = this.flat, P = this.planes, mask = camera.layers.mask;
    next: for (let i = from; i < n; i++) {
      const o = nodes[i] as Node, kind = kinds[i];
      if (kind !== MESH) { if (o.visible !== false) this.walk(o, camera, orders[i], list, clip); continue; }
      if (o.castShadow !== true || o.visible === false || (o.layers.mask & mask) === 0) continue;
      if (o.isInstancedMesh === true && o.count === 0) continue;
      if (o.frustumCulled) {
        let s = o.boundingSphere;
        if (s === undefined) { const g = o.geometry!; if ((s = g.boundingSphere) === null) { g.computeBoundingSphere(); s = g.boundingSphere; } }
        else if (s === null) { o.computeBoundingSphere!(); s = o.boundingSphere; }
        const e = o.matrixWorld.elements, c = s!.center;
        const x = e[0] * c.x + e[4] * c.y + e[8] * c.z + e[12], y = e[1] * c.x + e[5] * c.y + e[9] * c.z + e[13], z = e[2] * c.x + e[6] * c.y + e[10] * c.z + e[14];
        const sx = e[0] * e[0] + e[1] * e[1] + e[2] * e[2], sy = e[4] * e[4] + e[5] * e[5] + e[6] * e[6], sz = e[8] * e[8] + e[9] * e[9] + e[10] * e[10];
        const r = -(s!.radius * Math.sqrt(sx > sy ? (sx > sz ? sx : sz) : sy > sz ? sy : sz));
        for (let k = 0; k < 24; k += 4) if (P[k] * x + P[k + 1] * y + P[k + 2] * z + P[k + 3] < r) continue next;
      }
      this.push(o, orders[i], list, clip);
    }
  }

  private push(o: Node, groupOrder: number, list: unknown, clip: Clip) {
    const g = o.geometry!, mat = o.material!;
    if (g.boundingSphere === null) g.computeBoundingSphere();
    const bc = g.boundingSphere!.center;
    v4.set(bc.x, bc.y, bc.z, 1).applyMatrix4(o.matrixWorld).applyMatrix4(this._projScreenMatrix);
    if (Array.isArray(mat)) {
      for (const gr of g.groups) { const gm = mat[gr.materialIndex!]; if (gm?.visible) this.pushRenderItem(list, o, g, gm, groupOrder, v4.z, gr, clip); }
    } else if (mat.visible) this.pushRenderItem(list, o, g, mat, groupOrder, v4.z, null, clip);
  }

  private tend(l: Limb, camera: THREE.Camera, order: number, list: unknown, clip: Clip) {
    const o = l.o as Node, kind = l.kind;
    if (o.visible === false) { this.flat.push(o, OTHER, order); return; }
    if (kind === DRAWN) {
      this.flat.push(o, MESH, order);
      if ((l.layers.mask & camera.layers.mask) !== 0) this.emit(o, order, list, clip);
    } else if (kind === GROUPED) {
      if (o.renderOrder !== order && !(l.layers.mask & camera.layers.mask & 1)) { this.flat.usable = this.recording = false; this.walk(o, camera, order, list, clip); return; }
      if ((l.layers.mask & camera.layers.mask) !== 0) order = o.renderOrder;
    } else if (kind === FOREIGN) { this.flat.push(o, OTHER, order); super.project(o, camera, order, list, clip); return; }
    const K = l.kids;
    for (let i = 0; i < K.length; i++) this.tend(K[i], camera, order, list, clip);
  }

  private walk(o: Node, camera: THREE.Camera, groupOrder: number, list: unknown, clip: Clip) {
    if (o.visible === false) return;
    const type = o.type, ch = o.children;
    if (type === 'Mesh') {
      if ((o.layers.mask & camera.layers.mask) !== 0) this.emit(o, groupOrder, list, clip);
    } else if (type === 'Group' && !(o as THREE.ClippingGroup).isClippingGroup && !(o as THREE.BundleGroup).isBundleGroup) {
      if ((o.layers.mask & camera.layers.mask) !== 0) groupOrder = o.renderOrder;
    } else if (type !== 'Object3D' && type !== 'Bone') { super.project(o, camera, groupOrder, list, clip); return; }
    for (let i = 0; i < ch.length; i++) this.walk(ch[i], camera, groupOrder, list, clip);
  }

  private shows(x: number, z: number, r: number) {
    const v = this.indoor, d = Math.max(Math.hypot(x - v.x, z - v.z) - r, 1);
    return r >= d * this.tiny * 4 && (d < v.range || r >= d * 0.1) && v.sees(x, z, r);
  }

  private blocked(o: Node) {
    const O = this.occlusion, b = o as unknown as Batch, g = o.geometry!, c = sph.center;
    let hidden: boolean;
    if (o.userData.noOcclude || (o.material as THREE.Material).userData.noOcclude) return false;
    const own = O.extra !== null ? O.extra.judge(o) : -1;
    if (own >= 0) hidden = own === 1;
    else if (testable(b)) hidden = inSight(b, O, this.cam) === 0;
    else if (!o.frustumCulled || g.isInstancedBufferGeometry || sph.radius > 2500) return false;
    else {
      const G = g.boundingSphere!;
      if (!g.boundingBox && g.attributes.position) g.computeBoundingBox();
      const B = g.boundingBox;
      if (!B || o.boundingSphere !== undefined || (o.material as THREE.NodeMaterial).positionNode || g.morphAttributes.position || B.min.distanceTo(B.max) / 2 < G.radius - 0.05) { const r = sph.radius + 0.3; grow(c, c, r); hidden = this.hid(o); }
      else {
        box.copy(B).applyMatrix4(o.matrixWorld);
        grow(box.min, box.max, 0.2); hidden = this.hid(o);
      }
    }
    if (hidden) O.stats.culled++;
    return hidden;
  }

  private hid(o: Node) {
    const O = this.occlusion, hidden = O.hidesAt(asked, 0, this.quick ? o._wall ?? -1 : O.witness);
    if (this.quick && !hidden) o._wall = O.witness;
    return hidden;
  }

  private hidden(o: Node) {
    const inst = o.isInstancedMesh === true, b = o as unknown as Batch;
    if (!this.shadow && b._batch && !this.occlusion.active) idle(b);
    if (this.shadow || !this.indoor.active) {
      if (o.frustumCulled) {
        const s = bounds(o);
        if (!this._frustum.intersectsSphere(s) || (!this.shadow && s.radius < s.center.distanceTo(this.eye) * this.tiny)) return true;
      }
      return !this.shadow && this.occlusion.active && this.blocked(o);
    }
    const v = this.indoor, g = o.geometry!;
    if (this.outdoor && (inst || (g.isInstancedBufferGeometry && o.userData.placements))) {
      if (o.frustumCulled && !this._frustum.intersectsSphere(bounds(o))) return true;
      return !this.batchSeen(o);
    }
    if (!o.frustumCulled) return false;
    const s = bounds(o);
    if (!this._frustum.intersectsSphere(s)) return true;
    const c = s.center, r = s.radius, d = Math.max(c.distanceTo(this.eye) - r, 1);
    if (this.outdoor) {
      if (r < d * this.tiny * 4 || (d > v.range && r < d * 0.04)) return true;
      if (r < 20) return !v.sees(c.x, c.z, r);
      if (g.boundingBox === null) g.computeBoundingBox();
      box.copy(g.boundingBox!).applyMatrix4(o.matrixWorld);
      return !v.seesRect(box.min.x, box.min.z, box.max.x, box.max.z);
    }
    return r < 400 && v.outside(c.x, c.z) > r && !v.sees(c.x, c.z, r);
  }

  private batchSeen(o: Node) {
    const g = o.geometry!, v = this.indoor, P = o.userData.placements as Placements | undefined;
    const atA = o.isInstancedMesh ? o.instanceMatrix! : g.attributes[P!.at], scA = o.isInstancedMesh ? null : g.attributes[P!.scale];
    if (!atA) return true;
    const n = o.isInstancedMesh ? o.count! : g.instanceCount, version = 'data' in atA ? atA.data.version : atA.version, memo = o._seen;
    if (memo && memo.rev === v.revision && memo.version === version && memo.n === n) return memo.seen;
    if (g.boundingSphere === null) g.computeBoundingSphere();
    const R = g.boundingSphere!.radius + g.boundingSphere!.center.length() * 0.5 + 0.5;
    const A = raw(atA), S = scA && raw(scA), a = A.arr;
    let seen = false;
    for (let i = 0; i < n && !seen; i++) {
      const k = i * A.stride + A.off;
      if (o.isInstancedMesh) {
        const sc = Math.max(Math.hypot(a[k], a[k + 1], a[k + 2]), Math.hypot(a[k + 4], a[k + 5], a[k + 6]));
        fwd.set(a[k + 12], a[k + 13], a[k + 14]).applyMatrix4(o.matrixWorld);
        seen = this.shows(fwd.x, fwd.z, sc * R + 0.5);
      } else {
        const j = S ? i * S.stride + S.off : 0, sc = S ? Math.max(S.arr[j], S.arr[j + 1], S.arr[j + 2]) : 1;
        fwd.set(a[k], a[k + 1], a[k + 2]).applyMatrix4(o.matrixWorld);
        seen = this.shows(fwd.x, fwd.z, sc * R + 0.5);
      }
    }
    o._seen = { rev: v.revision, version, n, seen };
    return seen;
  }

  private emit(o: Node, groupOrder: number, list: unknown, clip: Clip) {
    const g = o.geometry!, mat = o.material!;
    if (this.shadow ? o.castShadow !== true : g.isInstancedBufferGeometry === true && g.instanceCount === 0) return;
    if (o.isInstancedMesh === true && o.count === 0) return;
    if (this.hidden(o)) return;
    if (this.indoor.active && !this.shadow && this.occlusion.active && this.blocked(o)) return;
    this.push(o, groupOrder, list, clip);
  }
}

const made = Culler.prototype as unknown as Record<string, unknown>, PARTS = ['walk', 'emit', 'hidden', 'blocked'], written = PARTS.map((k) => made[k]);
function hooked(c: Culler) {
  const now = c as unknown as Record<string, unknown>;
  for (let i = 0; i < 4; i++) if (now[PARTS[i]] !== written[i]) return true;
  return false;
}
