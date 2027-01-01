

import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { once } from '../once.ts';
import { STRIDE, type Batch, type N } from '../shading.ts';

const { attribute, int, ivec2, min, textureLoad, varying, vec2, bitAnd, shiftRight, shiftLeft } = TSL as N;

export const RUN = [24, 12, 10, 10];
const BITS = 8, ROW = 1 << BITS, TEXELS = 4;
export const WIDE = STRIDE + 2;
export const QUAD = [0, 1, 2, 0, 2, 3];
const RUNS = 'plantRun', SLOT = 'plantSlot';

export interface Shape { first: number; quads: number; tris: number }

function join(I: ArrayLike<number>, t: number, out: number[]) {
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    const a = I[t + i], c = I[t + ((i + 2) % 3)];
    if (I[t + 3 + j] !== a || I[t + 3 + ((j + 1) % 3)] !== c) continue;
    out.push(a, I[t + ((i + 1) % 3)], c, I[t + 3 + ((j + 2) % 3)]);
    return;
  }
}

export function quadsOf(I: ArrayLike<number>): number[] {
  const out: number[] = [];
  for (let t = 0; t < I.length; t += 3) {
    const n = out.length;
    if (t + 5 < I.length) join(I, t, out);
    if (out.length > n) t += 3; else out.push(I[t], I[t + 1], I[t + 2], I[t + 2]);
  }
  return out;
}

const floats = (g: THREE.BufferGeometry, k: string) => g.attributes[k].array as Float32Array;
const FIELDS = ['position', 'normal', 'uv', 'tint', 'look'], EMPTY = new Float32Array(0), NONE = new Uint16Array(0);

interface Reads { texels: N[]; at: Map<string, N> }

export class Table {
  readonly texture: THREE.DataTexture;
  readonly bounds = new THREE.Sphere();
  private shapes = new Map<object, Shape>();
  private nodes?: Reads;

  constructor(models: Iterable<THREE.BufferGeometry>) {
    const list = new Map<object, THREE.BufferGeometry>(), boxes = new Map<object, THREE.Box3>();
    for (const g of models) {
      const k = g.attributes.position;
      let b = boxes.get(k);
      if (!b) boxes.set(k, (b = new THREE.Box3().setFromBufferAttribute(k as THREE.BufferAttribute)));
      g.boundingBox ??= b.clone();
      list.set(k, g);
    }
    const all = [...list.values()], Q = all.map((g) => quadsOf(g.index!.array)), total = Q.reduce((s, q) => s + q.length, 0);
    const rows = Math.max(1, Math.ceil(total / ROW)), D = new Float32Array(rows * ROW * TEXELS * 4), box = new THREE.Box3(), p = new THREE.Vector3();
    let at = 0;
    all.forEach((g, m) => {
      const first = at, P = floats(g, 'position'), L = floats(g, 'look'), M = floats(g, 'normal'), U = floats(g, 'uv'), T = floats(g, 'tint');
      for (const v of Q[m]) {
        const o = at++ * TEXELS * 4;
        for (let k = 0; k < 3; k++) { D[o + k] = P[v * 3 + k]; D[o + 4 + k] = L[v * 3 + k]; D[o + 8 + k] = M[v * 3 + k]; }
        D[o + 3] = U[v * 2]; D[o + 7] = U[v * 2 + 1];
        for (let k = 0; k < 4; k++) D[o + 12 + k] = T[v * 4 + k];
        box.expandByPoint(p.fromArray(P, v * 3));
      }
      this.shapes.set(g.attributes.position, { first, quads: Q[m].length / 4, tris: g.index!.count / 3 });
      for (const k of FIELDS) (g.attributes[k] as THREE.BufferAttribute).array = EMPTY;
      g.index!.array = NONE;
    });
    if (total) box.getBoundingSphere(this.bounds);
    const t = (this.texture = new THREE.DataTexture(D, ROW * TEXELS, rows, THREE.RGBAFormat, THREE.FloatType));
    t.name = 'nature.planting.table';
    t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true;
  }

  shape(g: THREE.BufferGeometry): Shape { return this.shapes.get(g.attributes.position)!; }

  reads(renderer: THREE.WebGPURenderer): Reads {
    if (this.nodes) return this.nodes;
    once(renderer, this.texture);
    const run = attribute(RUNS, 'vec2'), slot = attribute(SLOT, 'float');
    const v = int(run.x.add(min(slot, run.y)).add(0.5)).toVar();
    const x = shiftLeft(bitAnd(v, int(ROW - 1)), int(2)).toVar(), y = shiftRight(v, int(BITS)).toVar();
    const texels = [0, 1, 2, 3].map((i): N => textureLoad(this.texture, ivec2(i ? x.add(int(i)) : x, y)).toVar());
    const [a, b, c, d] = texels;
    const at = new Map<string, N>([['position', varying(a.xyz)], ['look', varying(b.xyz)], ['normal', varying(c.xyz)], ['tint', varying(d)], ['uv', varying(vec2(a.w, b.w))]]);
    return (this.nodes = { texels, at });
  }
}

const tables = new WeakMap<object, Table>();
const tableOf = (b: N): Table | undefined => { const s = b.geometry?.attributes[SLOT]; return s && tables.get(s); };
let hooked = false;

