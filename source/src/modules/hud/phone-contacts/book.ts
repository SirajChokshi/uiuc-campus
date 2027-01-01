import type { Gender } from '../../characters/api.ts';
import type { Attachment, Contact, Message, Messages, Photo, Thread } from '../phone-os/api.ts';
import { isGroup, openersOf } from '../phone-messages/list-model.ts';

export interface Entry { contact: Contact; thread?: Thread }
export interface Section { letter: string; entries: Entry[] }

const met = (t: Thread | undefined): t is Thread => !!t && t.messages.length > 0;

export function entries(book: Pick<Messages, 'threads' | 'contacts'>): Entry[] {
  const out = new Map<string, Entry>();
  for (const t of book.threads) if (met(t) && !isGroup(t.contact)) out.set(t.contact.id, { contact: t.contact, thread: t });
  for (const c of book.contacts) if (!out.has(c.id) && !isGroup(c) && openersOf(c).length) out.set(c.id, { contact: c });
  return [...out.values()];
}

export function entry(book: Pick<Messages, 'get' | 'thread'>, id: string): Entry | undefined {
  const t = book.thread(id), contact = t?.contact ?? book.get(id);
  return contact ? { contact, thread: met(t) ? t : undefined } : undefined;
}

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/^[^\p{L}\p{N}]+/u, '');

export function letterOf(name: string): string {
  const ch = fold(name).charAt(0).toUpperCase();
  return ch >= 'A' && ch <= 'Z' ? ch : '#';
}

const order = new Intl.Collator('en', { sensitivity: 'base', numeric: true });

export function sections(list: readonly Entry[]): Section[] {
  const by = new Map<string, Entry[]>();
  for (const e of list) { const l = letterOf(e.contact.name); (by.get(l) ?? by.set(l, []).get(l)!).push(e); }
  return [...by].sort(([a], [b]) => (a === '#' ? 1 : b === '#' ? -1 : a < b ? -1 : 1))
    .map(([letter, es]) => ({ letter, entries: es.sort((a, b) => order.compare(fold(a.contact.name), fold(b.contact.name)) || a.contact.id.localeCompare(b.contact.id)) }));
}

export const GROUP_FROM = 25;

export function grouped(list: readonly Entry[]): Section[] {
  const s = sections(list);
  return list.length >= GROUP_FROM || !s.length ? s : [{ letter: '', entries: s.flatMap((x) => x.entries) }];
}

export function nameParts(c: Contact): [string, string] {
  const name = c.name.trim(), i = name.indexOf(' ');
  return i < 0 || c.glyph ? [name, ''] : [name.slice(0, i), name.slice(i)];
}

export function jump(count: number, i: number, d: -1 | 1): number {
  return count ? Math.max(0, Math.min(count - 1, i + d)) : -1;
}

export type Place = Extract<Attachment, { type: 'place' }>;
export interface SharedPlace { place: Place; m: Message }
export interface SharedPhoto { key: string; photo?: string; art?: string; caption?: string; m: Message }

const isAt = (a: unknown): a is [number, number] => Array.isArray(a) && Number.isFinite(a[0]) && Number.isFinite(a[1]);

export function shared(messages: readonly Message[], has: { photo(id: string): boolean; art(name: string): boolean }) {
  const places: SharedPlace[] = [], photos: SharedPhoto[] = [], seen = new Set<string>();
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i], a = m.attach;
    if (a?.type === 'place' && isAt(a.at)) {
      const k = `at:${a.name}`;
      if (!seen.has(k)) { seen.add(k); places.push({ place: a, m }); }
    } else if (a?.type === 'photo') {
      const photo = a.photo && has.photo(a.photo) ? a.photo : undefined, art = !photo && a.art && has.art(a.art) ? a.art : undefined;
      if (!photo && !art) continue;
      const k = photo ? `p:${photo}` : `a:${art}`;
      if (!seen.has(k)) { seen.add(k); photos.push({ key: k, photo, art, caption: a.caption || m.text || undefined, m }); }
    }
  }
  return { places, photos };
}

export const groupsWith = (threads: readonly Thread[], id: string) => threads.filter((t) => met(t) && t.contact.members?.includes(id));

export const portrait = (list: readonly Photo[], gender?: Gender, taken?: Record<string, Gender>) => {
  const fits = (p: Photo) => !!p.selfie && (!gender || !taken?.[p.id] || taken[p.id] === gender);
  return list.find((p) => fits(p) && p.favorite) ?? list.find(fits);
};

export interface Facts {
  money: number; played: number; won: number; visited: number; walked: number; driven: number; earned: number;
  contacts: number; sent: number; photos: number;
  rep?: { level: number; title: string; points: number; from: number; next?: number };
}
export interface Fmt { money(v: number): string; dist(m: number): string; duration(s: number): string }
export interface Stat { label: string; value: string; glyph: string }

export function wins(flags: Record<string, unknown> | undefined, list: readonly { completions?: number }[] = []): number {
  let n = 0;
  for (const k in flags) if (k.startsWith('activities.done.') && typeof flags[k] === 'number' && (flags[k] as number) > 0) n += flags[k] as number;
  return Math.max(n, Number(flags?.['hud.completed']) || 0, list.reduce((s, a) => s + (a.completions ?? 0), 0));
}

export const sentCount = (threads: readonly Thread[]) => threads.reduce((s, t) => s + t.messages.reduce((k, m) => k + (m.mine ? 1 : 0), 0), 0);

export function myCard(f: Facts, fmt: Fmt) {
  const stats: Stat[] = [
    { label: 'Cash', value: fmt.money(f.money), glyph: 'wallet' },
    { label: 'Activities won', value: String(f.won), glyph: 'trophy' },
    { label: 'On campus', value: fmt.duration(f.played), glyph: 'clock' },
    { label: 'Contacts', value: String(f.contacts), glyph: 'people' },
  ];
  const more: [string, string][] = [['Texts sent', String(f.sent)]];
  if (f.photos) more.push(['Photos taken', String(f.photos)]);
  if (f.earned) more.push(['Total earned', fmt.money(f.earned)]);
  if (f.visited) more.push(['Buildings visited', String(f.visited)]);
  if (f.walked >= 10) more.push(['Walked', fmt.dist(f.walked)]);
  if (f.driven >= 10) more.push(['Driven', fmt.dist(f.driven)]);
  const r = f.rep, span = r?.next !== undefined ? r.next - r.from : 0;
  const rep = r ? { level: r.level, title: r.title, share: span > 0 ? Math.max(0, Math.min(1, (r.points - r.from) / span)) : 1, left: span > 0 ? Math.max(0, Math.ceil(r.next! - r.points)) : 0 } : undefined;
  return { stats, more, rep };
}
