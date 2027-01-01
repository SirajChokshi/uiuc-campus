import { ADAPT, CURVE, LOOKS, PHASE } from '../modules/render/features/grade/tuning.ts';
import type { Any } from './api.ts';
import { doorexpo } from './doorexpo.ts';





const ROWS = 16, COLS = 64;
const STEPS = 8, STEP = 0.25;
const f = (v: number) => v.toFixed(4);
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function curve(a: number): [number, number, number] {
  const d = CURVE.shoulder, m = CURVE.grey, o = CURVE.greyOut, w = m * CURVE.white;
  const p1 = m ** a, p2 = w ** a, q1 = m ** (a * d), q2 = w ** (a * d), den = (q2 - q1) * o;
  return [a, (p2 * o - p1) / den, (q2 * p1 - q1 * p2 * o) / den];
}

export const darkness = (sunY: number) => smooth(PHASE.dusk[0], PHASE.night[1], sunY);

export const carried = (depth: number) => Math.max(0, 1 - depth) ** 0.8;


const SOLVE =   `
struct U { curve: vec4f };   // tone curve, w most stops
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var room: texture_2d<f32>;
@group(0) @binding(2) var street: texture_2d<f32>;
@group(0) @binding(3) var<storage, read_write> st: array<vec4f, 3>;
const N = ${STEPS + 1}u;
var<workgroup> acc: array<f32, ${COLS * (STEPS + 2)}>;

fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn dec(v: f32) -> f32 { return select(pow((v + 0.055) / 1.055, 2.4), v / 12.92, v <= 0.04045); }
fn enc(y: f32) -> f32 { return select(1.055 * pow(y, 1.0 / 2.4) - 0.055, y * 12.92, y <= 0.0031308); }
fn shown(x: f32) -> f32 { let t = pow(min(x, ${f(CURVE.grey * CURVE.white)}), u.curve.x); return enc(min(1.0, t / (t * u.curve.y + u.curve.z))); }
fn scene(v: f32) -> f32 { let y = clamp(dec(v), 1e-4, 0.97); return pow(y * u.curve.z / max(1.0 - y * u.curve.y, 0.02), 1.0 / u.curve.x); }

@compute @workgroup_size(${COLS}) fn main(@builtin(local_invocation_index) i: u32) {
  let w = f32(textureDimensions(room).x);
  var x: array<f32, ${ROWS}>;
  var goal = 0.0;
  for (var j = 0; j < ${ROWS}; j++) {
    let q = vec2i(i32((f32(i) + fract(f32(j) * 0.618 + 0.5)) * w / ${COLS}.0), j);
    x[j] = scene(lum(textureLoad(room, q, 0).rgb));
    goal += lum(textureLoad(street, q, 0).rgb);
  }
  acc[N * ${COLS}u + i] = goal;
  for (var s = 0u; s < N; s++) {
    let k = exp2(f32(s) * ${f(STEP)});
    var sum = 0.0;
    for (var j = 0; j < ${ROWS}; j++) { sum += shown(x[j] * k); }
    acc[s * ${COLS}u + i] = sum;
  }
  workgroupBarrier();
  if (i <= N) {
    var sum = 0.0;
    for (var j = 0u; j < ${COLS}u; j++) { sum += acc[i * ${COLS}u + j]; }
    acc[i * ${COLS}u] = sum / ${COLS * ROWS}.0;
  }
  workgroupBarrier();
  if (i != 0u) { return; }
  let want = acc[N * ${COLS}u];
  var open = select(${f(STEPS * STEP)}, 0.0, want <= acc[0]);
  if (open > 0.0) {
    for (var s = 1u; s < N; s++) {
      let a = acc[(s - 1u) * ${COLS}u]; let b = acc[s * ${COLS}u];
      if (want <= b) { open = (f32(s) - 1.0 + (want - a) / max(b - a, 1e-5)) * ${f(STEP)}; break; }
    }
  }
  st[0] = vec4f(min(open, u.curve.w), acc[0], want, open);
}`;

