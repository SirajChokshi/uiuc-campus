import { F, Kit } from './civic-kit.ts';

const STONE = 0xb9b0a0, BRONZE = 0x6a5236;

export const SPOUT = 2.4;
export function fountain(k: Kit, r: number) {
  const seg = Math.min(64, Math.round(32 + r * 6)) & ~1, w = 0.36, y = 0.52;
  k.use(F.stone, STONE);
  k.lathe([[r, -0.4], [r, 0.1], [r - 0.02, 0.12], [r - 0.04, 0.14], [r - 0.04, y - 0.14], [r, y - 0.1], [r + 0.03, y - 0.08], [r + 0.03, y - 0.02], [r, y], [r - w, y], [r - w - 0.02, y - 0.02], [r - w - 0.02, 0.25]], 0, 0, 0, { seg });
  k.use(F.water, 0x2c4a52).lathe([[r - w - 0.01, 0.4], [0, 0.4]], 0, 0, 0, { seg });
  const b = Math.min(1.6, r * 0.36);
  k.use(F.stone, STONE).lathe([[b * 0.5, 0.3], [b * 0.5, 0.55], [b * 0.4, 0.6], [b * 0.28, 0.8], [b * 0.3, 0.95], [b * 0.22, 1.2], [b * 0.3, 1.35]], 0, 0, 0, { seg: 24, flute: [10, 0.08] });
  k.lathe([[b * 0.25, 1.33], [b * 0.6, 1.45], [b * 0.95, 1.62], [b * 1.03, 1.68], [b, 1.72], [b * 0.92, 1.72], [b * 0.85, 1.62]], 0, 0, 0, { seg: 32 });
  k.use(F.water, 0x2c4a52).lathe([[b * 0.9, 1.68], [0, 1.68]], 0, 0, 0, { seg: 32 });
  k.use(F.stone, STONE).lathe([[b * 0.2, 1.6], [b * 0.14, 1.8], [b * 0.16, 1.95], [b * 0.1, 2.2], [b * 0.18, 2.28], [b * 0.15, 2.33], [0, 2.33]]);
  k.use(F.bronze, BRONZE).cyl(0, 2.33, 0, 0.04, 0.08, 0.025);
}
export function jetNozzle(k: Kit) { k.use(F.steel, 0x9a9a9a).cyl(0, -0.05, 0, 0.12, 0.065); k.use(F.rubber, 0x111111).cyl(0, 0.015, 0, 0.04, 0.003); }
