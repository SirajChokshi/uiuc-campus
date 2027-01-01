
import type { XZ } from '../../../../core/data.ts';
import type { StoryChapter, StoryPort } from '../../../activities/phone-story/link.ts';
import { learnSlots } from '../../phone-messages/persona.ts';
import type { SeedLine } from '../../phone-messages/store.ts';
import type { Attachment, Contact, Messages, Reply, TextSpec } from '../../phone-os/api.ts';
import { calmPlay, textAllowed } from '../../peaceful-texts/judge.ts';
import { answerAllowed, calmLines } from '../../peaceful-texts/offers.ts';
import { calmChapter, calmExtra, chapterAllowed, chatAllowed } from '../../peaceful-texts/story.ts';
import { fill } from '../book.ts';
import book, { ASIDES, BREATHER, CHATTER, CHIP, CLUB, EVE, EVE_EXTRA, EXTRA, INTRODUCED, MORNING, NEARBY, RECALL, REROUTE, SET_OFF, SKIP_PART, type Chat, type Turn } from '../lines/story.ts';
import type { Answer, Lines, Pitch } from '../types.ts';

learnSlots([ASIDES, BREATHER, EVE, EVE_EXTRA, EXTRA, INTRODUCED, MORNING, NEARBY, RECALL, REROUTE, SET_OFF, SKIP_PART, book]);

export const KEY = 'story';
export const PROMPT = 'story.invite';
export const T = {
  recover: 6,
  grace: 40,
  unopened: 45,
  won: 1, lost: 9, morning: 4,
  group: 4, aside: 3, next: 3,
  patience: 90,
  settle: 3,
  nudge: 480, nudgeLater: 720,
  hold: 45,
};
const NEAR = 15, SIGHT = 60, POLL = 0.5;

export type Inbox = Messages & { seed(id: string, lines: readonly SeedLine[]): boolean; incoming(id: string): boolean };

export interface World {
  messages: Inbox;
  load<V>(key: string, fallback: V): V;
  store(key: string, v: unknown): void;
  me(): XZ;
  route(at: XZ | null, name?: string): void;
  waypoint(): XZ | null;
  calm(): boolean;
  dist(m: number): string;
  money(v: number): string;
  placeName(at: XZ): string;
}

interface Kept {
  d?: number;
  i?: number; e?: number;
  l?: number; n?: number;
  g?: number; q?: number;
  x?: number;
  k?: number;
}

export type Mode = 'idle' | 'due' | 'open' | 'later' | 'going' | 'lost' | 'left' | 'running';

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
const pitchOf = (id: string): Pitch | undefined => { const p = book.byId?.[id]?.[0]; return p && calmChapter(p); };

export class StoryTexts {
  private w: World;
  private p: StoryPort;
  private M: Inbox;
  private kept: Kept;
  at = -1;
  mode: Mode = 'idle';
  private wait = 0;
  private idle = 0;
  private poll = 0;
  private asked = false;
  private eve = false;
  private losses = 0;
  private lossDue = false;
  private shape = '';
  private expect = false;
  private filled = false;
  private gone = false;
  private later: { t: number; after?: string; run(hushed: boolean): void }[] = [];
  private held = 0;
  private called = false;
  private setOff = false;
  private owed = -1;
  private used = new Set<Chat>();
  private known = new Set<string>();
  private openers = new Map<string, () => readonly Reply[]>();
  private begun = false;
  private fresh: boolean;
  private acc = 0;
  private dawn = T.morning;

  constructor(w: World, p: StoryPort) {
    this.w = w; this.p = p; this.M = w.messages;
    const raw = w.load<Kept | null>(KEY, null);
    this.kept = raw && typeof raw === 'object' ? { d: num(raw.d), i: num(raw.i), l: num(raw.l), n: num(raw.n), e: num(raw.e), k: num(raw.k), x: num(raw.x), g: num(raw.g), q: num(raw.q) } : {};
    this.fresh = !raw;
  }

