import * as THREE from 'three/webgpu';
import type { Ctx } from '../core/types.ts';
import type { Stance, StanceWatch } from '../modules/characters/api.ts';
import { blobTaker } from '../modules/characters/r-daycar-ground.ts';
import { groundTaker } from '../modules/vehicles/r-daycar-ground.ts';
import { cut, type Any } from './api.ts';
import { bind, into, uniform, type Pass } from './compose-gpu.ts';
import { solid } from './compose-wgsl.ts';
import { bladeSun, LawnPress } from './r-daycar-ground-lawn.ts';
import { castStrength, heldByNight, SoftCast } from './r-daycar-ground-soft.ts';
import { groundCode, ROWS } from './r-daycar-ground-wgsl.ts';
import type { Grounding, WMovers } from './wmovers.ts';




const HDR: GPUTextureFormat = 'rgba16float';
const MOST = 48, STRIDE = ROWS * 4;
const HIGH = { cars: 28, reach: 70, people: 30, split: 13 };
const LOW = { cars: 12, reach: 40, people: 16, split: 16 };
const AWAY = /^(drive|ride|ride_stand|car_enter|car_exit|vault|mantle|jump|fall)$/;
const JOINED = 8;
const SEATED = /^(sit_ground|down)$/;
const lum = (c: ArrayLike<number>) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

interface Fit { hw: number; hl: number; mid: number; track: number; front: number; rear: number; third: number; r: number; clear: number; tyre: number; h: number; two: boolean }

function fitOf(m: Any): Fit {
  const s = m.spec, W: Any[] = m.wheels ?? [], r = m.wheelR || s.r || 0.33;
  const axles = [...new Set(W.map((w) => +w.z.toFixed(2)))].sort((a, b) => a - b);
  const track = W.reduce((t, w) => Math.max(t, Math.abs(w.x)), 0);
  const f: Fit = { hw: s.two ? 0.22 : s.w / 2, hl: s.l / 2, mid: 0, track, front: axles[0] ?? -s.l * 0.3, rear: axles.at(-1) ?? s.l * 0.3, third: axles.length > 2 ? axles[1] : 99, r, clear: clamp(r * 0.6, 0.12, 0.5), tyre: (s.tw || 0.22) / 2, h: s.h, two: !!s.two };
  if (f.two) return f;
  let z0 = Infinity, z1 = -Infinity, low = Infinity, n = 0;
  const xs: number[] = [];
  for (const part of m.lods?.[2] ?? []) {
    const a = part.geo?.attributes?.position, buf = a?.array;
    if (!buf || a.data?.stride !== 19) continue;
    for (let i = 0; i < buf.length; i += 19) {
      const code = buf[i + 18] % 8;
      if (code === 1 || code === 2) continue;
      const x = buf[i], y = buf[i + 1], z = buf[i + 2];
      if (z < z0) z0 = z; if (z > z1) z1 = z;
      if (y < s.h * 0.5) xs.push(Math.abs(x));
      if (z > f.front + r && z < f.rear - r && y < low) low = y;
      n++;
    }
  }
  if (n > 50 && xs.length > 20) {
    xs.sort((a, b) => a - b);
    f.hw = clamp(xs[Math.floor(xs.length * 0.97)], s.w * 0.4, s.w * 0.55);
    f.hl = clamp((z1 - z0) / 2, s.l * 0.4, s.l * 0.55); f.mid = clamp((z0 + z1) / 2, -0.5, 0.5);
    if (low < Infinity) f.clear = clamp(low, 0.1, 0.7);
  }
  return f;
}

