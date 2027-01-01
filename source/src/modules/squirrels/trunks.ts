import type * as THREE from 'three/webgpu';
import { LEVELS, STEP_Y, Y0, profile, type Bark } from './bark.ts';
import type { Tree } from './sim.ts';

type Geo = THREE.InstancedBufferGeometry;
interface Woods { pos: ArrayLike<number>; tris: Uint32Array }
type Cut = number[][];

const BUDGET_MS = 0.25;

export class Trunks {
  private scene: THREE.Scene;
  private wood = new Map<ArrayLike<number>, Woods | null>();
  private cuts = new Map<string, Cut>();
  private jobs = new Map<string, Generator<void, Cut>>();
  private done = 0; private left = BUDGET_MS;
  private root: THREE.Object3D | undefined;
  constructor(scene: THREE.Scene) { this.scene = scene; }

  frame() {
    this.left = BUDGET_MS; this.done = 0;
    if (this.jobs.size) for (const [k, job] of this.jobs) if (!this.work(k, job, false)) break;
  }

  private work(key: string, job: Generator<void, Cut>, whole: boolean) {
    if (!whole && this.left <= 0) return null;
    const t0 = performance.now();
    for (;;) {
      const r = job.next();
      if (r.done) { this.left -= performance.now() - t0; this.jobs.delete(key); this.cuts.set(key, r.value); return r.value; }
      if (!whole && performance.now() - t0 > this.left) { this.left = 0; return null; }
    }
  }

  private *woods(g: Geo, reach: number, top: number): Generator<void, Woods | null> {
    const P = g.attributes.position, T = g.attributes.tint, I = g.index;
    if (!P || !T || !I || P.itemSize !== 3 || T.itemSize !== 4) return null;
    const key = P.array as Float32Array;
    let w = this.wood.get(key);
    if (w !== undefined) return w;
    const p = key, t = T.array, idx = I.array, out: number[] = [];
    for (let i = 0; i < idx.length; i += 3) {
      if (i % 6000 === 5997) yield;
      const a = idx[i];
      if (t[a * 4 + 3] >= 0) continue;
      const b = idx[i + 1], c = idx[i + 2];
      const ya = p[a * 3 + 1], yb = p[b * 3 + 1], yc = p[c * 3 + 1];
      if (Math.min(ya, yb, yc) > top || Math.max(ya, yb, yc) < 0) continue;
      if (Math.abs(p[a * 3]) > reach && Math.abs(p[b * 3]) > reach) continue;
      out.push(a, b, c);
    }
    this.wood.set(key, (w = out.length ? { pos: p, tris: Uint32Array.from(out) } : null));
    return w;
  }

  private *cut(found: Geo[], sx: number, sy: number): Generator<void, Cut> {
    const cuts: Cut = Array.from({ length: LEVELS }, () => []), seg: number[] = [];
    for (const g of found) {
      const w = yield* this.woods(g, 3 / sx + 2, (Y0 + LEVELS * STEP_Y) / (sy * 0.5) + 1);
      if (!w) continue;
      const { pos: p, tris } = w;
      for (let i = 0; i < tris.length; i += 3) {
        if (i % 1500 === 1497) yield;
        const a = tris[i] * 3, b = tris[i + 1] * 3, c = tris[i + 2] * 3;
        const lo = Math.min(p[a + 1], p[b + 1], p[c + 1]) * sy, hi = Math.max(p[a + 1], p[b + 1], p[c + 1]) * sy;
        for (let l = Math.max(0, Math.ceil((lo - Y0) / STEP_Y)); l < LEVELS; l++) {
          const y = (Y0 + l * STEP_Y);
          if (y > hi) break;
          const h = y / sy; seg.length = 0;
          for (let e = 0; e < 3; e++) {
            const u = tris[i + e] * 3, v = tris[i + ((e + 1) % 3)] * 3;
            if ((p[u + 1] < h) === (p[v + 1] < h)) continue;
            const k = (h - p[u + 1]) / (p[v + 1] - p[u + 1]);
            seg.push(p[u] + (p[v] - p[u]) * k, p[u + 2] + (p[v + 2] - p[u + 2]) * k);
          }
          if (seg.length === 4 && Math.abs(seg[0]) * sx < 3 && Math.abs(seg[1]) * sx < 3) cuts[l].push(seg[0], seg[1], seg[2], seg[3]);
        }
      }
    }
    return cuts;
  }

  busy(t: Tree) { const k = this.pending.get(t.id); return k !== undefined && this.jobs.has(k); }
  private pending = new Map<string, string>();

  measure(t: Tree, guess: number, whole = false): Bark | null | undefined {
    if (!whole && (this.done >= 2 || this.busy(t))) return null;
    this.done++;
    this.root ??= this.scene.getObjectByName('nature');
    if (!this.root) return undefined;
    let name = '', at = -1, first: Geo | null = null;
    const found: Geo[] = [];
    for (const o of this.root.children) {
      const g = (o as THREE.Mesh).geometry as Geo | undefined, pl = o.userData.placements as { at?: string; scale?: string } | undefined;
      if (!g?.isInstancedBufferGeometry || !g.instanceCount || o.castShadow || !pl?.at || !pl.scale || !g.attributes.tint) continue;
      if (first) { if (o.name === name) found.push(g); continue; }
      const A = g.attributes[pl.at] as THREE.InterleavedBufferAttribute | undefined;
      if (!A || A.itemSize !== 4 || !g.attributes[pl.scale]) continue;
      const D = A.array, st = A.isInterleavedBufferAttribute ? A.data.stride : 4, off = A.isInterleavedBufferAttribute ? A.offset : 0;
      for (let i = 0, n = g.instanceCount; i < n; i++) {
        const k = off + i * st;
        if (Math.abs(D[k] - t.x) > 0.02 || Math.abs(D[k + 2] - t.z) > 0.02) continue;
        first = g; at = i; name = o.name; found.push(g); break;
      }
    }
    if (!first) return null;
    const yaw = first.attributes.iA?.getW(at) ?? 0, S = first.attributes.iB;
    if (!S) return undefined;
    const sx = S.getX(at), sy = S.getY(at);
    if (!(sx > 0 && sy > 0)) return undefined;
    const key = `${name}|${Math.round(sy * 20)}`;
    let cuts = this.cuts.get(key);
    if (!cuts) {
      let job = this.jobs.get(key);
      if (!job) this.jobs.set(key, (job = this.cut(found, sx, sy)));
      const got = this.work(key, job, whole);
      if (!got) { this.pending.set(t.id, key); return null; }
      cuts = got;
    }
    this.pending.delete(t.id);
    const c = Math.cos(yaw) * sx, s = Math.sin(yaw) * sx;
    const world = cuts.map((L) => { const o = new Array<number>(L.length); for (let i = 0; i < L.length; i += 2) { o[i] = L[i] * c + L[i + 1] * s; o[i + 1] = L[i + 1] * c - L[i] * s; } return o; });
    return profile(world, guess) ?? undefined;
  }
}
