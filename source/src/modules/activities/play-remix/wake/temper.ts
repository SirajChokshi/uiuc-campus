import type { Line } from '../../packs/story/cast.ts';
import { Patience, ramp, type Felt, type Mood } from '../../play-patience/patience.ts';
import type { Perk } from './contract.ts';
import { ofMo } from './mo.ts';

export const RATTLED = 95;

export const temperFor = (perk?: Perk) => (perk === 'chance' ? new Patience({ fuse: 0.6, settle: 3, recover: 3 }) : new Patience({ settle: 6, recover: 1.5 }));


export const MO_GIVES_UP = 55;

export const missCost = (wide: number, speed: number) => 28 + ramp(wide, 3, 10, 0, 8) + ramp(speed, 14, 28, 0, 4);

export function holdUp(mo: Patience, now: number, wide: number, speed: number): { wait: number; felt: Felt } | null {
  if (mo.strain(now) >= MO_GIVES_UP) return null;
  const felt = mo.note(missCost(wide, speed), now, 1, RATTLED);
  return { wait: ramp(felt.strain, 30, 80, 16, 12), felt };
}

export const HOLD_LINES: Record<Mood, Line[]> = {
  easy: ['Sal: Oop, missed that one. Mo will hold up if you want to go back for it.', 'Sal: Box back there. Mo’s dawdling for us.'],
  sore: [ofMo('Sal: Another one behind us. Mo’s tapping the wheel, but {he}’s waiting.'), 'Sal: We dropped another. Mo’s sighing in Morse code.'],
  cross: ['Sal: Mo’s really itching to go. Grab that one quick.', 'Sal: Mo’s honking with feeling. Hurry back for it.'],
  done: ['Sal: Mo’s done waiting. Onward.'],
};
export const LOST_LINES: Record<Mood, Line[]> = {
  easy: ['Sal: Missed. Somebody gets a free scarf.', 'Sal: That one lives here now.'],
  sore: ['Sal: We’re leaving a trail of club history.', 'Sal: The sidewalk’s better stocked than our table.'],
  cross: ['Sal: Mo’s not stopping anymore. Neither is my anxiety.', 'Sal: I’m getting genuinely concerned. Look at my face.'],
  done: ['Sal: I’m getting genuinely concerned. Look at my face.'],
};


export type Slip = 'roof' | 'rally' | 'crew' | 'jam';
const WEIGHT: Record<Slip, number> = { crew: 20, rally: 22, roof: 28, jam: 34 };

export function slipCost(kind: Slip, wide: number, speed: number, hit = false) {
  if (kind === 'jam') return hit ? WEIGHT.jam + ramp(speed, 5, 25, 0, 10) : WEIGHT.jam * 0.7;
  if (kind === 'rally') return WEIGHT.rally + ramp(speed, 15, 30, 0, 6);
  return WEIGHT[kind] + ramp(wide, 3.5, 12, 0, 10);
}

export const fineFor = (fine: number, f: Felt) => Math.round(fine * ramp(f.cost, 15, 45, 0.5, 1) * ramp(f.strain, 20, 70, 0.7, 1) * 2) / 2;

export const salvaged = (perk: Perk | undefined, f: Felt) => (perk === 'chance' ? ramp(f.strain, 15, 70, 0.8, 0.2) : 0);

export const GAUNTLET = 50;

export const SAL_LINES: Record<Mood, Line[]> = {
  easy: ['Sal: Eh. Happens to the best of us. And to us.', 'Sal: I barely noticed. I noticed a little.'],
  sore: ['Sal: This drive is getting eventful.', 'Sal: My nerves are waking up too.'],
  cross: ['Sal: I’m holding the dashboard with both hands and a foot.', 'Sal: Can we have one normal block? Just one.'],
  done: ['Sal: Can we have one normal block? Just one.'],
};
export const STARTLED_LINES: Record<Mood, Line[]> = {
  easy: ['Sal: After that tuba, nothing rattles me.', 'Sal: Whatever. I’m vibrating too hard to care.'],
  sore: ['Sal: Okay, the tuba buzz is wearing off.', 'Sal: Still fine. Mostly fine. Buzzing less.'],
  cross: SAL_LINES.cross,
  done: SAL_LINES.done,
};


export interface Bump { cause: string; force: number; speed?: number; down?: boolean; ko?: boolean }

export function bumpCost(o: Bump) {
  const base = o.cause === 'vehicle' ? ramp(o.speed ?? o.force * 20, 2, 20, 15, 60) : ramp(o.force, 0, 1, 8, 30);
  return base + (o.down ? 20 : 0) + (o.ko ? 20 : 0);
}

export const bumpFine = (f: Felt) => (f.strain < 40 ? 0 : Math.round(ramp(f.strain, 40, RATTLED, 2, 10)));

export const BUMP_LINES: Record<Mood, string[]> = {
  easy: ['Whoa, easy there!', 'I’m okay! Mostly surprised.'],
  sore: ['Hey! Watch where you’re going!', 'Ow. I’m on your side here.'],
  cross: ['Seriously? Give me some room!', 'I’m starting to take this personally!'],
  done: ['I’m starting to take this personally!'],
};
export const SAL_BUMPED: Record<Mood, string[]> = {
  easy: ['Oof. Personal space.', 'I’m awake, you can stop nudging.'],
  sore: ['Dude. I’m right here.', 'That was my foot. I use that.'],
  cross: ['Okay, now I’m annoyed. And awake.', 'I founded this club. Show some respect.'],
  done: ['Okay, now I’m annoyed. And awake.'],
};
