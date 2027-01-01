import type { Quality } from '../../../core/types.ts';
import type { Skin } from '../material.ts';

const SAMPLES: Partial<Record<Quality, number>> = { high: 8, ultra: 8 };

export function sharpenLivery(skin: Skin, level: number, quality: Quality) {
  const n = level === 0 ? SAMPLES[quality] : undefined;
  if (!n || skin.finish) return;
  for (const t of [skin.map, skin.orm, skin.normal]) if (t && t.anisotropy < n) t.anisotropy = n;
}
