import type * as THREE from 'three/webgpu';
import type { Model, Piece } from '../authored.ts';
import { lookOf } from '../chain.ts';
import { kitLevel, type Shared } from '../kit/assemble.ts';
import { partKey } from '../kit/format.ts';
import { batchLook } from '../kit/batch-look.ts';
import { fitMask } from '../kit/mask.ts';
import { BONES, clav, thigh, upper } from '../rig.ts';
import { triangles } from './close.ts';
import { layout, merge, type Job, type Merged, type Part, type Texels } from './pack.ts';
import { clearCanvas, whenIdle } from '../../../core/hillclimb/mem/spare-idle.ts';

type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
const canvases = new Map<number, CanvasRenderingContext2D>();
const used = whenIdle(() => { for (const g of canvases.values()) clearCanvas(g.canvas); canvases.clear(); });

function read(t: THREE.Texture | null | undefined, n: number): Texels | null {
  const img = t?.image as { data?: ArrayLike<number>; width: number; height: number } | null | undefined;
  if (!t || !n || !img?.width || !img.height) return null;
  const { width: w, height: h, data: d } = img;
  if (d) {
    const ch = d.length / (w * h);
    if (!(d instanceof Uint8Array || d instanceof Uint8ClampedArray) || (ch !== 3 && ch !== 4)) return null;
    const out = new Uint8Array(n * n * 4).fill(255);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const sy = Math.floor(((y + 0.5) * h) / n), i = ((t.flipY ? h - 1 - sy : sy) * w + Math.floor(((x + 0.5) * w) / n)) * ch;
      for (let c = 0; c < ch; c++) out[(y * n + x) * 4 + c] = d[i + c];
    }
    return out;
  }
  if (typeof document === 'undefined') return null;
  try {
    let g = canvases.get(n);
    used();
    if (!g) {
      const c = document.createElement('canvas'); c.width = c.height = n;
      g = c.getContext('2d', { willReadFrequently: true }) ?? undefined;
      if (!g) return null;
      g.imageSmoothingQuality = 'high'; canvases.set(n, g);
    }
    g.setTransform(1, 0, 0, t.flipY ? -1 : 1, 0, t.flipY ? n : 0);
    g.clearRect(0, 0, n, n);
    g.drawImage(img as unknown as CanvasImageSource, 0, 0, n, n);
    return g.getImageData(0, 0, n, n).data;
  } catch { return null; }
}

function flat(a: Attr, n: number) {
  if (!('data' in a) && a.array instanceof Float32Array && !a.normalized && a.itemSize === n) return a.array as Float32Array;
  const out = new Float32Array(a.count * n);
  for (let i = 0; i < a.count; i++) for (let c = 0; c < n; c++) out[i * n + c] = a.getComponent(i, c);
  return out;
}
const srgb = (v: number) => (v >= 1 ? 1 : v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);

const LIMBS = BONES.map((_, b) => (b >= thigh(1) ? 3 : b >= thigh(0) ? 2 : b >= upper(1) ? 1 : b >= upper(0) && b < clav(1) ? 0 : -1));

type Shape = Pick<Part, 'pos' | 'nrm' | 'uv' | 'bones' | 'weights' | 'index'>;
function join<A extends Float32Array | Uint32Array>(a: A, b: A): A {
  const out = new (a.constructor as new (n: number) => A)(a.length + b.length);
  out.set(a); out.set(b, a.length);
  return out;
}
function average(a: Attr) {
  const m = [0, 0, 0];
  for (let i = 0; i < a.count; i++) for (let c = 0; c < 3; c++) m[c] += a.getComponent(i, c) / a.count;
  return m;
}

function shape(g: THREE.BufferGeometry, mat: THREE.MeshStandardMaterial, mapped: boolean): Shape | null {
  const A = g.attributes, count = A.position?.count ?? 0, t = mat.map;
  if (!A.normal || !A.aBones || !A.aWeights || (mapped && !A.uv)) return null;
  let uv = mapped ? flat(A.uv, 2) : new Float32Array(count * 2).fill(0.5);
  if (t && (t.rotation || t.repeat.x !== 1 || t.repeat.y !== 1 || t.offset.x || t.offset.y)) {
    t.updateMatrix();
    const e = t.matrix.elements, src = uv;
    uv = new Float32Array(src.length);
    for (let i = 0; i < src.length; i += 2) { uv[i] = e[0] * src[i] + e[3] * src[i + 1] + e[6]; uv[i + 1] = e[1] * src[i] + e[4] * src[i + 1] + e[7]; }
  }
  for (let i = 0; i < uv.length; i++) if (uv[i] < -0.02 || uv[i] > 1.02) return null;
  return {
    pos: flat(A.position, 3), nrm: flat(A.normal, 3), uv, bones: flat(A.aBones, 4), weights: flat(A.aWeights, 4),
    index: g.index ? Uint32Array.from(g.index.array) : Uint32Array.from({ length: count }, (_, i) => i),
  };
}