  get supported() { return this.p.chapters.length > 0 && this.p.chapters.every((c) => pitchOf(c.id) && EXTRA[c.id]); }
  private get c(): StoryChapter { return this.p.chapters[this.at]; }
  private get n() { return this.at + 1; }
  private get host() { return pitchOf(this.c.id)!.from; }
  private get pitch(): Pitch {
    if (this.eve) return calmChapter(EVE);
    const p = pitchOf(this.c.id)!;
    return this.at === 0 && this.kept.k ? calmChapter({ ...p, ...INTRODUCED }) : p;
  }
  private get extra() { return calmExtra(this.eve ? { ...EXTRA[this.c.id], ...EVE_EXTRA } : EXTRA[this.c.id]); }
  private isEve(i: number) { return i === this.p.chapters.length - 1 && this.p.nightOwed(); }
  private next() { return this.p.chapters.findIndex((c) => !this.p.completions(c.id) && chapterAllowed(c)); }
  private done(i: number) { return this.p.completions(this.p.chapters[i].id) > 0 && chapterAllowed(this.p.chapters[i]); }
  private told(i: number) { return !!((this.kept.d ?? 0) & (1 << i)); }
  private keep(k: Kept) {
    Object.assign(this.kept, k);
    this.w.store(KEY, Object.fromEntries(Object.entries(this.kept).filter(([, v]) => v)));
  }
  private tell(i: number) { this.keep({ d: (this.kept.d ?? 0) | (1 << i) }); }


  private meet(id: string) {
    let openers = this.openers.get(id);
    if (!openers) this.openers.set(id, (openers = () => this.opening(id)));
    const had = this.M.get(id), who = this.p.person?.(id);
    if (had?.openers === openers && this.known.has(id) && (!who || who.gender === had.gender)) return;
    const c = book.contacts.find((q) => q.id === id);
    if (!c) return;
    this.known.add(id);
    const members = id === CLUB && this.done(this.p.chapters.length - 1) ? [...(c.members ?? []), CHIP] : c.members;
    const kept = this.M.restored?.(id) ? undefined : had;
    this.M.contact({ ...kept, ...c, ...(who && { gender: who.gender, role: who.role }), ...(members && { members }), openers } satisfies Contact);
  }
  private has(id: string) { return (this.M.thread(id)?.messages.length ?? 0) > 0; }
  private empty(id: string) { return !this.has(id) && !this.M.incoming(id); }
  private sow(id: string, lines: SeedLine[]) {
    this.meet(id);
    for (const l of lines) if (l.by) this.meet(l.by);
    this.M.seed(id, lines);
  }


  private words(c: StoryChapter, lines: Lines | undefined) {
    if (!lines?.length) return [];
    const v = { name: c.name, place: this.place(c), pay: this.w.money(c.reward), dist: this.w.dist(gap(this.w.me(), c.at)), about: c.about };
    return calmLines(lines.map((s) => this.M.words?.(fill(s, v), pitchOf(c.id)?.from ?? '') ?? fill(s, v)));
  }
  private place(c: StoryChapter) { return c.place || this.w.placeName(c.at); }
  private pin(c: StoryChapter): Attachment {
    const i = this.p.chapters.indexOf(c);
    return { type: 'place', at: [Math.round(c.at[0]), Math.round(c.at[1])], name: this.place(c), detail: `Chapter ${i + 1} · ${c.name}` };
  }
  private send(t: TextSpec) { this.meet(t.from); if (t.by) this.meet(t.by); return this.M.send(t); }
  private turns(list: readonly Turn[]) {
    list.forEach((t, k) => this.send({ from: CLUB, by: t.by, text: t.text, ...(k > 0 && { quiet: true }) }));
  }
  private answer(to: string, a: Answer, replies?: Reply[]) {
    if (a.react) this.M.react(to, a.react);
    const text = this.at >= 0 ? this.words(this.c, a.back) : [...(a.back ?? [])];
    if (text.length) this.send({ from: to, text, ...(replies?.length && { replies, prompt: PROMPT }) });
    else if (replies?.length) this.M.ask(to, replies, { prompt: PROMPT });
  }


