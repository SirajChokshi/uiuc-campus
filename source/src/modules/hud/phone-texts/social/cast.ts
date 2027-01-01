import type { Contact } from '../../phone-os/api.ts';
import type { Say, Who } from './script.ts';

export const PREFIX = 'life.';
export const idOf = (who: Who) => PREFIX + who;

export const MEMBERS = ['anika', 'rafa', 'zoe'] as const satisfies readonly Who[];

export const CAST: Record<Who, Omit<Contact, 'id'>> = {
  mom: { name: 'Mom', role: 'mother', about: 'Checks your weather before you do', color: 'pink', glyph: 'heart-fill' },
  teddy: { name: 'Teddy', about: 'Roommate. Founder of several things.', color: 'orange' },
  crew: { name: 'study group', about: 'Anika, Rafa, Zoe and you', members: MEMBERS.map(idOf), color: 'indigo' },
  anika: { name: 'Anika', about: 'Pre-med. Has a spreadsheet about you.', color: 'teal' },
  rafa: { name: 'Rafa', about: 'Hype {man=woman|man@}. Usually hungry.', color: 'red' },
  zoe: { name: 'Zoe', about: 'Art major. Knows the squirrels by name.', color: 'purple' },
};

export const FILLER = {
  welcome: {
    teddy: ['yo it’s teddy. your roommate. in case you didn’t save this', 'i took the good shelf. we can discuss it at a later summit'],
    crew: ['Rafa: WELCOME TO THE CHAT', 'Anika: This was supposed to be for our group project.', 'Zoe: it still is. the project is friendship. we’re failing'],
  },
  catchup: {
    teddy: ['new phone huh. did my contact transfer', 'if it says “do not lend money” that’s slander'],
    crew: ['Anika: Re-adding you. You missed 400 messages.', 'Rafa: 380 of them were me asking who’s getting food', 'Zoe: the other 20 were also about food'],
  },
  pick: ['hold on i have a pic for you guys', 'wait lemme find this photo', 'ok i have something to show you', 'camera roll drop incoming', 'one sec, sending a pic'],
  nevermind: [
    'Anika: …And?',
    'Rafa: the suspense is killing me and i’m already hungry',
    'Zoe: i respect an artist who withholds',
    'Rafa: you can’t just say that and vanish',
  ],
  caption: ['look at {place} rn', 'greetings from {place}', '{place}. no notes', 'took this by {place}'],
  selfie: ['new profile pic?', 'the lighting was too good to waste', 'be honest. but nice'],
  plain: ['look what i got', 'check this out', 'thought you’d like this', 'pic for the chat'],
} satisfies { welcome: Partial<Record<Who, Say>>; catchup: Partial<Record<Who, Say>>; [k: string]: unknown };
