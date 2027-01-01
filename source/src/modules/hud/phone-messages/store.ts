import { worldPerson, type WorldPerson } from '../../activities/phone-offers/people.ts';
import { decideGender, isGender, type Gender } from '../../characters/api.ts';
import type { Attachment, Contact, Glyph, Message, Messages, Params, Reply, TextSpec } from '../phone-os/api.ts';
import { artAllowed, attachAllowed, calmBlock, calmContact, calmPlay, calmReplies, calmText, contactAllowed, emojiAllowed, replyAllowed, textAllowed } from '../peaceful-texts/judge.ts';
import { KeptTexts } from '../peaceful-texts/kept.ts';
import { emojiOf } from '../phone-os/avatar.ts';
import { fillSlots, isPerson, personOf, recallSlots, rename, restoreContact, written, type Saved } from './persona.ts';

export interface StoreHost {
  hour(): number;
  played(): number;
  load<T>(key: string, fallback: T): T;
  store(key: string, v: unknown): void;
  arrived(c: Contact, m: Message, t: TextSpec, first: boolean): void;
  replied(c: Contact, r: Reply, prompt?: string): void;
  sent?(): void;
  world?(id: string): WorldPerson | null;
  player?(): Gender | null;
}

type AskOpts = { prompt?: string; expires?: number; onExpire?(): void };
export interface SeedLine {
  mine?: boolean;
  text?: string;
  attach?: Attachment;
  by?: string;
  reaction?: string;
  hour?: number;
  ago?: number;
}

type Msg = { -readonly [K in keyof Message]: Message[K] } & { temp?: boolean };
interface Named { was: string; now: string }
interface Ask { replies: Reply[]; prompt?: string; left?: number; onExpire?(): void }
interface Out {
  t: TextSpec;
  parts: string[];
  i: number;
  wait: number;
  typing: boolean;
  pace: number;
  ask?: Ask;
  after?: Ask | null;
  once?: string;
}
interface Th { id: string; msgs: Msg[]; unread: number; queue: Out[]; ask?: Ask; reading: number; last: number; heard: number; past?: Msg[] }

export const PER_THREAD = 40, MAX_THREADS = 24, BUDGET = 20000;
export const REST = 240;
const SAVED_PER_THREAD = 20, MAX_TEXT = 600, MAX_ATTACH = 700, ONCE_ROOM = 3600, MAX_ONCE = 600, MAX_LIVE_THREADS = 80;

const wrapHour = (h: number) => (h >= 0 && h < 24 ? h : ((h % 24) + 24) % 24);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() && Number.isFinite(+v) ? +v : d);
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const guard = (f: (() => void) | undefined) => { if (f) try { f(); } catch (e) { console.error('[phone]', e); } };

function hash(s: string, seed = 0x811c9dc5) {
  let h = seed >>> 0;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); h ^= h >>> 15; }
  return h >>> 0;
}
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const MARK = 7;
function mark(s: string) {
  let a = hash(s), b = hash(s, 0x9747b28c), out = '';
  for (let i = 0; i < 5; i++) { out += B64[a & 63]; a >>>= 6; }
  for (let i = 0; i < 2; i++) { out += B64[b & 63]; b >>>= 6; }
  return out;
}
const wobble = (s: string, n = 0) => ((hash(s, 0x811c9dc5 + n * 7919) % 2001) / 1000) - 1;


export function typingTime(s: string, attach = false) {
  if (!s) return attach ? 0.9 : 0.6;
  const n = s.length, stops = Math.min(3, (s.match(/[,;:—]|[.!?]\s|\.\.\.|…/g) ?? []).length);
  return clamp(0.72 + n * 0.022 + stops * 0.1 + (attach ? 0.3 : 0), 0.75, 2.4);
}
export function gapTime(prev: string) {
  const trail = /(\.\.\.|…)\s*$/.test(prev) ? 0.3 : 0;
  return clamp(0.28 + Math.min(prev.length, 90) * 0.004 + trail, 0.28, 0.9);
}
export function readTime(s: string, engaged: boolean) {
  const t = clamp(0.8 + s.length * 0.012, 0.85, 1.7);
  return engaged ? t * 0.8 : t;
}


function clean(list: unknown): Reply[] {
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>(), out: Reply[] = [];
  for (const r of list as Reply[]) {
    if (!r || typeof r !== 'object' || typeof r.text !== 'string' || !r.text.trim() || seen.has(r.id)) continue;
    seen.add(r.id); out.push(r);
  }
  return calmReplies(out);
}

export function blockOf(r: Reply): string {
  try { const b = typeof r.blocked === 'function' ? r.blocked() : r.blocked; return b ? calmBlock(String(b)) : ''; } catch (e) { console.error('[phone]', e); return ''; }
}

const casual = (r: Reply) => !r.leave && r.intent !== 'accept';

