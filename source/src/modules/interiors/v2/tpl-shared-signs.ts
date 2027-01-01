import type { Wayfinding } from '../gen/wayfinding.ts';
import type { PRoom } from '../plan.ts';
import { owns } from './tpl-shared-claims.ts';

export const quiet = new WeakSet<PRoom>();

export function hush(wf: Wayfinding): Wayfinding {
  const mine = (r: PRoom | undefined) => !!r && quiet.has(r) && owns(r), calm = (i: number) => mine(wf.plan.rooms[i]);
  if (!wf.plan.rooms.some(mine)) return wf;
  const dressed = wf.dressed;
  wf.directions = wf.directions.filter((d) => !calm(d.room));
  if (wf.directory && calm(wf.directory.room)) wf.directory = null;
  wf.marks = wf.marks.filter((m) => !calm(m.room) || m.kind === 'exit' || (!m.blade && m.ceil === undefined && m.w <= 1.2)).map((m) => {
    if (!calm(m.room) || m.kind === 'exit' || m.plain) return m;
    const k = Math.min(1, 0.26 / m.h);
    return { ...m, frame: undefined, accent: 0x4a3c30, w: m.w * k, h: m.h * k, y: m.y + (m.h * (1 - k)) / 2 };
  });
  wf.dressed = (r) => !mine(r) && dressed(r);
  return wf;
}
