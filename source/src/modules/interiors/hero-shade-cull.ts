
import * as THREE from 'three/webgpu';
import { Spread, flattenShade, type CoverRef, type GridData, type RunsData, type ShadeJob, type ShadeOut } from './hero-flatten.ts';
import { Pack } from './hero-pack.ts';
import type { HeroLevel, HeroSpec } from './hero-spec.ts';

const SLACK = 0.3, SPREAD = 0.025;
const DRIFT = 0.9998;
const LEAST = 4000;
const GAP = 18000;

export function shades(c: ArrayLike<number>, ci: number, r: ArrayLike<number>, ri: number, to: { x: number; y: number; z: number }) {
  const far = Math.max(0, c[ci] - r[ri + 3], r[ri] - c[ci + 3], c[ci + 1] - r[ri + 4], c[ci + 2] - r[ri + 5], r[ri + 2] - c[ci + 5]), pad = SLACK + SPREAD * far;
  let t0 = 0, t1 = Infinity;
  for (let a = 0; a < 3; a++) {
    const lo = r[ri + a] - pad, hi = r[ri + a + 3] + pad, c0 = c[ci + a], c1 = c[ci + a + 3], d = a === 0 ? -to.x : a === 1 ? -to.y : -to.z;
    if (d > -1e-6 && d < 1e-6) { if (c1 < lo || c0 > hi) return false; continue; }
    const u = (lo - c1) / d, v = (hi - c0) / d;
    t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v));
    if (t0 > t1) return false;
  }
  return true;
}

function gridOf(L: HeroLevel[]): GridData {
  const x0 = Math.min(...L.map((l) => l.box.x0)), z0 = Math.min(...L.map((l) => l.box.z0));
  const w = Math.max(1, Math.max(...L.map((l) => l.box.x1)) - x0), d = Math.max(1, Math.max(...L.map((l) => l.box.z1)) - z0);
  const s = Math.max(6, Math.sqrt((w * d) / 100));
  const y0 = Math.min(...L.map((l) => l.low)) - 1;
  const h = Math.max(...L.map((l) => l.y + l.floor.height)) + 1 - y0;
  const sy = Math.max(1, h / 40);
  return { x0, z0, y0, s, sy, nx: Math.ceil(w / s), nz: Math.ceil(d / s), ny: Math.ceil(h / sy) };
}

interface Reach { b: Float32Array }

const none = -1;
const owner = new WeakMap<THREE.Object3D, number>();
export function levelIndex(o: THREE.Object3D | null) {
  for (; o; o = o.parent) { const i = owner.get(o); if (i !== undefined) return i; }
  return none;
}
const topOf = (o: THREE.Object3D) => { while (o.parent?.parent) o = o.parent; return o; };
function shown(o: THREE.Object3D, top: THREE.Object3D) {
  for (let p: THREE.Object3D | null = o; p && p !== top; p = p.parent) if (!p.visible) return false;
  return true;
}

interface Build { reach: Map<number, Reach>; anchors: [number, THREE.Object3D][];   fixed: THREE.Object3D | null }

const B = new THREE.Box3(), I = new THREE.Matrix4(), M = new THREE.Matrix4();
function cover(s: Spread, m: THREE.Mesh, later: (m: THREE.Mesh) => void) {
  const g = m.geometry, P = g.attributes.position as THREE.BufferAttribute | undefined;
  if (!P?.array) return;
  if (!g.boundingBox) g.computeBoundingBox();
  const im = m as THREE.InstancedMesh, put = () => { if (!B.isEmpty()) s.add(B.min.x, B.min.y, B.min.z, B.max.x, B.max.y, B.max.z); };
  if (im.isInstancedMesh) {
    for (let i = 0; i < im.count; i++) { im.getMatrixAt(i, I); B.copy(g.boundingBox!).applyMatrix4(M.multiplyMatrices(m.matrixWorld, I)); put(); }
    return;
  }
  B.copy(g.boundingBox!).applyMatrix4(m.matrixWorld);
  if (B.isEmpty() || (B.max.x - B.min.x < s.G.s && B.max.z - B.min.z < s.G.s)) put(); else later(m);
}

