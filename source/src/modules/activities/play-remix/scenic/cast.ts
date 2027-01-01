import type { Flavor } from './api.ts';

type L = readonly string[];

const FLAVORS: [RegExp, Flavor][] = [
  [/stadium|state farm|armory|arena|field|gym|recreation|sport/i, 'sport'],
  [/library|book/i, 'books'],
  [/auditorium|performing|krannert|museum|spurlock|design|japan house|art|theat|music|gallery/i, 'arts'],
  [/engineer|institute|computer|observatory|science|lab|beckman|tech/i, 'science'],
  [/union|business|quad|hall|center|square|market/i, 'social'],
];
const ORDER: Flavor[] = ['arts', 'books', 'science', 'social', 'sport'];
export const FLAVOR_NAME: Record<Flavor, string> = { arts: 'Culture', books: 'Books', science: 'Science', social: 'Hangout', sport: 'Sport' };

export function flavorOf(name: string): Flavor {
  for (const [re, f] of FLAVORS) if (re.test(name)) return f;
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return ORDER[h % ORDER.length];
}

export type Shape = 'picks' | 'rush' | 'finale' | 'spread';

export interface Purpose {
  id: string;
  guest: string;
  shape: Shape;
  title: string;
  likes: Flavor[];
  why: string;
  goal: string;
  hit: L;
  early?: string;
  late?: string;
  won: string;
  lost: string;
}

export const PURPOSES: Purpose[] = [
  { id: 'major', guest: 'Imogen', shape: 'spread', title: 'Pick a major', likes: ['science', 'arts'], goal: 'Majors sampled',
    why: 'I have to pick a major today. Show me as many different kinds as you can!',
    hit: ['Ooh, I could totally study this. Probably. Maybe!', 'New major unlocked. My counselor is going to cry.'],
    won: 'I sampled everything and chose all of it. Is that allowed?', lost: 'That was a lot of the same thing. Am I majoring in beige?' },
  { id: 'interview', guest: 'Imogen', shape: 'rush', title: 'Beat the interview', likes: ['social', 'books'], goal: 'Interview',
    why: 'My admissions interview is soon and I need campus facts. Quick tour, go!',
    hit: ['Memorized. I’ll drop that casually.'], late: 'I’m late! It’s fine. Fashionably late is a leadership skill.',
    won: 'Early AND informed. They’re going to admit the car too.', lost: 'I’ll tell them I was exploring. Extensively.' },
  { id: 'calendar', guest: 'Uncle Walt', shape: 'picks', title: 'Walt’s calendar', likes: ['sport', 'books'], goal: 'Calendar picks',
    why: 'I’m making the family calendar. I’ve starred my favorites. The rest are filler.',
    hit: ['That’s a front-page month right there.', 'July. No question. That one’s July.'],
    won: 'Twelve months of glory. Your aunt will need a bigger fridge.', lost: 'Well, it’ll be a very short calendar. Call it a postcard.' },
  { id: 'buffet', guest: 'Uncle Walt', shape: 'finale', title: 'Save room for {TO}', likes: ['social', 'sport'], goal: 'Grand finale',
    why: 'The reunion gang meets me at {TO}. Save it for last so I arrive in style.',
    hit: ['Right on cue! Everybody act surprised.'], early: 'This early? Now I have to help set up chairs.',
    won: 'What an entrance. They’re still talking about the parallel park.', lost: 'I folded forty chairs. Forty. Lovely drive otherwise.' },
  { id: 'cover', guest: 'Rosalind', shape: 'picks', title: 'The cover story', likes: ['arts', 'books'], goal: 'Cover shots',
    why: 'Issue one needs a cover. I’ve marked the worthy buildings. Indulge me.',
    hit: ['Cover material. I can feel the subscriptions.', 'Yes. That cornice has suffered beautifully.'],
    won: 'The cover is chosen. My seven readers will weep in unison.', lost: 'I shall run a blank cover and call it a statement.' },
  { id: 'gala', guest: 'Rosalind', shape: 'finale', title: 'Rosalind’s gala', likes: ['arts', 'social'], goal: 'Gala entrance',
    why: 'My launch gala is at {TO}. We arrive there last. One does not peak early.',
    hit: ['And now, my entrance. Hold my scarf.'], early: 'Arriving first to my own gala? How devastatingly keen.',
    won: 'Impeccable timing. The caterer applauded. He was the only guest.', lost: 'I peaked before the canapés. History will judge us.' },
  { id: 'premiere', guest: 'Bram', shape: 'rush', title: 'Beat the premiere', likes: ['social', 'sport'], goal: 'Premiere',
    why: 'My episode premieres any minute and I have zero B-roll. Speedrun time!',
    hit: ['B-roll secured. Keep moving!'], late: 'We’re live with a loading screen. Chat thinks it’s experimental.',
    won: 'Uploaded with seconds to spare. My brother is hyped.', lost: 'The premiere was mostly buffering. Still my best numbers.' },
  { id: 'bingo', guest: 'Bram', shape: 'spread', title: 'Campus bingo', likes: ['sport', 'social'], goal: 'Bingo squares',
    why: 'Chat dared me to do campus bingo. Every stop a different vibe!',
    hit: ['Bingo square! Diversity of content!', 'New category. The algorithm is confused and I love it.'],
    won: 'BINGO! Chat owes me a burrito. I will be collecting.', lost: 'Same vibe over and over. That’s not bingo, that’s a rerun.' },
];

