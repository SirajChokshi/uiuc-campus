

import { FLAG } from './format.js';

export function uncast() {
  let off = new Uint8Array(4096);
  return {
    materials(row, b, n) {
      if (row + n > off.length) { const k = new Uint8Array(Math.max(row + n, off.length * 2)); k.set(off); off = k; }
      const v = new DataView(b.buffer, b.byteOffset, n * 64);
      for (let i = 0; i < n; i++) off[row + i] = (v.getUint32(i * 64 + 28, true) >>> 8) & FLAG.noCast ? 1 : 0;
    },
    has: (mat) => off[mat] === 1,
  };
}
