import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Any } from './api.ts';
import type { GlTextures, N } from './gl-api.ts';

const T: N = TSL;
export const CLASSES = [256, 512, 1024, 2048];
const SPAN = 4096;
const RAW = 1 << 20;
export const MOST_ARRAYS = 4;
const chain = (e: number) => Math.round((e * e * 4 * 4) / 3);
const levelBytes = (e: number) => Math.max(1, e >> 2) ** 2 * 16;
const blocks = (e: number) => { let n = 0; for (; e >= 1; e >>= 1) n += levelBytes(e); return n; };

export type Codec = 'bc7' | 'bc3' | 'etc2' | 'rgba';
export type Encoder = (d: Uint8Array, e: number, srgb: boolean) => Uint8Array;
const FORMATS: Record<string, [number, number]> = { bc7: [0x8e8c, 0x8e8d], bc3: [0x83f3, 0x8c4f], etc2: [0x9278, 0x9279] };

export function codecFor(gl: WebGL2RenderingContext, want?: string | null): Codec {
  const has: Record<string, () => boolean> = {
    bc7: () => !!gl.getExtension('EXT_texture_compression_bptc'),
    bc3: () => !!gl.getExtension('WEBGL_compressed_texture_s3tc') && !!gl.getExtension('WEBGL_compressed_texture_s3tc_srgb'),
    etc2: () => !!gl.getExtension('WEBGL_compressed_texture_etc'),
  };
  if (want === 'rgba') return 'rgba';
  for (const k of want && has[want] ? [want] : ['bc7', 'bc3', 'etc2']) if (has[k]()) return k as Codec;
  return 'rgba';
}

function enlarge(edge: number, mips: Uint8Array[], to: number): Uint8Array[] {
  const src = new Uint32Array(mips[0].buffer, mips[0].byteOffset, edge * edge), out: Uint8Array[] = [];
  for (let e = to; e > edge; e >>= 1) {
    const k = e / edge, d = new Uint32Array(e * e);
    for (let y = 0; y < e; y++) {
      const row = Math.floor(y / k) * edge, o = y * e;
      if (y % k) d.copyWithin(o, o - e, o); else for (let x = 0; x < e; x++) d[o + x] = src[row + Math.floor(x / k)];
    }
    out.push(new Uint8Array(d.buffer));
  }
  return out.concat(mips);
}

interface Arr { texture: THREE.Texture; size: number; edge: number; layers: number; srgb: boolean; free: number[]; next: number; gpu: WebGLTexture | null; held: number }
interface Held { a: number; l: number; raw?: boolean }

export class Textures implements GlTextures {
  arrays: Arr[] = [];
  private r: Any; private gl: WebGL2RenderingContext;
  private slots: (Held | null)[][] = CLASSES.map(() => []);
  private spare: number[][] = CLASSES.map(() => []);
  used = 0; count = 0; bytes = 0; refused = 0;
  steps = false;

  codec: Codec;
  private mixed: boolean;
  private encode: Encoder | null;

  constructor(renderer: Any, plan: [number, number, boolean][], aniso: number, own = 0, codec: Codec = 'rgba', encode: Encoder | null = null) {
    this.r = renderer; this.gl = renderer.backend.gl; this.codec = codec; this.encode = encode;
    this.mixed = !!(plan as Plan).mixed;
    const most = Math.min(SPAN, this.gl.getParameter(this.gl.MAX_ARRAY_TEXTURE_LAYERS));
    for (const [i, [edge, n, srgb]] of plan.entries()) {
      const held = plan.findIndex((q) => q[2] === srgb && q[0] === 256) === i ? own : 0;
      const layers = Math.max(2, Math.min(most, Math.ceil(n) + held));
      const t = this.make(edge, layers, srgb, aniso);
      t.name = `gl.tex${this.arrays.length}`;
      const size = codec === 'rgba' ? chain(edge) : blocks(edge);
      this.arrays.push({ texture: t, size, edge, layers, srgb, free: [], next: 0, held, gpu: renderer.backend.get(t).textureGPU ?? null });
      this.bytes += size * layers;
    }
  }

