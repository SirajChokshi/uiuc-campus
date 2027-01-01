import type { ActivityInfo } from '../../../activities/api.ts';
import type { Desk, Job } from '../../../activities/phone-offers/hook.ts';
import { sameGender } from '../../../characters/api.ts';
import { hostsActivity } from '../../../activities/phone-offers/people.ts';
import { written } from '../../phone-messages/persona.ts';
import type { Attachment, Contact, PhoneService, Reply, TextSpec } from '../../phone-os/api.ts';
import { calmAbout, offerAllowed } from '../../peaceful-texts/desk.ts';
import { calmPlay, calmText, jobAllowed, textAllowed } from '../../peaceful-texts/judge.ts';
import { answerAllowed, calmLines, calmPitches, hiddenOffer } from '../../peaceful-texts/offers.ts';
import { FALLBACK, type Shelf } from '../book.ts';
import type { Answer, Lines, Pitch } from '../types.ts';
import { PACE, Pacer, Recent, tag, type Moment, type Outcome } from './pacing.ts';
import { about, BOARD, bubbles, BUSY_NOW, Catalog, details, FELL_THROUGH, LATE_ASKS, LATE_NO, LATE_YES, lines, NO_WORK, ONE_MORE, plainName, plainPlace, ready, say, speaker, STOCK, WORK_ASKS, type Facts, type Ready } from './words.ts';

export type Phone = Pick<PhoneService, 'messages' | 'prefs' | 'ownerOf' | 'idle' | 'isOpen' | 'load' | 'store' | 'me' | 'placeName' | 'fmt' | 'dismiss'> & Partial<Pick<PhoneService, 'played'>>;

export interface Options {
  desk(): Desk | null;
  viewing?(): string | null;
  drawn?(art: string): boolean;
  rng?(): number;
}

export const SAVE = 'offers.recent', KEPT = 'offers.open';
type Kept = [string, string, string, string, string, number, number];
const ASKED = 1, QUERIED = 2, LATE = 4, AGAIN_ON = 8;
const LATES = 3, FRESH = 3;
const STEP = 0.5, LOOK = 3;
const AFTER = 3, PATIENCE = 25, STALE = 240;
const CHAIN_FOR = 120, AGAIN = 'offer.again';
const CHAT_REST = 600, EMPTY_REST = 90, CHATS = 2;
const AGAIN_AFTER = 120;
const SCAN = 4;

export const isStory = (kind: string) => kind === 'story' || kind === 'intro';
const theirs = (id: string) => id.startsWith('story.');

interface Offer {
  job: Job; pitch: Ready; facts: Facts; prompt: string;
  asked: boolean; left: number; replies: Reply[];
  tag: string;
  queried?: boolean;
  back?: boolean;
}
interface Taken { key: string; pitch: Ready; facts: Facts; job: Job }
interface FollowUp extends Taken { won: boolean; calm: number; age: number }
export type Cause = 'won' | 'failed' | 'quit' | 'down' | 'swapped';

export class Offers {
  readonly pacer: Pacer;
  readonly open: Offer[] = [];
  private phone: Phone;
  private shelf: Shelf;
  private book: Catalog;
  private o: Options;
  private rng: () => number;
  private recent: Recent;
  private said: Recent;
  private scan = 0;
  private n = 0;
  private acc = 0;
  private look = LOOK;
  private taken?: Taken;
  private follow?: FollowUp;
  private invites: Job[] = [];
  private late = new Map<string, { o: Offer; until: number }>();
  private kept: unknown;
  private hidden: Kept[] = [];
  private count = 0;
  private later: { t: number; run(): void }[] = [];
  private mine = new Map<string, number>();
  private rested = new Map<string, number>();
  private givers?: Map<string, Job[]>;
  private lists = new Map<string, { list: readonly Pitch[]; stock: boolean }>();
  private shown = new Map<string, { until: number; list: Reply[] }>();
  private cast = new Map<string, Contact>();
  private met = new Set<string>();
  private asks = 0;

