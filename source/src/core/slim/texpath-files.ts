
import type { GLTF, GLTFLoader, GLTFParser } from 'three/addons/loaders/GLTFLoader.js';

type Size = [number, number] | null;
const HEAD = 65536, MAGIC = 0x46546c67, JSON_CHUNK = 0x4e4f534a, BIN_CHUNK = 0x004e4942;

let measure: ((b: Uint8Array) => Size) | undefined;
const sizes = new WeakMap<Blob, Size>();

export const noteSizes = (f: (b: Uint8Array) => Size) => { measure = f; };

export function imageBlob(bytes: Uint8Array, type: string): Blob {
  const blob = new Blob([bytes as Uint8Array<ArrayBuffer>], { type });
  if (measure) sizes.set(blob, measure(bytes.subarray(0, HEAD)));
  return blob;
}

export const notedSize = (blob: Blob): Size | undefined => sizes.get(blob);

export function typeIn(b: Uint8Array, otherwise: string) {
  if (b.byteLength < 12) return otherwise;
  const v = new DataView(b.buffer, b.byteOffset, 12), a = v.getUint32(0);
  if (a === 0x52494646 && v.getUint32(8) === 0x57454250) return 'image/webp';
  if (a === 0x89504e47) return 'image/png';
  return a >>> 8 === 0xffd8ff ? 'image/jpeg' : otherwise;
}

interface View { buffer: number; byteOffset?: number; byteLength?: number; extensions?: object }
export async function viewIn(parser: { json: { bufferViews?: View[] }; getDependency(type: string, i: number): Promise<ArrayBuffer> }, i: number): Promise<Uint8Array | null> {
  const v = parser.json.bufferViews?.[i];
  if (!v || v.extensions || !v.byteLength) return null;
  const buf = await parser.getDependency('buffer', v.buffer), at = v.byteOffset ?? 0;
  return at + v.byteLength <= buf.byteLength ? new Uint8Array(buf, at, v.byteLength) : null;
}

interface Binary { name: string; content: string; body: ArrayBuffer | null; header: { magic: string; version: number; length: number } }
interface Internals { extensions: Record<string, unknown>; setExtensions(e: Record<string, unknown>): void }

export function parseOwned(loader: GLTFLoader, data: ArrayBuffer): Promise<GLTF> {
  const usual = () => loader.parseAsync(data, '');
  const whole = data as ArrayBuffer & { transfer?: (n: number) => ArrayBuffer };
  if (typeof whole.transfer !== 'function' || data.byteLength < 28) return usual();
  const v = new DataView(data), version = v.getUint32(4, true), length = v.getUint32(8, true), text = v.getUint32(12, true), next = 20 + text;
  if (v.getUint32(0, true) !== MAGIC || version < 2 || length !== data.byteLength || v.getUint32(16, true) !== JSON_CHUNK || next + 8 > length) return usual();
  const size = v.getUint32(next, true);
  if (v.getUint32(next + 4, true) !== BIN_CHUNK || next + 8 + size !== length) return usual();
  const content = new TextDecoder().decode(new Uint8Array(data, 20, text));
  let json: { asset?: { version?: string } };
  try { json = JSON.parse(content); } catch { return usual(); }
  if (typeof json?.asset?.version !== 'string' || json.asset.version[0] < '2') return usual();
  new Uint8Array(data).copyWithin(0, next + 8, length);
  const bin: Binary = { name: 'KHR_binary_glTF', content, body: whole.transfer(size), header: { magic: 'glTF', version, length } };
  loader.register((parser: GLTFParser) => {
    const P = parser as unknown as Internals, set = P.setExtensions.bind(P);
    P.setExtensions = (e) => { e.KHR_binary_glTF = bin; set(e); };
    return { name: 'COMMONS_owned_body' };
  });
  return loader.parseAsync(json as unknown as string, '');
}
