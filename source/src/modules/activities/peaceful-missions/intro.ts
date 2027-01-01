import type { StepRule, Table, Verdict } from './kinds.ts';
import { OPENING_LIST } from '../free-roam/allow.ts';
import { PIP_STEPS } from '../play-remix/orient/pip-allow.ts';

export const INTRO: Table = {
  intro: 'friendly',
  'settle-in': 'friendly',
  'explore-compass': 'friendly',
  'explore-guide': 'friendly',
  'tour-0': 'friendly', 'tour-1': 'friendly', 'tour-2': 'friendly',
  traditions: 'friendly',
  'roadtrips-scenic': 'friendly',
};

export interface Listed extends StepRule { id: string; what: string; verdict: Verdict }

const INTRO_ID = /^intro$/, ORIENT_ID = /^explore-compass$/, GUIDE_ID = /^explore-guide$/, TOUR_ID = /^(tour-[0-2]|traditions)$/, SCENIC_ID = /^roadtrips-scenic$/;
const ALL = /^(intro|settle-in|explore-compass|explore-guide|tour-[0-2]|traditions|roadtrips-scenic)$/;

const keep = (mission: RegExp, id: string, what: string, match: RegExp): Listed => ({ id, what, match, mission, verdict: 'friendly' });

export const INTRO_LESSONS: Listed[] = [
  keep(INTRO_ID, 'meet', 'Meet Casey and learn to walk', /^Meet Casey\b/),
  keep(INTRO_ID, 'hello', 'Talk with Casey', /^Next$/),
  keep(INTRO_ID, 'keepsake', 'Pick up a keepsake and learn to run', /^Grab the keepsake\b/),
  keep(INTRO_ID, 'drink', 'Drink the energy drink Casey gives you', /^Chug energy drink and race$/),
  keep(INTRO_ID, 'race', 'Race Casey on foot', /^Race Casey\b/),
  keep(INTRO_ID, 'treat', 'Buy a treat with welcome money', /^Get a treat at /),
  keep(INTRO_ID, 'sight', 'Visit a landmark when no shop is near', /^Take a look at /),
  keep(INTRO_ID, 'map', 'Open the map', /^Open the map\b/),
  keep(INTRO_ID, 'lent-ride', 'Take the bike or car Casey lends you', /^(Get in Casey[’']s car|Hop on Casey[’']s bike)\b/),
  keep(INTRO_ID, 'get-down', 'Climb down from another ride first', /^(Hop off your (bike|scooter)|Get out of the car) \(F\) and (get a treat at |get in Casey[’']s car|hop on Casey[’']s bike|get back (in the car|on the bike))/),
  keep(INTRO_ID, 'gates', 'Ride through the gates and collect tokens', /^(Drive|Ride) through the (gates|checkpoints)\b/),
  keep(INTRO_ID, 'remount', 'Get back on Casey’s ride', /^Get back (in the car|on the bike)\b/),
  keep(INTRO_ID, 'finish', 'Cross the finish line and meet Theo', /^Cross the finish line\b/),
  keep(/^settle-in$/, 'settle', 'Settle in at home after the intro', /^(settle-in|Head home to .+|Make yourself at home)$/),
];

export const ORIENT_LIST: Listed[] = [
  keep(ORIENT_ID, 'orient-sample', 'Orienteering listing', /^Explore$/),
  keep(ORIENT_ID, 'orient-rival', 'Race Sven for flags at each fork', /^Outscore Sven at each fork$/),
  keep(ORIENT_ID, 'orient-score', 'Collect points and return to Mikko', /^(Collect points and get back to Mikko|Overtime! Get back to Mikko)$/),
  keep(ORIENT_ID, 'orient-pace', 'Beat Mikko’s pace', /^(Navigate to the next control|Find the last control)$/),
  keep(ORIENT_ID, 'orient-drift', 'Find flags with a drifting compass', /^Find the flags with a drifting compass$/),
  keep(ORIENT_ID, 'orient-shadow', 'Outwit Pip, the copycat, on foot', /^(Punch|Stamp) flags without Pip copying you$/),
  keep(ORIENT_ID, 'orient-stamp', 'Stamp a control or flag', /^(Punch|Stamp) (control \w+|(the )?\d+-point flag|flags?\b|the flag)/i),
  ...PIP_STEPS,
];

export const TOUR_LIST: Listed[] = [
  keep(TOUR_ID, 'tour-visit', 'Visit a landmark or custom', /^Visit /),
  keep(TOUR_ID, 'tour-custom', 'Take part in a campus custom', /^.+: (Rub .+ for luck|Request a song \(.+\)|Listen to a ghost story|Answer the cheer: .+!)$/),
  keep(GUIDE_ID, 'guide-sample', 'Guest tour listing', /^Explore$/),
  keep(GUIDE_ID, 'guide-meet', 'Meet your tour group', /^Meet your tour group$/),
  keep(GUIDE_ID, 'guide-lead', 'Lead the group to the next stop', /^Lead your group to /),
  keep(GUIDE_ID, 'guide-stray', 'Call a wandering visitor back', /^Call .+ back to the group$/),
  keep(SCENIC_ID, 'scenic-pickup', 'Pick up your guests in the lent car', /^Pick up /),
  keep(SCENIC_ID, 'scenic-sights', 'Photograph the sights', /^Snap (any )?\d+ sights\b/),
];

