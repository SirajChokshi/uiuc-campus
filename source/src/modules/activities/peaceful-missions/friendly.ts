import { matcher } from '../peaceful-friendly/phrases.ts';
import type { StepRule, Table, Verdict } from './kinds.ts';

const keep = (mission: string, variants: string[] = []): Table => Object.fromEntries([[mission, 'friendly'], ...variants.map((v): [string, Verdict] => [`${mission}:${v}`, 'friendly'])]);
const race = ['easy', 'medium', 'hard', 'rematch', 'cut', 'corner', 'miss', 'drift'];

export const FRIENDLY: Table = {
  ...keep('errands-mail', ['chain', 'movers', 'feud', 'bag', 'signature', 'mixed', 'classic', 'grab', 'hops', 'fans', 'sprint', 'toss']),
  ...keep('errands-party', ['plain', 'double', 'swap', 'smudge']),
  ...keep('errands-rover', ['zoomies', 'shy', 'bookworm', 'showoff', 'turbo', 'reverse', 'feint', 'fetch', 'doze', 'lure', 'cutoff', 'books', 'wear-out', 'classic']),

  ...keep('street_race-0', race), ...keep('street_race-1', race), ...keep('street_race-2', race),
  ...keep('bike_race-0', race), ...keep('bike_race-1', race), ...keep('bike_race-2', race),
  ...keep('dash-0', ['run', 'ride', 'night']), ...keep('dash-1', ['run', 'ride', 'night']), ...keep('dash-2', ['run', 'ride', 'night']),

  ...keep('roadtrips-parking', ['sampler', 'valet', 'neighbours', 'showdown', 'plain', 'crooked', 'hog', 'classic', 'door', 'clutter', 'alarm']),
  ...keep('roadtrips-exam', ['rushed', 'hangry', 'queasy', 'dozy', 'giddy', 'watched', 'help', 'jam', 'honk', 'papers', 'sneak', 'classic']),
  'roadtrips-exam:chase': 'chase',
  ...keep('roadtrips-scenic', ['pair:turns', 'pair:forks', 'closing:dash', 'closing:enroute', 'closing:either', 'lost:found', 'lost:back', 'lost:swap',
    'rival:race', 'rival:series', 'major', 'interview', 'calendar', 'buffet', 'cover', 'gala', 'premiere', 'bingo',
    'tune', 'cruise', 'brisk', 'swing', 'grab', 'honk', 'classic']),
  'roadtrips-scenic:rival:copycat': 'getaway',

  ...keep('pastimes-hoops'), ...keep('pastimes-disc'), ...keep('pastimes-kicks'), ...keep('pastimes-volley', ['drive', 'tip']),
  ...keep('quadlife-drums'), ...keep('quadlife-fair', ['classic', 'rival', 'herd', 'wind', 'judges']),

  ...keep('explore-hunt', ['words', 'compass', 'near', 'between', 'across', 'size', 'classic']),
  ...keep('explore-guide'),
  ...keep('explore-compass', ['score', 'rival', 'drift', 'shadow', 'pace', 'classic']),
  ...keep('explore-treasure', ['rival', 'decoy', 'drift', 'faint', 'careful', 'bluff', 'fool', 'classic']),
  'explore-treasure:chase': 'chase',
  ...keep('explore-lantern', ['breezy', 'moonless', 'swarm', 'finals', 'curfew', 'share', 'guide', 'vigil', 'fork', 'classic']),

  ...keep('tour-0'), ...keep('tour-1'), ...keep('tour-2'), ...keep('tour-downtown-champaign'), ...keep('tour-downtown-urbana'),
  ...keep('traditions'), ...keep('collectibles'), ...keep('journal'),
  ...keep('photo-0'), ...keep('photo-1'), ...keep('photo-2'), ...keep('photo-3'), ...keep('photo-downtown-champaign'), ...keep('photo-downtown-urbana'),

  ...keep('skate-calls'), ...keep('skate-jam'),

  ...keep('veo-cross', ['fragile', 'rival', 'detour', 'relay', 'scatter', 'melt', 'classic']),
  ...keep('veo-shift', ['plain', 'promo', 'stuckbell', 'groceries', 'hotmotor', 'battery', 'twitchy', 'exhibit', 'witness', 'tracker', 'tangle', 'pump', 'notes',
    'bell', 'peak', 'twin', 'chain', 'classic']),
  ...keep('veo-rescue', ['swap', 'rush', 'rolling']),

  ...keep('indoors', ['cardio', 'strength', 'yoga', 'climb', 'checkup', 'hair', 'nails', 'massage', 'rub', 'song', 'ghost-story', 'cheer', 'directory', 'counters']),
  'indoors:boxing': 'fight', 'indoors:spar': 'fight',
  ...keep('settle-in'),
  ...keep('insidegym-hotspots'), ...keep('insidenight-darts'), ...keep('insidestudy-rush'),
  ...keep('insideunion-pip'), ...keep('insideunion-marisol'), ...keep('insideunion-gus'), ...keep('insideregulars'),

  ...keep('tag', ['intervals', 'tour', 'wander', 'weave', 'tempo', 'drill']),
};

