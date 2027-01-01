import { deckY, type Frame } from '../infra/construction/structure.ts';
import type { InfraPlan } from '../infra/plan.ts';

const SLAB = 0.25, COLUMN = 0.6, BAY = 7.5;
const LEAST_FLOORS = 3, HEAD = 2.4;

const grid = (len: number) => { const n = Math.max(1, Math.round(len / BAY)); return Array.from({ length: n + 1 }, (_, i) => -len / 2 + 0.5 + (i * (len - 1)) / n); };

export function openFrame(p: Pick<InfraPlan, 'box'>, f: Frame, cx: number, cz: number): boolean {
  const i = f.stage === 'concrete' ? f.wings.findIndex((q) => q[0] === cx && q[1] === cz) : -1;
  if (i < 0) return false;
  const [, , w, d] = f.wings[i], side = i > 0, floors = side ? Math.min(f.floors, 4) : f.floors;
  const floor = deckY(f.storey, 0), ceil = deckY(f.storey, 1) - SLAB, roof = deckY(f.storey, floors);
  if (floors < LEAST_FLOORS || ceil - floor < HEAD) return false;
  const cs = Math.cos(f.yaw), sn = Math.sin(f.yaw);
  const box = (x: number, z: number, y0: number, y1: number, bw: number, bd: number) =>
    p.box(f.x + x * cs + z * sn, f.y + y0, f.z - x * sn + z * cs, bw, y1 - y0, bd, f.yaw, 'construction');
  box(cx, cz, -f.drop - 0.5, floor, w, d);
  box(cx, cz, ceil, roof, w, d);
  const kx = Math.min(8, w * 0.3), kz = Math.min(7, d * 0.35);
  if (!side) box(cx, cz, floor, ceil, kx, kz);
  for (const gx of grid(w)) for (const gz of grid(d)) {
    if (!side && Math.abs(gx) < kx / 2 + 1 && Math.abs(gz) < kz / 2 + 1) continue;
    box(cx + gx, cz + gz, floor, ceil, COLUMN, COLUMN);
  }
  return true;
}