  private begin() {
    this.begun = true;
    for (const c of book.contacts) if (this.has(c.id)) this.meet(c.id);
    const all = this.p.chapters.map((_, i) => i).filter((i) => this.done(i));
    const missing = all.filter((i) => !this.told(i));
    const late = !this.fresh && missing.length ? missing.pop()! : -1;
    this.seed(missing);
    if (late >= 0) this.celebrate(late, T.recover);
    this.follow(T.recover);
  }

  private seed(list: number[]) {
    if (!list.length) return;
    const past = new Map<string, SeedLine[]>(), last = list[list.length - 1];
    const put = (id: string, i: number, lines: SeedLine[], after = 0) => {
      const ago = 600 + (last - i) * 900 - after;
      past.set(id, [...(past.get(id) ?? []), ...lines.map((l, k) => ({ ...l, ago: ago + (lines.length - k) * 20 }))]);
    };
    for (const i of list) {
      const c = this.p.chapters[i], p = pitchOf(c.id)!, yes = p.accept[0];
      put(p.from, i, [{ text: this.words(c, p.open)[0] }, { mine: true, text: yes.say, ...(yes.react && { reaction: yes.react }) }, ...this.words(c, p.won?.[0]).map((text) => ({ text }))]);
      const a = ASIDES[c.id];
      if (a) put(a.from, i, a.text.slice(0, 2).map((text) => ({ text })));
      this.keep({ d: (this.kept.d ?? 0) | (1 << i) });
    }
    put(CLUB, last, calmExtra(EXTRA[this.p.chapters[last].id]).group.flatMap((t) => [t.text].flat().map((text) => ({ by: t.by, text }))), 250);
    for (const [id, lines] of past) if (!this.has(id)) this.sow(id, lines);
  }

  private follow(wait: number) {
    this.M.withdraw(PROMPT);
    this.at = this.next();
    this.asked = false; this.idle = 0; this.losses = 0; this.lossDue = false; this.shape = ''; this.wait = wait; this.filled = this.gone = this.called = this.setOff = false; this.held = 0;
    if (this.at < 0) { this.mode = 'idle'; return; }
    this.eve = this.isEve(this.at);
    this.mode = 'due';
    if (this.p.active() === this.c.id) { this.mode = 'running'; return; }
    if (this.p.unfinished() === this.c.id) { this.mode = 'left'; this.restore(); return; }
    if (this.kept.i === this.n && this.kept.x === this.n && !this.has(this.host) && !(this.kept.e && !this.eve)) {
      this.mode = 'later'; this.restore();
      this.M.markRead(this.host);
      return;
    }
    if (this.kept.i === this.n && this.has(this.host)) {
      const going = this.kept.g === this.n;
      this.asked = this.kept.q === this.n;
      if (!!this.kept.e && !this.eve) {
        if (!going) { this.wait = T.morning; return; }
        this.eve = true;
      }
      this.mode = going ? 'going' : this.kept.l === this.n ? 'later' : 'open';
      this.restore();
    }
  }


  invite(i: number): boolean {
    if (!this.supported) return false;
    if (!this.begun) this.begin();
    if (calmPlay() && this.p.chapters[i] && !chapterAllowed(this.p.chapters[i])) { if (this.next() !== this.at) this.follow(0); return true; }
    if (i !== this.next()) return true;
    if (i !== this.at) this.follow(0);
    if (this.mode !== 'due') return true;
    this.called = true;
    if (this.later.length || this.owed >= 0) this.wait = 0;
    else if (this.free()) this.deliver();
    else this.wait = T.settle;
    return true;
  }

  private free() { return this.w.calm() && !this.p.active(); }

  routedTo(at: XZ) {
    if (!this.begun || this.at < 0 || this.gone || gap(at, this.c.at) >= 4) return;
    if (this.mode !== 'open' && this.mode !== 'later' && this.mode !== 'lost' && this.mode !== 'left') return;
    const a = this.mode === 'open' ? this.pitch.accept[0] : this.extra.back;
    this.M.withdraw(PROMPT);
    this.lossDue = false;
    if (this.kept.i !== this.n) this.keep({ i: this.n, e: this.eve ? 1 : 0 });
    this.M.say(this.host, a.say);
    this.accept(this.c, a, true);
  }

