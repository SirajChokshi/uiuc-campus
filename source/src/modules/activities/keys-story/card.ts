import { legacyCap } from '../../../core/keys/legacy.ts';
import { controlName, hasTokens, now } from '../../../core/keys/prompt.ts';
import { drawn, ownX, stamp } from './words.ts';
import { fieldCard } from '../peaceful-offers/hints.ts';

interface Card { eye?: string; aside?: string; title?: string; body?: string; note?: string; extra?: string[];   act?: [string, string] | null }
interface View { set(c: Card): void }
const LINES = ['eye', 'aside', 'title', 'body', 'note'] as const;

const kept = new WeakMap<View, { raw: Card; seen: string }>();
const names = (t: string | undefined) => !!t && (hasTokens(t) || drawn(t, now.context, false, 'orient') !== t || drawn(t, now.context, true, 'orient') !== t);

function cap([k, what]: [string, string]): [string, string] {
  const name = !hasTokens(k) && (k === 'E' || k === 'X') ? controlName('interact', 'foot', now.pad) : legacyCap(k, 'foot', now.pad);
  return [name, drawn(what, now.context, now.pad, 'orient')];
}
function dress(c: Card): Card {
  const out: Card = { ...c };
  for (const f of LINES) if (c[f]) out[f] = drawn(c[f]!, now.context, now.pad, 'orient');
  if (c.extra) out.extra = c.extra.map((t) => drawn(t, now.context, now.pad, 'orient'));
  if (c.act) out.act = cap(c.act);
  return out;
}

export function nameControls(view: View) {
  const set = view.set;
  view.set = function (this: View, c: Card) {
    c = fieldCard(c);
    if (!now.live) return set.call(this, c);
    if (now.pad) for (const f of LINES) { const v = c[f], w = v && ownX(v); if (w !== v) c = { ...c, [f]: w }; }
    let k = kept.get(this);
    for (const f of [...LINES, 'extra', 'act'] as const) {
      const v = c[f];
      if (v === undefined) continue;
      const holds = f === 'act' ? !!v : Array.isArray(v) ? (v as string[]).some(names) : names(v as string);
      if (holds) { k ??= { raw: {}, seen: stamp() }; kept.set(this, k); Object.assign(k.raw, { [f]: v }); }
      else if (k) delete k.raw[f];
    }
    if (k && k.seen !== stamp()) { k.seen = stamp(); c = { ...k.raw, ...c }; }
    const out = dress(c);
    set.call(this, out);
    const note = (this as { note?: { textContent: string | null } }).note;
    if (out.note && note && note.textContent !== out.note) note.textContent = out.note;
  };
}

export function redraw(view: View) {
  const k = kept.get(view);
  if (k && k.seen !== stamp()) view.set({});
}
