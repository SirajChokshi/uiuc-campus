import { about } from '../play-story/people.ts';
import type { StepRule, Table, Verdict } from './kinds.ts';

export const STORY: Table = {
  'story-1': 'friendly', 'story-2': 'friendly', 'story-3': 'friendly', 'story-4': 'friendly', 'story-5': 'friendly',
  'story-*': 'friendly', 'intro*': 'friendly',
};

export interface StoryStep { text: string; verdict: Verdict; friendly?: string }
const ok = (...texts: string[]): StoryStep[] => texts.map((text) => ({ text, verdict: 'friendly' }));
const rough = (text: string, verdict: Verdict, friendly?: string): StoryStep => ({ text, verdict, friendly });

export const STORY_CHAPTERS: Record<string, StoryStep[]> = {
  'story-1': [
    ...ok('See what Junie wants', 'Get recruited by Junie', 'Catch the runaway flyers', 'Hop into Gerald (F)', 'Grab Arlo at *',
      'Beat Chip to your table'),
    rough('Save the table', 'fight', 'Set up the club’s table'),
    rough('Knock over Chip’s cardboard guards', 'fight', 'Set out the club’s welcome signs'),
    rough('Take back the club’s table', 'raid', 'Hang the club’s banner'),
    ...ok('Celebrate with the club'),
  ],
  'story-2': ok('Clock in with Arlo', 'Get your orders from Arlo', 'Follow Arlo to the stash', 'Find Sir Acorn’s missing bits', 'Return Ines’s guitar',
    'Break the tie on the budget', 'Load up Gerald and get in', about('Kofi', 'Get Kofi {his} umbrella. Again.'), 'Get Sir Acorn to Bea in one piece', 'Rush Sir Acorn to Bea', 'Save Sir Acorn'),
  'story-3': [
    ...ok('Rendezvous with Bea', 'Join Bea’s brunch scheme'),
    rough('Take Gerald undercover', 'chase', 'Get in Gerald with Bea'),
    rough('Tail Chip. Casually.', 'chase', about('Chip', 'Follow Chip on {his} tour')),
    rough('Tail Chip*', 'chase', about('Chip', 'Follow Chip on {his} tour')),
    ...ok('Go schmooze with Chip', 'Schmooze with Chip', 'Round up Chip’s business cards', about('Chip', 'Rush Chip {his} cards'), 'Rush to Chip at *',
      'Learn Chip’s big secret', 'Toss muffins to Chip’s members', 'Celebrate brunch'),
  ],
  'story-4': [
    ...ok('Wake Sal', 'Grill a groggy Sal', 'Get Sal caffeinated', 'Caffeinate Sal at *', 'Choose how to get Sal going', 'Head to *', 'Meet the * runner',
      'Rush the coffee to Sal', 'Catch Sal’s order', 'Pick Sal’s order off the grass', 'Go back to the tuba', 'Wake Sal with the tuba',
      'Lure Sal on a jog past *', 'Find Sal’s lucky lanyard', 'Meet Sal by Gerald', 'Wait for Sal’s brain to boot', 'Get in Gerald with Sal'),
    rough('Grab the boxes flying off Mo’s pickup', 'chase', 'Follow Mo and save the club’s boxes'),
    ...ok('Catch the last box from Mo', 'Hear Mo out',
      'Rush the boxes to Junie', 'Deliver the boxes'),
  ],
  'story-5': [
    ...ok('Rally with Junie', 'Get ready for *', 'Get in Gerald with Junie', 'Rush to Arlo and Sal', 'Choose who to pick up', 'Pick up the last of the crew',
      'Pick up Arlo at *', 'Pick up Bea at *', 'Pick up Sal at *', 'Get Arlo at *', 'Get Bea at *', 'Get Sal at *', 'Help the crew out',
      'Back to Gerald (F)', 'Back to Gerald with * (F)', 'Arlo is getting in', 'Bea is getting in', 'Sal is getting in',
      'Spend exactly $28 at the yard sale', 'Fetch Sir Acorn', 'Choose how to carry Sir Acorn', 'Rush Sir Acorn to Arlo', 'Carry Sir Acorn the long way'),
    ...ok('Chase Arlo’s runaway ledger', 'Catch Arlo’s runaway ledger', 'Save the loose receipts'),
    rough('Race Chip’s members to the flyers', 'raid', 'Save Bea’s flyers with Chip’s members'),
    ...ok('Get Bea off the stage', 'Lure Bea’s fans away with muffins', 'Hit your marks in Bea’s scene', 'Play Bea’s overture on the horn',
      'Wake Sal: tuba or coffee?', 'Toot Sal awake with the tuba', about('Sal', 'Bring Sal {his} coffee'), 'Catch Sal’s runaway suitcase', 'Find Sal’s keys in the boxes',
      'Floor it to *', 'Floor it and open the Returns Sale', 'Floor it and make your premiere', 'Floor it and reach Sal’s lounge',
      'Rush to your table with the crew', 'Hurry to open the Returns Sale', 'Make your entrance at Opening Night', 'Hustle over to Sal’s lounge', 'Open for *'),
  ],
  shared: [
    rough('Find a car to drive (F)', 'theft', 'Wait for Gerald'),
    ...ok('Get back in * (F)', 'Get out and switch to * (F)'),
  ],
};

