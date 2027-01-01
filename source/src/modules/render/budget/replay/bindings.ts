import * as THREE from 'three/webgpu';
import type { N } from '../../tsl.ts';


const F1 = 0, V2 = 1, V3 = 2, V4 = 3, RGB = 4, M3 = 5, M4 = 6;
const UNIFORM = 0x40, COPY_DST = 0x08;

function layout(u: N) {
  return u.isNumberUniform ? F1 : u.isVector2Uniform ? V2 : u.isVector3Uniform ? V3 : u.isVector4Uniform ? V4
    : u.isColorUniform ? RGB : u.isMatrix3Uniform ? M3 : u.isMatrix4Uniform ? M4 : -1;
}

class Field {
  lay: number; at: number; from: N; out: N; u: N;
  constructor(lay: number, u: N, out: N) { this.lay = lay; this.at = u.offset; this.from = u.nodeUniform.node; this.out = out; this.u = u; }
}

export class Shared {
  b: N;
  users = 0;
  batch = -1;
  owed = false;
  constructor(b: N) { this.b = b; }
}

export class Slot {
  gpu: N; sent: Uint32Array; now: Uint32Array; batch = -1; fresh = true;
  constructor(dev: N, src: Float32Array) {
    this.gpu = dev.createBuffer({ label: 'replay uniforms', size: src.byteLength, usage: UNIFORM | COPY_DST });
    this.now = new Uint32Array(src.buffer, src.byteOffset, src.length);
    this.sent = new Uint32Array(src.length);
  }
  differs() {
    if (this.fresh) return true;
    const a = this.now, b = this.sent;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return true;
    return false;
  }
}

export class Uniforms {
  b: N; of: Shared; a: number[]; words: Float32Array;
  nums: Field[] = []; rest: Field[] = [];
  lo = 0; hi = 0;
  slot: Slot | null = null;
  constructor(of: Shared) {
    const b = (this.b = of.b);
    this.of = of; this.a = b.values; this.words = b.buffer;
    for (const u of b.uniforms) {
      const lay = layout(u), f = new Field(lay, u, lay === RGB || lay >= M3 ? this.words : b._getBufferForType(u.getType()));
      (lay === F1 ? this.nums : this.rest).push(f);
    }
  }
  static fits(b: N) {
    return b.isNodeUniformsGroup === true && b.buffer instanceof Float32Array && b.uniforms.every((u: N) => u.nodeUniform?.node && layout(u) >= 0);
  }
  private mark(f: Field) {
    if (f.at < this.lo) this.lo = f.at;
    const end = f.at + f.u.itemSize;
    if (end > this.hi) this.hi = end;
  }
  sync() {
    const a = this.a, N = this.nums, R = this.rest;
    this.lo = Infinity; this.hi = 0;
    for (let i = 0; i < N.length; i++) {
      const f = N[i], v = f.from.value, o = f.at;
      if (a[o] !== v) { f.out[o] = a[o] = v; this.mark(f); }
    }
    for (let i = 0; i < R.length; i++) {
      const f = R[i], v = f.from.value, o = f.at, b = f.out;
      switch (f.lay) {
        case V2:
          if (a[o] !== v.x || a[o + 1] !== v.y) { b[o] = a[o] = v.x; b[o + 1] = a[o + 1] = v.y; this.mark(f); }
          break;
        case V3:
          if (a[o] !== v.x || a[o + 1] !== v.y || a[o + 2] !== v.z) { b[o] = a[o] = v.x; b[o + 1] = a[o + 1] = v.y; b[o + 2] = a[o + 2] = v.z; this.mark(f); }
          break;
        case V4:
          if (a[o] !== v.x || a[o + 1] !== v.y || a[o + 2] !== v.z || a[o + 3] !== v.w) {
            b[o] = a[o] = v.x; b[o + 1] = a[o + 1] = v.y; b[o + 2] = a[o + 2] = v.z; b[o + 3] = a[o + 3] = v.w; this.mark(f);
          }
          break;
        case RGB:
          if (a[o] !== v.r || a[o + 1] !== v.g || a[o + 2] !== v.b) { b[o] = a[o] = v.r; b[o + 1] = a[o + 1] = v.g; b[o + 2] = a[o + 2] = v.b; this.mark(f); }
          break;
        case M3: {
          const e = v.elements;
          let k = 0;
          for (; k < 9; k++) if (a[o + ((k / 3) | 0) * 4 + (k % 3)] !== e[k]) break;
          if (k < 9) { for (k = 0; k < 9; k++) { const j = o + ((k / 3) | 0) * 4 + (k % 3); b[j] = a[j] = e[k]; } this.mark(f); }
          break;
        }
        default: {
          const e = v.elements;
          let k = 15;
          for (; k >= 0; k--) if (a[o + k] !== e[k]) break;
          if (k >= 0) { for (k = 0; k < 16; k++) b[o + k] = a[o + k] = e[k]; this.mark(f); }
        }
      }
    }
    return this.hi > 0;
  }
}

const W: N = THREE;
const plainValue = Object.getOwnPropertyDescriptor(W.TextureNode.prototype, 'value')?.get;
const rttValue = W.RTTNode && Object.getOwnPropertyDescriptor(W.RTTNode.prototype, 'value')?.get;
function getter(n: N) {
  for (let p = n; p; p = Object.getPrototypeOf(p)) { const d = Object.getOwnPropertyDescriptor(p, 'value'); if (d) return d.get; }
  return undefined;
}

export class Tex {
  b: N; twin: N = null;
  from: N; key = 'value';
  constructor(b: N) {
    this.b = b; this.from = b.textureNode;
    let n = b.textureNode;
    for (let i = 0; i < 16; i++) {
      const g = getter(n);
      if (g === rttValue && rttValue) { const t = n.getBase().renderTarget; if (t) { this.from = t; this.key = 'texture'; } return; }
      if (g !== plainValue || !plainValue) return;
      if (!n.referenceNode) { this.from = n; this.key = '_value'; return; }
      n = n.referenceNode;
    }
  }
}

export class Stored { b: N; data: N; attr: N; held: N; constructor(b: N, data: N, attr: N, held: N) { this.b = b; this.data = data; this.attr = attr; this.held = held; } }

export class Group {
  bg: N; data: N;
  uniforms: Uniforms | null = null;
  arrays: Shared[] = [];
  tex: Tex[] = [];
  stored: Stored[] = [];
  own: Map<N, N> | null = null;
  was: N = null; mine: N = null;
  constructor(bg: N, data: N) { this.bg = bg; this.data = data; }
}

export function copyDesc(d: N) {
  const out: N = {
    colorAttachments: d.colorAttachments.map((a: N) => {
      const c: N = { view: a.view, loadOp: a.loadOp, storeOp: a.storeOp };
      if (a.clearValue) c.clearValue = { r: a.clearValue.r, g: a.clearValue.g, b: a.clearValue.b, a: a.clearValue.a };
      return c;
    }),
  };
  const z = d.depthStencilAttachment;
  if (z) out.depthStencilAttachment = { view: z.view, depthLoadOp: z.depthLoadOp, depthStoreOp: z.depthStoreOp, depthClearValue: z.depthClearValue };
  return out;
}
