import { now } from '../../../core/keys/prompt.ts';
import { fresh, hints, teach, type Teach } from '../../skate/keys-skate/hints.ts';
import { capsFor, seated } from '../../skate/keys-skate/moves.ts';
import { peaceful } from '../../../core/peaceful.ts';
import { skateRows } from '../peaceful-offers/hints.ts';
import { calm } from '../peaceful-offers/words.ts';

type Hint = [string[], string[], string];

const JUMP = teach('ollie', 'Ollie');
const HOP = teach('trick', 'Press beside a ledge or rail');
const MANUAL = teach('manual', 'Hold to manual');
const LINKS = [teach('manual', 'Hold to link with a manual'), teach('ollie', 'Jump out of it')];
const inAir = (t: Teach) => [JUMP, t];
const oneKey = () => capsFor('manual', now.pad).join() === capsFor('trick', now.pad).join();

const CALLS: Record<string, Teach[] | (() => Teach[])> = {
  ollie: [JUMP],
  flip: inAir(teach('trick', 'Flip in the air')),
  manual: [teach('push', 'Get rolling'), MANUAL],
  grind: [HOP],
  grab: inAir(teach('grab', 'Press in the air to grab')),
  spin: inAir(teach('spin', 'Turn in the air')),
  link: () => (oneKey() ? inAir(teach('trick', 'Flip and keep holding')) : [teach(['ollie', 'trick'], 'Ollie, then flip'), teach('manual', 'Hold as you land')]),
  into: () => [HOP, teach('manual', oneKey() ? 'Keep holding as you ride off' : 'Hold as you ride off')],
  two: LINKS, three: LINKS, four: LINKS,
  out: [MANUAL, teach(['ollie', 'trick'], 'Jump out and flip')],
  reach: [MANUAL, teach(['ollie', 'grab'], 'Jump out and grab')],
};

const kept = (rows: Teach[]) => rows.flatMap((r) => { const label = calm(r.label, 'skate'); return label ? [label === r.label ? r : { ...r, label }] : []; });
const friendly = (classic: Hint[], rows: Teach[] | (() => Teach[])) =>
  peaceful() ? hints(skateRows(classic), () => kept(typeof rows === 'function' ? rows() : rows)) : hints(classic, rows);

export function teachCalls(calls: Record<string, { id: string; hints: Hint[] }>) {
  for (const c of Object.values(calls)) {
    const rows = CALLS[c.id];
    if (!rows) { if (peaceful()) c.hints = skateRows(c.hints); continue; }
    const list = friendly(c.hints, rows);
    Object.defineProperty(c, 'hints', { enumerable: true, get: () => fresh(list) });
  }
}

export const mountHints = (classic: Hint[]) => friendly(classic, () => [seated() ? teach('alight', 'Get out first') : teach('mount', 'Get back on')]);
export const basicHints = (classic: Hint[]) => friendly(classic, [
  teach(['ollie', 'trick'], 'Ollie, then flip'), MANUAL, teach('trick', 'Grind beside a ledge'), teach('grab', 'Grab in the air'), teach('spin', 'Spin in the air'),
]);
