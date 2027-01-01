

import * as THREE from 'three/webgpu';
import { compressStats, shapeOf, type Encoder } from '../../../core/slim/compress.ts';
import { FAITHFUL, GpuEncoder, bytesOf, type Pace, type Shape, type Use } from '../../../core/slim/compress-gpu.ts';
import { Sheet, bare } from '../sheet.ts';

type Any = any;
type Rect = [x: number, y: number, w: number, h: number];
interface Late { at: Rect; px: Uint8Array }

const CALM = 1 << 14, EAGER = 1 << 15, STEP = 16;
const QUIET = 3000;
const USAGE = 1 | 2 | 4;
const USE: Use = { mask: 15, apart: Infinity, covered: true };

export const sheetStats = { saved: 0, tiles: 0, late: 0, worst: 99, refused: 0, restored: 0, failed: 0 };

const wait = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));
const side = (n: number, l: number) => Math.max(1, n >> l);
const cells = (n: number, l: number) => Math.ceil(side(n, l) / 4) * 4;

export function ownLevels(rects: readonly (readonly number[])[], w: number, h: number) {
  let bits = w | h;
  for (const r of rects) for (const v of r) bits |= v;
  let k = 0;
  while (k < 4 && !(bits % (4 << k)) && (4 << (k + 1)) <= Math.min(w, h)) k++;
  return k;
}

const UNPACK = `
@group(0) @binding(0) var src: texture_2d<f32>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32(i & 1u) * 4. - 1., f32(i >> 1u) * 4. - 1., 0., 1.); }
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f { return textureLoad(src, vec2i(p.xy), 0); }`;

export interface SheetOpts { make?: (device: Any) => Promise<Encoder>; quiet?: number; ready?: () => boolean }

export function colourSheet(r: THREE.WebGPURenderer, t: THREE.DataTexture, blank: readonly number[], rects: Rect[], o: SheetOpts = {}): Sheet {
  const be = (r as Any).backend, B = be?.bindingUtils, u = be?.textureUtils, { width, height } = t.image, k = ownLevels(rects, width, height);
  const still = !o.ready && typeof location !== 'undefined' && new URLSearchParams(location.search).has('capture');
  if (still || k < 2 || blank.some(Boolean) || width * height < 1024 * 1024 || !be?.device?.features?.has?.('texture-compression-bc')) return new Sheet(r, t, blank);
  if ([B?.createBindings, B?.createBindGroup, B?.deleteBindGroupData, u?.generateMipmaps].some((f) => typeof f !== 'function')) return new Sheet(r, t, blank);
  return new PackedSheet(r, t, blank, k, o);
}

export async function reveal(batch: { state: string }[], sheets: Sheet[]) {
  const done = sheets.map((s) => s.flush());
  if (!sheets.some((s) => s instanceof PackedSheet && s.owes)) return;
  const held = batch.filter((d) => d.state === 'ready');
  for (const d of held) d.state = 'loading';
  await Promise.all(done);
  for (const d of held) d.state = 'ready';
}

class PackedSheet extends Sheet {
  private be: Any; private dev: Any; private k: number; private o: SheetOpts;
  private groups = new Set<Any>();
  private shape: Shape | null = null;
  private encoder: Encoder | null = null;
  private owed: Rect[] = [];
  private late: Late[] = [];
  private state: 'plain' | 'turning' | 'packed' | 'off' = 'plain';
  private blocks: Any = null;
  private tail: THREE.DataTexture | null = null;
  private line: Promise<void> = Promise.resolve();
  private touched = 0; private waiting = false;

  constructor(r: THREE.WebGPURenderer, t: THREE.DataTexture, blank: readonly number[], k: number, o: SheetOpts) {
    super(r, t, blank);
    this.be = (r as Any).backend; this.dev = this.be.device; this.k = k; this.o = o;
    const B = this.be.bindingUtils, u = this.be.textureUtils, bind = B.createBindings, unbind = B.deleteBindGroupData, mips = u.generateMipmaps;
    B.createBindings = (g: Any, ...rest: Any[]) => {
      const out = bind.call(B, g, ...rest);
      for (const b of g.bindings as Any[]) if (b.isSampledTexture === true && b.texture === t) { this.groups.add(g); break; }
      return out;
    };
    B.deleteBindGroupData = (g: Any) => { this.groups.delete(g); return unbind.call(B, g); };
    u.generateMipmaps = (x: Any, e?: Any) => (x === t && this.state === 'packed' ? undefined : mips.call(u, x, e));
  }

  get owes() { return this.late.length > 0; }

  override write(x: number, y: number, px: Uint8Array, w: number, h: number) {
    this.touched = performance.now();
    if (this.state === 'packed') { this.late.push({ at: [x, y, w, h], px }); return; }
    this.put(x, y, px, w, h);
    if (this.state !== 'off') this.owed.push([x, y, w, h]);
  }

