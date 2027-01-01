import * as THREE from 'three/webgpu';
import type { Any } from './api.ts';
import { Hooks, num, share } from './doorlight-hooks.ts';
import { InsideScale, scalePasses, sourceOf, type ScalePasses } from './doorlight-scale.ts';
import { APPLY, FOCUS, TILES } from './doorlight-wgsl.ts';
import { bind, draw, into, pass, type Pass } from './inlight-gpu.ts';



export interface MeterControl {
  share?: number;
  offset?: number;
  bias?: number;
  insideBias?: number;
  hold?: boolean;
  rate?: number;
  focus?: number;
  snap?: boolean;
}
export interface Mask { view: GPUTextureView; width: number; height: number; texture?: GPUTexture }

const COLS = 16, ROWS = 8;
const HALF: GPUTextureFormat = 'rgba16float';

export function meterOf(exposure: Any): { driver: Any; target: THREE.RenderTarget; nominal: Any } | null {
  let driver: Any = null, target: Any = null, nominal: Any = null;
  exposure?.ev?.traverse?.((n: Any) => {
    if (n.isPassTextureNode && n.passNode?.passes) { driver = n.passNode; target = n.value?.renderTarget; }
    if (n.isUniformNode && !nominal) nominal = n;
  });
  return driver && target ? { driver, target, nominal } : null;
}

export const neutral = (c: MeterControl | null | undefined) => !c || (share(c.share, 1) >= 1 && !num(c.bias, 0) && !c.hold && num(c.rate, 1) === 1 && share(c.focus, 0) <= 0 && !c.snap);

interface Passes extends ScalePasses { apply: Pass; tiles: Pass; focus: Pass }
const compiled = new WeakMap<GPUDevice, Promise<Passes | null>>();
export function meterPasses(d: GPUDevice): Promise<Passes | null> {
  let j = compiled.get(d);
  if (!j) compiled.set(d, (j = Promise.all([pass(d, 'doorlight.apply', APPLY, [HALF]), pass(d, 'doorlight.tiles', TILES, ['r8unorm']), pass(d, 'doorlight.focus', FOCUS, [HALF]), scalePasses(d)])
    .then(([apply, tiles, focus, sc]) => ({ apply, tiles, focus, ...sc }), (e) => { console.warn('[doorlight] meter', e); return null; })));
  return j;
}

export class Meter {
  readonly u: Any;
  readonly target: THREE.RenderTarget;
  control: MeterControl = {};
  adjust: ((u: Any, dt: number) => void) | null = null;
  over: MeterControl | null = null;
  mask: () => Mask | null = () => null;
  fill: () => number = () => 0;
  frames = 0;
  get scaled() { return this.scaler?.frames ?? 0; }
  get scaling() { return this.inside !== 0; }
  private inside = 0;
  private scaler: InsideScale | null = null;
  private src: Any = null;

  private r: Any;
  private dev: GPUDevice;
  private driver: Any;
  private day: Any;
  private P: Passes | null = null;
  private loading: Promise<boolean> | null = null;
  private hooks = new Hooks();
  private once = false;
  private on = false;
  private kept = false;
  private now = { share: 1, offset: 0, bias: 0, focus: 0 };
  private A = new Float32Array(8);
  private K = new Float32Array(4);
  private buf!: GPUBuffer; private kbuf!: GPUBuffer;
  private hist!: GPUTexture; private cover!: GPUTexture; private copy!: GPUTexture;
  private made: Any = null;

  constructor(r: Any, dev: GPUDevice, u: Any, m: { driver: Any; target: THREE.RenderTarget }, day: Any) {
    this.r = r; this.dev = dev; this.u = u; this.driver = m.driver; this.target = m.target; this.day = day;
  }
  arm(p: Passes | null) { if (p && !this.P) this.make(p); }

  ready() {
    return (this.loading ??= (async () => {
      this.arm(await meterPasses(this.dev));
      return !!this.P;
    })());
  }
  private make(p: Passes) {
    const d = this.dev;
    this.buf = d.createBuffer({ size: 32, usage: 0x48 }); this.kbuf = d.createBuffer({ size: 16, usage: 0x48 });
    this.hist = d.createTexture({ label: 'doorlight.metered', size: [1, 1], format: HALF, usage: 0x17 });
    this.cover = d.createTexture({ label: 'doorlight.cover', size: [COLS, ROWS], format: 'r8unorm', usage: 0x14 });
    this.copy = d.createTexture({ label: 'doorlight.tiles', size: [COLS, ROWS], format: HALF, usage: 0x06 });
    this.P = p;
    this.scaler = new InsideScale(d, p);
  }

  snap() { this.once = true; }

  private gpu(t: Any): GPUTexture | undefined { return this.r.backend.get(t.texture)?.texture; }

