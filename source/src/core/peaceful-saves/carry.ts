import type { XZ } from '../data.ts';
import { allows } from '../peaceful.ts';
import { borrowMayReturn } from '../peaceful-borrow/borrow.ts';
import { calms, moneyOf, readSave, waypointOf, type Flags } from './index.ts';
import { isModeKey, isRec, stripMode } from './mode.ts';
import { isTempName } from './rules.ts';

const taken = new WeakSet<object>();
export const noteTaken = (v: object) => { taken.add(v); };
export const wasTaken = (v: object) => taken.has(v);

interface Ride { kind: string; owner?: string; stolen?: boolean }
interface Carry {
  health?: number; stamina?: number;
  progress?: { money: number; waypoint: XZ | null; flags: Flags };
  ride?: Ride;
}

const OPEN = new Set(['vehicles', 'traffic', 'police', 'veo']);

export function rideMayReturn(r: Ride) {
  if (r.owner && !OPEN.has(r.owner)) return true;
  if (borrowMayReturn(r)) return true;
  if (r.kind === 'police' || r.owner === 'police') return allows('police') && allows('theft');
  return !r.stolen || allows('theft');
}

export function calmCarry<T extends Carry>(c: T): T {
  const r = c as unknown as Record<string, unknown>;
  for (const k of Object.keys(r)) if (isModeKey(k) || (k !== 'health' && k !== 'stamina' && isTempName(k))) delete r[k];
  stripMode(c);
  if (!calms()) return c;
  if (!allows('harm')) { delete c.health; delete c.stamina; }
  if (c.ride && !rideMayReturn(c.ride)) delete c.ride;
  if (isRec(c.progress)) {
    const { save } = readSave({ money: c.progress.money, waypoint: c.progress.waypoint, flags: c.progress.flags });
    c.progress = { money: moneyOf(save.money), waypoint: waypointOf(save.waypoint), flags: (save.flags ?? {}) as Flags };
  }
  return c;
}
