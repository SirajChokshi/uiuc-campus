import { LIMIT, Patience, ramp, Voice, type Felt, type Mood } from '../../play-patience/patience.ts';

export interface Blow {
    speed: number;
    force?: number;
  down?: boolean;
    pushed?: boolean;
    seen?: number;
}

export function severity(b: Blow) {
  const pace = ramp(Math.abs(b.speed), 2.5, 12, 0.1, 0.85);
  const k = b.force === undefined ? pace : (pace + Math.min(1, Math.max(0, b.force))) / 2;
  return Math.min(1, k + (b.down ? 0.15 : 0) + (b.pushed ? 0.1 : 0));
}

export const heard = (seen = 1) => ramp(seen, 0, 2, 0.85, 1);

export const LINES: Record<Mood, string[]> = {
  easy: ['Whoa, you two okay? Shake it off.', 'Oof. That was a tight squeeze.', 'Easy does it. They’ve got places to be too.'],
  sore: ['Hey! People first, cargo second.', 'I can hear the grumbling from here.', 'My errand is not worth anybody’s shins.'],
  cross: ['What is going on out there? Slow down!', 'Half of campus is texting me about you.', 'I’m this close to walking over myself.'],
  done: ['That’s it. Park the bike. I’ll sort this out myself.'],
};

export class Rough {
  private p = new Patience({ settle: 6, recover: 1.5 });
  private voice: Voice;
  peak = 0;
  constructor(pick: () => number = Math.random) { this.voice = new Voice(pick); }

  hit(b: Blow, now: number): Felt & { secs: number; cargo: number; line: string } {
    const k = severity(b), f = this.p.note(10 + 28 * k, now, heard(b.seen));
    this.peak = Math.max(this.peak, f.strain);
    return { ...f, secs: Math.round(ramp(k, 0, 1, 1, 5)), cargo: ramp(k, 0, 1, 0.04, 0.14), line: this.voice.say(LINES[f.mood]) };
  }
  brush(speed: number, now: number) { this.p.note(ramp(speed, 7.5, 13, 1, 3), now, 1, 35); }
  calm(now: number) { this.p.soothe(12, now); }
  mood(now: number) { return this.p.mood(now); }
  strain(now: number) { return this.p.strain(now); }
}

export const ceiling = (peak: number) => (peak <= 36 ? 1 : ramp(peak, 36, 70, 0.95, 0.7) - ramp(peak, 70, LIMIT, 0, 0.1));
