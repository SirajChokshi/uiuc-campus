import type { Item } from '../furnish.ts';
import type { Stage } from '../looks/stage.ts';
import type { Mesher } from '../mesher.ts';

export const RACK = 'swap_kitchen_shelves';
export const TIERS = [0.2, 0.66, 1.12, 1.58];

const STEEL = 0xc4c8cb, EDGE = 0x9da2a6, DARK = 0x4a4e52;

function rack(M: Mesher, { w, h, d, tint }: Item) {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * (w / 2 - 0.02), z = sz * (d / 2 - 0.02);
    M.cyl('metal', STEEL, x, 0.03, z, 0.016, h - 0.03, 0.016, 8);
    M.cyl('paint', DARK, x, 0, z, 0.022, 0.04, 0.022, 8);
  }
  for (const y of TIERS) {
    M.box('metal', STEEL, 0, y - 0.018, 0, w - 0.02, 0.018, d - 0.02);
    M.box('metal', EDGE, 0, y - 0.04, -d / 2 + 0.012, w - 0.02, 0.024, 0.012);
    for (const s of [-1, 1]) M.box('metal', EDGE, s * (w / 2 - 0.014), y - 0.04, 0, 0.012, 0.024, d - 0.02);
  }
  const y = TIERS[0];
  if (tint % 2) {
    for (const s of [-1, 1]) {
      const x = s * w * 0.23;
      M.cyl('metal', 0xb4b8bb, x, y, 0, 0.17, 0.28, 0.17, 16);
      M.cyl('metal', 0xd6d9db, x, y + 0.28, 0, 0.178, 0.015, 0.15, 16);
      M.cyl('paint', DARK, x, y + 0.295, 0, 0.025, 0.025, 0.03, 8);
      for (const k of [-1, 1]) M.box('metal', EDGE, x + k * 0.19, y + 0.22, 0, 0.04, 0.02, 0.1);
    }
  } else {
    for (const s of [-1, 1]) {
      const x = s * w * 0.23, bw = w * 0.4;
      M.soft('gloss', 0xd9d6cc, x, y, 0, bw, 0.3, d - 0.08, 0.03);
      M.soft('gloss', s < 0 ? 0x3f6f9a : 0x9a4a3a, x, y + 0.3, 0, bw + 0.02, 0.035, d - 0.06, 0.03);
    }
  }
}

export function drawFittings(stage: Stage) {
  const { M, plan } = stage;
  for (const it of plan.items) {
    if (it.model || it.kind !== 'custom' || it.src !== RACK) continue;
    M.place(it.x, it.y, it.z, it.yaw);
    rack(M, it);
  }
  M.place();
}