export interface Voice {
  likes: Flavor[];
  wants: string;
  joins: string;
  demand: L;
  pleased: L;
  snubbed: L;
  sulk: L;
  gloat: string;
  grumble: string;
  hurry: string;
  made: string;
  missed: string;
  item: string;
  lose: string;
  found: string;
  forget: string;
  rival: string;
  beat: string;
  beaten: string;
}

export const VOICES: Record<string, Voice> = {
  Imogen: {
    likes: ['social', 'science'], wants: 'campus life',
    joins: 'Room for one more? I’m Imogen and I have opinions. New ones!',
    demand: ['Can we PLEASE do {TO} next?', '{TO}! I read one review and I’m obsessed.'],
    pleased: ['You picked mine! Core memory!', 'This is so me. As of today.'],
    snubbed: ['Cool. Cool cool cool. Their pick. Love that for them.', 'I’ll just journal about this.'],
    sulk: ['Do I even go here? Rhetorical. I don’t. Yet.'],
    gloat: 'Best day. Sorry to whoever else was in the car!', grumble: 'Great tour. For some people. Naming no names.',
    hurry: 'Wait, {TO} is about to close! That was on my list!',
    made: 'We made it! I’m basically punctual now.', missed: 'Closed. Just like my options. Kidding! Mostly.',
    item: 'application folder', lose: 'My application folder! Someone found it at {TO}!',
    found: 'My whole future, in one slightly sticky folder!', forget: 'It’s fine. I’ll apply with vibes.',
    rival: 'Ugh, that tour guide ghosted me. Beat them to {TO}!',
    beat: 'Ha! Should’ve answered my email!', beaten: 'They got there first. I’m transferring emotionally.',
  },
  'Uncle Walt': {
    likes: ['sport', 'books'], wants: 'old favorites',
    joins: 'Mind if I squeeze in? Walt. I brought butterscotch for everyone.',
    demand: ['I’d sure like to see {TO}.', 'How about {TO}? My knee says {TO}.'],
    pleased: ['Now you’re talking my language.', 'Splendid choice. Have a butterscotch.'],
    snubbed: ['That’s all right. I’ll wait my turn. Quietly. Loudly.', 'In my day we took turns.'],
    sulk: ['I’m keeping a tally. On a napkin. It’s not flattering.'],
    gloat: 'A drive after my own heart. Better luck next time, friend.', grumble: 'Next time I’m bringing my own car. And a map.',
    hurry: 'Hold on, {TO} closes any minute. Step on it. Gently.',
    made: 'Under the wire! Haven’t moved that fast since ’79.', missed: 'Shut tight. Story of every early bird.',
    item: 'thermos', lose: 'My thermos! A kind soul at {TO} is holding it for me.',
    found: 'Forty years together, that thermos and I. Thank you.', forget: 'Goodbye, old friend. Keep somebody warm.',
    rival: 'That’s the cut-rate tour. Let’s show them how it’s done at {TO}.',
    beat: 'Outdriven by a retiree! Well, by you. I supervised.', beaten: 'Beaten by a van with a megaphone. Humbling.',
  },
  Rosalind: {
    likes: ['arts', 'books'], wants: 'high culture',
    joins: 'Rosalind. I’ll be joining you. Someone must supply taste.',
    demand: ['{TO}. At once. I insist.', 'Take us to {TO}, darling. Trust the critic.'],
    pleased: ['At last, a driver of discernment.', 'Exquisite. You may continue to exist.'],
    snubbed: ['Philistines. I’m surrounded.', 'I see. We’re pandering now.'],
    sulk: ['This itinerary will be reviewed. Harshly.'],
    gloat: 'Culture prevailed, as it must.', grumble: 'I was kidnapped by mediocrity. Two stars for the seats.',
    hurry: '{TO} shuts its doors shortly. Tragedy looms. Drive!',
    made: 'Saved in the final act. Bravissimo.', missed: 'The curtain falls. I blame the traffic. And you, a little.',
    item: 'notebook', lose: 'My notebook of devastating opinions! It’s at {TO}.',
    found: 'My notebook! Countless architects may tremble again.', forget: 'Let it go. Whoever finds it inherits my grudges.',
    rival: 'A rival tour? Vulgar. We reach {TO} before that megaphone.',
    beat: 'Victory. Note their despair. Frame it.', beaten: 'Scooped by amateurs. Never speak of this.',
  },
  Bram: {
    likes: ['social', 'sport'], wants: 'viral spots',
    joins: 'Yo, collab? I’m Bram. This doubles our audience to six.',
    demand: ['{TO} next. It’s trending. Trust.', 'Chat demands {TO}!'],
    pleased: ['Let’s GO. Content secured.', 'W driver. Absolute W.'],
    snubbed: ['Skipped my spot. That’s going in the drama edit.', 'Chat, are you seeing this betrayal?'],
    sulk: ['I’m starting a podcast about this car ride.'],
    gloat: 'Collab of the year. Mostly my half.', grumble: 'I got outvoted by the algorithm. The algorithm was you.',
    hurry: 'Dude, {TO} closes super soon. Limited-time content!',
    made: 'Clutch! Clipped and posted.', missed: 'We missed the drop. F in the chat.',
    item: 'selfie stick', lose: 'Emergency! My selfie stick got turned in at {TO}!',
    found: 'My third arm! We’re whole again.', forget: 'RIP selfie stick. Gone but not in 4K.',
    rival: 'No way, my rival channel is heading for {TO}. Race ’em!',
    beat: 'First! Their thumbnail is gonna be our bumper.', beaten: 'Outpaced on camera. I’m calling it a social experiment.',
  },
};

