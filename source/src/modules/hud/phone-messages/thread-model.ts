import type { Attachment, Contact, Message, Reply, Thread } from '../phone-os/api.ts';

export const STAMP_HOURS = 1, STAMP_SECS = 180;
export const RUN_HOURS = 0.25, RUN_SECS = 60;
const PACE = 30;
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export interface Now { hour: number; at: number }
interface When { hour: number; at: number }

const wrap = (h: number) => ((h % 24) + 24) % 24;

export function elapsed(a: When, b: When): number {
  const raw = wrap(b.hour - a.hour), secs = Math.max(0, b.at - a.at);
  const guess = (secs * PACE) / 3600;
  if (raw > 23.5 && guess < 12) return 0;
  return raw + 24 * Math.max(0, Math.round((guess - raw) / 24));
}

export function breaks(a: When, b: When, hours: number, secs: number): boolean {
  return elapsed(a, b) >= hours || b.at - a.at >= secs;
}

export function daysAgo(ms: readonly When[], now: When): number[] {
  const out = new Array<number>(ms.length);
  let days = 0, next: When = now;
  for (let i = ms.length - 1; i >= 0; i--) {
    const h = elapsed(ms[i], next);
    days += Math.max(0, Math.round((wrap(ms[i].hour) + h - wrap(next.hour)) / 24));
    out[i] = days; next = ms[i];
  }
  return out;
}

export function dayName(ago: number, now: Now): string {
  if (ago <= 0) return 'Today';
  if (ago === 1) return 'Yesterday';
  if (ago < 7) return DAYS[(((Math.floor(now.at / 2880) - ago) % 7) + 7) % 7];
  return `${ago} days ago`;
}


