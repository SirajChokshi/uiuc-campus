
import * as THREE from 'three/webgpu';
import type { Ctx } from '../../core/types.ts';
import { carve, carving, prisms, type Carve, type Corner, type Prism } from './carve.ts';
import { whileStanding } from './ewperf/reentry-world.ts';
import type { Fitting } from './hero-site.ts';
import type { HeroSpec } from './hero-spec.ts';
import { NearTriangles } from './hillclimb/mips-pin-near.ts';
import { flightVoid, flightsOf, voidOf } from './hollows.ts';
import { lower, type Wide } from './hillclimb/walkin-dh-ground-slot.ts';

const LAYERS = /^world\.(ground|solid|trails|infra|roadwear|decals)/;
const SKY = 1e4;
const WALL = 0.3;

export function clearingOf(spec: HeroSpec, F: Fitting): Carve | null {
  const had = prepared.of.get(spec); if (had !== undefined) return had;
  return lower.of ? lower.of(spec, F, ownClearing) : ownClearing(spec, F);
}
function ownClearing(spec: HeroSpec, F: Fitting): Carve | null {
  if (!F.clear.length && !F.hollows.length && !F.dips.length) return null;
  const rooms: Prism[] = [];
  for (const l of F.clear) {
    const next = spec.levels[spec.levels.indexOf(l) + 1], cap = next ? next.y - 0.05 : l.y + l.h;
    const slack = next && F.clear.includes(next) ? 3 : 1.5;
    for (const r of l.rooms) rooms.push(...prisms(r.room.polygon, Math.min(r.y, r.spot.y) - 0.3, Math.max(r.y + r.h, Math.min(cap, r.y + r.h + slack)), WALL));
  }
  for (const r of F.dips) rooms.push(...prisms(r.room.polygon, Math.min(r.y, r.spot.y) - 0.3, r.y + Math.min(Math.max(r.h, 2), 6), WALL));
  const cleared = (n: number) => F.clear.some((l) => l.level === n);
  for (const k of flightsOf(spec)) {
    const [a, b] = k.at.y < k.to.y ? [k.at, k.to] : [k.to, k.at];
    if (cleared(a.level) && !cleared(b.level)) rooms.push(...flightVoid(k, spec));
  }
  const wells = F.clear.some((l) => !l.sealed) ? F.wells.flatMap((w) => prisms(w.poly, w.y - 0.5, SKY)) : [];
  return carving([...rooms, ...wells, ...F.hollows.flatMap(voidOf)]);
}

type Attr = THREE.BufferAttribute;
interface Kept { at: number; n: number }
interface Seen { a: number; b: number; c: number; at: Float32Array; k: Kept | null }
const ID = new THREE.Matrix4();

class Layer {
  private src: THREE.Mesh; private C: Carve; private out: THREE.Mesh<THREE.InstancedBufferGeometry>;
  private geo: THREE.BufferGeometry | null = null; private version = -1; private span = '';
  private blanked = new Map<number, [number, number, number]>();
  private untouched = new Uint8Array(0);
  private seen = new Map<number, Seen>();
  private laid = -1;
  private lost = 0;
  private attrs: [string, Attr][] = []; private data: number[][] = []; private count = 0; private dirty = false; private drawn = 0;

  private near: NearTriangles | null;
  private woven: THREE.InterleavedBuffer | null = null;

  constructor(src: THREE.Mesh, C: Carve) {
    this.src = src; this.C = C; this.near = NearTriangles.of(src, C.all);
    this.out = Object.assign(new THREE.Mesh(new THREE.InstancedBufferGeometry(), src.material), { name: 'world:cleared', receiveShadow: src.receiveShadow, castShadow: false, frustumCulled: false, matrixAutoUpdate: false, visible: false, renderOrder: src.renderOrder });
    this.out.layers.mask = src.layers.mask;
    src.parent!.add(this.out);
  }

