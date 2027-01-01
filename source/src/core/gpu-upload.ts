import type * as THREE from 'three/webgpu';


type Any = any;
type Pixels = ArrayBufferView & { BYTES_PER_ELEMENT: number; length: number };

const MOST = 2 << 20, BUDGET = 4 << 20;
const GAP = 16 << 10;
const CROWD = 48;
const HOARD = 2048;

class Marks {
  list: number[] = [];
  noted: number[] = [];
  base: number; at: number;
  compare = false;
  constructor(v: number) { this.base = this.at = v; }
  open(v: number) {
    if (this.at !== v || this.list.length >= HOARD * 4) { this.base = -1; this.list.length = 0; }
  }
  send(t: THREE.Texture) { t.needsUpdate = true; this.at = t.version; }
}
const marks = new WeakMap<object, Marks>();
let listening = false;

function marksOf(t: THREE.Texture) { let m = marks.get(t); if (!m) marks.set(t, (m = new Marks(t.version))); return m; }

function put(L: number[], x: number, y: number, w: number, h: number) {
  if (w <= 0 || h <= 0) return;
  const n = L.length;
  if (n && L[n - 4] === x && L[n - 2] === x + w && y <= L[n - 1] && y + h >= L[n - 3]) {
    if (y < L[n - 3]) L[n - 3] = y;
    if (y + h > L[n - 1]) L[n - 1] = y + h;
  } else L.push(x, y, x + w, y + h);
}

export function markTexels(t: THREE.Texture, x: number, y: number, w: number, h: number, compare = false) {
  if (!listening) { t.needsUpdate = true; return; }
  const m = marksOf(t);
  m.open(t.version);
  put(m.list, x, y, w, h);
  if (compare) m.compare = true;
  m.send(t);
}

export function markRows(t: THREE.Texture, from: number, to: number, compare = false) {
  markTexels(t, 0, from, (t.image as { width: number } | null)?.width ?? 0, to - from, compare);
}

export function noteRows(t: THREE.Texture, from: number, to: number) {
  if (!listening) return;
  const L = marksOf(t).noted, W = (t.image as { width: number }).width;
  if (L.length < HOARD * 4) { put(L, 0, from, W, to - from); return; }
  L.length = 0; L.push(0, 0, W, (t.image as { height: number }).height);
}

export function sendRows(t: THREE.Texture, compare = false) {
  const m = marks.get(t);
  if (!m) { t.needsUpdate = true; return; }
  m.open(t.version);
  for (let i = 0; i < m.noted.length; i++) m.list.push(m.noted[i]);
  m.noted.length = 0;
  if (compare) m.compare = true;
  m.send(t);
}

class Held {
  view: ArrayBufferView | null = null;
  now: Int32Array | null = null; was: Int32Array | null = null;
  foreign = false;
}

const dst = { texture: null as Any, mipLevel: 0, origin: { x: 0, y: 0, z: 0 } };
const lay = { offset: 0, bytesPerRow: 0, rowsPerImage: 0 };
const ext = { width: 0, height: 0, depthOrArrayLayers: 1 };
const bands: number[] = [];

function differs(p: Int32Array, q: Int32Array, a: number, b: number) {
  let i = a;
  for (const e = b - 3; i < e; i += 4) if (((p[i] ^ q[i]) | (p[i + 1] ^ q[i + 1]) | (p[i + 2] ^ q[i + 2]) | (p[i + 3] ^ q[i + 3])) !== 0) break;
  while (i < b && p[i] === q[i]) i++;
  return i;
}

const words = (v: Pixels) => new Int32Array(v.buffer, v.byteOffset, v.byteLength >> 2);
const typed = (v: Any): v is Pixels => ArrayBuffer.isView(v) && typeof (v as Pixels).BYTES_PER_ELEMENT === 'number';

export class GpuUpload {
  enabled = true;
  readonly stats = { asked: 0, sent: 0, writes: 0, kept: 0, merged: 0 };
  private queue: Any;
  private utils: Any;
  private stock!: (t: Any, o: Any) => void;
  private gone = new FinalizationRegistry<Held>((h) => this.forget(h));