  constructor(phone: Phone, shelf: Shelf, o: Options) {
    this.phone = phone; this.shelf = shelf; this.o = o;
    this.rng = o.rng ?? Math.random;
    this.pacer = new Pacer(this.rng);
    this.book = new Catalog(shelf);
    const kept = phone.load<unknown>(SAVE, ''), [acts, said] = typeof kept === 'string' ? kept.split('.') : [];
    this.recent = new Recent(acts, 16);
    this.said = new Recent(said, 64);
    this.kept = phone.load<unknown>(KEPT, null);
    for (const t of this.M.threads) if (t.messages.length) this.met.add(t.contact.id);
    for (const c of shelf.contacts ?? []) if (c?.id && !theirs(c.id)) { this.cast.set(c.id, c); this.register(c); }
    this.M.onChange((id) => this.notice(id));
  }

  private get M() { return this.phone.messages; }
  private one<T>(l: readonly T[]): T { return l[Math.floor(this.rng() * l.length) % l.length]; }

  handles(a: ActivityInfo) { const k = a?.kind; return !!k && !isStory(k) && k !== 'taxi' && k !== 'discovery' && !this.phone.ownerOf(a) && jobAllowed(a); }


  private register(c: Contact) {
    const had = this.M.get(c.id), other = had?.openers ?? c.openers;
    const { openers: _, ...merged } = { ...c, ...strip(had, this.M.restored?.(c.id)) };
    if (!this.met.has(c.id)) { this.M.contact(other ? { ...merged, openers: other } : merged); return; }
    this.M.contact({ ...merged, openers: () => {
      const first = other ? [...safe(other, [])] : [];
      return [...first, ...this.openers(c.id).filter((q) => !first.some((x) => x.id === q.id))];
    } });
  }

  private notice(id: string) {
    const c = this.cast.get(id);
    if (!c) return;
    const has = !!this.M.thread(id)?.messages.length;
    if (has === this.met.has(id)) return;
    if (has) this.met.add(id); else { this.met.delete(id); this.shown.delete(id); }
    const now = this.M.get(id);
    if (!has) this.late.delete(id);
    if (!has && now && !c.openers) { const { openers: _, ...rest } = now; this.M.contact(rest); return; }
    this.register(c);
  }

  private known = (id: string) => id === FALLBACK.id || (!theirs(id) && !!this.M.get(id));


  tick(dt: number) {
    if (this.later.length) {
      for (const l of this.later) l.t -= dt;
      if (this.later.some((l) => l.t <= 0)) { const due = this.later.filter((l) => l.t <= 0); this.later = this.later.filter((l) => l.t > 0); due.forEach((l) => l.run()); }
    }
    if ((this.acc += dt) < STEP) return;
    dt = this.acc; this.acc = 0;
    const desk = this.o.desk();
    if (!desk) return;
    if (this.kept) { const k = this.kept; this.kept = null; safe(() => this.restore(k, desk), undefined); this.keep(); }
    const busy = desk.busy, chased = desk.chased, quiet = !!this.phone.prefs.quiet;
    const held = !busy && !chased && (desk.held || !!this.follow || this.phone.isOpen || !this.phone.idle);
    const m: Moment = { busy, chased, held, muted: quiet || !desk.wanted || !desk.guided, open: this.open.length, unasked: 0 };
    for (const q of this.open) if (!q.asked) m.unasked++;
    const go = this.pacer.tick(dt, m);

    if ((this.look -= dt) <= 0) { this.look = LOOK; if (this.open.length) this.tend(desk); }
    else for (const q of this.open) if (q.job.passing && !desk.find(q.job)) { this.drop(q); break; }
    if (!busy && !chased) for (const q of [...this.open]) {
      if (this.phone.isOpen && this.o.viewing?.() === q.pitch.from) continue;
      if ((q.left -= dt) <= 0) this.lapse(q);
    }
    if (this.late.size) for (const [id, l] of this.late) if (l.until <= this.pacer.now) { this.late.delete(id); this.shown.delete(id); this.keep(); }
    if (this.follow) this.followUp(dt, desk, busy || chased);
    if (this.invites.length && !desk.wanted) this.invites = [];
    if (this.invites.length && this.pacer.settled && this.open.length < PACE.open) {
      const j = desk.find(this.invites.shift()!);
      if (j && !this.has(j)) this.deliver(j, false);
      return;
    }
    if ((this.scan -= dt) <= 0 || go) {
      this.scan = SCAN;
      if (desk.nearby && !busy && !chased && !m.muted && this.pacer.mayPass({ ...m, held: !!this.follow || this.phone.isOpen || !this.phone.idle || (desk.tied ?? held) })) {
        const j = this.recent.pick(desk.nearby().filter((q) => this.free(q) && !this.pitches(q).stock), (q) => `a:${q.key}`, this.rng);
        if (j && this.deliver(j, false)) return;
      }
    }
    if (go) this.suggest(desk);
  }