  private make(edge: number, layers: number, srgb: boolean, aniso: number): THREE.Texture {
    const gl = this.gl, gpu = gl.createTexture(), S = this.r.backend.state;
    S.bindTexture(gl.TEXTURE_2D_ARRAY, gpu);
    const f = this.codec === 'rgba' ? (srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8) : FORMATS[this.codec][srgb ? 1 : 0];
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, Math.log2(edge) + 1, f, edge, edge, layers);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT);
    const X = aniso > 1 && gl.getExtension('EXT_texture_filter_anisotropic');
    if (X) gl.texParameterf(gl.TEXTURE_2D_ARRAY, X.TEXTURE_MAX_ANISOTROPY_EXT, aniso);
    const t: Any = new THREE.ExternalTexture(gpu as Any);
    t.isDataArrayTexture = true; t.image = { width: edge, height: edge, depth: layers };
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso;
    this.r.initTexture(t);
    return t;
  }

  private all(A: Arr) { return A.free.length + A.layers - A.next; }
  private room(A: Arr) { return Math.max(0, this.all(A) - A.held); }

  private pick(edge: number, srgb: boolean, own = false): number {
    let best = -1, score = Infinity;
    if (this.mixed) srgb = true;
    this.arrays.forEach((A, i) => {
      if (A.srgb !== srgb || !(own ? this.all(A) : this.room(A))) return;
      const s = A.edge <= edge ? edge / A.edge : 100 + A.edge / edge;
      if (s < score) { score = s; best = i; }
    });
    return best;
  }

  private take(a: number, raw = false): Held { const A = this.arrays[a]; this.used += A.size; this.count++; return { a, l: A.free.length ? A.free.pop()! : A.next++, raw }; }
  private name(h: Held) { return h.a * SPAN + h.l + (h.raw ? RAW : 0); }
  private give(h: Held) { const A = this.arrays[h.a]; A.free.push(h.l); this.used -= A.size; this.count--; }

  private write(h: Held, edge: number, mips: Uint8Array[]) {
    const A = this.arrays[h.a], gl = this.gl, be = this.r.backend;
    let skip = 0;
    while (edge >> skip > A.edge) skip++;
    if (!A.gpu || edge & (edge - 1)) return false;
    const packed = this.codec !== 'rgba';
    if (edge < A.edge) {
      if (packed) return false;
      mips = enlarge(edge, mips, A.edge); edge = A.edge;
    }
    be.state.bindTexture(gl.TEXTURE_2D_ARRAY, A.gpu);
    be.state.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    be.state.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    be.state.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    be.state.pixelStorei(gl.UNPACK_ROW_LENGTH, 0); be.state.pixelStorei(gl.UNPACK_IMAGE_HEIGHT, 0);
    be.state.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0); be.state.pixelStorei(gl.UNPACK_SKIP_ROWS, 0); be.state.pixelStorei(gl.UNPACK_SKIP_IMAGES, 0);
    for (let l = 0, e = A.edge; e >= 1; l++, e >>= 1) {
      const m = mips[skip + l];
      if (!m) break;
      if (packed) gl.compressedTexSubImage3D(gl.TEXTURE_2D_ARRAY, l, 0, 0, h.l, e, e, 1, FORMATS[this.codec][A.srgb ? 1 : 0], m);
      else gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, l, 0, 0, h.l, e, e, 1, gl.RGBA, gl.UNSIGNED_BYTE, m);
    }
    return true;
  }

   
  private cost(A: Arr) { return (this.codec === 'rgba' ? chain : blocks)(Math.max(256, A.edge)); }
  get planned() { return this.arrays.reduce((s, A) => s + this.cost(A) * (A.layers - A.held), 0) * 0.95; }

  pool(budget: number) {
    this.steps = true;
    if (this.codec !== 'rgba') return null;
    return {
      chunk: 1,
      lower: (from: number, s: number, to: number) => this.lower(from, s, to),
      usage: () => {
        let all = 0, used = 0, held = 0;
        for (const A of this.arrays) { held += this.cost(A) * (A.layers - this.all(A)); if (A.edge <= 256) { all += A.layers - A.held; used += A.layers - A.held - this.room(A); } }
        if (!all || used < all * 0.5) return [held, held];
        return [held, Math.max(held, (budget * used) / all / 1.2)];
      },
    };
  }

  private lower(from: number, s: number, to: number): number {
    const h = this.slots[from]?.[s];
    if (!h) return -1;
    const A = this.arrays[h.a], edge = CLASSES[to];
    const a = this.pick(edge, A.srgb), B = this.arrays[a];
    const t = this.spare[to].pop() ?? this.slots[to].length;
    if (!B || B.edge >= A.edge || B.edge > edge || !A.gpu || !B.gpu) { this.slots[to][t] = h; this.slots[from][s] = null; return t; }
    const g = this.take(a, h.raw), gl = this.gl, S = this.r.backend.state;
    const was = S.currentBoundFramebuffers[gl.READ_FRAMEBUFFER] ?? null;
    this.fb ??= gl.createFramebuffer();
    S.bindFramebuffer(gl.READ_FRAMEBUFFER, this.fb);
    S.bindTexture(gl.TEXTURE_2D_ARRAY, B.gpu);
    const skip = Math.round(Math.log2(A.edge / B.edge));
    for (let l = 0, e = B.edge; e >= 1; l++, e >>= 1) {
      gl.framebufferTextureLayer(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, A.gpu, l + skip, h.l);
      gl.copyTexSubImage3D(gl.TEXTURE_2D_ARRAY, l, 0, 0, g.l, 0, 0, e, e);
    }
    gl.framebufferTextureLayer(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, null, 0, 0);
    S.bindFramebuffer(gl.READ_FRAMEBUFFER, was);
    this.slots[to][t] = g;
    return t;
  }
  private fb: WebGLFramebuffer | null = null;

  slot(cls: number): number {
    if (this.steps && cls > 0 && !this.arrays.some((A) => A.edge >= CLASSES[cls] && this.room(A))) return -1;
    if (!this.arrays.some((A) => this.room(A))) { this.refused++; return -1; }
    const s = this.spare[cls].pop() ?? this.slots[cls].length;
    this.slots[cls][s] = null;
    return s;
  }
  upload(cls: number, s: number, d: { format?: string; mips?: Uint8Array[]; kind?: string; bitmap?: ImageBitmap }): boolean {
    if (!d.mips || !(this.codec === 'rgba' ? /^rgba8/ : /^bc/).test(d.format ?? 'rgba8')) { d.bitmap?.close(); return false; }
    const edge = CLASSES[cls], srgb = (d.kind ?? 'color') === 'color', a = this.pick(edge, srgb);
    if (a < 0) { this.refused++; return false; }
    const h = this.take(a, this.mixed && !srgb);
    if (!this.write(h, edge, d.mips)) { this.give(h); return false; }
    this.slots[cls][s] = h;
    return true;
  }
  drop(cls: number, s: number) {
    const h = this.slots[cls][s];
    if (h) this.give(h);
    this.slots[cls][s] = null; this.spare[cls].push(s);
  }
  ref(t: number): number {
    if (t === 0xffffffff) return -1;
    const h = this.slots[t >>> 16]?.[t & 0xffff];
    return h ? this.name(h) : -1;
  }

  edge(ref: number) { return ref < 0 ? 0 : this.arrays[Math.floor((ref % RAW) / SPAN)]?.edge ?? 0; }
  private owned = new Set<number>();
  add(edge: number, mips: Uint8Array[], srgb = true) {
    const a = this.pick(edge, srgb, true);
    if (a < 0) return -1;
    if (this.codec !== 'rgba') {
      const enc = this.encode, to = this.arrays[a].edge;
      if (!enc) return -1;
      if (edge < to) { mips = enlarge(edge, mips, to); edge = to; }
      const skip = Math.log2(edge / to);
      mips = mips.slice(skip).map((m, l) => enc(m, to >> l, srgb)); edge = to;
    }
    const h = this.take(a, this.mixed && !srgb);
    if (!this.write(h, edge, mips)) { this.give(h); return -1; }
    const ref = this.name(h);
    if (this.arrays[a].held > 0) { this.arrays[a].held--; this.owned.add(ref); }
    return ref;
  }
  remove(ref: number) {
    if (ref < 0) return;
    const a = Math.floor((ref % RAW) / SPAN);
    this.give({ a, l: ref % SPAN });
    if (this.owned.delete(ref)) this.arrays[a].held++;
  }

  sample(ref: N, uv: N, o: { dx?: N; dy?: N; clamp?: N; level?: N } = {}): N {
    const dx = o.dx ?? T.dFdx(uv), dy = o.dy ?? T.dFdy(uv);
    return T.Fn(() => {
      const r = T.floor(T.float(ref).add(0.5)).toVar(), out = T.vec4(1).toVar();
      const raw = this.mixed ? r.greaterThanEqual(RAW).toVar() : null;
      if (raw) T.If(raw, () => { r.subAssign(RAW); });
      const gx = T.vec2(dx).toVar(), gy = T.vec2(dy).toVar();
      const st = T.vec2(uv).toVar();
      this.arrays.forEach((A, i) => {
        const lo = i * SPAN;
        T.If(r.greaterThanEqual(lo).and(r.lessThan(lo + SPAN)), () => {
          const at = o.clamp ? T.select(o.clamp, T.clamp(st, 0.5 / A.edge, 1 - 0.5 / A.edge), st) : st;
          const n = T.texture(A.texture, at).depth(T.int(r.sub(lo)));
          out.assign(o.level !== undefined ? n.level(o.level) : n.grad(gx, gy));
        });
      });
      if (raw) T.If(raw, () => { out.assign(T.vec4(T.sRGBTransferOETF(out.rgb), out.a)); });
      return out;
    })();
  }

  dispose() { for (const A of this.arrays) { A.texture.dispose(); if (A.gpu) this.gl.deleteTexture(A.gpu); } this.arrays = []; if (this.fb) this.gl.deleteFramebuffer(this.fb); this.fb = null; }
}

