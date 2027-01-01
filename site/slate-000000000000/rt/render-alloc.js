// Range allocator over a growable shared buffer. Units are records.

export class Ranges {
  constructor(cap = 0) { this.cap = cap; this.free = cap ? [[0, cap]] : []; this.used = 0; this.top = 0; }

  /** Best fit. Returns the start or -1. */
  alloc(n) {
    if (n === 0) return 0;
    let bi = -1, bl = Infinity;
    const F = this.free;
    for (let i = 0; i < F.length; i++) {
      const l = F[i][1];
      if (l >= n && l < bl) { bi = i; bl = l; if (l === n) break; }
    }
    if (bi < 0) return -1;
    const r = F[bi], at = r[0];
    if (r[1] === n) F.splice(bi, 1); else { r[0] += n; r[1] -= n; }
    this.used += n;
    if (at + n > this.top) this.top = at + n;
    return at;
  }

  release(at, n) {
    if (n === 0) return;
    this.used -= n;
    const F = this.free;
    let lo = 0, hi = F.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (F[m][0] < at) lo = m + 1; else hi = m; }
    const prev = F[lo - 1], next = F[lo];
    const a = prev && prev[0] + prev[1] === at, b = next && at + n === next[0];
    if (a && b) { prev[1] += n + next[1]; F.splice(lo, 1); }
    else if (a) prev[1] += n;
    else if (b) { next[0] = at; next[1] += n; }
    else F.splice(lo, 0, [at, n]);
    const last = F[F.length - 1];
    if (last && last[0] + last[1] === this.cap) this.top = last[0];
  }

  grow(cap) {
    const add = cap - this.cap;
    if (add <= 0) return;
    const last = this.free[this.free.length - 1];
    if (last && last[0] + last[1] === this.cap) last[1] += add; else this.free.push([this.cap, add]);
    this.cap = cap;
  }
}

/** A GPU buffer of fixed-size records with range allocation. Grows by copying on the GPU. */
export class Arena {
  constructor(device, label, stride, cap, max, usage = GPUBufferUsage.STORAGE) {
    this.d = device; this.label = label; this.stride = stride; this.usage = usage;
    this.max = max; this.r = new Ranges(Math.min(cap, max)); this.version = 0;
    this.buf = this.make(this.r.cap);
  }
  make(cap) {
    return this.d.createBuffer({ label: this.label, size: Math.max(16, cap * this.stride), usage: this.usage | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC });
  }
  get bytes() { return this.buf.size; }
  alloc(n) {
    let at = this.r.alloc(n);
    if (at >= 0) return at;
    const need = this.r.top + n;
    if (need > this.max) return -1;
    let cap = Math.max(need, Math.ceil(this.r.cap * (this.r.cap * this.stride > 64e6 ? 1.2 : 1.5)));
    cap = Math.min(this.max, (cap + 1023) & ~1023);
    const nb = this.make(cap), e = this.d.createCommandEncoder();
    const keep = this.r.top * this.stride;
    if (keep) e.copyBufferToBuffer(this.buf, 0, nb, 0, keep);
    this.d.queue.submit([e.finish()]);
    this.buf.destroy(); this.buf = nb; this.r.grow(cap); this.version++;
    return this.r.alloc(n);
  }
  release(at, n) { this.r.release(at, n); }
  write(at, data, off = 0, bytes = data.byteLength - off) {
    if (bytes > 0) this.d.queue.writeBuffer(this.buf, at * this.stride, data.buffer ?? data, (data.byteOffset ?? 0) + off, bytes);
  }
}

/** Tight box of one cluster. out: [cx, cy, cz, r, ext] with ext = half extents as 3 x unorm8 of r. */
export function bounds(vf, si, first, n, base, out) {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = first, e = first + n; i < e; i++) {
    const v = (base + si[i]) * 8, x = vf[v], y = vf[v + 1], z = vf[v + 2];
    if (x < x0) x0 = x; if (x > x1) x1 = x;
    if (y < y0) y0 = y; if (y > y1) y1 = y;
    if (z < z0) z0 = z; if (z > z1) z1 = z;
  }
  const cx = Math.fround((x0 + x1) / 2), cy = Math.fround((y0 + y1) / 2), cz = Math.fround((z0 + z1) / 2);
  // Slack covers float rounding at world scale.
  const eps = 0.005 + Math.max(Math.abs(cx), Math.abs(cy), Math.abs(cz)) * 2e-6;
  const ex = Math.max(x1 - cx, cx - x0) + eps, ey = Math.max(y1 - cy, cy - y0) + eps, ez = Math.max(z1 - cz, cz - z0) + eps;
  const r = Math.fround(Math.sqrt(ex * ex + ey * ey + ez * ez) * 1.0001), k = 255 / r;
  out[0] = cx; out[1] = cy; out[2] = cz; out[3] = r;
  out[4] = Math.min(255, Math.ceil(ex * k)) | (Math.min(255, Math.ceil(ey * k)) << 8) | (Math.min(255, Math.ceil(ez * k)) << 16);
  return out;
}
