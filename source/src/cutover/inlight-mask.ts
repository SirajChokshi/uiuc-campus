import * as THREE from 'three/webgpu';
import type { Shell } from '../core/enclosure.ts';
import type { Any } from './api.ts';



const ROWS = 48, FINE = 8;
const MARGIN = 3;
const TIGHT = 1;
const BACK = 0.3, SLACK = 0.05;

const WALLS =   `
@group(0) @binding(0) var<uniform> toClip: mat4x4f;
@vertex fn vs(@location(0) p: vec3f) -> @builtin(position) vec4f { return toClip * vec4f(p, 1.0); }`;

const GATHER =   `
struct U { size: vec4f, z: vec4f };   // size: tiles across and down, margin; z: proj[10], proj[14], back, slack
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var fine: texture_depth_2d;
@group(0) @binding(2) var<storage, read_write> mid: array<f32>;
@group(0) @binding(3) var<storage, read_write> tiles: array<f32>;
fn at(c: vec2i) -> u32 { let s = vec2i(u.size.xy); let q = clamp(c, vec2i(0), s - 1); return u32(q.y * s.x + q.x); }
fn inside(c: vec2i) -> bool { return all(c < vec2i(u.size.xy)); }
// The farthest depth in each tile.
@compute @workgroup_size(8, 8) fn gather(@builtin(global_invocation_id) g: vec3u) {
  let c = vec2i(g.xy);
  if (!inside(c)) { return; }
  var d = 0.0;
  for (var y = 0; y < ${FINE}; y++) { for (var x = 0; x < ${FINE}; x++) { d = max(d, textureLoad(fine, c * ${FINE} + vec2i(x, y), 0)); } }
  mid[at(c)] = d;
}
@compute @workgroup_size(8, 8) fn across(@builtin(global_invocation_id) g: vec3u) {
  let c = vec2i(g.xy);
  if (!inside(c)) { return; }
  let m = i32(u.size.z); var d = 0.0;
  for (var i = -m; i <= m; i++) { d = max(d, mid[at(c + vec2i(i, 0))]); }
  tiles[at(c)] = d;
}
@compute @workgroup_size(8, 8) fn down(@builtin(global_invocation_id) g: vec3u) {
  let c = vec2i(g.xy);
  if (!inside(c)) { return; }
  let m = i32(u.size.z); var d = 0.0;
  for (var i = -m; i <= m; i++) { d = max(d, tiles[at(c + vec2i(0, i))]); }
  var o = 2.0;
  if (d < 1.0) {
    let z = u.z.y / (d + u.z.x);
    let far = z * (1.0 + u.z.w) + u.z.z;
    o = min(u.z.y / far - u.z.x, 0.999999);
  }
  mid[at(c)] = o;
}`;

const COUNT =   `
@group(0) @binding(0) var<storage, read> tiles: array<f32>;
@group(0) @binding(1) var<storage, read_write> open: array<atomic<u32>>;
var<workgroup> n: atomic<u32>;
@compute @workgroup_size(64) fn count(@builtin(global_invocation_id) g: vec3u, @builtin(local_invocation_index) l: u32) {
  if (g.x < arrayLength(&tiles) && tiles[g.x] > 1.0) { atomicAdd(&n, 1u); }
  workgroupBarrier();
  if (l == 0u) { atomicAdd(&open[0], atomicLoad(&n)); atomicAdd(&open[1], 1u); }
}`;

