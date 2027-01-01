
import * as THREE from 'three/webgpu';
import type { Any } from './api.ts';

const WALK = 24;
const MARK = 0x5eed;

const TILES =   `
// size: tiles across and down, samples a tile, 1 when a second place was drawn.
// lens: P0, P5, P10, P14. to: the second place in the first one's view space.
struct U { size: vec4f, lens: vec4f, to: vec4f };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var here: texture_depth_2d;
@group(0) @binding(2) var there: texture_depth_2d;
// Per tile: nearest and farthest depth here, then there.
@group(0) @binding(3) var<storage, read_write> span: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> laid: array<f32>;
@group(0) @binding(5) var<storage, read_write> rim: array<atomic<u32>, 4>;

fn dims() -> vec2i { return vec2i(u.size.xy); }
fn at(c: vec2i) -> u32 { let s = dims(); let q = clamp(c, vec2i(0), s - 1); return u32(q.y * s.x + q.x); }
fn depthOf(d: f32) -> f32 { return u.lens.w / (d + u.lens.z); }

@compute @workgroup_size(8, 8) fn gather(@builtin(global_invocation_id) g: vec3u) {
  let c = vec2i(g.xy);
  if (any(c >= dims())) { return; }
  let n = i32(u.size.z);
  var a = vec2f(1.0, 0.0); var b = vec2f(1.0, 0.0);
  for (var y = 0; y < n; y++) { for (var x = 0; x < n; x++) {
    let q = c * n + vec2i(x, y);
    let d = textureLoad(here, q, 0);
    a = vec2f(min(a.x, d), max(a.y, d));
    if (u.size.w > 0.5) { let e = textureLoad(there, q, 0); b = vec2f(min(b.x, e), max(b.y, e)); }
  } }
  if (u.size.w < 0.5) { b = a; }
  span[at(c)] = vec4f(a, b);
}

// Tile coordinates of the point p of the first view's space, seen from an eye moved by o.
fn tileOf(p: vec3f, o: vec3f) -> vec2f {
  let v = p - o;
  let s = vec2f(v.x * u.lens.x, -v.y * u.lens.y) / max(-v.z, 1e-3);
  return (s * 0.5 + 0.5) * u.size.xy;
}
fn open(f: vec2f, second: bool) -> bool {
  let s = span[at(vec2i(floor(f)))];
  return select(s.y, s.w, second) >= 1.0;
}
// Whether the way from a to b crosses an open tile.
fn crosses(a: vec2f, b: vec2f, second: bool) -> bool {
  let way = b - a;
  let len = max(abs(way.x), abs(way.y));
  if (len < 0.25) { return false; }
  let n = i32(min(ceil(len * 1.5), ${WALK}.0));
  for (var i = 1; i <= n; i++) { if (open(a + way * (f32(i) / f32(n)), second)) { return true; } }
  return false;
}

@compute @workgroup_size(8, 8) fn sweep(@builtin(global_invocation_id) g: vec3u) {
  let c = vec2i(g.xy);
  if (any(c >= dims())) { return; }
  let s = span[at(c)];
  var near = min(s.x, s.z);
  var beside = false;
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    let e = span[at(c + vec2i(i, j))];
    near = min(near, min(e.x, e.z));
    beside = beside || e.y >= 1.0 || e.w >= 1.0;
  } }
  if (beside && s.y < 1.0) { atomicMin(&rim[0], bitcast<u32>(depthOf(s.x))); }
  if (c.x == 0 && c.y == 0) { atomicStore(&rim[1], ${MARK}u); }
  var out = max(s.y, s.w);
  if (u.size.w > 0.5 && out < 1.0) {
    let mid = vec2f(c) + 0.5;
    let k = mid / u.size.xy * 2.0 - 1.0;
    let dir = vec3f(k.x / u.lens.x, -k.y / u.lens.y, -1.0);
    let o = u.to.xyz;
    let z = depthOf(near);
    let t = z + o.z;
    // A wall the eye is about to pass through hides nothing for sure.
    if (t < 0.25) { out = 1.0; }
    // Between the two places, what shows in this direction crosses these tiles of either.
    else if (crosses(mid, tileOf(o + dir * t, vec3f(0.0)), false) || crosses(mid, tileOf(dir * z, o), true)) { out = 1.0; }
  }
  laid[at(c)] = out;
}`;

