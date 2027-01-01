import { shuffled, type Rng } from './routes.ts';

export const lineTime = (text: string) => Math.min(7, 2.8 + text.length / 18);
export const readTime = (text: string) => Math.min(5, 1.3 + text.length / 24);

interface Deck { left: string[]; last?: string }
const decks = new Map<string, Deck>();

export function draw(list: readonly string[], rng: Rng): string | undefined {
  if (!list.length) return undefined;
  let d = decks.get(list[0]);
  if (!d) decks.set(list[0], (d = { left: [] }));
  d.left = d.left.filter((l) => list.includes(l));
  if (!d.left.length) {
    d.left = shuffled(list, rng);
    if (d.left.length > 1 && d.left[d.left.length - 1] === d.last) d.left.unshift(d.left.pop()!);
  }
  return (d.last = d.left.pop());
}

export interface Mouth { say(who: string, text: string): void; hush(): void }
type Say = string | readonly string[];
const IDLE = 0, REACT = 1, MUST = 2;

export class Banter {
  now = 0;
  private who: string; private mouth: Mouth; private rng: Rng;
  private from = -99; private free = 0; private until = 0; private rank = IDLE;
  private queue: { text: string; by: number }[] = [];
  private rested = new Map<string, number>();
  private told = new Map<string, number>();
  private next: number;
  private gap: [number, number];

  constructor(who: string, mouth: Mouth, rng: Rng, gap: [number, number] = [6, 10]) {
    this.who = who; this.mouth = mouth; this.rng = rng; this.gap = gap;
    this.next = gap[0] * 0.6;
  }

  tick(dt: number) {
    this.now += dt;
    while (this.queue.length && this.queue[0].by < this.now) this.queue.shift();
    if (this.now >= this.free && this.queue.length) this.speak(this.queue.shift()!.text, MUST);
    return this.now >= this.next && this.quiet;
  }
  get quiet() { return this.now >= this.free && !this.queue.length; }
  private line(t: Say) { return typeof t === 'string' ? t : draw(t, this.rng); }
  fill(list: readonly string[], slot: string, value: string) { return (draw(list, this.rng) ?? '').replace(slot, value); }
  pick(list: readonly string[]) { return draw(list, this.rng) ?? ''; }

  private speak(text: string, rank: number) {
    if (this.now < this.until + 0.5) this.mouth.hush();
    this.mouth.say(this.who, text);
    this.rank = rank; this.from = this.now; this.free = this.now + readTime(text); this.until = this.now + lineTime(text);
    this.next = this.free + this.gap[0] + (this.gap[1] - this.gap[0]) * this.rng();
  }

  must(text: Say) {
    const t = this.line(text);
    if (!t) return;
    if (this.rank === MUST && !this.quiet) { if (this.queue.length >= 2) this.queue.shift(); this.queue.push({ text: t, by: this.now + 9 }); return; }
    this.speak(t, MUST);
  }
  cut(text: Say) {
    const t = this.line(text);
    this.queue = [];
    if (t) this.speak(t, MUST);
  }
  insist(topic: string, list: readonly string[], rest = 6) {
    if (this.now < (this.rested.get(topic) ?? 0)) return false;
    this.rested.set(topic, this.now + rest);
    this.cut(list);
    return true;
  }
  idle(list: readonly string[]) {
    if (!this.quiet || !list.length) return false;
    this.speak(draw(list, this.rng)!, IDLE);
    return true;
  }
  react(topic: string, list: readonly string[], rest = 20, max = 3) {
    const n = this.told.get(topic) ?? 0;
    if (!list.length || n >= max || this.now < (this.rested.get(topic) ?? 0)) return false;
    if (this.queue.length || (this.rank === MUST && this.now < this.free) || (this.rank === REACT && this.now < this.from + 1.6) || (this.rank === IDLE && this.now < this.from + 1.2)) return false;
    this.told.set(topic, n + 1); this.rested.set(topic, this.now + rest);
    this.speak(draw(list, this.rng)!, REACT);
    return true;
  }
}
