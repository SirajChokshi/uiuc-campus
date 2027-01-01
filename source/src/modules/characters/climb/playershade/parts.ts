import type * as THREE from 'three/webgpu';
import { SURF } from '../../roles.ts';
import { hasControl } from '../../spec.ts';
import { lifeOf } from '../hands/life.ts';
import { isFabric } from '../shade/fabric.ts';

export type Makeup = 'cloth' | 'face' | 'limb' | 'hand' | 'mixed' | 'whole';

const NECK = 0.26;

const known = new WeakMap<object, Makeup>();

export function makeupOf(geo: THREE.BufferGeometry, src: THREE.MeshStandardMaterial): Makeup {
  const had = known.get(geo.attributes);
  if (had) return had;
  const m = read(geo, src);
  known.set(geo.attributes, m);
  return m;
}

function read(geo: THREE.BufferGeometry, src: THREE.MeshStandardMaterial): Makeup {
  const S = geo.attributes.aSurf, P = geo.attributes.position, d = geo.userData;
  if (!S || !P || S.itemSize !== 4 || !S.count || d.surf !== 'body' || !d.surfAuthored) return 'whole';
  if (!(hasControl(src.userData) && src.roughnessMap) && (src.metalness ?? 0) > 0) return 'whole';
  let cloth = 0, hard = 0, skin = 0, hair = 0, top = -Infinity;
  for (let i = 0; i < S.count; i++) {
    const k = Math.round(S.getX(i));
    if (k === SURF.eye) return 'whole';
    if (k === SURF.skin) skin++; else if (k === SURF.hair) hair++; else if (k === SURF.hard) hard++; else if (isFabric(k)) cloth++; else return 'whole';
    top = Math.max(top, P.getY(i));
  }
  if (cloth === S.count) return 'cloth';
  if (skin && !cloth && !hair) {
    const nose = (d.face?.nose?.y as number | undefined) ?? 1.6;
    return !hard && top < nose - NECK ? (lifeOf(src) ? 'hand' : 'limb') : 'face';
  }
  return 'mixed';
}