  started(id: string) {
    if (!this.begun) return;
    if (this.at < 0 || id !== this.c.id) return;
    const wp = this.w.waypoint();
    if (wp && gap(wp, this.c.at) < 4) this.w.route(null);
    this.M.withdraw(PROMPT);
    if (!this.has(this.host) && this.kept.i === this.n) this.keep({ i: 0 });
    this.mode = 'running'; this.lossDue = false; this.shape = ''; this.gone = this.filled = false;
    if (this.kept.l || this.kept.x || this.kept.g) this.keep({ l: 0, x: 0, g: 0 });
  }

  ended(id: string, won: boolean, cause?: string) {
    if (!this.begun) return;
    const i = this.p.chapters.findIndex((c) => c.id === id);
    if (i < 0) {
      if (this.mode === 'due') this.wait = Math.max(this.wait, id === 'intro' && !this.called ? T.grace : T.recover);
      return;
    }
    if (!chapterAllowed(this.p.chapters[i])) { if (this.next() !== this.at) this.follow(T.recover); return; }
    if (won) {
      if (!this.told(i)) this.celebrate(i, T.won);
      else if (this.p.completions(id) > 1) {
        const c = this.p.chapters[i], p = pitchOf(c.id)!, again = p.won?.[1];
        if (again) this.after(T.won, (hush) => { if (hush) return; this.send({ from: p.from, text: this.words(c, again) }); this.after(T.next, () => {}, p.from); });
      }
      if (this.next() !== this.at) this.follow(T.grace);
      return;
    }
    if (i !== this.at) return;
    this.idle = 0; this.shape = '';
    if (cause === 'failed' || cause === 'down' || cause === undefined) { this.mode = 'lost'; this.losses++; this.lossDue = true; this.wait = T.lost; }
    else { this.mode = 'later'; this.keep({ l: this.n }); }
  }

  private after(t: number, run: (hushed: boolean) => void, after?: string) { this.later.push({ t, run, after }); }

  private celebrate(i: number, wait: number) {
    this.flush();
    this.owed = i;
    this.p.hold(T.hold);
    this.after(wait, (hushed) => this.flushWon(hushed));
  }
  private flush() { for (let q = this.later.shift(); q; q = this.later.shift()) q.run(true); }
  private flushWon(hushed: boolean) {
    const i = this.owed;
    if (i < 0) return;
    this.owed = -1;
    const c = this.p.chapters[i], p = pitchOf(c.id)!, x = calmExtra(EXTRA[c.id]), a = ASIDES[c.id];
    const say = (t: TextSpec, hush: boolean) => this.send(hush ? { ...t, now: true, quiet: true } : t);
    this.tell(i);
    if (this.kept.i === i + 1) this.keep({ i: 0, e: 0, l: 0, n: 0, k: 0, x: 0, g: 0, q: 0 });
    this.known.delete(CLUB);
    say({ from: p.from, text: this.words(c, p.won?.[0]) }, hushed);
    this.after(T.group, (hush) => {
      x.group.forEach((t, k) => say({ from: CLUB, by: t.by, text: t.text, ...(k > 0 && { quiet: true }) }, hush));
      if (a) this.after(T.aside, (h2) => { say({ from: a.from, text: a.text }, h2); this.after(T.next, () => {}, a.from); }, CLUB);
      else this.after(T.next, () => {}, CLUB);
    }, p.from);
  }