function makeAsk(list: unknown, o: AskOpts = {}): Ask | undefined {
  const replies = clean(list);
  if (!replies.length) return undefined;
  const a: Ask = { replies };
  if (o.prompt !== undefined && o.prompt !== null) a.prompt = o.prompt;
  if (typeof o.expires === 'number' && Number.isFinite(o.expires)) a.left = Math.max(0, o.expires);
  if (typeof o.onExpire === 'function') a.onExpire = o.onExpire;
  return a;
}

function cleanAttach(v: unknown): Attachment | undefined {
  if (!obj(v)) return undefined;
  const opt = (k: string) => (str(v[k]) ? { [k]: v[k] as string } : {});
  switch (v.type) {
    case 'photo': return { type: 'photo', ...opt('photo'), ...opt('art'), ...opt('caption') };
    case 'place': {
      const at = v.at;
      if (!Array.isArray(at) || !Number.isFinite(at[0]) || !Number.isFinite(at[1])) return undefined;
      return { type: 'place', at: [at[0], at[1]], name: str(v.name), ...opt('detail') };
    }
    case 'money': return Number.isFinite(v.amount) ? { type: 'money', amount: v.amount as number, ...opt('note') } : undefined;
    case 'link': {
      if (!str(v.app)) return undefined;
      const a: Extract<Attachment, { type: 'link' }> = { type: 'link', app: v.app as string, title: str(v.title), ...opt('detail'), ...opt('color') };
      if (obj(v.params)) {
        const p: Params = {};
        for (const [k, x] of Object.entries(v.params)) if (typeof x === 'string' || typeof x === 'boolean' || Number.isFinite(x)) p[k] = x as string | number | boolean;
        a.params = p;
      }
      const g = v.glyph;
      if (str(g)) a.glyph = g as Glyph; else if (obj(g) && str(g.path)) a.glyph = { path: g.path as string, ...(g.fill === true && { fill: true }) };
      return a;
    }
    default: return undefined;
  }
}

function cut(s: string, n: number) {
  if (s.length <= n) return s;
  let e = n - 1;
  const c = s.charCodeAt(e - 1);
  if (c >= 0xd800 && c < 0xdc00) e--;
  return `${s.slice(0, e).trimEnd()}…`;
}
const bytes = (s: string) => {
  let n = s.length;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); if (c > 0x7f) n += c > 0x7ff && (c < 0xd800 || c > 0xdfff) ? 2 : 1; }
  return n;
};
const size = (v: unknown) => bytes(JSON.stringify(v)) + 1;

function pack(m: Msg): unknown[] {
  let attach: Attachment | undefined = m.attach && cleanAttach(m.attach);
  if (attach?.type === 'place') attach = { ...attach, at: [Math.round(attach.at[0] * 10) / 10, Math.round(attach.at[1] * 10) / 10] };
  if (attach && size(attach) > MAX_ATTACH) attach = undefined;
  const r: unknown[] = [m.mine ? 1 : 0, cut(m.text, MAX_TEXT), Math.round(m.hour * 100) / 100, Math.round(m.at)];
  if (attach || m.by || m.reaction) r.push(attach ?? 0);
  if (m.by || m.reaction) r.push(m.by ? cut(m.by, 80) : 0);
  if (m.reaction) r.push(cut(m.reaction, 16));
  return r;
}

class Keys {
  private raw = new Set<string>();
  private marks = new Set<string>();
  constructor(raw?: unknown, marks?: unknown) {
    if (typeof marks === 'string') for (let i = 0; i + MARK <= marks.length; i += MARK) this.marks.add(marks.slice(i, i + MARK));
    if (Array.isArray(raw)) for (const k of raw) if (typeof k === 'string' && k) this.raw.add(k);
  }
  has(k: string) { return this.raw.has(k) || (this.marks.size > 0 && this.marks.has(mark(k))); }
  add(k: string) { this.raw.add(k); }
  save(room: number, most: number, plain = true) {
    const all = [...this.raw];
    if (plain && !this.marks.size && all.length <= most && size(all) <= room / 2) return { o: all, h: '' };
    const old = [...new Set([...this.marks, ...all.map(mark)])];
    const fit = Math.min(most, Math.floor(room / MARK));
    return { o: [] as string[], h: old.slice(-fit).join('') };
  }
}


export class MessageStore implements Messages {
  private h: StoreHost;
  private book = new Map<string, Contact>();
  private all = new Map<string, Th>();
  private busy = new Set<Th>();
  private once: Keys;
  private held = new Set<string>();
  private seeds: Keys;
  private subs = new Set<(id: string) => void>();
  readonly arts = new Map<string, (g: CanvasRenderingContext2D, w: number, h: number) => void>();
  private n = 1;
  private order = 0;
  private dirty = -1;
  private clock = 0;
  private rests = new Map<string, Map<string, number>>();
  private wake = 1;
  private sown = new WeakSet<Msg>();
  private keptTexts = new KeptTexts(this.all, (id) => this.book.get(id) ?? { id, name: id }, (m) => pack(m as Msg), (id) => this.changed(id, false));
  private watchers = new Set<() => boolean | void>();
  private poll = 0;
  private old = new Set<string>();
  private asked = new Map<string, Contact>();
  private slots = new WeakMap<Msg, string>();
  private renamed = new Map<string, Named>();
  private follow = 0;