const COVER =   `
struct U { size: vec4f, z: vec4f };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read> tiles: array<f32>;
@vertex fn vs(@builtin(vertex_index) i: u32, @builtin(instance_index) t: u32) -> @builtin(position) vec4f {
  let d = tiles[t];
  if (d > 1.0) { return vec4f(2.0, 2.0, 0.0, 1.0); }
  let w = u32(u.size.x);
  let c = (vec2f(f32(t % w), f32(t / w)) + vec2f(f32(i & 1u), f32(i >> 1u))) / u.size.xy;
  return vec4f(c.x * 2.0 - 1.0, 1.0 - c.y * 2.0, d, 1.0);
}
fn check(h: vec3u, px: vec2u, t: u32) -> u32 {
  var x = ((h.x >> 4u) * 0x9e3779b1u) ^ ((h.y >> 4u) * 0x85ebca6bu) ^ ((h.z >> 4u) * 0xc2b2ae35u) ^ (px.x * 0x27d4eb2fu + px.y * 0x165667b1u) ^ (t * 0x2c1b3c6du);
  x ^= x >> 15u; x *= 0x2c1b3c6du; x ^= x >> 13u;
  return x & 3u;
}
// A mid grey tagged as unlit, which the engine's occlusion passes over.
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let h = vec3u(0x3400u); let t = 192u;
  let w = t | (check(h, vec2u(p.xy), t) << 10u);
  let v = h | vec3u(w & 15u, (w >> 4u) & 15u, w >> 8u);
  return vec4f(unpack2x16float(v.x | (v.y << 16u)), unpack2x16float(v.z).x, 1.0);
}`;

interface Pipes { count: GPUComputePipeline; nl: GPUBindGroupLayout; one: GPURenderPipeline; two: GPURenderPipeline; gather: GPUComputePipeline; across: GPUComputePipeline; down: GPUComputePipeline; cover: GPURenderPipeline; tag: GPURenderPipeline; wl: GPUBindGroupLayout; gl: GPUBindGroupLayout; cl: GPUBindGroupLayout }

const group = (d: GPUDevice, layout: GPUBindGroupLayout, list: Any[]) => d.createBindGroup({ layout, entries: list.map((r, binding) => ({ binding, resource: r instanceof GPUBuffer ? { buffer: r } : r })) });

export class Mask {
  on = true;
  margin = MARGIN;
  tight = TIGHT;
  filled = false;
  private dev: GPUDevice;
  private P: Pipes | null = null;
  private asked = false;
  private cam: GPUBuffer;
  private uni: GPUBuffer;
  private M = new Float32Array(16);
  private U = new Float32Array(8);
  private m = new THREE.Matrix4();
  private v = new THREE.Matrix4();
  private shell: Shell | null = null;
  private verts: GPUBuffer | null = null;
  private single = 0;
  private count = 0;
  private wg: GPUBindGroup | null = null;
  private T: Any = null;

  constructor(dev: GPUDevice) {
    this.dev = dev;
    this.cam = dev.createBuffer({ size: 64, usage: 0x48 });
    this.uni = dev.createBuffer({ size: 32, usage: 0x48 });
  }

  prepare(depth: GPUTextureFormat, color: GPUTextureFormat) {
    if (this.asked) return;
    this.asked = true;
    const d = this.dev;
    const lay = (visibility: number, ...e: Any[]) => d.createBindGroupLayout({ entries: e.map((x, binding) => ({ binding, visibility, ...x })) });
    const uni = { buffer: { type: 'uniform' } }, rw = { buffer: { type: 'storage' } };
    const wl = lay(1, uni), gl = lay(4, uni, { texture: { sampleType: 'depth' } }, rw, rw), cl = lay(1, uni, { buffer: { type: 'read-only-storage' } });
    const pl = (l: GPUBindGroupLayout) => d.createPipelineLayout({ bindGroupLayouts: [l] });
    const wm = d.createShaderModule({ label: 'inlight.walls', code: WALLS }), gm = d.createShaderModule({ label: 'inlight.gather', code: GATHER }), cm = d.createShaderModule({ label: 'inlight.cover', code: COVER });
    const W = pl(wl), G = pl(gl), C = pl(cl), nl = lay(4, { buffer: { type: 'read-only-storage' } }, rw);
    const wall = (cullMode: GPUCullMode) => d.createRenderPipelineAsync({ label: 'inlight.walls', layout: W, vertex: { module: wm, entryPoint: 'vs', buffers: [{ arrayStride: 12, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }] }] }, primitive: { cullMode }, depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' } });
    const comp = (entryPoint: string) => d.createComputePipelineAsync({ label: 'inlight.gather', layout: G, compute: { module: gm, entryPoint } });
    const vertex = { module: cm, entryPoint: 'vs' }, primitive = { topology: 'triangle-strip' as const };
    const count = d.createComputePipelineAsync({ label: 'inlight.count', layout: pl(nl), compute: { module: d.createShaderModule({ label: 'inlight.count', code: COUNT }), entryPoint: 'count' } });
    Promise.all([
      wall('back'), wall('none'), comp('gather'), comp('across'), comp('down'),
      d.createRenderPipelineAsync({ label: 'inlight.cover', layout: C, vertex, primitive, depthStencil: { format: depth, depthWriteEnabled: true, depthCompare: 'always' } }),
      d.createRenderPipelineAsync({ label: 'inlight.tag', layout: C, vertex, primitive, fragment: { module: cm, entryPoint: 'fs', targets: [{ format: color }] }, depthStencil: { format: depth, depthWriteEnabled: false, depthCompare: 'less-equal' } }),
      count,
    ]).then(([one, two, gather, across, down, cover, tag, count]) => { this.P = { one, two, gather, across, down, cover, tag, count, wl, gl, cl, nl }; this.wg = group(d, wl, [this.cam]); },
      (e) => { this.on = false; console.warn('[inlight] cover off', e); });
  }

