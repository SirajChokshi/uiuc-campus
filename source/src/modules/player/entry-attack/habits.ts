import type { Puppet } from '../brawl/api.ts';
import type { MeleeStyle } from '../melee/api.ts';
import type { Kind } from './blows.ts';

export type Mood = 'none' | 'winded' | 'clam' | 'bait' | 'flee' | 'shake';

interface Tack {
  block?: number; dodge?: number; counter?: number; string?: number; trick?: number;
  rest: number; warn?: number; open?: number;
  keep?: number;
  favour: readonly Kind[]; often: number;
  habit: number;
}

interface Trait {
  line: readonly Kind[]; often: number;
  after: Mood; lasts: number;
  tack: Tack;
}

export const TRAITS: Record<MeleeStyle, Trait> = {
  brawler: { line: ['straight', 'hook'], often: 0.8, after: 'winded', lasts: 0.7, tack: { rest: 0.85, warn: 1.08, open: 1.1, block: -0.1, string: -0.2, favour: ['haymaker', 'hook', 'uppercut'], often: 0.7, habit: 0.3 } },
  scrapper: { line: ['left', 'hook', 'left'], often: 0.85, after: 'winded', lasts: 1.0, tack: { rest: 1.5, warn: 1.05, string: -0.4, keep: 0.2, favour: ['straight', 'body'], often: 0.5, habit: 0.3 } },
  bruiser: { line: ['haymaker'], often: 0.5, after: 'winded', lasts: 0.7, tack: { rest: 0.95, warn: 1.08, open: 1.05, favour: ['hook', 'uppercut', 'left'], often: 0.6, habit: 0.6 } },
  shell: { line: ['body', 'uppercut'], often: 0.35, after: 'clam', lasts: 1.4, tack: { rest: 0.6, block: -0.1, string: 0.3, keep: -0.15, favour: ['hook', 'left', 'straight'], often: 0.6, habit: 0.4 } },
  slick: { line: ['straight', 'straight'], often: 0.7, after: 'bait', lasts: 1.3, tack: { rest: 1.15, dodge: -0.3, block: 0.3, keep: 0.25, favour: ['hook', 'body'], often: 0.5, habit: 0.5 } },
  thief: { line: ['body'], often: 0.6, after: 'flee', lasts: 0.8, tack: { rest: 0.7, dodge: -0.1, trick: 0.2, string: 0.3, keep: -0.35, favour: ['left', 'hook'], often: 0.3, habit: 0.5 } },
};

export const TIRED = 0.45;
const SHAKE = 0.7;

export class Habits {
  style: MeleeStyle | null = null;
  private trait: Trait | null = null;
  mood: Mood = 'none';
  left = 0;
  private due: Mood = 'none';
  tired = false;
  attacks = 0;
  signature = false;
  private lastSig = false;
  shown = false; debut = false; answered = false;

  adopt(style: string) {
    this.style = Object.hasOwn(TRAITS, style) ? (style as MeleeStyle) : null;
    this.trait = this.style ? TRAITS[this.style] : null;
    this.mood = this.due = 'none'; this.left = 0; this.signature = this.debut = this.shown = false;
  }
  get on() { return !!this.trait; }
  private get tack() { return this.tired && this.trait ? this.trait.tack : null; }
  bias(k: 'block' | 'dodge' | 'counter' | 'string' | 'trick') { return this.tack?.[k] ?? 0; }
  get rest() { return this.tack?.rest ?? 1; }
  get warn() { return this.tack?.warn ?? 1; }
  get open() { return this.tack?.open ?? 1; }
  get keep() { return this.tack?.keep ?? 0; }
  is(s: MeleeStyle) { return this.style === s; }

  tick(f: Puppet, dt: number) {
    if (!this.trait) return;
    if (!this.tired && f.g.health > 0 && f.g.health < f.g.maxHealth * TIRED) { this.tired = true; this.due = 'shake'; }
    if (f.state === 'down' || f.state === 'rising') { this.mood = 'none'; if (this.due === 'winded') this.due = 'none'; return; }
    if (f.state !== 'circle') {
      if (f.state === 'windup' || (f.state === 'stagger' && this.mood !== 'shake')) this.mood = 'none';
      return;
    }
    if (this.due !== 'none' && (f.exposed <= 0 || this.due === 'winded') && f.fights) {
      this.show(this.due, this.due === 'shake' ? SHAKE : this.trait.lasts * (this.tired && this.due === 'winded' ? 1.3 : 1));
      this.due = 'none';
    }
    if (this.mood === 'none') return;
    if ((this.left -= dt) <= 0 || f.closing || f.answering || (f.exposed > 0 && this.mood !== 'winded') || !f.fights) { this.mood = 'none'; return; }
    if (this.mood === 'clam') { f.cover = Math.max(f.cover, 0.2); f.guarding = true; }
    else if (this.mood === 'shake') f.wait = Math.max(f.wait, 0.12);
    else if (f.wait <= 0 && f.exposed <= 0) this.mood = 'none';
  }
  show(m: Mood, s: number) { this.mood = m; this.left = s; }

  plan(f: Puppet, most: number, strings: boolean, big: boolean): Kind[] | null {
    const T = this.trait;
    this.signature = this.debut = false;
    if (!T || f.crowd > 1) return null;
    this.attacks++;
    const tack = this.tack, line = this.line(most, strings, big);
    const first = !this.shown, odds = first ? 1 : (this.lastSig ? T.often * 0.6 : T.often) * (tack?.habit ?? 1);
    this.lastSig = false;
    if (line && (first || f.rng() < odds)) return this.begin(line);
    if (tack && f.rng() < tack.often) {
      const list = tack.favour.filter((k) => k !== 'haymaker' || big);
      if (list.length) return [list[Math.floor(f.rng() * list.length) % list.length]];
    }
    return null;
  }

  private line(most: number, strings: boolean, big: boolean): Kind[] | null {
    const L = this.trait!.line;
    if (this.style === 'shell') { strings = true; most = Math.max(most, 2); }
    if (L[0] === 'haymaker') return big ? [...L] : null;
    if (L.length === 1) return [...L];
    return strings && most > 1 ? L.slice(0, most) : null;
  }
  private begin(line: Kind[]) { this.answered = false; this.debut = !this.shown; this.signature = this.lastSig = true; return line; }

  answer(f: Puppet, head: Kind, most: number, strings: boolean, big: boolean): Kind[] | null {
    this.signature = this.debut = false;
    if (!this.trait || this.shown || f.crowd > 1) return null;
    const line = this.line(most, strings, big);
    if (!line) return null;
    if (line.length > 1) line[0] = head;
    this.begin(line); this.answered = true;
    return line;
  }

  done(f: Puppet) {
    const T = this.trait;
    if (!T) return;
    const sig = this.signature;
    if (sig) this.shown = true;
    this.signature = this.debut = false;
    if (this.due === 'shake' || f.crowd > 1) return;
    if (sig || (T.after !== 'winded' && !this.tired)) this.due = T.after;
  }

  get guard(): [number, number] {
    switch (this.mood) {
      case 'winded': case 'shake': return [-1, -1];
      case 'bait': return [-1, 1];
      case 'clam': return [0.3, 0];
      case 'flee': return [0, 0.15];
      case 'none': return [this.bias('block'), this.bias('dodge')];
      default: { const never: never = this.mood; void never; return [0, 0]; }
    }
  }
}
