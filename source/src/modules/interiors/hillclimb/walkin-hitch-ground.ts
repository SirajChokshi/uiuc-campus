import * as THREE from 'three/webgpu';
import type { Carve } from '../carve.ts';
import { clearingOf, prepared } from '../clearing.ts';
import type { Steps } from '../hero-pace.ts';
import { fittingOf } from '../hero-site.ts';
import { lower, type Wide } from './walkin-dh-ground-slot.ts';
import type { HeroSpec } from '../hero-spec.ts';

type Kept = { at: number; n: number };
type Layer = InstanceType<typeof prepared.Layer>;
type Open = { [K in keyof Layer]: Layer[K] } & {
  src: THREE.Mesh; C: Carve; woven?: THREE.InterleavedBuffer | null; out: THREE.Mesh<THREE.InstancedBufferGeometry>; geo: THREE.BufferGeometry | null; version: number; span: string;
  blanked: Map<number, [number, number, number]>; seen: Map<number, unknown>; laid: number; attrs: [string, THREE.BufferAttribute][];
  lookup(P: Float32Array, a: number, b: number, c: number): Kept | null;
  relaid(g: THREE.BufferGeometry): void; reset(g: THREE.BufferGeometry): void; build(live: Kept[]): void;
};
interface Plan { ix: THREE.BufferAttribute; version: number; laid: number; to: number; hits: number[] }

const ID = new THREE.Matrix4();
const CHUNK = 30000, CUTS = 24, VERTS = 60000;

function layersIn(scene: THREE.Object3D, named: RegExp) {
  const out: THREE.Mesh[] = [];
  const find = (o: THREE.Object3D, depth: number) => {
    for (const c of o.children) {
      const m = c as THREE.Mesh;
      if (!m.isMesh) { if (depth) find(c, depth - 1); } else if (named.test(m.name) && !(m as THREE.InstancedMesh).isInstancedMesh && m.matrixWorld.equals(ID)) out.push(m);
    }
  };
  find(scene, 1);
  return out;
}

interface Sides { geo: THREE.BufferGeometry; laid: number; of: Uint8Array }
const plans = new WeakMap<Open, Plan>(), sides = new WeakMap<Open, Sides>();

function follow(L: Open) {
  const g = L.src.geometry;
  if (g !== L.geo) { L.geo = g; L.version = -1; L.blanked.clear(); L.seen.clear(); L.reset(g); }
  if (!g.index || !L.attrs.length) return false;
  const laid = (L.woven ?? L.attrs[0][1]).version;
  if (laid !== L.laid) { L.relaid(g); L.laid = laid; }
  return true;
}

function mark(C: Carve, P: Float32Array, of: Uint8Array, from: number, to: number) {
  const { x0, x1, z0, z1 } = C.all, lo = C.lo, hi = C.hi;
  for (let i = from; i < to; i++) {
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
    of[i] = (x <= x0 ? 1 : 0) | (x >= x1 ? 2 : 0) | (z <= z0 ? 4 : 0) | (z >= z1 ? 8 : 0) | (y < lo ? 16 : 0) | (y > hi ? 32 : 0);
  }
}

function cut(L: Open, of: Uint8Array, I: ArrayLike<number>, from: number, to: number, hits: number[]) {
  const P = L.attrs[0][1].array as Float32Array;
  for (let o = from; o + 2 < to; o += 3) {
    const a = I[o], b = I[o + 1], c = I[o + 2];
    if ((of[a] & of[b] & of[c]) || (a === b && b === c)) continue;
    if (L.lookup(P, a, b, c)) hits.push(o);
  }
}

const end = (g: THREE.BufferGeometry) => Math.min(g.index!.array.length, g.drawRange.count);

function* plan(L: Open): Steps {
  if (!follow(L)) return;
  const g = L.geo!, pos = L.woven ?? L.attrs[0][1], P = pos.array as Float32Array, laid = L.laid;
  const same = () => L.src.geometry === g && pos.version === laid && L.laid === laid && !L.blanked.size;
  let S = sides.get(L);
  if (!S || S.geo !== g || S.laid !== laid) {
    sides.delete(L);
    const of = new Uint8Array(pos.count);
    for (let i = 0; i < of.length; i += VERTS) { mark(L.C, P, of, i, Math.min(of.length, i + VERTS)); yield; if (!same()) return; }
    sides.set(L, (S = { geo: g, laid, of }));
  }
  const ix = g.index!, I = ix.array, to = end(g), version = ix.version, hits: number[] = [];
  for (let o = 0; o + 2 < I.length; o += CHUNK) {
    const found: number[] = [];
    for (let k = o, stop = Math.min(I.length, o + CHUNK); k < stop; k += 1500) {
      const n = found.length;
      cut(L, S.of, I, k, Math.min(stop, k + 1500), found);
      if (found.length - n > CUTS / 8) { yield; if (!same() || g.index !== ix || ix.version !== version) return; }
    }
    for (const k of found) if (k + 2 < to) hits.push(k);
    yield;
    if (!same() || g.index !== ix || ix.version !== version) return;
  }
  plans.set(L, { ix, version, laid, to, hits });
}