  sync() {
    const g = this.src.geometry as THREE.InstancedBufferGeometry, ix = g.index;
    if (g !== this.geo) { this.geo = g; this.version = -1; this.blanked.clear(); this.seen.clear(); this.reset(g); }
    if (!ix || !this.attrs.length) return;
    const I = ix.array, from = g.drawRange.start, to = Math.min(I.length, from + g.drawRange.count);
    const laid = (this.woven ?? this.attrs[0][1]).version;
    if ((ix.version !== this.version || laid !== this.laid || this.span !== `${from}:${to}`) && from === 0) {
      if (laid !== this.laid) { this.relaid(g); this.near?.forget(); this.laid = laid; }
      for (const [o, [a]] of this.blanked) if (I[o] !== a || I[o + 1] !== a || I[o + 2] !== a) this.blanked.delete(o);
      const P = this.attrs[0][1].array as Float32Array, U = this.untouched, live: Kept[] = [];
      let first = -1, last = -1;
      const only = this.near?.find(I, P, to, this.blanked.keys()), n = only ? only.length : Math.floor(to / 3);
      for (let i = 0; i < n; i++) {
        const o = only ? only[i] : i * 3;
        let a = I[o], b = I[o + 1], c = I[o + 2];
        if (U[a]) continue;
        let was = false;
        if (a === b && b === c) { const w = this.blanked.get(o); if (!w) continue; [a, b, c] = w; was = true; }
        const k = this.lookup(P, a, b, c);
        if (!k) continue;
        if (!was) { this.blanked.set(o, [a, b, c]); I[o + 1] = I[o + 2] = a; if (first < 0) first = o; last = o; }
        if (k.n) live.push(k);
      }
      if (first >= 0) { ix.addUpdateRange(first, last - first + 3); ix.needsUpdate = true; }
      this.version = ix.version; this.span = `${from}:${to}`;
      this.build(live);
    }
    this.out.visible = this.src.visible && this.drawn > 0 && g.instanceCount !== 0;
  }
  private lookup(P: Float32Array, a: number, b: number, c: number): Kept | null {
    const B = this.C.all, ax = P[a * 3], bx = P[b * 3], cx = P[c * 3], az = P[a * 3 + 2], bz = P[b * 3 + 2], cz = P[c * 3 + 2];
    if ((ax < B.x0 && bx < B.x0 && cx < B.x0) || (ax > B.x1 && bx > B.x1 && cx > B.x1) || (az < B.z0 && bz < B.z0 && cz < B.z0) || (az > B.z1 && bz > B.z1 && cz > B.z1)) {
      if (ax < B.x0 - 40 || ax > B.x1 + 40 || az < B.z0 - 40 || az > B.z1 + 40) this.untouched[a] = 1;
      return null;
    }
    const id = a * 4194304 + (b & 0x3fffff);
    const had = this.seen.get(id);
    if (had) return had.k;
    const left = carve(this.C, P, a, b, c), k = left ? this.emit(left, a, b, c) : null, at = new Float32Array(9);
    [a, b, c].forEach((v, i) => at.set(P.subarray(v * 3, v * 3 + 3), i * 3));
    this.seen.set(id, { a, b, c, at, k });
    return k;
  }
  private relaid(g: THREE.BufferGeometry) {
    this.untouched.fill(0);
    if (this.woven) lower.refill?.(g, this.attrs);
    if (!this.seen.size) return;
    const P = this.attrs[0][1].array as Float32Array, same = (v: number, at: Float32Array, o: number) => P[v * 3] === at[o] && P[v * 3 + 1] === at[o + 1] && P[v * 3 + 2] === at[o + 2];
    for (const [id, s] of this.seen) if (!same(s.a, s.at, 0) || !same(s.b, s.at, 3) || !same(s.c, s.at, 6)) { this.lost += s.k?.n ?? 0; this.seen.delete(id); }
    if (this.lost > 3000 && this.lost * 2 > this.count) { this.seen.clear(); this.reset(g); }
  }

