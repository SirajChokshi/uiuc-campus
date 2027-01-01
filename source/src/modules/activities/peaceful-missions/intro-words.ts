import { allows } from '../../../core/peaceful.ts';
import type { XZ } from '../../../core/data.ts';
import type { Session } from '../packs.ts';
import type { Card } from '../packs/explore/ui.ts';
import type { Plan } from '../plan.ts';

const ORIENT: [RegExp, string][] = [
  [/Duel with Sven/g, 'Race with Sven'],
  [/Shake the copycat/g, 'Outwit the copycat'],
  [/shake off a copycat/g, 'outwit a copycat'],
  [/Shake Pip off/g, 'Outwit Pip'],
  [/to shake Pip/g, 'to fool Pip'],
  [/Pip shaken off/g, 'Pip left behind'],
  [/Pip is on your tail/g, 'Pip is right behind you'],
  [/chase down lost things/g, 'fetch lost things'],
  [/\bPunches\b/g, 'Stamps'], [/\bpunches\b/g, 'stamps'],
  [/\bPunch(ed|ing)?\b/g, 'Stamp$1'],
  [/\bpunch(ed|ing)?\b/g, 'stamp$1'],
];

export function orientWords(text: string): string {
  if (allows('mission') || !text) return text;
  let t = text;
  for (const [re, to] of ORIENT) t = t.replace(re, to);
  return t;
}

export function orientCard(card: Card): Card {
  if (allows('mission')) return card;
  const walk = (v: unknown): unknown => (typeof v === 'string' ? orientWords(v) : Array.isArray(v) ? v.map(walk) : v);
  return Object.fromEntries(Object.entries(card).map(([k, v]) => [k, walk(v)])) as Card;
}

interface Worded {
  ui: { set(c: Card): void };
  say(who: string, text: string, now?: boolean): void;
  goal(): { use?: string };
  use: (label: string | (() => string), at: XZ | (() => XZ) | null, radius: number, can: () => boolean, run: () => void, perStep?: boolean) => () => void;
  meter?: (...a: never[]) => void;
}

export function calmOrient(o: Worded, s: Session) {
  if (allows('mission') || s.activity?.id !== 'explore-compass') return;
  const set = o.ui.set.bind(o.ui), say = o.say.bind(o), goal = o.goal.bind(o), use = o.use.bind(o);
  o.ui.set = (c) => set(orientCard(c));
  o.say = (who, text, now) => say(who, orientWords(text), now);
  o.goal = () => { const g = goal(); return g.use ? { ...g, use: orientWords(g.use) } : g; };
  o.use = (label, ...rest) => use(typeof label === 'function' ? () => orientWords(label()) : orientWords(label), ...rest);
  const meter = o.meter?.bind(o) as ((...a: unknown[]) => void) | undefined;
  if (meter) o.meter = ((...a: unknown[]) => meter(...a.map((v) => (typeof v === 'string' ? orientWords(v) : v)))) as never;
}

export function calmOrientPlan(plan: Plan | null): Plan | null {
  const sc = plan?.script;
  if (allows('mission') || !plan || !sc) return plan;
  for (const q of plan.steps) q.text = orientWords(q.text);
  const { begin } = sc;
  sc.begin = (s) => {
    const prompt = s.prompt.bind(s);
    s.prompt = (i) => {
      const l = i.label;
      return prompt({ ...i, label: typeof l === 'function' ? () => orientWords(l()) : orientWords(l) });
    };
    begin?.(s);
    if (s.data.explore) calmOrient(s.data.explore, s);
  };
  return plan;
}
