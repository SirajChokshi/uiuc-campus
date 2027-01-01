// Texture arrays. A logical slot (class, layer) maps through a table to a physical (array, layer),
// so one class can span several arrays and mix plain and block-compressed formats.
import { CLASSES } from './format.js';
import { room2 } from './room2.js';
import { edgeOf } from './preset-mem.js';

const FMT = {
  'rgba8unorm': [1, 4], 'bgra8unorm': [1, 4], 'r8unorm': [1, 1], 'rg8unorm': [1, 2],
  'bc1-rgba-unorm': [4, 8], 'bc2-rgba-unorm': [4, 16], 'bc3-rgba-unorm': [4, 16], 'bc4-r-unorm': [4, 8], 'bc4-r-snorm': [4, 8],
  'bc5-rg-unorm': [4, 16], 'bc5-rg-snorm': [4, 16], 'bc7-rgba-unorm': [4, 16],
};
const ALIAS = { bc1: 'bc1-rgba-unorm', bc3: 'bc3-rgba-unorm', bc4: 'bc4-r-unorm', bc5: 'bc5-rg-unorm', bc7: 'bc7-rgba-unorm', rgba8: 'rgba8unorm', rgba: 'rgba8unorm' };
const norm = (f) => { f = String(f ?? 'rgba8unorm').toLowerCase(); return ALIAS[f] ?? f.replace(/-srgb$/, ''); };
const mipsOf = (e) => Math.log2(e) + 1;
const levelBytes = (f, e) => { const [b, n] = FMT[f], k = Math.ceil(e / b); return k * k * n; };
export const chainBytes = (f, e) => { let s = 0; for (let m = e; m >= 1; m >>= 1) s += levelBytes(f, m); return s; };

/** Layers one array may hold: well under 1 GiB. Software GPUs keep an unpacked copy of compressed arrays too. */
export function arrayCap(edge, f, maxLayers, soft) {
  const per = chainBytes(f, edge) + (soft && FMT[f][0] > 1 ? chainBytes('rgba8unorm', edge) : 0);
  return Math.max(1, Math.min(maxLayers, Math.floor((soft ? 900e6 : 960e6) / per)));
}

const MIP_WGSL = /* wgsl */`
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var smp: sampler;
struct O { @builtin(position) p: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> O {
  let q = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return O(vec4f(q * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0), 0.0, 1.0), q);
}
@fragment fn fs(o: O) -> @location(0) vec4f { return textureSampleLevel(src, smp, o.uv, 0.0); }
fn lin(c: vec3f) -> vec3f { return select(pow((c + 0.055) / 1.055, vec3f(2.4)), c / 12.92, c <= vec3f(0.04045)); }
fn enc(c: vec3f) -> vec3f { return select(1.055 * pow(c, vec3f(1.0 / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308)); }
@fragment fn fsColor(o: O) -> @location(0) vec4f {
  let b = vec2i(o.p.xy) * 2;
  var acc = vec3f(0.0); var a = 0.0; var w = 0.0; var plain = vec3f(0.0);
  for (var i = 0; i < 4; i++) {
    let t = textureLoad(src, b + vec2i(i & 1, i >> 1), 0);
    let c = lin(t.rgb);
    acc += c * t.a; plain += c; a += t.a; w += 1.0;
  }
  let c = select(plain / w, acc / max(a, 1e-5), a > 1e-4);
  return vec4f(enc(c), a / w);
}
`;

