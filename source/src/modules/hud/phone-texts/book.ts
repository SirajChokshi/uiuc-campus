import { learnSlots } from '../phone-messages/persona.ts';
import type { Contact } from '../phone-os/api.ts';
import type { Answer, Book, Offered, Pitch } from './types.ts';

export interface Shelf { contacts: Contact[]; chat: Record<string, Answer[]>; pitches(a: Offered): readonly Pitch[] }

export const FALLBACK: Contact = { id: 'campus.board', name: 'Campus Board', about: 'What’s on around campus', glyph: 'bell-fill', color: 'orange', service: true };
const GENERIC: Pitch = {
  from: FALLBACK.id, open: ['{name} is on near {place}.', '{about}'],
  accept: [{ say: 'I’m in, on my way', back: ['See you there!'] }],
  later: { say: 'Maybe later, kinda slammed rn', back: ['No worries, it’ll be around.'] },
};

export function shelve(books: readonly Book[]): Shelf {
  const contacts = new Map<string, Contact>([[FALLBACK.id, FALLBACK]]), byId: Record<string, Pitch[]> = {}, byKind: Record<string, Pitch[]> = {}, chat: Record<string, Answer[]> = {};
  for (const b of books) {
    learnSlots(b);
    for (const c of b.contacts) contacts.set(c.id, { ...contacts.get(c.id), ...c });
    for (const [k, v] of Object.entries(b.byId ?? {})) (byId[k] ??= []).push(...v);
    for (const [k, v] of Object.entries(b.byKind ?? {})) (byKind[k] ??= []).push(...v);
    for (const [k, v] of Object.entries(b.chat ?? {})) (chat[k] ??= []).push(...v);
  }
  return { contacts: [...contacts.values()], chat, pitches: (a) => byId[a.id] ?? byKind[a.kind] ?? [GENERIC] };
}

export const fill = (s: string, v: Record<string, string>) => s.replace(/\{(\w+)\}/g, (m, k) => v[k] ?? m);
