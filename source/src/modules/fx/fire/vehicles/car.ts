import type { Pane } from './hull.ts';
import { Kit, clamp, type Fit } from './kit.ts';
import { CABIN, REAR } from './spread.ts';

function joined(list: Pane[]): Pane | null {
  if (!list.length) return null;
  let z0 = 1e3, z1 = -1e3, y0 = 1e3, y1 = -1e3, x = 0;
  for (const p of list) {
    z0 = Math.min(z0, p.z - p.width / 2); z1 = Math.max(z1, p.z + p.width / 2);
    y0 = Math.min(y0, p.y - p.height / 2); y1 = Math.max(y1, p.y + p.height / 2);
    x += p.x / list.length;
  }
  return { ...list[0], x, y: (y0 + y1) / 2, z: (z0 + z1) / 2, width: z1 - z0, height: y1 - y0 };
}

export function cabin(k: Kit) {
  const { H, rep } = k.f, first = k.f.bias < 0 ? -1 : 1;
  const screen = H.panes.find((p) => p.nz < 0), seat = k.f.v.seat;
  const inner = Math.min(1.6, Math.max(0.6, H.tail - H.brow + 0.3));
  k.seats(Math.min(H.belt - 0.05, (seat?.y ?? H.belt - 0.4) + 0.3), H.brow + inner / 2 - 0.1, k.f.v.size.x * 0.6, inner, CABIN + 0.01);
  if (screen) (k.window({ ...screen, z: screen.z - screen.slope * 0.15, y: screen.y - screen.height * 0.15, width: screen.width * 0.8, slope: screen.slope * 0.7 }, CABIN, 0.8, 1));
  for (const s of [first, -first]) {
    const p = joined(H.panes.filter((q) => q.nx === s));
    if (!p) continue;
    const w = Math.min(1, p.width * 0.6), z = p.z - (p.width - w) * 0.3, c = CABIN + (s === first ? 0.04 : 0.08);
    const gone = s < 0 ? rep?.parts.doorFL === 'gone' : rep?.parts.doorFR === 'gone';
    (gone ? k.side('window', s, p.y, z, w, p.height, c, 1, 0, 1) : k.window({ ...p, z, width: w }, c, 1, 1));
  }
}

export function carPatches(f: Fit) {
  const k = new Kit(f), { H, v, rep } = f, hw = v.size.x / 2;
  const lip = H.hood ? H.hood.lip + 0.02 : H.nose + 0.12, cowl = H.hood ? H.hood.cowl - 0.02 : H.cowl - 0.06, hood = cowl - lip > 0.45, half = H.hood ? H.hood.half - 0.03 : hw * 0.72;
  const lipY = k.top(0, lip + 0.1, H.belt * 0.85), lost = rep?.parts.hood === 'gone', loose = rep?.parts.hood === 'loose';
  const first = f.bias < 0 ? -1 : 1;

  if (hood) {
    const l = cowl - lip, front = Math.min(half, k.flank(1, lipY - 0.12, lip + 0.1) * 0.85);
    k.run(first * half * 0.8, cowl - 0.08, -first * half * 0.8, cowl - 0.08, 0, 0.55, 1.3);
    k.run(first * half * 0.8, cowl - 0.1, first * front * 0.8, lip + 0.2, 0.05, 0.5, 1.15, first);
    k.run(-first * half * 0.8, cowl - 0.1, -first * front * 0.8, lip + 0.2, 0.55, 0.9, 1.15, -first);
    const open = lost || loose ? 0 : 0.02;
    for (const i of [1, 0]) {
      const b = k.area('bay', 0, lip + l * (0.36 + i * 0.34), (i ? half : (half + front) / 2) * 1.6, l * 0.5, open + (1 - i) * 0.02, lost ? 1.3 : 1.2, 1, 1, lost ? 0.12 : 0);
      if (lost || loose) k.licks(b, (lost ? 0.1 : 0.5) + (1 - i) * 0.2);
    }
  } else {
    k.licks(k.area('bay', 0, lip + 0.3, half * 1.8, 0.6, 0.05, 1.1, 1, 1), 0.2);
  }
  const g = k.face('grille', -1, f.bias * 0.1, clamp(lipY * 0.72, 0.4, 1.1), hw * 0.5, 0.2, 0, 0.5, 1, 0.8);
  if (!hood) k.licks(g, 0);

  cabin(k);
  rear(k);
}

export function rear(k: Kit) {
  const { H, rep, v } = k.f, hw = v.size.x / 2, boot = H.stern - 0.1 - H.deck, back = H.panes.find((p) => p.nz > 0);
  const end = Math.max(H.brow, ...k.f.out.filter((p) => p.part === 'window' && p.side).map((p) => p.at.z + p.width / 2));
  if (H.deck - end > 1.2) for (const s of [-1, 1]) (k.side('rear', s, H.belt + 0.3, (end + H.deck) / 2, H.deck - end - 0.4, 0.4, REAR, 0.6, 0, 0.8));
  for (const w of H.wheels.slice(-2)) (k.arch(w, REAR, 0.7, 0.6)).part = 'rear';
  if (back) (k.window({ ...back, width: back.width * 0.7 }, REAR, 0.6, 0.9)).part = 'rear';
  if (boot > 0.3) (k.area('rear', 0, H.deck + boot / 2 - 0.1, hw * 1.1, boot, REAR + 0.03, 0.7, 0, 0.9, rep?.parts.trunk === 'gone' ? 0.15 : 0));
  else if (!back) (k.face('rear', 1, 0, clamp(H.belt * 0.7, 0.5, 1.2), hw, 0.4, REAR, 0.7, 0, 0.9));
}
