
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { markTexels } from '../../../core/gpu-upload.ts';


type Any = any;
const T: Any = TSL;

const STEPS = 8;
const NONE = new Uint8Array(0);

interface Cell { x: number; y: number; w: number; h: number; runs: Uint8Array }

export function squeeze(f: Uint8Array): Uint8Array {
  const n = f.length >> 1, out = new Uint8Array(n * 2 + Math.ceil(n / 128) + 1);
  const same = (i: number, j: number) => f[i * 2] === f[j * 2] && f[i * 2 + 1] === f[j * 2 + 1];
  let o = 0;
  for (let i = 0; i < n;) {
    let k = 1;
    while (k < 128 && i + k < n && same(i, i + k)) k++;
    if (k > 1) { out[o++] = k - 1; out[o++] = f[i * 2]; out[o++] = f[i * 2 + 1]; i += k; continue; }
    while (k < 128 && i + k < n && !(i + k + 1 < n && same(i + k, i + k + 1))) k++;
    out[o++] = 127 + k; out.set(f.subarray(i * 2, (i + k) * 2), o); o += k * 2; i += k;
  }
  return out.slice(0, o);
}

export function unsqueeze(r: Uint8Array, n: number): Uint8Array {
  const f = new Uint8Array(n * 2);
  for (let i = 0, o = 0; i < r.length;) {
    const c = r[i++], k = (c & 127) + 1;
    if (c < 128) { for (let j = 0; j < k; j++) { f[o++] = r[i]; f[o++] = r[i + 1]; } i += 2; }
    else { f.set(r.subarray(i, i + k * 2), o); i += k * 2; o += k * 2; }
  }
  return f;
}

const gpuOf = (r: Any) => {
  const b = r?.backend;
  return b?.isWebGPUBackend === true && r._initialized !== false && typeof b.device?.queue?.writeTexture === 'function'
    && typeof b.get === 'function' && typeof b.generateMipmaps === 'function' ? r : null;
};

export class Sheet {
  readonly size: number;
  rows: number;
  data: Uint8Array;
  tex: THREE.DataTexture | null = null;
  private r: Any = null;
  private cells = new Map<object, Cell>();
  private stretch: Any;
  private filled: Any = null;
  private used = false;

  constructor(size: number) {
    this.size = size;
    this.rows = size / STEPS;
    this.data = new Uint8Array(size * this.rows * 2);
    this.stretch = T.uniform(new THREE.Vector2(1, size / this.rows));
  }

  host(r: THREE.WebGPURenderer | null | undefined) {
    const g = gpuOf(r);
    if (!g || this.r || !this.tex || this.used) return;
    this.r = g;
    this.data = NONE;
    (this.tex.image as { data: Uint8Array }).data = NONE;
    this.tex.source.dataReady = false;
    this.tex.onUpdate = () => { if (!this.filled) this.fill(); };
    this.tex.addEventListener('dispose', () => { this.filled = null; });
  }

  fit(v: Any) { return v.mul(this.stretch); }

  write(key: object, x: number, y: number, w: number, h: number, f: Uint8Array, fw: number, fh: number, inset: number) {
    const t = this.tex!;
    this.used = true;
    if (y + h > this.rows) this.resize(this.fitRows(y + h));
    if (!this.r) {
      const S = this.size;
      for (let j = y; j < y + h; j++) this.data.fill(0, (j * S + x) * 2, (j * S + x + w) * 2);
      blit(this.data, S, x + inset, y + inset, f, fw, fh);
      markTexels(t, x, y, w, h);
      return;
    }
    this.cells.set(key, { x: x + inset, y: y + inset, w: fw, h: fh, runs: squeeze(f) });
    if (this.filled) {
      const px = new Uint8Array(w * h * 2);
      blit(px, w, inset, inset, f, fw, fh);
      this.send(this.filled, px, x, y, w, h);
    }
    t.needsUpdate = true;
  }

  forget(key: object) { this.cells.delete(key); }

  read(key: object, x: number, y: number, w: number, h: number): Uint8Array {
    if (this.r) return unsqueeze(this.cells.get(key)!.runs, w * h);
    const f = new Uint8Array(w * h * 2);
    for (let j = 0; j < h; j++) f.set(this.data.subarray(((y + j) * this.size + x) * 2, ((y + j) * this.size + x + w) * 2), j * w * 2);
    return f;
  }

  fitRows(need: number) { const step = this.size / STEPS; return Math.min(this.size, Math.max(step, Math.ceil(need / step) * step)); }

  clear(need: number) {
    this.cells.clear();
    this.resize(Math.max(this.rows, this.fitRows(need)), true);
  }

  private send(gpu: Any, px: Uint8Array, x: number, y: number, w: number, h: number) {
    this.r.backend.device.queue.writeTexture({ texture: gpu, mipLevel: 0, origin: { x, y, z: 0 } }, px, { offset: 0, bytesPerRow: w * 2, rowsPerImage: h }, { width: w, height: h, depthOrArrayLayers: 1 });
  }

  private fill() {
    const t = this.tex!, b = this.r.backend, gpu = b.get(t).texture;
    if (!gpu) return;
    this.filled = gpu;
    for (const c of this.cells.values()) this.send(gpu, unsqueeze(c.runs, c.w * c.h), c.x, c.y, c.w, c.h);
    if (this.cells.size) b.generateMipmaps(t);
  }

  private resize(rows: number, empty = false) {
    const t = this.tex!, img = t.image as { data: Uint8Array; height: number };
    this.rows = rows;
    this.stretch.value.y = this.size / rows;
    t.dispose();
    img.height = rows;
    if (!this.r) { const d = new Uint8Array(this.size * rows * 2); if (!empty) d.set(this.data); img.data = this.data = d; }
    t.needsUpdate = true;
  }
}

function blit(to: Uint8Array, W: number, x: number, y: number, f: Uint8Array, w: number, h: number) {
  for (let j = 0; j < h; j++) to.set(f.subarray(j * w * 2, (j + 1) * w * 2), ((y + j) * W + x) * 2);
}

export function repack(boxes: { w: number; h: number }[], size: number) {
  const order = boxes.map((b, i) => ({ i, w: Math.ceil(b.w / 8) * 8, h: Math.ceil(b.h / 16) * 16 })).sort((a, b) => b.h - a.h || b.w - a.w);
  const shelves: { y: number; h: number; x: number }[] = [], at: { x: number; shelf: number; w: number }[] = [];
  let top = 0;
  for (const b of order) {
    if (b.w > size) return null;
    let k = shelves.findIndex((s) => s.h <= b.h * 1.5 + 16 && s.x + b.w <= size);
    if (k < 0) {
      if (top + b.h > size) return null;
      k = shelves.push({ y: top, h: b.h, x: 0 }) - 1; top += b.h;
    }
    at[b.i] = { x: shelves[k].x, shelf: k, w: b.w };
    shelves[k].x += b.w;
  }
  return { at, shelves, top };
}