export const ROUGH_LESSONS: Listed[] = [
  { id: 'rough-fight', what: 'Fighting', match: /\b(fight|fighting|fights|brawl\w*|spar|sparring|punch\w*|shov(e|es|ing)|tackl(e|ing)|kick (him|her|them)|uppercut|counterattack|knock (him|her|them|out)|beat (him|her|them) up|scuffle|bully|bullies|break free|wrestl\w*)\b/i, mission: ALL, verdict: 'fight' },
  { id: 'rough-theft', what: 'Theft', match: /\b(steal\w*|stole|stolen|thief|thieves|carjack\w*|hotwir\w*|break(ing)? into|breaking in|pick (the )?lock|pull (the )?(driver|rider) (out|off)|shoplift\w*|snatch\w*|rob|robbing|heist|loot|joyrid\w*|swipe (a|the|his|her|their) (car|bike)|find a (car|bike) to|take any (car|bike)|any (car|bike) will do|borrow someone)\b/i, mission: ALL, verdict: 'theft' },
  { id: 'rough-chase', what: 'Chases', match: /\b(chase|chasing|pursu\w*|takedown|take (him|her|them) down|tail (chip|him|her|them|the)|stakeout|suspect|spin (him|her|them) out|roadblock|wanted level|arrest\w*)\b/i, mission: ALL, verdict: 'chase' },
  { id: 'rough-getaway', what: 'Getaways', match: /\b(getaway|lose the (police|cops)|shake (off|him off|them off)|escape the|outrun the (police|cops)|lose (kip|him|her|them)|line of sight|busted|police (are|alerted|have)|calling the police|get out of sight|get away)\b/i, mission: ALL, verdict: 'getaway' },
  { id: 'rough-raid', what: 'Raids', match: /\b(raid\w*|ambush\w*|assault\w*)\b/i, mission: ALL, verdict: 'raid' },
  { id: 'rough-harm', what: 'Harm', match: /\b(ram|ramming|smash\w*|wreck\w*|run (over|down)|run (him|her|them) over|sabotag\w*|vandal\w*|hit (a|the) (pedestrian|people)|bowl (him|her|them|over)|hurt (him|her|them|someone)|mayhem|rampage|kill)\b/i, mission: ALL, verdict: 'harm' },
];

export const HARMLESS = /\b(fight songs?|snowball fights?|punch cards?|punch bowl|(fruit|tea|tropical|berry|hawaiian|inn) punch|punch! bar|upper bout|chase (bank|hall)|chase (down )?(the )?(runaway )?(flyers|papers|balloons|leaves|bubbles|rover|kite|time|record|ghost|leader|lead)|(smash|wreck) (the )?(record|time)|punch it|get away from it all)\b/gi;

export const INTRO_STEPS: StepRule[] = [...INTRO_LESSONS, ...OPENING_LIST, ...ORIENT_LIST, ...TOUR_LIST, ...ROUGH_LESSONS];

export const VARIANTS: Record<string, { what: string; verdict: Verdict }> = {
  'orient:rival': { what: 'Race Sven at each fork', verdict: 'friendly' },
  'orient:score': { what: 'Points scramble', verdict: 'friendly' },
  'orient:pace': { what: 'Beat Mikko’s pace', verdict: 'friendly' },
  'orient:drift': { what: 'Wobbly compass', verdict: 'friendly' },
  'orient:shadow': { what: 'Outwit Pip on foot', verdict: 'friendly' },
  'scenic:pair:turns': { what: 'Two guests take turns', verdict: 'friendly' },
  'scenic:pair:forks': { what: 'Choose between two guests’ picks', verdict: 'friendly' },
  'scenic:closing:dash': { what: 'Reach a sight before it closes', verdict: 'friendly' },
  'scenic:closing:enroute': { what: 'Stop on the way to a closing sight', verdict: 'friendly' },
  'scenic:closing:either': { what: 'Pick one of two closing sights', verdict: 'friendly' },
  'scenic:lost:found': { what: 'Collect a lost thing from a shop', verdict: 'friendly' },
  'scenic:lost:back': { what: 'Go back for a lost thing', verdict: 'friendly' },
  'scenic:lost:swap': { what: 'Go back for a lost thing or buy another', verdict: 'friendly' },
  'scenic:rival:race': { what: 'Race Marv to a sight', verdict: 'friendly' },
  'scenic:rival:series': { what: 'Best of three against Dot', verdict: 'friendly' },
  'scenic:rival:copycat': { what: 'Shake off Kip’s pursuing van', verdict: 'getaway' },
  'scenic:purpose:major': { what: 'Pick a major', verdict: 'friendly' },
  'scenic:purpose:interview': { what: 'Beat the interview', verdict: 'friendly' },
  'scenic:purpose:calendar': { what: 'Walt’s calendar', verdict: 'friendly' },
  'scenic:purpose:buffet': { what: 'Save room for dessert', verdict: 'friendly' },
  'scenic:purpose:cover': { what: 'The cover story', verdict: 'friendly' },
  'scenic:purpose:gala': { what: 'Rosalind’s gala', verdict: 'friendly' },
  'scenic:purpose:premiere': { what: 'Beat the premiere', verdict: 'friendly' },
  'scenic:purpose:bingo': { what: 'Campus bingo', verdict: 'friendly' },
};