  constructor(h: StoreHost) {
    this.h = this.keptTexts.host(h);
    this.clock = this.played();
    let saved: unknown;
    try { saved = h.load<unknown>('texts', {}); } catch (e) { console.error('[phone]', e); }
    const s = obj(saved) ? saved : {};
    this.once = new Keys(s.o, s.h);
    this.seeds = new Keys(undefined, s.s);
    const people = obj(s.g) ? s.g : {};
    for (const row of Array.isArray(s.t) ? s.t : []) {
      try { this.restore(row, people); } catch {   }
    }
    for (const [id, v] of Object.entries(people)) {
      if (this.book.has(id) || !obj(v) || !str(v.name)) continue;
      this.book.set(id, this.back(id, str(v.name), v));
      this.old.add(id);
    }
    for (const th of this.all.values()) for (const m of th.msgs) if (m.by && !this.book.has(m.by)) {
      this.book.set(m.by, this.back(m.by, this.who(m.by).name, {}));
      this.old.add(m.by);
    }
    for (const th of this.all.values()) this.refit(th);
    if (this.old.size) this.touch();
  }

  private world(id: string) { try { return this.h.world ? this.h.world(id) : worldPerson(id); } catch { return null; } }

  private back(id: string, name: string, v: Saved & { service?: unknown }): Contact {
    if (v.service || !isPerson({ id, name })) return { id, name, ...(v.service ? { service: true } : {}) };
    const c = restoreContact(id, name, v, this.world(id));
    if (c.name !== name) this.renamed.set(id, { was: name, now: c.name });
    const p = personOf(c, c, null);
    return { id, name: p.name, gender: p.gender, voice: p.voice, pronouns: p.pronouns, ...(c.role ? { role: c.role } : {}), ...(c.identity ? { identity: c.identity } : {}) };
  }

  private restore(row: unknown, people: Record<string, unknown>) {
    if (!Array.isArray(row)) return;
    const [id, name, unread, ms, more] = row as unknown[];
    if (typeof id !== 'string' || !id || !Array.isArray(ms) || this.all.has(id)) return;
    const msgs: Msg[] = [];
    for (const r of ms.slice(-PER_THREAD)) {
      if (!Array.isArray(r)) continue;
      const [f, text, hour, at, a, by, reaction] = r as unknown[];
      const attach = cleanAttach(a), body = typeof text === 'number' ? String(text) : str(text);
      if (!body && !attach) continue;
      const m: Msg = { id: this.n++, mine: f === 1 || f === true, read: true, text: body, hour: wrapHour(num(hour)), at: num(at) };
      if (attach) m.attach = attach;
      if (str(by)) m.by = by as string;
      if (str(reaction)) m.reaction = reaction as string;
      msgs.push(m);
    }
    if (!msgs.length) return;
    const v = people[id] ?? more;
    this.book.set(id, this.back(id, str(name) || this.who(id).name, obj(v) ? v : {}));
    this.old.add(id);
    const th = this.make(id);
    th.msgs = msgs;
    th.unread = clamp(Math.floor(num(unread)), 0, msgs.filter((m) => !m.mine).length);
    th.last = msgs[msgs.length - 1].at;
    const past = msgs.filter((m) => m.mine);
    if (past.length) th.past = past;
    this.keptTexts.restore(th);
  }

  private played() { try { return num(this.h.played()); } catch { return 0; } }
  private hour() { try { return num(this.h.hour(), 12); } catch { return 12; } }
  private now() { const p = this.played(); if (p > this.clock) this.clock = p; return this.clock; }

  private make(id: string) {
    let t = this.all.get(id);
    if (!t) this.all.set(id, (t = { id, msgs: [], unread: 0, queue: [], reading: 0, last: 0, heard: -1e9 }));
    return t;
  }
  private live(th: Th) { return this.all.get(th.id) === th; }
  private who(id: string): Contact { return calmContact(this.book.get(id) ?? personOf({ id, name: id.replace(/^.*\./, '').replace(/^./, (c) => c.toUpperCase()) }, null, this.world(id))); }
  private hidden(id: string) { return !contactAllowed(id, this.book.get(id)); }
  private touch() { if (this.dirty < 0) this.dirty = 1; }
  private changed(id: string, save = true) {
    if (save) this.touch();
    for (const f of [...this.subs]) try { f(id); } catch (e) { console.error('[phone]', e); }
  }