  private free(j: Job) { return this.handles(j.a) && !this.has(j) && !this.pacer.rests(j.key); }
  private save() { this.phone.store(SAVE, `${this.recent.save()}.${this.said.save()}`); }

  private has(j: Job) { return this.open.some((q) => q.job.key === j.key); }

  private tend(desk: Desk) {
    for (const q of [...this.open]) {
      if (!this.M.pending(q.prompt)) { this.drop(q); continue; }
      if (!this.handles(q.job.a) || !desk.find(q.job) || (!q.asked && !desk.wanted)) this.drop(q);
    }
  }

  private suggest(desk: Desk) {
    const free = (j: Job) => this.free(j);
    const novel = (q: Job) => free(q) && !this.recent.lately(`a:${q.key}`, 8) && !this.recent.lately(`k:${q.a.kind}`, 6);
    let j = desk.next(novel) ?? desk.next((q) => free(q) && !this.recent.lately(`a:${q.key}`, 4)) ?? desk.next(free);
    if (j && !j.fresh && this.count < FRESH) {
      const kinds = new Set([j.a.kind]), pool = [j];
      while (pool.length < 4) {
        const k = desk.next((q) => novel(q) && !kinds.has(q.a.kind), true);
        if (!k) break;
        kinds.add(k.a.kind); pool.push(k);
      }
      j = this.one(pool);
    }
    if (!j || !this.deliver(j, false)) this.pacer.nothing();
  }

  raised(j: Job) {
    if (!this.handles(j.a) || this.has(j)) return;
    if (j.invited || j.fresh) { if (!this.invites.some((q) => q.key === j.key)) this.invites.push(j); return; }
    if (this.pacer.settled && this.pacer.now >= this.pacer.due && !this.open.some((q) => !q.asked) && this.open.length < PACE.open && !this.pacer.rests(j.key)) this.deliver(j, false);
  }

  heard(contact: string) {
    if (this.pacer.now - (this.mine.get(contact) ?? -Infinity) > 20) this.pacer.overheard();
  }


  private pitches(j: Job): { list: readonly Pitch[]; stock: boolean } {
    let hit = this.lists.get(j.a.id);
    if (!hit) {
  const list = calmPitches(this.book.written(j.a, j.key, j.aliases).filter((p) => !theirs(String(p.from))), STOCK[0]);
      if (this.lists.size > 600) this.lists.clear();
      this.lists.set(j.a.id, (hit = list.length ? { list, stock: false } : { list: STOCK, stock: true }));
    }
    return hit;
  }

  private voice(id: string, ask = '', back: readonly string[] = []) {
    const ids = this.M.get(id)?.members;
    if (!ids?.length) return undefined;
    return speaker(ids.map((k) => this.M.get(k) ?? { id: k, name: k }), ask, back, this.rng)?.id;
  }
  private static id(p: Pitch) { return `p:${p.from}:${written(lines(p.open)[0] ?? '')}`; }

  private words = (id: string) => (s: string) => this.M.words?.(s, id) ?? written(s);

  private hosted(j: Job, pool: Pitch[]) {
    const host = j.host, desk = this.o.desk();
    if (!host || !desk?.person) return pool;
    const own = pool.filter((p) => {
      const id = p.by ?? p.from, who = desk.person!(id);
      return !!who && who.gender === host.gender && (host.name ? who.name === host.name : hostsActivity(id, j.a.id));
    });
    if (own.length) return own;
    const alike = sameGender(pool, host.gender, (p) => desk.person!(p.by ?? p.from)?.gender ?? null);
    return alike.concat(pool.filter((p) => !desk.person!(p.by ?? p.from)));
  }

  private facts(j: Job, who: string): Facts {
    const a = j.a, P = this.phone, me = P.me();
    const place = plainPlace(safe(() => (a.dynamic ? P.placeName() : P.placeName(a.at)), ''));
    const d = a.dynamic || !a.at ? 0 : Math.hypot(a.at[0] - me[0], a.at[1] - me[1]);
    return {
      name: plainName(j.fresh?.title ?? a.name), place,
      pay: j.pay > 0 ? P.fmt.money(j.pay) : '',
      dist: d > 0 ? P.fmt.dist(d) : '',
      about: about(calmAbout(j.fresh?.text || (j.invited ? j.pitch : a.description)), 130) || about(calmAbout(j.pitch)),
      words: this.words(who),
    };
  }