export class Textures {
  /**
   * write(i, row) stores one 16-byte row per logical slot. expect[c]: textures of class c likely resident;
   * total[c]: textures of class c in the world (unknown when absent).
   */
  constructor(device, { slots, perClass, budget, maxLayers, write, hint, expect = [], total = null, soft = false, mixed = false, share = null, reserve = 0, half = false }) {
    this.share = share; this.reserve = reserve;
    this.soft = soft;
    this.d = device; this.n = slots; this.perClass = perClass; this.budget = budget; this.write = write;
    this.maxLayers = Math.min(maxLayers ?? 2048, device.limits.maxTextureArrayLayers);
    this.bc = device.features.has('texture-compression-bc');
    this.arrays = new Array(slots).fill(null);
    this.cls = CLASSES.map((full, i) => { const edge = edgeOf(full, half); return { i, edge, home: edge, cut: edge < full, expect: expect[i] ?? 0, used: !total || total[i] > 0, free: [], next: 0, live: 0, map: [], hint: hint && this.bc ? hint : 'rgba8unorm', pending: 0 }; });
    this.main = hint && this.bc ? hint : 'rgba8unorm';
    // With fewer bindings than classes in use, the cheapest class moves into the next larger one.
    const homes = () => [...new Set(this.cls.filter((c) => c.used).map((c) => c.home))].sort((a, b) => a - b);
    while (homes().length > slots) {
      const H = homes(), cost = (e) => this.cls.filter((c) => c.home === e).reduce((s, c) => s + Math.max(1, c.expect), 0) * e * e;
      let k = 0; for (let i = 1; i < H.length - 1; i++) if (cost(H[i]) < cost(H[k])) k = i;
      for (const c of this.cls) if (c.home === H[k]) c.home = H[k + 1];
    }
    this.mixed = mixed && this.bc;
    this.need = new Map();
    for (const c of this.cls) if (c.used) this.need.set(c.home, (this.need.get(c.home) ?? 0) + c.expect);
    this.extra = 0;
    for (const [e, k] of this.need) { const n = Math.max(1, Math.ceil(k / this.capOf(e, this.main))); this.need.set(e, n); this.extra += n - 1; }
    this.bytes = 0; this.usedBytes = 0; this.version = 0; this.failed = 0; this.enc = null;
    this.dummy = device.createTexture({ size: [1, 1, 1], format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    device.queue.writeTexture({ texture: this.dummy }, new Uint8Array([255, 255, 255, 255]), { bytesPerRow: 4 }, [1, 1, 1]);
    this.dummyView = this.dummy.createView({ dimension: '2d-array' });
    if (share) { for (const k of ['dummy', 'dummyView', 'mipLayout', 'mipPipe', 'mipColor', 'smp', 'scratch', 'chains']) this[k] = share[k]; this.later = []; this.row = new Uint32Array(4); return; }
    const mod = device.createShaderModule({ code: MIP_WGSL });
    this.mipLayout = device.createBindGroupLayout({ entries: [
      { binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: {} },
      { binding: 1, visibility: GPUShaderStage.FRAGMENT, sampler: {} },
    ] });
    const layout = device.createPipelineLayout({ bindGroupLayouts: [this.mipLayout] });
    const pipe = (fs) => device.createRenderPipeline({ layout, vertex: { module: mod }, fragment: { module: mod, entryPoint: fs, targets: [{ format: 'rgba8unorm' }] } });
    this.mipPipe = pipe('fs'); this.mipColor = pipe('fsColor');
    this.smp = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    this.scratch = new Map(); this.chains = []; this.later = [];
    this.row = new Uint32Array(4);
    room2(this, Textures);
  }

  view(i) { return this.arrays[i]?.view ?? this.dummyView; }
  capOf(edge, f) { return arrayCap(edge, f, this.maxLayers, this.soft); }
  freeSlot(c, f = this.main) {
    let free = 0, at = -1;
    for (let i = 0; i < this.n; i++) if (!this.arrays[i]) { free++; if (at < 0) at = i; }
    if (this.banked) return at < 0 || (free <= this.reserve && !this.force) ? -1 : at;
    if (at < 0) {
      // Reclaim an array nobody uses.
      const idle = this.arrays.find((a) => a && a.live === 0 && a.edge !== c.home);
      if (!idle) return -1;
      this.release(idle); return idle.id;
    }
    // Keep arrays for the main format of every size in use, as many as its expected textures need.
    let owed = 0;
    for (const [e, need] of this.need) {
      if (e === c.home && f === this.main) continue;
      let have = 0; for (const a of this.arrays) if (a && a.edge === e && (a.f === this.main || !this.mixed)) have++;
      owed += Math.max(0, need - have);
    }
    if (free <= owed && !(f === this.main && !this.arrays.some((a) => a && a.edge === c.home && a.f === f))) return -1;
    return at;
  }
  room(c, f, up = false) {
    let r = 0;
    for (const a of this.arrays) if (a && (f === null || a.f === f) && (a.edge === c.home || (up && this.spills(c, a)))) r += a.cap - a.live;
    return r;
  }

  /** A full or crowded class may borrow layers of the next larger size. */
  spills(c, a) { return a.edge === c.home * 2; }

  /** Whether a texture of this class and format would find room. */
  fits(ci, format) {
    const c = this.cls[ci];
    if (!c) return false;
    if (!format && this.mixed && !this.arrays.some(Boolean)) { this.main = 'rgba8unorm'; this.mixed = false; for (const o of this.cls) o.hint = this.main; }
    const f = format ? norm(format) : c.hint;
    if (!FMT[f]) return false;
    if (this.usedBytes + chainBytes(f, c.home) > this.budget) return false;
    if (this.room(c, f) > c.pending || this.freeSlot(c, f) >= 0) return true;
    if (this.banked && !this.force) return false;
    // A larger array, or one of another format, may still take it.
    return this.room(c, format ? f : null, true) > c.pending;
  }

  slot(ci, format) {
    const c = this.cls[ci];
    if (!c || (!c.free.length && c.next >= this.perClass) || !this.fits(ci, format)) return -1;
    return this.take(ci, c.free.length ? c.free.pop() : c.next++);
  }
  take(ci, l) {
    const c = this.cls[ci];
    c.map[l] = { a: -1, l: 0 };
    c.live++; c.pending++;
    this.setRow(c, l, 0xffffffff, 0, 0);
    return l;
  }

  /** Copies a stored texture of another pool into the same slot of this one. */
  mirror(from, ci, l) {
    from.flush();
    const o = from.cls[ci].map[l];
    if (!o || o.a < 0) return false;
    const src = from.arrays[o.a], c = this.cls[ci];
    this.take(ci, l);
    this.force = true;
    const p = this.place(c, src.f);
    this.force = false;
    if (!p) { this.drop(ci, l); return false; }
    const s = c.map[l]; s.a = p.a.id; s.l = p.l; c.pending--;
    const a = p.a, b = FMT[src.f][0], e = this.encoder(), d0 = Math.log2(src.edge / c.edge), d1 = Math.log2(a.edge / c.edge);
    for (let m = o.lo; m <= o.hi; m++) {
      const w = Math.ceil(Math.max(1, c.edge >> m) / b) * b;
      e.copyTextureToTexture({ texture: src.tex, mipLevel: m + d0, origin: [0, 0, o.l] }, { texture: a.tex, mipLevel: m + d1, origin: [0, 0, s.l] }, [w, w]);
    }
    this.submit();
    this.mark(c, l, s, o.lo, o.hi);
    return true;
  }
  mark(c, l, s, lo, hi) {
    const a = this.arrays[s.a], sh = Math.log2(a.edge / c.edge);
    s.lo = lo; s.hi = hi;
    this.setRow(c, l, (s.a | (s.l << 8)) >>> 0, lo + sh, hi < mipsOf(c.edge) - 1 || lo + sh > 0 ? hi + sh : 255, a.edge);
  }

  setRow(c, l, x, lo, hi, edge = c.edge) {
    const r = this.row; r[0] = x; r[1] = lo | (hi << 8); r[2] = edge; r[3] = 0;
    this.write(c.i * this.perClass + l, r);
  }

  make(edge, f, n) {
    const usage = GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC;
    return this.d.createTexture({ label: `tex${edge}-${f}`, size: [edge, edge, n], format: f, mipLevelCount: mipsOf(edge), usage });
  }

  place(c, f) {
    let a = this.arrays.find((x) => x && x.edge === c.home && x.f === f && x.live < x.cap);
    if (!a) {
      const at = this.freeSlot(c, f);
      if (at >= 0) {
        const edge = c.home, per = chainBytes(f, edge), cap = this.capOf(edge, f);
        const held = this.arrays.reduce((s, x) => s + (x && x.edge === edge && x.f === f ? x.cap : 0), 0);
        const want = f !== this.main ? 0 : this.cls.reduce((s, o) => s + (o.home === edge ? o.expect : 0), 0) - held;
        const n = Math.min(cap, Math.max(want, Math.max(2, Math.min(16, Math.floor(24e6 / per)))));
        a = { id: at, edge, f, cap, n, per, live: 0, next: 0, free: [], tex: this.make(edge, f, n) };
        a.view = a.tex.createView({ dimension: '2d-array' });
        this.arrays[at] = a; this.bytes += per * n; this.version++;
      } else if (!this.banked || this.force) {
        a = this.arrays.find((x) => x && this.spills(c, x) && x.f === f && x.live < x.cap);
      }
      if (!a) return null;
    }
    let l;
    if (a.free.length) l = a.free.pop();
    else {
      if (a.next === a.n) this.grow(a);
      l = a.next++;
    }
    a.live++; this.usedBytes += a.per;
    return { a, l };
  }

  grow(a) {
    this.submit();
    // Half again while small, then steps of about 64 MB.
    const step = Math.max(1, Math.min(Math.ceil(a.n / 2), Math.max(Math.ceil(a.n / 8), Math.floor(64e6 / a.per))));
    const n = Math.min(a.cap, a.n + step);
    const t = this.make(a.edge, a.f, n), e = this.d.createCommandEncoder(), b = FMT[a.f][0];
    for (let m = 0; m < mipsOf(a.edge); m++) {
      const s = Math.ceil(Math.max(1, a.edge >> m) / b) * b;
      e.copyTextureToTexture({ texture: a.tex, mipLevel: m }, { texture: t, mipLevel: m }, [s, s, a.n]);
    }
    this.d.queue.submit([e.finish()]);
    a.tex.destroy(); a.tex = t; a.view = t.createView({ dimension: '2d-array' });
    this.bytes += a.per * (n - a.n); a.n = n; this.version++;
  }

  release(a) { this.submit(); a.tex.destroy(); this.bytes -= a.per * a.n; this.arrays[a.id] = null; this.version++; }

  unplace(s) {
    if (s.a < 0) return;
    const a = this.arrays[s.a];
    a.free.push(s.l); a.live--; this.usedBytes -= a.per; s.a = -1;
    if (a.live === 0 && this.arrays.some((x) => x && x !== a && x.edge === a.edge && x.f === a.f)) this.release(a);
  }

  drop(ci, l) {
    const c = this.cls[ci], s = c?.map[l];
    if (!s) return;
    s.dead = true;
    if (s.a < 0) c.pending--; else this.unplace(s);
    c.map[l] = null; c.free.push(l); c.live--;
    this.setRow(c, l, 0xffffffff, 0, 0);
  }

  /** Returns true when the texels were stored. Takes ownership of a bitmap and closes it. */
  upload(ci, l, data) {
    const c = this.cls[ci], s = c?.map[l];
    if (s && data?.bitmap && !data.kind) {
      // The kind is unknown until a material refers to the slot, which the loader does right after.
      if (s.a < 0) {
        const p = this.place(c, 'rgba8unorm');
        if (!p) { this.failed++; data.bitmap.close?.(); return false; }
        s.a = p.a.id; s.l = p.l; c.pending--; c.hint = 'rgba8unorm';
      }
      if (this.arrays[s.a].f === 'rgba8unorm') {
        this.later.push({ c, l, s, data });
        if ((this.held = (this.held ?? 0) + c.edge * c.edge * 4) > 64e6) this.flush();
        return true;
      }
    }
    const ok = this.store(ci, l, data);
    data?.bitmap?.close?.();
    return ok;
  }
  /** Called with each texture reference a material holds. */
  use(ref, k) {
    const s = this.cls[ref >>> 16]?.map[ref & 0xffff];
    if (s) s.kind = k === 0 || k === 3 ? 'color' : 'data';
  }
  store(ci, l, data) {
    const c = this.cls[ci], s = c?.map[l];
    if (!s || !data) return false;
    const bmp = data.bitmap ?? (typeof ImageBitmap !== 'undefined' && data instanceof ImageBitmap ? data : null);
    const f = bmp ? 'rgba8unorm' : norm(data.format);
    if (!FMT[f] || (f.startsWith('bc') && !this.bc) || (!bmp && !data.mips?.length)) { this.failed++; return false; }
    let lo = 0;
    if (!bmp && c.cut && data.mips.length > 1 && data.mips[0].byteLength === levelBytes(f, c.edge * 2)) data = { ...data, mips: data.mips.slice(1) };
    if (!bmp) {
      // A chain that starts below the class edge goes in at the matching mip.
      const len = data.mips[0].byteLength, want = data.w ?? data.width ?? data.size;
      lo = -1;
      for (let m = 0, e = c.edge; e >= 4; m++, e >>= 1) if (want ? e === want : levelBytes(f, e) === len) { lo = m; break; }
      if (lo < 0 || levelBytes(f, c.edge >> lo) > len) { this.failed++; return false; }
    }
    if (s.a >= 0 && this.arrays[s.a].f !== f) { this.unplace(s); c.pending++; }
    if (s.a < 0) {
      const p = this.place(c, f);
      if (!p) { this.failed++; this.setRow(c, l, 0xffffffff, 0, 0); return false; }
      s.a = p.a.id; s.l = p.l; c.pending--;
    }
    c.hint = f;
    const a = this.arrays[s.a], total = mipsOf(c.edge), sh = Math.log2(a.edge / c.edge);
    let hi = total - 1;
    if (bmp) {
      const color = (data.kind ?? s.kind ?? 'color') === 'color';
      const ch = this.chain(c);
      this.submit();
      if (bmp.width === c.edge && bmp.height === c.edge) {
        this.d.queue.copyExternalImageToTexture({ source: bmp }, { texture: ch.tex, premultipliedAlpha: false }, [c.edge, c.edge]);
      } else {
        const key = `${bmp.width}x${bmp.height}`;
        let t = this.scratch.get(key);
        if (!t) {
          if (this.scratch.size > 6) { for (const o of this.scratch.values()) o.tex.destroy(); this.scratch.clear(); }
          const tex = this.d.createTexture({ size: [bmp.width, bmp.height], format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT });
          t = { tex, g: this.group(tex.createView()) }; this.scratch.set(key, t);
        }
        this.d.queue.copyExternalImageToTexture({ source: bmp }, { texture: t.tex, premultipliedAlpha: false }, [bmp.width, bmp.height]);
        this.blit(this.encoder(), t.g, ch.lv[0].v, this.mipPipe);
      }
      this.mips(c, a, s.l, 0, 1, color);
      this.submit();
    } else {
      const [b, n] = FMT[f];
      let m = lo;
      for (let i = 0; i < data.mips.length && m < total; i++, m++) {
        const e = Math.max(1, c.edge >> m), k = Math.ceil(e / b), src = data.mips[i];
        if (src.byteLength < k * k * n) break;
        this.d.queue.writeTexture({ texture: a.tex, mipLevel: m + sh, origin: [0, 0, s.l] }, src, { bytesPerRow: k * n, rowsPerImage: k }, [k * b, k * b, 1]);
      }
      hi = m - 1;
      if (f === 'rgba8unorm' && hi < total - 1) {
        const e = c.edge >> hi;
        this.encoder().copyTextureToTexture({ texture: a.tex, mipLevel: hi + sh, origin: [0, 0, s.l] }, { texture: this.chain(c).tex, mipLevel: hi }, [e, e]);
        this.mips(c, a, s.l, hi + 1, hi + 1, (data.kind ?? s.kind ?? 'color') === 'color'); hi = total - 1; this.submit();
      }
    }
    this.mark(c, l, s, lo, hi);
    return true;
  }

  group(v) { return this.d.createBindGroup({ layout: this.mipLayout, entries: [{ binding: 0, resource: v }, { binding: 1, resource: this.smp }] }); }
  chain(c) {
    let ch = this.chains[c.i];
    if (ch) return ch;
    const n = mipsOf(c.edge);
    const tex = this.d.createTexture({ label: 'mips', size: [c.edge, c.edge], format: 'rgba8unorm', mipLevelCount: n, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC | GPUTextureUsage.RENDER_ATTACHMENT });
    const lv = [];
    for (let m = 0; m < n; m++) { const v = tex.createView({ baseMipLevel: m, mipLevelCount: 1 }); lv.push({ v, g: this.group(v) }); }
    return (this.chains[c.i] = { tex, lv });
  }
  encoder() { return (this.enc ??= this.d.createCommandEncoder()); }
  blit(e, g, v, pipe) {
    const p = e.beginRenderPass({ colorAttachments: [{ view: v, loadOp: 'clear', storeOp: 'store' }] });
    p.setPipeline(pipe); p.setBindGroup(0, g); p.draw(3); p.end();
  }
  mips(c, a, l, copyFrom, from, color) {
    const e = this.encoder(), ch = this.chain(c), pipe = color ? this.mipColor : this.mipPipe, n = ch.lv.length, sh = Math.log2(a.edge / c.edge);
    for (let m = from; m < n; m++) this.blit(e, ch.lv[m - 1].g, ch.lv[m].v, pipe);
    for (let m = copyFrom; m < n; m++) {
      const s = c.edge >> m;
      e.copyTextureToTexture({ texture: ch.tex, mipLevel: m }, { texture: a.tex, mipLevel: m + sh, origin: [0, 0, l] }, [s, s]);
    }
  }
  submit() {
    if (this.enc) { this.d.queue.submit([this.enc.finish()]); this.enc = null; }
  }
  flush() {
    if (this.later.length) {
      const L = this.later; this.later = []; this.held = 0;
      for (const { c, l, s, data } of L) { if (!s.dead) this.store(c.i, l, data); data.bitmap.close?.(); }
    }
    this.submit();
  }
}
