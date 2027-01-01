import { Patience, ramp } from '../../play-patience/patience.ts';

const TAPS = ['Oop. Felt that one.', 'Easy does it.', 'Little bump. I’m fine. We’re fine.'];
const JOLTS = ['Ow, my spine!', 'My teeth are applauding!', 'Was that a speed bump or a life choice?'];
const FRIGHTS = ['I’m holding on with my eyelashes!', 'I could have walked! Walking was an option!', 'Please, I have so many assignments left!'];
const BLAMELESS = ['Whoa! Where did they come from?', 'Hey! We were just sitting here!'];
export const SETTLED = ['Okay, that stretch was lovely. I can breathe again.', 'See? Smooth. My shoulders are back down.'];
export const RATTLED = 'We made it! My spine is filing a report, but we made it.';
const SHAKEN = 'Thanks for the lift. I think. My knees are still in the car.';

const CALM = 8;

export class Nerves {
  private p = new Patience({ settle: 5, recover: 2.2 });
  private shaken = false;

  jolt(force: number, now: number, parked = false): readonly string[] {
    const f = this.p.note(ramp(force, 7, 22, 28, 75), now, parked ? 0.4 : 1);
    if (f.strain >= CALM) this.shaken = true;
    if (parked) return BLAMELESS;
    return f.strain >= 65 ? FRIGHTS : f.strain >= 36 ? JOLTS : TAPS;
  }

  calm(now: number) { return this.p.strain(now) < CALM; }
  settles(now: number) {
    if (!this.shaken || !this.calm(now)) return false;
    this.shaken = false;
    return true;
  }
  shown(now: number, who: string) {
    const s = this.p.strain(now);
    return s < CALM ? 'Keep it smooth' : s < 36 ? `${who} is a bit rattled` : s < 65 ? `${who} is gripping the seat` : `${who} is terrified`;
  }
  score(now: number) { return this.calm(now) ? 0.85 : ramp(this.p.strain(now), CALM, 75, 0.7, 0.35); }
  parting(now: number) { const s = this.p.strain(now); return s < CALM ? null : s < 36 ? SHAKEN : RATTLED; }
}
