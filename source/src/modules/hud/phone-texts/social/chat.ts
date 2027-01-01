import { learnSlots } from '../../phone-messages/persona.ts';
import type { SeedLine } from '../../phone-messages/store.ts';
import type { Attachment, Contact, Message, Messages, Photo, Reply, Thread } from '../../phone-os/api.ts';
import { calmPlay, photoAllowed, textAllowed } from '../../peaceful-texts/judge.ts';
import { calmExchanges, turnAllowed } from '../../peaceful-texts/social.ts';
import { fill } from '../book.ts';
import { CAST, FILLER, idOf, MEMBERS, PREFIX } from './cast.ts';
import { code, type Scheduler, type Vars } from './scheduler.ts';
import { bubbles, type Exchange, type Say, type Turn, type Who } from './script.ts';
import { placeOf, type Around, type Where } from './where.ts';

const LAPSE = 900;
const OPENERS = 2;
export const SHOWN = 3;
const REST = 242;

type Inbox = Messages & { readonly time?: number; incoming?(id: string): boolean; seed?(id: string, lines: readonly SeedLine[]): boolean };

export interface ChatHost {
  messages: Messages;
  photos(): readonly Photo[];
  photo(id: string): Photo | undefined;
  around(p: Photo): Around;
  moods(): readonly string[];
  drawn(art: string): boolean;
  choose?(list: readonly Photo[], done: (p: Photo | null) => void): (() => void) | null;
  canChoose?(): boolean;
  rand(): number;
}

interface Run { by?: string; text: string[] }

export function runs(who: Who, say: Say, vars: Vars, words?: (text: string, id: string) => string): { runs: Run[]; react: string } {
  const out: Run[] = [];
  let react = '', by: string | undefined = who === 'crew' ? idOf(MEMBERS[0]) : undefined;
  for (const raw of bubbles(say)) {
    if (raw.startsWith('~')) { react = raw.slice(1); continue; }
    let text = fill(raw, vars);
    if (who === 'crew') {
      const m = /^(\w+): /.exec(text), k = m && MEMBERS.find((q) => CAST[q].name === m[1]);
      if (k) { by = idOf(k); text = text.slice(m[0].length); }
    }
    if (words) text = words(text, by ?? idOf(who));
    const tail = out[out.length - 1];
    if (tail && tail.by === by) tail.text.push(text); else out.push({ by, text: [text] });
  }
  return { runs: out, react };
}

export function landed(ms: readonly Message[], lines: readonly string[], asked?: string, photo = false): number {
  let i = ms.length;
  while (i > 0 && !ms[i - 1].mine) i--;
  const tail = ms.slice(i).map((m) => m.text);
  if (asked !== undefined || photo) {
    const m = ms[i - 1];
    if (!m || (photo ? m.attach?.type !== 'photo' : m.text !== asked)) return -1;
    let k = 0;
    while (k < tail.length && k < lines.length && tail[k] === lines[k]) k++;
    return k === tail.length ? k : -1;
  }
  for (let k = Math.min(lines.length, tail.length); k > 0; k--) if (lines.slice(0, k).every((l, j) => tail[tail.length - k + j] === l)) return k;
  return 0;
}

export class Chat {
  private h: ChatHost;
  private all: readonly Exchange[];
  sched!: Scheduler;
  private live = new Map<Who, Exchange>();
  private midway = new Set<Who>();
  private offered = new Set<Who>();
  private sent = new Set<string>();
  private recent: string[] = [];
  private sharing = false;
  private callOff: (() => void) | null = null;
  private heardUpTo = 0;
  private turn = 0;
  private uses = 0;
  private lately = new Set<string>();
  private rests = new Map<string, number>();
  private mine = new Map<Who, Exchange[]>();
  private places = new Map<string, Where>();
  private M: Inbox;

  constructor(h: ChatHost, all: readonly Exchange[]) {
    this.h = h; this.all = calmExchanges(all); this.M = h.messages;
    learnSlots(all);
    for (const x of this.all) if (x.on === 'open' && x.say) this.mine.set(x.who, [...(this.mine.get(x.who) ?? []), x]);
    const now = this.now();
    for (const t of this.M.threads) {
      const list = t.contact.id.startsWith(PREFIX) ? this.mine.get(t.contact.id.slice(PREFIX.length) as Who) : undefined;
      for (const m of list ? t.messages : []) {
        const x = m.mine && now - m.at < REST ? list!.find((q) => this.words(q.say!, t.contact.id) === m.text) : undefined;
        if (x) this.rests.set(x.id, Math.min(m.at, now) + REST);
      }
    }
    const past = this.said('crew');
    for (const m of past) {
      this.heardUpTo = Math.max(this.heardUpTo, m.id);
      if (m.mine && m.text && now - m.at < REST) this.lately.add(m.text);
      if (m.mine && m.attach?.type === 'photo' && m.attach.photo) this.sent.add(m.attach.photo);
    }
  }

