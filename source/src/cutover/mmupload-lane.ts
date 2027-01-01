



import { cut, type Any, type Lane } from './api.ts';

export const LARGE = 4 << 20;
export const PIECE = 2 << 20;
export const ROOM = 8 << 20;

export interface WriteStats { whole: number; cut: number; pieces: number; cutBytes: number }

const int = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) >= 0;
const at = (o: Any, i: number, k: string, d: number): number => (o == null ? d : (o[k] ?? o[i] ?? d));
const readable = (d: Any) => d instanceof ArrayBuffer || ArrayBuffer.isView(d);
const bytesOf = (d: Any, from = 0, n = d.byteLength - from): Uint8Array => (ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset + from, n) : new Uint8Array(d, from, n));

const shapes = new Map<string, [number, number] | null>();
function shape(format: string) {
  let s = shapes.get(format);
  if (s !== undefined) return s;
  s = null;
  const bc = /^bc([1-7])-/.exec(format), m = /^(rgba|bgra|rg|r)(8|16|32)(unorm|snorm|uint|sint|float)(-srgb)?$/.exec(format);
  if (bc) s = [4, bc[1] === '1' || bc[1] === '4' ? 8 : 16];
  else if (m) s = [1, (m[1].length * +m[2]) / 8];
  else if (/^(rgb10a2u(norm|int)|rg11b10ufloat|rgb9e5ufloat)$/.test(format)) s = [1, 4];
  shapes.set(format, s);
  return s;
}

const installed = new WeakMap<object, WriteStats>();