  frame(dt: number) {
    const c: MeterControl = this.over ? { ...this.control, ...this.over } : this.control, u = this.u;
    if (this.once || c.snap) { u.snap.value = 1; this.once = false; }
    const want = !neutral({ ...c, snap: false }), inside = num(c.insideBias, 0);
    if ((want || inside) && !this.P) void this.ready();
    this.inside = this.P ? inside : 0;
    if (this.inside) this.hook();
    if (want && this.P) {
      this.hook();
      if (!this.on) this.kept = false;
      this.on = true;
      const n = this.now;
      n.share = share(c.share, 1); n.offset = num(c.offset, 0); n.bias = num(c.bias, 0); n.focus = share(c.focus, 0);
      const k = c.hold ? 0 : Math.max(0, num(c.rate, 1));
      if (k !== 1) {
        const R = u.rate.value, f = (x: number) => (k === 0 ? 0 : 1 - Math.max(0, 1 - x) ** k);
        R.set(f(R.x), f(R.y));
        if (this.day?.most) this.day.most.value *= k;
        if (k === 0) u.moving.value = 0;
      }
      if (c.hold) u.snap.value = 0;
    } else this.on = false;
    this.adjust?.(u, dt);
  }

  private hook() {
    if (this.hooks.on) return;
    const [fine] = this.driver.passes;
    this.hooks.wrap(this.driver, 'run', (was: Any) => (f: Any) => {
      const done = this.on ? this.meter(f, was) : was.call(this.driver, f);
      if (this.inside && done) {
        this.src ??= sourceOf(this.r, fine);
        if (this.src) this.scaler!.apply(this.gpu(this.src), this.inside, this.mask(), this.fill());
      }
      return done;
    });
  }

  private meter(f: Any, was: Any): boolean {
    const [, tiles, work] = this.driver.passes;
    if (!this.gpu(this.target)) this.r._textures?.updateRenderTarget?.(this.target);
    const first = this.gpu(this.target);
    if (!first) return was.call(this.driver, f);
    let out = first;
    if (this.kept) this.submit((e) => e.copyTextureToTexture({ texture: this.hist }, { texture: out }, [1, 1]));
    const mask = this.now.focus > 0 ? this.mask() : null;
    if (mask?.view && tiles && work) {
      f.updateBeforeNode(tiles);
      this.refocus(tiles.renderTarget, mask);
    }
    f.updateBeforeNode(work);
    out = this.gpu(this.target)!;
    const G = this.groups(out);
    const A = this.A;
    A[0] = this.u.base.value; A[1] = this.now.share; A[2] = this.now.offset; A[3] = this.now.bias;
    this.dev.queue.writeBuffer(this.buf, 0, A);
    this.submit((e) => {
      e.copyTextureToTexture({ texture: G.work }, { texture: this.hist }, [1, 1]);
      draw(e, this.P!.apply, G.apply, G.desc);
    });
    this.kept = true; this.frames++;
    return true;
  }

  free() { this.scaler?.free(); this.F = null; }

  private submit(f: (e: GPUCommandEncoder) => void) { const e = this.dev.createCommandEncoder({ label: 'doorlight.meter' }); f(e); this.dev.queue.submit([e.finish()]); }

  private groups(out: GPUTexture) {
    const work = this.gpu(this.driver.passes[2].renderTarget)!;
    if (this.made?.out !== out || this.made.work !== work) {
      this.made = { out, work, apply: bind(this.dev, this.P!.apply, [this.buf, this.hist.createView()]), desc: { label: 'doorlight.apply', colorAttachments: [into(out.createView())] } };
    }
    return this.made;
  }

  private F: Any = null;
  private refocus(t: Any, mask: Mask) {
    const tex = this.gpu(t);
    if (!tex || tex.width !== COLS || tex.height !== ROWS) return;
    if (this.F?.tex !== tex || this.F.mask !== mask.view) {
      const cv = this.cover.createView();
      this.F = {
        tex, mask: mask.view,
        tiles: bind(this.dev, this.P!.tiles, [mask.view]), tilesDesc: { label: 'doorlight.tiles', colorAttachments: [into(cv)] },
        focus: bind(this.dev, this.P!.focus, [this.kbuf, this.copy.createView(), cv]), focusDesc: { label: 'doorlight.focus', colorAttachments: [into(tex.createView())] },
      };
    }
    this.K[0] = this.now.focus;
    this.dev.queue.writeBuffer(this.kbuf, 0, this.K);
    this.submit((e) => {
      draw(e, this.P!.tiles, this.F.tiles, this.F.tilesDesc);
      e.copyTextureToTexture({ texture: tex }, { texture: this.copy }, [COLS, ROWS]);
      draw(e, this.P!.focus, this.F.focus, this.F.focusDesc);
    });
  }

  async read() {
    const px = (await this.r.readRenderTargetPixelsAsync(this.target, 0, 0, 1, 1)) as Uint16Array | Float32Array;
    const v = Array.from(px.subarray(0, 4), (x) => (px instanceof Uint16Array ? THREE.DataUtils.fromHalfFloat(x) : x));
    let metered = v[2];
    if (this.on && this.kept) {
      const b = this.dev.createBuffer({ size: 256, usage: 9 });
      this.submit((e) => e.copyTextureToBuffer({ texture: this.hist }, { buffer: b, bytesPerRow: 256 }, [1, 1]));
      await b.mapAsync(1);
      metered = THREE.DataUtils.fromHalfFloat(new Uint16Array(b.getMappedRange())[2]);
      b.destroy();
    }
    return { ev: v[0], level: v[1], correction: v[2], metered };
  }
}
