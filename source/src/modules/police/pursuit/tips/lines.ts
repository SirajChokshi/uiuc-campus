import type { Gender } from '../../../characters/api.ts';
import { Deck, type Moment } from '../../nhome/channel.ts';
import { pronouns } from '../../people-cops/words.ts';
import type { Cause } from './rules.ts';

const SAID: Record<Cause, string[]> = {
  speed: ['Police? That car just flew past me!', 'Hello? Someone is racing down the street!'],
  drift: ['Police? A car is sliding all over the road!', 'Somebody is drifting through traffic here!'],
  offroad: ['There is a car driving where cars should not be!', 'Police? Someone just drove off the road!'],
  wrongway: ['Police? A car is going the wrong way!', 'Someone is driving against traffic here!'],
  crash: ['Police? There was just a crash here!', 'Hello? I just saw a car hit something!'],
  sprint: ['Police? A {person} just sprinted past me!', 'I think that is the {person} you are looking for!'],
  ride: ['Police? Someone just tore past on wheels!', 'Hey! Watch it! I am calling this in.'],
};

const RADIO = [
  'car|Caller reports the {look} on {street}, heading {dir}.',
  'car|Tip from a bystander: {look} heading {dir} near {street}.',
  'car|A concerned citizen saw the {look} going {dir}.',
  'car|Dispatch, we have a tip. {look_} spotted heading {dir}.',
  'crash|Caller heard a crash near {street}. Could be our suspect.',
  'crash|Bystander reports a crash. Check it out, all units.',
  'foot|Caller saw a {person} sprinting {dir} near {street}.',
  'foot|Tip from a bystander: runner heading {dir}. {She} is in a hurry.',
  'foot|A pedestrian phoned in. Suspect is a {person} running {dir} by {place}.',
  'foot|Someone called it in. Check near {street}.',
  'We have a tip from a bystander. All units, take a look.',
];

export const said = (cause: Cause, rng: () => number, gender?: Gender | null) => pronouns(SAID[cause][Math.floor(rng() * SAID[cause].length)], gender);

export class Dispatch {
  private deck: Deck;
  constructor(rng: () => number) { this.deck = new Deck(rng); }
  line(cause: Cause, car: boolean, m: Moment, now: number) {
    const tags = new Set<string>([car ? 'car' : 'foot']);
    if (cause === 'crash') tags.add('crash');
    return this.deck.draw(RADIO, { tags, vars: m.vars, gender: m.gender }, now) ?? RADIO[RADIO.length - 1];
  }
}
