
import * as THREE from 'three/webgpu';
import { pacingOf } from '../../../core/pipelines.ts';
import { compressor } from '../../../core/slim/compress.ts';


type Any = any;

export const CALM = 2 << 20, BRISK = 4 << 20;
const CALM_MS = 1.5, BRISK_MS = 3;
const PIECE = 256 << 10;
const PASS = 24 << 10;
const VERTEX = 1, INDEX = 2;

interface Job { step(room: number): number; over: boolean; undo(): void }

const FORMATS = new Set(['rgba8unorm', 'rgba8unorm-srgb']);

export function canSend(renderer: unknown) {
  const r = renderer as Any, b = r?.backend, q = b?.device?.queue, G = r?._geometries;
  return b?.isWebGPUBackend === true && r._initialized !== false && !r._isDeviceLost && typeof q?.writeTexture === 'function' && typeof q.submit === 'function'
    && [r.initTexture, r._textures?.has, r._textures?.get, b.has, b.get, b.generateMipmaps, b.getBufferAttribute, G?.has, G?.initGeometry, G?.updateAttribute].every((f) => typeof f === 'function');
}

export function texturesOf(root: THREE.Object3D) {
  const out = new Set<THREE.Texture>();
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material as Any;
    if (!m || Array.isArray(m)) return;
    for (const k of Object.keys(m)) if (m[k]?.isTexture === true) out.add(m[k]);
  });
  return [...out];
}

const stored = (r: Any, t: THREE.Texture) => r._textures.has(t) && r._textures.get(t).isDefaultTexture === false;
const bytesOf = (t: Any) => (t.image?.data?.byteLength ?? (t.image?.width ?? 0) * (t.image?.height ?? 0) * 4) as number;

function sliceable(t: Any) {
  if (!(t.isDataTexture || t.isDataArrayTexture) || t.isData3DTexture || t.isCompressedTexture || t.isCompressedArrayTexture) return false;
  if (t.type !== THREE.UnsignedByteType || t.format !== THREE.RGBAFormat || t.flipY || t.mipmaps.length || t.source?.dataReady === false || t.layerUpdates?.size) return false;
  const { data, width, height, depth = 1 } = t.image ?? {};
  return (data instanceof Uint8Array || data instanceof Uint8ClampedArray) && width > 0 && height > 0 && data.byteLength >= width * height * depth * 4 && width * height * depth * 4 > PIECE;
}

function grower(r: Any, gpu: Any) {
  const U = r.backend.textureUtils?._getPassUtils?.(), dev = r.backend.device;
  if (typeof U?.getTransferPipeline !== 'function' || !U.mipmapSampler || !U.noFlipUniformBuffer || gpu.textureBindingViewDimension || !(gpu.mipLevelCount > 1)) return null;
  const pipe = U.getTransferPipeline(gpu.format, '2d-array'), layout = pipe.getBindGroupLayout(0), groups: Any[] = [];
  for (let l = 1; l < gpu.mipLevelCount; l++) groups.push(dev.createBindGroup({ layout, entries: [
    { binding: 0, resource: U.mipmapSampler },
    { binding: 1, resource: gpu.createView({ dimension: '2d-array', baseMipLevel: l - 1, mipLevelCount: 1 }) },
    { binding: 2, resource: { buffer: U.noFlipUniformBuffer } },
  ] }));
  const target = { view: null as Any, loadOp: 'clear', storeOp: 'store' }, desc = { colorAttachments: [target] };
  return (from: number, to: number) => {
    const enc = dev.createCommandEncoder();
    for (let l = 1; l < gpu.mipLevelCount; l++) for (let z = from; z < to; z++) {
      target.view = gpu.createView({ dimension: '2d', baseMipLevel: l, mipLevelCount: 1, baseArrayLayer: z, arrayLayerCount: 1 });
      const pass = enc.beginRenderPass(desc);
      pass.setPipeline(pipe); pass.setBindGroup(0, groups[l - 1]); pass.draw(3, 1, 0, z); pass.end();
    }
    target.view = null;
    dev.queue.submit([enc.finish()]);
  };
}

function whole(r: Any, t: THREE.Texture): Job {
  const job: Job = { over: false, undo() {}, step() { job.over = true; if (stored(r, t)) return 0; r.initTexture(t); return Math.max(1, bytesOf(t)); } };
  return job;
}

