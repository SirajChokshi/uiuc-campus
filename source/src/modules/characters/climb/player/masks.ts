import * as THREE from 'three/webgpu';
import type { AssetEntry, Assets } from '../../../../core/assets.ts';
import { compressFinal } from '../../../../core/slim/compress-final.ts';
import type { Piece } from '../../authored.ts';
import { heroMask } from '../../hero-cloth.ts';
import type { Tinting } from '../../tint.ts';

export async function shareMask(assets: Assets, e: AssetEntry, level: number, pieces: Piece[], target: Piece, tint: Tinting, calm: boolean) {
  const maps = e.lods?.find((l) => l.level === level)?.maps as Record<string, string> | undefined, atlas = target.material.map?.source;
  for (const q of pieces) {
    if (q === target) continue;
    if (atlas && q.material.map?.source === atlas) { q.mask = target.mask; continue; }
    const path = maps?.[`tint_mask_${q.material.name}`], tex = path && (await assets.texture(path));
    if (!path || !tex) continue;
    const mask = tex.clone(); mask.flipY = false; mask.colorSpace = THREE.NoColorSpace; mask.needsUpdate = true;
    const own = calm ? await heroMask(mask, q.material, tint, q.geometry.userData.metresPerUv ?? 2.5, () => assets.fetch(path).then((r) => (r.ok ? r.blob() : null))) : null;
    q.mask = own ? compressFinal(own) : compressFinal(mask, { mask: 7 });
  }
}