export interface Wanted { edge: number; srgb: boolean; keep?: boolean }
type Plan = [number, number, boolean][] & { mixed?: boolean };

export function planArrays(counts: Wanted[], budget: number, top: number, most = 2048, packed = false): Plan {
  const free = spread(counts, budget, top, most, packed, 9);
  if (free.length <= MOST_ARRAYS) return free;
  const mixed = counts.some((c) => c.srgb) && counts.some((c) => !c.srgb);
  const plan: Plan = spread(mixed ? counts.map((c) => ({ ...c, srgb: true })) : counts, budget, top, most, packed, MOST_ARRAYS);
  plan.mixed = mixed;
  return plan;
}

function spread(counts: Wanted[], budget: number, top: number, most: number, packed: boolean, limit: number): [number, number, boolean][] {
  const cost = packed ? blocks : chain;
  const out: [number, number, boolean][] = [];
  const lit = counts.filter((c) => c.srgb).length;
  for (const srgb of [true, false]) {
    const all = counts.filter((c) => c.srgb === srgb);
    if (!all.length) continue;
    let share = budget * (all.length === counts.length ? 1 : Math.min(0.8, Math.max(0.2, (srgb ? lit : counts.length - lit) / counts.length)));
    const kept = all.filter((c) => c.keep && c.edge > top);
    const tiers = new Map<number, number>();
    if (kept.length) {
      let e = Math.min(2048, 2 ** Math.ceil(Math.log2(Math.max(...kept.map((c) => c.edge)))));
      while (e > 512 && Math.min(kept.length, 12) * cost(e) > share * 0.3) e /= 2;
      const n = Math.max(2, Math.min(kept.length, Math.floor((share * 0.3) / cost(e))));
      tiers.set(e, n); share -= n * cost(e);
    }
    const mine = all.filter((c) => !(c.keep && c.edge > top));
    const big = mine.filter((c) => c.edge > 256).length, huge = mine.filter((c) => c.edge > 512).length;
    const plan: [number, number, number][] = [];
    if (top >= 1024 && huge && srgb) plan.push([1024, huge, 0.2]);
    if (top >= 512 && big) plan.push([512, big, top >= 1024 ? 0.25 : 0.2]);
    const rest = share;
    for (const [e, n, k] of plan) { const c = Math.max(2, Math.min(n + 2, Math.floor((rest * k) / cost(e)))); tiers.set(e, (tiers.get(e) ?? 0) + c); share -= c * cost(e); }

    const need = Math.min(packed ? 1400 : 2 * most, all.length + 4);
    if (need * cost(256) <= share) tiers.set(256, Math.max(4, need));
    else {
      const small = Math.min(2 * most, Math.ceil((need - share / cost(256)) / 0.75), Math.floor((share * 0.5) / cost(128)));
      tiers.set(256, Math.max(4, Math.floor((share - small * cost(128)) / cost(256))));
      if (small >= 4) tiers.set(128, small);
    }
    const sizes = () => [...tiers.keys()].sort((a, b) => a - b), weight = (e: number) => tiers.get(e)! * cost(e);
    while (tiers.size > limit) {
      const S = sizes(), e = S.filter((x) => x !== 256).sort((a, b) => weight(a) - weight(b))[0];
      const to = S.filter((x) => x < e).pop() ?? S.find((x) => x > e)!;
      tiers.set(to, tiers.get(to)! + Math.max(1, Math.round(weight(e) / cost(to)))); tiers.delete(e);
    }
    for (const [e, n] of tiers) {
      if (limit <= MOST_ARRAYS) out.push([e, Math.min(most, n), srgb]);
      else for (let left = n; left > 0; left -= most) out.push([e, Math.min(most, left), srgb]);
    }
  }
  return out.length ? out : [[256, 2, true]];
}
