import { fidelity } from '../../../core/slim/compress-gpu.ts';


type Any = any;

export type Cell = [x: number, y: number, w: number, h: number];

export type Shown =
  | { gains: number[] }
  | { cells: Cell[] };

export const GAINS = 4;
const STORAGE = 0x80, COPY_SRC = 4, COPY_DST = 8, MAP_READ = 1, TARGET = 0x10 | 4;
const FORMAT = 'rgba8unorm-srgb';
const UNIT = 4, WORDS = 16;
const ROWS = 128;

const UNPACK = `
@group(0) @binding(0) var coded: texture_2d<f32>;
@group(0) @binding(1) var<storage, read> top: vec4u;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32(i & 1u) * 4. - 1., f32(i >> 1u) * 4. - 1., 0., 1.); }
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f { return textureLoad(coded, vec2i(p.xy) + vec2i(0, i32(top.x)), 0); }`;

const CODE = `
@group(0) @binding(0) var raw: texture_2d<f32>;
@group(0) @binding(1) var coded: texture_2d<f32>;
// Count of gains, groups across and down, first row of the strip, then the gains.
@group(0) @binding(2) var<storage, read> head: array<f32>;
@group(0) @binding(3) var<storage, read> cells: array<vec4u>;
@group(0) @binding(4) var<storage, read_write> sums: array<atomic<u32>>;

fn oetf(c: vec3f) -> vec3f { return select(1.055 * pow(c, vec3f(1. / 2.4)) - .055, c * 12.92, c <= vec3f(.0031308)) * 255.; }
fn aces(c: vec3f) -> vec3f {
  let v = mat3x3f(.59719, .076, .0284, .35458, .90834, .13383, .04823, .01566, .83777) * (c / .6);
  let f = (v * (v + .0245786) - .000090537) / (v * (.983729 * v + .432951) + .238081);
  return oetf(clamp(mat3x3f(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602) * f, vec3f(0.), vec3f(1.)));
}
fn add(o: u32, e: vec3f) {
  let q = vec3u(round(min(e, vec3f(1e8)) * ${UNIT}.));
  atomicAdd(&sums[o], q.r); atomicAdd(&sums[o + 1u], q.g); atomicAdd(&sums[o + 2u], q.b);
}
var<workgroup> part: array<array<vec3f, 64>, ${GAINS}>;
var<workgroup> count: array<f32, 64>;

@compute @workgroup_size(8, 8) fn main(@builtin(workgroup_id) g: vec3u, @builtin(local_invocation_id) l: vec3u, @builtin(local_invocation_index) i: u32) {
  let c = cells[g.z];
  let n = u32(head[0]);
  let top = u32(head[3]);
  let stride = vec2u(u32(head[1]), u32(head[2])) * 8u;
  let y0 = max(c.y, top);
  let y1 = min(c.y + c.w, top + ${ROWS}u);
  var e: array<vec3f, ${GAINS}>;
  var seen = 0.;
  for (var y = y0 + g.y * 8u + l.y; y < y1; y += stride.y) {
    for (var x = g.x * 8u + l.x; x < c.z; x += stride.x) {
      let a = textureLoad(raw, vec2i(vec2u(c.x + x, y)), 0).rgb;
      let b = textureLoad(coded, vec2i(vec2u(c.x + x, y - top)), 0).rgb;
      if (n == 0u) { let d = oetf(a) - oetf(b); e[0] += d * d; seen += 1.; continue; }
      // Empty atlas space would hide error where light falls.
      if (max(a.r, max(a.g, a.b)) <= 0.) { continue; }
      seen += 1.;
      for (var k = 0u; k < n; k++) { let s = head[4u + k]; let d = aces(a * s) - aces(b * s); e[k] += d * d; }
    }
  }
  let m = max(n, 1u);
  for (var k = 0u; k < m; k++) { part[k][i] = e[k]; }
  count[i] = seen;
  workgroupBarrier();
  for (var s = 32u; s > 0u; s >>= 1u) {
    if (i < s) { count[i] += count[i + s]; for (var k = 0u; k < m; k++) { part[k][i] += part[k][i + s]; } }
    workgroupBarrier();
  }
  if (i == 0u && count[0] > 0.) {
    let o = g.z * ${WORDS}u;
    atomicAdd(&sums[o + 3u], u32(count[0]));
    for (var k = 0u; k < m; k++) { add(o + k * 4u, part[k][0]); }
  }
}`;