  private reset(g: THREE.BufferGeometry) {
    const W = (this.C as Wide).wide ? lower.unweave?.(g) : null;
    this.woven = W?.buf ?? null;
    const all = W?.attrs ?? Object.entries(g.attributes) as [string, Attr][], pos = (W ? all[0][1] : g.attributes.position) as Attr | undefined;
    const ok = !!pos && pos.array instanceof Float32Array && pos.itemSize === 3 && all.every(([, t]) => !(t as unknown as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute && !(t as THREE.InstancedBufferAttribute).isInstancedBufferAttribute);
    this.attrs = ok ? [['position', pos], ...all.filter(([k]) => k !== 'position')] : [];
    this.untouched = new Uint8Array(ok ? pos.count : 0); this.near?.forget();
    this.laid = ok ? (this.woven ?? pos).version : -1; this.lost = 0;
    this.data = this.attrs.map(() => []); this.count = 0; this.dirty = true;
  }
  private emit(left: Corner[][], a: number, b: number, c: number): Kept {
    const at = this.count;
    for (const F of left) for (let i = 1; i + 1 < F.length; i++) for (const q of [F[0], F[i], F[i + 1]]) {
      this.count++;
      this.attrs.forEach(([name, t], n) => {
        const A = t.array, s = t.itemSize, out = this.data[n], w0 = 1 - q[3] - q[4], real = A instanceof Float32Array;
        for (let j = 0; j < s; j++) {
          const u = A[a * s + j], v = u * w0 + A[b * s + j] * q[3] + A[c * s + j] * q[4];
          out.push(name === 'taux' || (s === 4 && (j === 3 || !!this.woven)) || (!real && !t.normalized) ? u : real ? v : Math.round(v));
        }
      });
    }
    if (this.count > at) this.dirty = true;
    return { at, n: this.count - at };
  }
  private shown: Kept[] = [];
  private build(live: Kept[]) {
    if (!this.dirty && live.length === this.shown.length && live.every((k, i) => k === this.shown[i])) return;
    this.shown = live;
    this.drawn = live.reduce((s, k) => s + k.n, 0);
    let g = this.out.geometry;
    if (this.dirty || this.drawn > (g.index?.count ?? 0)) {
      g.dispose(); g = this.out.geometry = new THREE.InstancedBufferGeometry();
      this.dirty = false;
      if (this.count) {
        if (this.woven) lower.reweave?.(g, this.attrs, this.data, this.count);
        else this.attrs.forEach(([name, t], n) => g.setAttribute(name, new THREE.BufferAttribute(new (t.array.constructor as Float32ArrayConstructor)(this.data[n]), t.itemSize, t.normalized)));
        g.setIndex(new THREE.BufferAttribute(new Uint32Array(Math.max(this.count, this.drawn)), 1));
        g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
      }
    }
    if (g.index) {
      const idx = g.index.array;
      let o = 0;
      for (const k of live) for (let i = 0; i < k.n; i++) idx[o++] = k.at + i;
      g.index.clearUpdateRanges(); if (o) g.index.addUpdateRange(0, o);
      g.index.needsUpdate = true; g.setDrawRange(0, o);
    }
    g.instanceCount = this.drawn ? 1 : 0;
    this.out.material = this.src.material;
  }
  end() {
    const ix = this.geo?.index;
    if (ix && this.geo === this.src.geometry && this.blanked.size) {
      const I = ix.array;
      let first = Infinity, last = 0;
      for (const [o, [a, b, c]] of this.blanked) if (I[o] === a && I[o + 1] === a && I[o + 2] === a) { I[o + 1] = b; I[o + 2] = c; first = Math.min(first, o); last = Math.max(last, o); }
      if (first < Infinity) { ix.addUpdateRange(first, last - first + 3); ix.needsUpdate = true; }
    }
    this.out.removeFromParent(); this.out.geometry.dispose();
  }
}

const hooks = new WeakMap<THREE.Scene, { run: () => void; held: Carve[]; end: () => void }>();

export const prepared = { Layer, LAYERS, draw: (ctx: Ctx, C: Carve) => drawn(ctx, C), of: new WeakMap<HeroSpec, Carve | null>(), take: null as ((m: THREE.Mesh, C: Carve) => object | undefined) | null, keep: null as ((l: object, C: Carve) => boolean) | null };

export function clearGround(ctx: Ctx, C: Carve): () => void { return whileStanding(() => clearing(ctx, C)); }
function clearing(ctx: Ctx, C: Carve): () => void {
  const other = groundElsewhere.clear?.(C);
  if (other) return other;
  return lower.join ? lower.join(ctx, C, drawn) : drawn(ctx, C);
}
function drawn(ctx: Ctx, C: Carve): () => void {
  const scene = ctx.scene;
  let hook = hooks.get(scene);
  if (!hook) {
    const h = (hook = { run: () => {}, held: [], end: () => {} }), before = scene.onBeforeRender;
    hooks.set(scene, h);
    scene.onBeforeRender = function (...args) { before.apply(this, args); if (args[2] === ctx.camera) h.run(); };
  }
  const H = hook;
  const redo = () => {
    H.end(); H.end = () => {};
    const all = H.held.length > 1 ? carving(H.held.flatMap((q) => q.prisms), H.held.flatMap((q) => q.zones)) : H.held[0];
    if (all && H.held.length > 1) (all as Wide).wide = H.held.map((q) => (q as Wide).wide).find(Boolean);
    if (all) H.end = cutOut(ctx, H, all);
  };
  H.held.push(C); redo();
  let on = true;
  return () => { if (!on) return; on = false; H.held.splice(H.held.indexOf(C), 1); redo(); };
}

function cutOut(ctx: Ctx, H: { run: () => void }, C: Carve): () => void {
  const named = (C as Wide).wide ?? LAYERS;
  const scene = ctx.scene, layers = new Map<THREE.Mesh, Layer>();
  const find = (o: THREE.Object3D, depth: number) => {
    for (const c of o.children.slice()) {
      const m = c as THREE.Mesh;
      if (!m.isMesh) { if (depth) find(c, depth - 1); } else if (named.test(m.name) && !layers.has(m) && !(m as THREE.InstancedMesh).isInstancedMesh && m.matrixWorld.equals(ID)) layers.set(m, (prepared.take?.(m, C) as Layer | undefined) ?? new Layer(m, C));
    }
  };
  let on = true, t = 0;
  const end = () => { if (!on) return; on = false; H.run = () => {}; for (const l of layers.values()) if (!prepared.keep?.(l, C)) l.end(); layers.clear(); };
  H.run = () => {
    try { if (t++ % 60 === 0) find(scene, 1); for (const l of layers.values()) l.sync(); } catch (e) { console.warn('[interiors] could not clear the ground', e); end(); }
  };
  H.run();
  return end;
}

export const groundElsewhere: { clear?: (C: Carve) => (() => void) | null } = {};