  contact(c: Contact) {
    if (!c || typeof c.id !== 'string') return;
    const had = this.book.get(c.id);
    const own = had && had.gender === c.gender && c.voice && had.voice === c.voice ? this.asked.get(c.id) : undefined;
    const ask = own ? { ...c, gender: own.gender, role: own.role, about: c.about === had!.about ? own.about : c.about } : c;
    this.asked.set(c.id, ask);
    this.old.delete(c.id);
    this.put(ask, had);
  }
  private put(ask: Contact, had: Contact | undefined) {
    const c = personOf(ask, had, this.world(ask.id));
    if (isPerson(c)) {
      const was = this.renamed.get(c.id)?.was ?? ask.name;
      if (was !== c.name) this.renamed.set(c.id, { was, now: c.name }); else this.renamed.delete(c.id);
    }
    if (c.about) c.about = this.words(c.about, c.id, c);
    this.book.set(c.id, c);
    if (had && had.gender !== c.gender || had && had.name !== c.name || this.renamed.has(c.id)) for (const th of this.all.values()) this.refit(th);
    this.keptTexts.met(c.id);
    this.changed(c.id, isPerson(c) && (!had || had.gender !== c.gender || had.name !== c.name));
  }
  restored(id: string) { return this.old.has(id); }

  private person = (id: string) => {
    if (id === 'me') {
      const g = this.h.player?.();
      return { gender: isGender(g) ? g : decideGender({ seed: 'player' }) };
    }
    const c = this.book.get(id);
    if (c && isGender(c.gender)) return { gender: c.gender, name: c.name };
    const w = this.world(id);
    if (w) return w;
    if (c && !isPerson(c)) return null;
    const name = id.replace(/^.*\./, '').replace(/^./, (k) => k.toUpperCase());
    return { gender: decideGender({ name, seed: id }), name };
  };
  words(text: string, id: string, self?: Contact) {
    if (typeof text !== 'string') return text;
    const out = text.includes('{') ? fillSlots(text, id, (k) => (self && k === id && self.gender ? { gender: self.gender, name: self.name } : this.person(k))) : text;
    return this.names(out);
  }
  private names(text: string) {
    for (const { was, now } of this.renamed.values()) text = rename(text, was, now);
    return text;
  }
  private fit(m: Msg, id: string) {
    const t = this.slots.get(m) ?? recallSlots(m.text);
    if (t) this.slots.set(m, t);
    m.text = this.words(t ?? m.text, m.by ?? id);
    if (m.reaction) {
      const g = this.book.get(m.by ?? id)?.gender;
      if (g) m.reaction = emojiOf(m.reaction, g) ?? m.reaction;
    }
    if (m.attach) m.attach = this.fitAttach(m.attach, m.by ?? id);
  }
  private fitAttach(a: Attachment, id: string): Attachment {
    if (a.type === 'photo' && a.caption) return { ...a, caption: this.words(a.caption, id) };
    if (a.type === 'money' && a.note) return { ...a, note: this.words(a.note, id) };
    if (a.type === 'link') return { ...a, title: this.words(a.title, id), ...(a.detail && { detail: this.words(a.detail, id) }) };
    if (a.type === 'place' && a.detail) return { ...a, detail: this.words(a.detail, id) };
    return a;
  }
  private fitReplies(l: readonly Reply[], id: string): Reply[] {
    return l.map((r) => {
      const text = this.words(r.text, id), hint = r.hint && this.words(r.hint, id);
      return text === r.text && hint === r.hint ? r : { ...r, text, ...(hint && { hint }) };
    });
  }
  private refit(th: Th) {
    for (const m of th.msgs) this.fit(m, th.id);
    if (th.ask) th.ask.replies = this.fitReplies(th.ask.replies, th.id);
  }
  private refollow() {
    for (const [id, ask] of this.asked) {
      const had = this.book.get(id);
      if (!had || !isPerson(had)) continue;
      const w = this.world(id);
      if (w && (w.gender !== had.gender || (w.cast && w.name !== w.cast && !w.label && !had.name.includes(w.name)))) this.put(ask, had);
    }
  }
  get(id: string) { const c = this.book.get(id); return c && !this.hidden(id) ? calmContact(c) : undefined; }
  get contacts() { return calmPlay() ? [...this.book.values()].filter((c) => !this.hidden(c.id)).map(calmContact) : [...this.book.values()]; }

