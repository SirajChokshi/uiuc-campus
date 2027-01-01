import type { Recurring } from '../../../../characters/api.ts';
import type { Setting } from '../contract.ts';
import { recurring, speakOf } from '../../persona.ts';

export interface Borrower {
  name: string; who: Recurring; likes: Setting[];
    why: string;
  bolt: string; ouch: string[]; fret: string; yield: string; caught: string;
}
const who = (name: string, likes: string[], outfit: Recurring['outfit'] = 'student') => recurring({ name, id: `pickup:${name}`, likes, outfit, backpack: false }, 'borrower');
const CHAD = who('Chad', ['cap', 'hoodie']);

export const BORROWERS: Borrower[] = [
  { name: 'Chad', who: CHAD, likes: ['greek', 'sport', 'dorm'],
    why: speakOf('Chad “borrowed” it for a victory lap around {p}. {His} team lost.', CHAD),
    bolt: 'It’s called sharing! Look it up!', ouch: ['Bro! The vibes!', 'That’s coming out of your deposit!'], fret: 'Okay, this stopped being fun a block ago!',
    yield: 'Fine! I was basically done anyway.', caught: 'I was just… checking the tire pressure. From inside.' },
  { name: 'Trixie', who: who('Trixie', ['jacket', 'glasses']), likes: ['arts', 'green', 'cafe'],
    why: 'Trixie took it to film a music video by {p}. Nobody asked for a music video.',
    bolt: 'Keep rolling! This is great footage!', ouch: ['That was my good side!', 'Cut! CUT!'], fret: 'My director is going to hate this ending!',
    yield: 'And scene. We’ll fix it in post.', caught: 'You ruined the shot. Honestly? Iconic.' },
  { name: 'Gus', who: who('Gus', ['glasses', 'hoodie']), likes: ['lab', 'class', 'library'],
    why: 'Gus swiped it for an “aerodynamics experiment” outside {p}.',
    bolt: 'For science!', ouch: ['Fascinating! Ow!', 'I’m writing that down!'], fret: 'The data suggests I should stop!',
    yield: 'Hypothesis disproven. Thoroughly.', caught: 'In my defense, the control group needed a car.' },
  { name: 'Rocco', who: who('Rocco', ['sporty', 'cap'], 'athlete'), likes: ['food', 'sport', 'shop'],
    why: 'Rocco grabbed it to make a snack run past {p}. That was an hour ago.',
    bolt: 'Can’t stop, the fries are getting cold!', ouch: ['My milkshake!', 'Not during lunch!'], fret: 'I regret the second burrito!',
    yield: 'Take it. I’m keeping the fries.', caught: 'Want a fry? No? Worth a shot.' },
  { name: 'Penny', who: who('Penny', ['hoodie', 'cap']), likes: ['dorm', 'home', 'green', 'shop'],
    why: 'Penny is using it to tour every squirrel on campus, starting at {p}.',
    bolt: 'The squirrel census waits for no one!', ouch: ['You’ll scare the squirrels!', 'Rude!'], fret: 'I lost count! This is a disaster!',
    yield: 'Forty-one squirrels. Worth it.', caught: 'Shh. There’s a very important squirrel nearby.' },
];