const LAY =   `
struct U { size: vec4f, lens: vec4f, to: vec4f };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read> laid: array<f32>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}
@fragment fn fs(@builtin(position) p: vec4f) -> @builtin(frag_depth) f32 {
  let c = vec2u(p.xy) / u32(u.size.z);
  return laid[c.y * u32(u.size.x) + c.x];
}`;

const M = new THREE.Matrix4(), V = new THREE.Matrix4(), T4 = new THREE.Matrix4();

interface Pipes { gather: GPUComputePipeline; sweep: GPUComputePipeline; lay: GPURenderPipeline; cl: GPUBindGroupLayout; ll: GPUBindGroupLayout }

export class Cover {
  rim = Infinity;
  private dev: GPUDevice;
  private mask: Any;
  private P: Pipes | null = null;
  private asked = false;
  private off = false;
  private T: Any = null;
  private uni: GPUBuffer;
  private cam: GPUBuffer;
  private U = new Float32Array(12);
  private C = new Float32Array(16);
  private back: GPUBuffer | null = null;
  private reading = false;
  private owed = false;
  private tick = 0;

  constructor(mask: Any) {
    this.mask = mask; this.dev = mask.dev;
    this.uni = this.dev.createBuffer({ label: 'inreuse.cover', size: 48, usage: 0x48 });
    this.cam = this.dev.createBuffer({ label: 'inreuse.cover', size: 64, usage: 0x48 });
  }

  static knows(m: Any) { return !!m?.dev && typeof m.fill === 'function' && 'verts' in m && 'single' in m && 'count' in m && 'T' in m && 'P' in m; }

  get ready() { if (!this.asked) this.prepare(); return !!this.P && !this.off; }

  forget() { this.rim = Infinity; this.tick = 0; }