let seg: Intl.Segmenter | undefined;
const EMOJI = /\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F|\p{Regional_Indicator}|[0-9#*]\uFE0F?\u20E3/u;

export function jumbo(text: string): number {
  const s = text.trim();
  if (!s || s.length > 64 || !EMOJI.test(s)) return 0;
  seg ??= new Intl.Segmenter('en', { granularity: 'grapheme' });
  let n = 0;
  for (const { segment } of seg.segment(s)) {
    if (!segment.trim()) continue;
    if (!EMOJI.test(segment) || ++n > 3) return 0;
  }
  return n;
}

export type Tapback = 'love' | 'like' | 'dislike' | 'laugh' | 'emphasize' | 'question' | 'emoji';
const TAPBACKS: Record<string, Tapback> = {
  '❤': 'love', '♥': 'love', '🧡': 'love', '💛': 'love', '💚': 'love', '💙': 'love', '💜': 'love', love: 'love', heart: 'love',
  '👍': 'like', like: 'like', '👎': 'dislike', dislike: 'dislike',
  '😂': 'laugh', '🤣': 'laugh', haha: 'laugh', 'ha ha': 'laugh', laugh: 'laugh',
  '‼': 'emphasize', '!!': 'emphasize', '❗': 'emphasize', emphasize: 'emphasize',
  '❓': 'question', '❔': 'question', '?': 'question', question: 'question',
};
export function tapback(r: string): Tapback {
  const k = r.trim().toLowerCase().replace(/[\uFE0F\u{1F3FB}-\u{1F3FF}]/gu, '');
  return Object.hasOwn(TAPBACKS, k) ? TAPBACKS[k] : 'emoji';
}


const TITLES = /^(dr|prof|professor|coach|mr|mrs|ms|mx|miss|officer|dean|chef|aunt|auntie|uncle|captain|sgt|sergeant|chief|nurse|marshal|dj|big|lil|little|old|the|ta|ra)\.?$/i;

export function shortName(name: string, others: readonly string[] = []): string {
  const w = name.trim().split(/\s+/);
  if (w.length < 2 || TITLES.test(w[0]) || /[&@]|\b(of|and|the)\b/i.test(name)) return name.trim();
  return others.some((o) => o !== name && o.trim().split(/\s+/)[0] === w[0]) ? name.trim() : w[0];
}

export const stranger = (id: string): Contact => ({ id, name: id.replace(/^.*\./, '').replace(/^./, (c) => c.toUpperCase()) });

export const isGroup = (t: Pick<Thread, 'contact' | 'messages'>) => !!t.contact.members?.length || t.messages.some((m) => !!m.by && m.by !== t.contact.id);

export function people(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  if (names.length <= 3) return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  return `${names.slice(0, 2).join(', ')} and ${names.length - 2} others`;
}


export const leads = (a: Attachment) => a.type === 'photo';

export interface Row {
  m: Message;
  stamp?: { day: string; hour: number };
  who: string;
  first: boolean;
  last: boolean;
  big: number;
}

export interface Layout { rows: Row[]; group: boolean; receipt?: Row; typingJoins: boolean }

const sender = (t: Pick<Thread, 'contact'>, m: Message) => (m.mine ? '' : m.by ?? t.contact.id);

export function layout(t: Pick<Thread, 'contact' | 'messages'>, now: Now, typing: string | null = null): Layout {
  const ms = t.messages.filter((m) => m.text || m.attach), ago = daysAgo(ms, now), rows: Row[] = [];
  let receipt: Row | undefined;
  ms.forEach((m, i) => {
    const prev = rows[i - 1], who = sender(t, m);
    const stamped = !prev || breaks(prev.m, m, STAMP_HOURS, STAMP_SECS);
    const joins = !stamped && prev.who === who && !breaks(prev.m, m, RUN_HOURS, RUN_SECS);
    if (joins) prev.last = false;
    const r: Row = { m, who, first: !joins, last: true, big: jumbo(m.text) };
    if (stamped) r.stamp = { day: dayName(ago[i], now), hour: m.hour };
    rows.push(r);
    receipt = m.mine ? r : undefined;
  });
  const end = rows[rows.length - 1];
  const typingJoins = typing !== null && !!end && !end.m.mine && end.who === typing && !breaks(end.m, now, RUN_HOURS, RUN_SECS);
  if (typingJoins) end.last = false;
  return { rows, group: isGroup(t), receipt, typingJoins };
}

export function receipt(m: Message, clock: (h: number) => string, readHour?: number): [string, string] {
  if (!m.read) return ['Delivered', ''];
  const own = (m as Message & { readHour?: unknown }).readHour;
  const h = typeof own === 'number' ? own : readHour ?? m.hour;
  return ['Read', clock(h)];
}


interface Peek { all?: Map<string, { queue?: { t?: { by?: string }; parts?: unknown[]; i?: number; typing?: boolean }[] }> }

export function typist(t: Thread, store?: unknown): string | null {
  const named = (t as Thread & { typingBy?: unknown }).typingBy;
  if (t.typing && typeof named === 'string' && named) return named;
  let by: string | undefined, more = false;
  try {
    const all = (store as Peek | undefined)?.all;
    const o = all instanceof Map ? all.get(t.contact.id)?.queue?.[0] : undefined;
    if (o && Array.isArray(o.parts) && typeof o.i === 'number') {
      by = typeof o.t?.by === 'string' ? o.t.by : undefined;
      more = !o.typing && o.i > 0 && o.i < o.parts.length;
    }
  } catch {   }
  return t.typing || more ? by ?? t.contact.id : null;
}


export const blockedBy = (r: Reply) => { try { return (typeof r.blocked === 'function' ? r.blocked() : r.blocked) || ''; } catch { return ''; } };
export const offerKey = (t: Pick<Thread, 'replies' | 'prompt'>) => (t.replies.length ? `${t.prompt ?? ''}\u0001${t.replies.map((r) => r.id).join('\u0001')}` : '');
export const offerSig = (t: Pick<Thread, 'replies' | 'prompt'>) => `${offerKey(t)}\u0002${t.replies.map((r) => `${r.text}\u0001${r.hint ?? ''}\u0001${blockedBy(r)}`).join('\u0001')}`;

export function freshOffer(before: string, after: string): boolean {
  if (!after || before === after) return false;
  if (!before) return true;
  const [p0, ...a] = before.split('\u0001'), [p1, ...b] = after.split('\u0001');
  return p0 !== p1 || b.some((id) => !a.includes(id));
}


export function spring(n = 24, bounce = 0.28): number[] {
  const z = 1 - bounce * 1.6, w = 6.5 / z, d = w * Math.sqrt(1 - z * z), out: number[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    out.push(i === n ? 1 : 1 - Math.exp(-z * w * t) * (Math.cos(d * t) + ((z * w) / d) * Math.sin(d * t)));
  }
  return out;
}


export const endOf = (listTop: number, listH: number, viewH: number, under = 0) => Math.max(0, listTop + listH + Math.max(0, under || 0) - viewH);

export function follows(pinned: boolean, was: number, top: number, end: number): boolean {
  const left = end - top;
  if (left < 28) return pinned || top >= was || left < 2;
  return pinned && top >= was - 1;
}
