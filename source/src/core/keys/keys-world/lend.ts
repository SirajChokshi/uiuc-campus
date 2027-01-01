
import type { Input } from '../../input.ts';
import type { ActivePrompt } from '../../interactions.ts';
import { layout } from '../layout.ts';
import { allowedUse, offerAllowed, working, type Marks } from '../peaceful-controls/index.ts';
import { BUTTONS, KEYS, OFFERS, type Act, type Context, type Use } from '../scheme.ts';

const ALWAYS = new Set<string>(['interact', 'vehicle', 'jump', 'forward', 'back', 'left', 'right', 'sprint', 'map', 'phone', 'pause', 'camera']);
const MOVES = new Set<string>(['walk', 'slide', 'lookLeft', 'lookRight', 'attack']);

function stranded(a: Act, c: Context, pad: boolean) {
  if (ALWAYS.has(a) || MOVES.has(a) || a in OFFERS) return false;
  if (a === 'horn' && (c === 'foot' || c === 'fight')) return false;
  const sends = (u: Use | undefined) => !!u && (u.does === a || u.idle === a || (a === 'radio' && (u.does === 'tuner' || u.idle === 'activities')));
  return pad ? !BUTTONS.some((b) => sends(allowedUse(b, c))) : !KEYS.some((s) => sends(allowedUse(s, c)) && !!layout.keyOf(s.id));
}

export function lend(list: readonly ActivePrompt[], input: Input) {
  const R = input.controls;
  if (!R || !list.length || R.context === 'game') return;
  for (const p of list) {
    if (!offerAllowed(p.action, R.context, p.label, p.item as Marks, working())) continue;
    if (p.label && stranded(p.action, R.context, !!input.usingPad)) { R.offer(p.action); return; }
  }
}
