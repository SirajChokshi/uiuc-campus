import type { Skill } from '../../packs/garage/score.ts';

export type ActKind = 'pass' | 'drift' | 'salute' | 'slalom' | 'duel' | 'race' | 'tail';
export const ACTS: readonly ActKind[] = ['pass', 'drift', 'salute', 'slalom', 'duel', 'race', 'tail'];

export type Rule = 'clean' | 'hype' | 'thrift' | 'encore' | 'variety' | 'requests';

export interface Brief {
  id: string;
  title: string;
  host: string;
  crowd: string;
  color: string;
  shirt: string;
  rule: Rule;
  twist: string;
  loves: Skill;
  likes: RegExp;
  acts: ActKind[];
  rival: string;
  intro: string;
  cheer: string[];
  groan: string[];
  won: string;
  fine: string;
}

export const BRIEFS: Brief[] = [
  {
    id: 'film', title: 'Student film shoot', host: 'Priya', crowd: 'the film club', color: '#ff4fa3', shirt: '#2b2b33', rule: 'clean',
    twist: 'Clean takes pay extra. Crashes cost more', loves: 'drift', likes: /theat|krannert|art|museum|cinema|design|auditorium|union/i,
    acts: ['drift', 'pass', 'duel', 'slalom'], rival: 'vance',
    intro: 'My thesis film needs one perfect drift. And no dents. Dents ruin continuity.',
    cheer: ['That’s the shot! I’m weeping into my viewfinder.', 'Oscar buzz. Probably. Keep rolling!'],
    groan: ['Cut! CUT! We’ll fix that in post.', 'My continuity supervisor just fainted.'],
    won: 'Sundance is calling. It’s my mom, but she’s calling!', fine: 'We’ll call it experimental. Festivals love that.',
  },
  {
    id: 'stream', title: 'Livestream takeover', host: 'Kai', crowd: 'forty thousand viewers', color: '#b07cff', shirt: '#8a3ffc', rule: 'hype',
    twist: 'Holding your pot builds hype faster', loves: 'oncoming', likes: /union|square|green|market|commons|center/i,
    acts: ['pass', 'race', 'tail', 'drift'], rival: 'dash',
    intro: 'We’re live! Chat wants chaos. Keep the pot riding and the hype goes vertical.',
    cheer: ['Chat is losing its mind!', 'Clipped! That’s going in the montage.'],
    groan: ['Chat says skill issue. Chat is mean today.', 'Oof. The emotes are crying.'],
    won: 'Trending number one! My ring light is overheating.', fine: 'Solid stream. Twelve new followers. Mostly bots.',
  },
  {
    id: 'reunion', title: 'Alumni reunion', host: 'Marge', crowd: 'the class of ’79', color: '#ff9f43', shirt: '#e84a27', rule: 'thrift',
    twist: 'Banking often earns a steady bonus', loves: 'drift', likes: /alumni|union|hall|library|quad|memorial|house/i,
    acts: ['salute', 'slalom', 'duel', 'pass'], rival: 'duke',
    intro: 'The reunion committee wants a show. Something tasteful. Something sideways.',
    cheer: ['Splendid! I haven’t been this excited since 1979.', 'Bravo! Somebody fetch my other glasses.'],
    groan: ['Oh dear. That’ll come out of the endowment.', 'In my day we hit the brakes first.'],
    won: 'Best reunion in decades. We’re naming a bench after you.', fine: 'A pleasant outing. The punch was stronger.',
  },
  {
    id: 'tailgate', title: 'Tailgate kickoff', host: 'Coach Bev', crowd: 'the tailgaters', color: '#f26a1b', shirt: '#13294b', rule: 'encore',
    twist: 'Finished acts add time to the clock', loves: 'nearMiss', likes: /stadium|arena|armory|state farm|field|recreation|athlet|gym|track/i,
    acts: ['race', 'pass', 'salute', 'duel'], rival: 'duke',
    intro: 'Kickoff’s soon and the grill crowd is sleepy. Wake ’em up, rookie!',
    cheer: ['Now THAT’S hustle!', 'The whole lot just dropped their burgers!'],
    groan: ['Shake it off! Hydrate and go again.', 'That’s a fumble, kid. Recover it!'],
    won: 'Hall of fame material. Have a commemorative bratwurst.', fine: 'Good effort. We’ll review the tape Monday.',
  },
  {
    id: 'expo', title: 'Engineering expo', host: 'Dr. Okafor', crowd: 'the robotics society', color: '#4cc9f0', shirt: '#3fb3c8', rule: 'variety',
    twist: 'Mixing different tricks in one chain pays double', loves: 'nearMiss', likes: /engineer|siebel|grainger|beckman|lab|science|tech|institute|everitt|computer/i,
    acts: ['slalom', 'tail', 'drift', 'race'], rival: 'vance',
    intro: 'We need data on lateral friction. Varied data. Please vary your recklessness.',
    cheer: ['Magnificent! The accelerometer is blushing.', 'Peer review will never believe this.'],
    groan: ['An outlier. A very loud outlier.', 'Noted. Hypothesis: bumpers are soft.'],
    won: 'Publishable! You’re second author. After the car.', fine: 'Inconclusive, but entertaining. More funding next year.',
  },
  {
    id: 'dorm', title: 'Dorm spirit week', host: 'Tasha', crowd: 'the residence halls', color: '#5fd38d', shirt: '#f5c518', rule: 'requests',
    twist: 'Crowd requests pay half again as much', loves: 'drift', likes: /residence|hall|apartments|lofts|house|commons|village/i,
    acts: ['salute', 'drift', 'race', 'slalom'], rival: 'dash',
    intro: 'Spirit week! Every floor has a request. Impress them and we win the inflatable trophy.',
    cheer: ['The fourth floor is screaming!', 'Our RA just did a cartwheel!'],
    groan: ['Yikes. That one’s going in the group chat.', 'Even the quiet floor booed.'],
    won: 'The inflatable trophy is ours! Nobody lean on it.', fine: 'Second place. We get a slightly smaller trophy.',
  },
];

export interface Rival { id: string; name: string; short: string; color: string; kind: 'sports' | 'sedan' | 'pickup'; hello: string[]; gloat: string[]; beaten: string[] }
export const RIVALS: Record<string, Rival> = {
  vance: { id: 'vance', name: 'Velvet Vance', short: 'Vance', color: '#7b3fe4', kind: 'sports',
    hello: ['Amateurs. Watch a professional at {TO}.', 'I’ve booked {TO}. Try to keep up, darling.'],
    gloat: ['Flawless, as always.', 'Take notes. Then burn them.'], beaten: ['Beginner’s luck. Exquisite beginner’s luck.', 'My scarf is in mourning.'] },
  dash: { id: 'dash', name: 'Dash Kowalski', short: 'Dash', color: '#19c37d', kind: 'sedan',
    hello: ['Race ya to {TO}? Loser buys smoothies!', 'I’m already at {TO} in my head!'],
    gloat: ['Too slow! Smoothies on you!', 'Did you see that? Nobody saw that. I was too fast.'], beaten: ['Whoa. Teach me that?', 'Okay, okay, smoothies are on me.'] },
  duke: { id: 'duke', name: 'Duke Malone', short: 'Duke', color: '#d9a21b', kind: 'pickup',
    hello: ['The Duke owns {TO}, friend.', 'Step right up to {TO} and get schooled.'],
    gloat: ['The Duke remains undefeated. Mostly.', 'Bow before the chrome!'], beaten: ['The Duke… concedes. Graciously. Loudly.', 'Impossible! Check my tires!'] },
};

export const DEZ = 'Dez';
