
import type * as THREE from 'three/webgpu';
import type { Ctx } from '../core/types.ts';
import { cut, type Any } from './api.ts';
import { Arrival } from './doorstage-arrive.ts';

const COPY_SRC = 0x01, COPY_DST = 0x02, BIND = 0x04, ATTACH = 0x10;

export const COPY =   `
struct V { @builtin(position) pos: vec4f, @location(0) st: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> V {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return V(vec4f(p.x * 2.0 - 1.0, 1.0 - p.y * 2.0, 0.0, 1.0), p);
}
@group(0) @binding(0) var pic: texture_2d<f32>;
@group(0) @binding(1) var smp: sampler;
@fragment fn fs(v: V) -> @location(0) vec4f { return vec4f(textureSampleLevel(pic, smp, v.st, 0.0).rgb, 1.0); }`;

interface Keeper { usable: boolean; into?(t: THREE.RenderTarget, draw: () => void): boolean; warm?(): Promise<void> }

export const stats = { via: '' as '' | 'doorgen' | 'own', taken: 0, missed: 0, passed: 0, withheld: 0 };

export class Screen {
  private r: Any;
  private dev: GPUDevice;
  private context: Any;
  private format: GPUTextureFormat;
  private passes = new Map<GPUTextureFormat, { pipe: GPURenderPipeline; layout: GPUBindGroupLayout }>();
  private smp: GPUSampler | null = null;
  private scratch: GPUTexture | null = null;
  private views = new WeakMap<GPUTexture, GPUTextureView>();
  private groups = new WeakMap<GPUTexture, { format: GPUTextureFormat; group: GPUBindGroup }>();
  private warmed: Promise<void> | null = null;

  constructor(r: Any, dev: GPUDevice, context: Any, format: GPUTextureFormat) { this.r = r; this.dev = dev; this.context = context; this.format = format; }

  backing(t: THREE.RenderTarget): GPUTexture | null {
    if (!t?.isRenderTarget || t.textures.length !== 1 || t.samples > 1) return null;
    this.r._textures.updateRenderTarget(t);
    const g: GPUTexture | undefined = this.r.backend.get(t.texture)?.texture;
    return g && g.usage & ATTACH && !g.format.endsWith('-srgb') ? g : null;
  }

  private describe(format: GPUTextureFormat): GPURenderPipelineDescriptor {
    const module = this.dev.createShaderModule({ label: 'doorstage', code: COPY });
    return { label: 'doorstage', layout: 'auto', vertex: { module, entryPoint: 'vs' }, fragment: { module, entryPoint: 'fs', targets: [{ format }] } };
  }
  private hold(format: GPUTextureFormat, pipe: GPURenderPipeline) {
    let p = this.passes.get(format);
    if (!p) this.passes.set(format, (p = { pipe, layout: pipe.getBindGroupLayout(0) }));
    return p;
  }
  warm(): Promise<void> {
    if (this.format === 'rgba8unorm') return Promise.resolve();
    return (this.warmed ??= this.dev.createRenderPipelineAsync(this.describe('rgba8unorm')).then((p) => { this.hold('rgba8unorm', p); }));
  }

  private view(t: GPUTexture) { let v = this.views.get(t); if (!v) this.views.set(t, (v = t.createView())); return v; }

  plain(draw: () => void) {
    const was = this.r.getRenderTarget();
    if (was) this.r.setRenderTarget(null);
    try { draw(); } finally { if (was) this.r.setRenderTarget(was); }
  }

