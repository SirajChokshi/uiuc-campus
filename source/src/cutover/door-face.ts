import * as THREE from 'three/webgpu';
import type { Any } from './api.ts';
import { along, frontOf, type Opening } from './door-geom.ts';


const NX = 12, NY = 16, N = NX * NY;
const FRAMES = 30, PATIENCE = 60000;

const CODE =   `
struct F { toClip: mat4x4f, toWorld: mat4x4f, at: vec4f, n: vec4f, k: vec4f };
// at: centre - eye, hw; n: nx, nz, hh, reach; k: behind, w, h
@group(0) @binding(0) var<uniform> f: F;
@group(0) @binding(1) var z: texture_depth_2d;
@group(0) @binding(2) var<storage, read_write> res: array<vec2f>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= ${N}u) { return; }
  res[i] = vec2f(0.0, 0.0);
  let g = (vec2f(f32(i % ${NX}u), f32(i / ${NX}u)) + 0.5) / vec2f(${NX}.0, ${NY}.0) * 1.7 - 0.85;
  let n = f.n.xy; let side = vec2f(-n.y, n.x);
  let q = f.at.xyz + vec3f(side.x, 0.0, side.y) * (g.x * f.at.w) + vec3f(0.0, g.y * f.n.z, 0.0);
  let c = f.toClip * vec4f(q, 1.0);
  if (c.w <= 0.0) { return; }
  let ndc = c.xy / c.w;
  if (any(abs(ndc) >= vec2f(1.0))) { return; }
  let px = floor((ndc * vec2f(0.5, -0.5) + 0.5) * f.k.yz);
  res[i] = vec2f(0.0, 1.0);
  let d = textureLoad(z, vec2i(px), 0);
  if (d >= 1.0) { return; }
  let m = (px + 0.5) / f.k.yz * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0);
  let h = f.toWorld * vec4f(m, d, 1.0);
  let rel = h.xyz / h.w - f.at.xyz;
  let a = dot(rel.xz, n); let s = dot(rel.xz, side);
  if (a > f.n.w || a < -f.k.x || abs(s) > f.at.w + 0.3 || abs(rel.y) > f.n.z + 0.3) { return; }
  res[i] = vec2f(a, 2.0);
}`;

interface Ask { o: Opening; reach: number; done: (v: number | null) => void; timer: ReturnType<typeof setTimeout>; left: number }

export class Faces {
  private E: Any;
  private cam: THREE.Camera;
  private dev: GPUDevice;
  private asks: Ask[] = [];
  private pipe: Promise<GPUComputePipeline> | null = null;
  private P: GPUComputePipeline | null = null;
  private off: (() => void) | null = null;
  private U = new Float32Array(44);
  private v = new THREE.Matrix4(); private m = new THREE.Matrix4(); private t = new THREE.Matrix4();

  constructor(E: Any, cam: THREE.Camera) { this.E = E; this.cam = cam; this.dev = E.app.device; }

  get waiting() { return this.asks.length > 0; }

  ask(o: Opening, reach = 2.5): Promise<number | null> {
    this.pipe ??= this.dev.createComputePipelineAsync({ label: 'door.face', layout: 'auto', compute: { module: this.dev.createShaderModule({ label: 'door.face', code: CODE }), entryPoint: 'main' } });
    return this.pipe.then((p) => new Promise<number | null>((done) => {
      this.P = p;
      const a: Ask = { o: { ...o }, reach, done, left: FRAMES, timer: setTimeout(() => { this.drop(a); done(null); }, PATIENCE) };
      this.asks.push(a);
      this.off ??= this.E.hook('opaque', (h: Any) => this.sample(h));
    }), (e) => { console.warn('[door] faces cannot be read', e); return null; });
  }

  private drop(a: Ask) {
    clearTimeout(a.timer);
    this.asks = this.asks.filter((x) => x !== a);
    if (!this.asks.length) { this.off?.(); this.off = null; }
  }

  sample(h: Any) {
    if (!this.P || !h.depth) return;
    const W = this.cam.matrixWorld.elements, ex = W[12], ey = W[13], ez = W[14];
    for (const a of [...this.asks]) {
      const o = a.o;
      if (--a.left < 0) { this.drop(a); a.done(null); continue; }
      if (along(o, ex, ez) < 0.2) continue;
      this.v.fromArray(h.view).multiply(this.t.makeTranslation(ex, ey, ez));
      this.m.fromArray(h.proj).multiply(this.v);
      const c = new THREE.Vector3(o.x - ex, o.y - ey, o.z - ez).applyMatrix4(this.v);
      if (c.z > -0.1) continue;
      c.applyMatrix4(this.t.fromArray(h.proj));
      if (Math.abs(c.x) > 1.2 || Math.abs(c.y) > 1.2) continue;
      this.drop(a);
      const U = this.U, d = this.dev;
      this.m.toArray(U, 0); this.t.copy(this.m).invert().toArray(U, 16);
      U.set([o.x - ex, o.y - ey, o.z - ez, o.hw, o.nx, o.nz, o.hh, a.reach, (o.deep ?? 0) + 0.5, h.width, h.height, 0], 32);
      const ub = d.createBuffer({ size: U.byteLength, usage: 0x48 }), ob = d.createBuffer({ size: N * 8, usage: 0x84 }), rb = d.createBuffer({ size: N * 8, usage: 0x09 });
      d.queue.writeBuffer(ub, 0, U);
      const g = d.createBindGroup({ layout: this.P.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: ub } }, { binding: 1, resource: h.depth }, { binding: 2, resource: { buffer: ob } }] });
      const p = h.enc.beginComputePass({ label: 'door.face' });
      p.setPipeline(this.P); p.setBindGroup(0, g); p.dispatchWorkgroups(Math.ceil(N / 64)); p.end();
      h.enc.copyBufferToBuffer(ob, 0, rb, 0, N * 8);
      h.flush();
      rb.mapAsync(1).then(() => {
        const r = new Float32Array(rb.getMappedRange()), hits: number[] = [];
        let tried = 0;
        for (let i = 0; i < N; i++) { if (r[i * 2 + 1] > 0.5) tried++; if (r[i * 2 + 1] > 1.5) hits.push(r[i * 2]); }
        a.done(tried < N * 0.25 ? null : frontOf(hits, tried));
      }, () => a.done(null)).finally(() => { ub.destroy(); ob.destroy(); rb.destroy(); });
    }
  }
}