  use(shell: Shell | null, cam?: THREE.PerspectiveCamera) {
    this.filled = false;
    this.next = shell;
    this.edge = shell?.tight ? this.tight : this.margin;
    if (shell && cam) { this.pose.at.setFromMatrixPosition(cam.matrixWorld); cam.getWorldDirection(this.pose.dir); this.pose.fov = cam.fov; }
  }
  private next: Shell | null = null;
  private edge = MARGIN;

  private load(s: Shell) {
    this.shell = s;
    this.verts?.destroy();
    const a = new Float32Array(s.tris * 9);
    let o = 0;
    for (const two of [false, true]) {
      for (const p of s.patches) if (p.two === two) { a.set(p.t, o); o += p.t.length; }
      if (!two) this.single = o / 3;
    }
    this.count = o / 3;
    this.verts = this.dev.createBuffer({ label: 'inlight.walls', size: Math.max(16, a.byteLength), usage: 0x28 });
    this.dev.queue.writeBuffer(this.verts, 0, a);
  }

  drop() { this.verts?.destroy(); this.verts = null; this.shell = null; this.next = null; this.filled = false; this.seen = null; }

  private seen: { shell: Shell; at: THREE.Vector3; dir: THREE.Vector3; fov: number; open: number } | null = null;
  private reading = false;
  private back: GPUBuffer | null = null;
  private at = new THREE.Vector3();
  private dir = new THREE.Vector3();
  share = 1;

  closed(shell: Shell | null, cam: THREE.PerspectiveCamera) {
    const s = this.seen;
    if (!this.on || !s || s.shell !== shell || s.open > 0) return false;
    this.at.setFromMatrixPosition(cam.matrixWorld); cam.getWorldDirection(this.dir);
    const turn = (this.edge / ROWS / 3) * THREE.MathUtils.degToRad(cam.fov);
    return Math.abs(cam.fov - s.fov) < 0.5 && this.at.distanceToSquared(s.at) < 0.05 * 0.05 && this.dir.angleTo(s.dir) < turn;
  }
  private pose: { at: THREE.Vector3; dir: THREE.Vector3; fov: number } = { at: new THREE.Vector3(), dir: new THREE.Vector3(), fov: 60 };

  private fit(h: Any) {
    if (this.T && this.T.depth === h.depth && this.T.w === h.width && this.T.h === h.height) return this.T;
    this.free();
    const d = this.dev, P = this.P!, rows = ROWS, cols = Math.max(8, Math.round((ROWS * h.width) / h.height));
    const fine = d.createTexture({ label: 'inlight.fine', size: [cols * FINE, rows * FINE], format: 'depth32float', usage: 0x14 }), fv = fine.createView();
    const buf = () => d.createBuffer({ size: cols * rows * 4, usage: 0x84 }), mid = buf(), tiles = buf();
    const open = d.createBuffer({ size: 16, usage: 0x8c });
    return (this.T = {
      open, n: group(d, P.nl, [mid, open]),
      depth: h.depth, w: h.width, h: h.height, cols, rows, fine, mid, tiles,
      walls: { label: 'inlight.walls', colorAttachments: [], depthStencilAttachment: { view: fv, depthLoadOp: 'clear', depthClearValue: 1, depthStoreOp: 'store' } },
      cover: { label: 'inlight.cover', colorAttachments: [], depthStencilAttachment: { view: h.depth, depthLoadOp: 'clear', depthClearValue: 1, depthStoreOp: 'store' } },
      g: group(d, P.gl, [this.uni, fv, mid, tiles]), c: group(d, P.cl, [this.uni, mid]), tag: null, tagOf: null,
    });
  }
  free() { if (this.T) { this.T.open.destroy(); this.T.fine.destroy(); this.T.mid.destroy(); this.T.tiles.destroy(); this.T = null; } }

