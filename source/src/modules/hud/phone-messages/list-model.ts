import { strangerOf } from '../phone-os/avatar.ts';
import type { Attachment, Contact, Glyph, Message, Messages, Reply, Thread } from '../phone-os/api.ts';
import { calmReplies } from '../peaceful-texts/judge.ts';

export const MAX_PINS = 9;

export const lastOf = (t: Thread): Message | undefined => t.messages[t.messages.length - 1];
export const isGroup = (c: Contact) => !!c.members?.length;

export function openersOf(c: Contact): readonly Reply[] {
  if (!c.openers) return [];
  try { const r = c.openers(); return Array.isArray(r) ? calmReplies(r as Reply[]) : []; } catch { return []; }
}

export function awaiting(t: Thread): boolean {
  const r = t.replies;
  if (!r?.length) return false;
  const asked = (t as { asked?: boolean }).asked;
  if (asked !== undefined) return asked;
  if (t.prompt !== undefined) return true;
  if (!t.contact.openers) return true;
  const o = openersOf(t.contact);
  return o !== r && !r.every((q) => o.some((k) => k.id === q.id && k.text === q.text));
}

export const needsAttention = (t: Thread) => t.unread > 0 || awaiting(t);

export const listed = (threads: readonly Thread[]) => threads.filter((t) => t.messages.length > 0 || t.typing);

export function arrange(threads: readonly Thread[], contacts: readonly Contact[] = []) {
  const all = listed(threads);
  const rank = new Map(contacts.map((c, i) => [c.id, i]));
  const at = (t: Thread) => rank.get(t.contact.id) ?? Infinity;
  const pinned = all.filter((t) => t.contact.pinned).sort((a, b) => at(a) - at(b) || a.contact.id.localeCompare(b.contact.id)).slice(0, MAX_PINS);
  const top = new Set(pinned);
  return { pinned, rest: all.filter((t) => !top.has(t)) };
}

export function firstFocus(threads: readonly Thread[]): string | undefined {
  return listed(threads).find(needsAttention)?.contact.id;
}

const TITLES = /^(dr|prof|professor|coach|mr|mrs|ms|mx|officer|sgt|sergeant|captain|chief|nurse|marshal|dean|chef|big|lil|little|old|uncle|aunt|auntie)\.?$/i;

export function shortName(c: Contact): string {
  const name = (c.name || '').trim();
  if (isGroup(c) || (c.glyph && !c.emoji)) return name;
  const w = name.split(/\s+/);
  if (w.length < 2) return name;
  return TITLES.test(w[0]) ? `${w[0]} ${w[1]}` : w[0];
}

export function member(book: Pick<Messages, 'get'>, id: string): Contact {
  return book.get(id) ?? strangerOf(id);
}

export function faces(t: Pick<Thread, 'contact' | 'messages'>, book: Pick<Messages, 'get'>, max = 3): Contact[] {
  const ids = t.contact.members ?? [], out: string[] = [];
  for (let i = t.messages.length - 1; i >= 0 && out.length < max; i--) {
    const by = t.messages[i].by;
    if (by && ids.includes(by) && !out.includes(by)) out.push(by);
  }
  for (const id of ids) { if (out.length >= max) break; if (!out.includes(id)) out.push(id); }
  return out.map((id) => member(book, id));
}

export interface Preview { who?: string; text: string; glyph?: Glyph }

const REACTIONS: Record<string, string> = { '❤️': 'Loved', '❤': 'Loved', '♥️': 'Loved', '👍': 'Liked', '👎': 'Disliked', '😂': 'Laughed at', '🤣': 'Laughed at', '‼️': 'Emphasized', '❗': 'Emphasized', '❓': 'Questioned' };

export function describe(a: Attachment, mine: boolean, money: (v: number) => string): Preview {
  switch (a.type) {
    case 'photo': return { text: a.caption || 'Photo', glyph: 'photo' };
    case 'place': return { text: a.name || 'Shared location', glyph: 'pin' };
    case 'money': return { text: `${a.amount >= 0 ? (mine ? 'Sent' : 'Sent you') : 'Requested'} ${money(Math.abs(a.amount))}`, glyph: 'cash' };
    case 'link': return { text: a.title, glyph: a.glyph ?? 'arrow-right' };
    default: return { text: 'Attachment' };
  }
}