  private openers(t: Th, c: Contact): readonly Reply[] {
    if (!c.openers || t.queue.length) return [];
    let list: Reply[];
    try { list = clean(c.openers()); } catch { return []; }
    return this.fitReplies(list.filter((r) => !this.resting(t, r)), t.id);
  }
  private resting(t: Th, r: Reply) {
    if (!casual(r)) return 0;
    const now = this.now(), until = this.rests.get(t.id)?.get(r.id) ?? 0;
    const left = until - now;
    if (left > 0) return left;
    if (t.past) {
      const i = t.past.findLastIndex((m) => m.text === r.text);
      if (i >= 0) {
        const age = this.played() - t.past[i].at;
        t.past = t.past.filter((m) => m.text !== r.text);
        if (!t.past.length) t.past = undefined;
        if (age >= 0 && age < REST) { this.rest(t.id, r.id, REST - age); return REST - age; }
      }
    }
    return 0;
  }
  private rest(id: string, key: string, sec: number) {
    let map = this.rests.get(id);
    if (!map) this.rests.set(id, (map = new Map()));
    map.set(key, this.now() + sec);
  }

  private view(t: Th) {
    const c = this.who(t.id);
    const replies: readonly Reply[] = t.ask?.replies ?? this.openers(t, c);
    return { contact: c, messages: t.msgs, unread: t.unread, typing: !!t.queue[0]?.typing, replies, prompt: t.ask?.prompt, asked: !!t.ask, typingBy: t.queue[0]?.typing ? t.queue[0].t.by : undefined };
  }
  get threads() { return [...this.all.values()].filter((t) => (t.msgs.length || t.queue.length) && !this.hidden(t.id)).sort((a, b) => b.last - a.last).map((t) => this.view(t)); }
  thread(id: string) { if (this.hidden(id)) return undefined; const t = this.all.get(id) ?? (this.book.has(id) ? this.make(id) : undefined); return t && this.view(t); }

  get time() { return this.now(); }
  watch(f: () => boolean | void) { this.watchers.add(f); return () => { this.watchers.delete(f); }; }
  incoming(id: string) { return !!this.all.get(id)?.queue.length; }
  idle(id: string) { const t = this.all.get(id); return !t?.ask; }

  send(t: TextSpec) {
    if (!t || typeof t.from !== 'string') return false;
    const once = t.once ? String(t.once) : undefined;
    if (once && this.seen(once)) return false;
    const may = calmText(t, this.book.get(t.from));
    if (!may) return false;
    t = may;
    const raw: readonly unknown[] = Array.isArray(t.text) ? t.text : t.text ? [t.text] : [];
    const parts = raw.filter((p): p is string => typeof p === 'string' && !!p.trim());
    if (!parts.length && t.attach) parts.push('');
    const ask = makeAsk(t.replies, t);
    if (ask) ask.replies = this.fitReplies(ask.replies, t.by ?? t.from);
    for (const id of [t.from, t.by]) if (id && !this.book.has(id)) { this.book.set(id, this.who(id)); this.old.add(id); }
    if (!parts.length && !ask) { if (once) { this.once.add(once); this.touch(); } return true; }
    const th = this.make(t.from);
    if (ask) this.supersede(th);
    const total = parts.reduce((s, p) => s + typingTime(p) + gapTime(p), 0);
    const pace = (total > 7 ? Math.max(0.55, 7 / total) : 1) * (t.urgent ? 0.75 : 1);
    const lead = !parts.length ? 0 : (t.urgent ? 0.2 : 0.42) + wobble(t.from + parts[0], this.n) * 0.06;
    const o: Out = { t, parts, i: 0, wait: th.queue.length && parts.length ? lead + 0.3 : lead, typing: false, pace, ask };
    if (once) { o.once = once; this.held.add(once); }
    if (t.now) {
      th.queue.unshift(o);
      while (this.live(th) && th.queue[0] === o) this.land(th, o);
    } else { th.queue.push(o); this.busy.add(th); }
    return true;
  }

  private supersede(th: Th) {
    th.ask = undefined;
    for (const o of th.queue) if (o.after !== undefined) o.after = undefined;
  }

  private settle(o: Out) { if (o.once) { this.held.delete(o.once); this.once.add(o.once); o.once = undefined; this.touch(); } }