  private deliver() {
    this.flush();
    const c = this.c;
    this.eve = this.isEve(this.at);
    if (this.at === 0 && this.p.introduced?.()) this.keep({ k: 1 });
    const p = this.pitch, lines = this.words(c, p.open);
    if (!this.eve) for (const [k, v] of Object.entries(RECALL[c.id] ?? {})) { const s = v[this.p.recall(k) - 1]; if (s && textAllowed(s)) lines.splice(lines.length - 1, 0, s); }
    this.mode = 'open'; this.idle = 0; this.asked = false; this.gone = false; this.filled = true;
    this.keep({ i: this.n, e: this.eve ? 1 : 0, l: this.kept.l === this.n ? this.n : 0, x: 0, g: 0, q: 0 });
    if (this.kept.l === this.n) this.mode = 'later';
    this.p.hold(T.hold);
    const ask = { replies: this.offer(), prompt: PROMPT };
    if (lines.length < 2) { this.send({ from: p.from, text: lines, attach: this.pin(c), ...ask }); return; }
    this.send({ from: p.from, text: lines[0], attach: this.pin(c), prompt: PROMPT });
    this.send({ from: p.from, text: lines.slice(1), ...ask });
  }

  private sunrise() {
    const c = this.c;
    this.eve = false; this.idle = 0;
    this.keep({ e: 0, q: 0 });
    if (!this.near() && !this.w.waypoint()) { this.w.route([c.at[0], c.at[1]], this.place(c)); this.p.chosen(c.id); }
    this.p.hold(T.hold);
    this.answer(this.host, { say: '', back: MORNING }, this.offer());
  }

  private restore() {
    if (this.at < 0) return;
    const host = this.host;
    this.meet(host);
    this.filled = true;
    if (!this.has(host) && !this.M.pending(PROMPT)) {
      const lines = this.mode === 'left' || this.mode === 'lost' ? this.extra.left : this.pitch.open;
      this.keep({ i: this.n, e: this.eve ? 1 : 0 });
      const [one, ...rest] = this.words(this.c, lines);
      this.send({ from: host, text: one, attach: this.pin(this.c), now: true, quiet: true });
      if (rest.length) this.send({ from: host, text: rest, now: true, quiet: true });
    } else if (this.mode === 'left' && !this.M.pending(PROMPT)) {
      const last = this.M.thread(host)?.messages.at(-1)?.text;
      if (last !== this.words(this.c, this.extra.left).at(-1)) this.send({ from: host, text: this.extra.left, now: true, quiet: true });
    }
    const r = this.offer();
    if (r.length) this.M.ask(host, r, { prompt: PROMPT });
    else if (this.M.thread(host)?.prompt === PROMPT) this.M.withdraw(PROMPT);
  }

  private far() { return gap(this.w.me(), this.c.at) > this.p.walkable(); }
  private near() { return gap(this.w.me(), this.c.at) < NEAR; }
  private routed() { const wp = this.w.waypoint(); return !!wp && gap(wp, this.c.at) < 4; }
  private band() { return `${this.mode}:${this.near() ? 'n' : this.far() ? 'f' : 'm'}:${this.mode === 'going' && this.routed()}:${this.p.retryable(this.c.id)}`; }

  private offer(): Reply[] { this.shape = this.band(); const r = this.choices(); this.expect = r.length > 0; return r; }

