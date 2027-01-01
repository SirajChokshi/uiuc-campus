import { ZSTDDecoder } from 'three/addons/libs/zstddec.module.js';
import type { Stored } from '../core/prebuilt/format.ts';

let zstd: Promise<ZSTDDecoder> | undefined;
const decoder = () => (zstd ??= (async () => { const d = new ZSTDDecoder(); await d.init(); return d; })().catch((e) => { zstd = undefined; throw e; }));

async function inflate(src: ArrayBuffer, size: number) {
  const z = new DecompressionStream('deflate-raw'), w = z.writable.getWriter();
  w.write(new Uint8Array(src)).then(() => w.close()).catch(() => {});
  const r = z.readable.getReader(), out = new Uint8Array(size);
  for (let at = 0; ;) {
    const { done, value } = await r.read();
    if (done) { if (at !== size) throw new Error('short cell'); return out.buffer; }
    out.set(value, at);
    at += value.length;
  }
}

export async function unpack({ codec, size, bytes }: Stored): Promise<ArrayBuffer> {
  switch (codec) {
    case '': return bytes;
    case 'd': return inflate(bytes, size);
    case 's': {
      const out = (await decoder()).decode(new Uint8Array(bytes), size);
      if (out.byteLength !== size) throw new Error('short cell');
      return out.byteOffset === 0 && out.buffer.byteLength === size ? (out.buffer as ArrayBuffer) : (out.slice().buffer as ArrayBuffer);
    }
    default: { const never: never = codec; throw new Error(`unknown codec ${never}`); }
  }
}

export const unpackLater = (s: Stored): Promise<ArrayBuffer> => (s.codec ? unpack(s) : Promise.resolve(s.bytes));
