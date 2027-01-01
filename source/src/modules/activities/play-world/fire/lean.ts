import type { XZ } from '../../../../core/data.ts';

export const lean: {   shun: readonly XZ[];   seen: ((p: XZ) => boolean) | null } = { shun: [], seen: null };

export const unseenLean = (ask: { from: XZ; home?: XZ; rough?: boolean }, at: XZ) =>
  lean.seen && !ask.rough && ask.home && ask.home[0] === ask.from[0] && ask.home[1] === ask.from[1] && lean.seen(at) ? 0.08 : 1;

export function hideFirst(ask: { from: XZ; home?: XZ; rough?: boolean }, list: XZ[], n: number) {
  if (!lean.seen) return;
  const by = (a: XZ, b: XZ) => unseenLean(ask, b) - unseenLean(ask, a);
  list.splice(0, list.length, ...list.slice(0, n).sort(by), ...list.slice(n).sort(by));
}

const owned = new WeakSet<object>();
export const own = (sh: object) => { owned.add(sh); };
export const inWorld = (sh: object | undefined) => !!sh && owned.has(sh);
