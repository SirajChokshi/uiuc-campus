

import * as THREE from 'three/webgpu';
import { carry, rushing } from '../../core/seamless/tripcalm.ts';
import { hideBeside, type Beside } from '../../core/occlusion.ts';
import { pacingOf, type Pacing } from '../../core/pipelines.ts';
import { enteredWalls } from '../../core/seamless/outlook-arrival.ts';
import type { Ctx } from '../../core/types.ts';
import { doorNode, leavesOf } from './int-homes/play/fridge.ts';
import { sightAway, type Away } from './sight-away.ts';
import { build, DOOR, OUTER, WALL, type Built, type Kind, type Job, type Pieces, type Placed, type Shape } from './sight-build.ts';
import { Depth, emptyBox, type Patch } from './sight-depth.ts';
import type { Cut } from './sight-slits.ts';
import { blocks, copiesOf, glazing, LEAF, OUTSIDE, partsOf, shapeOf, SHELL, sizeOf, windowsOf } from './sight-parts.ts';

const HAND = 0.5, SLICE = 1.5;
const SETTLE = 10;
const REACH = 2;
const COPIES = 400;

export interface SightLeaf { o: THREE.Object3D; closed: number; t: number }
export interface SightLevel { o: THREE.Object3D; s: { y: number; clear: number } }
type World = Pick<Ctx, 'camera' | 'renderer' | 'config'>;

interface Door { leaf: SightLeaf; floor: THREE.Object3D | null; patches: Patch[]; cuts: Cut[]; shut: boolean }
interface Judged { p: Pieces; g: THREE.BufferGeometry; at: Float64Array; turn: number; hidden: boolean; last: number }
interface Bed { src: ArrayLike<number>; version: number; n: number; boxes: Float32Array; turn: number; hidden: boolean; last: number }

const clearOf = (cam: THREE.Camera, P: ArrayLike<number>) => Math.ceil((((cam as THREE.PerspectiveCamera).near ?? 0.1) * Math.hypot(1, 1 / P[0], 1 / P[5]) + 0.01) * 20) / 20;

const shown = (o: THREE.Object3D, top: THREE.Object3D) => { for (let n: THREE.Object3D | null = o; n && n !== top; n = n.parent) if (!n.visible) return false; return true; };
const stamp = (e: ArrayLike<number>, out: Float64Array) => { out[0] = e[12]; out[1] = e[13]; out[2] = e[14]; out[3] = e[0] + e[2] * 3 + e[5] * 7 + e[10] * 11; };

class Model {
  root: THREE.Object3D;
  fixed = new Map<THREE.Object3D | null, Patch[]>();
  coarse = new Map<THREE.Object3D | null, Patch[]>();
  cuts = new Map<THREE.Object3D, Cut[]>();
  walls: THREE.Mesh[] = [];
  doors: Door[] = [];
  judged = new Map<THREE.Object3D, Judged>();
  box: Float64Array = emptyBox();
  ready = false;
  constructor(root: THREE.Object3D) { this.root = root; }
}

function inLeaf(o: THREE.Object3D, leaf: THREE.Object3D) {
  const M = new THREE.Matrix4();
  for (let n: THREE.Object3D = o; n !== leaf; n = n.parent!) M.premultiply(n.matrix);
  return M;
}
function shutMatrix({ o, closed }: SightLeaf) {
  return new THREE.Matrix4().compose(o.position, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, closed, 0)), o.scale).premultiply(o.parent!.matrixWorld);
}

const PRACTICE = 4, LONGEST = 60;
let practised = false;

const NONE: Shape = { pos: new Float32Array(0), idx: null };

interface Plan {
  job: Job;
  floors: THREE.Object3D[];
  leaves: SightLeaf[];
  walls: THREE.Mesh[];
  judged: { o: THREE.Mesh; g: THREE.BufferGeometry; at: Float64Array }[];
  wants: [Placed, THREE.BufferGeometry][];
}