export function splitWrites(proto: Any = (globalThis as Any).GPUQueue?.prototype, room = ROOM): WriteStats | null {
  if (!proto || typeof proto.writeBuffer !== 'function' || typeof proto.writeTexture !== 'function' || typeof proto.onSubmittedWorkDone !== 'function') return null;
  const had = installed.get(proto);
  if (had) return had;
  const wb = proto.writeBuffer, wt = proto.writeTexture, fence = proto.onSubmittedWorkDone;
  const stats: WriteStats = { whole: 0, cut: 0, pieces: 0, cutBytes: 0 };
  installed.set(proto, stats);

  let used = 0, fresh = 0;
  const take = (q: Any) => {
    if (used + LARGE > room) return false;
    used += LARGE; stats.whole++;
    if (!fresh) queueMicrotask(() => {
      const k = fresh; fresh = 0;
      const back = () => { used -= k; };
      try { fence.call(q).then(back, back); } catch { back(); }
    });
    fresh += LARGE;
    return true;
  };

  proto.writeBuffer = function (this: Any, buf: Any, off: number, data: Any, from: number | undefined, size: number | undefined) {
    if (!(data?.byteLength >= LARGE)) return wb.call(this, buf, off, data, from, size);
    const per: number = data.BYTES_PER_ELEMENT ?? 1, start = (from ?? 0) * per, n = size === undefined ? data.byteLength - start : size * per;
    if (!(n >= LARGE) || !readable(data) || !int(off) || !int(start) || !int(n) || off % 4 || n % 4 || start + n > data.byteLength || !(off + n <= buf?.size)
      || (n === LARGE && take(this))) return wb.call(this, buf, off, data, from, size);
    const bytes = bytesOf(data, start, n);
    let i = 0;
    while (n - i >= LARGE && take(this)) { wb.call(this, buf, off + i, bytes, i, LARGE); i += LARGE; }
    if (i === n) return;
    stats.cut++; stats.cutBytes += n - i;
    const step = Math.ceil((n - i) / Math.ceil((n - i) / PIECE) / 4) * 4;
    for (; i < n; i += step) { wb.call(this, buf, off + i, bytes, i, Math.min(step, n - i)); stats.pieces++; }
  };

  const to = { texture: null as Any, mipLevel: 0, origin: { x: 0, y: 0, z: 0 } };
  const lay = { offset: 0, bytesPerRow: 0, rowsPerImage: 0 }, ext = { width: 0, height: 0, depthOrArrayLayers: 1 };
  proto.writeTexture = function (this: Any, dst: Any, data: Any, layout: Any, size: Any) {
    if (!(data?.byteLength >= LARGE) || !cutTexture(this, dst, data, layout, size)) return wt.call(this, dst, data, layout, size);
  };

  function cutTexture(q: Any, dst: Any, data: Any, layout: Any, size: Any) {
    const t = dst?.texture;
    if (!t || !layout || !size || (dst.aspect ?? 'all') !== 'all' || !readable(data)) return false;
    const dim = t.dimension;
    if (dim !== '2d' && dim !== '3d') return false;
    const s = shape(t.format);
    if (!s) return false;
    const [edge, block] = s;
    const w = at(size, 0, 'width', 0), h = at(size, 1, 'height', 1), layers = at(size, 2, 'depthOrArrayLayers', 1);
    const x = at(dst.origin, 0, 'x', 0), y = at(dst.origin, 1, 'y', 0), z = at(dst.origin, 2, 'z', 0);
    const level = dst.mipLevel ?? 0, off = layout.offset ?? 0, stride = layout.bytesPerRow, rows = h / edge, deep = layout.rowsPerImage ?? rows;
    if (!int(w) || !int(h) || !int(layers) || !int(x) || !int(y) || !int(z) || !int(level) || !int(off) || !int(stride) || !int(deep) || !w || !h || !layers) return false;
    if ((w | h | x | y) & (edge - 1)) return false;
    const row = (w / edge) * block;
    if (stride < row || deep < rows || (layers > 1 && layout.rowsPerImage === undefined)) return false;
    const image = deep * stride, span = (layers - 1) * image + (rows - 1) * stride + row;
    if (span < LARGE || off + span > data.byteLength || row > PIECE) return false;
    const side = (n: number) => Math.ceil(Math.max(1, n >> level) / edge) * edge;
    const depth = dim === '3d' ? Math.max(1, t.depthOrArrayLayers >> level) : t.depthOrArrayLayers;
    if (!(level < t.mipLevelCount && x + w <= side(t.width) && y + h <= side(t.height) && z + layers <= depth)) return false;
    const tight = row * rows * layers, gather = span > tight * 1.25;
    if (!gather && span === LARGE && take(q)) return false;

    let src = data, base = off, pitch: number = stride, slab = image;
    if (gather) {
      const bytes = bytesOf(data), pack = new Uint8Array(tight);
      for (let l = 0, o = 0; l < layers; l++) for (let r = 0; r < rows; r++, o += row) { const i = off + l * image + r * stride; pack.set(bytes.subarray(i, i + row), o); }
      src = pack; base = 0; pitch = row; slab = row * rows;
    }
    to.texture = t; to.mipLevel = level; to.origin.x = x; lay.bytesPerRow = pitch; ext.width = w;
    const send = (from: number, l: number, n: number, r: number, k: number) => {
      to.origin.y = y + r * edge; to.origin.z = z + l; lay.offset = from; lay.rowsPerImage = k;
      ext.height = k * edge; ext.depthOrArrayLayers = n;
      wt.call(q, to, src, lay, ext);
    };
    const dense = pitch === row && slab === row * rows;
    const big = dense && LARGE % pitch === 0 ? LARGE / pitch : 0, bigGroup = dense && LARGE % slab === 0 ? LARGE / slab : 0;
    const most = Math.floor((PIECE - row) / pitch) + 1, group = Math.floor((PIECE - row + pitch) / slab);
    let sent = 0;
    try {
      for (let l = 0; l < layers;) {
        const o = base + l * slab;
        if (layers > 1 && bigGroup && layers - l >= bigGroup && take(q)) { send(o, l, bigGroup, 0, rows); l += bigGroup; continue; }
        if (layers > 1 && group >= 1) {
          const n = Math.min(group, layers - l);
          send(o, l, n, 0, rows); stats.pieces++; sent += n * row * rows; l += n;
          continue;
        }
        let r = 0;
        while (big && rows - r >= big && take(q)) { send(o + r * pitch, l, 1, r, big); r += big; }
        if (r < rows) {
          const each = Math.ceil((rows - r) / Math.ceil((rows - r) / most));
          sent += (rows - r) * row;
          for (; r < rows; r += each) { send(o + r * pitch, l, 1, r, Math.min(each, rows - r)); stats.pieces++; }
        }
        l++;
      }
    } finally { to.texture = null; }
    if (sent) { stats.cut++; stats.cutBytes += sent; }
    return true;
  }
  return stats;
}

const writes = splitWrites();

export const lane: Lane = {
  open() { if (writes) cut.notes.mmupload = writes; },
};
