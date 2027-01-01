import * as THREE from 'three/webgpu';
import type { Ctx } from '../core/types.ts';
import { groundGlows, type GroundGlow } from '../modules/vehicles/r-night-underglow.ts';
import { cut, type Any } from './api.ts';
import { into, uniform } from './compose-gpu.ts';




const MOST = 4, ROW = 28;
const LIFT = 0.06, SOFT = 0.1, REACH = 2.5;

const CODE =   `
struct G { a: vec4f, b: vec4f, c: vec4f, col: vec4f, ext: vec4f, hubs: vec4f, clear: vec4f };
struct U { toClip: mat4x4f, g: array<G, ${MOST}> };
@group(0) @binding(0) var<uniform> u: U;
struct V { @builtin(position) pos: vec4f, @location(0) at: vec2f, @location(1) @interpolate(flat) i: u32 };

@vertex fn vs(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> V {
  let g = u.g[i];
  let at = (vec2f(f32(v & 1u), f32(v >> 1u)) * 2.0 - 1.0) * g.ext.zw;
  let l = vec3f(at.x, ${LIFT}, at.y) - vec3f(g.a.w, g.b.w, g.c.w);
  var c = u.toClip * vec4f(g.a.xyz * l.x + g.b.xyz * l.y + g.c.xyz * l.z, 1.0);
  // A hair nearer, in place of three.js' polygon offset.
  c.z -= 2e-6 * c.w;
  return V(c, at, i);
}

fn hidden(o: vec3f, d: vec3f, r: f32, half: f32) -> f32 {
  let inv = 1.0 / select(1e-5, d.x, abs(d.x) >= 1e-5);
  let a = (-half - o.x) * inv; let b = (half - o.x) * inv;
  let t0 = max(min(a, b), 0.0); let t1 = min(max(a, b), 1.0);
  let p = o.yz + d.yz * t0; let q = d.yz;
  let s = clamp(-dot(p, q) / max(dot(q, q), 1e-8), 0.0, max(t1 - t0, 0.0));
  return (1.0 - smoothstep(r, r + ${SOFT}, length(p + q * s))) * step(t0, t1);
}
fn back(q: vec3f, cs: f32, sn: f32) -> vec3f { return vec3f(q.x * cs - q.z * sn, q.y, q.x * sn + q.z * cs); }

@fragment fn fs(v: V) -> @location(0) vec4f {
  let g = u.g[v.i]; let H = g.hubs; let C = g.clear;
  let e = max(abs(v.at) - g.ext.xy, vec2f(0.0)) / (g.ext.zw - g.ext.xy);
  let k = max(0.0, 1.0 - length(e));
  let lit = k * k * (3.0 - 2.0 * k);
  if (lit <= 0.0) { discard; }
  let P = vec3f(v.at.x, ${LIFT}, v.at.y);
  let E = vec3f(g.a.w, g.b.w, g.c.w);
  let toEye = E - P;
  let down = toEye * (${LIFT} / max(toEye.y, 1e-4));
  let G0 = P - down * min(1.0 / max(length(down), 1e-4), 1.0);
  let d = toEye * min(${REACH} / max(length(toEye), 1e-4), 1.0);
  let side = select(-1.0, 1.0, G0.x + d.x * 0.3 >= 0.0) * H.x;
  let cs = cos(C.z); let sn = sin(C.z);
  let front = hidden(back(G0 - vec3f(side, H.y, H.z), cs, sn), back(d, cs, sn), C.x, C.y);
  let rear = hidden(G0 - vec3f(side, H.y, H.w), d, C.x, C.y);
  return vec4f(g.col.rgb * (lit * (1.0 - max(front, rear))), 0.0);
}`;

const shown = (o: THREE.Object3D | null, scene: THREE.Object3D) => {
  for (; o; o = o.parent) { if (!o.visible) return false; if (o === scene) return true; }
  return false;
};

class UnderglowPass {
  readonly stats = { drawn: 0 };
  private ctx: Ctx; private E: Any; private dev: GPUDevice;
  private pipe: GPURenderPipeline; private buf: GPUBuffer; private group: GPUBindGroup;
  private U = new Float32Array(16 + MOST * ROW);
  private held: GroundGlow[] = [];
  private eye = new THREE.Vector3(); private m = new THREE.Matrix4(); private vp = new THREE.Matrix4(); private t = new THREE.Matrix4();
  private desc: GPURenderPassDescriptor = { label: 'compose.underglow', colorAttachments: [into(null!)], depthStencilAttachment: { view: null!, depthReadOnly: true } };

