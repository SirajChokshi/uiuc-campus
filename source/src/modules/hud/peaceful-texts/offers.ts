import { peaceful } from '../../../core/peaceful.ts';
import type { Answer, Book, Lines, Pitch } from '../phone-texts/types.ts';
import { artAllowed, contactAllowed, emojiAllowed, jobIdAllowed, lasting, removedKey, learnContacts, learnLines, textAllowed } from './judge.ts';
import { roughId, roughText } from './words.ts';

const list = (l: unknown): string[] => (typeof l === 'string' ? [l] : Array.isArray(l) ? l.filter((s): s is string => typeof s === 'string') : []);
const sets = (l: unknown): string[][] => (Array.isArray(l) ? (l.every((x) => typeof x === 'string') ? [list(l)] : l.map(list)) : []);
const said = (a: Answer | undefined) => (a ? [a.say, ...list(a.back)] : []);
const FRIENDLY_CHASE = /rover|robot|errand_books|bookrun|squirrel|goose|balloon|treasure|scavenger/i;
const CHASE = /\bchas(?:e|es|ed|ing)\b/gi;

export const pitchLines = (p: Pitch) => [...list(p.open), ...list(p.nudge), ...(p.accept ?? []).flatMap(said), ...said(p.later), ...said(p.decline), ...said(p.ask), ...sets(p.won).flat(), ...sets(p.lost).flat()];

const roughKey = (k: string) => removedKey(k) || (!k.startsWith('story-') && roughId(FRIENDLY_CHASE.test(k) ? k.replace(/chase/g, '') : k));

export function learnBooks(books: readonly Book[]) {
  if (!peaceful()) return;
  const rough: string[] = [], calm: string[] = [], looks: string[] = [];
  const givers = new Map<string, { rough: number; calm: number }>();
  const note = (id: string | undefined, bad: boolean) => {
    if (!id) return;
    const g = givers.get(id) ?? { rough: 0, calm: 0 };
    if (bad) g.rough++; else g.calm++;
    givers.set(id, g);
  };
  for (const b of books) for (const group of [b.byId, b.byKind]) for (const [k, ps] of Object.entries(group ?? {})) {
    const bad = roughKey(k);
    for (const p of ps) {
      note(p.from, bad); note(p.by, bad);
      for (const l of pitchLines(p)) {
        if (bad) rough.push(l);
        else {
          calm.push(l);
          if (FRIENDLY_CHASE.test(k) && roughText(l) && !roughText(l.replace(CHASE, ' '))) looks.push(l);
        }
      }
    }
  }
  const only = [...givers].filter(([id, g]) => g.rough && !g.calm && !lasting(id)).map(([id]) => id);
  for (const b of books) for (const c of b.contacts) if (!lasting(c.id) && !contactAllowed(c.id, c)) only.push(c.id);
  for (const b of books) for (const [id, chat] of Object.entries(b.chat ?? {})) for (const a of chat) (only.includes(id) || said(a).some(roughText) ? rough : calm).push(...said(a));
  learnLines(rough, calm, looks);
  learnContacts(only);
}

export const answerAllowed = (a: Answer | undefined): boolean => !!a && (!peaceful() || (said(a).every(textAllowed) && emojiAllowed(a.react)));
const calmSets = (l: unknown) => sets(l).filter((s) => s.every(textAllowed));

export function calmPitch(p: Pitch, stock: Pitch): Pitch | null {
  if (!peaceful()) return p;
  if (!contactAllowed(p.from) || (p.by && !contactAllowed(p.by)) || !list(p.open).every(textAllowed)) return null;
  const accept = (p.accept ?? []).filter(answerAllowed);
  const out: Pitch = {
    ...p,
    accept: accept.length ? accept : stock.accept,
    later: answerAllowed(p.later) ? p.later : stock.later,
    won: calmSets(p.won), lost: calmSets(p.lost),
  };
  if (!out.won!.length) out.won = stock.won;
  if (!out.lost!.length) out.lost = stock.lost;
  if (!answerAllowed(p.decline)) delete out.decline;
  if (!answerAllowed(p.ask)) delete out.ask;
  if (!artAllowed(p.art)) delete out.art;
  if (!list(p.nudge).every(textAllowed)) delete out.nudge;
  return out;
}

export const calmPitches = (l: readonly Pitch[], stock: Pitch) => (peaceful() ? l.map((p) => calmPitch(p, stock)).filter((p): p is Pitch => !!p) : l);
export const calmLines = (l: Lines | undefined): string[] => (peaceful() ? list(l).filter(textAllowed) : list(l));

export const hiddenOffer = (key: unknown, id: unknown, from: unknown) =>
  peaceful() && ((typeof key === 'string' && !jobIdAllowed(key)) || (typeof id === 'string' && !jobIdAllowed(id)) || (typeof from === 'string' && !contactAllowed(from)));
