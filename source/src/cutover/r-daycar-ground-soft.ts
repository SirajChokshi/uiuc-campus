import type { Any } from './api.ts';
import { into, uniform } from './compose-gpu.ts';



const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

const VEIL = 6, LOW_SUN = 0.25;
const NEAR = 0.1, WIDE = 0.28;
const SIDE = 512, SIDE_LOW = 256;

export function veilOf(link: Any, shared: Any): number {
  const w = link.weather ?? {}, E = shared?.rEnv, S = shared?.rTod?.shadow;
  if (S && Number.isFinite(S.soft) && E?.live && E.keyDir) {
    const low = 1 + LOW_SUN * smooth(0.3, 0.12, E.keyDir[1]);
    return Math.min(1, Math.max(0, (S.soft / low - 1) / VEIL));
  }
  return Math.max(smooth(1, 0.1, w.through ?? 1), (w.deck ?? 0) * 0.8, smooth(0.002, 0.02, w.fog ?? 0) * 0.8);
}

export function strengthOf(link: Any): number {
  const s = link?.active ? link.movers?.shadow : 1;
  return typeof s === 'number' && Number.isFinite(s) ? Math.min(1, Math.max(0, s)) : 1;
}

export const heldByNight = () => !!(globalThis as Any).__mapcarNight?.ground?.swapped;

export const castStrength = (k: number, link: Any, held: boolean) => (held ? k : k * strengthOf(link));