  private constructor(ctx: Ctx, E: Any, pipe: GPURenderPipeline) {
    this.ctx = ctx; this.E = E; this.dev = E.app.device; this.pipe = pipe;
    this.buf = uniform(this.dev, this.U.byteLength);
    this.group = this.dev.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: this.buf } }] });
    cut.notes.underglow = this.stats;
  }

  static async open(ctx: Ctx, E: Any) {
    try {
      const d: GPUDevice = E.app.device, module = d.createShaderModule({ label: 'compose.underglow', code: CODE });
      const pipe = await d.createRenderPipelineAsync({
        label: 'compose.underglow', layout: 'auto', vertex: { module, entryPoint: 'vs' }, primitive: { topology: 'triangle-strip' },
        fragment: { module, entryPoint: 'fs', targets: [{ format: 'rgba16float', blend: { color: { srcFactor: 'one', dstFactor: 'one', operation: 'add' }, alpha: { srcFactor: 'zero', dstFactor: 'one', operation: 'add' } } }] },
        depthStencil: { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'less-equal' },
      });
      return new UnderglowPass(ctx, E, pipe);
    } catch (e) { console.warn('compose: underglow stays with three.js', e); return null; }
  }

  hold(on: boolean) {
    this.held.length = 0; this.stats.drawn = 0;
    if (!on || !groundGlows.size) return;
    for (const g of groundGlows) {
      if (this.held.length >= MOST) break;
      if (!shown(g.mesh, this.ctx.scene)) continue;
      g.mesh.visible = false; this.held.push(g);
    }
  }

  release() { for (const g of this.held) g.mesh.visible = true; }

  draw(h: Any, gain: number) {
    const n = this.held.length;
    if (!n) return;
    const f = this.E.app.frame, U = this.U, eye = this.eye.setFromMatrixPosition(this.ctx.camera.matrixWorld);
    this.vp.multiplyMatrices(this.m.fromArray(f.proj), this.t.fromArray(f.view)).multiply(this.m.makeTranslation(eye.x, eye.y, eye.z)).toArray(U, 0);
    for (let i = 0; i < n; i++) {
      const g = this.held[i], F = g.fit, c = g.hue.value, k = g.strength.value * gain, o = 16 + i * ROW;
      const e = g.mesh.parent!.matrixWorld.elements, x = e[12] - eye.x, y = e[13] - eye.y, z = e[14] - eye.z;
      for (let j = 0; j < 3; j++) {
        const ax = e[j * 4], ay = e[j * 4 + 1], az = e[j * 4 + 2], q = o + j * 4;
        U[q] = ax; U[q + 1] = ay; U[q + 2] = az; U[q + 3] = -(ax * x + ay * y + az * z) - (j === 2 ? F.mid : 0);
      }
      U.set([c.r * k, c.g * k, c.b * k, 0, F.coreX, F.coreZ, F.halfX, F.halfZ, F.track, F.hub, F.fore - F.mid, F.aft - F.mid, F.r, F.half, g.steer, 0], o + 12);
    }
    this.dev.queue.writeBuffer(this.buf, 0, U, 0, 16 + n * ROW);
    (this.desc.colorAttachments as GPURenderPassColorAttachment[])[0].view = h.color;
    this.desc.depthStencilAttachment!.view = h.depth;
    const p: GPURenderPassEncoder = h.enc.beginRenderPass(this.desc);
    p.setPipeline(this.pipe); p.setBindGroup(0, this.group); p.draw(4, n); p.end();
    this.stats.drawn = n; this.held.length = 0;
  }
}

export async function underglowAfter(ctx: Ctx, E: Any, c: { on: boolean; grounding: { on: boolean } | null; light: { gain: number } }, movers: Any) {
  if (!c.grounding) return;
  const U = await UnderglowPass.open(ctx, E);
  if (!U) return;
  const paint = movers.paint.bind(movers);
  movers.paint = (over: boolean) => {
    U.hold(over && !!c.grounding?.on);
    try { return paint(over); } finally { U.release(); }
  };
  E.hook('hdr', (h: Any) => { if (c.on) U.draw(h, c.light.gain); });
}
