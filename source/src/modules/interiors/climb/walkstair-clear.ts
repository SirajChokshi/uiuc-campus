
import * as THREE from 'three/webgpu';
import type { Polygon, XZ } from '../../../core/data.ts';
import { ownOrder } from '../../../core/batches.ts';
import { seatDone, seatJob } from '../../../core/seat-keep.ts';
import { carve, carving, prisms, type Carve, type Prism } from '../carve.ts';
import { inPoly, overlaps, rectOf, type Rect } from '../geom.ts';
import type { HeroSpec } from '../hero-spec.ts';
import { cornerOf, dropRest, follow, piece, readable, rest, triCount, type Corner } from '../hillclimb/walkin-leaf-cut.ts';
import type { Plan } from '../plan.ts';
import { floorOf } from '../sc-fill/spec.ts';
import { fittedOf } from './beside-plan.ts';
import { coredOf, endsOn } from './staircore-plan.ts';
import { coreDoor, coresOf } from './staircore-spec.ts';
import { tallOf } from './tall-plan.ts';
import { authoredStairs } from './walkstair-authored.ts';
import { landOf } from './walkstair-fit.ts';
import { lowCuts, outCuts, sunkCuts, wellsOn } from './walkstair-plan.ts';
import { beyond, walksOf } from './walkstair-spec.ts';

const WALL = 0.08, FLOOR = 0.02, CEILING = 0.02;
const KEEP = 0.3;
const BESIDE = 1.2;
const GRID = 2;
const LONG = 3;
const FLIGHT = /flight|tread|riser|stringer|stair|atrium|drum|handrail|core_?door/i;
const OPEN = /atrium|drum|void/i, STAIR = /stair/i;
const box = (at: XZ, n: XZ, a0: number, a1: number, h: number): Polygon => {
  const q = (a: number, s: number): XZ => [at[0] + n[0] * a - n[1] * s, at[1] + n[1] * a + n[0] * s];
  return [[q(a0, -h), q(a1, -h), q(a1, h), q(a0, h)]];
};

function rims(p: Polygon, lo: number, hi: number): Prism[] {
  const out: Prism[] = [];
  for (const ring of p) for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 1e-3) continue;
    const q = box(a, [(b[0] - a[0]) / l, (b[1] - a[1]) / l], -WALL, l + WALL, WALL)[0];
    out.push({ ring: q, box: rectOf(q), lo, hi });
  }
  return out;
}

interface Space { C: Carve; cells: Map<number, Prism[]>; keep: Map<number, Prism[]> }
const key = (i: number, j: number) => (i + 20000) * 40000 + (j + 20000);

export function clearSpace(spec: HeroSpec, plan: Plan, y: number, also: readonly Prism[] = []): Carve | null {
  const W = (p: Polygon) => plan.frame.polyToWorld(p), list: Prism[] = [], keep: Prism[] = [];
  const rect = (r: Rect): Polygon => W([[[r.x0, r.z0], [r.x1, r.z0], [r.x1, r.z1], [r.x0, r.z1]]]);
  for (const r of plan.rooms) {
    if (!(r.poly?.[0]?.length > 2) || r.kind === 'reserved') continue;
    const poly = W(r.poly), hi = y + Math.max(2, r.h) - CEILING;
    list.push(...prisms(poly, y + FLOOR, hi));
    keep.push(...rims(poly, y + FLOOR, hi));
  }
  if (!list.length) return null;
  const hold = (p: Polygon, lo: number, hi: number, pad = KEEP) => { if (p[0]?.length > 2) keep.push(...prisms(p, lo, hi, pad)); };
  const tall = tallOf(plan.floor);
  for (const t of tall?.rooms ?? []) hold(t.poly, y - 5, y + 20, KEEP + 0.2);
  for (const w of wellsOn(plan.floor)) hold([w.well], y - 10, y + 10);
  for (const w of walksOf(spec)) {
    const lo = Math.min(w.y, w.hop.at.y) - 1, hi = Math.max(w.y, w.hop.at.y) + w.height + 1;
    hold([w.well], lo, hi);
    hold(box(beyond(w, 0), w.n, -1, 0.6, w.width / 2 + 0.3), y - 1, y + w.height + 0.5, 0);
    if (w.level) hold([landOf(w)], y - 1, y + w.height + 0.5, 0);
  }
  for (const s of authoredStairs(spec)) hold(s.poly, s.lo - 0.5, s.hi + 0.5);
  for (const s of spec.stairs) if (s.well) hold(s.well, Math.min(s.at.y, s.to.y) - 0.5, Math.max(s.at.y, s.to.y) + 3);
  for (const c of coresOf(spec)) hold(c.outline, y - 5, y + 20);
  for (const c of coresOf(spec)) for (const r of c.rooms) hold(r.room.polygon, c.lo - 0.5, c.hi + 0.5);
  for (const p of coredOf(plan.floor)?.held ?? []) hold(p, y - 5, y + 20);
  for (const e of endsOn(plan.floor)) for (const p of e.wells) hold(p, y - 5, y + 20);
  const door = (at: XZ, n: XZ, width: number, at0: number) => {
    const h = Math.max(0.8, width / 2 + 0.3);
    hold(box(at, n, -1.5, h, h), at0 - 0.5, at0 + 3, 0);
  };
  for (const k of spec.hops) {
    const d = coreDoor(k), [x, z] = k.at.at;
    if (d) door(d.at, d.n, d.width, k.at.y);
    else if (k.kind === 'door') hold([[[x - 0.8, z - 0.8], [x + 0.8, z - 0.8], [x + 0.8, z + 0.8], [x - 0.8, z + 0.8]]], k.at.y - 0.5, k.at.y + 3, 0);
  }
  for (const d of coredOf(plan.floor)?.doors ?? []) door(d.at, d.n, d.width, y);
  for (const p of fittedOf(plan.floor)?.outlines ?? []) hold(p, y - 0.5, y + 20);
  for (const r of [...outCuts(plan), ...sunkCuts(plan)]) hold(rect(r), y - 5, y + 20);
  for (const q of lowCuts(plan)) hold(rect(q.r), y + q.clear, y + 20);
  for (const l of spec.levels) for (const r of l.rooms) {
    const lo = Math.min(r.y, r.spot.y), hi = r.y + Math.max(2, r.h);
    const name = `${r.room.kind} ${r.room.name ?? ''}`;
    if (Math.abs(lo - y) < BESIDE || floorOf(spec, l.level) === plan.floor.level || OPEN.test(name) || STAIR.test(name)) hold(r.room.polygon, lo - 0.3, hi + 0.3);
  }
  keep.push(...also);
  const C = carving(list)!;
  return carving(list, keep.filter((k) => k.hi > C.lo && k.lo < C.hi && overlaps(k.box, C.all)).map((zone) => ({ zone, prisms: [] })));
}