  private words = (text: string, id: string) => this.M.words?.(text, id) ?? text;
  private now() { return this.M.time ?? 0; }
  private said(who: Who): readonly Message[] { return this.M.thread(idOf(who))?.messages ?? []; }
  private incoming(t: Thread) { return t.typing || !!this.M.incoming?.(t.contact.id); }
  private asked(t: Thread) { return (t as { asked?: boolean }).asked ?? !!t.prompt; }

  register() {
    for (const who of Object.keys(CAST) as Who[]) {
      const c: Contact = { ...CAST[who], id: idOf(who), openers: () => this.openers(who) };
      if (who === 'crew') c.members = MEMBERS.map(idOf);
      this.h.messages.contact(c);
    }
  }

  open(who: Who, idle = false) {
    const t = this.h.messages.thread(idOf(who));
    if (this.sharing && who === 'crew') return false;
    if (idle) return !!t && t.messages.length > 0 && !this.incoming(t) && !this.asked(t);
    if (!t) return true;
    if (this.incoming(t)) return false;
    if (!this.asked(t)) return true;
    return !!t.prompt?.startsWith(PREFIX) && !this.midway.has(who);
  }

  start(x: Exchange, vars: Vars) {
    if (x.on === 'welcome' || x.on === 'catchup') this.seed(x.on);
    this.live.set(x.who, x); this.midway.delete(x.who);
    this.speak(x, x.open, x.turns, vars, '');
  }

  private seed(on: 'welcome' | 'catchup') {
    const M = this.h.messages;
    let ago = 20;
    for (const [who, say] of Object.entries(FILLER[on]) as [Who, Say][]) {
      const id = idOf(who);
      if (M.thread(id)?.messages.length) continue;
      if (this.M.seed) {
        const lines = runs(who, say, {}).runs.flatMap((r) => r.text.map((text): SeedLine => ({ text, by: r.by })));
        if (on === 'welcome') lines.forEach((l, i) => { l.ago = ago + (lines.length - i) * 4; });
        ago += 40;
        this.M.seed(id, lines);
        continue;
      }
      for (const r of runs(who, say, {}).runs) M.send({ from: id, by: r.by, text: r.text, now: true, quiet: true });
      M.markRead(id);
    }
  }

  resume() {
    const p = this.sched.prompt;
    if (!p) return;
    const x = this.sched.find(p[0]), vars = p[2] ?? {};
    let turns = x?.turns, say: Say = x?.open ?? [], asked = x?.say;
    if (calmPlay() && !Object.values(vars).every(textAllowed)) { this.sched.hide(); return; }
    for (const i of p[1] ? p[1].split('.') : []) {
      const turn = turns?.[Number(i)];
      if (turn && !turnAllowed(turn)) { this.sched.hide(); return; }
      [asked, say, turns] = turn ?? [undefined, [], undefined];
    }
    const id = x && idOf(x.who), t = id ? this.M.thread(id) : undefined;
    if (turns?.length && !turns.some(turnAllowed)) { this.sched.hide(); return; }
    if (!x || !id || !t || !turns?.length || this.asked(t)) { this.sched.keep(undefined); return; }
    const lines = runs(x.who, say, vars, this.words).runs.flatMap((r) => r.text);
    const got = landed(t.messages, lines, asked === undefined ? undefined : this.words(fill(asked, vars), id), !p[1] && x.on === 'snap');
    if (got < 0) { this.sched.keep(undefined); return; }
    this.live.set(x.who, x);
    if (p[1]) this.midway.add(x.who);
    if (got < lines.length) { this.speak(x, say, turns, vars, p[1], got); return; }
    this.offered.add(x.who);
    this.h.messages.ask(id, this.replies(x, turns, vars, p[1]), { prompt: PREFIX + x.id, expires: LAPSE, onExpire: () => this.end(x) });
  }

  private end(x: Exchange) {
    if (this.live.get(x.who) === x) { this.live.delete(x.who); this.midway.delete(x.who); this.offered.delete(x.who); }
    if (this.sched.prompt?.[0] === code(x.id)) this.sched.keep(undefined);
  }