function sliced(r: Any, t: Any): Job {
  const b = r.backend, layers = !!t.isDataArrayTexture, { data, width: W, height: H, depth = 1 } = t.image;
  const stride = W * 4, rows = H * depth, grows = t.generateMipmaps && t.mipmapsAutoUpdate !== false;
  let gpu: Any = null, version = 0, row = 0, grown = 0, grow: ((from: number, to: number) => void) | null = null, after: Any = null;
  const held = () => b.has(t) && b.get(t).texture === gpu;
  const restore = () => { if (after && !t.onUpdate) t.onUpdate = after; };
  const finish = () => {
    job.over = true;
    if (!held()) return;
    b.get(t).version = t.version;
    compressor()?.notice(t);
    restore();
    t.onUpdate?.(t);
  };
  const job: Job = {
    over: false,
    undo() {
      if (job.over || !gpu) return;
      job.over = true;
      restore();
      t.dispose();
    },
    step(room) {
      if (!gpu) {
        if (stored(r, t)) { job.over = true; return 0; }
        const auto = t.mipmapsAutoUpdate;
        after = t.onUpdate;
        t.source.dataReady = false; t.mipmapsAutoUpdate = false; t.onUpdate = null;
        try { r.initTexture(t); } catch (err) { t.onUpdate = after; throw err; } finally { t.source.dataReady = true; t.mipmapsAutoUpdate = auto; }
        const d = b.has(t) ? b.get(t) : null, desc = d?.textureDescriptorGPU;
        if (!d?.texture || !FORMATS.has(desc?.format) || desc.size.width !== W || desc.size.height !== H || (desc.size.depthOrArrayLayers ?? 1) !== depth) {
          job.over = true; t.onUpdate = after; t.dispose(); r.initTexture(t);
          return bytesOf(t);
        }
        gpu = d.texture; version = t.version;
      }
      if (!held() || t.version !== version || t.image.data !== data) {
        job.over = true; restore();
        if (held() && t.version === version) t.dispose();
        return 0;
      }
      let spent = 0;
      if (row < rows) {
        let n = Math.min(rows - row, Math.max(1, Math.floor(Math.max(room, PIECE) / stride)));
        if (layers) {
          n = Math.min(rows - row, Math.max(H, Math.floor(n / H) * H));
          b.device.queue.writeTexture({ texture: gpu, mipLevel: 0, origin: { x: 0, y: 0, z: row / H } }, data, { offset: row * stride, bytesPerRow: stride, rowsPerImage: H }, { width: W, height: H, depthOrArrayLayers: n / H });
        } else b.device.queue.writeTexture({ texture: gpu, mipLevel: 0, origin: { x: 0, y: row, z: 0 } }, data, { offset: row * stride, bytesPerRow: stride, rowsPerImage: n }, { width: W, height: n, depthOrArrayLayers: 1 });
        row += n; spent = n * stride;
        if (row < rows || (grows && spent >= room)) return spent;
      }
      if (grows) {
        if (layers && depth > 1) {
          grow ??= grower(r, gpu);
          if (grow) {
            const each = PASS * (gpu.mipLevelCount - 1), n = Math.min(depth - grown, Math.max(1, Math.floor((room - spent) / each)));
            grow(grown, grown + n); grown += n; spent += n * each;
            if (grown < depth) return spent;
          } else { b.generateMipmaps(t); spent += PASS * depth; }
        } else { b.generateMipmaps(t); spent += PASS * 8; }
      }
      finish();
      return spent;
    },
  };
  return job;
}

export class Sending {
  private jobs: Job[] = [];
  private at = 0;

  constructor(renderer: unknown, root: THREE.Object3D) {
    const r: Any = renderer, G = r._geometries, seen = new Set<object>();
    for (const t of texturesOf(root)) {
      const x = t as Any;
      if (stored(r, t) || !(t.version > 0) || x.isRenderTargetTexture || x.isStorageTexture || x.isCubeTexture || x.isVideoTexture) continue;
      this.jobs.push(sliceable(x) ? sliced(r, x) : whole(r, t));
    }
    root.traverse((o) => {
      const g = (o as THREE.Mesh).isMesh ? (o as THREE.Mesh).geometry : null;
      if (!g) return;
      const list: [Any, number][] = Object.values(g.attributes).map((a) => [a, VERTEX]);
      if (g.index) list.push([g.index, INDEX]);
      for (const [a, type] of list) {
        const buf = r.backend.getBufferAttribute(a);
        if (!buf || seen.has(buf) || buf.isStorageBufferAttribute || buf.isStorageInstancedBufferAttribute) continue;
        seen.add(buf);
        const job: Job = { over: false, undo() {}, step() {
          job.over = true;
          const n = buf.array?.byteLength ?? 0;
          if (!n || (G.attributes?.has?.(buf) && G.attributes.get(buf).version !== undefined)) return 0;
          if (!G.has(g)) G.initGeometry(g);
          G.updateAttribute(a, type);
          return n;
        } };
        this.jobs.push(job);
      }
    });
  }

  get done() { return this.at >= this.jobs.length; }

  step(room: number, ms = Infinity) {
    const t0 = performance.now();
    let spent = 0;
    try {
      while (!this.done && spent < room) {
        const job = this.jobs[this.at];
        spent += job.step(room - spent);
        if (job.over) this.at++;
        if (performance.now() - t0 > ms) break;
      }
    } catch (err) {
      console.warn('[interiors] cannot upload ahead', err);
      this.stop();
    }
    return spent;
  }

  stop() {
    for (let i = this.at; i < this.jobs.length; i++) this.jobs[i].undo();
    this.at = this.jobs.length;
  }
}

export class Sender {
  private r: Any; private frame = -1; private left = 0; private until = 0; private brisk = false;
  constructor(r: unknown) { this.r = r; }

  push(s: Sending, now: boolean) {
    if (s.done) return true;
    if (this.r._isDeviceLost) { s.stop(); return true; }
    const pace = pacingOf(this.r), f = pace?.pacing ? pace.frames : this.frame + 1;
    if (f !== this.frame) { this.frame = f; this.brisk = false; this.left = CALM; this.until = performance.now() + CALM_MS; }
    if (now && !this.brisk) { this.brisk = true; this.left += BRISK - CALM; this.until += BRISK_MS - CALM_MS; }
    const ms = this.until - performance.now();
    if (this.left > 0 && ms > 0) this.left -= s.step(this.left, ms);
    return s.done;
  }
}