  private deliver(j: Job, asked: boolean, from?: string): boolean {
    if (!offerAllowed(j)) return false;
    const { list, stock } = this.pitches(j);
    let pool = from ? list.filter((p) => p.from === from) : list;
    if (from && !pool.length) pool = list.filter((p) => p.by === from).map((p) => ({ ...p, from, by: undefined }));
    const idle = this.hosted(j, pool.filter((p) => !this.waiting(p.from))), other = idle.filter((q) => !this.said.rank(Offers.id(q)) && !this.recent.lately(`c:${q.from}`, 3));
    const p = this.said.pick(other.length ? other : idle, Offers.id, this.rng);
    if (!p) return false;
    const pitch = ready(p, { kind: j.a.kind, known: this.known, stock });
    pitch.by ??= this.voice(pitch.from);
    if (this.waiting(pitch.from)) return false;
    const facts = this.facts(j, pitch.by ?? pitch.from);
    let text = bubbles(pitch.open, facts);
    if (j.fresh && !stock) text = [...text, ...bubbles([`oh also: ${j.fresh.title} just opened up.`, calmAbout(j.fresh.text)], facts)];
    if (!text.length) text = [facts.name];

    const o = this.make(j, pitch, facts, tag(Offers.id(p)), asked, text);
    if (calmPlay() && !this.mayOpen(o, text)) return false;
    this.late.delete(pitch.from); this.shown.delete(pitch.from);
    this.open.push(o);
    this.opening(o, text);
    this.count++;
    this.keep();
    this.pacer.sent();
    this.recent.note(`a:${j.key}`); this.recent.note(`k:${j.a.kind}`); this.said.note(Offers.id(p));
    if (!stock) this.recent.note(`c:${pitch.from}`);
    this.save();
    return true;
  }

  private make(job: Job, pitch: Ready, facts: Facts, id: string, asked: boolean, text: string[]): Offer {
    const o: Offer = { job, pitch, facts, tag: id, prompt: `offer.${++this.n}`, asked, left: asked ? PACE.askedLife : PACE.life, replies: [] };
    if (pitch.stock) {
      const more = calmLines(details(job.a.description, text, facts, !!job.a.dynamic));
      pitch.ask = more.length && pitch.ask ? { say: pitch.ask.say, back: more } : undefined;
    }
    o.replies = this.replies(o);
    return o;
  }
  private mayOpen(o: Offer, text: string[]) {
    return text.every(textAllowed) && this.attachments(o).every((attach) => !!calmText({ from: o.pitch.from, by: o.pitch.by, text, attach, replies: o.replies }));
  }
  private opening(o: Offer, text: string[], quiet = false) {
    const [first, second] = this.attachments(o);
    const head = { from: o.pitch.from, by: o.pitch.by, prompt: o.prompt, ...(quiet && { quiet }) };
    if (second) this.send({ ...head, text: text.slice(0, -1), attach: first });
    this.send({ ...head, text: second ? text.slice(-1) : text, attach: second ?? first, replies: o.replies });
  }


  private clock() { return this.phone.played ?? this.pacer.now; }

  private keep() {
    if (this.kept) return;
    const now = this.clock();
    const row = (o: Offer, left: number, f: number): Kept => [o.job.key, o.job.a.id, o.tag, o.pitch.from, o.pitch.by ?? '', Math.round(now + left),
      f | (o.asked ? ASKED : 0) | (o.queried ? QUERIED : 0) | (o.back ? AGAIN_ON : 0)];
    const rows = [...this.open.filter((o) => !o.job.passing).map((o) => row(o, o.left, 0)),
      ...[...this.late.values()].map((l) => row(l.o, l.until - this.pacer.now, LATE)), ...this.hidden];
    this.phone.store(KEPT, rows.length ? rows : null);
  }

