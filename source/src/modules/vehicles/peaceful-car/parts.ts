import { peaceful } from '../../../core/peaceful.ts';
import { cleanBorrowed } from '../../../core/peaceful-saves/borrowed.ts';
import { contain } from '../../../core/recovery.ts';
import type { Ctx } from '../../../core/types.ts';
import { addPart, peace, type PeacePart } from '../peaceful-own/seam.ts';
import { borrowedPart, borrowMayUse } from './borrowed.ts';
import car from './part.ts';

const found = ((): Record<string, { default?: PeacePart }> => {
  try { return import.meta.glob<{ default?: PeacePart }>('../peaceful-*/part.ts', { eager: true }); } catch { return {}; }
})();

const running: PeacePart[] = [];

export function startPeace(ctx: Ctx, f: unknown, list: readonly (PeacePart | undefined)[] = Object.keys(found).sort().map((k) => found[k].default)) {
  if (!peaceful()) return false;
  borrowMayUse();
  addPart(borrowedPart);
  addPart(car);
  for (const p of list) if (p) addPart(p);
  running.length = 0;
  for (const p of peace.parts) {
    try { p.init(ctx, f); running.push(p); } catch (e) { contain(`[peaceful] ${p.name}`, e); }
  }
  return true;
}

export function updatePeace(dt: number) {
  if (!running.length) return;
  for (const p of running) {
    try { p.update?.(dt); } catch (e) { contain(`[peaceful] ${p.name}`, e); }
  }
}

export function loadPeace(ctx: Ctx, f: { start(): void; lateUpdate(dt: number, alpha: number): void }) {
  if (!peaceful()) { if (ctx.state?.flags) cleanBorrowed(ctx.state.flags); return; }
  const start = f.start.bind(f), late = f.lateUpdate.bind(f);
  f.start = () => { start(); startPeace(ctx, f); };
  f.lateUpdate = (dt, alpha) => { updatePeace(dt); late(dt, alpha); };
}
