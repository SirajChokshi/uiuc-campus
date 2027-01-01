import { noteCuts, noteHidden } from './realism/mf-lean-indices.ts';
import { addOccluder, occlusion, type Occlusion } from '../../core/occlusion.ts';
import { calibrateTints } from './fixes/brick-albedo.ts';
import * as THREE from 'three/webgpu';
import type { CastLists, CastRun, Runs } from './casters.ts';
import { INDICES, inPieces, VERTS, whole } from './lead-facades/pieces.ts';
import { coredCaster, coredLists } from './realism/shadow-core-cast.ts';
import { follow } from '../../core/inset-mesh.ts';
import type { Clipped, Run } from '../../core/insets.ts';
import { varySteps, varyWalls } from './realism/surfaces-remap.ts';
import { markHosts } from './realism/fvl/bold-light/hosts.ts';
import { touch } from '../../core/ranges.ts';
import { compactIndices, echo, farWear, indicesFor, mirrored, narrow, part, partedTwin, type Indices } from './hillclimb/mem-bgeo.ts';
import { codeFar } from './slim/geometry.ts';

export interface Slice { attr: THREE.BufferAttribute; start: number; end: number; saved?: Indices;   replaced?: boolean;   hidden?: boolean;   cast?: Slice[];   kept?: number }
export type Owned = [id: string, slice: Slice][];
const shells = new WeakMap<THREE.BufferAttribute, THREE.BufferAttribute>();

function fill(attr: THREE.BufferAttribute, start: number, end: number, live?: ArrayLike<number>) {
  const a = attr.array as Indices;
  if (live) a.set(live, start); else a.fill(a[start], start, end);
  attr.addUpdateRange(start, end - start); attr.needsUpdate = true;
  echo(attr, start, end);
}

function show(s: Slice, off: boolean) {
  if (off === !!s.saved) return;
  if (off) { s.saved = (s.attr.array as Indices).slice(s.start, s.end); fill(s.attr, s.start, s.end); }
  else { fill(s.attr, s.start, s.end, s.saved); s.saved = undefined; }
}

export function setSlice(s: Slice, hidden: boolean) {
  if (s.end === s.start) return;
  const a = s.attr.array as Indices;
  let shell = shells.get(s.attr);
  if (s.replaced && !shell) {
    shells.set(s.attr, (shell = new THREE.BufferAttribute(a.slice(), 1)));
    shell.version = s.attr.version; shell.needsUpdate = true;
  }
  const off = hidden || !!s.replaced;
  show(s, off); noteHidden(s.attr, s);
  if (s.cast) for (const c of s.cast) if (!mirrored(s, c)) show(c, off);
  if (shell && hidden !== !!s.hidden) fill(shell, s.start, s.end, hidden ? undefined : s.saved ?? a.subarray(s.start, s.end));
  s.hidden = hidden;
}

export function keepCasting(s: Slice) {
  if (!s.cast) return;
  part(s.attr);
  for (const c of s.cast) if (c.saved) { (c.attr.array as Indices).set(c.saved, c.start); touch(c.attr, c.start, c.end - c.start); }
}

function cut(s: Slice, r: Run, now: ArrayLike<number> | undefined) {
  if (!s.saved) fill(s.attr, r.start, r.end, now);
  else if (now) s.saved.set(now, r.start - s.start);
  else s.saved.fill(s.saved[r.start - s.start], r.start - s.start, r.end - s.start);
}

export function followCuts(g: THREE.BufferGeometry, list: Owned, runs: readonly Run[] | undefined) {
  if (!runs?.length) return;
  const owner = new Map<Run, Slice>();
  for (const r of runs) {
    const s = list.find(([, q]) => q.start <= r.start && r.end <= q.end)?.[1];
    if (s) { owner.set(r, s); s.kept = Math.min(s.kept ?? r.start, r.start); }
  }
  noteCuts(g.index!, owner.keys());
  return follow(g, [...owner.keys()], (r, live) => {
    const s = owner.get(r)!, shell = shells.get(s.attr), now = live ?? undefined;
    cut(s, r, now);
    const c = partedTwin(s);
    if (c) cut(c, r, now);
    if (shell && !s.hidden) fill(shell, r.start, r.end, now);
  });
}

