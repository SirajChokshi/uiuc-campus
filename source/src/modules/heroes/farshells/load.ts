import * as THREE from 'three/webgpu';
import { assetUrl } from '../../../core/load.ts';
import { patientFetch } from '../../../core/net.ts';
import { decodeGeometry, unpackShell, type Geometry, type ShellHead } from './format.ts';
import { crispness } from './look.ts';
import type { Listed } from './table.ts';

export interface Loaded { head: ShellHead; geo: Geometry; albedo: THREE.Texture; mask: THREE.Texture | null; crisp?: number }
export interface Loader { load(e: Listed): Promise<Loaded> }

export class Passing extends Error {}

const MOST_VERTS = 400000, MOST_TRIS = 200000, MOST_EDGE = 4096;
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const vec = (v: unknown, n: number) => Array.isArray(v) && v.length === n && v.every(num);
const count = (v: unknown, most: number) => Number.isInteger(v) && (v as number) > 0 && (v as number) <= most;

export function checkHead(h: ShellHead, e: Pick<Listed, 'hero' | 'revision'>, parts: readonly Uint8Array[]) {
  if (!h || typeof h !== 'object') throw new Error('no header');
  if (h.hero !== e.hero || h.revision !== e.revision) throw new Error('bake belongs to another model');
  if (!count(h.verts, MOST_VERTS) || !count(h.tris, MOST_TRIS)) throw new Error('bad geometry size');
  if (!vec(h.lo, 3) || !vec(h.size, 3) || h.size.some((s) => s <= 0)) throw new Error('bad bounds');
  if (!num(h.rough) || h.rough < 0 || h.rough > 1 || !vec(h.glow, 3) || h.glow.some((g) => g < 0 || g > 64)) throw new Error('bad surface');
  if (parts.length < 3 || !parts[0].length || !parts[1].length) throw new Error('parts missing');
}

async function inflate(b: Uint8Array<ArrayBuffer>, most: number) {
  const r = new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const out = new Uint8Array(most);
  let o = 0;
  for (;;) {
    const { done, value } = await r.read();
    if (done) break;
    if (o + value.length > most) { void r.cancel().catch(() => {}); throw new Error('geometry has the wrong size'); }
    out.set(value, o); o += value.length;
  }
  if (o !== most) throw new Error('geometry has the wrong size');
  return out;
}

const DECODE: ImageBitmapOptions = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };

async function picture(b: Uint8Array<ArrayBuffer>, srgb: boolean) {
  const img = await createImageBitmap(new Blob([b], { type: 'image/webp' }), DECODE);
  if (!img.width || !img.height || img.width > MOST_EDGE || img.height > MOST_EDGE) { img.close(); throw new Error('bad image size'); }
  const t = new THREE.Texture(img);
  t.flipY = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.needsUpdate = true;
  return t;
}

export async function shrink(t: THREE.Texture, w: number, h: number) {
  const img = t.image as ImageBitmap;
  if (typeof ImageBitmap === 'undefined' || !(img instanceof ImageBitmap) || (img.width === w && img.height === h)) return;
  t.image = await createImageBitmap(img, { ...DECODE, resizeWidth: w, resizeHeight: h, resizeQuality: 'high' });
  img.close();
  t.needsUpdate = true;
}

export const drop = (t: THREE.Texture | null | undefined) => { if (!t) return; t.dispose(); (t.image as ImageBitmap | null)?.close?.(); };
export const dropLoaded = (s: Loaded) => { drop(s.albedo); drop(s.mask); };

const known = new Map<string, number>();
function judge(t: THREE.Texture, key: string) {
  let v = known.get(key);
  if (v !== undefined) return v;
  v = 1;
  try {
    const img = t.image as ImageBitmap, w = img.width, h = Math.min(img.height, 384);
    const g = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
    if (g) { g.drawImage(img, 0, -Math.floor((img.height - h) / 2)); v = crispness(g.getImageData(0, 0, w, h).data, w, h); }
  } catch {   }
  known.set(key, v);
  return v;
}

export async function readShell(buf: ArrayBuffer, e: Pick<Listed, 'hero' | 'revision'>): Promise<Loaded> {
  const { head, parts } = unpackShell(buf);
  checkHead(head, e, parts);
  const raw = await inflate(parts[0], head.verts * 12 + head.tris * 3 * (head.verts > 65535 ? 4 : 2));
  const geo = decodeGeometry(raw, head);
  const albedo = await picture(parts[1], true);
  try {
    const mask = parts[2].length ? await picture(parts[2], false) : null;
    return { head, geo, albedo, mask, ...(mask && { crisp: judge(mask, `${e.hero}|${e.revision}|${buf.byteLength}`) }) };
  } catch (err) { drop(albedo); throw err; }
}

async function bytes(e: Listed) {
  let r: Response;
  try {
    r = await patientFetch(assetUrl(e.file));
  } catch (err) { throw new Passing(`${e.file}: ${(err as Error)?.message ?? err}`); }
  if (!r.ok) throw r.status === 429 || r.status >= 500 ? new Passing(`${e.file}: ${r.status}`) : new Error(`${e.file}: ${r.status}`);
  let buf: ArrayBuffer;
  try { buf = await r.arrayBuffer(); } catch (err) { throw new Passing(`${e.file}: ${(err as Error)?.message ?? err}`); }
  if (buf.byteLength !== e.bytes) throw new Error(`${e.file}: ${buf.byteLength} bytes, expected ${e.bytes}`);
  return buf;
}

const files = new Map<string, ArrayBuffer>();
export const fetched: Loader = {
  async load(e) {
    const buf = files.get(e.file) ?? await bytes(e), s = await readShell(buf, e);
    files.set(e.file, buf);
    return s;
  },
};
