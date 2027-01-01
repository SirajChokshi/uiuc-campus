export interface Candidate {
  x: number; z: number; radius: number;
  lim: [number, number, number];
  cost: [number, number, number];
  minor: boolean;
  cur: number;
  d: number;
  want: number;
}

export const QUALITY: Record<string, number> = { low: 0.6, medium: 0.8, high: 1, ultra: 1.4 };

export interface Budget { near: number; total: number; count: number }
export const BUDGET: Record<string, Budget> = {
  low: { near: 140000, total: 170000, count: 12 },
  medium: { near: 185000, total: 230000, count: 16 },
  high: { near: 220000, total: 275000, count: 20 },
  ultra: { near: 320000, total: 420000, count: 28 },
};

export function limits(quality: number, range: number | undefined, district: boolean, size: number): [number, number, number] {
  if (!district) { const r = quality * (range ?? 1); return [160 * r, 550 * r, 3200 * Math.max(r, 0.5)]; }
  const r = quality * (range ?? Math.min(0.9, Math.max(0.65, size / 50)));
  return [150 * r, 400 * r, Math.min(2400, Math.max(900, size * 45 * (range ?? 1))) * Math.max(quality, 0.6)];
}

export const estimate = (far: number): [number, number, number] => [far * 20, far * 5, far];

export function choose<T extends Candidate>(list: T[], x: number, z: number, budget: Budget): T[] {
  for (const c of list) {
    c.d = Math.max(0, Math.hypot(x - c.x, z - c.z) - c.radius * 0.7);
    let w = c.lim.findIndex((v) => c.d < v);
    if (c.cur >= 0 && (w < 0 || w > c.cur) && c.d < c.lim[c.cur] * 1.12) w = c.cur;
    c.want = w;
  }
  const order = list.slice().sort((a, b) => a.d - b.d);
  const held = (c: T) => c.cur >= 0 && c.cur <= c.want;
  const ranked = order.filter((c) => c.want === 0 || c.want === 1)
    .map((c, i) => ({ c, k: !i ? 0 : (c.d + 30) * (c.minor ? 2.5 : 1) * (held(c) ? 0.85 : 1) })).sort((a, b) => a.k - b.k);
  let used = 0, count = 0;
  for (const lod of [0, 1]) for (const { c } of ranked) {
    if (c.want !== lod) continue;
    const room = (lod ? budget.total : budget.near) * (held(c) ? 1.1 : 1);
    if ((used + c.cost[lod] <= room && count < budget.count) || c === ranked[0].c) { used += c.cost[lod]; count++; } else c.want = lod + 1;
  }
  return order;
}