const STEP_ON =   `
struct U { k: vec4f };   // expected exposure, mode (0 first frame, 1 before metering, 2 after), share carried, share left
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var was: texture_2d<f32>;
@group(0) @binding(2) var<storage, read_write> st: array<vec4f, 3>;
@compute @workgroup_size(1) fn main() {
  let m = textureLoad(was, vec2i(0), 0);
  var on = st[1].x;
  var own = m.z;
  if (u.k.y < 0.5) { on = st[0].x * u.k.z; own += st[0].x - on; } else if (u.k.y < 1.5) { own = st[1].y; }
  st[1] = vec4f(on, own, 0.0, 0.0);
  let fix = own + select(on * u.k.w, 0.0, u.k.y > 0.5 && u.k.y < 1.5);
  let ev = clamp(u.k.x + fix, ${f(ADAPT.limits[0])}, ${f(ADAPT.limits[1])});
  st[2] = bitcast<vec4f>(vec4u(pack2x16float(vec2f(ev, m.y)), pack2x16float(vec2f(fix, m.w)), 0u, 0u));
}`;

export function meterOf(exposure: Any): { driver: Any; texture: Any } | null {
  let found: { driver: Any; texture: Any } | null = null;
  exposure?.ev?.traverse?.((n: Any) => { if (n.isPassTextureNode && n.value && typeof n.passNode?.run === 'function') found = { driver: n.passNode, texture: n.value }; });
  return found;
}

export class Match {
  private dev: GPUDevice;
  private r: Any;
  private solve: GPUComputePipeline | null = null;
  private on: GPUComputePipeline | null = null;
  private a: GPUBuffer;
  private b: GPUBuffer;
  private st: GPUBuffer;
  private was: GPUTexture;
  private U = new Float32Array(4);
  private rows: { w: number; t: GPUTexture[]; g: GPUBindGroup } | null = null;
  private to: { t: GPUTexture; g: GPUBindGroup } | null = null;
  private meter: { driver: Any; texture: Any } | null = null;
  private hooked = new WeakSet<object>();
  private holding = false;
  private base = 0;
  private share = 0;
  private left = 1;

  constructor(dev: GPUDevice, r: Any) {
    this.dev = dev; this.r = r;
    this.a = dev.createBuffer({ label: 'doorexpo.match', size: 16, usage: 0x48 });
    this.b = dev.createBuffer({ label: 'doorexpo.match', size: 16, usage: 0x48 });
    this.st = dev.createBuffer({ label: 'doorexpo.match', size: 48, usage: 0x84 });
    this.was = dev.createTexture({ label: 'doorexpo.match', size: [1, 1], format: 'rgba16float', usage: 0x06 });
    const make = (label: string, code: string) => dev.createComputePipelineAsync({ label, layout: 'auto', compute: { module: dev.createShaderModule({ label, code }), entryPoint: 'main' } });
    Promise.all([make('doorexpo.match', SOLVE), make('doorexpo.hold', STEP_ON)])
      .then(([p, q]) => { this.solve = p; this.on = q; }, (e) => console.warn('[doorexpo] exposure is not matched', e));
  }

  private gpu(): GPUTexture | null {
    const t: GPUTexture | undefined = this.meter ? this.r.backend.get(this.meter.texture)?.texture : null;
    return t && t.format === 'rgba16float' ? t : null;
  }

  private write(enc: GPUCommandEncoder, out: GPUTexture, mode: number) {
    const d = this.dev;
    if (this.to?.t !== out) this.to = { t: out, g: d.createBindGroup({ layout: this.on!.getBindGroupLayout(0), entries: [{ buffer: this.b }, this.was.createView(), { buffer: this.st }].map((resource, binding) => ({ binding, resource })) }) };
    this.U[0] = this.base; this.U[1] = mode; this.U[2] = this.share; this.U[3] = this.left;
    d.queue.writeBuffer(this.b, 0, this.U);
    enc.copyTextureToTexture({ texture: out }, { texture: this.was }, [1, 1]);
    const c = enc.beginComputePass(); c.setPipeline(this.on!); c.setBindGroup(0, this.to.g); c.dispatchWorkgroups(1); c.end();
    enc.copyBufferToTexture({ buffer: this.st, offset: 32 }, { texture: out }, [1, 1]);
  }