  constructor(renderer: THREE.WebGPURenderer) {
    const be: Any = (renderer as Any).backend, u = be?.textureUtils, b = be?.bindingUtils;
    if (be?.isWebGPUBackend !== true || !be.device?.queue) return;
    this.queue = be.device.queue;
    if (typeof b?.updateBinding === 'function') this.uniforms(be, b);
    if (typeof u?.updateTexture !== 'function' || typeof u.destroyTexture !== 'function' || typeof u._getBytesPerTexel !== 'function' || typeof be.copyTextureToTexture !== 'function') return;
    this.utils = u; this.stock = u.updateTexture;
    listening = true;
    u.updateTexture = (t: Any, o: Any) => this.update(be, t, o);
    const drop = u.destroyTexture;
    u.destroyTexture = (t: Any, d?: boolean) => {
      const h: Held | undefined = be.has(t) ? be.get(t)._held : undefined;
      if (h) { this.forget(h); this.gone.unregister(h); }
      return drop.call(u, t, d);
    };
    const copy = be.copyTextureToTexture;
    be.copyTextureToTexture = (s: Any, t: Any, ...rest: Any[]) => {
      const h = this.held(be.get(t));
      h.foreign = true; this.forget(h);
      return copy.call(be, s, t, ...rest);
    };
  }

  private uniforms(be: Any, b: Any) {
    const stock = b.updateBinding, queue = this.queue, stats = this.stats;
    b.updateBinding = (g: Any) => {
      const R: { start: number; count: number }[] = g.updateRanges, n = R.length;
      if (n < 2 || g.isNodeUniformsGroup !== true || !this.enabled) { stock.call(b, g); return; }
      const a = g.buffer;
      let lo = R[0].start, hi = lo + R[0].count;
      for (let i = 1; i < n; i++) { const r = R[i], s = r.start, e = s + r.count; if (s < lo) lo = s; if (e > hi) hi = e; }
      if (!(a instanceof Float32Array) || hi > a.length || hi - lo > 2048) { stock.call(b, g); return; }
      stats.merged += n - 1;
      queue.writeBuffer(be.get(g).buffer, lo * 4, a.buffer, a.byteOffset + lo * 4, (hi - lo) * 4);
    };
  }

  private held(d: Any): Held {
    let h: Held | undefined = d._held;
    if (h === undefined) { d._held = h = new Held(); this.gone.register(d, h, h); }
    return h;
  }

  private forget(h: Held) {
    if (h.was) this.stats.kept -= h.was.byteLength;
    h.now = h.was = null; h.view = null;
  }

  private keep(h: Held, v: Pixels) {
    this.forget(h);
    if (this.stats.kept + v.byteLength > BUDGET) return false;
    h.view = v; h.now = words(v); h.was = h.now.slice();
    this.stats.kept += h.was.byteLength;
    return true;
  }

  private write(gpu: Any, x: number, y: number, data: Pixels, offset: number, stride: number, rows: number, w: number, h: number, bytes: number) {
    dst.texture = gpu; dst.origin.x = x; dst.origin.y = y;
    lay.offset = offset; lay.bytesPerRow = stride; lay.rowsPerImage = rows;
    ext.width = w; ext.height = h;
    this.queue.writeTexture(dst, data, lay, ext);
    dst.texture = null;
    this.stats.sent += bytes; this.stats.writes++;
  }

  private whole(t: Any, o: Any, h: Held | null) {
    if (h?.was) this.forget(h);
    this.stock.call(this.utils, t, o);
  }

