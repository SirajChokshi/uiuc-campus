import * as THREE from 'three/webgpu';
import type { XZ } from '../../core/data.ts';
import { ofAlley } from './alleys.ts';
import type { Model } from './model.ts';
import type { Barrier } from './props.ts';
import { bayOf, buildRun, styleOf } from './realism/trails-fences.ts';
import { Buf, type Geo } from './realism/trails-mesh.ts';
import { planOf } from './realism/trails-plan.ts';
import { dist, lerp } from './util.ts';

type Layer = 'solid' | 'wire';
const LAYERS: Layer[] = ['solid', 'wire'];

export interface Baked { d: Geo; at: number; idx: Uint32Array; box: THREE.Box3 }
export type Batches = (layer: Layer) => { mesh?: THREE.Mesh; slots: Baked[]; material: THREE.Material; epoch: number; touched(): void };

export function drawnBy(M: Model, b: Barrier) {
  const plan = planOf(M);
  if (!plan) return null;
  const look = plan.fences.get(b);
  return plan.level < 2 && !look ? null : styleOf(b, look);
}

export function canLift(M: Model, b: Barrier, gaps: boolean) {
  if (ofAlley(b)) return false;
  const st = drawnBy(M, b);
  return !st || (gaps && st.style !== 'pad' && st.style !== 'club' && st.style !== 'backstop' && st.style !== 'security');
}

export function copiedBays(b: Barrier, copies: readonly { x: number; y: number; z: number }[]) {
  const out: { x: number; y: number; z: number; len: number }[] = [];
  for (let i = 1; i < b.pts.length; i++) {
    const A = b.pts[i - 1], B = b.pts[i], l = dist(A, B);
    if (l < 0.05) continue;
    const o = copies[out.length];
    if (!o) return [];
    const n = Math.max(1, Math.round(l / (2 * Math.hypot(o.x - A[0], o.z - A[1]) || l)));
    for (let j = 0; j < n; j++) {
      const c = copies[out.length], t = (j + 0.5) / n;
      if (!c || Math.hypot(c.x - lerp(A[0], B[0], t), c.z - lerp(A[1], B[1], t)) > 0.05) return [];
      out.push({ x: c.x, y: c.y, z: c.z, len: l / n });
    }
  }
  return out.length === copies.length ? out : [];
}

export function baysOf(M: Model, b: Barrier) {
  const st = drawnBy(M, b), out: { x: number; y: number; z: number; len: number }[] = [];
  if (!st) return undefined;
  const gap = bayOf(st.style);
  for (let i = 1; i < b.pts.length; i++) {
    const A = b.pts[i - 1], B = b.pts[i], l = dist(A, B);
    if (l < 0.05) continue;
    const n = Math.max(1, Math.ceil(l / gap - 0.1));
    for (let j = 0; j < n; j++) { const t = (j + 0.5) / n, x = lerp(A[0], B[0], t), z = lerp(A[1], B[1], t); out.push({ x, y: M.t.at(x, z), z, len: l / n }); }
  }
  return out;
}

function between(g: { pos: ArrayLike<number>; idx: ArrayLike<number> }, a: XZ, c: XZ) {
  const l = dist(a, c), ux = (c[0] - a[0]) / l, uz = (c[1] - a[1]) / l, out: number[] = [], p = g.pos, idx = g.idx;
  const x0 = Math.min(a[0], c[0]) - 5, x1 = Math.max(a[0], c[0]) + 5, z0 = Math.min(a[1], c[1]) - 5, z1 = Math.max(a[1], c[1]) + 5;
  for (let i = 0; i < idx.length; i += 3) {
    const A = idx[i] * 3;
    if (p[A] < x0 || p[A] > x1 || p[A + 2] < z0 || p[A + 2] > z1) continue;
    const B = idx[i + 1] * 3, C = idx[i + 2] * 3;
    const x = (p[A] + p[B] + p[C]) / 3 - a[0], z = (p[A + 2] + p[B + 2] + p[C + 2]) / 3 - a[1];
    const t = x * ux + z * uz;
    if (t < 0.1 || t > l - 0.1 || Math.abs(z * ux - x * uz) > 0.25) continue;
    if (Math.hypot(p[A] - p[B], p[A + 2] - p[B + 2]) > l + 0.3 || Math.hypot(p[A] - p[C], p[A + 2] - p[C + 2]) > l + 0.3) continue;
    out.push(i);
  }
  return out;
}