  into(t: THREE.RenderTarget, draw: () => void): boolean {
    if (!this.backing(t)) return false;
    this.plain(draw);
    const to = this.backing(t), from: GPUTexture = this.context.getCurrentTexture();
    if (!to || !(from.usage & COPY_SRC)) throw new Error('doorstage: the frame cannot be copied');
    const enc = this.dev.createCommandEncoder(), size = [from.width, from.height];
    if (from.format === to.format && from.width === to.width && from.height === to.height && to.usage & COPY_DST) {
      enc.copyTextureToTexture({ texture: from }, { texture: to }, size);
    } else {
      let src = from;
      if (!(from.usage & BIND)) {
        let s = this.scratch;
        if (!s || s.width !== from.width || s.height !== from.height || s.format !== from.format) {
          this.free();
          s = this.scratch = this.dev.createTexture({ label: 'doorstage.scratch', size, format: from.format, usage: COPY_DST | BIND });
        }
        enc.copyTextureToTexture({ texture: from }, { texture: s }, size);
        src = s;
      }
      const p = this.passes.get(to.format) ?? this.hold(to.format, this.dev.createRenderPipeline(this.describe(to.format)));
      let g = this.groups.get(src);
      if (g?.format !== to.format) {
        this.smp ??= this.dev.createSampler({ magFilter: 'linear', minFilter: 'linear' });
        this.groups.set(src, (g = { format: to.format, group: this.dev.createBindGroup({ layout: p.layout, entries: [{ binding: 0, resource: this.view(src) }, { binding: 1, resource: this.smp }] }) }));
      }
      const e = enc.beginRenderPass({ label: 'doorstage', colorAttachments: [{ view: this.view(to), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }] });
      e.setPipeline(p.pipe); e.setBindGroup(0, g.group); e.draw(3); e.end();
    }
    this.dev.queue.submit([enc.finish()]);
    return true;
  }

  free() { this.scratch?.destroy(); this.scratch = null; }
}

const NOTHING = () => {};

let own: Screen | null = null, env: Any = null, arrival: Arrival | null | undefined = null, game: Ctx | null = null;

function undisturbed(take: () => boolean): boolean {
  const A = env?.ahead;
  if (typeof A?.tick !== 'function') return take();
  const tick = A.tick, had = Object.hasOwn(A, 'tick');
  let owed = -1;
  A.tick = (dt: number) => { owed = Math.max(owed, 0) + dt; };
  try { return take(); } finally {
    if (had) A.tick = tick; else delete A.tick;
    if (owed >= 0) tick.call(A, owed);
  }
}

const keeper = (): Keeper | null => { const k: Keeper | undefined = (globalThis as Any).__doorgen; return k?.usable && typeof k.into === 'function' ? k : null; };

export const doorstage = {
  stats,
  get on() { return !!own; },
  into(t: THREE.RenderTarget, world: () => void): boolean {
    if (!own) return false;
    const k = keeper(), mine = own;
    if (arrival === undefined && game) arrival = Arrival.of(game.renderer, game.scene, game.camera);
    const A = arrival;
    if (!mine.backing(t)) {
      stats.missed++;
      throw new Error('doorstage: this target cannot take the frame');
    }
    return undisturbed(() => {
      const f = env?.frame, was = f?.index;
      mine.plain(() => { if (A) { A.draw(world); stats.passed = A.stats.passed; } else world(); });
      if (typeof was === 'number' && f.index === was) { stats.withheld++; return true; }
      if (k?.into!(t, NOTHING)) stats.via = 'doorgen';
      else if (mine.into(t, NOTHING)) stats.via = 'own';
      else { stats.missed++; throw new Error('doorstage: this target cannot take the frame'); }
      stats.taken++;
      return true;
    });
  },
  warm(): Promise<void> {
    if (!own) return Promise.resolve();
    const k = keeper();
    return Promise.resolve(k?.warm ? k.warm() : own.warm()).catch((e) => { console.warn('[doorstage]', e); });
  },
  free() { own?.free(); },
};

function copyable(context: Any): GPUTextureFormat | null {
  const c = context.getConfiguration?.();
  if (!c) return null;
  const usage = c.usage ?? ATTACH;
  if (!(usage & COPY_SRC)) context.configure({ ...c, usage: usage | COPY_SRC });
  return c.format;
}

export function startDoorstage(ctx: Ctx) {
  own = env = arrival = game = null;
  if (ctx.config.params.get('doorstage') === 'off') return;
  const E: Any = cut.engine, r: Any = ctx.renderer, be = r?.backend, e: Any = ctx.services.env;
  if (!E?.app || !be?.isWebGPUBackend || !be.context?.getCurrentTexture || typeof r._textures?.updateRenderTarget !== 'function') return;
  if (e && !e.movers) return;
  const format = copyable(be.context) ?? E.format ?? E.app.format;
  if (!format) return;
  own = new Screen(r, E.app.device ?? be.device, be.context, format);
  env = e;
  game = ctx; arrival = undefined;
  ctx.events?.on('portal:start', () => arrival?.forget());
  cut.notes.doorstage = stats;
}
