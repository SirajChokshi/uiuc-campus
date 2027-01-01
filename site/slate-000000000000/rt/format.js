
export const MAGIC = 0x31544c53; // 'SLT1'
export const SEC = { vert: 1, index: 2, cluster: 3, inst: 4 };
export const STRIDE = { vert: 32, index: 4, cluster: 48, inst: 64, mat: 64, actor: 64 };
export const PASS = { opaque: 0, cutout: 1, blend: 2, shadow: 3 };
export const FLAG = { twoSided: 1, noCast: 2, unlit: 4, clamp: 8 };
export const FAMILY = { standard: 0, facade: 1, ground: 2, foliage: 3, glass: 4, decal: 5 };
/** Families 16-255 belong to ultra plugins; a material may name its family by number. */
/** Texture array classes: square edge in texels. */
export const CLASSES = [256, 512, 1024, 2048];
export const NO_TEX = 0xffffffff;
export const classOf = (edge) => { const i = CLASSES.findIndex((c) => c >= edge); return i < 0 ? CLASSES.length - 1 : i; };
export const texRef = (cls, layer) => ((cls << 16) | layer) >>> 0;

/** sections: { vert, index, cluster, inst } as typed arrays or ArrayBuffers. */
export function writePiece(sections) {
  const list = Object.entries(SEC).map(([k, id]) => {
    const s = sections[k] ?? new Uint8Array(0);
    return [id, s instanceof ArrayBuffer ? new Uint8Array(s) : new Uint8Array(s.buffer, s.byteOffset, s.byteLength)];
  });
  let at = 16 + 16 * list.length;
  const offs = list.map(([, b]) => { const o = at; at += (b.byteLength + 15) & ~15; return o; });
  const out = new ArrayBuffer(at), h = new Uint32Array(out, 0, 4 + 4 * list.length), u8 = new Uint8Array(out);
  h[0] = MAGIC; h[1] = list.length; h[2] = at;
  list.forEach(([id, b], i) => { h[4 + i * 4] = id; h[5 + i * 4] = offs[i]; h[6 + i * 4] = b.byteLength; u8.set(b, offs[i]); });
  return out;
}

/** Returns { buf, vert, index, cluster, inst }, each section { off, bytes, count }. */
export function readPiece(buf) {
  const h = new Uint32Array(buf, 0, 4);
  if (h[0] !== MAGIC) throw new Error('not a slate piece');
  const t = new Uint32Array(buf, 16, h[1] * 4), p = { buf };
  for (const [k, id] of Object.entries(SEC)) {
    p[k] = { off: 0, bytes: 0, count: 0 };
    for (let i = 0; i < h[1]; i++) if (t[i * 4] === id) p[k] = { off: t[i * 4 + 1], bytes: t[i * 4 + 2], count: t[i * 4 + 2] / STRIDE[k] };
  }
  return p;
}

export function octEncode(x, y, z) {
  const s = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
  let u = x / s, v = y / s;
  if (z < 0) { const a = (1 - Math.abs(v)) * (u < 0 ? -1 : 1), b = (1 - Math.abs(u)) * (v < 0 ? -1 : 1); u = a; v = b; }
  return ((Math.round(u * 32767) & 0xffff) | ((Math.round(v * 32767) & 0xffff) << 16)) >>> 0;
}

/** Growable record writer. f, u, b, s are views; call add() to get the byte offset of a new record. */
export class Records {
  constructor(stride, cap = 1024) { this.stride = stride; this.n = 0; this.grow(cap); }
  grow(cap) {
    const b = new ArrayBuffer(cap * this.stride);
    if (this.b) new Uint8Array(b).set(this.b);
    this.cap = cap; this.buf = b; this.f = new Float32Array(b); this.u = new Uint32Array(b); this.s = new Uint16Array(b); this.b = new Uint8Array(b);
  }
  add() { if (this.n === this.cap) this.grow(this.cap * 2); return this.n++ * this.stride; }
  bytes() { return new Uint8Array(this.buf, 0, this.n * this.stride); }
  vert(x, y, z, nx, ny, nz, u, v, rgba, mat, extra = 0) {
    const o = this.add(), i = o >> 2, f = this.f;
    f[i] = x; f[i + 1] = y; f[i + 2] = z; this.u[i + 3] = octEncode(nx, ny, nz); f[i + 4] = u; f[i + 5] = v; this.u[i + 6] = rgba;
    this.s[(o >> 1) + 14] = mat; this.s[(o >> 1) + 15] = extra;
    return this.n - 1;
  }
  cluster(cx, cy, cz, r, first, count, base, pass, near = 0, far = 1e9, gx = cx, gz = cz) {
    const i = this.add() >> 2, f = this.f, u = this.u;
    f[i] = cx; f[i + 1] = cy; f[i + 2] = cz; f[i + 3] = r; u[i + 4] = first; u[i + 5] = count; u[i + 6] = base; u[i + 7] = pass;
    f[i + 8] = near; f[i + 9] = far; f[i + 10] = gx; f[i + 11] = gz;
  }
  /** m: 12 numbers, three rows of a 3x4 matrix (m[3], m[7], m[11] are translation). */
  inst(m, model, tint = 0xffffffff, near = 0, far = 1e9) {
    const i = this.add() >> 2;
    this.f.set(m, i); this.u[i + 12] = model; this.u[i + 13] = tint; this.f[i + 14] = near; this.f[i + 15] = far;
  }
}

/** Packs one material description into the 64-byte GPU row. tex(i) maps a layer-local texture index to a texRef. */
export function packMaterial(m, out, row, tex) {
  const f = new Float32Array(out.buffer, out.byteOffset + row * 64, 16), u = new Uint32Array(out.buffer, out.byteOffset + row * 64, 16);
  const c = m.color ?? [1, 1, 1, 1], e = m.emissive ?? [0, 0, 0], t = m.tex ?? {}, sc = m.uv ?? [1, 1];
  f[0] = c[0]; f[1] = c[1]; f[2] = c[2]; f[3] = c[3] ?? 1;
  f[4] = m.rough ?? 0.8; f[5] = m.metal ?? 0; f[6] = m.cutoff ?? 0.5; u[7] = (typeof m.family === 'number' ? m.family : FAMILY[m.family ?? 'standard'] ?? 0) | ((m.flags ?? 0) << 8);
  ['color', 'normal', 'orm', 'emissive'].forEach((k, i) => { u[8 + i] = t[k] === undefined || t[k] < 0 ? NO_TEX : tex(t[k]); });
  f[12] = sc[0]; f[13] = sc[1];
  const q = (x) => Math.max(0, Math.min(255, Math.round(Math.sqrt(Math.max(0, x) / 16) * 255)));
  u[14] = (q(e[0]) | (q(e[1]) << 8) | (q(e[2]) << 16)) >>> 0;
  u[15] = m.param ?? 0;
}
