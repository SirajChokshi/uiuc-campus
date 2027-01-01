import type * as THREE from 'three/webgpu';

type Any = any;

const STAGE = 256 << 10;

const byStart = (a: { start: number }, b: { start: number }) => a.start - b.start;

function pad(src: Uint8Array, to: Uint8Array, words: Uint32Array, from: number, n: number, size: number, wide: number) {
  let s = from * size;
  if (wide === 4 && size === 3) {
    for (let i = 0; i < n; i++, s += 3) words[i] = src[s] | (src[s + 1] << 8) | (src[s + 2] << 16);
  } else if (wide === 4 && size === 2) {
    for (let i = 0; i < n; i++, s += 2) words[i] = src[s] | (src[s + 1] << 8);
  } else if (wide === 8 && size === 6) {
    for (let i = 0, w = n * 2; i < w; i += 2, s += 6) {
      words[i] = src[s] | (src[s + 1] << 8) | (src[s + 2] << 16) | (src[s + 3] << 24);
      words[i + 1] = src[s + 4] | (src[s + 5] << 8);
    }
  } else {
    to.fill(0, 0, n * wide);
    for (let i = 0, o = 0; i < n; i++, s += size, o += wide) for (let j = 0; j < size; j++) to[o + j] = src[s + j];
  }
}

export function padOnlyChanges(renderer: THREE.WebGPURenderer) {
  const be: Any = (renderer as Any).backend, utils = be?.attributeUtils;
  if (be?.isWebGPUBackend !== true || !be.device?.queue || typeof be.get !== 'function' || typeof be.getBufferAttribute !== 'function' || typeof utils?.updateAttribute !== 'function') return;
  const stock = utils.updateAttribute, stage = new ArrayBuffer(STAGE), bytes = new Uint8Array(stage), words = new Uint32Array(stage);

  const send = (buffer: unknown, src: Uint8Array, from: number, to: number, size: number, wide: number) => {
    const most = Math.floor(STAGE / wide), queue = be.device.queue;
    for (let v = from; v < to; v += most) {
      const n = Math.min(most, to - v);
      pad(src, bytes, words, v, n, size, wide);
      queue.writeBuffer(buffer, v * wide, bytes, 0, n * wide);
    }
  };

  utils.updateAttribute = function (a: Any) {
    const b = be.getBufferAttribute(a), d = be.get(b), padded: number | undefined = d._paddedItemSize;
    if (padded === undefined || b.isStorageBufferAttribute || b.isStorageInstancedBufferAttribute) return stock.call(this, a);
    const array = b.array, each: number = array?.BYTES_PER_ELEMENT, item: number = d._itemSize, size = item * each, wide = padded * each, count: number = b.count;
    if (!(each === 1 || each === 2) || !(size > 0 && size < wide && wide <= STAGE && (wide & 3) === 0) || !Number.isInteger(count) || array.length < count * item) return stock.call(this, a);
    const R: { start: number; count: number }[] = b.updateRanges;
    for (let i = 0; i < R.length; i++) if (!(R[i].start >= 0 && R[i].count >= 0 && Math.ceil((R[i].start + R[i].count) / item) <= count)) return stock.call(this, a);
    const src = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
    if (R.length === 0) { send(d.buffer, src, 0, count, size, wide); return; }
    if (R.length > 1) R.sort(byStart);
    for (let i = 0; i < R.length; i++) {
      const start = R[i].start;
      let end = start + R[i].count;
      while (i + 1 < R.length && R[i + 1].start <= end) { const q = R[++i]; end = Math.max(end, q.start + q.count); }
      send(d.buffer, src, Math.floor(start / item), Math.ceil(end / item), size, wide);
    }
    b.clearUpdateRanges();
  };
}
