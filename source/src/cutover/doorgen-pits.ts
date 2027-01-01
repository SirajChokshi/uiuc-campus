
import { Matrix4 } from 'three/webgpu';
import type { Any } from './api.ts';
import { SHIELD_WGSL, shieldPits, shielded, type Shield } from './walkin-exit-cutview-shield.ts';

type XZ = readonly [number, number];
type Ring = readonly XZ[];

export type Take = 'all' | 'ground';

export interface Pit {
  ring: Ring;
  holes?: readonly Ring[];
  lo: number; hi: number;
  take?: Take;
}
export interface Pits {
  prisms: readonly Pit[];
  zones?: readonly { zone: Pit; prisms: readonly Pit[] }[];
}
export interface ClearOptions {
  take?: Take;
  outside?: boolean;
  by?: string;
}

const GRID = 32, LATTICE = 48;
const SKY = 1e4, FAR = 1e5;
const GRASS = 0.4, LOW = 0.6;

export interface Packed { data: Float32Array; lo: [number, number, number]; hi: [number, number, number]; count: number }
interface Item { rings: Ring[]; box: number[]; lo: number; hi: number; ground: boolean; group: number; zone: boolean; set: number }

const finite = (v: number) => Math.max(-FAR, Math.min(FAR, v));
const usable = (p: Pit) => p?.ring?.length > 2 && p.hi > p.lo;

export const isGround = (f: number) => f === 2 || f === 5 || (f >= 16 && f <= 19) || f === 174 || f === 175;
const plain = (f: number) => f <= 0;

export function pack(sets: readonly { c: Pits; o?: ClearOptions }[], terrain: (x: number, z: number) => number = () => 0): Packed | null {
  const items: Item[] = [];
  let group = 0;
  const add = (p: Pit, set: number, o: ClearOptions | undefined, g = 0, zone = false) => {
    if (!usable(p)) return;
    const xs = p.ring.map((q) => q[0]), zs = p.ring.map((q) => q[1]);
    const take = p.take ?? o?.take ?? (p.hi >= SKY ? 'ground' : 'all');
    items.push({ rings: [p.ring, ...(p.holes ?? []).filter((h) => h.length > 2)], box: [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)], lo: finite(p.lo), hi: finite(p.hi), ground: take === 'ground', group: g, zone, set });
  };
  sets.forEach(({ c, o }, set) => {
    for (const z of c.zones ?? []) {
      if (!usable(z.zone)) continue;
      group++;
      add(z.zone, set, o, group, true);
      for (const p of z.prisms ?? []) add(p, set, o, group);
    }
    for (const p of c.prisms ?? []) add(p, set, o);
  });
  const cuts = items.filter((i) => !i.zone);
  if (!cuts.length) return null;
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity, lo = Infinity, hi = -Infinity;
  for (const i of cuts) { x0 = Math.min(x0, i.box[0]); z0 = Math.min(z0, i.box[1]); x1 = Math.max(x1, i.box[2]); z1 = Math.max(z1, i.box[3]); lo = Math.min(lo, i.lo); hi = Math.max(hi, i.hi); }
  const span = Math.max(x1 - x0, z1 - z0, 0.01);
  const cell = items.length <= 4 ? span + 0.01 : Math.max(1, span / GRID + 0.01);
  const w = Math.floor((x1 - x0) / cell) + 1, h = Math.floor((z1 - z0) / cell) + 1;
  const cells: number[][] = Array.from({ length: w * h }, () => []);
  const at = (v: number, o: number, n: number) => Math.max(0, Math.min(n - 1, Math.floor((v - o) / cell)));
  items.forEach((i, k) => {
    const b = i.box;
    if (b[2] < x0 || b[0] > x1 || b[3] < z0 || b[1] > z1) return;
    for (let j = at(b[1], z0, h); j <= at(b[3], z0, h); j++) for (let m = at(b[0], x0, w); m <= at(b[2], x0, w); m++) cells[j * w + m].push(k);
  });
  const refs = cells.reduce((n, c) => n + c.length, 0), lat = 3 + cells.length + Math.ceil(refs / 4);
  const step = Math.max(1, span / LATTICE), lw = Math.ceil((x1 - x0) / step) + 1, lh = Math.ceil((z1 - z0) / step) + 1;
  const edges = (i: Item) => i.rings.reduce((n, r) => n + r.length, 0);
  const where: number[] = [];
  let end = lat + Math.ceil((lw * lh) / 4);
  for (const i of items) { where.push(end); end += 3 + edges(i); }
  const d = new Float32Array(end * 4);
  d.set([x0, z0, 1 / cell, w, h, lo, hi, lat, 1 / step, lw, lh, 0]);
  let r = (3 + cells.length) * 4;
  cells.forEach((c, i) => { d[(3 + i) * 4] = r; d[(3 + i) * 4 + 1] = c.length; for (const k of c) d[r++] = where[k]; });
  for (let j = 0; j < lh; j++) for (let i = 0; i < lw; i++) { const y = terrain(x0 + i * step, z0 + j * step); d[lat * 4 + j * lw + i] = Number.isFinite(y) ? y : 0; }
  items.forEach((it, k) => {
    let o = where[k] * 4;
    d.set([it.box[0] - x0, it.box[1] - z0, it.box[2] - x0, it.box[3] - z0, it.lo, it.hi, edges(it), it.ground ? 1 : 0, it.set, it.zone ? -it.group : it.group, 0, 0], o);
    o += 12;
    for (const R of it.rings) for (let e = 0; e < R.length; e++, o += 4) { const a = R[e], b = R[(e + 1) % R.length]; d[o] = a[0] - x0; d[o + 1] = a[1] - z0; d[o + 2] = b[0] - x0; d[o + 3] = b[1] - z0; }
  });
  return { data: d, lo: [x0, lo, z0], hi: [x1, hi, z1], count: cuts.length };
}