  private speak(x: Exchange, say: Say, next: readonly Turn[] | undefined, vars: Vars, path: string, skip = 0) {
    const M = this.h.messages, id = idOf(x.who), r = runs(x.who, say, vars);
    this.offered.delete(x.who);
    if (r.react) M.react(id, r.react);
    const replies = next?.length && next.some(turnAllowed) ? this.replies(x, next, vars, path) : undefined;
    if (replies) this.sched.keep(Object.keys(vars).length ? [code(x.id), path, vars] : [code(x.id), path]);
    else this.end(x);
    const art: Attachment | undefined = !path && x.art && this.h.drawn(x.art) ? { type: 'photo', art: x.art } : undefined;
    let left = skip;
    const rest = r.runs.map((run) => { const k = Math.min(left, run.text.length); left -= k; return { ...run, text: run.text.slice(k) }; }).filter((run) => run.text.length);
    const list: Run[] = rest.length ? rest : [{ text: [] }];
    list.forEach((run, i) => {
      const last = i === list.length - 1;
      M.send({
        from: id, ...(run.by && { by: run.by }), text: run.text,
        ...(i === 0 && art && { attach: art }),
        ...(i > 0 && { quiet: true }),
        ...(last && replies && { replies, prompt: PREFIX + x.id, expires: LAPSE, onExpire: () => this.end(x) }),
      });
    });
    if (replies) this.offered.add(x.who);
  }

  private replies(x: Exchange, turns: readonly Turn[], vars: Vars, path: string): Reply[] {
    return turns.map(([say, back, next], i) => ({
      id: `${x.id}.${i}`, text: fill(say, vars),
      run: () => {
        this.sched.chat(); this.midway.add(x.who); this.live.set(x.who, x);
        this.speak(x, back, next, vars, path ? `${path}.${i}` : String(i));
      },
    })).filter((_, i) => turnAllowed(turns[i]));
  }


  openers(who: Who): Reply[] {
    const mine = this.mine.get(who) ?? [];
    const moods = this.h.moods(), now = this.now();
    const photo = who === 'crew' ? this.photoOpener() : null;
    const room = Math.min(OPENERS, SHOWN - (photo ? 1 : 0));
    const fit = mine.filter((x) => !x.tag || moods.includes(x.tag));
    const ready = fit.filter((x) => (this.rests.get(x.id) ?? -Infinity) <= now);
    const age = (x: Exchange) => this.recent.indexOf(x.id);
    const fresh = ready.filter((x) => !this.sched.had(x));
    const again = ready.filter((x) => this.sched.had(x)).sort((a, b) => age(a) - age(b));
    let pick = [...fresh.filter((x) => x.tag), ...fresh.filter((x) => !x.tag), ...again].slice(0, room);
    if (!pick.length) pick = (fit.length ? fit : mine).slice(0, room);
    const out: Reply[] = pick.map((x) => ({
      id: x.id, text: x.say!,
      run: () => {
        this.remember(x.id);
        this.rests.set(x.id, this.now() + REST);
        if (this.sched.had(x)) this.sched.forget(mine);
        this.sched.mark(x); this.sched.chat();
        this.live.set(who, x); this.midway.add(who);
        this.speak(x, x.open, x.turns, {}, '');
      },
    }));
    return photo ? [photo, ...out] : out;
  }

  private remember(id: string) { this.recent = [...this.recent.filter((q) => q !== id), id].slice(-12); }


  private unsent() { return this.h.photos().filter((p) => !this.sent.has(p.id) && photoAllowed(p)); }

  private where(p: Photo): Where {
    let w = this.places.get(p.id);
    if (!w) this.places.set(p.id, (w = placeOf(this.all, p, this.h.around(p))));
    return w;
  }

  private line(list: readonly string[], vars: Vars = {}): string {
    const all = list.map((_, i) => fill(list[(this.uses + i) % list.length], vars)).filter((s) => s.length <= 60);
    return all.find((s) => !this.lately.has(s)) ?? all[0] ?? '';
  }

  private photoOpener(): Reply | null {
    const list = this.unsent();
    if (!list.length) return null;
    const used = (text: string) => { this.uses++; this.lately.add(text); if (this.lately.size > 20) this.lately.delete(this.lately.values().next().value!); };
    if (list.length > 1 && this.h.choose && this.h.canChoose?.()) {
      const text = this.line(FILLER.pick);
      return {
        id: `life.pick.${this.uses}`, text, hint: 'Choose a photo',
        run: () => {
          used(text); this.sharing = true; this.sched.chat();
          const done = (p: Photo | null) => {
            if (!this.sharing) return;
            this.sharing = false; this.callOff = null;
            if (p) this.share(p); else this.aside(FILLER.nevermind);
          };
          const off = this.h.choose!(list, done);
          if (!off) done(list[0]); else if (this.sharing) this.callOff = off;
        },
      };
    }
    const p = list[0], where = this.where(p);
    const plain = () => this.line(FILLER.plain);
    const say = where.hushed ? plain() : p.selfie ? this.line(FILLER.selfie) : where.vague ? plain() : this.line(FILLER.caption, { place: where.label }) || plain();
    return { id: `life.snap.${p.id}`, text: say, hint: where.vague || !where.label ? 'Send latest photo' : `Send photo · ${where.label}`, run: () => { used(say); this.share(p); } };
  }