const flat = (s: string) => s.replace(/\s+/g, ' ').trim();

export function preview(t: Thread, book: Pick<Messages, 'get'>, money: (v: number) => string = (v) => `$${Math.round(v)}`): Preview {
  const m = lastOf(t);
  if (!m) return { text: '' };
  const group = isGroup(t.contact), text = flat(m.text ?? '');
  if (m.mine && m.reaction && text) {
    const verb = REACTIONS[m.reaction];
    return { text: verb ? `${verb} “${text}”` : `Reacted ${m.reaction} to “${text}”` };
  }
  const who = !group ? undefined : m.mine ? 'You' : m.by ? shortName(member(book, m.by)) : undefined;
  const body: Preview = text ? { text } : m.attach ? describe(m.attach, m.mine, money) : { text: '' };
  return who ? { ...body, who } : body;
}

export interface Now { hour: number; played: number;   scale?: number }

export function daysAgo(m: Pick<Message, 'hour' | 'at'>, now: Now): number {
  const scale = now.scale && now.scale > 0 && Number.isFinite(now.scale) ? Math.min(now.scale, 600) : 30;
  const guess = (Math.max(0, now.played - m.at) * scale) / 3600;
  const part = (((now.hour - m.hour) % 24) + 24) % 24;
  const ago = Math.max(0, part + 24 * Math.round((guess - part) / 24));
  return ago > now.hour + 1e-6 ? Math.ceil((ago - now.hour - 1e-6) / 24) : 0;
}

export function stamp(m: Pick<Message, 'hour' | 'at'> | undefined, now: Now, clock: (h: number) => string): string {
  if (!m) return '';
  const d = daysAgo(m, now);
  return d <= 0 ? clock(m.hour) : d === 1 ? 'Yesterday' : `${d} days ago`;
}

export function signature(t: Thread, when: string, book: Pick<Messages, 'get'>): string {
  const c = t.contact, m = lastOf(t);
  const look = (k: Contact) => `${k.name}\u0001${k.color ?? ''}\u0001${typeof k.glyph === 'object' ? k.glyph.path : k.glyph ?? ''}\u0001${k.emoji ?? ''}\u0001${k.gender ?? ''}`;
  return [look(c), c.pinned ? 1 : 0, isGroup(c) ? faces(t, book).map(look).join() : '', t.unread > 0 ? 1 : 0, t.typing ? 1 : 0, awaiting(t) ? 1 : 0,
    m ? `${m.id}\u0001${m.text}\u0001${m.reaction ?? ''}\u0001${m.by ? member(book, m.by).name : ''}` : '', when].join('\u0002');
}

export function coalesce(run: () => void, later: (f: () => void) => void = queueMicrotask) {
  let due = false, dead = false;
  return {
    poke() {
      if (due || dead) return;
      due = true;
      later(() => { if (!due || dead) return; due = false; run(); });
    },
    cancel() { due = false; },
    stop() { dead = true; due = false; },
  };
}

export function remover(store: object): ((id: string) => void) | undefined {
  const f = (store as { remove?: unknown }).remove;
  return typeof f === 'function' ? (id) => { f.call(store, id); } : undefined;
}

export const reachable = (contacts: readonly Contact[]) => contacts.filter((c) => openersOf(c).length > 0);

export function spoken(t: Thread, p: Preview, when: string): string {
  return [t.contact.name, t.unread ? `${t.unread} unread` : '', awaiting(t) ? 'waiting for your reply' : '',
    t.typing ? 'typing' : [p.who, p.text].filter(Boolean).join(': '), when].filter(Boolean).join(', ');
}

export function featured(threads: readonly Thread[]): Thread | undefined {
  const all = threads.filter((t) => t.messages.length > 0);
  return all.find(awaiting) ?? all.find((t) => t.unread > 0) ?? all[0];
}
