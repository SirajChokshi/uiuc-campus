import type { XZ } from '../../../core/data.ts';
import { companions } from '../companions/api.ts';
import { over } from '../peaceful-missions/over.ts';

interface Counters { goal?(s: unknown): unknown; describe?(s: unknown, o: unknown): void; update?(dt: number): void; t?: number; way?: unknown; lead?: unknown }
interface World {
  placed?: Counters;
  sites?: { solidAt?(x: number, z: number): { id: string } | null | undefined };
}

export function leadInside(w: World, lead: XZ): { buildingId: string; y?: number } | null {
  const b = w.sites?.solidAt?.(lead[0], lead[1]);
  if (!b) return null;
  let y: number | undefined;
  for (const c of companions()) {
    const p = c.at();
    if (p && !c.with() && Math.hypot(p.x - lead[0], p.z - lead[1]) < 3) { y = p.y; break; }
  }
  return y === undefined ? { buildingId: b.id } : { buildingId: b.id, y };
}

const wrapped = new WeakSet<object>();

export function yieldCounters(w: World, leading: () => boolean) {
  const p = w.placed;
  if (!p?.goal || wrapped.has(p)) return;
  wrapped.add(p);
  let telling = false, was = false;
  over<(s: unknown) => unknown>(p, 'goal', (f) => (s) => (!telling && leading() ? null : f()?.call(p, s)));
  if (p.describe) over<(s: unknown, o: unknown) => void>(p, 'describe', (f) => (s, o) => {
    telling = true;
    try { f()?.call(p, s, o); } finally { telling = false; }
  });
  if (p.update) over<(dt: number) => void>(p, 'update', (f) => (dt) => {
    const now = leading();
    if (now !== was) { was = now; p.t = 0; if (now) p.way = null; }
    f()?.call(p, dt);
  });
}
