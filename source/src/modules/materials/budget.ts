export interface Want {
  size: number;
  floor: number;
  weight: number;
  optional: boolean;
  lean?: boolean;
}

export const ormSize = (size: number) => (size >= 512 ? size / 2 : size);
const setBytes = (w: Want, size = w.size) => 4 * (2 * size * size + (w.lean ? ormSize(size) : size) ** 2);

export function fitBudget<T extends Want>(wants: T[], limit: number): number {
  let reserved = 0, total = 0;
  for (const w of wants) if (!w.optional) reserved += setBytes(w, Math.min(w.size, w.floor));
  for (const w of wants.filter((w) => w.optional).sort((a, b) => b.weight - a.weight)) {
    const need = setBytes(w, Math.min(w.size, w.floor));
    if (reserved + need > limit) w.size = 0; else reserved += need;
  }
  for (const w of wants) total += setBytes(w);
  const value = (w: Want) => w.weight / w.size;
  const shrink = (bounded: boolean) => {
    while (total > limit) {
      let pick: T | undefined;
      for (const w of wants) if (w.size > (bounded ? w.floor : 64) && (!pick || value(w) < value(pick))) pick = w;
      if (!pick) return;
      total -= setBytes(pick) - setBytes(pick, pick.size / 2);
      pick.size /= 2;
    }
  };
  shrink(true); shrink(false);
  return total;
}

 
const CLOSE = ['brick_red', 'floor_wood', 'floor_tile_vinyl', 'painted_block', 'polished_concrete', 'sealed_concrete', 'luxury_vinyl_plank'];
const ARRAYED = new Set(['asphalt', 'grass', 'sidewalk', 'pavers', 'gravel', 'dirt', 'mulch', 'sand', 'limestone', 'brick_brown', 'brick_tan', 'sandstone', 'roof_slate', 'roof_shingle', 'roof_membrane', 'siding']);
const FACADES = new Set(['metal_corrugated', 'composite_panel', 'concrete_block', 'painted_brick']);
const PLAIN = new Set(['snow', 'fabric', 'leather', 'plastic']);

export function authoredWant(name: string, tier: 0 | 1 | 2, res: 0 | 1 | 2, indoor: boolean, sizes: number[], floors: number[], cap: number): Want {
  const core = tier === 0, floor = core ? floors[res] : Math.min(256, floors[0]);
  if (PLAIN.has(name)) return { size: sizes[0], floor: floors[0], weight: 1, optional: !core, lean: true };
  const rank = indoor && name.endsWith('_luxury_vinyl_plank') ? CLOSE.indexOf('luxury_vinyl_plank') : CLOSE.indexOf(name), close = rank >= 0;
  let size = sizes[close ? 2 : indoor ? Math.max(res, 1) : core ? res : Math.min(res, 1)];
  if (FACADES.has(name)) return { size: Math.min(sizes[Math.max(res, 1)], cap), floor, weight: 3.5, optional: !core, lean: true };
  if (ARRAYED.has(name)) size = Math.min(size, cap);
  const weight = close ? 7 - rank * 0.3 : core ? (res === 2 ? 3 : 2.5) : indoor ? 3 : tier === 1 ? 1.5 : 1.2;
  return { size, floor, weight, optional: !core, lean: true };
}

export function buildingSize(want: number, count: number, limit: number) {
  let n = want;
  while (n > 256 && count * setBytes({ size: n, floor: n, weight: 1, optional: true, lean: true }) > limit) n /= 2;
  return n;
}