  fill(h: Any) {
    const s = this.next, P = this.P;
    if (!this.on || !s || !s.tris) return;
    if (!P) { this.prepare(h.depthTexture.format, 'rgba16float'); return; }
    if (s !== this.shell) this.load(s);
    const T = this.fit(h), q = this.dev.queue, f = h.frame, pr = f.proj;
    this.m.fromArray(pr).multiply(this.v.fromArray(f.view)).toArray(this.M);
    q.writeBuffer(this.cam, 0, this.M);
    this.U.set([T.cols, T.rows, this.edge, 0, pr[10], pr[14], BACK, SLACK]);
    q.writeBuffer(this.uni, 0, this.U);
    let e = h.enc.beginRenderPass(T.walls);
    e.setBindGroup(0, this.wg); e.setVertexBuffer(0, this.verts);
    if (this.single) { e.setPipeline(P.one); e.draw(this.single); }
    if (this.count > this.single) { e.setPipeline(P.two); e.draw(this.count - this.single, 1, this.single); }
    e.end();
    const read = !this.reading;
    if (read) h.enc.clearBuffer(T.open);
    const c = h.enc.beginComputePass({ label: 'inlight.gather' }), x = Math.ceil(T.cols / 8), y = Math.ceil(T.rows / 8);
    c.setBindGroup(0, T.g);
    c.setPipeline(P.gather); c.dispatchWorkgroups(x, y);
    c.setPipeline(P.across); c.dispatchWorkgroups(x, y);
    c.setPipeline(P.down); c.dispatchWorkgroups(x, y);
    if (read) { c.setPipeline(P.count); c.setBindGroup(0, T.n); c.dispatchWorkgroups(Math.ceil((T.cols * T.rows) / 64)); }
    c.end();
    if (read) this.read(h.enc, T, s);
    e = h.enc.beginRenderPass(T.cover);
    e.setPipeline(P.cover); e.setBindGroup(0, T.c); e.draw(4, T.cols * T.rows); e.end();
    this.filled = true;
  }

  private read(enc: GPUCommandEncoder, T: Any, shell: Shell) {
    const b = (this.back ??= this.dev.createBuffer({ size: 16, usage: 9 }));
    enc.copyBufferToBuffer(T.open, 0, b, 0, 16);
    this.reading = true;
    const at = this.pose.at.clone(), dir = this.pose.dir.clone(), fov = this.pose.fov, all = T.cols * T.rows;
    this.owed = () => {
      this.owed = null;
      b.mapAsync(1).then(() => {
        const [open, groups] = new Uint32Array(b.getMappedRange());
        b.unmap();
        this.reading = false;
        if (shell === this.shell && groups === Math.ceil(all / 64)) { this.seen = { shell, at, dir, fov, open }; this.share = open / all; }
      }, () => { this.reading = false; });
    };
  }
  private owed: (() => void) | null = null;
  sent() { this.owed?.(); }

  tag(h: Any) {
    const T = this.T;
    if (!this.filled || !T || !this.P) return;
    if (T.tagOf !== h.color) { T.tagOf = h.color; T.tag = { label: 'inlight.tag', colorAttachments: [{ view: h.color, loadOp: 'load', storeOp: 'store' }], depthStencilAttachment: { view: T.depth, depthReadOnly: true } }; }
    const e = h.enc.beginRenderPass(T.tag);
    e.setPipeline(this.P.tag); e.setBindGroup(0, T.c); e.draw(4, T.cols * T.rows); e.end();
  }
}
