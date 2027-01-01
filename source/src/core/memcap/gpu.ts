

type Any = any;

export interface GpuCount {
  kind: 'webgpu' | 'three';
  bytes(): number;
  textures: number;
  buffers: number;
  dropped: number;
}

type Format = readonly [number, number, number];
const formats = new Map<string, Format>();

export function gpuFormat(f: string): Format {
  let k = formats.get(f);
  if (k) return k;
  let m: RegExpExecArray | null;
  if (f.startsWith('bc')) k = [/^bc[14]/.test(f) ? 8 : 16, 4, 4];
  else if (f.startsWith('etc2') || f.startsWith('eac')) k = [/rgba|rg11/.test(f) ? 16 : 8, 4, 4];
  else if ((m = /^astc-(\d+)x(\d+)/.exec(f))) k = [16, +m[1], +m[2]];
  else if (f.startsWith('depth32float-stencil')) k = [8, 1, 1];
  else if ((m = /^(depth|stencil|rgba|bgra|rg|r)(\d+)/.exec(f)) && !f.startsWith('depth24')) k = [((m[1].length > 4 ? 1 : m[1].length) * +m[2]) / 8, 1, 1];
  else k = [4, 1, 1];
  formats.set(f, k);
  return k;
}

function chain(k: Format, w: number, h: number, d: number, levels: number, volume: boolean) {
  let n = 0;
  for (let i = 0; i < levels; i++) {
    n += Math.ceil(w / k[1]) * Math.ceil(h / k[2]) * d * k[0];
    w = w > 1 ? w >> 1 : 1; h = h > 1 ? h >> 1 : 1;
    if (volume && d > 1) d >>= 1;
  }
  return n;
}

export function textureBytes(d: Any): number {
  const s = d.size;
  const list = s.width === undefined;
  const w = list ? s[0] : s.width, h = (list ? s[1] : s.height) ?? 1, l = (list ? s[2] : s.depthOrArrayLayers) ?? 1;
  return chain(gpuFormat(d.format ?? 'rgba8unorm'), w, h, l, d.mipLevelCount ?? 1, d.dimension === '3d') * (d.sampleCount ?? 1);
}

interface Rec { n: number; tex: boolean }

class Book implements GpuCount {
  kind: GpuCount['kind'];
  textures = 0;
  buffers = 0;
  dropped = 0;
  recs = new WeakMap<object, Rec>();
  private gone: FinalizationRegistry<Rec> | null = typeof FinalizationRegistry === 'function'
    ? new FinalizationRegistry<Rec>((r) => { this.dropped += r.n; this.add(r, -r.n); r.n = 0; }) : null;
  constructor(kind: GpuCount['kind']) { this.kind = kind; }
  bytes() { return this.textures + this.buffers; }
  private add(r: Rec, n: number) { if (r.tex) this.textures += n; else this.buffers += n; }
  set(o: object, n: number, tex: boolean) {
    if (!(n >= 0)) return;
    const r = this.recs.get(o);
    if (r) { this.add(r, n - r.n); r.n = n; return; }
    const made = { n, tex };
    this.recs.set(o, made); this.add(made, n);
    this.gone?.register(o, made, made);
  }
  free(o: object) {
    const r = this.recs.get(o);
    if (!r) return;
    this.add(r, -r.n); r.n = 0;
    this.recs.delete(o); this.gone?.unregister(o);
  }
}

export function wrap(o: Any, k: string, make: (was: Any) => Any) {
  const was = o?.[k];
  if (typeof was !== 'function') return;
  try { o[k] = make(was); } catch {   }
}

export function countWebGPU(G: Any = globalThis): GpuCount | null {
  const D = G.GPUDevice?.prototype, B = G.GPUBuffer?.prototype, T = G.GPUTexture?.prototype;
  if (!D || !B || !T) return null;
  const book = new Book('webgpu');
  wrap(D, 'createBuffer', (was) => function (this: Any, d: Any) {
    const b = was.call(this, d);
    try { book.set(b, +d.size, false); } catch {   }
    return b;
  });
  wrap(D, 'createTexture', (was) => function (this: Any, d: Any) {
    const t = was.call(this, d);
    try { book.set(t, textureBytes(d), true); } catch {   }
    return t;
  });
  const free = (was: Any) => function (this: Any) {
    const r = was.call(this);
    try { book.free(this); } catch {   }
    return r;
  };
  wrap(B, 'destroy', free); wrap(T, 'destroy', free);
  return book;
}

export function countThree(info: Any): GpuCount {
  const m = info?.memory ?? {};
  return {
    kind: 'three', dropped: 0,
    get textures() { return m.texturesSize ?? 0; },
    get buffers() { return Math.max(0, (m.total ?? 0) - (m.texturesSize ?? 0) - (m.programsSize ?? 0)); },
    bytes() { return this.textures + this.buffers; },
  };
}