function* plan(root: THREE.Object3D, levels: readonly SightLevel[], leaves: readonly SightLeaf[], extra: unknown): Generator<void, Plan | null> {
  root.updateWorldMatrix(true, true);
  const movers = new Set<THREE.Object3D>(), list = (extra as { interactions?: unknown } | undefined)?.interactions;
  if (Array.isArray(list)) for (const i of list) for (const d of leavesOf(i)) { const n = doorNode(root, d.node); if (n) movers.add(n); }
  const byLeaf = new Map(leaves.map((l) => [l.o, l])), floors = levels.map((l) => l.o), floorOf = new Map(floors.map((o, i) => [o, i]));
  const parts = partsOf(root, new Set(floors), new Set(byLeaf.keys()), movers);
  yield;
  const base = root.matrixWorld.elements[13];
  const job: Job = { solids: [], windows: windowsOf(extra, root.matrixWorld), glass: [], floors: levels.map((l) => ({ y: base + l.s.y, clear: l.s.clear })), doors: [], judged: [] };
  yield;
  const P: Plan = { job, floors, leaves: [], walls: [], judged: [], wants: [] }, doorOf = new Map<THREE.Object3D, number>();
  const want = <T extends Placed>(o: THREE.Mesh, q: T) => { P.wants.push([q, o.geometry]); return q; };
  const place = (o: THREE.Mesh) => want(o, { g: NONE, m: o.matrixWorld.elements.slice() });
  const solid = (o: THREE.Mesh, M: THREE.Matrix4, kind: Kind, floor: number, door = -1) => {
    const side = (o.material as THREE.Material).side;
    job.solids.push(want(o, { g: NONE, m: M.elements.slice(), flip: (M.determinant() < 0) !== (side === THREE.BackSide), both: side === THREE.DoubleSide, kind, floor, door }));
  };
  for (let i = 0; i < parts.length; i++) {
    if (i % 64 === 63) yield;
    const p = parts[i], floor = p.floor ? floorOf.get(p.floor)! : -1;
    if (glazing(p)) job.glass.push(place(p.o));
    if ((p.o as THREE.InstancedMesh).isInstancedMesh || !blocks(p.o)) continue;
    if (p.kind === LEAF) {
      if (!p.leaf!.parent || !shown(p.o, p.leaf!)) continue;
      let d = doorOf.get(p.leaf!);
      if (d === undefined) {
        const leaf = byLeaf.get(p.leaf!)!, M = shutMatrix(leaf);
        doorOf.set(p.leaf!, (d = P.leaves.push(leaf) - 1));
        job.doors.push({ floor, m: M.elements.slice(), mirrored: M.determinant() < 0 });
      }
      solid(p.o, inLeaf(p.o, p.leaf!), DOOR, floor, d);
      continue;
    }
    if (p.moves || (p.kind !== SHELL && p.kind !== OUTSIDE) || !shown(p.o, p.floor ?? root)) continue;
    solid(p.o, p.o.matrixWorld, p.kind === OUTSIDE ? OUTER : WALL, floor);
    P.walls.push(p.o);
  }
  if (!job.solids.some((s) => s.kind === WALL)) return null;
  for (let i = 0; i < parts.length; i++) {
    if (i % 64 === 63) yield;
    const p = parts[i], o = p.o as THREE.InstancedMesh, mat = o.material as THREE.NodeMaterial;
    if (p.moves || !o.frustumCulled || mat.positionNode || mat.vertexNode || (o.boundingSphere !== undefined && !o.isInstancedMesh)) continue;
    const q = o.isInstancedMesh ? copiesOf(o) : place(o);
    if (!q) continue;
    const at = new Float64Array(4); stamp(o.matrixWorld.elements, at);
    job.judged.push(q); P.judged.push({ o, g: o.geometry, at });
  }
  return P;
}

function* gather(P: Plan, copy: boolean): Generator<void, ArrayBuffer | null> {
  const got = new Map<THREE.BufferGeometry, Shape>();
  let size = 0, at = 0;
  if (copy) for (const g of new Set(P.wants.map((w) => w[1]))) size += sizeOf(g);
  const buf = copy ? new ArrayBuffer(size) : undefined;
  if (buf) yield;
  for (const [q, g] of P.wants) {
    let s = got.get(g);
    if (!s) {
      got.set(g, (s = shapeOf(g, buf, at)));
      if (buf) { at += sizeOf(g); yield; }
    }
    q.g = s;
  }
  P.wants = [];
  return buf ?? null;
}

function take(m: Model, P: Plan, b: Built) {
  const floor = (i: number) => (i < 0 ? null : P.floors[i]);
  for (const [i, l] of b.fixed) m.fixed.set(floor(i), l);
  for (const [i, l] of b.coarse) m.coarse.set(floor(i), l);
  for (const [i, l] of b.cuts) m.cuts.set(P.floors[i], l);
  m.walls = P.walls; m.box = b.box;
  m.doors = b.doors.map((d) => ({ leaf: P.leaves[d.door], floor: floor(P.job.doors[d.door].floor), patches: d.patches, cuts: d.cuts, shut: false }));
  if (!b.fixed.length) return;
  P.judged.forEach((j, k) => { const p = b.pieces[k]; if (p) m.judged.set(j.o, { p, g: j.g, at: j.at, turn: -1, hidden: false, last: 0 }); });
  m.ready = true;
}