export interface Packed { f: Float32Array; c: Uint8Array; idx: Uint32Array; spans: [id: string, start: number, end: number][]; clipped?: Clipped }

export function boundsInto(f: Float32Array, v0: number, v1: number, out: Float64Array, k: number) {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = v0 * 10, n = v1 * 10; i < n; i += 10) {
    const x = f[i], y = f[i + 1], z = f[i + 2];
    if (x < x0) x0 = x; if (x > x1) x1 = x;
    if (y < y0) y0 = y; if (y > y1) y1 = y;
    if (z < z0) z0 = z; if (z > z1) z1 = z;
  }
  out[k] = x0; out[k + 1] = y0; out[k + 2] = z0; out[k + 3] = x1; out[k + 4] = y1; out[k + 5] = z1;
}

const spread = (v: number) => { let n = Math.max(0, Math.min(1023, Math.floor(v / 8) + 512)); n = (n | (n << 8)) & 0x00ff00ff; n = (n | (n << 4)) & 0x0f0f0f0f; n = (n | (n << 2)) & 0x33333333; return (n | (n << 1)) & 0x55555555; };
export const order = (x: number, z: number) => spread(x) | (spread(z) << 1);

function geometry(f: Float32Array, c: Uint8Array, idx: Indices, b: ArrayLike<number>, k = 0, tint?: Uint8Array) {
  const g = new THREE.BufferGeometry(), ib = new THREE.InterleavedBuffer(f, 10);
  g.setAttribute('position', new THREE.InterleavedBufferAttribute(ib, 3, 0));
  g.setAttribute('normal', new THREE.InterleavedBufferAttribute(ib, 3, 3));
  g.setAttribute('aFace', new THREE.InterleavedBufferAttribute(ib, 4, 6));
  g.setAttribute('aTint', new THREE.BufferAttribute(tint ?? calibrateTints(c), 4, true));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.boundingBox = new THREE.Box3(new THREE.Vector3(b[k], b[k + 1], b[k + 2]), new THREE.Vector3(b[k + 3], b[k + 4], b[k + 5]));
  g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
  return g;
}

function meshOf(g: THREE.BufferGeometry, mat: THREE.Material, lod: number, occludes = lod < 2) {
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = `buildings-lod${lod}`;
  mesh.castShadow = lod < 2; mesh.receiveShadow = true;
  if (occludes) addOccluder(mesh, () => shells.get(g.index!) ?? g.index!);
  mesh.matrixAutoUpdate = false;
  return mesh;
}

const vp = new THREE.Matrix4(), view = new THREE.Frustum();
const PAD = 2;

let walls: Occlusion | null = null;
function sees(b: Float64Array, k: number) {
  const P = view.planes;
  for (let i = 0; i < 6; i++) {
    const n = P[i].normal, x = n.x > 0 ? b[k + 3] : b[k], y = n.y > 0 ? b[k + 4] : b[k + 1], z = n.z > 0 ? b[k + 5] : b[k + 2];
    if (n.x * x + n.y * y + n.z * z + P[i].constant < -PAD) return false;
  }
  return !walls?.hidesBox(b[k] - 0.3, b[k + 1] - 0.3, b[k + 2] - 0.3, b[k + 3] + 0.3, b[k + 4] + 0.3, b[k + 5] + 0.3);
}

