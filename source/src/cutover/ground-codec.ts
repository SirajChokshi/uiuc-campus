

export interface Columns { head: Record<string, unknown>; cols: Record<string, Int32Array> }

const MAGIC = 0x31445247;

export class Encoder {
  head: Record<string, unknown> = {};
  private cols: [string, Int32Array, number][] = [];
  col(name: string, v: ArrayLike<number>, step = 1) { this.cols.push([name, Int32Array.from(v), step]); }

  finish(): Uint8Array {
    let size = 1024;
    for (const [, v] of this.cols) size += v.length * 5;
    const out = new Uint8Array(size);
    let n = 0;
    const index = { head: this.head, cols: [] as [string, number, number][]};
    for (const [name, v, step] of this.cols) {
      index.cols.push([name, v.length, step]);
      for (let i = 0; i < v.length; i++) {
        const d = (step && i >= step ? v[i] - v[i - step] : v[i]) | 0;
        let u = ((d << 1) ^ (d >> 31)) >>> 0;
        while (u > 127) { out[n++] = (u & 127) | 128; u >>>= 7; }
        out[n++] = u;
      }
    }
    const text = new TextEncoder().encode(JSON.stringify(index)), all = new Uint8Array(8 + text.length + n), dv = new DataView(all.buffer);
    dv.setUint32(0, MAGIC, true); dv.setUint32(4, text.length, true);
    all.set(text, 8); all.set(out.subarray(0, n), 8 + text.length);
    return all;
  }
}

export function decode(b: Uint8Array): Columns {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b.length < 8 || dv.getUint32(0, true) !== MAGIC) throw new Error('not prebuilt ground');
  let n = 8 + dv.getUint32(4, true);
  const index = JSON.parse(new TextDecoder().decode(b.subarray(8, n))) as { head: Columns['head']; cols: [string, number, number][] };
  const cols: Columns['cols'] = {};
  for (const [name, len, step] of index.cols) {
    const v = (cols[name] = new Int32Array(len));
    for (let i = 0; i < len; i++) {
      let c = b[n++], u = c & 127;
      for (let s = 7; c & 128; s += 7) { c = b[n++]; u |= (c & 127) << s; }
      const d = (u >>> 1) ^ -(u & 1);
      v[i] = step && i >= step ? v[i - step] + d : d;
    }
  }
  if (n !== b.length) throw new Error('prebuilt ground is cut short');
  return { head: index.head, cols };
}