function hook() {
  if (hooked) return;
  hooked = true;
  const P: N = THREE.NodeMaterial.prototype, build = P.build, place = P.setupPosition;
  P.build = function (this: N, b: N) {
    const t = tableOf(b);
    if (t) {
      const { at } = t.reads(b.renderer), other = b.context.getAttribute;
      b.context.getAttribute = (name: string, bb: N) => at.get(name) ?? other?.(name, bb) ?? null;
    }
    return build.call(this, b);
  };
  P.setupPosition = function (this: N, b: N) {
    const t = tableOf(b);
    if (t) for (const r of t.reads(b.renderer).texels) r.toStack();
    return place.call(this, b);
  };
}

export class Gathered {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry>;
  readonly run: number;
  data = new Float32Array(0);
  count = 0;
  tris = 0;
  private shadow: boolean;
  private from: { b: Batch; s: Shape }[];
  private buf!: THREE.InstancedInterleavedBuffer;
  private held: number[] = [];
  private was = new Float32Array(0);

  constructor(name: string, mat: THREE.Material, batches: Batch[], table: Table, run: number, shadow = false) {
    this.run = run; this.shadow = shadow;
    this.from = batches.map((b) => ({ b, s: table.shape(b.geo) }));
    const n = run * 4, g = new THREE.InstancedBufferGeometry(), I = new Uint16Array(run * 6);
    for (let i = 0; i < I.length; i++) I[i] = ((i / 6) | 0) * 4 + QUAD[i % 6];
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    const slot = new THREE.BufferAttribute(Float32Array.from({ length: n }, (_, i) => i), 1);
    g.setAttribute(SLOT, slot);
    tables.set(slot, table); hook();
    g.setIndex(new THREE.BufferAttribute(I, 1));
    g.boundingSphere = table.bounds.clone();
    g.instanceCount = 0;
    const m = (this.mesh = new THREE.Mesh(g, mat));
    m.name = name; m.frustumCulled = false; m.matrixAutoUpdate = false; m.visible = false;
    m.castShadow = shadow; m.receiveShadow = !shadow;
    m.userData.placements = { at: 'iA', scale: 'iB' };
    if (shadow) { m.onBeforeShadow = () => { g.instanceCount = this.count; }; m.onAfterShadow = () => { g.instanceCount = 0; }; }
    this.alloc(256);
  }

  private alloc(cap: number) {
    const g = this.mesh.geometry;
    if (this.data.length) g.dispose();
    this.data = new Float32Array(cap * WIDE);
    const b = (this.buf = new THREE.InstancedInterleavedBuffer(this.data, WIDE, 1));
    g.setAttribute('iA', new THREE.InterleavedBufferAttribute(b, 4, 0));
    g.setAttribute('iB', new THREE.InterleavedBufferAttribute(b, 4, 4));
    g.setAttribute('iC', new THREE.InterleavedBufferAttribute(b, 4, 8));
    g.setAttribute(RUNS, new THREE.InterleavedBufferAttribute(b, 2, STRIDE));
  }

  gather(_on = true) {
    const R = this.run;
    let same = true, o = 0, runs = 0;
    for (let i = 0; i < this.from.length; i++) {
      const { b, s } = this.from[i], len = b.count * STRIDE;
      if (this.held[i] !== b.count) same = false;
      if (!len) continue;
      runs += b.count * Math.ceil(s.quads / R);
      if (same) for (let k = 0; k < len; k++) if (this.was[o + k] !== b.data[k]) { same = false; break; }
      o += len;
    }
    if (!same) {
      if (this.was.length < o) this.was = new Float32Array(o * 2);
      if (runs * WIDE > this.data.length) this.alloc(Math.ceil(runs * 1.5));
      const D = this.data;
      let d = 0, tris = 0;
      o = 0;
      for (let i = 0; i < this.from.length; i++) {
        const { b, s } = this.from[i], src = b.data, len = b.count * STRIDE;
        this.held[i] = b.count;
        if (!len) continue;
        this.was.set(src.subarray(0, len), o); o += len;
        tris += b.count * s.tris;
        for (let r = 0; r < len; r += STRIDE) for (let q = 0; q < s.quads; q += R, d += WIDE) {
          for (let k = 0; k < STRIDE; k++) D[d + k] = src[r + k];
          D[d + STRIDE] = s.first + q * 4;
          D[d + STRIDE + 1] = Math.min(R, s.quads - q) * 4 - 1;
        }
      }
      this.count = runs; this.tris = tris;
      this.mesh.geometry.instanceCount = this.shadow ? 0 : runs;
      this.mesh.visible = runs > 0;
      if (runs) { this.buf.clearUpdateRanges(); this.buf.addUpdateRange(0, runs * WIDE); this.buf.needsUpdate = true; }
    }
    for (const { b } of this.from) b.count = 0;
  }

  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); }
}

const kept = new WeakMap<THREE.Material[], Table>();

export function gatherers(_quality: string, mats: THREE.Material[], models: Iterable<{ geos?: THREE.BufferGeometry[]; lods: Batch[]; cast?: Batch; own?: boolean }>, parent: THREE.Object3D): Gathered[] {
  const ms = [...models], levels = [0, 1, 2].map((l) => ms.map((m) => m.lods[l])).concat([ms.map((m) => m.cast!)]);
  let table = kept.get(mats);
  if (!table) kept.set(mats, (table = new Table([...ms.flatMap((m) => m.geos ?? []), ...levels.flat().map((b) => b.geo)])));
  const t = table;
  return levels.map((list, l) => {
    const g = new Gathered(`nature:planting:gathered:${l < 3 ? l : 'shadow'}`, mats[l], list, t, RUN[l], l === 3);
    for (const b of list) b.mesh.removeFromParent();
    parent.add(g.mesh);
    return g;
  });
}