export function inPits(P: Packed, x: number, y: number, z: number, family = -1) {
  const d = P.data, w = d[3], h = d[4];
  if (y < d[5] || y > d[6]) return false;
  const qx = x - d[0], qz = z - d[1], i = Math.floor(qx * d[2]), j = Math.floor(qz * d[2]);
  if (i < 0 || j < 0 || i >= w || j >= h) return false;
  const c = (3 + j * w + i) * 4;
  let zoned = -1, zone = 0;
  for (let k = 0; k < d[c + 1]; k++) {
    const o = d[d[c] + k] * 4, set = d[o + 8], g = d[o + 9];
    if (zoned === set ? g !== zone : g > 0) continue;
    if (qx < d[o] || qz < d[o + 1] || qx > d[o + 2] || qz > d[o + 3] || y < d[o + 4] || y > d[o + 5]) continue;
    let inside = false;
    for (let e = 0; e < d[o + 6]; e++) {
      const q = o + 12 + e * 4, ax = d[q], az = d[q + 1], bx = d[q + 2], bz = d[q + 3];
      if ((az > qz) !== (bz > qz) && qx < ax + ((qz - az) / (bz - az)) * (bx - ax)) inside = !inside;
    }
    if (!inside) continue;
    if (g < 0) { zoned = set; zone = -g; continue; }
    if (!d[o + 7]) return !shielded(d, x, y, z, family);
    const li = Math.min(d[9] - 1, Math.round(qx * d[8])), lj = Math.min(d[10] - 1, Math.round(qz * d[8])), over = y - d[d[7] * 4 + lj * d[9] + li];
    if (isGround(family) || (plain(family) && over <= LOW) || (family === 3 && over <= GRASS)) return !shielded(d, x, y, z, family);
  }
  return false;
}

const EMPTY: Record<string, string> = { output: 'vec4f(0.0, 0.0, 0.0, 1.0)' };