const esc = (s: string) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.+').replace('\\(F\\)', '\\([^)]+\\)');
const whole = (s: string) => new RegExp(`^${esc(s)}$`, 'i');
const all = Object.values(STORY_CHAPTERS).flat();
const STORY_ID = /^story/;

const NEVER: StepRule[] = [
  { match: /\b(punch|shove|kick|tackle|brawl|knock (over|down|out)|evict|charge through|barge)\b/i, verdict: 'fight' },
  { match: /\b(liberate|swipe|snatch|nab|rob|borrow (a|any) car|find a car|finders keepers)\b/i, verdict: 'theft' },
  { match: /\b(tail|tailing|stalk|undercover|head (him|her|them|mo) off|cut (him|her|them|mo) off|run (it|him|her|them|that \w+) down)\b/i, verdict: 'chase' },
  { match: /\b(gauntlet|take back)\b/i, verdict: 'raid' },
  { match: /\b(flatten|bowl (it |them |him )?over|squash|demoli\w*|mayhem|drive through|rip|pop cardboard|run (them|it) over|crash into)\b/i, verdict: 'harm' },
].map((r) => ({ ...(r as StepRule), mission: STORY_ID }));

export const STORY_STEPS: StepRule[] = [
  ...all.filter((s) => s.friendly).map((s): StepRule => ({ match: whole(s.friendly!), verdict: 'friendly', mission: STORY_ID })),
  ...all.map((s): StepRule => ({ match: whole(s.text), verdict: s.verdict, mission: STORY_ID })),
  { match: /^Race Casey toward /i, verdict: 'friendly', mission: /^intro/ },
  ...NEVER,
];

export function friendlyStep(text: string): string {
  return all.find((s) => s.friendly && whole(s.text).test(text))?.friendly ?? text;
}

export const STORY_PARTS: Table = {
  'cue:grab': 'friendly', 'cue:honk': 'friendly', 'cue:easy': 'friendly', 'cue:smash': 'harm',
  'trail:grab': 'friendly', 'trail:smash': 'harm',
  'mayhem:stack': 'harm', 'mayhem:stunts': 'harm', 'mayhem:flit': 'friendly',
  'drive:race-chip': 'friendly', 'drive:convoy': 'friendly', 'drive:fragile': 'friendly', 'drive:adopt-car': 'theft', 'drive:music-chase': 'chase',
  'claim:knock': 'fight', 'claim:barge': 'fight', 'claim:rip': 'raid',
  'wake:coffee': 'friendly', 'wake:burrito': 'friendly', 'wake:tuba': 'friendly', 'wake:jog': 'friendly', 'wake:lanyard': 'friendly',
  'wake:prize': 'friendly', 'wake:cutoff': 'chase', 'wake:roller': 'friendly',
  'wake:roof': 'friendly', 'wake:rally': 'friendly', 'wake:jam': 'friendly', 'wake:crew': 'harm',
  'wake:errand': 'friendly', 'wake:gamble': 'raid',
  'wake:stray': 'friendly', 'wake:cake': 'friendly', 'wake:mascot': 'friendly', 'wake:muffins': 'theft',
  'finale:spend-28': 'friendly', 'finale:wet-glue': 'friendly', 'finale:ledger': 'friendly',
  'finale:bea-flyers': 'friendly', 'finale:flyer-raiders': 'raid', 'finale:bea-monologue': 'friendly', 'finale:bea-overture': 'friendly',
  'finale:snooze': 'friendly', 'finale:roller': 'friendly', 'finale:keys': 'friendly', 'finale:bold': 'friendly', 'finale:safe': 'friendly',
  'story:handover': 'friendly', 'story:help': 'friendly', 'story:sendoff': 'friendly', 'story:morning': 'friendly', 'story:meal': 'friendly',
  'story:firstday': 'friendly', 'story:firstday-race': 'friendly', 'story:winddown': 'friendly', 'story:tour': 'friendly',
};