class Site {
  readonly G: GridData;
  private L: HeroLevel[];
  builds: Build[] = [];
  private people = new Map<number, Reach>();
  private dir = new THREE.Vector3(); private next = new THREE.Vector3();
  private seen: Uint8Array; private was: Uint8Array;
  private top: THREE.Object3D | null = null;
  private lit: Reach[] = [];
  all = true; changed = true; turn = 0;

  constructor(spec: HeroSpec) {
    this.L = spec.levels; this.G = gridOf(spec.levels);
    this.seen = new Uint8Array(this.L.length); this.was = new Uint8Array(this.L.length);
    spec.levels.forEach((l, i) => {
      const s = new Spread(this.G);
      for (const r of l.rooms) s.add(r.box.x0, Math.min(r.y, r.spot.y), r.box.z0, r.box.x1, Math.min(r.y, r.spot.y) + 2.4, r.box.z1);
      this.people.set(i, s.done());
    });
  }

  private here(b: Build, top: THREE.Object3D) { const n = b.anchors[0]?.[1] ?? b.fixed; return !!n && n.parent !== null && topOf(n) === top; }

  follow(caster: THREE.Object3D, at: HeroLevel, to: { x: number; y: number; z: number } | undefined) {
    const len = to ? Math.sqrt(to.x * to.x + to.y * to.y + to.z * to.z) : 0, top = topOf(caster), seen = this.seen;
    let all = !(len > 0.5 && to!.y > 0), hidden = false;
    seen.fill(0);
    if (!all) for (const b of this.builds) if (this.here(b, top)) for (let k = 0; k < b.anchors.length; k++) {
      const a = b.anchors[k];
      if (seen[a[0]] < 2) seen[a[0]] = shown(a[1], top) ? 2 : 1;
    }
    for (let i = 0; i < seen.length; i++) { if (this.L[i] === at) seen[i] = 2; else if (seen[i] === 1) hidden = true; }
    all ||= !hidden;
    if (all) { if (!this.all) { this.all = true; this.turn++; } return; }
    const next = this.next.set(to!.x / len, to!.y / len, to!.z / len);
    if (!this.all && !this.changed && top === this.top && this.dir.dot(next) > DRIFT) {
      let same = true;
      for (let i = 0; i < seen.length && same; i++) same = seen[i] === this.was[i];
      if (same) return;
    }
    this.all = false; this.changed = false; this.top = top; this.turn++;
    this.dir.copy(next); this.was.set(seen); this.lit = [];
    for (const [i, r] of this.people) if (seen[i] !== 1) this.lit.push(r);
    for (const b of this.builds) if (this.here(b, top)) for (const [i, r] of b.reach) if (i === none || seen[i] !== 1) this.lit.push(r);
  }

  wants(level: number, c: Float32Array, ci: number) {
    if (this.all || level === none || this.seen[level] !== 1) return true;
    for (const { b } of this.lit) {
      if (b.length === 6 || !shades(c, ci, b, 0, this.dir)) continue;
      for (let o = 6; o < b.length; o += 6) if (shades(c, ci, b, o, this.dir)) return true;
    }
    return false;
  }
}

const sites = new WeakMap<object, Site>(), builds = new WeakMap<object, Site>();

export function markLevels(spec: HeroSpec, group: THREE.Object3D, nodes: Map<number, THREE.Object3D>, ms: THREE.Mesh[]): { dispose(): void } {
  const P = new Pack(), b = planLevels(spec, group, nodes, ms, P);
  return b.take(b.plan?.covers.length ? flattenShade({ ...b.plan, sets: [], origin: spec.origin, series: P.series, index: P.index }).covers : []);
}