function apply(L: Open) {
  const g = L.src.geometry as THREE.InstancedBufferGeometry, ix = g.index, S = sides.get(L);
  if (!S || !ix || g !== L.geo || S.geo !== g || g.drawRange.start !== 0 || (L.woven ?? L.attrs[0][1]).version !== S.laid || L.laid !== S.laid) return false;
  const to = end(g), span = `0:${to}`;
  if (ix.version === L.version && L.span === span) return false;
  const I = ix.array, p = plans.get(L);
  plans.delete(L);
  let hits: number[];
  if (p && p.ix === ix && p.version === ix.version && p.laid === S.laid && p.to === to && !L.blanked.size) hits = p.hits;
  else {
    for (const [o, [a]] of L.blanked) if (I[o] !== a || I[o + 1] !== a || I[o + 2] !== a) L.blanked.delete(o);
    cut(L, S.of, I, 0, to, (hits = []));
    if (L.blanked.size) { for (const o of L.blanked.keys()) if (o + 2 < to) hits.push(o); hits.sort((m, n) => m - n); }
  }
  const P = L.attrs[0][1].array as Float32Array, live: Kept[] = [];
  let first = -1, last = -1;
  for (const o of hits) {
    const was = L.blanked.get(o), a = was ? was[0] : I[o], b = was ? was[1] : I[o + 1], c = was ? was[2] : I[o + 2], k = L.lookup(P, a, b, c);
    if (!k) continue;
    if (!was) { L.blanked.set(o, [a, b, c]); I[o + 1] = I[o + 2] = a; if (first < 0) first = o; last = o; }
    if (k.n) live.push(k);
  }
  if (first >= 0) { ix.addUpdateRange(first, last - first + 3); ix.needsUpdate = true; }
  L.version = ix.version; L.span = span;
  L.build(live);
  return true;
}

function shelve(L: Open) {
  const g = L.geo, ix = g?.index, hits: number[] = [];
  const fresh = !!g && !!ix && g === L.src.geometry && ix.version === L.version && (L.woven ?? L.attrs[0]?.[1])?.version === L.laid;
  if (g && ix && g === L.src.geometry && L.blanked.size) {
    const I = ix.array;
    let first = Infinity, last = 0;
    for (const [o, [a, b, c]] of L.blanked) if (I[o] === a && I[o + 1] === a && I[o + 2] === a) { I[o + 1] = b; I[o + 2] = c; first = Math.min(first, o); last = Math.max(last, o); hits.push(o); }
    if (first < Infinity) { ix.addUpdateRange(first, last - first + 3); ix.needsUpdate = true; }
  }
  L.blanked.clear();
  if (fresh && L.span.startsWith('0:')) plans.set(L, { ix: ix!, version: ix!.version, laid: L.laid, to: +L.span.slice(2), hits: hits.sort((m, n) => m - n) });
  L.version = -1; L.span = '';
  L.out.visible = false; L.out.removeFromParent();
}

export class Ground {
  private C: Carve;
  private scene: THREE.Object3D;
  private layers = new Map<THREE.Mesh, Open>();
  private used = new Set<Open>();

  static of(scene: THREE.Object3D, spec: HeroSpec): Ground | null {
    const F = fittingOf(spec) ?? lower.bare?.(spec), C = F && clearingOf(spec, F);
    if (!C) return null;
    const G = new Ground(scene, C);
    G.spec = spec;
    return G;
  }
  get carve() { return this.C; }
  private spec: HeroSpec | null = null;
  private open = false;

  during(show: () => void) {
    if (this.spec && lower.bare?.(this.spec)) { const F = fittingOf(this.spec) ?? lower.bare(this.spec)!; if (clearingOf(this.spec, F) !== this.C) { show(); return; } }
    if (this.spec) prepared.of.set(this.spec, this.C);
    this.open = true;
    try { show(); } finally { this.open = false; if (this.spec) prepared.of.delete(this.spec); }
  }
  constructor(scene: THREE.Object3D, C: Carve) {
    this.scene = scene; this.C = C;
    shelf.set(C, this);
    prepared.take ??= (m, c) => shelf.get(c)?.take(m);
    prepared.keep ??= (l, c) => shelf.get(c)?.keep(l as Open) ?? false;
  }

  *prepare(): Steps {
    if (this.used.size) return;
    for (const m of layersIn(this.scene, (this.C as Wide).wide ?? prepared.LAYERS)) {
      let L = this.layers.get(m);
      if (!L) {
        const made = (L = new prepared.Layer(m, this.C) as unknown as Open), sync = made.sync.bind(made);
        made.out.removeFromParent();
        made.sync = () => { apply(made); sync(); };
        this.layers.set(m, made);
      }
      if (L.geo === m.geometry && !L.attrs.length) continue;
      const S = sides.get(L);
      if (S && S.geo === m.geometry && (L.woven ?? L.attrs[0]?.[1])?.version === S.laid) continue;
      yield* plan(L);
      yield;
    }
  }

  private take(m: THREE.Mesh) {
    const L = this.layers.get(m);
    if (!this.open || !L || this.used.has(L) || !m.parent) return undefined;
    this.used.add(L); m.parent.add(L.out);
    return L;
  }
  private keep(L: Open) {
    if (!this.used.delete(L)) return false;
    if (shelf.get(this.C) !== this) return false;
    shelve(L);
    return true;
  }

  free() {
    if (shelf.get(this.C) === this) shelf.delete(this.C);
    for (const L of this.layers.values()) if (!this.used.has(L)) L.end();
    this.layers.clear();
  }
}

const shelf = new WeakMap<Carve, Ground>();