class Unready {
  private pace: Pacing;
  private list: THREE.Mesh[] = [];
  held = false;
  constructor(pace: Pacing) { this.pace = pace; pace.follow(() => this.note()); }
  watch(walls: readonly THREE.Mesh[]) { this.list = walls.filter((o) => !this.pace.drew(o)); this.held = false; }
  private note() {
    const U = this.list;
    this.held = false;
    if (!U.length || !this.pace.pacing) return;
    let n = 0;
    for (let i = 0; i < U.length; i++) {
      const o = U[i];
      if (this.pace.drew(o)) continue;
      U[n++] = o;
      if (this.pace.waited(o)) this.held = true;
    }
    U.length = n;
  }
}
const unready = new WeakMap<Pacing, Unready>();
function unreadyOf(pace: Pacing) {
  let u = unready.get(pace);
  if (!u) unready.set(pace, (u = new Unready(pace)));
  return u;
}

export class HomeSight implements Beside {
  enabled = true;
  revision = 0;
  private ctx: World;
  private extra: unknown;
  private model: Model | null = null;
  private job: Generator<void> | null = null;
  private away: Away | null;
  private stop: (() => void) | null = null;
  private slice = SLICE;
  private carried = false;
  private levels: readonly SightLevel[] = [];
  private on = false;
  private view = new Depth();
  private built = false;
  private here: object | null = null;
  private floor: object | null = null;
  private mask = -1;
  private wait = 0;
  private turn = 0;
  private fresh = true;
  private last = new THREE.Matrix4();
  private vp = new THREE.Matrix4();
  private normals = new Float64Array(12);
  private planes = new Float64Array(24);
  private beds = new WeakMap<THREE.Object3D, Bed>();
  private unready: Unready | null = null;

  constructor(ctx: World, extra?: unknown, away: Away | null = ctx.config?.capture ? null : sightAway()) { this.ctx = ctx; this.extra = extra; this.away = away; }

  get occupied() { return this.on; }
  get root() { return this.model?.root ?? null; }
  get tris() { return this.on && this.built && this.model?.ready ? this.view.tris : 0; }

  update(root: THREE.Object3D | null, inside: object | null | undefined, levels: readonly SightLevel[], leaves: readonly SightLeaf[]) {
    if (!this.ctx.camera) return;
    this.here = inside ?? null;
    if (root && root !== this.model?.root) {
      if (!inside) return;
      this.free();
      this.model = new Model(root); this.levels = levels;
      this.job = this.read(this.model, levels, leaves);
    }
    if (!root || !inside || !this.model) { if (this.on) this.leave(); return; }
    if (!this.on) {
      this.on = true; this.wait = this.ctx.config?.capture ? 0 : SETTLE;
      hideBeside(this.ctx.camera, this); enteredWalls(this);
      if (this.model.ready) this.watch();
      if (this.ctx.config?.capture) this.work(true);
    }
    if (this.job) this.work(false);
    if (!this.carried && (this.job || this.stop) && rushing()) {
      const m = this.model;
      this.carried = true;
      carry((ms) => {
        if (this.model !== m || !this.on) return false;
        if (this.job) this.work(false, ms);
        return this.job ? true : this.stop ? 'wait' : false;
      }, () => { this.carried = false; });
    }
    if (this.wait > 0) this.wait--;
  }

  private *read(m: Model, levels: readonly SightLevel[], leaves: readonly SightLeaf[]): Generator<void> {
    this.slice = this.away ? HAND : SLICE;
    const P = yield* plan(m.root, levels, leaves, this.extra);
    if (!P) return;
    if (this.away) {
      const buf = (yield* gather(P, true))!;
      yield;
      let over = false;
      const stop = this.away(P.job, buf, (b) => {
        over = true; this.stop = null;
        if (this.model !== m) return;
        if (b) this.done(m, P, b, !practised);
        else { this.away = null; this.job = this.read(m, levels, leaves); }
      });
      if (!over) this.stop = stop;
      return;
    }
    yield* gather(P, false);
    this.done(m, P, yield* build(P.job));
  }

  private done(m: Model, P: Plan, b: Built, slowly = false) {
    take(m, P, b);
    if (slowly && m.ready) { m.ready = false; this.job = this.practise(m); return; }
    this.ready(m);
  }

  private ready(m: Model) {
    this.revision++;
    if (m.ready && this.on) this.watch();
  }