function copyOut(g: Geo, tris: number[]) {
  const map = new Map<number, number>(), idx = new Uint32Array(tris.length * 3);
  tris.forEach((t, k) => { for (let j = 0; j < 3; j++) { const v = g.idx[t + j]; let o = map.get(v); if (o === undefined) map.set(v, (o = map.size)); idx[k * 3 + j] = o; } });
  const out = new THREE.BufferGeometry();
  const take = <A extends Float32Array | Int8Array | Uint8Array>(name: string, src: A, C: new (n: number) => A, n: number) => {
    const dst = new C(map.size * n);
    for (const [v, o] of map) for (let j = 0; j < n; j++) dst[o * n + j] = src[v * n + j];
    out.setAttribute(name, new THREE.BufferAttribute(dst, n, !(dst instanceof Float32Array)));
  };
  take('position', g.pos, Float32Array, 3); take('normal', g.nor, Int8Array, 3); take('uv', g.uv, Float32Array, 2); take('tcol', g.col, Uint8Array, 4); take('taux', g.aux, Float32Array, 4);
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  out.computeBoundingBox(); out.computeBoundingSphere();
  return out;
}

const whole = new WeakMap<Barrier, Partial<Record<Layer, Geo>>>();
function built(M: Model, b: Barrier) {
  let out = whole.get(b);
  if (!out) {
    const solid = new Buf(), wire = new Buf();
    buildRun(solid, wire, { ...drawnBy(M, b)!, pts: b.pts, ground: (x, z) => M.t.at(x, z), lod: 0 });
    whole.set(b, (out = { solid: solid.data() ?? undefined, wire: wire.data() ?? undefined }));
  }
  return out;
}

interface Gap { a: XZ; c: XZ; at: THREE.Vector3; held: { slot: Baked; tris: number[]; touched: () => void }[] }

const fold = (s: Baked, tris: number[]) => { for (const t of tris) s.idx[t + 1] = s.idx[t + 2] = s.idx[t]; };

export class Gaps {
  private open = new Set<Gap>();
  private bats: Batches;
  private epoch = '';
  constructor(b: Batches) { this.bats = b; }

  private cut(g: Gap) {
    for (const layer of LAYERS) {
      const { slots, touched } = this.bats(layer);
      for (const slot of slots) {
        if (!slot.box.containsPoint(g.at)) continue;
        const tris = between(slot.d, g.a, g.c);
        if (!tris.length) continue;
        fold(slot, tris);
        g.held.push({ slot, tris, touched });
        touched();
      }
    }
  }

  refill() {
    if (!this.open.size) return;
    const now = LAYERS.map((l) => this.bats(l).epoch).join();
    if (now === this.epoch) return;
    this.epoch = now;
    for (const g of this.open) { g.held = []; this.cut(g); }
  }

  take(M: Model, b: Barrier, [a, c]: [XZ, XZ], shadow: boolean) {
    const all = built(M, b);
    const g: Gap = { a, c, at: new THREE.Vector3((a[0] + c[0]) / 2, M.t.at(a[0], a[1]) + 0.5, (a[1] + c[1]) / 2), held: [] };
    if (!this.open.size) this.epoch = LAYERS.map((l) => this.bats(l).epoch).join();
    else this.refill();
    this.cut(g); this.open.add(g);
    const meshes: THREE.Mesh[] = [];
    for (const layer of LAYERS) {
      const d = all[layer], tris = d ? between(d, a, c) : [];
      if (!tris.length) continue;
      const m = new THREE.Mesh(copyOut(d!, tris), this.bats(layer).material);
      m.receiveShadow = true; m.castShadow = shadow && layer === 'solid'; m.name = 'world.loose';
      meshes.push(m);
    }
    return {
      meshes,
      free: () => {
        this.open.delete(g);
        for (const { slot, tris, touched } of g.held) { for (const t of tris) { slot.idx[t + 1] = slot.d.idx[t + 1] + slot.at; slot.idx[t + 2] = slot.d.idx[t + 2] + slot.at; } touched(); }
        for (const m of meshes) m.geometry.dispose();
      },
    };
  }
}