  override async flush() {
    if (this.state === 'packed') {
      await (this.line = this.line.then(() => this.add()).catch((err) => { sheetStats.failed++; console.warn('[decals] blocks', err); }));
      return;
    }
    this.t.needsUpdate = true;
    if (this.state === 'plain' && !this.waiting) { this.waiting = true; void this.soon(); }
  }

  private async soon() {
    const quiet = this.o.quiet ?? QUIET;
    let turns = 0;
    const ready = this.o.ready ?? (() => compressStats.on && (!compressStats.waiting || ++turns > 10));
    do {
      await wait(quiet);
      if (!this.o.ready && compressStats.failed) { this.stop(); return; }
    } while (!ready() || performance.now() - this.touched < quiet);
    try { await this.turn(); } catch (err) { sheetStats.failed++; console.warn('[decals] blocks', err); if (this.state !== 'packed') this.stop(); }
  }

  private stop() {
    this.blocks?.destroy(); this.blocks = null;
    this.tail?.dispose(); this.tail = null;
    this.state = 'off'; this.owed = [];
  }

  private gpu(t: THREE.Texture = this.t) { return this.be.get(t).texture; }

  private scratch(w: number, h: number) {
    const t = bare(new THREE.DataTexture(new Uint8Array(4), w, h, THREE.RGBAFormat));
    t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.colorSpace = this.t.colorSpace;
    t.needsUpdate = true;
    this.r.initTexture(t);
    return t;
  }
  private mip(t: THREE.Texture) { t.needsUpdate = true; this.r.initTexture(t); }

  private copy(f: (to: (a: Any, la: number, ax: number, ay: number, b: Any, lb: number, bx: number, by: number, w: number, h: number) => void) => void) {
    const enc = this.dev.createCommandEncoder({ label: 'slim.decals' });
    f((a, la, ax, ay, b, lb, bx, by, w, h) => enc.copyTextureToTexture({ texture: a, mipLevel: la, origin: [ax, ay, 0] }, { texture: b, mipLevel: lb, origin: [bx, by, 0] }, [w, h, 1]));
    this.dev.queue.submit([enc.finish()]);
  }

  private pace(most: number): Pace {
    let spent = 0;
    return {
      most: () => most, guard: (f) => f(),
      pause: async (n) => { spent += n; if (spent >= most) { spent = 0; await this.dev.queue.onSubmittedWorkDone(); await wait(most === CALM ? STEP : 0); } return true; },
    };
  }

  private async tile(src: Any, [x, y, w, h]: Rect, pace: Pace) {
    const got = await this.encoder!.encode(src, { width: w, height: h, layers: 1, levels: this.k, srgb: this.shape!.srgb }, USE, pace, 'slim.decals');
    if (!got) throw new Error('encoding stopped');
    const ok = got.db >= FAITHFUL;
    if (ok) {
      this.copy((to) => { for (let l = 0; l < this.k; l++) to(got.texture, l, 0, 0, this.blocks, l, x >> l, y >> l, w >> l, h >> l); });
      sheetStats.tiles++; sheetStats.worst = Math.min(sheetStats.worst, got.db);
    }
    got.texture.destroy();
    return ok;
  }

  private async coarse(pace: Pace) {
    const s = this.shape!, k = this.k, width = s.width >> k, height = s.height >> k, levels = s.levels - k;
    const got = await this.encoder!.encode(this.gpu(this.tail!), { width, height, layers: 1, levels, srgb: s.srgb }, USE, pace, 'slim.decals');
    if (!got) throw new Error('encoding stopped');
    this.copy((to) => { for (let l = 0; l < levels; l++) to(got.texture, l, 0, 0, this.blocks, k + l, 0, 0, cells(width, l), cells(height, l)); });
    got.texture.destroy();
  }

  private async turn() {
    this.mip(this.t);
    const s = (this.shape = shapeOf(this.t, this.be.get(this.t).textureDescriptorGPU)), k = this.k;
    if (!s || s.levels <= k) { this.stop(); return; }
    this.state = 'turning';
    this.encoder = await (this.o.make ?? GpuEncoder.open)(this.dev);
    this.blocks = this.dev.createTexture({ label: 'decals.map', size: [s.width, s.height, 1], mipLevelCount: s.levels, format: s.srgb ? 'bc7-rgba-unorm-srgb' : 'bc7-rgba-unorm', usage: USAGE });
    this.tail = this.scratch(s.width >> k, s.height >> k);
    const pace = this.pace(CALM);
    for (;;) {
      for (let at; (at = this.owed.shift());) {
        const [x, y, w, h] = at, one = this.scratch(w, h);
        try {
          this.copy((to) => to(this.gpu(), 0, x, y, this.gpu(one), 0, 0, 0, w, h));
          this.mip(one);
          if (!(await this.tile(this.gpu(one), at, pace))) { sheetStats.refused++; this.stop(); return; }
        } finally { one.dispose(); }
        await pace.pause((w * h) / 16);
      }
      this.mip(this.t);
      this.copy((to) => to(this.gpu(), k, 0, 0, this.gpu(this.tail!), 0, 0, 0, s.width >> k, s.height >> k));
      this.mip(this.tail);
      await this.coarse(pace);
      if (!this.owed.length) break;
    }
    this.state = 'packed';
    this.swap(this.blocks);
    sheetStats.saved = bytesOf(s, false) - bytesOf(s, true);
    this.count(-sheetStats.saved);
  }