export function trim(mesh: THREE.Mesh, cuts: Uint32Array, b: Float64Array, whole = Infinity) {
  const g = mesh.geometry, last = cuts.length - 2;
  mesh.onBeforeRender = (_r, _s, cam) => {
    if ((cam as THREE.ArrayCamera).isArrayCamera) { mesh.count = 1; g.setDrawRange(0, whole); return; }
    view.setFromProjectionMatrix(vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), cam.coordinateSystem, cam.reversedDepth);
    walls = occlusion(cam);
    let i = 0, j = last;
    while (i <= last && !sees(b, i * 6)) i++;
    if (i > last) { mesh.count = 0; return; }
    while (j > i && !sees(b, j * 6)) j--;
    mesh.count = 1;
    g.setDrawRange(cuts[i], cuts[j + 1] - cuts[i]);
  };
  mesh.onAfterRender = () => { mesh.count = 1; g.setDrawRange(0, whole); };
  if (whole !== Infinity) g.setDrawRange(0, whole);
}

function trimSpans(mesh: THREE.Mesh, f: Float32Array, idx: Indices, ends: number[], least: number) {
  const runs = whole(groupSpans(f, idx, ends, least));
  if (runs) trim(mesh, runs.cuts, runs.b);
  return runs;
}

function* groupSpans(f: Float32Array, idx: Indices, ends: number[], least: number): Generator<void, Runs | undefined> {
  const cuts = [0];
  for (const e of ends) if (e - cuts[cuts.length - 1] >= least && idx.length - e >= least / 2) cuts.push(e);
  if (cuts.length < 2) return undefined;
  cuts.push(idx.length);
  const b = new Float64Array((cuts.length - 1) * 6);
  for (let i = 0, mark = 0; i + 1 < cuts.length; i++) {
    if (cuts[i] - mark > VERTS * 2) { mark = cuts[i]; yield; }
    let v0 = Infinity, v1 = 0;
    for (let k = cuts[i]; k < cuts[i + 1]; k++) { const v = idx[k]; if (v < v0) v0 = v; if (v > v1) v1 = v; }
    boundsInto(f, v0, v1 + 1, b, i * 6);
  }
  return { cuts: Uint32Array.from(cuts), b };
}

const slicesOf = (g: THREE.BufferGeometry, spans: Packed['spans'], at = 0): Owned => spans.map(([id, a, b]) => [id, { attr: g.index!, start: at + a, end: at + b }]);

export function finishTints(p: Packed) { varyWalls(p); calibrateTints(p.c, p.c); }
export function rawMesh({ f, c, idx }: Packed, mat: THREE.Material) {
  return meshOf(geometry(f, c, idx, new Float64Array(6), 0, c), mat, 0);
}

export interface Ready { tint: Uint8Array; b: Float64Array; runs?: Runs; lists?: CastLists }

export function* readyMesh(p: Packed, lod: number, shadows: boolean): Generator<void, Ready> {
  yield* varySteps(p, INDICES);
  yield;
  const nv = p.f.length / 10, tint = new Uint8Array(p.c.length), b = new Float64Array(6), part = new Float64Array(6);
  yield* inPieces(nv, VERTS, (v0, v1) => { const t = tint.subarray(v0 * 4, v1 * 4); t.set(p.c.subarray(v0 * 4, v1 * 4)); calibrateTints(t, t); });
  yield;
  boundsInto(p.f, 0, 0, b, 0);
  yield* inPieces(nv, VERTS * 2, (v0, v1) => {
    boundsInto(p.f, v0, v1, part, 0);
    for (let k = 0; k < 3; k++) { if (part[k] < b[k]) b[k] = part[k]; if (part[k + 3] > b[k + 3]) b[k + 3] = part[k + 3]; }
  });
  yield;
  const runs = yield* groupSpans(p.f, p.idx, p.spans.map((s) => s[2]), 900);
  const lists = shadows && lod < 2 && p.idx.length ? yield* coredLists(p, lod > 0 ? 1 : 0) : undefined;
  return { tint, b, runs, lists };
}