  private choices(): Reply[] {
    const c = this.c, p = this.pitch, x = this.extra, d = gap(this.w.me(), c.at);
    const busy = () => (this.p.active() && !this.p.enRoute() ? 'Finish what you’re doing first' : '');
    const stop = () => this.p.blocked();
    const way = this.eve ? 'Meet in the morning' : d < NEAR ? 'Right here' : `Route · ${this.w.dist(d)}`;
    const pay = c.reward > 0 ? ` · ${this.w.money(c.reward)}` : '';
    const accept = (id: string, a: Answer, hint?: string): Reply => ({ id, text: a.say, ...(hint && { hint }), intent: 'accept', blocked: busy, run: () => this.accept(c, a) });
    const skip: Reply = { id: 'go', text: x.skip.say, hint: this.eve ? 'Skip to morning and start' : 'Go straight there', intent: 'accept', leave: true, blocked: stop, run: () => this.go(c) };
    const far = this.far() ? [skip] : [];
    const pause = BREATHER[p.from] && answerAllowed(BREATHER[p.from]) ? BREATHER[p.from] : p.later;
    const rest: Reply = { id: 'later', text: pause.say, intent: 'later', run: () => this.putOff(c, pause) };
    switch (this.mode) {
      case 'open': {
        const r = p.accept.slice(0, 2).map((a, k) => accept(`yes${k}`, a, k ? undefined : way + pay));
        if (p.ask && !this.asked) { const a = p.ask; r.push({ id: 'ask', text: a.say, intent: 'ask', keep: true, run: () => { this.asked = true; this.keep({ q: this.n }); this.answer(p.from, a); } }); }
        r.push({ id: 'later', text: p.later.say, intent: 'later', run: () => this.putOff(c, p.later) });
        return r;
      }
      case 'later': return [accept('back', x.back, way + pay), ...far];
      case 'going': {
        if (!this.routed() && !this.near() && REROUTE[p.from]) return [accept('again', REROUTE[p.from], way), ...far];
        if (!far.length) return [];
        return [{ id: 'walk', text: (this.setOff ? 'still on my way' : SET_OFF[p.from]) ?? 'see you soon', hint: 'Follow the route', intent: 'accept', leave: true, run: () => { this.setOff = true; this.shape = ''; } }, ...far];
      }
      case 'lost': {
        const r: Reply[] = [{ id: 'retry', text: x.again.say, hint: this.p.retryable(c.id) ? 'Try again' : 'Go back and start', intent: 'accept', leave: true, blocked: stop, run: () => this.go(c) }];
        if (this.p.wayPast(c.id)) r.push({ id: 'past', text: SKIP_PART.say, hint: 'Skip this section · no medal', intent: 'accept', leave: true, blocked: stop, run: () => { if (this.current(c)) (this.p.wayPast(c.id) ?? (() => this.p.go(c.id)))(); } });
        r.push(rest);
        return r;
      }
      case 'left': return [
        { id: 'resume', text: x.resume.say, hint: this.p.resumes?.(c.id) ? 'Continue from checkpoint' : 'Start from the beginning', intent: 'accept', leave: true, blocked: stop, run: () => this.go(c) },
        rest,
      ];
      case 'idle': case 'due': case 'running': return [];
      default: { const never: never = this.mode; return never; }
    }
  }

  private current(c: StoryChapter) { return this.at >= 0 && this.c === c && !this.done(this.at) && this.mode !== 'running'; }

  private accept(c: StoryChapter, a: Answer, routed = false) {
    if (!this.current(c)) return;
    const host = this.host, near = this.near();
    this.mode = 'going'; this.idle = 0; this.setOff = false;
    this.gone = false; this.filled = true;
    this.keep({ l: 0, x: 0, g: this.n });
    if (routed) this.p.chosen(c.id);
    else if (!near) { this.w.route([c.at[0], c.at[1]], this.place(c)); this.p.chosen(c.id); }
    this.answer(host, near && NEARBY[host] ? { ...a, back: [NEARBY[host]] } : a, this.offer());
  }
  private putOff(c: StoryChapter, a: Answer) {
    if (!this.current(c)) return;
    this.mode = 'later'; this.idle = 0; this.gone = false; this.filled = true;
    this.keep({ l: this.n, g: 0 });
    this.answer(this.host, a, this.offer());
  }
  private go(c: StoryChapter) {
    if (!this.current(c)) return;
    this.p.go(c.id);
  }


  private opening(id: string): readonly Reply[] {
    if (!this.begun) return [];
    if (this.at >= 0 && this.host === id && !this.lossDue) {
      const r = this.choices();
      if (r.length) return r;
    }
    if (this.p.chapters.some((c) => c.id === this.p.active())) return [];
    const pool: Chat[] = [];
    let latest = true;
    for (let i = this.p.chapters.length - 1; i >= 0; i--) {
      if (!this.done(i)) continue;
      if (latest || id !== CLUB) pool.push(...(EXTRA[this.p.chapters[i].id].chat[id] ?? []));
      latest = false;
    }
    if (this.at !== 0) pool.push(...(CHATTER[id] ?? []));
    return pool.map((q, k) => [q, k] as const).filter(([q]) => !this.used.has(q) && chatAllowed(q)).slice(0, 3).map(([q, k]): Reply => ({
      id: `chat${k}`, text: q.say,
      run: () => {
        this.used.add(q);
        if (q.react) this.M.react(id, q.react);
        if (q.back?.length) this.send({ from: id, ...(q.by && { by: q.by }), text: q.back });
        if (q.more) this.turns(q.more);
      },
    }));
  }


