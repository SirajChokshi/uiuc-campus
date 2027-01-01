import '../../police/api.ts';
import type { Arena } from '../brawl/api.ts';
import type { Fighter } from '../melee/api.ts';
import type { FrameView } from '../melee/frame.ts';

const cop = (f: Pick<Fighter, 'state' | 'body'> | null) => !!f?.body?.officer;

export function chased(m: FrameView & Partial<Pick<Arena, 'world'>>) {
  if ((m.world?.services?.police?.level ?? 0) > 0 || cop(m.target)) return true;
  for (const f of m.hostile) if (cop(f)) return true;
  return false;
}
