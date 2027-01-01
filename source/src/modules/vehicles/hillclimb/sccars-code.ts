import { MeshoptEncoder } from 'meshoptimizer/encoder';

export interface Ask { bytes: Uint8Array; count: number; size: number; block: number }
export type Answer = { bytes: Uint8Array; ends: number[]; back: Uint8Array } | null;

export const codecReady: Promise<boolean> = MeshoptEncoder.supported ? MeshoptEncoder.ready.then(() => true, () => false) : Promise.resolve(false);

export function code({ bytes, count, size, block }: Ask): NonNullable<Answer> {
  const parts: Uint8Array[] = [], ends: number[] = [];
  let total = 0;
  for (let at = 0; at < count; at += block) {
    const n = Math.min(block, count - at);
    const k = MeshoptEncoder.encodeVertexBufferLevel(new Uint8Array(bytes.buffer, bytes.byteOffset + at * size, n * size), n, size, 1, 1);
    parts.push(k); ends.push((total += k.byteLength));
  }
  const out = new Uint8Array(total);
  parts.forEach((k, i) => out.set(k, i ? ends[i - 1] : 0));
  return { bytes: out, ends, back: bytes };
}
