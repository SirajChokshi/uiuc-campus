import { rivalName } from '../../packs/quadlife/people.ts';
import { CLUBS } from '../../packs/quadlife/recruit.ts';

export type CrowdId = 'fresh' | 'sport' | 'study';
export const CROWD_IDS: CrowdId[] = ['fresh', 'sport', 'study'];

export interface Crowd {
  id: CrowdId; name: string; one: string; color: string; tint: number;
  base: number;
  pace: number; life: number;
  share: number;
  deaf: boolean;
  blurb: string;
  perk: string;
  yes: string[];
}

export const CROWDS: Record<CrowdId, Crowd> = {
  fresh: { id: 'fresh', name: 'Freshmen', one: 'freshman', color: '#3a9e68', tint: 0x3fbf8a, base: 120, pace: 1.2, life: 13, share: 0.5, deaf: false,
    blurb: 'Plenty of easy yeses', perk: 'Freshmen come to you',
    yes: ['My ninth club!', 'Is this a class?', 'Mom will be thrilled', 'I’m in!', 'Do we get lanyards?'] },
  sport: { id: 'sport', name: 'Joggers', one: 'jogger', color: '#d9622b', tint: 0xff8a4c, base: 160, pace: 2.9, life: 8, share: 0.27, deaf: false,
    blurb: 'Fast, worth more', perk: 'You run faster',
    yes: ['Cardio AND a club!', 'Sign me up, coach', 'I’ll jog to meetings', 'Let’s gooo!'] },
  study: { id: 'study', name: 'Bookworms', one: 'bookworm', color: '#8a5cd6', tint: 0xb48cff, base: 200, pace: 1.1, life: 13, share: 0.23, deaf: true,
    blurb: 'Ring the bell first', perk: 'Bell recharges faster',
    yes: ['Huh? Oh. Sure!', 'Is there extra credit?', 'I’ll bring snacks. And notes.', 'Fascinating. I’m in.'] },
};

export type KindId = 'classic' | 'rival' | 'herd' | 'wind' | 'judges';
export type NewKind = Exclude<KindId, 'classic'>;

export interface Kind {
  id: NewKind; name: string; banner: string; flag: [string, string];
  hello: string;
  goal: string;
  half: [string, string];
  others: [string, number][];
  rate: number;
  bye: [string, string];
}

export const KINDS: Record<NewKind, Kind> = {
  rival: { id: 'rival', name: 'Booth war', banner: 'BOOTH WAR', flag: ['#7a1f2b', '#f2a33a'],
    hello: 'The booth across the aisle is after our people! Pick a crowd to win over and out-recruit them.',
    goal: 'Out-recruit the booth across the aisle', half: ['They’re getting desperate', 'The rival picks up the pace'],
    others: [['CORN MAZE SOC.', 0x9a7b1c], ['NAP CLUB', 0x4b5d8a], ['SOCK PUPPETS', 0x874a90], ['EXTREME IRONING', 0x56743a], ['SPOON ORCHESTRA', 0x2c5e86]],
    rate: 0.27, bye: ['We crushed them! I may frame this sign-up sheet.', 'What a scrap. Same time next year, rivals.'] },
  herd: { id: 'herd', name: 'Orientation day', banner: 'WELCOME!', flag: ['#1f6f5c', '#f2c230'],
    hello: 'Orientation day! Gather a crowd behind you, then walk them all back to our booth. Bigger groups pay more.',
    goal: 'Gather a group and lead it to your booth', half: ['Second wave', 'More newcomers, less patience'],
    others: [['MAP READING', 0x2c5e86], ['LOST & FOUND', 0x86313a], ['DORM GOURMET', 0xc8932a], ['LAUNDRY 101', 0x56743a], ['CAMPUS GEESE', 0x4b5d8a]],
    rate: 0.19, bye: ['You led a whole parade to our table. I’m emotional.', 'So many new faces! Some of them even meant to come.'] },
  wind: { id: 'wind', name: 'Windy fair', banner: 'HOLD ONTO IT', flag: ['#2b5f8a', '#9fd3e8'],
    hello: 'It’s gusty out here. When our flyers blow away, grab them or nobody will know we exist.',
    goal: 'Recruit, and chase down loose flyers', half: ['The wind’s picking up', 'Hold onto your clipboard'],
    others: [['KITE CLUB', 0x2c5e86], ['SAILING', 0x1f6f7a], ['PINWHEELS', 0xc8932a], ['WEATHER NERDS', 0x4b5d8a], ['LEAF PEEPERS', 0xa0522d]],
    rate: 0.31, bye: ['Not even a gale could stop us. My hair disagrees.', 'We survived the wind. Mostly. Have you seen my hat?'] },
  judges: { id: 'judges', name: 'Council inspection', banner: 'BEST CLUB?', flag: ['#5a3d8a', '#f2c230'],
    hello: 'The club council is judging today. Fill their orders for big bonuses, and impress the judge when they walk by.',
    goal: 'Fill the council’s orders', half: ['Final inspection', 'The judge is back for another look'],
    others: [['DEBATE-ISH', 0x86313a], ['QUIZ BOWL', 0x4b5d8a], ['FUTURE TREASURERS', 0x56743a], ['STAMP CLUB', 0x874a90], ['BYLAWS ENTHUSIASTS', 0x2c5e86]],
    rate: 0.2, bye: ['The council gave us a gold star. A real one. It’s shiny.', 'The council called us “promising”. I’ll take it!'] },
};