export const CLOSINGS: Record<Flavor, L> = {
  arts: ['Doors close', 'Last entry', 'Curtain call'],
  books: ['Reading room closes', 'Last entry'],
  science: ['Open house ends', 'Demo ends'],
  social: ['Event wraps up', 'Free samples end'],
  sport: ['Gates close', 'Practice ends'],
};

export const CLOSING_AT: [RegExp, string][] = [
  [/Illini Union/, 'Club fair packs up'],
  [/Foellinger/, 'Rehearsal ends'],
  [/Main Library/, 'Exhibit closes'],
  [/Krannert/, 'Lobby concert ends'],
  [/Stadium/, 'Open gates close'],
  [/State Farm/, 'Shootaround ends'],
  [/Japan House/, 'Tea tasting ends'],
  [/Grainger/, 'Study break ends'],
  [/Beckman/, 'Open house ends'],
  [/Computer Science/, 'Robot demo ends'],
  [/Observatory/, 'Viewing ends'],
  [/Armory/, 'Expo packs up'],
  [/Engineering Hall/, 'Showcase ends'],
  [/Design/, 'Gallery closes'],
  [/Spurlock/, 'Last entry'],
  [/Business Instructional/, 'Pitch contest ends'],
];
export const closingAt = (name: string, f: Flavor, r: number) => CLOSING_AT.find(([re]) => re.test(name))?.[1] ?? CLOSINGS[f][Math.floor(r * CLOSINGS[f].length)];
