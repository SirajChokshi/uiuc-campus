import type { Ctx } from '../../../core/types.ts';
import type { SayKind } from '../../pedestrians/api.ts';
import { heavyAll, heavyLines, type Moment } from '../entry-riders/heavyLines.ts';

export const SCARED = ['Take it! Take it! The keys are in there!', 'Whoa! I don\'t want any trouble!', 'Okay! Okay! It\'s all yours!', 'Nope! Nope nope nope!'];
export const CALLING = ['H-hello, police? Somebody took my car!', 'Hi, 911? I just got carjacked. I\'m hiding.', 'Police? Yes, I\'ll hold. Please hurry.', 'Hello? My car drove off without me!'];
export const AGAIN = ['Why are you following me?!', 'I gave you the car already!'];

export const PROTEST = ['Excuse me? That is so not okay.', 'Wow. Wow. I\'m telling everyone.', 'This is going straight in my review.', 'You know I pay insurance for this, right?'];
export const KEEP_BACK = ['Okay, I\'m keeping my distance.', 'I can see you from here, thanks.', 'Stay over there. I\'m staying over here.'];

export const TUG = ['Get out of my car!', 'That\'s my seat, buddy!', 'Out! Out! Out!', 'Nobody adjusts that mirror but me!'];
export const BANG = ['Open this door right now!', 'I know you can hear me!', 'Roll down the window!', 'Don\'t you dare touch the radio!'];
export const CHASE = ['Come back here!', 'Stop that car!', 'Get back here with my car!', 'That\'s a rental!'];
export const SQUARE = ['Oh, now you want to talk?', 'Alright. Put \'em up!', 'I took one semester of kickboxing!', 'Hand over the keys. Or else.'];
export const BEATEN = ['Okay! Okay! Keep the car!', 'I yield! I yield!', 'Ow. My pride.'];
export const GLOAT = ['And stay down! ...Are you okay?', 'One semester was enough!'];
export const ENOUGH = ['Forget it. Not worth it.', 'I\'m too out of breath for this.', 'Fine. The cops can handle you.'];

const tones = new Map<string, SayKind>();
for (const l of [SCARED, CALLING, AGAIN, BEATEN]) for (const t of l) tones.set(t, 'panic');
for (const t of ENOUGH) tones.set(t, 'chatter');
for (const m of ['SCARED', 'CALLING', 'AGAIN', 'BEATEN'] as const) for (const t of heavyAll(m)) tones.set(t, 'panic');

const moments = new Map<readonly string[], Moment>([[SCARED, 'SCARED'], [CALLING, 'CALLING'], [AGAIN, 'AGAIN'], [PROTEST, 'PROTEST'], [TUG, 'TUG'], [BANG, 'BANG'], [CHASE, 'CHASE'], [BEATEN, 'BEATEN']]);
export function linesFor(kind: string, list: readonly string[]) {
  const m = moments.get(list);
  return (m && heavyLines(kind)?.[m]) || list;
}

export const afterTone = (usual: (text: string) => SayKind) => (text: string): SayKind => tones.get(text) ?? usual(text);

const decks = new WeakMap<object, { rng: () => number; last: Map<readonly string[], string> }>();
export function luck(ctx: Ctx) {
  let d = decks.get(ctx);
  if (!d) decks.set(ctx, (d = { rng: ctx.rng?.('entry-after') ?? (() => 0.5), last: new Map() }));
  return d;
}

export function line(ctx: Ctx, list: readonly string[]) {
  const d = luck(ctx), was = d.last.get(list), fresh = list.filter((t) => t !== was);
  const t = fresh[Math.floor(d.rng() * fresh.length) % fresh.length];
  d.last.set(list, t);
  return t;
}