export class DaycarGround implements StanceWatch {
  readonly keeps = true;
  tune = { body: 1, tyres: 1, feet: 1, sun: 1, own: 1, cast: 1 };
  readonly stats = { shapes: 0, cars: 0, people: 0, ms: 0, frames: 0, whole: false, tier: 'high' };
  private ctx: Ctx; private E: Any; private X: Any; private dev: GPUDevice; private cs: Any;
  private low: boolean; private lim: typeof HIGH;
  private live = false;
  private M = new Float32Array(64); private K = new Float32Array(32); private S = new Float32Array(MOST * STRIDE);
  private mb: GPUBuffer; private kb: GPUBuffer; private sb: GPUBuffer;
  private layout!: GPUBindGroupLayout; private castPipe!: GPURenderPipeline; private soft: SoftCast | null = null; private boxPipe!: GPURenderPipeline; private solid!: Pass;
  private cmp: GPUSampler; private none: GPUTextureView;
  private sets = new Map<GPUTextureView, Any>(); private forDepth: GPUTextureView | null = null;
  private press: LawnPress; private pressing = false; private blades = false; private bladeSun: () => number;
  private seedM = new Float32Array(32); private seedEye = new THREE.Vector3();
  private desc: GPURenderPassDescriptor = { label: 'daycar.ground', colorAttachments: [into(null!)] };
  private fits = new WeakMap<object, Fit>();
  private cars: { v: Any; d: number }[] = []; private nCars = 0; private people: Stance[] = []; private blobs: number[] = [];
  private eye = new THREE.Vector3();
  private view = new THREE.Matrix4(); private vp = new THREE.Matrix4(); private shift = new THREE.Matrix4(); private m = new THREE.Matrix4(); private m2 = new THREE.Matrix4();
  private flip = new THREE.Matrix4().set(1, 0, 0, 0, 0, -1, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1);
  private split = 0; private n = 0;
  lean: WMovers | null = null;
  lent!: Grounding;
  twinned: GPURenderPipeline | null = null;

  constructor(ctx: Ctx, E: Any, X: Any, cs: Any) {
    this.ctx = ctx; this.E = E; this.X = X; this.dev = E.app.device; this.cs = cs;
    const q = ctx.config.params, eng = new URLSearchParams(q.get('eng') ?? '');
    this.low = (q.get('tier.daycar-ground') ?? q.get('tier') ?? eng.get('tier')) === 'low';
    this.lim = this.low ? LOW : HIGH; this.stats.tier = this.low ? 'low' : 'high';
    this.mb = uniform(this.dev, this.M.byteLength); this.kb = uniform(this.dev, this.K.byteLength);
    this.sb = this.dev.createBuffer({ size: this.S.byteLength, usage: 0x88 });
    this.cmp = this.dev.createSampler({ compare: 'less-equal', magFilter: 'linear', minFilter: 'linear' });
    this.none = this.dev.createTexture({ size: [1, 1, 2], format: 'depth32float', usage: 0x14 }).createView({ dimension: '2d-array' });
    const L = X.U.slice(X.AT.light, X.AT.light + 3), A = X.U.slice(X.AT.amb, X.AT.amb + 3), up = Math.max(X.L.sun[1], 0.1) / Math.PI;
    const ll = lum(L) * up, al = Math.max(lum(A), 1e-3);
    for (let c = 0; c < 3; c++) this.K[12 + c] = ll > 0 ? clamp(1 + 0.5 * ((L[c] * up) / (L[c] * up + A[c]) / (ll / (ll + al)) - 1), 0.9, 1.1) : 1;
    this.K[15] = 1 / (cs?.mapSize.x ?? 1536);
    this.split = cs?.splits?.[0] ?? 0;
    this.press = new LawnPress(this.dev, () => (ctx.services as Any).player?.position ?? null);
    this.bladeSun = bladeSun(E.app, E.app.Q ?? X.Q ?? eng);
  }

  get on() { return this.live; }
  set on(v: boolean) {
    if (v === this.live) return;
    this.live = v;
    groundTaker.take = v ? this.take : null; groundTaker.begin = v ? this.begin : null; this.nCars = 0;
    blobTaker.take = v ? this.blob : null;
    this.blobs.length = 0;
    this.press.drop();
    (this.ctx.services as Any).characters?.watchStances?.(v ? this : null);
    if (this.cs?.splits?.length === 2 && !this.cs.soft) { this.cs.splits[0] = v ? Math.min(this.split, this.lim.split) : this.split; this.cs.dirty = true; }
    wholeShare(this.E.app, this.X, v);
  }

