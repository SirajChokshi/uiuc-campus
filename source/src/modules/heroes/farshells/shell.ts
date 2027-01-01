import * as THREE from 'three/webgpu';
import type { Quality } from '../../../core/types.ts';
import { cutPrepared } from '../inset.ts';
import type { Look, Prepared } from '../model.ts';
import { singleMB, type Textures } from '../textures.ts';
import { drop, dropLoaded, shrink, type Loaded } from './load.ts';
import { dressShell } from './look.ts';
import type { Listed } from './table.ts';

const MIB = 1048576;
const ROOM: Record<'packed' | 'plain', Record<Quality, number>> = {
  packed: { low: 0.15, medium: 0.6, high: 4, ultra: 4 },
  plain: { low: 0.4, medium: 1, high: 2, ultra: 2.6 },
};
const PACKED = 2 / 3, PLAIN = 16 / 3;

type Size = [number, number];
const sizeOf = (t: THREE.Texture): Size => { const i = t.image as { width?: number; height?: number } | null; return [i?.width ?? 0, i?.height ?? 0]; };

export function fitSizes(sizes: Size[], room: number, each: number): Size[] {
  const texels = sizes.reduce((s, [w, h]) => s + w * h, 0), k = Math.min(1, Math.sqrt((room * MIB) / (texels * each || 1)));
  if (k > 0.97) return sizes;
  return sizes.map(([w, h]) => [Math.max(4, Math.floor((w * k) / 4) * 4), Math.max(4, Math.floor((h * k) / 4) * 4)]);
}

const packs = (t: Textures | undefined) => !!t && t.scale(2, false) < 0.5;
const tier = (q: Quality): Quality => (ROOM.packed[q] ? q : 'high');
const most = (q: Quality, packed: boolean) => ROOM[packed ? 'packed' : 'plain'][tier(q)];

export function fullMB(e: Listed, q: Quality, t: Textures | undefined) {
  const packed = packs(t), texels = e.texels && e.texels > 0 ? e.texels : 1024 * 1024 * 1.56;
  return Math.min(most(q, packed), (texels * (packed ? PACKED : PLAIN)) / MIB);
}

export function imageMB(t: THREE.Texture) {
  const own = singleMB(t);
  if (own !== undefined) return own;
  const c = t as THREE.CompressedTexture;
  if (c.isCompressedTexture && c.mipmaps?.length) return (c.mipmaps as unknown as { data: ArrayBufferView }[]).reduce((a, m) => a + m.data.byteLength, 0) / MIB;
  const [w, h] = sizeOf(t);
  return (w * h * 4 * (t.generateMipmaps ? 4 / 3 : 1)) / MIB;
}

async function fitTo(list: THREE.Texture[], room: number, each: number) {
  const to = fitSizes(list.map(sizeOf), room, each);
  for (const [i, t] of list.entries()) await shrink(t, to[i][0], to[i][1]);
}

export async function makeShell(old: Prepared, s: Loaded, L: Look, room = Infinity): Promise<Prepared> {
  const made = new Set<THREE.BufferGeometry>();
  let m: THREE.MeshStandardNodeMaterial | undefined, undress: (() => void) | undefined, freed = false;
  const object = new THREE.Group();
  const free = () => {
    if (freed) return;
    freed = true;
    object.removeFromParent();
    for (const q of made) q.dispose();
    m?.dispose(); undress?.(); dropLoaded(s);
  };
  try {
    const { head, geo } = s;
    if (!head || !geo?.idx?.length) throw new Error('empty bake');
    const g = new THREE.BufferGeometry();
    made.add(g);
    g.setAttribute('position', new THREE.BufferAttribute(geo.pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(geo.nrm, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(geo.uv, 2));
    g.setIndex(new THREE.BufferAttribute(head.verts <= 65535 ? Uint16Array.from(geo.idx) : geo.idx, 1));
    g.computeBoundingBox(); g.computeBoundingSphere();

    const q: Quality = ROOM.packed[L.quality] ? L.quality : 'high', packed = packs(L.textures);
    const list = s.mask ? [s.albedo, s.mask] : [s.albedo];
    await fitTo(list, Math.min(room, most(q, packed)), packed ? PACKED : PLAIN);
    m = new THREE.MeshStandardNodeMaterial({ name: 'farshell', map: s.albedo, roughness: head.rough, metalness: 0, side: head.twoSided ? THREE.DoubleSide : THREE.FrontSide });
    if (s.mask) { m.emissiveMap = s.mask; m.emissive.setRGB(head.glow[0], head.glow[1], head.glow[2]); }
    undress = await L.textures?.dress([m], false);
    const left = [m.map, m.emissiveMap].filter((t): t is THREE.Texture => !!t && !(t as THREE.CompressedTexture).isCompressedTexture);
    if (packed && left.length) await fitTo(left, Math.min(room, most(q, false)), PLAIN);
    const images = new Map<object, number>();
    for (const t of [m.map, m.emissiveMap]) if (t) { t.anisotropy = q === 'low' ? 2 : q === 'medium' ? 4 : 8; images.set(t.source, imageMB(t)); }
    if (m.map !== s.albedo) drop(s.albedo);
    if (s.mask && m.emissiveMap !== s.mask) drop(s.mask);
    dressShell(m, L.night, { seed: L.seed, cell: (L.spec.windows && L.spec.windows.cell) || undefined, crisp: s.crisp });

    const mesh = new THREE.Mesh(g, m);
    mesh.name = 'farshell'; mesh.matrixAutoUpdate = false; mesh.receiveShadow = true; mesh.castShadow = false;
    object.matrixAutoUpdate = false; object.add(mesh);
    if (L.cuts?.length) cutPrepared(object, L.cuts, L.spec.origin, made);
    object.updateMatrixWorld(true);
    const now = mesh.geometry as THREE.BufferGeometry, tris = Math.floor((now.index?.count ?? 0) / 3);
    if (!tris) throw new Error('empty bake');
    return {
      object, tris, calls: 1, mb: (now.attributes.position.count * 32 + (now.index?.array.byteLength ?? 0)) / MIB, images,
      casters: old.casters.length ? [mesh] : [], shadow: old.shadow, lamps: old.lamps, box: new THREE.Box3().setFromObject(object),
      dispose: free,
    };
  } catch (err) { free(); throw err; }
}