  private restore(rows: unknown, desk: Desk) {
    if (!Array.isArray(rows)) return;
    const all = desk.known();
    if (calmPlay()) this.hidden = (rows as Kept[]).filter((r) => Array.isArray(r) && (hiddenOffer(r[0], r[1], r[3]) || (!all.some((j) => j.key === r[0]) && hiddenOffer(r[1], r[1], r[4]))));
    for (const row of (this.hidden.length ? rows.filter((r) => !this.hidden.includes(r as Kept)) : rows).slice(0, PACE.open + LATES) as Kept[]) {
      if (!Array.isArray(row)) continue;
      const [key, id, t, from, by, ends, f] = row;
      if (calmPlay() && !all.some((j) => j.key === key) && typeof from === 'string') { this.hidden.push(row); continue; }
      if (typeof from !== 'string' || !Number.isFinite(ends)) continue;
      const base = all.find((j) => j.key === key);
      if (!base || !this.handles(base.a) || this.has(base)) continue;
      const job = desk.find(base.a.id === id ? base : { ...base, a: { ...base.a, id } }) ?? desk.find(base);
      if (!job) continue;
      const { list, stock } = this.pitches(job);
      const src = list.find((p) => (p.from === from || p.by === from) && tag(Offers.id(p)) === t);
      if (!src) { if (calmPlay()) this.hidden.push(row); continue; }
      const pitch = ready(src.from === from ? src : { ...src, from, by: undefined }, { kind: job.a.kind, known: this.known, stock });
      if (pitch.from !== from) continue;
      if (by && this.known(by)) pitch.by = by; else pitch.by ??= this.voice(from);
      const facts = this.facts(job, pitch.by ?? from), text = bubbles(pitch.open, facts);
      const o = this.make(job, pitch, facts, t, !!(f & ASKED), text);
      if (calmPlay() && !this.mayOpen(o, text)) { this.hidden.push(row); continue; }
      const left = Math.min(ends - this.clock(), PACE.late);
      if (f & LATE) { if (left > 0 && this.met.has(from)) this.late.set(from, { o, until: this.pacer.now + left }); continue; }
      if (this.open.length >= PACE.open || this.waiting(from)) continue;
      o.queried = !!(f & QUERIED); o.back = !!(f & AGAIN_ON);
      o.replies = this.replies(o);
      o.left = Math.max(60, Math.min(left, PACE.askedLife));
      const msgs = this.M.thread(from)?.messages ?? [];
      if (!msgs.length && f & (QUERIED | AGAIN_ON)) continue;
      const landed = o.back ? msgs.length > 0 : msgs.slice(-8).some((m) => !m.mine && text.includes(m.text));
      const whole = o.back || msgs.slice(-8).some((m) => !m.mine && m.text === text[text.length - 1]);
      this.open.push(o);
      this.pacer.resumed(Math.max(0, PACE.life - left));
      if (!landed) this.opening(o, text, true);
      else if (!whole && !o.queried) this.send({ from, by: pitch.by, text: text.slice(msgs.slice(-8).filter((m) => !m.mine && text.includes(m.text)).length), prompt: o.prompt, replies: o.replies, quiet: true });
      else this.M.ask(from, o.replies, { prompt: o.prompt });
    }
    this.shown.clear();
  }

  private waiting(id: string) {
    if (this.open.some((q) => q.pitch.from === id)) return true;
    const t = this.M.thread(id);
    return !!t && (!!t.prompt || t.typing || !!(this.M as { incoming?(id: string): boolean }).incoming?.(id));
  }

  private attachments(o: Offer): Attachment[] {
    const { pitch, job, facts } = o, a = job.a, out: Attachment[] = [];
    const fixed = !a.dynamic && Array.isArray(a.at);
    const art = pitch.art && !(pitch.stock && fixed) && (this.o.drawn?.(pitch.art) ?? true) ? pitch.art : undefined;
    const pin = fixed && (pitch.pin ?? true);
    if (art) out.push({ type: 'photo', art });
    if (pin) {
      const detail = [facts.name, facts.pay || facts.dist].filter(Boolean).join(' · ');
      out.push({ type: 'place', at: [Math.round(a.at[0]), Math.round(a.at[1])], name: facts.place === 'campus' ? facts.name : facts.place, detail });
    }
    return out;
  }

  private send(t: TextSpec) {
    this.mine.set(t.from, this.pacer.now);
    return this.M.send(t);
  }


