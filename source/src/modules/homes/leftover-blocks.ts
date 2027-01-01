
import * as THREE from 'three/webgpu';
import { uploadsOwed } from '../../core/held-uploads.ts';
import { compressStats, compressTexture, type Offer } from '../../core/slim/compress.ts';
import type { Stages } from '../../core/staged-images.ts';
import { roleOf } from './hifi-spec.ts';

type Source = THREE.Texture['source'];
type Mat = THREE.MeshStandardMaterial & { maskNode?: unknown; opacityNode?: unknown; colorNode?: unknown };
type Tex = THREE.Texture & { isCompressedTexture?: boolean; isDataTexture?: boolean; isCanvasTexture?: boolean; isRenderTargetTexture?: boolean; isVideoTexture?: boolean };

export const SETTLE = 4;
const BAKED = /light[_ -]?map|light[_ -]?bake|baked[_ -]?light|irradiance|rgbm|rgbe|(^|[^a-z0-9])lm_/i;

export interface Owing { readonly stats: { busy: number; waiting: number }; owes(source: object): boolean }

export interface Left { t: THREE.Texture; offer: Offer }

function reads(m: Mat, slot: string) {
  switch (slot) {
    case 'map': return m.transparent || m.alphaTest > 0 || m.alphaHash || m.alphaToCoverage || m.maskNode || m.opacityNode || m.colorNode || m.blending !== THREE.NormalBlending ? 15 : 7;
    case 'normalMap': return 7;
    case 'emissiveMap': { const r = roleOf(m.name ?? '', { clear: false, extras: m.userData }); return r === 'window' || r === 'lamp' || m.emissiveIntensity > 4 ? 0 : 7; }
    case 'aoMap': return 1;
    case 'roughnessMap': return 2;
    case 'metalnessMap': return 4;
    default: return 0;
  }
}

const plainImage = (t: Tex) => !t.isCompressedTexture && !t.isDataTexture && !t.isCanvasTexture && !t.isRenderTargetTexture && !t.isVideoTexture
  && t.type === THREE.UnsignedByteType && t.format === THREE.RGBAFormat && !t.mipmaps?.length && !t.onUpdate && !t.flipY;

export function leftovers(root: THREE.Object3D, owing?: Owing | null) {
  const found = new Map<Source, { list: Set<THREE.Texture>; mask: number; no: boolean }>(), mats = new Set<Mat>();
  root.traverse((o) => { const m = (o as THREE.Mesh).material; if (m) for (const x of [m].flat()) mats.add(x as Mat); });
  for (const m of mats) {
    for (const slot of Object.keys(m)) {
      const t = (m as unknown as Record<string, Tex | null>)[slot];
      if (t?.isTexture !== true || t.isCompressedTexture) continue;
      let f = found.get(t.source);
      if (!f) found.set(t.source, (f = { list: new Set(), mask: 0, no: !!owing?.owes(t.source) || !!t.userData?.exact || !!t.userData?.keepPixels || BAKED.test(t.name) }));
      const mask = reads(m, slot);
      f.list.add(t); f.mask |= mask;
      if (!mask || !plainImage(t) || BAKED.test(m.name ?? '')) f.no = true;
    }
  }
  const out: Left[] = [];
  for (const f of found.values()) {
    if (f.no) continue;
    const offer: Offer = { fixed: true, mask: f.mask };
    for (const t of f.list) out.push({ t, offer });
  }
  return out;
}

interface Watch { since: number;   left: number }
const watched = new WeakMap<THREE.Object3D, Watch>();

export function packLeftovers(root: THREE.Object3D | null | undefined, now: number, owing?: Owing | null, stages?: Pick<Stages, 'busy'> | null,
  offer: (t: THREE.Texture, o: Offer) => void = compressTexture, on = compressStats.on) {
  if (!root || !on) return;
  let w = watched.get(root);
  if (!w) watched.set(root, (w = { since: now, left: -1 }));
  const left = owing?.stats.waiting ?? 0;
  if (w.left === left && !owing?.stats.busy) return;
  if (owing?.stats.busy || stages?.busy || uploadsOwed()) { w.since = now; w.left = -1; return; }
  if (now - w.since < SETTLE) return;
  w.left = left;
  try { for (const { t, offer: o } of leftovers(root, owing)) offer(t, o); } catch (err) { console.warn('[homes] leftover blocks', err); }
}