  tick(dt: number) {
    if ((this.poll -= dt) > 0) { this.acc += dt; return; }
    const step = this.acc + dt;
    this.acc = 0; this.poll = POLL;
    if (!this.begun) { if (!this.supported) return; this.begin(); }
    this.step(step);
  }

  private step(dt: number) {
    if (this.next() !== this.at) {
      const missing = this.p.chapters.map((_, i) => i).filter((i) => this.done(i) && !this.told(i) && i !== this.owed);
      this.seed(missing);
      this.follow(T.recover);
    }
    for (const id of this.known) if (this.M.get(id)?.openers !== this.openers.get(id)) this.meet(id);

    const calm = this.free();
    const q = this.later[0];
    if (q && calm && !this.p.busy() && !(q.after && this.M.incoming(q.after)) && (q.t -= dt) <= 0) { this.later.shift(); q.run(false); }
    if (this.at < 0) return;
    if (this.mode === 'running') {
      if (this.p.active() === this.c.id) return;
      this.mode = 'later';
    }

    if (this.mode === 'due') {
      const o = this.at === 0 && !this.called ? this.p.opening() : 'over';
      if (o === 'ahead' || (o === 'none' && !this.p.guided)) return;
      if (o === 'none' && this.idle === 0) this.wait = Math.max(this.wait, T.unopened);
      if (!calm) return;
      this.idle += dt;
      if (this.later.length && (this.held += dt) < T.patience) return;
      if ((this.wait -= dt) <= 0) this.deliver();
      return;
    }
    if (this.lossDue) {
      if (!calm || (this.wait -= dt) > 0) return;
      this.lossDue = false;
      const lost = pitchOf(this.c.id)!.lost ?? [];
      if (lost.length && (this.losses <= lost.length || this.losses % 3 === 0)) {
        this.keep({ i: this.n, e: 0 });
        this.filled = true;
        this.eve = false;
        this.send({ from: this.host, text: this.words(this.c, lost[(this.losses - 1) % lost.length]), replies: this.offer(), prompt: PROMPT });
      } else this.restore();
      return;
    }
    if (this.filled && !this.gone && this.empty(this.host)) {
      this.gone = true; this.mode = 'later'; this.idle = 0;
      this.keep({ l: this.n, x: this.n, n: this.n, g: 0 });
    }
    if (this.gone) {
      if (!this.has(this.host)) return;
      this.gone = false; this.shape = '';
    }

    if (this.eve && !this.p.nightOwed() && calm && (this.mode === 'open' || this.mode === 'later' || this.mode === 'going')) {
      if ((this.dawn -= dt) > 0) return;
      this.dawn = T.morning;
      if (this.mode === 'going') { this.sunrise(); return; }
      this.M.withdraw(PROMPT);
      this.keep({ l: 0 });
      this.deliver();
      return;
    }

    const want = this.band();
    if (want !== this.shape || (this.expect && !this.M.pending(PROMPT))) this.restore();

    if (calm && (this.mode === 'open' || this.mode === 'later') && this.kept.n !== this.n) {
      this.idle += dt;
      const nudge = this.pitch.nudge;
      if (nudge?.length && this.idle > (this.mode === 'open' ? T.nudge : T.nudgeLater) && gap(this.w.me(), this.c.at) >= SIGHT && !this.p.busy() && this.p.suggestions()) {
        this.keep({ n: this.n });
        this.p.hold(20);
        this.send({ from: this.host, text: this.words(this.c, nudge), replies: this.offer(), prompt: PROMPT });
      }
    }
  }
}
