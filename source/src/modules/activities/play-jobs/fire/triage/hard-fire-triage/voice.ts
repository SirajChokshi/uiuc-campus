import type { Crew, SimEvent } from '../../api.ts';
import { noteOf } from '../order.ts';

export function voice(crew: Crew, e: SimEvent) {
  if (e.type !== 'freed' && e.type !== 'fled') return;
  const v = crew.sim.victims[e.who], n = v && noteOf(v), line = e.type === 'freed' ? n?.cheer : n?.groan;
  if (line) crew.shift.chat(v.name, line, -1.5);
}
