import * as THREE from 'three/webgpu';
import { withPixels } from '../../../../core/shared-images.ts';
import { openLine, type Line } from '../../cabinfit/line.ts';
import { FINGER, HAND, type ArmAsset } from './asset.ts';
import { formOf, type Form } from './fold.ts';
import { PORE_BYTES } from './pores.ts';
import { finish, type Done, type Job, type Kind } from './pixels.ts';

export interface Maps {
  color: THREE.Texture; normal: THREE.Texture; orm: THREE.Texture; skin: THREE.Color; rough: number; spread?: number; nails: boolean; bytes: number;
  faint?: number; roughSpread?: number; depth?: number;
  form?: Form;
}

const solid = (r: number, g: number, b: number, srgb = false) => {
  const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
};

function canBlock(r: THREE.WebGPURenderer | undefined) {
  if (!r || typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') return false;
  try { return !!r.hasFeature?.('texture-compression-bc'); } catch { return false; }
}
const pow2 = (v: number) => 2 ** Math.round(Math.log2(Math.max(v, 4)));

function probes(a: ArmAsset) {
  const out: number[] = [], n = a.pos.length / 3, step = Math.max(1, Math.floor(n / 6000));
  for (let i = 0; i < n; i += step) {
    const z = a.pos[i * 3 + 2];
    if (z > -0.02 || z < a.rest[FINGER + 3].z || a.nrm[i * 3 + 1] < 0.7) continue;
    let w = 0;
    for (let c = 0; c < 4; c++) if (a.bones[i * 4 + c] === HAND) w += a.weights[i * 4 + c];
    if (w > 0.5) out.push(a.uv[i * 2], a.uv[i * 2 + 1]);
  }
  if (!out.length) for (let i = 0; i < n; i += Math.max(1, n >> 8)) out.push(a.uv[i * 2], a.uv[i * 2 + 1]);
  return Float32Array.from(out);
}

type Img = CanvasImageSource & { width: number; height: number };

export async function loadMaps(a: ArmAsset, r: THREE.WebGPURenderer | undefined, quality: string): Promise<Maps> {
  const m = a.material, blocks = canBlock(r), probe = probes(a);
  const low = quality === 'low', big = blocks && !low && quality !== 'medium' ? 2048 : 1024;
  let line: Line<Job, Done> | null = null, next = 0;
  const waiting = new Map<number, (d: Done | null) => void>();
  if (blocks) {
    line = openLine<Job, Done>(() => new Worker(new URL('./pixels-worker.ts', import.meta.url), { type: 'module' }));
    line?.listen((d) => { waiting.get(d.id)?.(d); waiting.delete(d.id); }, () => { line = null; for (const w of waiting.values()) w(null); waiting.clear(); });
  }
  let bytes = quality === 'high' || quality === 'ultra' ? PORE_BYTES : 0;
  const one = async (t: THREE.Texture | null | undefined, kind: Kind, cap: number): Promise<{ tex: THREE.Texture; stat: number[] } | null> => {
    const img = (t?.source?.data ?? t?.image) as Img | undefined;
    if (!t || !img?.width || typeof document === 'undefined') return null;
    try {
      return await withPixels(t.source, img as ImageBitmap, async (src) => {
        const size = Math.min(cap, pow2(Math.max(src.width, src.height)));
        const job = { id: next++, kind, size, blocks: !!line, probe, nails: !a.mask };
        let done: Done | null = null;
        if (line) {
          const copy = await createImageBitmap(src);
          const l = line as Line<Job, Done> | null;
          if (l) done = await new Promise<Done | null>((ok) => {
            const late = setTimeout(() => { waiting.delete(job.id); ok(null); }, 20000);
            waiting.set(job.id, (d) => { clearTimeout(late); ok(d); });
            l.send({ ...job, image: copy }, [copy as unknown as ArrayBuffer]);
          });
        }
        if (!done?.levels) {
          const S = Math.min(size, kind === 'orm' ? 512 : 1024), c = document.createElement('canvas');
          c.width = c.height = S;
          const g = c.getContext('2d', { willReadFrequently: true })!;
          g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, S, S);
          const px = g.getImageData(0, 0, S, S).data;
          done = finish({ ...job, size: S, blocks: false }, new Uint8Array(px.buffer, px.byteOffset, px.byteLength));
        }
        const L = done.levels!, S = L[0].width;
        let tex: THREE.Texture;
        if (done.blocks) {
          tex = new THREE.CompressedTexture(L as unknown as THREE.CompressedTextureMipmap[], S, S, THREE.RGBA_BPTC_Format as THREE.CompressedPixelFormat, THREE.UnsignedByteType);
          tex.generateMipmaps = false; bytes += L.reduce((s, l) => s + l.data.byteLength, 0);
        } else {
          tex = new THREE.DataTexture(L[0].data, S, S, THREE.RGBAFormat, THREE.UnsignedByteType);
          tex.generateMipmaps = true; bytes += (S * S * 16) / 3;
        }
        tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.flipY = false;
        tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping; tex.anisotropy = low ? 1 : 8;
        tex.colorSpace = kind === 'color' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        tex.needsUpdate = true;
        return { tex, stat: done.stat };
      });
    } catch (err) { console.warn('characters: first-person arm texture', err); return null; }
  };
  const [c, n, o] = await Promise.all([one(m.map, 'color', big), one(m.normalMap, 'normal', big), one(m.roughnessMap ?? m.aoMap, 'orm', 512)]);
  (line as Line<Job, Done> | null)?.close();
  const given = a.meta.skin, skin = new THREE.Color(0.57, 0.31, 0.23);
  if (Array.isArray(given) && given.length >= 3 && given.every((v) => v > 0.005 && v <= 1)) skin.setRGB(given[0], given[1], given[2]);
  else if (c && c.stat[0] > 0.005) skin.setRGB(c.stat[0], c.stat[1], c.stat[2]);
  let color = c?.tex;
  if (!color) { const s = skin.clone().convertLinearToSRGB(); color = solid(s.r * 255, s.g * 255, s.b * 255, true); }
  return { color, normal: n?.tex ?? solid(128, 128, 255), orm: o?.tex ?? solid(255, 140, 0), skin, rough: o ? o.stat[0] : 0.55, spread: c ? c.stat[3] : 1, nails: !!o?.stat[1], bytes,
    faint: n?.stat[1] ?? 1, roughSpread: o?.stat[2] ?? 0.05, depth: o?.stat[3] ?? 0, form: formOf(a) };
}