  private land(th: Th, o: Out) {
    const t = o.t, end = o.i >= o.parts.length - 1;
    if (calmPlay() && (!textAllowed(o.parts[o.i]) || (end && !attachAllowed(t.attach)) || this.hidden(th.id))) { this.drop(th, o); return; }
    this.settle(o);
    let m: Msg | undefined;
    const first = o.i === 0;
    if (o.parts.length) {
      m = { id: this.n++, mine: false, text: o.parts[o.i], hour: this.hour(), at: this.played() };
      if (t.by) m.by = t.by;
      if (end && t.attach) m.attach = t.attach;
      if (m.text.includes('@')) this.slots.set(m, m.text);
      this.fit(m, th.id);
      if (t.save === false) m.temp = true;
      this.readAll(th);
      this.add(th, m); th.unread = Math.min(th.unread + 1, th.msgs.length);
      th.heard = this.now();
    }
    o.i++; o.typing = false;
    o.wait = gapTime(m?.text ?? '') * o.pace;
    if (end) {
      const k = th.queue.indexOf(o);
      if (k >= 0) th.queue.splice(k, 1);
      if (o.ask) this.offer(th, o.ask);
      if (o.after !== undefined) this.offer(th, o.after ?? undefined);
    }
    if (m) { const msg = m; guard(() => this.h.arrived(this.who(th.id), msg, t, first)); }
    if (this.live(th)) this.changed(th.id, !!m && !m.temp);
  }
  private drop(th: Th, o: Out) {
    th.queue = th.queue.filter((q) => q !== o);
    if (o.once) this.held.delete(o.once);
    if (o.after !== undefined) this.offer(th, o.after ?? undefined);
    this.changed(th.id, false);
  }
  private readAll(th: Th) {
    th.reading = 0;
    for (let i = th.msgs.length - 1; i >= 0; i--) { const m = th.msgs[i]; if (m.mine) { if (m.read) break; m.read = true; } }
  }
  private add(th: Th, m: Msg) {
    th.msgs.push(m); th.last = m.at + (++this.order) * 1e-6;
    if (th.msgs.length > PER_THREAD) th.msgs.splice(0, th.msgs.length - PER_THREAD);
  }
  private offer(th: Th, a: Ask | undefined) {
    th.ask = a;
    if (a?.left !== undefined) this.busy.add(th);
  }

  say(to: string, text: string, attach?: Attachment) {
    const body = typeof text === 'string' ? text : '';
    if (!body && !attach) return;
    if (this.hidden(to) || !textAllowed(body) || !attachAllowed(attach)) return;
    const th = this.make(to), m: Msg = { id: this.n++, mine: true, text: body, hour: this.hour(), at: this.played(), read: false, ...(attach && { attach }) };
    if (body.includes('@')) this.slots.set(m, body);
    this.fit(m, to);
    this.add(th, m);
    const wait = readTime(body, this.now() - th.heard < 30) + wobble(body, this.n) * 0.08;
    th.reading = th.reading > 0 ? Math.min(2, Math.max(th.reading, wait * 0.6) + 0.15) : wait;
    this.busy.add(th);
    guard(this.h.sent && (() => this.h.sent!()));
    this.changed(to);
  }
  ask(id: string, replies: readonly Reply[], o: AskOpts = {}) {
    if (calmPlay() && (this.hidden(id) || (Array.isArray(replies) && replies.length && (!clean(replies).length || !calmText({ from: id, prompt: o?.prompt }))))) return;
    const th = this.make(id), tail = th.queue[th.queue.length - 1], a = makeAsk(replies, o ?? {});
    if (a) a.replies = this.fitReplies(a.replies, id);
    this.supersede(th);
    if (tail) { if (a) tail.after = a; else if (th.queue.some((q) => q.ask)) tail.after = null; }
    else this.offer(th, a);
    this.changed(id, false);
  }
  withdraw(prompt: string) {
    if (prompt === undefined || prompt === null) return;
    for (const th of [...this.all.values()]) {
      let hit = false;
      if (th.ask && th.ask.prompt === prompt) { th.ask = undefined; hit = true; }
      const kept: Out[] = [];
      for (const o of th.queue) {
        if (o.after && o.after.prompt === prompt) { o.after = undefined; hit = true; }
        if (o.t.prompt === prompt || (o.ask && o.ask.prompt === prompt)) {
          hit = true; this.settle(o);
          if (o.after !== undefined) {
            const prev = kept[kept.length - 1];
            if (prev) prev.after = o.after; else this.offer(th, o.after ?? undefined);
          }
          continue;
        }
        kept.push(o);
      }
      if (!hit) continue;
      th.queue = kept;
      this.changed(th.id, false);
    }
  }
  pending(prompt: string) {
    if (prompt === undefined || prompt === null) return false;
    for (const th of this.all.values()) {
      if (th.ask && th.ask.prompt === prompt) return true;
      if (th.queue.some((o) => o.t.prompt === prompt || o.after?.prompt === prompt)) return true;
    }
    return false;
  }
  reply(id: string, replyId: string) {
    const th = this.hidden(id) ? undefined : this.all.get(id) ?? (this.book.has(id) ? this.make(id) : undefined);
    if (!th) return false;
    const r = this.view(th).replies.find((q) => q.id === replyId);
    if (!r || !replyAllowed(r) || blockOf(r)) return false;
    const ask = th.ask;
    if (ask) {
      if (r.keep) { ask.replies = ask.replies.filter((q) => q !== r); if (!ask.replies.length) th.ask = undefined; } else th.ask = undefined;
    } else if (casual(r)) this.rest(id, r.id, REST);
    const before = new Set(th.queue);
    this.say(id, r.text);
    guard(r.run && (() => r.run!()));
    if (r.keep && ask && this.live(th) && th.ask === ask && th.queue.some((o) => !before.has(o))) {
      th.ask = undefined;
      if (!th.queue.some((o) => o.ask || o.after !== undefined)) th.queue[th.queue.length - 1].after = ask;
    }
    guard(() => this.h.replied(this.who(id), r, ask?.prompt));
    if (this.live(th)) this.changed(id, false);
    return true;
  }
  react(id: string, emoji: string) {
    const th = this.all.get(id), m = th?.msgs.findLast((q) => q.mine);
    if (!th || !m) return;
    const g = this.book.get(id)?.gender, e = typeof emoji === 'string' && emojiAllowed(emoji) ? (g ? emojiOf(emoji, g) ?? emoji : emoji) : '';
    if (emoji && !e) return;
    if ((m.reaction ?? '') === e && m.read) return;
    if (e) m.reaction = e; else delete m.reaction;
    this.readAll(th);
    this.changed(id, !m.temp);
  }
  seen(once: string) { return this.held.has(once) || this.once.has(once); }
  get unread() { let n = 0; for (const t of this.all.values()) n += t.unread; return n; }
  markRead(id: string) { const t = this.all.get(id); if (t?.unread) { t.unread = 0; this.changed(id); } }
  art(name: string, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) { if (artAllowed(name)) this.arts.set(name, draw); }
  onChange(fn: (id: string) => void) { this.subs.add(fn); return () => { this.subs.delete(fn); }; }

