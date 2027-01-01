import { LINES, REPLIES, remember, stale, type Topic } from '../chatter.ts';
import type { Quip } from '../flavor.ts';
import { EXCHANGES } from '../reactions/lines.ts';
import { pick, range, type Rng } from '../util.ts';
import { ASIDES, MORE, REMARKS, SMALL_TALK } from './banter.ts';

const REST = 2 * 3600;

interface Talk { text: string; reply?: string; laugh?: boolean; key?: string }
export interface Overheard extends Talk { cheer?: boolean; duo?: boolean }

const parse = (e: string): Talk => {
  const laugh = e.endsWith('~'), [text, reply] = (laugh ? e.slice(0, -1) : e).split('|');
  return { text, reply, laugh };
};
const solo = (text: string): Talk => ({ text });

const duos = new Map<Topic, Talk[]>(), solos = new Map<Topic, Talk[]>();
const duosOf = (t: Topic) => duos.get(t) ?? duos.set(t, [...(EXCHANGES[t] ?? []), ...(MORE[t] ?? [])].map(parse)).get(t)!;
const solosOf = (t: Topic) => solos.get(t) ?? solos.set(t, [...LINES[t], ...(REMARKS[t] ?? [])].map(solo)).get(t)!;
const SMALL = SMALL_TALK.map(parse), ASIDE = ASIDES.map(solo);

const ANSWERS = [...REPLIES, 'Makes sense.', 'Oh, nice.', 'For sure.', 'Good to know.', 'Sounds about right.', 'Huh, okay.', 'Oh wow.', 'I hear you.'];

const PLACES = {
  day: [`Want to stop by @?|Sure, I've got time.`, `I'm heading to @.|I'll come along.`, `Have you tried @?|Not yet. Is it good?`, `Everyone keeps talking about @.|Now I have to see what the fuss is about.`, `Last one to @ pays.|Hey, no head starts!~`],
  night: [`Meet you at @?|Save me a spot.`, `@ is going off tonight.|Then what are we waiting for?`, `Is the line at @ bad?|Only one way to find out.`, `I can hear @ from here.|That's a good sign!`],
};

const WIDER: Partial<Record<Topic, Topic[]>> = {
  campus: ['food', 'home', 'leisure'], leisure: ['campus', 'food', 'home'], lawn: ['leisure', 'campus', 'food'],
  home: ['food', 'shop'], food: ['home', 'shop'], shop: ['food', 'home'], work: ['food', 'home'],
  sport: ['food', 'home'], night: ['food'], late: ['home'], rush: ['campus'], morning: [], rain: [], snow: [], sunny: [], bus: [], wait: [],
};
const PASSING = new Set<Topic>(['morning', 'rain', 'snow', 'sunny', 'bus', 'wait']);

export interface Speaker {
  topic: Topic;
  own: Topic;
  pair: boolean;
  place?: string;
  night: boolean;
  local: (heard: (text: string) => boolean) => Quip | undefined;
}

export class Overhearing {
  private until = new Map<string, number>();
  private now = 0;
  readonly heard = (t: string) => (this.until.get(t) ?? 0) > this.now;

  note(text: string, now: number) {
    if ((this.until.get(text) ?? 0) <= now) this.until.set(text, now + REST);
  }

  gap(r: Rng) { return range(r, 7, 13); }

  choose(r: Rng, now: number, s: Speaker): Overheard | null {
    this.now = now;
    const q = s.local(this.heard);
    if (q) return this.take({ text: q.text, reply: q.reply ?? this.answer(r, s, q.text), cheer: q.cheer });
    const wider = WIDER[s.topic];
    const topics = [s.topic, ...(PASSING.has(s.topic) ? [s.own, ...(WIDER[s.own] ?? [])] : wider ?? [])];
    const open = (list: Talk[]) => list.filter((t) => !this.heard(t.key ?? t.text) && !(t.reply && t.reply.length > 12 && this.heard(t.reply)));
    const chat = s.pair && r() < 0.85;
    if (s.place && r() < 0.3) {
      const left = (s.night ? PLACES.night : PLACES.day).filter((k) => !this.heard(k));
      if (left.length) {
        const key = pick(r, left), t = parse(key.replace('@', s.place));
        return this.take(s.pair ? { ...t, key, duo: true } : { text: t.text, key });
      }
    }
    const order = [...new Set(topics)];
    if (chat) for (const list of [...order.map(duosOf), wider ? SMALL : []]) {
      const d = open(list);
      if (d.length) return this.take({ ...pick(r, d), duo: true });
    }
    for (const list of [...order.map(solosOf), wider ? ASIDE : []]) {
      const o = open(list);
      if (o.length) return this.remark(r, s, pick(r, o).text);
    }
    return null;
  }

  private remark(r: Rng, s: Speaker, text: string) {
    return this.take({ text, reply: this.answer(r, s, text) });
  }

  private answer(r: Rng, s: Speaker, text: string) {
    if (!s.pair) return undefined;
    if (text === 'I-L-L!') return 'I-N-I!';
    return !text.endsWith('?') && r() < 0.6 ? remember(pick(r, ANSWERS.filter((a) => !stale(a)))) : undefined;
  }

  private take(t: Overheard): Overheard {
    const rest = this.now + REST;
    this.until.set(t.key ?? t.text, rest);
    this.until.set(t.text, rest);
    if (t.reply && (t.duo || !ANSWERS.includes(t.reply))) this.until.set(t.reply, rest);
    remember(t.text);
    return t;
  }
}
