import type { JudgeCue, RiderLines } from '../cabby-core/parts.ts';
import { Deck } from '../missions/gigs/deck.ts';
import { allowed } from '../peaceful-cabby/index.ts';

export const reading = (text: string) => Math.min(7, 2.8 + text.length / 18);

type Remark = Exclude<JudgeCue, 'chat' | 'favor'>;
export const AGAIN: Record<Remark, number> = { ouch: 6, late: 12, slow: 10, idle: 15, lost: 15, horn: 12, stunt: 8, near: Infinity };
export const GAP = 2.5, LULL = 1.5;
const FRESH = 4;
const CUT = 1.5;

const RANK: Record<Remark, number> = { ouch: 5, near: 4, lost: 3, late: 3, slow: 2, stunt: 2, idle: 1, horn: 1 };

export interface Mouth {
  say(text: string, cut: boolean): void;
}

export class Voice {
  private lines: RiderLines;
  private mouth: Mouth;
  private deck: Deck;
  private rest = new Map<readonly string[], readonly string[]>();
  private now = 0;
  private until = -10;
  private began = -10;
  private last = new Map<Remark, number>();
  private owed: { text: string; then?: () => void; early: number }[] = [];
  private pending?: { cue: Remark; at: number };
  private chats = 0;
  private chatDue = false;
  favor?: () => void;

  constructor(lines: RiderLines, mouth: Mouth, rng: () => number) { this.lines = lines; this.mouth = mouth; this.deck = new Deck(rng); }

  free(gap = 0) { return this.now >= this.until + gap; }
  draw(list: readonly string[] | undefined) {
    if (!list?.length) return '';
    const rest = this.rest.get(list);
    if (rest) return this.deck.draw(rest);
    this.rest.set(list, list.length > 1 ? list.slice(1) : list);
    return list[0];
  }

  cut(text: string | undefined) {
    if (!text || !allowed(text)) return false;
    this.speak(text, true);
    return true;
  }
  tell(text: string | undefined, then?: () => void, early = 0) {
    if (!text || !allowed(text)) { then?.(); return; }
    this.owed.push({ text, then, early });
  }
  clear() { this.owed = []; this.pending = undefined; this.chatDue = false; }

  cue(c: JudgeCue) {
    switch (c) {
      case 'chat': this.chatDue = true; return;
      case 'favor': this.favor?.(); return;
      case 'ouch': case 'late': case 'slow': case 'idle': case 'lost': case 'horn': case 'stunt': case 'near': break;
      default: { const never: never = c; void never; return; }
    }
    if (!this.lines[c]?.length || this.now - (this.last.get(c) ?? -Infinity) < AGAIN[c]) return;
    if (this.pending && RANK[this.pending.cue] > RANK[c] && this.now - this.pending.at < FRESH) return;
    this.pending = { cue: c, at: this.now };
  }

  tick(dt: number, open = true) {
    this.now += dt;
    if (!open) { this.pending = undefined; return; }
    const p = this.pending;
    if (p?.cue === 'ouch' && this.now - this.began >= CUT && !this.owed.length) { this.remark(p.cue, true); return; }
    if (this.owed.length) {
      const { early } = this.owed[0];
      if (this.free(0.3) || (early > 0 && this.free(-early) && this.now - this.began >= GAP + 1)) {
        const o = this.owed.shift()!; this.speak(o.text, !this.free(0)); o.then?.();
      }
      return;
    }
    if (p) {
      if (this.now - p.at > (p.cue === 'near' ? 6 : FRESH)) this.pending = undefined;
      else if (this.free(0)) { this.remark(p.cue, false); return; }
      else if (this.now - this.began >= GAP + 1) { this.remark(p.cue, true); return; }
      else return;
    }
    if (this.chatDue && this.free(LULL)) {
      this.chatDue = false;
      const text = this.lines.chat?.[this.chats];
      if (text) { this.chats++; this.speak(text, false); }
    }
  }

  private remark(c: Remark, cut: boolean) {
    this.pending = undefined;
    this.last.set(c, this.now);
    this.speak(this.draw(this.lines[c]), cut);
  }
  private speak(text: string, cut: boolean) {
    if (!allowed(text)) return;
    this.mouth.say(text, cut);
    this.began = this.now;
    this.until = this.now + reading(text);
  }
}

export const farewell = (lines: RiderLines, stars: number, unserved = false) => lines.bye?.[stars >= 5 && !unserved ? 0 : stars >= 3 ? 1 : 2] ?? '';