  seed(id: string, lines: readonly SeedLine[]) {
    if (typeof id !== 'string' || !Array.isArray(lines)) return false;
    const ok = lines.filter((l) => l && typeof l === 'object' && ((typeof l.text === 'string' && l.text.trim()) || l.attach)).slice(-PER_THREAD);
    if (!ok.length) return false;
    const key = `${id}\n${ok.map((l) => `${l.mine ? 1 : 0}${written(l.text ?? '')}${l.attach?.type ?? ''}`).join('\n')}`;
    if (this.seeds.has(key)) return false;
    this.seeds.add(key);
    const th = this.make(id), p = this.played(), hr = this.hour();
    let cutAt = 0;
    while (cutAt < th.msgs.length && this.sown.has(th.msgs[cutAt])) cutAt++;
    const next = th.msgs[cutAt], prev = th.msgs[cutAt - 1];
    const step = 20;
    let end = Math.min(next ? next.at - 60 : Infinity, p - REST - 60 - (hash(id) % 480));
    if (prev) end = Math.max(end, prev.at + ok.length * step);
    const made = ok.map((l, i): Msg => {
      const at = Number.isFinite(l.ago) ? p - Math.max(0, l.ago!) : end - (ok.length - 1 - i) * step;
      const hour = Number.isFinite(l.hour) ? l.hour! : (((hr - Math.min(10, Math.max(0, p - at) / 120)) % 24) + 24) % 24;
      const m: Msg = { id: this.n++, mine: !!l.mine, text: typeof l.text === 'string' ? l.text : '', hour, at, read: true };
      if (l.attach) m.attach = l.attach;
      if (l.by) m.by = l.by;
      if (l.reaction) m.reaction = l.reaction;
      if (m.text.includes('@')) this.slots.set(m, m.text);
      this.fit(m, id);
      this.sown.add(m);
      return m;
    });
    th.msgs.splice(cutAt, 0, ...made);
    if (th.msgs.length > PER_THREAD) th.msgs.splice(0, th.msgs.length - PER_THREAD);
    if (!next) th.last = th.msgs[th.msgs.length - 1].at;
    this.keptTexts.sown(th, made);
    this.changed(id);
    return true;
  }

  remove(id: string) {
    const th = this.all.get(id);
    if (!th) return false;
    const had = !!(th.msgs.length || th.queue.length || th.ask);
    for (const o of th.queue) this.settle(o);
    th.queue = []; th.ask = undefined; th.msgs = []; th.unread = 0; th.reading = 0;
    this.all.delete(id); this.busy.delete(th); this.rests.delete(id);
    if (had) this.changed(id);
    return had;
  }

