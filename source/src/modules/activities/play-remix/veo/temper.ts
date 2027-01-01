import { ramp, type Mood } from '../../play-patience/patience.ts';

export interface Rough { cause: string; force: number; speed?: number; down?: boolean; ko?: boolean }

export function costOf(o: Rough) {
  const force = Number.isFinite(o.force) ? Math.min(1, Math.max(0, o.force)) : 0.5, fell = o.down || o.ko ? 15 : 0;
  switch (o.cause) {
    case 'punch': return ramp(force, 0, 1, 25, 45) + fell;
    case 'vehicle': return ramp(Math.abs(o.speed ?? force * 12), 2, 12, 3, 40) + fell;
    case 'knock': return ramp(force, 0, 1, 5, 30) + fell;
    case 'shove': return ramp(force, 0, 1, 8, 18) + fell;
    default: return 0;
  }
}

export const forgivable = (o: Rough) => o.cause === 'vehicle' && ((o.speed ?? 99) < 6 || costOf(o) < 25);

export const REACT: Record<Mood, string[]> = {
  easy: ['Whoa, easy there.', 'Hey, I’m standing right here.'],
  sore: ['Ow! What was that for?', 'Seriously? I was helping you.'],
  cross: ['Back off. I’m not enjoying this.', 'Keep your hands to yourself!'],
  done: ['Forget it. Take the bike and go.', 'I’m out. Deal with it yourself.'],
};
export const ONLOOKER = ['Hey! What are you doing?', 'Whoa, leave them alone!', 'Not cool!'];

export const goodwill = (peak: number) => (peak < 20 ? 1 : ramp(peak, 20, 100, 0.9, 0.3));

export const jolt = (force: number, fell = false) => (fell ? 1.1 : ramp(force, 5, 12, 0.4, 1.3));