  private *practise(m: Model): Generator<void> {
    const cam = this.ctx.camera, F = new THREE.Frustum(), v = this.view;
    this.follow(m);
    let spent = 0;
    for (let k = 0; k < PRACTICE && v.tris && spent < LONGEST; k++) {
      const e = cam.matrixWorld.elements;
      F.setFromProjectionMatrix(this.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), cam.coordinateSystem, cam.reversedDepth);
      v.place(e[12] + k * 0.01, e[13], e[14], clearOf(cam, cam.projectionMatrix.elements));
      for (let i = 0; i < 4; i++) F.planes[i].normal.toArray(this.normals, i * 3);
      v.face(this.normals);
      const steps = v.slowly();
      for (;;) {
        const t = performance.now(), over = steps.next().done;
        spent += performance.now() - t;
        if (over) break;
        yield;
      }
      let n = 0;
      for (const j of m.judged.values()) {
        const B = j.p.boxes;
        for (let o = 0; o < B.length; o += 6) { v.hides(B[o], B[o + 1], B[o + 2], B[o + 3], B[o + 4], B[o + 5]); if (++n % 16 === 0) yield; }
      }
    }
    practised = true; this.built = false; m.ready = true;
    this.ready(m);
  }

  work(all: boolean, ms?: number) {
    const t = performance.now();
    try {
      while (this.job) {
        const job = this.job;
        if (job.next().done && this.job === job) this.job = null;
        if (!all && performance.now() - t > (ms ?? this.slice)) break;
      }
    } catch (e) { console.warn('[homes] wall culling off', e); this.job = null; if (this.model) this.model.ready = false; }
    if (all) this.wait = 0;
  }

  watch(pace = this.ctx.renderer ? pacingOf(this.ctx.renderer) : undefined) {
    if (pace && this.model) (this.unready = unreadyOf(pace)).watch(this.model.walls);
  }

  leave() {
    if (!this.on) return;
    this.on = false; hideBeside(this.ctx.camera, null, this);
    this.unready?.watch([]); this.unready = null;
  }

  free() { this.leave(); this.stop?.(); this.stop = null; this.model = null; this.job = null; this.view.fill([]); this.built = false; this.levels = []; this.mask = -1; }

  aim(cam: THREE.Camera, eye: THREE.Vector3, frustum: THREE.Frustum) {
    const m = this.model;
    if (!this.enabled || !this.on || !m?.ready || this.wait > 0 || !m.root.visible || !m.root.parent?.visible) return false;
    const b = m.box;
    if (eye.x < b[0] - REACH || eye.x > b[3] + REACH || eye.y < b[1] - REACH || eye.y > b[4] + REACH || eye.z < b[2] - REACH || eye.z > b[5] + REACH) return false;
    if (this.unready?.held) return false;
    this.follow(m);
    const v = this.view;
    if (!v.tris) return false;
    this.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    if (this.fresh || !this.vp.equals(this.last)) {
      this.fresh = false; this.last.copy(this.vp); this.turn++;
      v.place(eye.x, eye.y, eye.z, clearOf(cam, cam.projectionMatrix.elements));
      for (let i = 0; i < 6; i++) {
        const p = frustum.planes[i];
        if (i < 4) p.normal.toArray(this.normals, i * 3);
        this.planes[i * 4] = p.normal.x; this.planes[i * 4 + 1] = p.normal.y; this.planes[i * 4 + 2] = p.normal.z; this.planes[i * 4 + 3] = p.constant;
      }
      v.face(this.normals);
    }
    return true;
  }

  private follow(m: Model) {
    let mask = 0, changed = false;
    for (let i = 0; i < this.levels.length; i++) if (this.levels[i].o.visible) mask |= 1 << i;
    for (let i = 0; i < m.doors.length; i++) {
      const d = m.doors[i], shut = d.leaf.t === 0 && d.leaf.o.visible && (!d.floor || d.floor.visible);
      if (shut !== d.shut) { d.shut = shut; changed = true; }
    }
    if (mask === this.mask && !changed && this.built && this.floor === this.here) return;
    this.mask = mask; this.floor = this.here; this.built = true;
    let own: THREE.Object3D | null = null;
    for (const l of this.levels) if (l.s === this.here) own = l.o;
    const patches: Patch[] = [];
    for (const [k, list] of m.fixed) if (!k || k.visible) for (const p of (k && own && k !== own && m.coarse.get(k)) || list) patches.push(p);
    const cuts = ((own && m.cuts.get(own)) || []).map((c) => [c]);
    for (const d of m.doors) if (d.shut && (!own || !d.floor || d.floor === own)) {
      for (const p of d.patches) patches.push(p);
      if (d.floor === own) d.cuts.forEach((c, i) => { if (c.n) cuts[i].push(c); });
    }
    this.view.fill(patches, cuts);
    this.fresh = true; this.revision++;
  }

  hides(A: Float64Array | Float32Array, o: number) { return this.view.hides(A[o], A[o + 1], A[o + 2], A[o + 3], A[o + 4], A[o + 5]); }

  private sees(B: Float32Array, o: number) {
    const P = this.planes, x0 = B[o], y0 = B[o + 1], z0 = B[o + 2], x1 = B[o + 3], y1 = B[o + 4], z1 = B[o + 5];
    for (let i = 0; i < 24; i += 4) {
      const x = P[i], y = P[i + 1], z = P[i + 2];
      if (x * (x > 0 ? x1 : x0) + y * (y > 0 ? y1 : y0) + z * (z > 0 ? z1 : z0) + P[i + 3] < 0) return false;
    }
    return !this.view.hides(x0, y0, z0, x1, y1, z1);
  }

  private none(s: { turn: number; hidden: boolean; last: number }, B: Float32Array, n: number) {
    if (s.turn === this.turn) return s.hidden;
    s.turn = this.turn; s.hidden = true;
    if (s.last < n && this.sees(B, s.last * 6)) { s.hidden = false; return false; }
    for (let i = 0; i < n; i++) if (i !== s.last && this.sees(B, i * 6)) { s.last = i; s.hidden = false; return false; }
    return true;
  }

  judge(o: THREE.Object3D) {
    const j = this.model!.judged.get(o);
    if (j !== undefined) {
      const e = o.matrixWorld.elements, a = j.at;
      if ((o as THREE.Mesh).geometry !== j.g || e[12] !== a[0] || e[13] !== a[1] || e[14] !== a[2] || e[0] + e[2] * 3 + e[5] * 7 + e[10] * 11 !== a[3]) return -1;
      return this.none(j, j.p.boxes, j.p.n) ? 1 : 0;
    }
    const pl = o.userData.placements as { at: string; scale: string; sway?: boolean } | undefined;
    return pl?.sway ? this.bed(o as THREE.Mesh, pl) : -1;
  }

  private bed(o: THREE.Mesh, pl: { at: string; scale: string }) {
    const g = o.geometry as THREE.InstancedBufferGeometry, n = g.instanceCount;
    const A = g.attributes[pl.at] as THREE.InterleavedBufferAttribute, S = g.attributes[pl.scale] as THREE.InterleavedBufferAttribute;
    if (!A?.data || !S?.data || A.data !== S.data || n > COPIES || !(n > 0)) return -1;
    const src = A.data.array, st = A.data.stride;
    let s = this.beds.get(o);
    if (!s || s.src !== src || s.version !== A.data.version || s.n !== n) {
      if (!g.boundingBox) g.computeBoundingBox();
      const { min: lo, max: hi } = g.boundingBox!, R = Math.hypot(Math.max(-lo.x, hi.x), Math.max(-lo.z, hi.z)), e = o.matrixWorld.elements;
      const sway = swayOf(g), B = s && s.boxes.length >= n * 6 ? s.boxes : new Float32Array(n * 6);
      for (let i = 0; i < n; i++) {
        const p = i * st + A.offset, q = i * st + S.offset, x = src[p] + e[12], y = src[p + 1] + e[13], z = src[p + 2] + e[14];
        const sy = Math.abs(src[q + 1]), r = R * Math.max(Math.abs(src[q]), Math.abs(src[q + 2])) * 1.1 + sway, top = (Math.max(hi.y, 0) + 0.2) * sy, low = Math.max(-lo.y, 0) * sy;
        const down = src[q + 2] < 0 && src[q + 1] >= 0, k = i * 6;
        B[k] = x - r; B[k + 1] = y - (down ? top : low) - sway; B[k + 2] = z - r;
        B[k + 3] = x + r; B[k + 4] = y + (down ? low : top) + sway; B[k + 5] = z + r;
      }
      s = { src, version: A.data.version, n, boxes: B, turn: -1, hidden: false, last: s?.last ?? 0 };
      this.beds.set(o, s);
    }
    return this.none(s, s.boxes, n) ? 1 : 0;
  }
}

const sways = new WeakMap<THREE.BufferGeometry, number>();
function swayOf(g: THREE.BufferGeometry) {
  let s = sways.get(g);
  if (s === undefined) {
    const L = g.attributes.look as THREE.BufferAttribute | undefined;
    let most = 0;
    if (L?.array?.length) for (let i = 0; i < L.count; i++) most = Math.max(most, Math.abs(L.getX(i)));
    else most = 0.5;
    s = 0.5 + most * 4.2;
    sways.set(g, s);
  }
  return s;
}