  async open(kind: { gbuf: boolean; motion: boolean; seed?: GPUTextureFormat }) {
    const d = this.dev, VF = 3, F = 2;
    const tex = (binding: number, sampleType: GPUTextureSampleType, viewDimension: GPUTextureViewDimension = '2d'): GPUBindGroupLayoutEntry => ({ binding, visibility: F, texture: { sampleType, viewDimension } });
    const entries: GPUBindGroupLayoutEntry[] = [
      { binding: 0, visibility: VF, buffer: {} }, { binding: 1, visibility: VF, buffer: {} }, { binding: 2, visibility: F, buffer: {} },
      tex(3, 'unfilterable-float'), tex(4, 'depth'), tex(5, 'depth'), tex(6, 'unfilterable-float'), tex(7, 'depth', '2d-array'),
      { binding: 8, visibility: F, sampler: { type: 'comparison' } }, tex(9, 'depth', '2d-array'),
      { binding: 10, visibility: VF, buffer: { type: 'read-only-storage' } },
    ];
    const more: GPUBindGroupLayoutEntry[] = [tex(12, 'unfilterable-float'), { binding: 13, visibility: F, buffer: {} }, tex(14, 'unfilterable-float')];
    this.layout = d.createBindGroupLayout({ entries: [...entries, ...more] });
    const layout = d.createPipelineLayout({ bindGroupLayouts: [this.layout] });
    const code = groundCode(this.X.COMMON, Math.min(3, this.X.csm?.slots?.length ?? 0), this.low);
    const module = d.createShaderModule({ label: 'daycar.ground', code });
    const keep: GPUBlendComponent = { srcFactor: 'zero', dstFactor: 'src', operation: 'add' }, hold: GPUBlendComponent = { srcFactor: 'zero', dstFactor: 'one', operation: 'add' };
    const sm = d.createShaderModule({ label: 'daycar.solid', code: solid(kind.gbuf, kind.motion) });
    const targets: GPUColorTargetState[] = [{ format: HDR, writeMask: 0 }];
    if (kind.gbuf) targets.push({ format: 'rgba8unorm' });
    if (kind.motion) targets.push({ format: 'rg16float' });
    const cast: GPURenderPipelineDescriptor = { label: 'daycar.cast', layout, vertex: { module, entryPoint: 'vs' }, fragment: { module, entryPoint: 'fs', targets: [{ format: HDR }] } };
    const box: GPURenderPipelineDescriptor = { label: 'daycar.shapes', layout, vertex: { module, entryPoint: 'vsBox' }, primitive: { cullMode: 'front' }, fragment: { module, entryPoint: 'fsBox', targets: [{ format: HDR, blend: { color: keep, alpha: hold } }] } };
    const [a, b, c, soft] = await Promise.all([
      d.createRenderPipelineAsync(cast), d.createRenderPipelineAsync(box),
      d.createRenderPipelineAsync({ label: 'daycar.solid', layout: 'auto', vertex: { module: sm, entryPoint: 'vs' }, fragment: { module: sm, entryPoint: 'fs', targets }, depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' } }),
      SoftCast.open(d, this.E.app, this.X, this.layout, code, this.low, HDR),
    ]);
    this.soft = soft; if (soft) soft.plain = a;
    this.castPipe = a; this.boxPipe = b; this.solid = { pipe: c, layout: c.getBindGroupLayout(0), label: 'daycar.solid' };
    this.lent = { code, low: this.low, entries: [...entries, ...more], cast, box, pipes: { cast: a, box: b, solid: this.solid } };
    if (kind.gbuf && kind.seed) {
      try { await this.press.open(kind.seed); this.pressing = true; } catch (e) { console.warn('daycar-ground: blades stay over shoes', e); }
    }
    this.blades = kind.gbuf;
    cut.notes.daycarGround = this.stats;
    this.on = true;
  }

  private begin = () => { this.nCars = 0; };
  private take = (v: Any, _base: THREE.Matrix4, dist: number) => {
    if (dist > this.lim.reach || Math.abs(v.roll ?? 0) > (v.spec.two ? 0.6 : 0.5) || v.sunk) return false;
    const c = (this.cars[this.nCars] ??= { v, d: 0 });
    c.v = v; c.d = dist; this.nCars++;
    return true;
  };

  takes(x: number, y: number, z: number) {
    const e = this.ctx.camera.matrixWorld.elements, dx = x - e[12], dy = y - e[13], dz = z - e[14], r = this.lim.people;
    const d2 = dx * dx + dy * dy + dz * dz;
    return d2 < r * r && -(e[8] * dx + e[9] * dy + e[10] * dz) > -1.5;
  }
  private blob = (x: number, y: number, z: number, r: number) => {
    if (this.blobs.length >= 4 * 24 || !this.takes(x, y, z)) return false;
    this.blobs.push(x, y, z, r);
    return true;
  };
  posed(all: readonly Stance[]) {
    this.people.length = 0;
    for (const s of all) if (!AWAY.test(s.anim)) this.people.push(s);
    this.press.posed(this.people);
  }

  before(h: Any, T: Any) {
    if (!this.pressing) return false;
    const f = this.E.app.frame, eye = this.seedEye.setFromMatrixPosition(this.ctx.camera.matrixWorld);
    this.shift.makeTranslation(eye.x, eye.y, eye.z);
    this.vp.multiplyMatrices(this.m.fromArray(f.proj), this.view.fromArray(f.view)).multiply(this.shift);
    this.vp.toArray(this.seedM, 16); this.m.copy(this.vp).invert().toArray(this.seedM, 0);
    this.press.arm(h, T, this.X.targets().color.view, this.seedM.subarray(0, 16), this.seedM.subarray(16), eye, f.proj);
    return true;
  }
  readonly presser = { inside: (e: GPURenderPassEncoder) => this.press.inside(e), alone: (enc: GPUCommandEncoder) => this.press.alone(enc) };
  pressOff() { this.press.drop(); }

  private frame(e: ArrayLike<number>) {
    const S = this.S, o = this.n * STRIDE, x = e[12] - this.eye.x, y = e[13] - this.eye.y, z = e[14] - this.eye.z;
    for (let i = 0; i < 3; i++) {
      const ax = e[i * 4], ay = e[i * 4 + 1], az = e[i * 4 + 2];
      S[o + i * 4] = ax; S[o + i * 4 + 1] = ay; S[o + i * 4 + 2] = az; S[o + i * 4 + 3] = -(ax * x + ay * y + az * z);
    }
    return o;
  }
  private put(o: number, row: number, a: number, b: number, c: number, d: number) { const S = this.S, i = o + row * 4; S[i] = a; S[i + 1] = b; S[i + 2] = c; S[i + 3] = d; }

  private car(e: ArrayLike<number>, f: Fit, fade: number, mid: number, hl: number, front: number, rear: number, third: number) {
    if (this.n >= MOST) return;
    const o = this.frame(e), pad = (0.4 + f.clear) * 1.6;
    this.put(o, 3, f.hw + pad, hl + pad, f.r * 2.2, mid);
    this.put(o, 4, f.two ? 1 : 0, fade, f.hw, hl);
    this.put(o, 5, f.track, front, rear, f.r);
    this.put(o, 6, f.clear, f.tyre, third, f.h);
    this.n++;
  }

  private gather() {
    this.n = 0;
    const L = this.lim, list = this.cars;
    for (let i = this.nCars; i < list.length; i++) list[i].d = Infinity;
    if (this.nCars > L.cars) list.sort((a, b) => a.d - b.d);
    const k = Math.min(this.nCars, L.cars);
    for (let i = 0; i < k; i++) {
      const { v, d } = list[i];
      let f = this.fits.get(v.model);
      if (!f) this.fits.set(v.model, (f = fitOf(v.model)));
      const fade = clamp((L.reach - d) / (L.reach * 0.25), 0, 1), e = v.object.matrix.elements;
      const T = v.trailer;
      if (T?.joint) {
        const j = T.joint.z, a = f.mid - f.hl, b = f.mid + f.hl;
        this.car(e, f, fade, (a + j) / 2, (j - a) / 2, f.front, f.front < j && f.rear < j ? f.rear : f.front, 99);
        this.car(this.m2.multiplyMatrices(v.object.matrix, T.matrix(this.m)).elements, f, fade, (j + b) / 2, (b - j) / 2, T.joint.axle, T.joint.axle, 99);
      } else this.car(e, f, fade, f.mid, f.hl, f.front, f.rear, f.third);
    }
    this.stats.cars = k;
    this.K[30] = this.n;

    let p = 0;
    for (const s of this.people) {
      if (this.n >= MOST) break;
      const P = s.points, d = Math.hypot(s.x - this.eye.x, s.z - this.eye.z);
      const g = Math.min(s.y, Math.max(s.y - 0.15, Math.min(P[1], P[4], P[13], P[16])));
      const o = this.frame(this.m.makeTranslation(s.x, g, s.z).elements), size = clamp(s.size, 0.5, 1.4), R = 1.1 * size;
      this.put(o, 3, R, R, 0.8 * size, SEATED.test(s.anim) ? 2 : s.hero || d < JOINED ? 1 : 0);
      this.put(o, 4, 2, clamp((L.people - d) / (L.people * 0.3), 0, 1), P[24] - s.x, P[26] - s.z);
      this.put(o, 5, P[0] - s.x, P[2] - s.z, P[6] - s.x, P[8] - s.z);
      this.put(o, 6, P[12] - s.x, P[14] - s.z, P[18] - s.x, P[20] - s.z);
      this.put(o, 7, P[1] - g, Math.min(P[4], P[7]) - g, P[13] - g, Math.min(P[16], P[19]) - g);
      this.n++; p++;
    }
    const B = this.blobs;
    next: for (let i = 0; i < B.length && this.n < MOST; i += 4) {
      const x = B[i], y = B[i + 1], z = B[i + 2];
      for (const s of this.people) if (Math.abs(s.x - x) < 0.05 && Math.abs(s.z - z) < 0.05) continue next;
      const d = Math.hypot(x - this.eye.x, z - this.eye.z), size = clamp(B[i + 3] / 0.65, 0.5, 1.4), R = 1.1 * size;
      const o = this.frame(this.m.makeTranslation(x, y, z).elements);
      this.put(o, 3, R, R, 0.8 * size, 0);
      this.put(o, 4, 2, clamp((L.people - d) / (L.people * 0.3), 0, 1), 0, 0);
      this.put(o, 5, -0.1, 0.1, -0.1, -0.1); this.put(o, 6, 0.1, 0.1, 0.1, -0.1);
      this.put(o, 7, 0.08, 0.08, 0.08, 0.08);
      this.n++; p++;
    }
    B.length = 0; this.people.length = 0;
    this.stats.people = p; this.stats.shapes = this.n;
    this.K[29] = this.n;
  }

  draw(h: Any, T: Any, s: Any, buf: GPUBuffer, gain: number, cast: boolean) {
    const t0 = performance.now(), f = this.E.app.frame, X = this.X, M = this.M, K = this.K, cs = this.cs;
    this.eye.setFromMatrixPosition(this.ctx.camera.matrixWorld);
    this.shift.makeTranslation(this.eye.x, this.eye.y, this.eye.z);
    this.vp.multiplyMatrices(this.m.fromArray(f.proj), this.view.fromArray(f.view)).multiply(this.shift);
    this.vp.toArray(M, 16); this.m.copy(this.vp).invert().toArray(M, 0);
    const on = cast && !!s.map;
    K[0] = T.w; K[1] = T.h; K[2] = 1 / T.w; K[3] = 1 / T.h;
    K[4] = f.proj[10]; K[5] = f.proj[14]; K[6] = on ? cs.splits[0] : 0; K[7] = on ? cs.splits[1] : 0;
    this.stats.whole = !!X.shared?.daycarGround?.whole;
    K[8] = gain; K[9] = on ? this.tune.cast : 0; K[10] = this.stats.whole ? 1 : 0;
    if (on) for (let i = 0; i < 2; i++) {
      this.m.multiplyMatrices(this.flip, cs.mats[i]).multiply(this.shift).toArray(M, 32 + i * 16);
      const c = cs.cams[i]; K[16 + i * 2] = c.far - c.near; K[17 + i * 2] = cs.data[i].w;
    }
    if (this.soft) { this.soft.follow(K, this.castPipe); this.soft.prepare(h.enc, s.map); } else if (on) K[9] = castStrength(K[9], this.E.app.envlink, heldByNight());
    K[20] = this.eye.x; K[21] = this.eye.y; K[22] = this.eye.z; K[23] = this.tune.own;
    K[24] = this.tune.body; K[25] = this.tune.tyres; K[26] = this.tune.feet; K[27] = this.tune.sun;
    this.gather();
    this.K[28] = this.bladeSun();
    this.K[31] = h.gbuf?.[0] && this.blades ? 1 : 0;
    const Q = this.dev.queue;
    Q.writeBuffer(this.mb, 0, M); Q.writeBuffer(this.kb, 0, K);
    if (this.n) Q.writeBuffer(this.sb, 0, this.S, 0, this.n * STRIDE);

    if (this.forDepth !== h.depth) { this.sets.clear(); this.forDepth = h.depth; }
    let set = this.sets.get(h.color);
    const gbuf = h.gbuf?.[0] ?? this.press.none, found = this.press.findIn(h.enc, T, h.depth);
    if (!set || set.map !== s.map || set.gbuf !== gbuf || set.found !== found) {
      const maps = s.map ? s.map.createView({ dimension: '2d-array' }) : this.none;
      const res: Any[] = [{ buffer: this.mb }, { buffer: this.kb }, { buffer: X.ubuf }, T.color, T.z, h.depth, X.targets().color.view, maps, this.cmp, X.csm?.tex?.view ?? this.none, { buffer: this.sb }];
      const more: Any[] = [gbuf, this.press.buf, found];
      const entries = [...res.map((resource, binding) => ({ binding, resource })), ...more.map((resource, i) => ({ binding: 12 + i, resource }))];
      set = { map: s.map, gbuf, found, res, more, group: this.dev.createBindGroup({ layout: this.layout, entries }), solid: bind(this.dev, this.solid, [buf, T.color, T.z]) };
      this.sets.set(h.color, set);
    }
    const plain = (this.castPipe === this.lent.pipes.cast || this.castPipe === this.twinned) && !((this.soft?.amount ?? 0) > 0);
    if (this.pressing) this.press.ahead(s, h.depth);
    if (plain && this.lean?.ground(h, T, s, set, buf, this.n, K[9] > 0)) { this.stats.frames++; this.stats.ms += performance.now() - t0; return; }
    (this.desc.colorAttachments as GPURenderPassColorAttachment[])[0].view = h.color;
    const e: GPURenderPassEncoder = h.enc.beginRenderPass(this.desc);
    e.setBindGroup(0, set.group);
    if (this.soft) this.soft.draw(e, this.castPipe); else { e.setPipeline(this.castPipe); e.draw(3); }
    if (this.n) { e.setPipeline(this.boxPipe); e.draw(36, this.n); }
    e.end();
    if (s.ok) {
      s.beforeSolid?.(h.enc);
      const p: GPURenderPassEncoder = h.enc.beginRenderPass(s.solidDesc);
      p.setPipeline(this.solid.pipe); p.setBindGroup(0, set.solid); p.draw(3); p.end();
    }
    this.stats.frames++; this.stats.ms += performance.now() - t0;
  }
}

function wholeShare(app: Any, X: Any, on: boolean) {
  const sw = X.shared?.daycarGround && app.switch?.('c-r-daycar-ground-all');
  if (sw && sw.on !== on) { sw.on = on; for (const f of sw.fns ?? []) f(on); }
}

export async function daycarGround(ctx: Ctx, E: Any, X: Any, cs: Any, kind: { gbuf: boolean; motion: boolean; seed?: GPUTextureFormat }) {
  if (ctx.config.params.get('daycar-ground') !== '0') {
    try { const g = new DaycarGround(ctx, E, X, cs); await g.open(kind); return g; } catch (e) { console.warn('daycar-ground: keeping the plain passes', e); }
  }
  wholeShare(E.app, X, false);
  return null;
}
