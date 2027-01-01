import { bodyReader } from './stall.ts';

export const TRICKLE = 1 << 20;

export async function trickle(r: Response, size: number, part: (sofar: Uint8Array<ArrayBuffer>, n: number) => void): Promise<ArrayBuffer> {
  const reader = bodyReader(r);
  let out = new Uint8Array(size), n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (n + value.byteLength > out.byteLength) { const more = new Uint8Array(Math.max(out.byteLength * 2, n + value.byteLength)); more.set(out.subarray(0, n)); out = more; }
    out.set(value, n); n += value.byteLength;
    part(out, n);
  }
  return n === out.byteLength ? out.buffer : out.buffer.slice(0, n);
}
