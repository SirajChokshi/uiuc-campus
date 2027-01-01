import type { XZ } from '../../../core/data.ts';
import type { PLink, Plan } from '../plan.ts';

const stands = new WeakMap<PLink, { from: XZ[]; at: XZ; yaw: number }>();

export function holdStand(l: PLink, from: XZ[], at: XZ, yaw: number) { stands.set(l, { from, at, yaw }); }

export function standAt(p: Plan, l: PLink): { at: XZ; yaw: number } | undefined {
  const s = stands.get(l);
  return s && s.from.some((f) => Math.abs(f[0] - l.spot[0]) < 0.01 && Math.abs(f[1] - l.spot[1]) < 0.01) && p.reach[p.grid.idx(s.at[0], s.at[1])] ? s : undefined;
}

const kept = new WeakSet<PLink>();
export function keepPrompt(l: PLink, on = true) { if (on) kept.add(l); else kept.delete(l); }
export const keepsPrompt = (l: PLink) => kept.has(l);