  tick(dt: number) {
    if (!(dt > 0) || !Number.isFinite(dt)) return;
    this.clock += dt;
    this.keptTexts.look();
    if (this.h.world && (this.follow -= dt) <= 0) { this.follow = 1; this.refollow(); }
    for (const th of this.busy) {
      if (th.reading > 0 && (th.reading -= dt) <= 0) { this.readAll(th); this.changed(th.id, false); }
      if (!this.live(th)) continue;
      const o = th.queue[0];
      if (o && (th.reading <= 0 || o.typing) && (o.wait -= dt * (th.queue.length > 2 ? 1.6 : 1)) <= 0) {
        if (!o.typing && o.parts.length) {
          const s = o.parts[o.i], last = o.i === o.parts.length - 1;
          o.typing = true;
          o.wait = Math.max(0.5, typingTime(s, last && !!o.t.attach) * o.pace * (1 + wobble(s, this.n) * 0.08));
          this.changed(th.id, false);
        } else this.land(th, o);
      }
      if (!this.live(th)) continue;
      const a = th.ask;
      if (a?.left !== undefined && (a.left -= dt) <= 0) { th.ask = undefined; guard(a.onExpire); if (this.live(th)) this.changed(th.id, false); }
      if (this.live(th) && !th.queue.length && th.reading <= 0 && th.ask?.left === undefined) this.busy.delete(th);
    }
    if (calmPlay()) for (const th of this.all.values()) if (th.ask && !th.ask.replies.every(replyAllowed)) { const l = calmReplies(th.ask.replies); th.ask = l.length ? { ...th.ask, replies: l } : undefined; this.changed(th.id, false); }
    if (this.watchers.size && (this.poll -= dt) <= 0) {
      this.poll = 0.5;
      for (const f of [...this.watchers]) { let on: boolean | void = false; guard(() => { on = f(); }); if (on === false) this.watchers.delete(f); }
    }
    if (this.rests.size && (this.wake -= dt) <= 0) { this.wake = 1; this.rouse(); }
    if (this.dirty >= 0 && (this.dirty -= dt) < 0) this.flush();
  }
  private rouse() {
    const now = this.now();
    for (const [id, map] of this.rests) {
      let up = false;
      for (const [k, until] of map) if (until <= now) { map.delete(k); up = true; }
      if (!map.size) this.rests.delete(id);
      if (up) this.changed(id, false);
    }
  }

  flush() {
    this.dirty = -1;
    const { o, h } = this.once.save(ONCE_ROOM, MAX_ONCE);
    const s = this.seeds.save(1200, 160, false).h;
    const g = this.people();
    const head: { o: string[]; h?: string; s?: string; g?: Record<string, object>; t: unknown[] } = { o, ...(h && { h }), ...(s && { s }), ...(g && { g }), t: [] };
    let room = BUDGET - size(head) - 16;

    const rank = (t: Th) => (this.book.get(t.id)?.pinned ? 1 : 0);
    const list = [...this.all.values()].filter((t) => t.msgs.some((m) => !m.temp)).sort((a, b) => rank(b) - rank(a) || b.last - a.last).slice(0, MAX_THREADS);
    const rows = list.map((t) => {
      const c = this.who(t.id), ms = t.msgs.filter((m) => !m.temp).slice(-SAVED_PER_THREAD).reverse();
      return { t, name: cut(String(c.name ?? t.id), 60), ms, out: [] as unknown[][], full: false };
    });
    for (let k = 0; k < SAVED_PER_THREAD && room > 0; k++) for (const r of rows) {
      const m = r.ms[k];
      if (!m || r.full) continue;
      let row = pack(m);
      if (!row[1] && !row[4]) { r.full = true; continue; }
      const extra = k === 0 ? size([r.t.id, r.name, r.t.unread, []]) : 0;
      let n = size(row) + extra;
      if (n > room && k === 0 && room - extra > 120) { row = [row[0], cut(String(row[1]) || '…', Math.floor((room - extra - 40) / 3)), row[2], row[3]]; n = size(row) + extra; }
      if (n > room) { r.full = true; continue; }
      room -= n; r.out.unshift(row);
    }
    head.t = rows.filter((r) => r.out.length).sort((a, b) => b.t.last - a.t.last)
      .map((r) => [r.t.id, r.name, Math.min(r.t.unread, r.out.filter((x) => !x[0]).length), r.out]);
    guard(() => this.h.store('texts', head));
    this.prune();
  }
  private people() {
    const out: Record<string, object> = {}, ids = new Set<string>();
    for (const th of this.all.values()) {
      if (!th.msgs.length && !th.queue.length && !this.keptTexts.hides(th.id)) continue;
      ids.add(th.id);
      for (const k of this.book.get(th.id)?.members ?? []) ids.add(k);
      for (const m of th.msgs) if (m.by) ids.add(m.by);
    }
    for (const id of ids) {
      const c = this.who(id);
      if (!isPerson(c)) { if (c.service) out[id] = { name: cut(c.name, 60), service: true }; continue; }
      out[id] = { gender: c.gender, name: cut(String(c.name ?? id), 60), ...(c.role && { role: cut(c.role, 60) }), ...(c.identity && { identity: cut(c.identity, 120) }) };
    }
    return Object.keys(out).length ? out : undefined;
  }
  private prune() {
    if (this.all.size <= MAX_LIVE_THREADS) return;
    const idle = [...this.all.values()].filter((t) => !t.ask && !this.busy.has(t) && !this.book.get(t.id)?.pinned).sort((a, b) => a.last - b.last);
    for (const t of idle.slice(0, this.all.size - MAX_LIVE_THREADS)) this.all.delete(t.id);
  }
}
