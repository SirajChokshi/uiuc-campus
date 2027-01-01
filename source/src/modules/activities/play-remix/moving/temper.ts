import { Patience, ramp, Voice, type Mood } from '../../play-patience/patience.ts';

const CAP = 90;
export const knockCost = (loss: number) => ramp(loss, 0.02, 0.15, 15, 50);
export const splash = (force: number) => (force <= 6 ? 0 : ramp(force, 6, 14, 0.02, 0.06));
export const nearMiss = (strain: number) => ramp(strain, 15, 60, 0.6, 0);

const CROSS: Record<'sore' | 'cross', string[]> = {
  sore: ['My stuff has trust issues now.', 'I can hear my belongings whimpering.', 'Is the suspension just decorative?'],
  cross: ['I’m going to need a moving company for my feelings!', 'Stop rattling my whole life around!', 'At this point I’m moving a pile of memories!'],
};
export const LOST_JOB = ['Word gets around campus fast', 'Customers are whispering about us'];

export class Owner {
  private p = new Patience({ settle: 6, recover: 2 });
  private v = new Voice();
  knock(loss: number, now: number): Mood { return this.p.note(knockCost(loss), now, 1, CAP).mood; }
  strain(now: number) { return this.p.strain(now); }
  calm(now: number) { this.p.soothe(10, now); }
  say(mood: Mood, own: readonly string[]): string { return this.v.say(mood === 'easy' ? own : CROSS[mood === 'sore' ? 'sore' : 'cross']); }
}