  private update(be: Any, t: Any, o: Any) {
    const d = be.get(t), desc = d.textureDescriptorGPU;
    let m = marks.get(t);
    if (m !== undefined && m.at === d.version && m.base === d.version) m = undefined;
    const valid = m !== undefined && m.base === d.version && m.at === t.version;
    const L = valid ? m!.list : null, compare = valid && m!.compare;
    const settle = () => { if (m !== undefined) { m.list.length = 0; m.base = m.at = t.version; m.compare = false; } };
    try {
      const img = o?.image, v = img?.data;
      if (!L || !this.enabled || d.version === undefined || d._held?.foreign || !desc || !d.texture || desc.dimension !== '2d' || t.isDataTexture !== true || t.isArrayTexture === true ||
        t.isCompressedTexture || t.isRenderTargetTexture || t.isData3DTexture || t.flipY || t.mipmaps.length !== 0 || !typed(v) || img.width !== desc.size.width || img.height !== desc.size.height) { this.whole(t, o, d._held ?? null); return; }
      const W: number = desc.size.width, H: number = desc.size.height, bpp: number = this.utils._getBytesPerTexel(desc.format), stride = W * bpp, size = stride * H, h = this.held(d);
      if (!(bpp > 0) || v.byteLength < size || (h.view !== null && h.view !== v)) { this.whole(t, o, h); return; }
      const comparable = ((stride | v.byteOffset) & 3) === 0 && size <= MOST;
      this.stats.asked += size;
      if (compare && comparable && !h.was) {
        this.stats.sent += size; this.stats.writes++;
        this.whole(t, o, h); this.keep(h, v);
        return;
      }
      this.rects(d.texture, v, L, W, H, bpp, h, compare);
      d.version = t.version;
    } finally { settle(); }
  }

  private scan(gpu: Any, v: Pixels, h: Held, from: number, to: number, per: number, W: number, stride: number) {
    const p = h.now!, q = h.was!, gap = Math.max(1, Math.floor(GAP / stride));
    bands.length = 0;
    for (let y = from; y < to; y++) {
      const a = y * per, e = a + per, i = differs(p, q, a, e);
      if (i === e) continue;
      if (e - i > 256) q.set(p.subarray(i, e), i); else for (let k = i; k < e; k++) q[k] = p[k];
      const n = bands.length;
      if (n && y - bands[n - 1] <= gap) bands[n - 1] = y + 1;
      else bands.push(y, y + 1);
    }
    if (bands.length > 16) { bands[1] = bands[bands.length - 1]; bands.length = 2; }
    for (let i = 0; i < bands.length; i += 2) {
      const y = bands[i], n = bands[i + 1] - y;
      this.write(gpu, 0, y, v, y * stride, stride, n, W, n, n * stride);
    }
  }

  private rects(gpu: Any, v: Pixels, L: number[], W: number, H: number, bpp: number, h: Held, compare: boolean) {
    const stride = W * bpp, R = L.length === 4 ? L : join(L, Math.max(1, Math.floor(GAP / stride)));
    for (let i = 0; i < R.length; i += 4) {
      const x = Math.max(0, Math.floor(R[i])), y = Math.max(0, Math.floor(R[i + 1])), w = Math.min(W, Math.ceil(R[i + 2])) - x, n = Math.min(H, Math.ceil(R[i + 3])) - y;
      if (w <= 0 || n <= 0) continue;
      if (h.was) {
        const per = stride >> 2;
        if (compare) { this.scan(gpu, v, h, y, y + n, per, W, stride); continue; }
        h.was.set(h.now!.subarray(y * per, (y + n) * per), y * per);
        this.write(gpu, 0, y, v, y * stride, stride, n, W, n, n * stride);
        continue;
      }
      this.write(gpu, x, y, v, y * stride + x * bpp, stride, n, w, n, n * w * bpp);
    }
  }
}

function join(L: number[], gap: number): number[] {
  const order: number[] = [];
  for (let i = 0; i < L.length; i += 4) order.push(i);
  order.sort((a, b) => L[a + 1] - L[b + 1] || L[a] - L[b]);
  const all = order.length > CROWD, out: number[] = [];
  for (const i of order) {
    const n = out.length, x0 = L[i], y0 = L[i + 1], x1 = L[i + 2], y1 = L[i + 3];
    if (n && (all || y0 <= out[n - 1] + gap)) {
      if (x0 < out[n - 4]) out[n - 4] = x0;
      if (x1 > out[n - 2]) out[n - 2] = x1;
      if (y1 > out[n - 1]) out[n - 1] = y1;
    } else out.push(x0, y0, x1, y1);
  }
  return out;
}