  private async add() {
    const list = this.late.splice(0), k = this.k, pace = this.pace(EAGER);
    if (!list.length) return;
    if (this.state !== 'packed') { this.plain(list); return; }
    let ok = true;
    try {
      for (const { at, px } of list) {
        const [x, y, w, h] = at, one = this.scratch(w, h);
        try {
          this.dev.queue.writeTexture({ texture: this.gpu(one), mipLevel: 0, origin: [0, 0, 0] }, px, { offset: 0, bytesPerRow: w * 4, rowsPerImage: h }, [w, h, 1]);
          this.mip(one);
          ok = await this.tile(this.gpu(one), at, pace);
          if (ok) this.copy((to) => to(this.gpu(one), k, 0, 0, this.gpu(this.tail!), 0, x >> k, y >> k, w >> k, h >> k));
        } finally { one.dispose(); }
        if (!ok) break;
        sheetStats.late++;
        await pace.pause((w * h) / 16);
      }
      if (ok) { this.mip(this.tail!); await this.coarse(pace); }
    } catch (err) { sheetStats.failed++; console.warn('[decals] blocks', err); ok = false; }
    if (ok) return;
    this.unpack();
    this.plain([...list, ...this.late.splice(0)]);
  }

  private plain(list: Late[]) {
    for (const { at: [x, y, w, h], px } of list) this.put(x, y, px, w, h);
    this.t.needsUpdate = true;
  }

  private unpack() {
    const s = this.shape!, desc = this.be.get(this.t).textureDescriptorGPU, raw = this.dev.createTexture(desc), from = this.blocks;
    const module = this.dev.createShaderModule({ label: 'slim.decals', code: UNPACK });
    const pipe = this.dev.createRenderPipeline({ label: 'slim.decals', layout: 'auto', vertex: { module, entryPoint: 'vs' }, fragment: { module, entryPoint: 'fs', targets: [{ format: desc.format }] } });
    const enc = this.dev.createCommandEncoder({ label: 'slim.decals' });
    for (let l = 0; l < this.k; l++) {
      const view = (t: Any) => t.createView({ dimension: '2d', baseMipLevel: l, mipLevelCount: 1 });
      const pass = enc.beginRenderPass({ colorAttachments: [{ view: view(raw), loadOp: 'clear', storeOp: 'store' }] });
      pass.setPipeline(pipe);
      pass.setBindGroup(0, this.dev.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: view(from) }] }));
      pass.draw(3);
      pass.end();
    }
    this.dev.queue.submit([enc.finish()]);
    this.state = 'off';
    this.swap(raw);
    this.count(bytesOf(s, false) - bytesOf(s, true));
    this.blocks = null; sheetStats.saved = 0; sheetStats.restored++;
    this.tail?.dispose(); this.tail = null;
    this.mip(this.t);
  }

  private count(delta: number) {
    const info = (this.r as Any).info, m = info?.memoryMap?.get(this.t);
    if (!m) return;
    m.size += delta; info.memory.total += delta; info.memory.texturesSize += delta;
  }

  private swap(to: Any) {
    const be = this.be, t = this.t, data = be.get(t), from = data.texture, maps = (this.r as Any)._textures;
    data.texture = to;
    for (const key in data) if (key.startsWith('view-')) data[key] = undefined;
    for (const g of (maps?.has?.(t) && maps.get(t).bindGroups) || []) this.groups.add(g);
    for (const g of this.groups) {
      const d = be.has(g) ? be.get(g) : null, list: Any[] = g.bindings;
      if (!d?.layout || !list.some((b) => b.isSampledTexture && b.texture === t)) { this.groups.delete(g); continue; }
      d.groups = undefined; d.versions = undefined;
      if (list.every((b) => !b.isSampledTexture || (b.texture && be.has(b.texture) && (be.get(b.texture).texture || be.get(b.texture).externalTexture)))) d.group = be.bindingUtils.createBindGroup(g, d.layout.layoutGPU);
    }
    from.destroy();
  }
}