export const pitsWGSL = (names: string[], gbuf: boolean) =>   `
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}
struct U { view: mat4x4f, toWorld: mat4x4f, k: vec4f, at: vec4f };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var z: texture_depth_2d;
@group(0) @binding(2) var<storage, read> P: array<vec4f>;
${gbuf ? '@group(0) @binding(3) var g0: texture_2d<f32>;' : ''}
fn one(i: u32) -> f32 { return P[i >> 2u][i & 3u]; }
fn terrain(q: vec2f) -> f32 {
  let l = P[2];
  let c = vec2u(clamp(round(q * l.x), vec2f(0.0), l.yz - 1.0));
  return one(u32(P[1].w) * 4u + c.y * u32(l.y) + c.x);
}
fn ground(f: i32, q: vec2f, y: f32) -> bool {
  if (f == 2 || f == 5 || (f >= 16 && f <= 19) || f == 174 || f == 175) { return true; }
  if (f <= 0) { return y - terrain(q) <= ${LOW}; }
  return f == 3 && y - terrain(q) <= ${GRASS};
}
${SHIELD_WGSL}
fn within(w: vec3f, f: i32) -> bool {
  let a = P[0]; let b = P[1];
  if (w.y < b.y || w.y > b.z) { return false; }
  let q = w.xz - a.xy;
  let c = floor(q * a.z);
  if (any(c < vec2f(0.0)) || c.x >= a.w || c.y >= b.x) { return false; }
  let cell = P[3u + u32(c.y) * u32(a.w) + u32(c.x)];
  var zoned = -1.0; var zone = 0.0;
  for (var k = 0u; k < u32(cell.y); k++) {
    let o = u32(one(u32(cell.x) + k));
    let m = P[o + 2u];
    if (zoned == m.x) { if (m.y != zone) { continue; } } else if (m.y > 0.0) { continue; }
    let box = P[o]; let s = P[o + 1u];
    if (any(q < box.xy) || any(q > box.zw) || w.y < s.x || w.y > s.y) { continue; }
    var hit = false;
    for (var e = 0u; e < u32(s.z); e++) {
      let n = P[o + 3u + e];
      if ((n.y > q.y) != (n.w > q.y) && q.x < n.x + (q.y - n.y) / (n.w - n.y) * (n.z - n.x)) { hit = !hit; }
    }
    if (!hit) { continue; }
    if (m.y < 0.0) { zoned = m.x; zone = -m.y; continue; }
    if (s.w == 0.0 || ground(f, q, w.y)) { return !porchKept(w, f); }
  }
  return false;
}
struct O { ${names.map((_, i) => `@location(${i}) o${i}: vec4f,`).join(' ')} @builtin(frag_depth) d: f32 };
@fragment fn fs(@builtin(position) p: vec4f) -> O {
  let d = textureLoad(z, vec2i(p.xy), 0);
  if (d >= 1.0) { discard; }
  let h = u.toWorld * vec4f(p.xy * u.k.yz * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0), d, 1.0);
  var f = -1;
  ${gbuf ? `let sn = vec2f(textureDimensions(g0));
  let g = textureLoad(g0, vec2i(min(p.xy * u.k.yz * sn, sn - 1.0)), 0);
  if (g.w > 0.0) { f = i32(round(g.w * 255.0)) - 1; }` : ''}
  if (!within(h.xyz / h.w, f)) { discard; }
  return O(${names.map((n) => EMPTY[n] ?? 'vec4f(0.0)').join(', ')}, 1.0);
}`;

export function cover(m: ArrayLike<number>, lo: ArrayLike<number>, hi: ArrayLike<number>, W: number, H: number): [number, number, number, number] | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, behind = 0;
  for (let i = 0; i < 8; i++) {
    const x = i & 1 ? hi[0] : lo[0], y = i & 2 ? hi[1] : lo[1], z = i & 4 ? hi[2] : lo[2];
    const w = m[3] * x + m[7] * y + m[11] * z + m[15];
    if (w < 0.05) { behind++; continue; }
    const sx = ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w * 0.5 + 0.5) * W, sy = (0.5 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w * 0.5) * H;
    x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
  }
  if (behind === 8) return null;
  if (behind) return [0, 0, W, H];
  const a = Math.max(0, Math.floor(x0) - 1), b = Math.max(0, Math.floor(y0) - 1), c = Math.min(W, Math.ceil(x1) + 1), d = Math.min(H, Math.ceil(y1) + 1);
  return c > a && d > b ? [a, b, c - a, d - b] : null;
}

