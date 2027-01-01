import type * as THREE from 'three/webgpu';
import { keepsOnGpu } from '../../once.ts';
import type { Mip } from '../../pixels.ts';

type Any = any;
export const SLICE = 6 << 20;
const NONE = new Uint8Array(0);

interface Job { t: THREE.Texture; gpu: object; levels: Mip[]; level: number; row: number; mips: boolean; then: () => void; done: () => void }

export class Sender {
  private r: Any;
  private jobs: Job[] = [];
  private going = new Map<THREE.Texture, Promise<void>>();
  private sent = new WeakSet<THREE.Texture>();
  private slice: number;
  readonly stats = { bytes: 0, most: 0 };

  constructor(renderer: THREE.WebGPURenderer, slice = SLICE) { this.r = renderer; this.slice = slice; }

  static on(renderer: THREE.WebGPURenderer | null | undefined) {
    const r = renderer as Any;
    return keepsOnGpu(renderer) && typeof r.initTexture === 'function' && !!r.backend.device?.queue?.writeTexture && typeof r.backend.generateMipmaps === 'function' && typeof r._textures?.has === 'function';
  }

  send(t: THREE.Texture, then: () => void): Promise<void> | false {
    if (this.sent.has(t)) return Promise.resolve();
    const going = this.going.get(t);
    if (going) return going;
    const r = this.r, img = t.image as Mip, own = t.mipmaps as unknown as Mip[], levels = own.length ? [...own] : [img];
    if (!(t as Any).isDataTexture || (t as Any).isCompressedTexture || t.flipY || r._textures.has(t) || !levels.every((m) => m.data?.byteLength === m.width * m.height * 4)) return false;
    const src = t.source as Any, auto = (t as Any).mipmapsAutoUpdate;
    src.dataReady = false; (t as Any).mipmapsAutoUpdate = false;
    try { r.initTexture(t); } finally { (t as Any).mipmapsAutoUpdate = auto; }
    const d = r.backend.get(t);
    if (!d.texture || !d.textureDescriptorGPU) { src.dataReady = true; t.dispose(); t.needsUpdate = true; return false; }
    const p = new Promise<void>((done) => { this.jobs.push({ t, gpu: d.texture, levels, level: 0, row: 0, mips: !own.length && t.generateMipmaps, then, done }); });
    this.going.set(t, p);
    return p;
  }

  has(t: THREE.Texture) { return this.sent.has(t); }

  step(most = this.slice) {
    let spent = 0;
    while (this.jobs.length && spent < most) {
      const j = this.jobs[0], b = this.r.backend;
      if (!b.has(j.t) || b.get(j.t).texture !== j.gpu) { this.end(j); continue; }
      while (j.level < j.levels.length && spent < most) {
        const { data, width, height } = j.levels[j.level], stride = width * 4;
        const rows = Math.min(height - j.row, Math.max(1, Math.floor((most - spent) / stride)));
        b.device.queue.writeTexture({ texture: j.gpu, mipLevel: j.level, origin: { x: 0, y: j.row, z: 0 } }, data, { offset: j.row * stride, bytesPerRow: stride, rowsPerImage: rows }, { width, height: rows, depthOrArrayLayers: 1 });
        spent += rows * stride; j.row += rows;
        if (j.row === height) { j.level++; j.row = 0; }
      }
      if (j.level < j.levels.length) break;
      if (j.mips) b.generateMipmaps(j.t);
      (j.t.image as Mip).data = NONE;
      for (const m of j.t.mipmaps as unknown as Mip[]) m.data = NONE;
      this.sent.add(j.t);
      j.then();
      this.end(j);
    }
    this.stats.bytes += spent; this.stats.most = Math.max(this.stats.most, spent);
  }

  private end(j: Job) { this.jobs.shift(); this.going.delete(j.t); j.done(); }
}