export function jobFor(m: Model, pieces: Piece[], budgets: number[], N: number, S: number): Job | null {
  const kit = kitLevel(pieces), shared = new Map<Piece, number>();
  if (kit) { pieces = kit.all; pieces.forEach((p, i) => shared.set(p, i)); }
  const ids = new Map(kit?.kit.parts.map((p, i) => [partKey(p.slot, p.name), i]));
  const whole = (p: Piece): Shared | null => (kit ? kit.shared[shared.get(p)!] : null);
  const groups = new Map<THREE.Material, { sets: Piece[]; tris: number }>();
  for (const p of pieces) {
    const s = whole(p), tris = s ? s.all.length / 3 : triangles([p]);
    if (!tris || (p.material.transparent && p.material.opacity < 0.3)) continue;
    const gr = groups.get(p.material);
    if (gr) { gr.sets.push(p); gr.tris += tris; } else groups.set(p.material, { sets: [p], tris });
  }
  const list = [...groups.values()].sort((a, b) => b.tris - a.tris);
  if (!list.length || list.length > 16) return null;
  const rects = layout(list.length), parts: Part[] = [];
  for (const [k, { sets: [p, ...more] }] of list.entries()) {
    const g = p.geometry, mat = p.material, A = g.attributes, n = Math.floor(N * rects[k][2]), s = Math.floor(S * rects[k][2]);
    if (!A.position || !A.normal || !A.aBones || !A.aWeights || (mat.map && !A.uv)) return null;
    const map = read(mat.map, n);
    if (mat.map && !map) return null;
    const mesh = shape(g, mat, !!map);
    if (!mesh) return null;
    let look = lookOf(g);
    const runs: [number, number][] = [], hair = kit ? new Uint8Array(pieces.reduce((n, q) => n + (q.material === mat ? q.geometry.attributes.position.count : 0), 0)) : null;
    const take = (q: Piece, o: Shape, base: number) => {
      const s = whole(q);
      if (!s) return;
      o.index = Uint32Array.from(s.all);
      for (const r of s.layout.ranges) runs.push([ids.get(partKey(r.slot, r.name))!, r.n]);
      const h = kit!.hair[shared.get(q)!];
      if (h) hair!.set(h, base);
    };
    take(p, mesh, 0);
    for (const q of more) {
      const o = shape(q.geometry, mat, !!map);
      if (!o) return null;
      const base = mesh.pos.length / 3;
      take(q, o, base);
      const l = look && lookOf(q.geometry);
      look = look && l ? join(look, l) : null;
      for (const key of ['pos', 'nrm', 'uv', 'bones', 'weights'] as const) mesh[key] = join(mesh[key], o[key]);
      mesh.index = join(mesh.index, o.index.map((v) => v + base));
    }
    const rough = read(mat.roughnessMap, s), c = mat.color, dye = mat.vertexColors && A.color ? average(A.color) : [1, 1, 1];
    parts.push({
      ...mesh, ...(look && { look }), gain: [srgb((c?.r ?? 1) * dye[0]), srgb((c?.g ?? 1) * dye[1]), srgb((c?.b ?? 1) * dye[2])],
      map, mask: !kit && m.tint && map ? read(p.mask, n) : null, normal: read(mat.normalMap, s), rough,
      ao: mat.aoMap && mat.aoMap.source === mat.roughnessMap?.source ? rough : read(mat.aoMap, s),
      roughness: Math.min(1, mat.roughness ?? 0.8), bump: [mat.normalScale?.x ?? 1, mat.normalScale?.y ?? 1], shade: mat.aoMapIntensity ?? 1,
      cut: mat.alphaTest > 0 ? mat.alphaTest * 255 : mat.transparent ? 128 : 0,
      ...(hair && { kit: { runs, hair } }),
    });
    if (kit) {
      const part = parts[parts.length - 1];
      part.mask = kit.texels && map && shared.get(p) === 0 ? fitMask(kit.texels, n) : null;
      if (batchLook().face) part.kit!.texels = { facial: part.mask && kit.facial ? fitShare(kit.facial.data, kit.facial.n, n) : null };
    }
  }
  if (kit) return { parts, channels: [0, 1, 2, 3], limbs: LIMBS, budgets, N, S, kit: kit.kit.parts.map((p) => p.slot) };
  return { parts, channels: m.tint?.channels.map((c) => c.i) ?? [], limbs: LIMBS, budgets, N, S };
}

function fitShare(d: Uint8Array, s: number, n: number) {
  const out = new Uint8Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const x0 = Math.floor((x * s) / n), x1 = Math.max(x0 + 1, Math.floor(((x + 1) * s) / n)), y0 = Math.floor((y * s) / n), y1 = Math.max(y0 + 1, Math.floor(((y + 1) * s) / n));
    let sum = 0;
    for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) sum += d[j * s + i];
    out[y * n + x] = Math.round(sum / ((x1 - x0) * (y1 - y0)));
  }
  return out;
}

export class Folders {
  private pool: { w: Worker; busy: boolean }[] = [];
  private queue: { job: Job; done: (m: Merged | null) => void }[] = [];
  private running = new Map<number, { job: Job; done: (m: Merged | null) => void }>();
  private id = 0;
  constructor(count: number) {
    try {
      for (let i = 0; i < count; i++) {
        const f = { w: new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }), busy: false };
        f.w.onmessage = (e: MessageEvent<{ id: number; out: Merged | null }>) => { const r = this.running.get(e.data.id); this.running.delete(e.data.id); f.busy = false; r?.done(e.data.out); this.pump(); };
        f.w.onerror = (e) => { e.preventDefault(); this.close(); };
        this.pool.push(f);
      }
    } catch { this.close(); }
  }
  fold(job: Job) { return new Promise<Merged | null>((done) => { this.queue.push({ job, done }); this.pump(); }); }
  private here(job: Job) { try { return merge(job); } catch (err) { console.warn('characters: cannot batch a model', err); return null; } }
  private pump() {
    if (!this.pool.length) { for (const r of this.queue.splice(0)) r.done(this.here(r.job)); return; }
    for (const f of this.pool) {
      if (f.busy || !this.queue.length) continue;
      const r = this.queue.shift()!;
      this.running.set(this.id, r); f.busy = true; f.w.postMessage({ id: this.id++, job: r.job });
    }
  }
  close() {
    for (const f of this.pool) f.w.terminate();
    this.pool = []; this.queue.push(...this.running.values()); this.running.clear(); this.pump();
  }
}