  private prepare() {
    this.asked = true;
    const d = this.dev;
    const buf = (binding: number, type: GPUBufferBindingType): GPUBindGroupLayoutEntry => ({ binding, visibility: 4, buffer: { type } });
    const cl = d.createBindGroupLayout({ entries: [buf(0, 'uniform'), { binding: 1, visibility: 4, texture: { sampleType: 'depth' } }, { binding: 2, visibility: 4, texture: { sampleType: 'depth' } }, buf(3, 'storage'), buf(4, 'storage'), buf(5, 'storage')] });
    const ll = d.createBindGroupLayout({ entries: [{ binding: 0, visibility: 2, buffer: { type: 'uniform' } }, { binding: 1, visibility: 2, buffer: { type: 'read-only-storage' } }] });
    const tm = d.createShaderModule({ label: 'inreuse.cover', code: TILES }), lm = d.createShaderModule({ label: 'inreuse.lay', code: LAY });
    const comp = (entryPoint: string) => d.createComputePipelineAsync({ label: 'inreuse.cover', layout: d.createPipelineLayout({ bindGroupLayouts: [cl] }), compute: { module: tm, entryPoint } });
    Promise.all([comp('gather'), comp('sweep'), d.createRenderPipelineAsync({
      label: 'inreuse.lay', layout: d.createPipelineLayout({ bindGroupLayouts: [ll] }), vertex: { module: lm, entryPoint: 'vs' },
      fragment: { module: lm, entryPoint: 'fs', targets: [] }, depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'always' },
    })]).then(([gather, sweep, lay]) => { this.P = { gather, sweep, lay, cl, ll }; }, (e) => { this.off = true; console.warn('[inreuse] cover kept as it is', e); });
  }

  private fit(T: Any) {
    if (this.T?.of === T) return this.T;
    this.free();
    const d = this.dev, P = this.P!, n = T.cols * T.rows, fine = Math.round(T.fine.width / T.cols);
    const tex = d.createTexture({ label: 'inreuse.cover', size: [T.fine.width, T.fine.height], format: 'depth32float', usage: 0x14 }), view = tex.createView();
    const here = T.walls.depthStencilAttachment.view;
    const span = d.createBuffer({ size: n * 16, usage: 0x80 }), laid = d.createBuffer({ size: n * 4, usage: 0x80 }), rim = d.createBuffer({ size: 16, usage: 0x8c });
    const group = (layout: GPUBindGroupLayout, list: Any[]) => d.createBindGroup({ layout, entries: list.map((r, binding) => ({ binding, resource: typeof r.mapAsync === 'function' ? { buffer: r } : r })) });
    return (this.T = {
      of: T, fine, tex, span, laid, rim,
      walls: group(this.mask.P.wl, [this.cam]), c: group(P.cl, [this.uni, here, view, span, laid, rim]), l: group(P.ll, [this.uni, laid]),
      draw: { label: 'inreuse.cover', colorAttachments: [], depthStencilAttachment: { view, depthLoadOp: 'clear', depthClearValue: 1, depthStoreOp: 'store' } },
      lay: { label: 'inreuse.lay', colorAttachments: [], depthStencilAttachment: { view: here, depthLoadOp: 'clear', depthClearValue: 1, depthStoreOp: 'store' } },
    });
  }

  free() {
    const T = this.T;
    if (!T) return;
    T.tex.destroy(); T.span.destroy(); T.laid.destroy(); T.rim.destroy();
    this.T = null;
  }

  sweep(h: Any, to: THREE.Vector3): boolean {
    const m = this.mask, T = m.T, P = m.P;
    if (!this.ready || !m.filled || !T?.fine || !T.walls || !T.g || !T.cover || !P?.wl || !P.gather || !P.across || !P.down || !P.cover || !m.verts) return false;
    const moves = to.lengthSq() > 1e-8;
    const read = !this.reading && !this.owed && (moves || this.tick++ % 8 === 0);
    if (!moves && !read) return true;
    const K = this.fit(T), enc: GPUCommandEncoder = h.enc, f = h.frame, pr = f.proj, q = this.dev.queue, x = Math.ceil(T.cols / 8), y = Math.ceil(T.rows / 8);
    V.fromArray(f.view);
    const e = V.elements, ox = e[0] * to.x + e[4] * to.y + e[8] * to.z, oy = e[1] * to.x + e[5] * to.y + e[9] * to.z, oz = e[2] * to.x + e[6] * to.y + e[10] * to.z;
    this.U.set([T.cols, T.rows, K.fine, moves ? 1 : 0, pr[0], pr[5], pr[10], pr[14], ox, oy, oz, 0]);
    q.writeBuffer(this.uni, 0, this.U);
    if (moves) {
      M.fromArray(pr).multiply(T4.makeTranslation(-ox, -oy, -oz)).multiply(V).toArray(this.C);
      q.writeBuffer(this.cam, 0, this.C);
      const p = enc.beginRenderPass(K.draw);
      p.setBindGroup(0, K.walls); p.setVertexBuffer(0, m.verts);
      if (m.single) { p.setPipeline(P.one); p.draw(m.single); }
      if (m.count > m.single) { p.setPipeline(P.two); p.draw(m.count - m.single, 1, m.single); }
      p.end();
    }
    q.writeBuffer(K.rim, 0, RESET);
    let c = enc.beginComputePass({ label: 'inreuse.cover' });
    c.setBindGroup(0, K.c);
    c.setPipeline(this.P!.gather); c.dispatchWorkgroups(x, y);
    c.setPipeline(this.P!.sweep); c.dispatchWorkgroups(x, y);
    c.end();
    if (read) {
      this.back ??= this.dev.createBuffer({ size: 16, usage: 9 });
      enc.copyBufferToBuffer(K.rim, 0, this.back, 0, 16);
      this.owed = true;
    }
    if (!moves) return true;
    const p = enc.beginRenderPass(K.lay);
    p.setPipeline(this.P!.lay); p.setBindGroup(0, K.l); p.draw(3); p.end();
    c = enc.beginComputePass({ label: 'inlight.gather' });
    c.setBindGroup(0, T.g);
    c.setPipeline(P.gather); c.dispatchWorkgroups(x, y);
    c.setPipeline(P.across); c.dispatchWorkgroups(x, y);
    c.setPipeline(P.down); c.dispatchWorkgroups(x, y);
    c.end();
    const k = enc.beginRenderPass(T.cover);
    k.setPipeline(P.cover); k.setBindGroup(0, T.c); k.draw(4, T.cols * T.rows); k.end();
    return true;
  }

  sent() {
    if (!this.owed || !this.back) return;
    this.owed = false; this.reading = true;
    const b = this.back;
    b.mapAsync(1).then(() => {
      const r = b.getMappedRange(), bits = new Uint32Array(r)[1], near = new Float32Array(r)[0];
      b.unmap(); this.reading = false;
      if (bits === MARK) this.rim = near;
    }, () => { this.reading = false; });
  }
}

const RESET = new Uint32Array([0x7f800000, 0, 0, 0]);
