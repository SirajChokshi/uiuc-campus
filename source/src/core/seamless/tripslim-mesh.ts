

import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { unpack as unpackMesh } from '../decode-mesh.ts';
import type { Stored } from '../prebuilt/format.ts';
import { unpack } from '../prebuilt/unpack.ts';
import { readLight } from './tripslim-light.ts';

export const ROW = 20;

function endOf(b: Uint8Array) {
  let at = 0;
  const u = () => { let n = 0, k = 1, c: number; do { c = b[at++]; if (c === undefined) throw new Error('short file'); n += (c & 127) * k; k *= 128; } while (c & 128); return n; };
  u();
  const stored = u();
  if (at + stored + 4 > b.length) throw new Error('short file');
  return at + stored;
}

export async function unpackSlim(pieces: Stored[]): Promise<ArrayBuffer> {
  const parts = await Promise.all(pieces.map(unpack));
  let b = new Uint8Array(parts[0]);
  if (parts.length > 1) {
    b = new Uint8Array(parts.reduce((n, p) => n + p.byteLength, 0));
    let to = 0;
    for (const p of parts) { b.set(new Uint8Array(p), to); to += p.byteLength; }
  }
  const end = endOf(b), out = new Uint8Array(await unpackMesh(b.subarray(0, end)));
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), n = v.getUint32(end, true);
  let data = end + 4 + n * ROW, room = new Uint16Array(1 << 14);
  for (let i = 0, k = end + 4; i < n; i++, k += ROW) {
    const at = v.getUint32(k, true), count = v.getUint32(k + 4, true), form = v.getUint32(k + 8, true), steps = v.getUint32(k + 12, true), len = v.getUint32(k + 16, true);
    if (data + len > b.length || count * 6 > out.length) throw new Error('size mismatch');
    if (room.length < count * 4) room = new Uint16Array(count * 4);
    MeshoptDecoder.decodeVertexBuffer(new Uint8Array(room.buffer, 0, count * 8), count, 8, b.subarray(data, (data += len)));
    readLight(room, count, form, steps, out, at);
  }
  if (data !== b.length) throw new Error('size mismatch');
  return out.buffer as ArrayBuffer;
}