  private replies(o: Offer): Reply[] {
    const { pitch, facts } = o, out: Reply[] = [];
    const hint = facts.pay ? `Start · ${facts.pay}` : 'Start';
    pitch.accept.forEach((a, i) => out.push({ id: i ? `accept${i + 1}` : 'accept', intent: 'accept', text: say(a.say, facts), hint, leave: true,
      blocked: () => this.o.desk()?.blocked() ?? 'Not available right now', run: () => this.accept(o, a) }));
    if (pitch.ask && !o.queried && !o.back) {
      const a = pitch.ask, back = bubbles(a.back, facts);
      const more = back.length ? back : [facts.about || facts.name];
      out.push({ id: 'ask', intent: 'ask', text: say(a.say, facts), keep: true, run: () => {
        o.left = Math.max(o.left, PACE.linger);
        o.queried = true; this.keep();
        o.replies = o.replies.filter((r) => r.id !== 'ask');
        this.react(pitch.from, a.react);
        this.send({ from: pitch.from, by: pitch.by, text: more, replies: o.replies, prompt: o.prompt });
      } });
    }
    out.push({ id: 'later', intent: 'later', text: o.back ? LATE_NO : say(pitch.later.say, facts), run: () => { this.close(o, 'later'); this.answer(o, pitch.later); } });
    const no = o.back ? undefined : pitch.decline;
    if (no) out.push({ id: 'decline', intent: 'decline', text: say(no.say, facts), run: () => { this.close(o, 'declined'); this.answer(o, no); } });
    return out;
  }

  private react(id: string, emoji?: string) {
    if (emoji) this.later.push({ t: 1.2, run: () => this.M.react(id, emoji) });
  }
  private answer(o: Offer, a: Answer, quiet = false) {
    this.react(o.pitch.from, a.react);
    const back = bubbles(a.back, o.facts);
    if (back.length) this.send({ from: o.pitch.from, by: o.pitch.by, text: back, ...(quiet && { quiet }) });
  }

  private accept(o: Offer, a: Answer) {
    const desk = this.o.desk();
    this.forget(o);
    const prev = this.taken;
    this.taken = { key: o.job.key, pitch: o.pitch, facts: o.facts, job: o.job };
    const ok = !!desk && safe(() => desk.start(o.job), false);
    if (!ok) {
      this.taken = prev;
      this.pacer.ended(o.job.key, 'later', true);
      this.send({ from: o.pitch.from, by: o.pitch.by, text: o.pitch.from === FALLBACK.id ? BOARD.gone : FELL_THROUGH });
      return;
    }
    this.pacer.ended(o.job.key, 'taken');
    this.answer(o, a, true);
  }

  private forget(o: Offer) { const i = this.open.indexOf(o); if (i >= 0) { this.open.splice(i, 1); this.keep(); } }
  private drop(o: Offer) {
    this.forget(o);
    this.M.withdraw(o.prompt);
    this.phone.dismiss(`msg:${o.pitch.from}`);
  }
  private lapse(o: Offer) {
    const id = o.pitch.from;
    if (!o.back && !o.job.passing && this.met.has(id)) {
      this.late.set(id, { o, until: this.pacer.now + PACE.late });
      if (this.late.size > LATES) { const old = this.late.keys().next().value!; this.late.delete(old); this.shown.delete(old); }
      this.shown.delete(id);
    }
    this.close(o, 'ignored');
  }

  private pickUp(id: string) {
    const l = this.late.get(id), desk = this.o.desk();
    this.late.delete(id); this.shown.delete(id);
    if (!l) return;
    const { o } = l, job = desk && this.handles(o.job.a) ? desk.find(o.job) : null;
    if (!desk || !job) { this.keep(); this.reply(id, id === FALLBACK.id ? BOARD.gone : FELL_THROUGH); return; }
    if (desk.busy || desk.chased) {
      this.late.set(id, { ...l, o: { ...o, prompt: `offer.${++this.n}` } }); this.keep();
      this.reply(id, id === FALLBACK.id ? BOARD.busy : BUSY_NOW);
      return;
    }
    if (this.open.length >= PACE.open) this.drop(this.open.find((q) => !q.asked) ?? this.open[0]);
    const again: Offer = { ...o, job, prompt: `offer.${++this.n}`, asked: true, back: true, left: PACE.askedLife, replies: [] };
    again.replies = this.replies(again);
    this.open.push(again);
    this.keep();
    this.send({ from: id, by: o.pitch.by, text: this.one(LATE_YES), replies: again.replies, prompt: again.prompt });
  }

  private close(o: Offer, how: Outcome) {
    this.drop(o);
    this.pacer.ended(o.job.key, how, o.asked);
    if (how !== 'taken') this.o.desk()?.pass(o.job);
  }


