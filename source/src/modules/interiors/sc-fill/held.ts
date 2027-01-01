import type { Door, Plan, PRoom } from '../plan.ts';
import type { Dress } from './spec.ts';

const settled = new WeakMap<PRoom, Dress>();
export const settle = (r: PRoom, d: Dress) => { settled.set(r, d); };

export const roofed = new WeakSet<PRoom>();
export const fillRoofed = (r: PRoom) => roofed.has(r);
export const walled = new WeakSet<PRoom>();
export const fillWalled = (r: PRoom) => walled.has(r);
export const fillFrame = (P: Plan, d: Door | undefined) => (!d || d.b < 0 ? undefined : settled.get(P.rooms[d.a])?.frame ?? settled.get(P.rooms[d.b])?.frame);

interface Scheme { trim: number; dado?: unknown; feature?: unknown; crown?: boolean }
export function yieldShell<T extends { scheme: Scheme }>(r: PRoom, sh: T): T {
  const d = settled.get(r);
  if (!d) return sh;
  const sc = { ...sh.scheme };
  if (d.wall || d.accent !== undefined) sc.feature = undefined;
  if (d.wall || d.wainscot !== undefined) sc.dado = undefined;
  if (d.frame !== undefined || d.trim !== undefined) sc.trim = d.frame ?? d.trim!;
  if (d.accent === null && d.wainscot === null) sc.crown = false;
  return { ...sh, scheme: sc };
}