interface Held { c: Pits; o: ClearOptions }
interface Layer { packed: Packed | null; buf: GPUBuffer | null; key: Any[]; group: GPUBindGroup | null; desc: GPURenderPassDescriptor | null }
const blank = (): Layer => ({ packed: null, buf: null, key: [], group: null, desc: null });

export class Cleared {
  readonly stats = { held: 0, prisms: 0, frames: 0 };
  on = true;
  terrain: (x: number, z: number) => number = () => 0;
  private held = new Set<Held>();
  private all = blank();
  private outer = blank();
  private dirty = false;
  private I: Any = null;
  private U: GPUBuffer | null = null;
  private pipe: { key: string; pipe: GPURenderPipeline; layout: GPUBindGroupLayout } | null = null;
  private job = '';
  private m = new Matrix4();
  private shield: Shield | null = null;
  private bare: Packed | null = null;

  get now() { this.fresh(); return this.all.packed; }
  list() { return [...this.held].map((h) => ({ by: h.o.by ?? '', prisms: h.c.prisms.length, take: h.o.take ?? null, outside: !!h.o.outside })); }
  has(x: number, y: number, z: number, family = -1) { const P = this.now; return !!P && inPits(P, x, y, z, family); }

  clear(c: Pits, o: ClearOptions = {}): (() => void) | null {
    if (!c?.prisms?.some?.(usable)) return null;
    const e = { c, o };
    this.held.add(e); this.dirty = true; this.stats.held = this.held.size;
    this.warm();
    return () => { if (this.held.delete(e)) { this.dirty = true; this.stats.held = this.held.size; if (!this.held.size) this.fresh(); } };
  }

  spare(S: Shield | null) {
    if (S === this.shield) return;
    this.shield = S;
    this.fresh();
    if (this.bare && (this.all.packed !== this.bare || shieldPits(this.bare, S) !== this.bare)) this.fill(this.all, [], this.bare);
  }

  private fill(L: Layer, list: Held[], again?: Packed) {
    L.buf?.destroy();
    Object.assign(L, blank());
    const seen = new Set<Pits>();
    L.packed = again ?? pack(list.filter((h) => !seen.has(h.c) && !!seen.add(h.c)), this.terrain);
    if (L === this.all) { this.bare = L.packed; if (L.packed) L.packed = shieldPits(L.packed, this.shield); }
    if (L.packed && this.I) {
      const d: GPUDevice = this.I.dev;
      L.buf = d.createBuffer({ label: 'doorgen.pits', size: L.packed.data.byteLength, usage: 0x88 });
      d.queue.writeBuffer(L.buf, 0, L.packed.data as Float32Array<ArrayBuffer>);
    }
  }
  private fresh() {
    if (!this.dirty) return;
    this.dirty = false;
    const list = [...this.held];
    this.fill(this.all, list);
    this.fill(this.outer, list.filter((h) => h.o.outside));
    this.stats.prisms = this.all.packed?.count ?? 0;
  }

  join(I: Any) {
    if (this.I || typeof I?.seed !== 'function' || !(I.U instanceof Float32Array) || !I.dev) return;
    this.I = I; this.dirty = true;
    this.U = (I.dev as GPUDevice).createBuffer({ label: 'doorgen.pits', size: 160, usage: 0x48 });
    const after = (seed: Any) => {
      const f: Any = (t: Any) => {
        const ok = seed.call(I, t);
        if (ok && f === now && this.held.size && this.on) {
          try { this.draw(t); } catch (e) { this.on = false; console.warn('[doorgen] ground clearing is off', e); }
        }
        return ok;
      };
      return f;
    };
    let now = after(I.seed);
    Object.defineProperty(I, 'seed', { configurable: true, enumerable: true, get: () => now, set: (f) => { if (f !== now) now = after(f); } });
  }