  private aside(list: readonly Say[]) {
    const id = idOf('crew');
    for (const r of runs('crew', list[this.turn++ % list.length], {}).runs) this.h.messages.send({ from: id, by: r.by, text: r.text });
  }

  share(p: Photo) {
    this.sent.add(p.id);
    this.h.messages.say(idOf('crew'), '', { type: 'photo', photo: p.id });
    this.heard();
    this.answer(p);
  }

  private heard() {
    const ms = this.said('crew');
    this.heardUpTo = Math.max(this.heardUpTo, ms[ms.length - 1]?.id ?? 0);
  }

  watch(id: string) {
    if (!id.startsWith(PREFIX)) return;
    const who = id.slice(PREFIX.length) as Who;
    if (!CAST[who]) return;
    const t = this.M.thread(id);
    if (!t) return;
    const ms = t.messages;
    if (!ms.length && !this.incoming(t) && !this.asked(t)) { this.deleted(who); return; }
    const x = this.live.get(who);
    if (x && this.offered.has(who) && !this.M.pending(PREFIX + x.id)) this.end(x);
    if (who !== 'crew') return;
    for (let i = ms.length - 1; i >= 0 && ms[i].id > this.heardUpTo; i--) {
      const m = ms[i], a = m.attach;
      if (!m.mine || a?.type !== 'photo' || !a.photo) continue;
      this.heard();
      const p = this.h.photo(a.photo);
      if (p && !this.sent.has(p.id)) { this.sent.add(p.id); if (!this.incoming(t)) this.answer(p); }
      return;
    }
    this.heard();
  }

  private deleted(who: Who) {
    const x = this.live.get(who);
    if (x) this.end(x);
    this.midway.delete(who);
    for (const q of this.mine.get(who) ?? []) this.rests.delete(q.id);
    if (who === 'crew') this.lately.clear();
    if (who === 'crew' && this.sharing) {
      const off = this.callOff;
      this.sharing = false; this.callOff = null;
      off?.();
    }
  }

  private answer(p: Photo) {
    const x = this.reaction(p);
    this.turn++;
    this.sched.chat();
    if (!x) return;
    this.remember(x.x.id);
    this.sched.mark(x.x);
    this.live.set('crew', x.x); this.midway.add('crew');
    this.speak(x.x, x.x.open, x.x.turns, x.vars, '');
  }

  reaction(p: Photo): { x: Exchange; vars: Vars } | null {
    const snaps = this.all.filter((x) => x.on === 'snap');
    const where = this.where(p);
    const vars = { place: where.label };
    const fresh = (l: readonly Exchange[]) => l.filter((x) => !this.sched.had(x));
    const any = (l: readonly Exchange[]): Exchange | undefined => {
      let pool = fresh(l);
      if (!pool.length) pool = l.filter((x) => !this.recent.includes(x.id));
      if (!pool.length) pool = [...l];
      return pool[Math.min(pool.length - 1, Math.floor(this.h.rand() * pool.length))];
    };
    const is = (x: Exchange | undefined) => (x ? { x, vars } : null);
    const tagged = (tag: string) => snaps.filter((x) => x.tag === tag && !x.at);
    if (where.hushed) return is(any(tagged('hushed')));
    const here = where.matches;
    const selfie = p.selfie ? fresh(tagged('selfie')) : [];
    if (here.length) {
      const f = fresh(here);
      if (f.length) return is(any(f));
      if (selfie.length) return is(any(selfie));
      const again = fresh(tagged('again'));
      return is(again.length && this.h.rand() < 0.6 ? any(again) : any(here));
    }
    if (selfie.length) return is(any(selfie));
    const late = p.hour >= 21 || p.hour < 5 ? fresh(tagged('night')) : [];
    if (late.length) return is(any(late));
    const plain = tagged(where.vague ? 'vague' : 'any');
    return is(any(plain.length ? plain : tagged('vague')));
  }
}
