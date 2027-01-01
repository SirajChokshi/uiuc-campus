import type { Ctx } from '../../../core/types.ts';
import { text, type Nav } from '../dom.ts';
import { guarded, skyNote } from './skyhold.ts';

export function holdSky(n: Nav, S: Ctx['services']) {
  const first = skyNote(S), note = text('div', 'gc-current ks-sky', first), rows: number[] = [];
  const tell = (t: string) => {
    note.textContent = t; note.hidden = !t;
    for (const i of rows) n.items[i]?.el.classList.toggle('ks-held', !!t);
  };
  note.hidden = !first;
  note.setAttribute('role', 'status');
  if (S.env) n.note(note);
  return (adjust: (d: number) => void) => {
    rows.push(n.items.length);
    queueMicrotask(() => tell(skyNote(S)));
    return guarded(S, adjust, tell);
  };
}