export function chunkMesh(p: Packed, mat: THREE.Material, lod: number, standIn = false, shadows = false, ready?: Ready) {
  const { tint, b, runs, lists } = ready ?? whole(readyMesh(p, lod, shadows));
  const g = geometry(p.f, p.c, p.idx, b, 0, tint), mesh = meshOf(g, mat, lod, lod < 2 && !standIn);
  if (runs) trim(mesh, runs.cuts, runs.b);
  const slices = slicesOf(g, p.spans);
  const cast: CastRun[] = [];
  if (lists) coredCaster(mesh, p, runs ?? { cuts: Uint32Array.of(0, p.idx.length), b }, lod > 0 ? 1 : 0, cast, lists).forEach((l, i) => { slices[i][1].cast = l; });
  const apart = compactIndices(mesh, slices, cast, p.clipped?.runs);
  if (p.clipped) {
    for (const c of apart) followCuts(c.g, [['', c.s]], [c.run]);
    followCuts(g, slices, p.clipped.runs);
  }
  return { mesh, slices };
}

const NO_IDX = new Uint32Array(0);
interface Member { p: Packed; idx: Indices; key: number }
interface Batch { members: Set<Member>; mesh?: THREE.Mesh; drop?: () => void; stale: number }

export class FarBatches {
  private batches = new Map<string, Batch>();
  private root = new THREE.Group();
  private mat: THREE.Material;
  private side: number;
  private hold: (s: Owned) => () => void;
  private made?: (g: THREE.BufferGeometry) => void;
  private wear = farWear();

  constructor(scene: THREE.Object3D, mat: THREE.Material, side: number, hold: (s: Owned) => () => void, made?: (g: THREE.BufferGeometry) => void) {
    this.mat = mat; this.side = side; this.hold = hold; this.made = made;
    this.root.name = 'buildings.far';
    scene.add(this.root);
  }

  add(i: number, j: number, p: Packed) {
    const k = `${Math.floor(i / this.side)}_${Math.floor(j / this.side)}`;
    let B = this.batches.get(k);
    if (!B) this.batches.set(k, (B = { members: new Set(), stale: 0 }));
    const m: Member = { p, idx: narrow(p.idx, p.f.length / 10), key: order(i * 256, j * 256) }, batch = B, drop = codeFar(p);
    if (m.idx !== p.idx) p.idx = NO_IDX;
    batch.members.add(m); batch.stale ||= 1;
    return () => { batch.members.delete(m); batch.stale ||= 1; drop(); };
  }

  flush(now: boolean) {
    let spent = false;
    for (const [k, B] of this.batches) {
      if (!B.stale || spent) continue;
      if (!now && B.stale++ < 8) continue;
      B.stale = 0;
      spent = !now;
      if (B.mesh) { B.drop!(); this.root.remove(B.mesh); B.mesh.geometry.dispose(); B.mesh = B.drop = undefined; }
      if (!B.members.size) { this.batches.delete(k); continue; }
      const list = [...B.members].sort((a, b) => a.key - b.key);
      let nv = 0, ni = 0;
      for (const { p, idx } of list) { nv += p.f.length / 10; ni += idx.length; }
      const f = new Float32Array(nv * 10), c = new Uint8Array(nv * 4), idx = indicesFor(ni, nv), ends: number[] = [], spans: Packed['spans'] = [], runs: Run[] = [];
      let v = 0, n = 0;
      for (const { p, idx: pi } of list) {
        const pf = p.f;
        f.set(pf, v * 10); c.set(p.c, v * 4);
        for (let q = 0; q < pi.length; q++) idx[n + q] = pi[q] + v;
        for (const [id, a, b] of p.spans) spans.push([id, n + a, n + b]);
        for (const r of p.clipped?.runs ?? []) runs.push({ cut: r.cut, start: n + r.start, end: n + r.end });
        v += pf.length / 10; n += pi.length; ends.push(n);
      }
      const b = new Float64Array(6);
      boundsInto(f, 0, nv, b, 0);
      const g = geometry(f, c, idx, b);
      this.wear(g, spans);
      markHosts(g, idx, spans);
      B.mesh = meshOf(g, this.mat, 2);
      trimSpans(B.mesh, f, idx, ends, 3000);
      const held = slicesOf(g, spans);
      followCuts(g, held, runs);
      B.drop = this.hold(held);
      this.made?.(g);
      this.root.add(B.mesh);
    }
  }
}