  started(a: ActivityInfo) {
    const key = this.o.desk()?.keyOf(a) ?? a.id;
    if (this.taken && this.taken.key !== key) this.taken = undefined;
    if (this.M.pending(AGAIN)) this.M.withdraw(AGAIN);
    const q = this.open.find((x) => x.job.key === key);
    if (q) { this.drop(q); this.taken = { key, pitch: q.pitch, facts: q.facts, job: q.job }; }
    for (const [id, l] of this.late) if (l.o.job.key === key) { this.late.delete(id); this.keep(); }
    if (this.follow) {
      if (!this.follow.won && this.follow.key === key) { this.taken = this.follow; this.follow = undefined; }
      else if (this.follow.won) this.post(this.follow, true);
      else this.follow = undefined;
    }
    this.invites = this.invites.filter((j) => j.key !== key);
    this.pacer.played(key);
    this.shown.clear();
  }

  ended(a: ActivityInfo, success: boolean, cause?: Cause) {
    const t = this.taken, key = this.o.desk()?.keyOf(a) ?? a.id;
    this.pacer.played(key);
    this.shown.clear();
    if (!t || t.key !== key) return;
    this.taken = undefined;
    const how = cause ?? (success ? 'won' : 'failed');
    if (how === 'quit') return;
    this.follow = { ...t, won: success, calm: 0, age: how === 'swapped' ? STALE : 0 };
  }

  paid(a: ActivityInfo, pay: number) {
    const f = this.follow;
    if (f?.won && pay > 0 && f.key === (this.o.desk()?.keyOf(a) ?? a.id)) f.facts = { ...f.facts, pay: this.phone.fmt.money(pay) };
  }

  private followUp(dt: number, desk: Desk, busy: boolean) {
    const f = this.follow!;
    f.age += dt;
    if (f.age > STALE) { this.follow = undefined; return; }
    f.calm = busy || (f.age > PATIENCE ? desk.tied ?? desk.held : desk.held) ? 0 : f.calm + dt;
    if (f.calm >= AFTER) this.post(f, false);
  }
  private post(f: FollowUp, quiet: boolean) {
    this.follow = undefined;
    const sets = f.won ? f.pitch.won : f.pitch.lost;
    const chosen = this.said.pick(sets, (s) => `f:${s[0]}`, this.rng);
    const text = chosen ? bubbles(chosen, f.facts) : [];
    const more = f.won && !quiet && !this.waiting(f.pitch.from) ? this.again(f) : undefined;
    if (!text.length && !more) return;
    if (chosen && text.length) { this.said.note(`f:${chosen[0]}`); this.save(); }
    this.send({ from: f.pitch.from, by: f.pitch.by, text: text.length ? text : ONE_MORE,
      ...((quiet || this.phone.prefs.quiet) && { quiet: true }), ...(more && { replies: [more, { id: 'enough', intent: 'later', text: 'I’m good for now, that was plenty' }], prompt: AGAIN, expires: CHAIN_FOR }) });
  }

  private again(f: FollowUp): Reply | undefined {
    const desk = this.o.desk(), bonus = f.job.a.dynamic && this.handles(f.job.a) ? safe(() => desk?.chain?.() ?? '', '') : '';
    if (!desk || !bonus) return undefined;
    return { id: 'again', intent: 'accept', text: 'I’m on a roll, send me another', hint: `Next one · ${bonus} pay`, leave: true, blocked: () => desk.blocked(), run: () => {
      this.taken = { key: f.key, pitch: f.pitch, facts: f.facts, job: f.job };
      if (!safe(() => desk.start(f.job), false)) this.taken = undefined;
    } };
  }


  private given(id: string): readonly Job[] {
    if (!this.givers) {
      const jobs = this.o.desk()?.known() ?? [];
      if (!jobs.length) return [];
      const map = (this.givers = new Map<string, Job[]>());
      const add = (who: string | undefined, j: Job) => {
        if (!who) return;
        const l = map.get(who) ?? map.set(who, []).get(who)!;
        if (l[l.length - 1] !== j) l.push(j);
      };
      for (const j of jobs) {
        if (!this.handles(j.a)) continue;
        for (const p of this.pitches(j).list) { add(p.from, j); add(p.by, j); }
      }
    }
    return this.givers.get(id) ?? [];
  }
  private rests(k: string) { return (this.rested.get(k) ?? -Infinity) > this.pacer.now; }
  private rest(k: string, s: number) { this.rested.set(k, this.pacer.now + s); this.shown.clear(); }