const MINE = /^(?:errands-|street_race-|bike_race-|racing-|dash-|roadtrips-|pastimes-|quadlife-|explore-|tour-|traditions|collectibles|journal|photo-|skate-|veo-|indoors|inside|settle-in|tag)/;

export const FRIENDLY_STEPS: StepRule[] = [
  { mission: MINE, match: /\b(?:tackle|shove|bowl over|knock (?:over|down|off)|run down|run off the road|box in|spin out|ram) (?:the |that |a |your )?(?:rival|rivals|thief|thieves|runner|rider|riders|driver|drivers|racer|racers|van|car|him|her|them|reggie|sven|pip|kip|marv|dot|vic)\b|\b(?:run|knock|push|bump) (?:him|her|them|the rival|the rider|a rider|riders|the racer|a racer) (?:down|off|over)\b/i, verdict: 'harm' },
  { mission: MINE, match: /\b(?:catch|stop|nab|grab|hunt|corner|track down|run down) (?:the |that |a )?(?:\w+ )?(?:thief|thieves|robber|burglar|crook|prankster|joyrider|suspect)\b/i, verdict: 'chase' },
  { mission: MINE, match: /\b(?:lose|shake off|outrun|ditch|evade) (?:the |your |that )?(?:tail|kip|cops|police|pursuers?)\b|\b(?:lose|shake off) (?:him|her|them)\b|\bcopycat on your tail\b/i, verdict: 'getaway' },
  { mission: MINE, match: /\b(?:swipe|snatch|pinch|grab) (?:the |a |their |his |her )?(?:stolen|parked|someone[’']s|another[’']s)\b|\b(?:hotwire|pick (?:the|a) lock|break into|smash and grab)\b/i, verdict: 'theft' },
  { mission: MINE, match: /\b(?:boxing|sparring) (?:combinations|drills|class|bout|round)\b/i, verdict: 'fight' },

  { mission: /^errands-rover/, match: matcher([/\b(?:chase|chasing) (?:down )?(?:him|it|after him)\b/gi, /\b(?:the |a |average |this )chase\b|^chase$/gi]), verdict: 'friendly' },
  { mission: /^errands-mail/, match: matcher([/\b(?:chase|chasing) (?:down )?(?:me|them|him|her|wren|tomasz|imani|felix|sunita|callum|bao|rosa)\b/gi]), verdict: 'friendly' },
  { mission: /^pastimes-/, match: matcher([/\b(?:chase|chasing) (?:down )?(?:it|them)\b/gi, /\bsmash(?:es)?\b(?= (?:the ball|it|back|past|away|down the line|a spike))/gi, /\b(?:spike|set and) smash\b/gi]), verdict: 'friendly' },
  { mission: /^(?:street_race-|bike_race-|racing-|dash-)/, match: matcher([/\b(?:chase|chasing) (?:down )?(?:the )?(?:pack|field|racers?|podium|first place|p1|bus)\b/gi]), verdict: 'friendly' },
  { mission: /^explore-compass/, match: matcher([/\b(?:chase|chasing) (?:down )?(?:sven|points)\b/gi, /\bpunch (?:first|before)\b/gi, /\bshake (?:the )?copycat\b/gi]), verdict: 'friendly' },
  { mission: /^(?:tag|delivery-)/, match: matcher([/\b(?:chase|chasing) (?:down )?(?:your |the )?(?:customer|jogger)\b/gi, /\b(?:\d+ s|tag) chase\b/gi]), verdict: 'friendly' },
  { mission: MINE, match: matcher(), verdict: 'friendly' },
  { mission: /^delivery-/, match: matcher(), verdict: 'friendly' },
];