function grid(list: Prism[]) {
  const cells = new Map<number, Prism[]>();
  for (const q of list) for (let i = Math.floor(q.box.x0 / GRID); i <= Math.floor(q.box.x1 / GRID); i++) for (let j = Math.floor(q.box.z0 / GRID); j <= Math.floor(q.box.z1 / GRID); j++) {
    const k = key(i, j), l = cells.get(k);
    if (l) l.push(q); else cells.set(k, [q]);
  }
  return cells;
}

function inside(S: Space, x: number, y: number, z: number) {
  if (y < S.C.lo || y > S.C.hi) return false;
  const k = key(Math.floor(x / GRID), Math.floor(z / GRID)), has = (q: Prism) => y >= q.lo && y <= q.hi && inPoly([q.ring], x, z);
  return !!S.cells.get(k)?.some(has) && !S.keep.get(k)?.some(has);
}

function near(cells: Map<number, Prism[]>, x0: number, z0: number, x1: number, z1: number, out: Set<Prism>) {
  out.clear();
  for (let i = Math.floor(x0 / GRID); i <= Math.floor(x1 / GRID); i++) for (let j = Math.floor(z0 / GRID); j <= Math.floor(z1 / GRID); j++) {
    const l = cells.get(key(i, j));
    if (l) for (const q of l) if (q.box.x1 >= x0 && q.box.x0 <= x1 && q.box.z1 >= z0 && q.box.z0 <= z1) out.add(q);
  }
  return out;
}

type Any = THREE.Mesh & { isInstancedMesh?: boolean; isSkinnedMesh?: boolean; isBatchedMesh?: boolean };
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0), ONE = new THREE.Matrix4();

export class Clear {
  private S: Space | null;
  private todo: Any[] = [];
  private seen = new WeakMap<THREE.Object3D, THREE.BufferGeometry>();
  private undo: (() => void)[] = [];
  private rests: THREE.BufferGeometry[] = [];
  private sides: { m: Any; side: Any }[] = [];
  private run: Generator<void> | null = null;
  private job = () => this.step();
  private live = true;
  private root: THREE.Object3D | null = null;
  private generated: boolean;
  cut = 0;

  constructor(C: Carve | null, generated = false) { this.generated = generated; this.S = C && { C, cells: grid(C.prisms), keep: grid(C.zones.map((z) => z.zone)) }; }
  holds(x: number, y: number, z: number) { return !!this.S && inside(this.S, x, y, z); }
  get busy() { return !!this.run || this.todo.length > 0; }