export function planLevels(spec: HeroSpec, group: THREE.Object3D, nodes: Map<number, THREE.Object3D>, ms: THREE.Mesh[], P: Pack): { plan: Pick<ShadeJob, 'covers' | 'grid' | 'least'> | null; take(covers: ShadeOut['covers']): { dispose(): void } } {
  if (spec.levels.length < 2) return { plan: null, take: () => ({ dispose() {} }) };
  let site = sites.get(spec.levels);
  if (!site) sites.set(spec.levels, (site = new Site(spec)));
  const S = site, b: Build = { reach: new Map(), anchors: [], fixed: null }, spread = new Map<number, Spread>(), covers: CoverRef[] = [];
  for (const [lv, n] of nodes) { const i = spec.levels.findIndex((l) => l.level === lv); if (i >= 0) { owner.set(n, i); b.anchors.push([i, n]); } }
  for (const m of ms) {
    const mat = m.material as THREE.MeshStandardMaterial;
    if (!m.receiveShadow && mat.transparent) continue;
    const i = levelIndex(m);
    if (i === none) b.fixed ??= m;
    let s = spread.get(i);
    if (!s) spread.set(i, (s = new Spread(S.G)));
    cover(s, m, () => covers.push({ ...P.shape(m.geometry), l: i, at: m.matrixWorld.toArray() }));
  }
  return {
    plan: { covers, grid: S.G, least: LEAST },
    take(got) {
      for (const [i, o] of got) spread.get(i)!.merge(o);
      for (const [i, s] of spread) b.reach.set(i, s.done());
      S.builds.push(b); S.changed = true; builds.set(group, S);
      return { dispose() { S.builds = S.builds.filter((x) => x !== b); S.changed = true; } };
    },
  };
}

class Runs {
  private S: Site; private g: THREE.BufferGeometry;
  private level: Int32Array; private start: Uint32Array; private box: Float32Array;
  private base: Uint32Array; private pristine = true;
  private on: Uint8Array; private want: Uint8Array;
  from = 0; count: number;
  private turn = -1;

  constructor(S: Site, g: THREE.BufferGeometry, level: Int32Array, start: Uint32Array, box: Float32Array, idx: Uint32Array) {
    this.S = S; this.g = g; this.level = level; this.start = start; this.box = box; this.base = idx; this.count = idx.length;
    this.on = new Uint8Array(level.length).fill(1); this.want = new Uint8Array(level.length);
  }

  update(caster: THREE.Object3D, at: HeroLevel, to: THREE.Vector3 | undefined) {
    this.S.follow(caster, at, to);
    if (this.turn === this.S.turn) return false;
    this.turn = this.S.turn;
    let same = true;
    for (let k = 0; k < this.want.length; k++) { this.want[k] = this.S.wants(this.level[k], this.box, k * 6) ? 1 : 0; same &&= this.want[k] === this.on[k]; }
    if (same) return false;
    [this.on, this.want] = [this.want, this.on];
    this.lay();
    return true;
  }

  private lay() {
    const { start, on, g } = this, attr = g.index!, idx = attr.array as Uint32Array;
    let a = -1, z = 0, used = 0;
    for (let k = 0; k < on.length; k++) if (on[k]) { if (a < 0) a = start[k]; z = start[k + 1]; used += z - start[k]; }
    if (used === idx.length || (used && z - a - used <= GAP && this.pristine)) {
      if (!this.pristine) { idx.set(this.base); this.send(); this.pristine = true; }
      this.from = used === idx.length ? 0 : a; this.count = used === idx.length ? idx.length : z - a;
      return;
    }
    if (!used) { this.from = this.count = 0; return; }
    if (this.base === idx) this.base = idx.slice();
    let o = 0;
    for (let k = 0; k < on.length; k++) if (on[k]) { idx.set(this.base.subarray(start[k], start[k + 1]), o); o += start[k + 1] - start[k]; }
    this.pristine = false; this.from = 0; this.count = o;
    this.send();
  }
  private send() { this.g.index!.needsUpdate = true; }
}

const runs = new WeakMap<THREE.BufferGeometry, Runs>();

export const gridFor = (group: THREE.Object3D | undefined) => { const S = group && builds.get(group); return S ? { grid: S.G, least: LEAST } : null; };

export function keepRuns(group: THREE.Object3D | undefined, g: THREE.BufferGeometry, r: RunsData | null, idx: Uint32Array) {
  const S = r && group && builds.get(group);
  if (S) runs.set(g, new Runs(S, g, r!.level, r!.start, r!.box, idx));
}

export function drawRuns(g: THREE.BufferGeometry) {
  const r = runs.get(g);
  if (!r) return true;
  g.drawRange.start = r.from; g.drawRange.count = r.count;
  return r.count > 0;
}

export function cullRuns(casters: THREE.Mesh[], at: HeroLevel, toSun: THREE.Vector3 | undefined) {
  let moved = false;
  for (let i = 0; i < casters.length; i++) if (runs.get(casters[i].geometry)?.update(casters[i], at, toSun)) moved = true;
  return moved;
}
