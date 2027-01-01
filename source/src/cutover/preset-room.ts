
import { memcap, MiB, type Budget, type Limits } from '../core/memcap/index.ts';
import type { Preset } from './preset.ts';

export const ROOM: Record<Preset, number> = { high: 400, medium: 650, low: 0 };

export function widened(l: Limits, p: Preset): Limits {
  const n = ROOM[p] * MiB;
  return n ? { cpu: l.cpu, gpu: { soft: l.gpu.soft + n, hard: l.gpu.hard + n }, total: l.total + n } : l;
}

export function makeRoom(p: Preset | null, params: URLSearchParams, B: Budget = memcap) {
  if (!p || !B.active || params.has('memcap')) return;
  B.limits = widened(B.limits, p);
}