const LIT = /fn daycarLit\(([^)]*)\) -> f32 \{/;

const atlas = (side: number) =>   `
const DAYCAR_ATLAS = vec2f(${side * 1.5}.0, ${side}.0);
/** Left edge and side of cascade i's square. */
fn daycarSquare(i: i32) -> vec2f { return select(vec2f(0.0, ${side}.0), vec2f(${side}.0, ${side / 2}.0), i == 0); }
fn daycarIn(c: vec2f, sq: vec2f) -> vec2f { return (clamp(c, vec2f(0.5), vec2f(sq.y - 0.5)) + vec2f(sq.x, 0.0)) / DAYCAR_ATLAS; }
`;

export function softCode(code: string, side: number): string | null {
  if (!LIT.test(code)) return null;
  return code.replace(LIT, 'fn daycarSharp($1) -> f32 {') + atlas(side) +   `
@group(1) @binding(0) var daycarVeil: texture_2d<f32>;
@group(1) @binding(1) var daycarVeilS: sampler;
/** Sunlight past the movers through a wide, smooth penumbra that tightens toward the caster. */
fn daycarLit(m: mat4x4f, p: vec3f, i: i32, span: f32, texel: f32, px: vec2f) -> f32 {
  let q = (m * vec4f(p, 1.0)).xyz;
  if (any(q.xy <= vec2f(0.002)) || any(q.xy >= vec2f(0.998))) { return 1.0; }
  let sq = daycarSquare(i);
  let b = textureSampleLevel(daycarVeil, daycarVeilS, daycarIn(q.xy * sq.y, sq), 0.0);
  var v = 1.0;
  if (b.g > 0.002) {
    // Metres behind the casters around this point; what lies before them stays lit.
    let gap = (q.z - (1.0 - b.b / b.g)) * span;
    let cover = mix(b.r, b.g, smoothstep(0.3, 2.5, gap));
    v = 1.0 - saturate(cover) * smoothstep(-0.15, 0.25, gap);
  }
  if (daycarK.gain.w < 1.0) { v = mix(daycarSharp(m, p, i, span, texel, px), v, daycarK.gain.w); }
  return v;
}
`;
}

const BLUR = (side: number) => atlas(side) +   `
@group(0) @binding(0) var<uniform> veilU: vec4f;   // deviation in texels: narrow, wide of map 0, then of map 1
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}
`;
const COVER = (side: number) => BLUR(side) +   `
@group(0) @binding(1) var maps: texture_depth_2d_array;
@group(0) @binding(2) var cmp: sampler_comparison;
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let i = select(1, 0, p.x > ${side}.0);
  let sq = daycarSquare(i);
  if (p.y > sq.y) { return vec4f(0.0); }
  let c = (p.xy - vec2f(sq.x, 0.0)) / sq.y;
  let n = vec2f(textureDimensions(maps));
  let o = 0.25 / sq.y;
  var cover = 0.0; var sum = 0.0; var hits = 0.0;
  for (var j = 0; j < 4; j++) {
    let st = c + vec2f(f32(j & 1) * 2.0 - 1.0, f32(j >> 1u) * 2.0 - 1.0) * o;
    cover += 1.0 - textureSampleCompareLevel(maps, cmp, st, i, 0.99999);
    let z = textureLoad(maps, vec2i(st * n), i, 0);
    if (z < 0.99999) { sum += 1.0 - z; hits += 1.0; }
  }
  if (hits == 0.0) { return vec4f(0.0); }
  cover *= 0.25;
  return vec4f(cover, cover, cover * sum / hits, 0.0);
}`;

const half = (n: number) => {
  const step = 2.4 / n, w = Array.from({ length: n }, (_, j) => Math.exp(-0.5 * ((j + 1) * step) ** 2));
  const all = 1 + 2 * w.reduce((a, b) => a + b);
  return { mid: (1 / all).toFixed(5), taps: w.map((v, j) => [((j + 1) * step).toFixed(4), (v / all).toFixed(5)]) };
};
const NARROW = half(2), BROAD = half(4);
const SMEAR = (side: number, dir: string) => BLUR(side) +   `
@group(0) @binding(1) var src: texture_2d<f32>;
@group(0) @binding(2) var lin: sampler;
fn at(c: vec2f, sq: vec2f) -> vec3f { return textureSampleLevel(src, lin, daycarIn(c, sq), 0.0).rgb; }
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let i = select(1, 0, p.x > ${side}.0);
  let sq = daycarSquare(i);
  if (p.y > sq.y) { return vec4f(0.0); }
  let c = p.xy - vec2f(sq.x, 0.0);
  let s = select(veilU.zw, veilU.xy, i == 0);
  let a = ${dir} * s.x; let b = ${dir} * s.y;
  let o = at(c, sq);
  let near = o.x * ${NARROW.mid}${NARROW.taps.map(([x, w]) => ` + (at(c + a * ${x}, sq).x + at(c - a * ${x}, sq).x) * ${w}`).join('')};
  let wide = o.yz * ${BROAD.mid}${BROAD.taps.map(([x, w]) => ` + (at(c + b * ${x}, sq).yz + at(c - b * ${x}, sq).yz) * ${w}`).join('')};
  return vec4f(near, wide, 0.0);
}`;

interface Mask { group: GPUBindGroup; cover: GPURenderPassDescriptor; across: GPURenderPassDescriptor; down: GPURenderPassDescriptor; gAcross: GPUBindGroup; gDown: GPUBindGroup; map: GPUTexture | null; gCover: GPUBindGroup | null }

export class SoftCast {
  amount = 0;
  private dev: GPUDevice; private app: Any; private X: Any; private side: number;
  private pipe!: GPURenderPipeline; private cover!: GPURenderPipeline; private across!: GPURenderPipeline; private down!: GPURenderPipeline;
  private layout: GPUBindGroupLayout; private lin: GPUSampler; private cmp: GPUSampler;
  private U = new Float32Array(4); private ub: GPUBuffer;
  private mask: Mask | null = null;
  plain: GPURenderPipeline | null = null;

  private constructor(dev: GPUDevice, app: Any, X: Any, low: boolean) {
    this.dev = dev; this.app = app; this.X = X; this.side = low ? SIDE_LOW : SIDE;
    this.layout = dev.createBindGroupLayout({ entries: [{ binding: 0, visibility: 2, texture: {} }, { binding: 1, visibility: 2, sampler: {} }] });
    this.lin = dev.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    this.cmp = dev.createSampler({ compare: 'less-equal', magFilter: 'linear', minFilter: 'linear' });
    this.ub = uniform(dev, 16);
  }

  static async open(dev: GPUDevice, app: Any, X: Any, layout: GPUBindGroupLayout, code: string, low: boolean, format: GPUTextureFormat) {
    const soft = softCode(code, low ? SIDE_LOW : SIDE);
    if (!soft) return null;
    try {
      const s = new SoftCast(dev, app, X, low);
      const make = (label: string, src: string, l: GPUPipelineLayout | 'auto', f: GPUTextureFormat) => {
        const module = dev.createShaderModule({ label, code: src });
        return dev.createRenderPipelineAsync({ label, layout: l, vertex: { module, entryPoint: 'vs' }, fragment: { module, entryPoint: 'fs', targets: [{ format: f }] } });
      };
      [s.pipe, s.cover, s.across, s.down] = await Promise.all([
        make('daycar.soft', soft, dev.createPipelineLayout({ bindGroupLayouts: [layout, s.layout] }), format),
        make('daycar.cover', COVER(s.side), 'auto', 'rgba16float'),
        make('daycar.across', SMEAR(s.side, 'vec2f(1.0, 0.0)'), 'auto', 'rgba16float'),
        make('daycar.down', SMEAR(s.side, 'vec2f(0.0, 1.0)'), 'auto', 'rgba16float'),
      ]);
      return s;
    } catch (e) { console.warn('daycar-ground: keeping sharp shadows in fog', e); return null; }
  }

  follow(K: Float32Array, now: GPURenderPipeline) {
    const link = this.app.envlink;
    this.amount = 0;
    if (!link?.active || !(K[9] > 0) || now !== this.plain || heldByNight()) { K[11] = 0; return; }
    K[9] *= strengthOf(link);
    const v = K[9] > 0 ? veilOf(link, this.X.shared) : 0;
    this.amount = K[11] = smooth(0.3, 0.5, v);
    if (this.amount <= 0) return;
    const grow = 0.4 + 0.6 * smooth(0.3, 0.95, v);
    for (let i = 0; i < 2; i++) {
      const texel = Math.max(K[17 + i * 2] / (K[15] * (i ? this.side : this.side / 2)), 1e-3);
      this.U[i * 2] = Math.min(1.6, Math.max(0.8, (NEAR * grow) / texel));
      this.U[i * 2 + 1] = Math.min(3.2, Math.max(1.5, (WIDE * grow) / texel));
    }
  }

  private fit(map: GPUTexture): Mask {
    const d = this.dev;
    let M = this.mask;
    if (!M) {
      const [a, b] = [0, 1].map(() => d.createTexture({ label: 'daycar.veil', size: [this.side * 1.5, this.side], format: 'rgba16float', usage: 0x14 }).createView());
      const group = (l: GPUBindGroupLayout, r: GPUBindingResource[]) => d.createBindGroup({ layout: l, entries: r.map((resource, binding) => ({ binding, resource })) });
      const to = (view: GPUTextureView): GPURenderPassDescriptor => ({ label: 'daycar.veil', colorAttachments: [into(view, false)] });
      M = this.mask = {
        group: group(this.layout, [a, this.lin]), cover: to(a), across: to(b), down: to(a),
        gAcross: group(this.across.getBindGroupLayout(0), [{ buffer: this.ub }, a, this.lin]),
        gDown: group(this.down.getBindGroupLayout(0), [{ buffer: this.ub }, b, this.lin]),
        map: null, gCover: null,
      };
    }
    if (M.map !== map) {
      M.map = map;
      M.gCover = d.createBindGroup({ layout: this.cover.getBindGroupLayout(0), entries: [{ binding: 1, resource: map.createView({ dimension: '2d-array' }) }, { binding: 2, resource: this.cmp }] });
    }
    return M;
  }

  prepare(enc: GPUCommandEncoder, map: GPUTexture | undefined) {
    if (this.amount <= 0 || !map) { this.amount = 0; return; }
    const M = this.fit(map);
    this.dev.queue.writeBuffer(this.ub, 0, this.U);
    let e = enc.beginRenderPass(M.cover); e.setPipeline(this.cover); e.setBindGroup(0, M.gCover!); e.draw(3); e.end();
    e = enc.beginRenderPass(M.across); e.setPipeline(this.across); e.setBindGroup(0, M.gAcross); e.draw(3); e.end();
    e = enc.beginRenderPass(M.down); e.setPipeline(this.down); e.setBindGroup(0, M.gDown); e.draw(3); e.end();
  }

  draw(e: GPURenderPassEncoder, plain: GPURenderPipeline) {
    if (this.amount > 0 && this.mask) { e.setPipeline(this.pipe); e.setBindGroup(1, this.mask.group); } else e.setPipeline(plain);
    e.draw(3);
  }
}
