import { borrowMayReturn, borrowing } from '../peaceful-borrow/borrow.ts';
import { isRec } from './mode.ts';
import type { Flag } from './rules.ts';

export const BORROWED_KEY = 'vehicles.borrowed';
export const BORROWED_MOST = 6;
const KINDS = new Set(['sedan', 'hatchback', 'suv', 'pickup', 'van', 'sports', 'taxi', 'police', 'ambulance', 'firetruck', 'bus', 'truck', 'bike', 'scooter']);
const LENDERS = new Set(['own', 'garage', 'player', 'rental', 'veo', 'activities']);

export interface SavedBorrow {
  borrowed: true; kind: string; owner: string; x: number; y: number; z: number; yaw: number; health: number;
  model?: string; color?: string; spot?: string; seated?: true; w?: number; l?: number;
}

interface Keeper { write(): void; reload(): void; carry(r: SavedBorrow): void }
interface Holder { flags: Record<string, Flag>; save?(): void; reset?(): void }
const keepers = new WeakMap<object, Keeper>(), watched = new WeakMap<object, { flags: object }>();
const spots = new WeakMap<object, string>();
export const borrowFrom = (v: object, spot: string | null | undefined) => { if (spot) spots.set(v, spot); };
export const borrowSpot = (v: object) => spots.get(v);
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const size = (v: unknown) => (num(v) && v > 0.2 && v < 30 ? v : undefined);
const str = (v: unknown) => (typeof v === 'string' && v.length > 0 && v.length < 200 ? v : undefined);

export function readOneBorrow(r: unknown): SavedBorrow | null {
  if (!isRec(r) || r.borrowed !== true || !borrowMayReturn({ stolen: !!r.stolen })) return null;
  const { kind, owner, x, y, z, yaw, health } = r;
  if (typeof kind !== 'string' || !KINDS.has(kind) || !str(owner) || LENDERS.has(owner as string)) return null;
  if (!num(x) || !num(y) || !num(z) || !num(yaw)) return null;
  const model = str(r.model), color = str(r.color), spot = str(r.spot), w = size(r.w), l = size(r.l);
  return {
    borrowed: true, kind, owner: owner as string, x, y, z, yaw, health: num(health) && health > 0 ? Math.min(100, health) : 100,
    ...(model && { model }), ...(color && { color }), ...(spot && { spot }), ...(r.seated === true && { seated: true as const }), ...(w && l && { w, l }),
  };
}

export function readBorrowed(flags: Record<string, Flag> | undefined): SavedBorrow[] {
  const raw = flags?.[BORROWED_KEY];
  if (!borrowing() || typeof raw !== 'string') return [];
  let list: unknown;
  try { list = JSON.parse(raw); } catch { return []; }
  if (!Array.isArray(list)) return [];
  const out: SavedBorrow[] = [];
  let seated = false;
  for (const r of list) {
    const b = readOneBorrow(r);
    if (!b) continue;
    if (b.seated) { if (seated) delete b.seated; seated = true; }
    out.push(b);
    if (out.length >= BORROWED_MOST) break;
  }
  return out;
}

export function writeBorrowed(flags: Record<string, Flag>, list: readonly SavedBorrow[]) {
  if (borrowing() && list.length) flags[BORROWED_KEY] = JSON.stringify(list.slice(0, BORROWED_MOST));
  else delete flags[BORROWED_KEY];
}

export function cleanBorrowed(flags: Record<string, Flag>) {
  if (BORROWED_KEY in flags) writeBorrowed(flags, readBorrowed(flags));
}

export function keepBorrowed(s: Holder, k: Keeper) {
  keepers.set(s, k);
  if (isRec(s.flags)) cleanBorrowed(s.flags);
  const was = watched.get(s);
  if (was) { was.flags = s.flags; return; }
  watched.set(s, { flags: s.flags });
  const save = s.save, reset = s.reset;
  if (typeof save === 'function') s.save = function (this: Holder) { beforeBorrowedSave(s); save.call(this); };
  if (typeof reset === 'function') s.reset = function (this: Holder) { reset.call(this); borrowedReloaded(s); };
}
export function borrowedSynced(s: Holder) {
  const w = watched.get(s);
  if (w && w.flags !== s.flags) borrowedReloaded(s);
}
export function beforeBorrowedSave(s: Holder) {
  borrowedSynced(s);
  keepers.get(s)?.write();
  if (isRec(s.flags)) cleanBorrowed(s.flags);
}
export function borrowedReloaded(s: Holder) {
  if (isRec(s.flags)) cleanBorrowed(s.flags);
  const w = watched.get(s);
  if (w) w.flags = s.flags;
  keepers.get(s)?.reload();
}
export function carryBorrowed(s: Holder, r: SavedBorrow) {
  borrowedSynced(s);
  const k = keepers.get(s);
  k?.carry(r);
  return !!k;
}
