


import { Budget, MiB, type Limits } from './budget.ts';

export { Budget, MiB, PATIENCE, TIERS, type Bytes, type Gauge, type Holder, type Level, type Limits, type Phase, type Pool, type Reservation, type Tier } from './budget.ts';
export { LIVE, type Policy } from './policy.ts';

const lim = (cs: number, ch: number, gs: number, gh: number, t: number): Limits => ({
  cpu: { soft: cs * MiB, hard: ch * MiB }, gpu: { soft: gs * MiB, hard: gh * MiB }, total: t * MiB,
});

export const LIMITS = {
  low: lim(1700, 2200, 750, 1000, 2800),
  medium: lim(2400, 3100, 1500, 1800, 4300),
  high: lim(3200, 4100, 2800, 3300, 6500),
  ultra: lim(3700, 4600, 4400, 5100, 8600),
} satisfies Record<string, Limits>;

export const WEBGL_ROOM: Record<keyof typeof LIMITS, [number, number, number]> = {
  low: [1.3, 1.3, 1.3],
  medium: [1.4, 1.3, 1.35],
  high: [1.7, 1.3, 1.5],
  ultra: [1.7, 1.3, 1.5],
};

export function webglLimits(q: keyof typeof LIMITS): Limits {
  const l: Limits = LIMITS[q], [c, g, t] = WEBGL_ROOM[q];
  return { cpu: { soft: l.cpu.soft * c, hard: l.cpu.hard * c }, gpu: { soft: l.gpu.soft * g, hard: l.gpu.hard * g }, total: l.total * t };
}

export const memcap = new Budget(LIMITS.ultra);