  apply(room: GPUTexture | undefined, street: GPUTexture | undefined, exposure: Any, base: number, sunY: number) {
    this.holding = false;
    this.meter = meterOf(exposure);
    const out = this.gpu();
    if (!this.solve || !out || !room || !street || !(room.usage & 1) || !(street.usage & 1)
      || room.format !== street.format || room.width !== street.width || room.height !== street.height) return false;
    const w = room.width, h = room.height, d = this.dev, dark = darkness(sunY);
    if (this.rows?.w !== w) {
      this.free();
      const t = [0, 1].map(() => d.createTexture({ label: 'doorexpo.rows', size: [w, ROWS], format: room.format, usage: 0x06 }));
      this.rows = { w, t, g: d.createBindGroup({ layout: this.solve.getBindGroupLayout(0), entries: [{ buffer: this.a }, t[0].createView(), t[1].createView(), { buffer: this.st }].map((resource, binding) => ({ binding, resource })) }) };
    }
    const day = LOOKS.day.contrast - 0.18;
    this.U.set(curve(day + (LOOKS.night.contrast - day) * dark)); this.U[3] = doorexpo.tune.open;
    d.queue.writeBuffer(this.a, 0, this.U);
    const enc = d.createCommandEncoder({ label: 'doorexpo.match' });
    for (let i = 0; i < ROWS; i++) {
      const y = Math.floor(((i + 0.5) / ROWS) * h);
      enc.copyTextureToTexture({ texture: room, origin: [0, y] }, { texture: this.rows.t[0], origin: [0, i] }, [w, 1]);
      enc.copyTextureToTexture({ texture: street, origin: [0, y] }, { texture: this.rows.t[1], origin: [0, i] }, [w, 1]);
    }
    const c = enc.beginComputePass(); c.setPipeline(this.solve); c.setBindGroup(0, this.rows.g); c.dispatchWorkgroups(1); c.end();
    this.base = base; this.share = dark; this.left = 1;
    this.write(enc, out, 0);
    d.queue.submit([enc.finish()]);
    this.holding = dark > 0;
    const D = this.meter!.driver;
    if (this.holding && !this.hooked.has(D)) {
      this.hooked.add(D);
      const run = D.run;
      D.run = (frame: Any) => {
        if (!this.holding || this.meter?.driver !== D) return run.call(D, frame);
        this.send(1);
        const done = run.call(D, frame);
        this.send(2);
        if (this.left <= 0) this.holding = false;
        return done;
      };
    }
    return true;
  }

  frame(base: number, depth: number) {
    if (!this.holding) return;
    this.base = base; this.left = carried(depth);
  }

  private send(mode: number) {
    const out = this.gpu();
    if (!out) { this.holding = false; return; }
    const enc = this.dev.createCommandEncoder({ label: 'doorexpo.hold' });
    this.write(enc, out, mode);
    this.dev.queue.submit([enc.finish()]);
  }

  stop() { this.holding = false; }

  async read() {
    const b = this.dev.createBuffer({ size: 16, usage: 9 }), enc = this.dev.createCommandEncoder();
    enc.copyBufferToBuffer(this.st, 0, b, 0, 16); this.dev.queue.submit([enc.finish()]);
    await b.mapAsync(1);
    const v = Array.from(new Float32Array(b.getMappedRange()));
    b.destroy();
    return v;
  }

  free() { for (const t of this.rows?.t ?? []) t.destroy(); this.rows = null; }
}
