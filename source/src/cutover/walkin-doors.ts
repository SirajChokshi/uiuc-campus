
import { doors, gatesOf, insideGateOf, peekOf, tonesOf, type BakedDoor, type DoorLike, type Gate } from '../core/hillclimb/walkin-doors.ts';
import { cut, type Any } from './api.ts';
import { door } from './door.ts';
import { MOST } from './door-geom.ts';
import type { Shell } from './door-shell.ts';
import type { ViewSpec } from './door-view.ts';

export * from '../core/hillclimb/walkin-doors.ts';

export function shellFor(id: string): Shell | null {
  const b = doors()?.building(id);
  return b ? door.shell([...b.shells], { keys: [...b.keys] }) : null;
}

function light(): { day: number; ambient: number } {
  const env = (cut.ctx?.services as Any)?.env, a = env?.uniforms?.ambientColor?.value;
  return { day: env?.daylight?.level ?? 1, ambient: a ? 0.3 * a.x + 0.6 * a.y + 0.1 * a.z : 0.4 };
}

export function viewFor(d: DoorLike & { exit: { id: string; at?: { level: number } } }, o: { windows?: number; shaped?: boolean; pane?: boolean } = {}): (Pick<ViewSpec, 'openings' | 'backing' | 'split'> & { baked: BakedDoor }) | null {
  const D = doors(), b = D?.building(d.spec.id), q = D?.door(d);
  if (!b || !q?.fit) return null;
  const L = light(), peek = q.peeked && d.exit.at ? peekOf(b, d.exit.at.level) : undefined;
  const openings: Gate[] = gatesOf(q, Math.min(MOST - 1, o.windows ?? MOST - 1), { ...L, peek, shaped: o.shaped, pane: o.pane });
  return { baked: q, openings, backing: tonesOf(q, L.day, L.ambient).light, split: { outside: true, inside: q.fit.shut } };
}

export const insideFor = (d: BakedDoor): Gate[] => { const g = insideGateOf(d); return g ? [g] : []; };