export const NEW_KINDS = Object.keys(KINDS) as NewKind[];

export type PerkId = 'pizza' | 'megaphone' | 'sneakers' | 'wheel' | 'banner';
export interface Perk { id: PerkId; name: string; gain: string; cost: string; price: number; line: string }
export const PERKS: Record<PerkId, Perk> = {
  pizza: { id: 'pizza', name: 'Free pizza', gain: 'More browsers, all worth +15%', cost: 'Fewer joggers', price: 180, line: 'Pizza! The oldest trick in the book.' },
  megaphone: { id: 'megaphone', name: 'Megaphone', gain: 'Huge, quick bell. Bookworms +40%', cost: 'Fewer freshmen', price: 180, line: 'CAN EVERYONE HEAR ME? Sorry.' },
  sneakers: { id: 'sneakers', name: 'Club sneakers', gain: 'Run faster. Joggers +40%', cost: 'Shorter reach', price: 140, line: 'Fresh kicks. Very on brand.' },
  wheel: { id: 'wheel', name: 'Prize wheel', gain: 'Club hoppers galore, worth more', cost: 'Fewer browsers', price: 180, line: 'Spin to win a slightly used pencil!' },
  banner: { id: 'banner', name: 'Giant banner', gain: 'Long reach. Freshmen +40%', cost: 'You move slower', price: 140, line: 'It’s enormous. It’s magnificent.' },
};
export const PERK_IDS = Object.keys(PERKS) as PerkId[];

export const RIVALS = [
  { name: 'Chad', club: 'Ultimate Frisbee-ish', short: 'FRISBEE-ISH', color: 0xc0392b },
  { name: 'Brittany', club: 'Competitive Yodeling', short: 'YODELING', color: 0xb8325f },
  { name: 'Dex', club: 'Extreme Chess', short: 'EXTREME CHESS', color: 0xa8322d },
].map((r) => ({ ...r, name: rivalName(r) }));
export const TAUNTS = ['Snooze you lose!', 'Ours now!', 'Too slow, buddy', 'Better luck next fair'];
export const GRIPES = ['Hey! Rude!', 'I saw them first!', 'Unbelievable'];
export const NO = ['No thanks', 'Late for class!', 'I’m in 14 clubs already', 'My mom says no'];

export const clubFor = (attempt: number) => CLUBS[Math.abs(attempt) % CLUBS.length];