export class Judge {
  private dev: Any; private pipe: Any; private unpack: Any;
  private constructor(dev: Any, pipe: Any, unpack: Any) { this.dev = dev; this.pipe = pipe; this.unpack = unpack; }

  static async open(dev: Any) {
    const label = 'inside.judge', module = dev.createShaderModule({ label, code: CODE }), draw = dev.createShaderModule({ label, code: UNPACK });
    const [pipe, unpack] = await Promise.all([
      dev.createComputePipelineAsync({ label, layout: 'auto', compute: { module, entryPoint: 'main' } }),
      dev.createRenderPipelineAsync({ label, layout: 'auto', vertex: { module: draw, entryPoint: 'vs' }, fragment: { module: draw, entryPoint: 'fs', targets: [{ format: FORMAT }] } }),
    ]);
    return new Judge(dev, pipe, unpack);
  }

  async judge(raw: Any, coded: Any, w: number, h: number, how: Shown, pace?: () => Promise<boolean>): Promise<number> {
    const dev = this.dev, gains = 'gains' in how ? how.gains.slice(0, GAINS) : [];
    const cells = ('cells' in how && how.cells.length ? how.cells : [[0, 0, w, h] as Cell]).filter((c) => c[2] > 0 && c[3] > 0).slice(0, 4096);
    if (!cells.length) return 99;
    const made: Any[] = [], keep = (x: Any) => (made.push(x), x);
    const buf = (data: Float32Array | Uint32Array) => { const b = keep(dev.createBuffer({ size: data.byteLength, usage: STORAGE | COPY_DST })); dev.queue.writeBuffer(b, 0, data); return b; };
    const view = (t: Any) => t.createView({ dimension: '2d', baseMipLevel: 0, mipLevelCount: 1 });
    const bind = (p: Any, list: Any[]) => dev.createBindGroup({ layout: p.getBindGroupLayout(0), entries: list.map((resource, binding) => ({ binding, resource })) });
    try {
      const size = cells.length * WORDS * 4, gx = cells.length === 1 ? 32 : 2, gy = cells.length === 1 ? 4 : 2;
      const C = buf(new Uint32Array(cells.flat())), S = keep(dev.createBuffer({ size, usage: STORAGE | COPY_SRC })), back = keep(dev.createBuffer({ size, usage: MAP_READ | COPY_DST }));
      const strip = view(keep(dev.createTexture({ size: [w, ROWS, 1], format: FORMAT, usage: TARGET }))), from = view(raw), to = view(coded);
      for (let top = 0; top < h; top += ROWS) {
        const enc = dev.createCommandEncoder({ label: 'inside.judge' });
        const head = new Float32Array(4 + GAINS);
        head.set([gains.length, gx, gy, top]); head.set(gains, 4);
        const r = enc.beginRenderPass({ colorAttachments: [{ view: strip, loadOp: 'clear', storeOp: 'store' }] });
        r.setPipeline(this.unpack); r.setBindGroup(0, bind(this.unpack, [to, { buffer: buf(new Uint32Array([top, 0, 0, 0])) }])); r.draw(3); r.end();
        const p = enc.beginComputePass();
        p.setPipeline(this.pipe); p.setBindGroup(0, bind(this.pipe, [from, strip, { buffer: buf(head) }, { buffer: C }, { buffer: S }])); p.dispatchWorkgroups(gx, gy, cells.length); p.end();
        if (top + ROWS >= h) enc.copyBufferToBuffer(S, 0, back, 0, size);
        dev.queue.submit([enc.finish()]);
        if (pace && top + ROWS < h) { await dev.queue.onSubmittedWorkDone(); if (!(await pace())) return 0; }
      }
      await back.mapAsync(MAP_READ);
      return verdict(new Uint32Array(back.getMappedRange()), cells.length, Math.max(1, gains.length));
    } finally { for (const x of made) x.destroy(); }
  }
}

export function verdict(sums: Uint32Array, cells: number, gains: number) {
  let worst = 99;
  for (let c = 0; c < cells; c++) {
    const o = c * WORDS, n = sums[o + 3];
    if (!n) continue;
    for (let k = 0; k < gains; k++) worst = Math.min(worst, fidelity([sums[o + k * 4] / UNIT, sums[o + k * 4 + 1] / UNIT, sums[o + k * 4 + 2] / UNIT], n, 7));
  }
  return worst;
}