  add(root: THREE.Object3D) {
    if (!this.S || !this.live) return;
    this.root = root;
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      if (!(o as Any).isMesh || this.seen.get(o) === (o as Any).geometry) return;
      this.seen.set(o, (o as Any).geometry);
      this.todo.push(o as Any);
    });
    if (this.todo.length) seatJob(this.job);
  }

  follow() {
    for (const g of this.rests) follow(g);
    for (const { m, side } of this.sides) side.material = m.material;
  }

  step() {
    if (!this.live) return false;
    if (this.run) { if (this.run.next().done) this.run = null; return true; }
    const m = this.todo.pop();
    if (!m) return false;
    this.run = this.mesh(m);
    return true;
  }

  private *mesh(m: Any) {
    const S = this.S!, g = m.geometry;
    if (!g?.attributes.position || m.isSkinnedMesh || m.isBatchedMesh || Array.isArray(m.material) || m.name === 'casters') return;
    for (let o: THREE.Object3D | null = m; o && o !== this.root; o = o.parent) {
      if (this.generated) { if ('detailOf' in o) return; continue; }
      if (FLIGHT.test(typeof o.userData.name === 'string' ? o.userData.name : o.name) || o.name.startsWith('hinge:')) return;
    }
    if (!g.boundingBox) g.computeBoundingBox();
    const I = m.isInstancedMesh ? (m as THREE.InstancedMesh) : null, world = m.matrixWorld.clone();
    if (I && I.count !== 1) { yield* this.instances(I); return; }
    if (I) { I.getMatrixAt(0, ONE); world.multiply(ONE); }
    const c = yield* this.carve(g, world);
    if (!c || m.geometry !== g || !this.live) return;
    const now = rest(c.src, c.gone);
    for (const [k, a] of c.extra) now.setAttribute(k, a);
    m.geometry = now;
    this.seen.set(m, now);
    this.rests.push(now);
    const side = c.kept.length ? this.side(m, c.src, [], c.kept, c.extra, I && 0) : null;
    this.cut += c.gone.size;
    this.undo.push(() => {
      if (m.geometry === now) m.geometry = g;
      dropRest(now);
      side?.();
    });
  }

  private side(m: Any, src: THREE.BufferGeometry, tris: number[], kept: Corner[], extra: [string, THREE.BufferAttribute][], copy: number | null) {
    const h = piece(src, tris, kept);
    for (const [k, a] of extra) h.setAttribute(k, a);
    const I = copy === null ? null : (m as THREE.InstancedMesh);
    let side: THREE.Mesh;
    if (I) {
      const k = new THREE.InstancedMesh(h, m.material, 1);
      I.getMatrixAt(copy!, ONE); k.setMatrixAt(copy!, ONE);
      if (I.instanceColor) { const c = new THREE.Color(); I.getColorAt(copy!, c); k.setColorAt(copy!, c); }
      k.computeBoundingSphere();
      side = k;
    } else side = new THREE.Mesh(h, m.material);
    side.name = `${m.name}:clear`;
    side.castShadow = m.castShadow; side.receiveShadow = m.receiveShadow; side.renderOrder = m.renderOrder; side.layers.mask = m.layers.mask;
    side.matrixAutoUpdate = false;
    side.userData = { ...m.userData, noOcclude: true };
    this.seen.set(side, h);
    this.sides.push({ m, side });
    m.add(side);
    return () => {
      side.removeFromParent();
      if (I) (side as THREE.InstancedMesh).dispose();
      for (const [k] of extra) side.geometry.deleteAttribute(k);
      side.geometry.dispose();
    };
  }

  private *carve(g: THREE.BufferGeometry, world: THREE.Matrix4) {
    const S = this.S!, b = g.boundingBox!.clone().applyMatrix4(world);
    if (b.max.y < S.C.lo || b.min.y > S.C.hi || !overlaps({ x0: b.min.x, z0: b.min.z, x1: b.max.x, z1: b.max.z }, S.C.all)) return null;
    const extra: [string, THREE.BufferAttribute][] = [];
    let src = g;
    for (const [k, a] of Object.entries(g.attributes)) if ((a as THREE.InstancedBufferAttribute).isInstancedBufferAttribute) extra.push([k, a as THREE.BufferAttribute]);
    if (extra.length) {
      src = new THREE.BufferGeometry();
      for (const [k, a] of Object.entries(g.attributes)) if (!(a as THREE.InstancedBufferAttribute).isInstancedBufferAttribute) src.setAttribute(k, a);
      src.setIndex(g.index); src.boundingBox = g.boundingBox; src.boundingSphere = g.boundingSphere; src.name = g.name;
      src.setDrawRange(g.drawRange.start, g.drawRange.count);
    }
    if (!readable(src)) return null;
    const P = g.attributes.position, n = triCount(g), v = new THREE.Vector3(), T = new Float64Array(9), gone = new Set<number>(), kept: Corner[] = [];
    const W = new Float32Array(P.count * 3);
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(world);
      W[i * 3] = v.x; W[i * 3 + 1] = v.y; W[i * 3 + 2] = v.z;
      if (i % 4000 === 3999) yield;
    }
    const rooms = new Set<Prism>(), holds = new Set<Prism>(), C: Carve = { all: S.C.all, lo: S.C.lo, hi: S.C.hi, prisms: [], zones: [] };
    for (let t = 0; t < n; t++) {
      if (t % 1000 === 999) yield;
      for (let k = 0; k < 3; k++) { const i = cornerOf(g, t * 3 + k) * 3; T[k * 3] = W[i]; T[k * 3 + 1] = W[i + 1]; T[k * 3 + 2] = W[i + 2]; }
      const lo = Math.min(T[1], T[4], T[7]), hi = Math.max(T[1], T[4], T[7]);
      if (hi < C.lo || lo > C.hi) continue;
      const x0 = Math.min(T[0], T[3], T[6]), x1 = Math.max(T[0], T[3], T[6]), z0 = Math.min(T[2], T[5], T[8]), z1 = Math.max(T[2], T[5], T[8]);
      if (!near(S.cells, x0, z0, x1, z1, rooms).size) continue;
      C.prisms = [...rooms];
      C.zones = [];
      for (const zone of near(S.keep, x0, z0, x1, z1, holds)) if (zone.hi >= lo && zone.lo <= hi) C.zones.push({ zone, prisms: [] });
      const left = carve(C, T, 0, 1, 2);
      if (!left) continue;
      gone.add(t);
      for (const f of left) for (let k = 1; k + 1 < f.length; k++) for (const c of [f[0], f[k], f[k + 1]]) kept.push({ t, w: [1 - c[3] - c[4], c[3], c[4]] });
      yield;
    }
    return gone.size ? { src, extra, gone, kept } : null;
  }

  private *instances(m: THREE.InstancedMesh) {
    const S = this.S!, g = m.geometry, B = g.boundingBox!, c = B.getCenter(new THREE.Vector3()), v = new THREE.Vector3(), a = new THREE.Matrix4(), was: [number, THREE.Matrix4][] = [];
    const hide = (i: number, q: THREE.Matrix4) => { was.push([i, q.clone()]); m.setMatrixAt(i, ZERO); };
    const long: number[] = [], size = B.getSize(new THREE.Vector3());
    ownOrder(m);
    for (let i = 0; i < m.count; i++) {
      m.getMatrixAt(i, a);
      v.copy(c).applyMatrix4(a).applyMatrix4(m.matrixWorld);
      const e = a.elements, span = Math.max(size.x * Math.hypot(e[0], e[1], e[2]), size.z * Math.hypot(e[8], e[9], e[10]), size.y * Math.hypot(e[4], e[5], e[6]));
      if (span > LONG) { long.push(i); continue; }
      if (inside(S, v.x, v.y, v.z)) hide(i, a);
    }
    const sides: (() => void)[] = [];
    this.cut += was.length;
    if (was.length) { m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.needsUpdate = true; }
    this.undo.push(() => {
      ownOrder(m);
      for (const [i, q] of was) {
        if (this.generated) { m.getMatrixAt(i, a); if (a.determinant() !== 0) continue; }
        m.setMatrixAt(i, q);
      }
      if (was.length) { m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.needsUpdate = true; }
      for (const f of sides) f();
    });
    const n = triCount(g);
    for (const i of long) {
      ownOrder(m);
      m.getMatrixAt(i, a);
      const q = a.clone(), cut = yield* this.carve(g, m.matrixWorld.clone().multiply(q));
      if (!this.live) return;
      if (!cut) continue;
      const tris: number[] = [];
      for (let t = 0; t < n; t++) if (!cut.gone.has(t)) tris.push(t);
      ownOrder(m);
      if (tris.length || cut.kept.length) sides.push(this.side(m, cut.src, tris, cut.kept, cut.extra.map(([k, x]) => [k, only(x, i)]), i));
      hide(i, q);
      m.instanceMatrix.clearUpdateRanges();
      m.instanceMatrix.needsUpdate = true;
      this.cut++;
      yield;
    }
  }

  end() {
    this.live = false;
    seatDone(this.job);
    this.run = null; this.todo = [];
    for (const u of this.undo.splice(0).reverse()) u();
    this.rests = []; this.sides = []; this.root = null;
    this.seen = new WeakMap();
    this.cut = 0;
  }
}

function only(a: THREE.BufferAttribute, i: number) {
  const b = new THREE.InstancedBufferAttribute(a.array.slice(i * a.itemSize, (i + 1) * a.itemSize), a.itemSize, a.normalized);
  b.name = a.name; b.gpuType = a.gpuType;
  return b;
}
