import type { Cargo, Look, Setting } from '../api.ts';
import { cargoById } from '../cargo.ts';

export const SHOWS = ['party', 'concert', 'tailgate', 'expo'] as const;
export type ShowId = (typeof SHOWS)[number];

const make = (base: string, id: string, more: Partial<Cargo>): Cargo => ({ ...cargoById(base), needs: { fragile: 0.9 }, ...more, id: `twists-${id}` });
const stack = (prop: string, n: number, h: number, k = 1.6): Look => Array.from({ length: n }, (_, i) => ({ prop, at: [0, i * h * k, 0] as [number, number, number], k, yaw: i * 0.3 }));

export interface Show {
  title: string; pitch: string;
  form: 'gather' | 'piece';
  venues: [RegExp, string][];
  fallback: Setting[];
  loads: Cargo[];
  event: string;
  done: string;
  twist: { shout: string; note: string; line: string; good: string; bad: string };
}

export const SHOW: Record<ShowId, Show> = {
  party: {
    title: 'Big party', pitch: 'Gather the party supplies. Extras earn a bigger cheer', form: 'gather', event: 'the party', done: 'Let the party begin!',
    venues: [[/^illini union$/i, 'the Illini Union'], [/^main quad$/i, 'the Main Quad'], [/^south quad$/i, 'the South Quad'], [/hallene/i, 'Hallene Gateway'], [/scott park/i, 'Scott Park'], [/graziano/i, 'Graziano Plaza'], [/^hendrick house$/i, 'Hendrick House'], [/^(bromley|snyder|allen|busey|wardall|bousfield) hall$/i, ''], [/arboretum/i, 'the Arboretum']],
    fallback: ['hall', 'green', 'home'],
    loads: [
      make('cake', 'partycake', { name: 'giant party cake', short: 'Party cake', look: [{ prop: 'cake', k: 1.3 }], from: ['food', 'home'], ask: 'The party starts soon and we have zero cake. Help!', line: 'Three tiers of frosting. Treat it like royalty.', happy: 'The cake has landed! Party’s on!', glum: 'We’ll call it cake pudding.' }),
      make('tuba', 'partybrass', { name: 'party band’s tuba', short: 'Party tuba', ask: 'Our band needs its tuba at the party!', line: 'Sound check is whenever you get there.', happy: 'One, two, one two three four!' }),
      make('tv', 'partytv', { name: 'karaoke screen', short: 'Karaoke TV', look: 'tv', from: ['shop', 'home', 'lab'], line: 'Bonus round! Karaoke makes or breaks this party.', happy: 'Karaoke is saved! You’re singing first.' }),
    ],
    twist: { shout: 'Guests are early!', note: 'Hurry in for a bonus, or take it slow and safe', line: 'The guests showed up early! Can you step on it?', good: 'Right as the guests walked in. Legendary!', bad: 'The guests are here. They’re mingling. Aggressively.' },
  },
  concert: {
    title: 'Opening night', pitch: 'One giant showpiece, one nervous stage manager', form: 'piece', event: 'the show', done: 'Curtain up!',
    venues: [[/krannert center/i, 'Krannert Center'], [/foellinger/i, 'Foellinger Auditorium'], [/spurlock/i, 'Spurlock Museum'], [/krannert art/i, 'Krannert Art Museum'], [/siebel center for design/i, 'Siebel Center for Design'], [/sousa/i, 'the Sousa Archives'], [/lincoln hall/i, 'Lincoln Hall'], [/^smith memorial hall$/i, 'Smith Memorial Hall'], [/bardeen/i, 'the Bardeen Quad'], [/^architecture building$/i, 'the Architecture Building']],
    fallback: ['arts', 'hall'],
    loads: [make('tuba', 'bigtuba', { name: 'giant golden tuba', short: 'Giant tuba', size: 3, needs: { fragile: 0.8 },
      look: [{ prop: 'crate', k: 0.9, stretch: [1.15, 0.6, 1.1] }, { prop: 'tuba', at: [0, 0.45, 0], k: 0.9 }, { prop: 'pennant', at: [0.55, 0.45, 0.35], k: 0.8 }, { prop: 'pennant', at: [-0.55, 0.45, 0.35], k: 0.8 }], from: ['arts', 'hall', 'home'],
      ask: 'Opening night! Our giant tuba is stuck across campus.', line: 'It’s the star of the show. Corners make it nervous.', ouch: ['BWAAAMP!', 'That note cost tuition!', 'Gently! It has an agent!'], chat: ['Nobody can play it. It’s more of a statement.', 'The program calls it “majestic.” No pressure.'], happy: 'Bravo! Take a bow, driver!', glum: 'We’ll dim the lights. A lot.' })],
    twist: { shout: 'Music overboard!', note: 'Chase down the sheet music, or press on without it', line: 'The sheet music blew up the road! That’s the whole second act!', good: 'Act two is back! Nobody has to improvise.', bad: 'I guess act two is interpretive dance now.' },
  },
  tailgate: {
    title: 'Game day tailgate', pitch: 'Bring the giant trophy. Fans along the way want a wave', form: 'piece', event: 'the tailgate', done: 'Game on!',
    venues: [[/memorial stadium/i, 'Memorial Stadium'], [/state farm/i, 'State Farm Center'], [/^(the )?armory$/i, 'the Armory'], [/demirjian/i, 'Demirjian Park'], [/^illinois field$/i, 'Illinois Field'], [/^huff hall$/i, 'Huff Hall'], [/activities and recreation/i, 'the ARC'], [/campus recreation center east/i, 'CRCE'], [/^ice arena$/i, 'the Ice Arena'], [/^kenney gym/i, 'Kenney Gym'], [/atkins tennis/i, 'the Tennis Center'], [/eichelberger field and/i, 'Eichelberger Field'], [/football center/i, 'the Football Center'], [/alumni center/i, 'the Alumni Center']],
    fallback: ['sports', 'green'],
    loads: [make('dresser', 'trophy', { name: 'giant championship trophy', short: 'Trophy', size: 3, weak: 'brakes', tags: ['metal', 'tall'], needs: { fragile: 0.85 }, look: [{ prop: 'cup', k: 0.85 }, { prop: 'balloons', at: [0.65, 0, -0.2], k: 0.32 }, { prop: 'balloons', at: [-0.65, 0, -0.2], k: 0.32, yaw: 2 }], knock: ['impact_metal', 'impact_metal'], puff: ['confetti', '#ff8a2a'], from: ['sports', 'hall', 'home', 'shop'],
      ask: 'We won the intramural cup! Get the trophy to the tailgate!', line: 'Brake softly. The trophy has a big head.', ouch: ['Not the cup!', 'Our glory is denting!', 'Easy on the hardware!'], chat: ['We won on a technicality. A glorious one.', 'I drank cereal out of it this morning.'], happy: 'Champions! And you’re the MVP!', glum: 'Dents prove we played hard, right?' })],
    twist: { shout: 'Fans ahead!', note: 'Roll slowly past the fans for cheers, or speed on for kickoff', line: 'Our fans lined up to see the trophy! Slow down for them?', good: 'Listen to that crowd! They love us!', bad: 'Whoa, that was a blur. The fans got wind.' },
  },
  expo: {
    title: 'Demo day', pitch: 'Collect the project pieces before judging starts', form: 'gather', event: 'demo day', done: 'Demo day is live!',
    venues: [[/siebel center for computer/i, 'Siebel Center'], [/grainger/i, 'Grainger Library'], [/beckman institute/i, 'the Beckman Institute'], [/engineering hall/i, 'Engineering Hall'], [/noyes/i, 'Noyes Lab'], [/business instructional/i, 'the Business Instructional Facility'], [/^main library$/i, 'the Main Library'], [/altgeld/i, 'Altgeld Hall'], [/woese/i, 'the Woese Institute'], [/^armory$/i, 'the Armory']],
    fallback: ['lab', 'library', 'hall'],
    loads: [
      make('tv', 'demo', { name: 'demo screen', short: 'Demo screen', from: ['lab', 'shop', 'hall'], ask: 'Demo day! Our whole project is in pieces around town.', line: 'That screen has our entire grade on it.', happy: 'It boots! We’re geniuses!' }),
      make('boxes', 'prototype', { name: 'prototype crates', short: 'Prototype', look: [{ prop: 'crate' }, { prop: 'parcel', at: [0, 0.8, 0], k: 0.8 }], from: ['lab', 'home', 'library'], line: 'The prototype is held together with optimism.' }),
      make('muffins', 'pizza', { name: 'tower of pizzas', short: 'Pizza tower', look: stack('pizza', 8, 0.06, 1.8), from: ['food'], line: 'Judges love pizza. This is strategy.', happy: 'Pizza! Instant A plus.' }),
    ],
    twist: { shout: 'Loose wiring!', note: 'Keep it slow to protect the wiring, or rush and risk it', line: 'Uh oh, a cable came loose. Ease off for a bit!', good: 'Cable’s secure again. Full speed ahead!', bad: 'Something in there just beeped sadly.' },
  },
};