  openers(id: string): Reply[] {
    if (!this.met.has(id)) return [];
    const hit = this.shown.get(id);
    if (hit && hit.until > this.pacer.now) return hit.list;
    const list = this.build(id);
    if (this.givers) this.shown.set(id, { until: this.pacer.now + 30, list });
    return list;
  }

  private build(id: string): Reply[] {
    const out: Reply[] = [];
    const l = this.late.get(id);
    if (l) out.push({ id: `offers.late${l.o.prompt}`, text: LATE_ASKS[(id.length + l.o.job.key.length) % LATE_ASKS.length], hint: l.o.facts.pay ? `${l.o.facts.name} · ${l.o.facts.pay}` : l.o.facts.name, run: () => this.pickUp(id) });
    else if (!this.rests(`w:${id}`) && this.given(id).some((j) => this.handles(j.a))) {
      out.push({ id: `offers.work${this.asks}`, text: WORK_ASKS[(this.n + id.length) % WORK_ASKS.length], hint: 'Ask for something to do', run: () => this.askFor(id) });
    }
    const all = this.shelf.chat?.[id];
    if (!Array.isArray(all)) return out;
    const chat = all.map((a, i) => ({ a, k: `t:${id}:${i}`, i }))
      .filter((c) => typeof c.a?.say === 'string' && c.a.say.trim() && !this.rests(c.k) && answerAllowed(c.a))
      .map((c) => ({ ...c, r: this.said.rank(c.k) || this.rng() / 2 - 1 }))
      .sort((x, y) => x.r - y.r);
    for (const { a, k, i } of chat.slice(0, CHATS)) {
      const by = this.voice(id, a.say, lines(a.back));
      const v = { ...(/\{place\}/.test(a.say + lines(a.back).join()) ? { place: plainPlace(safe(() => this.phone.placeName(), '')) } : {}), words: this.words(by ?? id) };
      out.push({ id: `offers.chat${i}`, text: say(a.say, v), run: () => {
        this.rest(k, CHAT_REST);
        this.said.note(k);
        this.react(id, a.react);
        const back = bubbles(a.back, v);
        if (back.length) this.send({ from: id, by, text: back });
      } });
    }
    return out;
  }
  private reply(id: string, text: Lines, ask = '') { this.send({ from: id, by: this.voice(id, ask, text), text }); }

  private askFor(id: string) {
    const desk = this.o.desk(), board = id === FALLBACK.id;
    this.asks++; this.shown.clear();
    if (!desk || desk.busy || desk.chased) { this.rest(`w:${id}`, 30); this.reply(id, board ? BOARD.busy : BUSY_NOW); return; }
    const keys = new Set(this.given(id).map((j) => j.key));
    const mine = (j: Job) => keys.has(j.key) && !this.has(j) && this.handles(j.a) && this.pitches(j).list.some((p) => p.from === id || p.by === id);
    const fresh = (j: Job) => mine(j) && !this.pacer.rests(j.key);
    const now = desk.jobs().filter(mine), any = (l: Job[]) => this.recent.pick(l, (q) => `a:${q.key}`, this.rng);
    const open = now.filter(fresh);
    const j = (open.length > 1 && desk.next((q) => fresh(q) && !this.recent.lately(`a:${q.key}`, 6)))
      || any(open)
      || any(now.filter((q) => this.pacer.since(q.key) >= AGAIN_AFTER || this.pitches(q).list.some((p) => (p.from === id || p.by === id) && !this.said.rank(Offers.id(p)))));
    if (j) {
      if (this.open.length >= PACE.open) this.drop(this.open.find((q) => !q.asked) ?? this.open[0]);
      if (this.deliver(j, true, id)) { this.rest(`w:${id}`, 45); return; }
    }
    this.rest(`w:${id}`, EMPTY_REST);
    this.reply(id, board ? BOARD.none : this.one(NO_WORK));
  }
}

function safe<T>(f: () => T, d: T): T { try { return f(); } catch { return d; } }
const SAVED = new Set(['id', 'name', 'gender', 'role', 'identity', 'voice', 'pronouns', 'service']);
function strip(c?: Contact, restored?: boolean): Partial<Contact> {
  if (!c || restored || Object.keys(c).every((k) => SAVED.has(k))) return {};
  const { openers: _, ...rest } = c;
  return rest;
}