  private describe(names: string[], formats: GPUTextureFormat[], depth: GPUTextureFormat, gbuf: boolean): GPURenderPipelineDescriptor {
    const module = (this.I.dev as GPUDevice).createShaderModule({ label: 'doorgen.pits', code: pitsWGSL(names, gbuf) });
    return { label: 'doorgen.pits', layout: 'auto', vertex: { module, entryPoint: 'vs' }, fragment: { module, entryPoint: 'fs', targets: formats.map((format) => ({ format })) }, depthStencil: { format: depth, depthWriteEnabled: true, depthCompare: 'always' } };
  }

  warm() {
    const I = this.I ?? (globalThis as Any).__inlight;
    if (!this.I && I) this.join(I);
    if (!this.I || this.job) return;
    const names = ['output', 'normal', 'albedo', 'indirect'], formats: GPUTextureFormat[] = names.map((n) => (n === 'albedo' ? 'rgba8unorm' : 'rgba16float'));
    const z = this.I.env?.movers?.target?.depthTexture, depth: GPUTextureFormat | undefined = z && this.I.r.backend.get(z)?.texture?.format;
    if (!depth) return;
    const gbuf = !!this.I.E?.app?.shade?.slots?.[0];
    const key = (this.job = [...names, ...formats, depth, gbuf].join());
    (this.I.dev as GPUDevice).createRenderPipelineAsync(this.describe(names, formats, depth, gbuf)).then((pipe) => {
      if (!this.pipe) this.pipe = { key, pipe, layout: pipe.getBindGroupLayout(0) };
    }, (e) => { console.warn('[doorgen] ground clearing is off', e); this.on = false; });
  }

  private draw(t: Any) {
    this.fresh();
    const I = this.I, h = I.hook, v = (globalThis as Any).__door?.view;
    const L = v?.live && v.eye === 'outside' ? this.outer : this.all, P = L.packed;
    if (!P || !L.buf || !h) return;
    const box = cover(this.m.fromArray(I.U, 16).invert().elements, P.lo, P.hi, h.width, h.height);
    if (!box) return;
    const be = I.r.backend, d: GPUDevice = I.dev;
    const tex: GPUTexture[] = [...t.textures, t.depthTexture].map((x: Any) => be.get(x).texture);
    const key = [h.depth, h.g0 ?? null, ...tex];
    if (key.some((k, i) => k !== L.key[i])) {
      const names = t.textures.map((x: Any) => x.name), formats = tex.slice(0, -1).map((x) => x.format), depth = tex[tex.length - 1].format, pk = [...names, ...formats, depth, !!h.g0].join();
      if (this.pipe?.key !== pk) { const pipe = d.createRenderPipeline(this.describe(names, formats, depth, !!h.g0)); this.pipe = { key: pk, pipe, layout: pipe.getBindGroupLayout(0) }; }
      L.key = key;
      const entries: GPUBindGroupEntry[] = [{ binding: 0, resource: { buffer: this.U! } }, { binding: 1, resource: h.depth }, { binding: 2, resource: { buffer: L.buf } }];
      if (h.g0) entries.push({ binding: 3, resource: h.g0 });
      L.group = d.createBindGroup({ layout: this.pipe.layout, entries });
      const views = tex.map((x) => x.createView());
      L.desc = { label: 'doorgen.pits', colorAttachments: views.slice(0, -1).map((view) => ({ view, loadOp: 'load', storeOp: 'store' })), depthStencilAttachment: { view: views[views.length - 1], depthLoadOp: 'load', depthStoreOp: 'store' } };
    }
    d.queue.writeBuffer(this.U!, 0, I.U, 0, 40);
    const enc = d.createCommandEncoder(), e = enc.beginRenderPass(L.desc!);
    e.setPipeline(this.pipe!.pipe); e.setBindGroup(0, L.group!); e.setScissorRect(box[0], box[1], box[2], box[3]); e.draw(3); e.end();
    d.queue.submit([enc.finish()]);
    this.stats.frames++;
  }
}
