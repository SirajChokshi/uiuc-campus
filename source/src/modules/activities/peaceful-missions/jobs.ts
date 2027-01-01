import type { StepRule, Table, Verdict } from './kinds.ts';

const each = (key: string, verdict: Verdict, variants: string[]): Table =>
  Object.fromEntries([[key, verdict], ...variants.map((v) => [`${key}:${v}`, verdict])]);

export const JOBS: Table = {
  'jobs-pursuit': 'chase', 'jobs-pursuit*': 'chase', 'jobs-patrol*': 'chase', 'jobs-chase*': 'chase', 'jobs-stakeout*': 'chase', 'jobs-sting*': 'chase',
  'jobs-fire-arson*': 'chase', 'jobs-medic-arson*': 'chase', 'jobs-parade-raid*': 'raid', 'jobs-parade-ambush*': 'raid', 'jobs-moving-heist*': 'theft',
  'jobs-getaway*': 'getaway', 'jobs-raid*': 'raid', 'jobs-ambush*': 'raid', 'jobs-repo*': 'theft', 'jobs-theft*': 'theft', 'jobs-heist*': 'theft',
  'patrol': 'chase', 'patrol-*': 'chase', 'pursuit': 'chase', 'pursuit-*': 'chase', 'repo': 'theft', 'repo-*': 'theft',
  ...each('jobs-pursuit:speeder', 'chase', ['straight', 'twisty', 'direct']),
  ...each('jobs-pursuit:dodger', 'chase', ['straight', 'twisty', 'direct']),
  'jobs-pursuit:getaway': 'getaway',
  ...each('jobs-pursuit:split', 'chase', ['loot', 'lookout']),
  ...each('jobs-pursuit:stakeout', 'chase', ['watch', 'tail']),
  'jobs-pursuit:stakeout:scuffle': 'fight',
  'jobs-pursuit:sting': 'raid',
  ...each('jobs-pursuit:finale', 'chase', ['tail', 'showboat', 'juke', 'pages']),
  'jobs-pursuit:finale:ambush': 'raid',
  'jobs-pursuit:car': 'chase', 'jobs-pursuit:foot': 'chase', 'jobs-pursuit:standoff': 'chase', 'jobs-pursuit:breakout': 'chase',
  'jobs-pursuit:takedown': 'harm', 'jobs-pursuit:backup': 'chase', 'jobs-pursuit:backup:roadblock': 'chase', 'jobs-pursuit:backup:cruiser': 'chase',
  'jobs-pursuit:classic': 'chase',

  'jobs-medic': 'friendly', 'jobs-care': 'friendly', 'jobs-fire': 'friendly', 'jobs-moving': 'friendly', 'jobs-delivery': 'friendly',
  'jobs-parade': 'friendly',
  ...each('jobs-fire:twist', 'friendly', ['rescue', 'fireworks', 'surge']),
  'jobs-medic:wander:bolt': 'chase', 'jobs-medic:classic-shift': 'friendly', 'jobs-moving:classic-shift': 'friendly', 'jobs-parade:classic': 'friendly',
  'jobs-medic:classic': 'friendly', 'jobs-medic:classic:owngoal': 'friendly', 'jobs-medic:classic:cram': 'friendly', 'jobs-medic:classic:worm': 'friendly', 'jobs-medic:classic:futon': 'friendly', 'jobs-medic:classic:funrun': 'friendly', 'jobs-medic:classic:frisbee': 'friendly', 'jobs-medic:classic:books': 'friendly', 'jobs-medic:classic:brainfreeze': 'friendly', 'jobs-medic:classic:encore': 'friendly',
  'jobs-medic:wander': 'friendly', 'jobs-medic:wander:jogger': 'friendly', 'jobs-medic:wander:crammer': 'friendly', 'jobs-medic:wander:tourist': 'friendly', 'jobs-medic:wander:mascot': 'friendly', 'jobs-medic:wander:spicy': 'friendly',
  'jobs-medic:fetch': 'friendly', 'jobs-medic:fetch:cramp': 'friendly', 'jobs-medic:fetch:sunbather': 'friendly', 'jobs-medic:fetch:trip': 'friendly', 'jobs-medic:fetch:hammock': 'friendly', 'jobs-medic:fetch:picnic': 'friendly',
  'jobs-medic:pileup': 'friendly', 'jobs-medic:pileup:skaters': 'friendly', 'jobs-medic:pileup:ultimate': 'friendly', 'jobs-medic:pileup:tugofwar': 'friendly', 'jobs-medic:pileup:pancakes': 'friendly', 'jobs-medic:pileup:conga': 'friendly',
  'jobs-medic:finale': 'friendly', 'jobs-medic:finale:finishline': 'friendly', 'jobs-medic:finale:movein': 'friendly', 'jobs-medic:finale:finals': 'friendly', 'jobs-medic:finale:tailgate': 'friendly',
  'jobs-medic:fussy': 'friendly', 'jobs-medic:fussy:corndog': 'friendly', 'jobs-medic:fussy:carsick': 'friendly', 'jobs-medic:fussy:diva': 'friendly', 'jobs-medic:fussy:dizzy': 'friendly',
  'jobs-medic:supply': 'friendly', 'jobs-medic:supply:ice': 'friendly', 'jobs-medic:supply:bandages': 'friendly', 'jobs-medic:supply:juice': 'friendly',

  'jobs-fire:building': 'friendly', 'jobs-fire:building:kitchen': 'friendly', 'jobs-fire:building:dorm': 'friendly', 'jobs-fire:building:roof': 'friendly', 'jobs-fire:building:nextdoor': 'friendly', 'jobs-fire:building:lab': 'friendly',
  'jobs-fire:car': 'friendly', 'jobs-fire:car:engine': 'friendly', 'jobs-fire:car:row': 'friendly', 'jobs-fire:car:foodtruck': 'friendly', 'jobs-fire:car:cargo': 'friendly',
  'jobs-fire:dumpster': 'friendly', 'jobs-fire:dumpster:alley': 'friendly', 'jobs-fire:dumpster:grease': 'friendly', 'jobs-fire:dumpster:gas': 'friendly',
  'jobs-fire:tailgate': 'friendly', 'jobs-fire:tailgate:grill': 'friendly', 'jobs-fire:tailgate:spread': 'friendly', 'jobs-fire:tailgate:feast': 'friendly',
  'jobs-fire:rescue': 'friendly', 'jobs-fire:rescue:door': 'friendly', 'jobs-fire:rescue:cook': 'friendly', 'jobs-fire:rescue:driver': 'friendly', 'jobs-fire:rescue:roof': 'friendly', 'jobs-fire:rescue:pair': 'friendly',
  'jobs-fire:triage': 'friendly', 'jobs-fire:triage:lot': 'friendly', 'jobs-fire:triage:row': 'friendly', 'jobs-fire:triage:jump': 'friendly',
  'jobs-fire:finale': 'friendly', 'jobs-fire:finale:finals': 'friendly', 'jobs-fire:finale:dorm': 'friendly', 'jobs-fire:finale:rush': 'friendly', 'jobs-fire:finale:gameday': 'friendly',

  'jobs-moving:classic': 'friendly', 'jobs-moving:classic:plain': 'friendly',
  'jobs-moving:loads-pick': 'friendly', 'jobs-moving:loads-pick:party': 'friendly', 'jobs-moving:loads-pick:moveout': 'friendly', 'jobs-moving:loads-pick:squeeze': 'friendly',
  'jobs-moving:loads-clash': 'friendly', 'jobs-moving:loads-clash:melt': 'friendly', 'jobs-moving:loads-clash:soak': 'friendly', 'jobs-moving:loads-clash:breeze': 'friendly',
  'jobs-moving:loads-deadline': 'friendly', 'jobs-moving:loads-deadline:fork': 'friendly', 'jobs-moving:loads-deadline:errand': 'friendly',
  'jobs-moving:routes-oversize': 'friendly', 'jobs-moving:routes-oversize:wide': 'friendly', 'jobs-moving:routes-oversize:tall': 'friendly', 'jobs-moving:routes-oversize:parade': 'friendly',
  'jobs-moving:routes-bumps': 'friendly', 'jobs-moving:routes-bumps:fragile': 'friendly', 'jobs-moving:routes-bumps:rush': 'friendly', 'jobs-moving:routes-bumps:deadline': 'friendly',
  'jobs-moving:routes-bounce': 'friendly', 'jobs-moving:routes-bounce:acorns': 'friendly', 'jobs-moving:routes-bounce:balloons': 'friendly', 'jobs-moving:routes-bounce:luggage': 'friendly',
  'jobs-moving:twists-whim': 'friendly', 'jobs-moving:twists-whim:upgrade': 'friendly', 'jobs-moving:twists-whim:closing': 'friendly', 'jobs-moving:twists-whim:moved': 'friendly',
  'jobs-moving:twists-bid': 'friendly', 'jobs-moving:twists-bid:auction': 'friendly', 'jobs-moving:twists-bid:fussy': 'friendly', 'jobs-moving:twists-bid:comeback': 'friendly',
  'jobs-moving:twists-finale': 'friendly', 'jobs-moving:twists-finale:party': 'friendly', 'jobs-moving:twists-finale:concert': 'friendly', 'jobs-moving:twists-finale:tailgate': 'friendly', 'jobs-moving:twists-finale:expo': 'friendly',

  ...each('jobs-parade:crowd-ask', 'friendly', ['cheer', 'chant', 'swing', 'honk']),
  ...each('jobs-parade:block', 'friendly', ['van', 'moving', 'crew']),
  ...each('jobs-parade:works', 'friendly', ['barricades', 'barrels', 'cones']),
  ...each('jobs-parade:spill', 'friendly', ['books', 'bake', 'gear']),
  ...each('jobs-parade:crowd', 'friendly', ['photo', 'tour', 'dance']),
  ...each('jobs-parade:errand', 'friendly', ['confetti', 'snacks', 'drummer']),
  ...each('jobs-parade:stray', 'friendly', ['snack', 'lost']),
  'jobs-parade:stray:showoff': 'chase',
  ...each('jobs-parade:late', 'friendly', ['overslept', 'tuneup', 'photos']),
  'jobs-parade:hazard': 'friendly', 'jobs-parade:hazard:cart': 'friendly',
  'jobs-parade:hazard:kazoo': 'harm', 'jobs-parade:hazard:foam': 'harm', 'jobs-parade:hazard:detour': 'harm', 'jobs-parade:hazard:balloons': 'raid',
  ...each('jobs-parade:raid', 'raid', ['scooters', 'balloons', 'prank', 'pincer']),
  'jobs-parade:raid:heist': 'theft',
  ...each('jobs-parade:rival', 'raid', ['cutin', 'race', 'blockade', 'steal']),
  ...each('jobs-parade:prank', 'theft', ['banner', 'trophy', 'decoy']),
  ...each('jobs-parade:lure', 'raid', ['concert', 'piper', 'freebies']),
  ...each('jobs-parade:ambush', 'raid', ['pincer', 'detour', 'splash']),
  ...each('jobs-parade:fork', 'friendly', ['party', 'tour', 'snacks', 'rally', 'showoff']),
  'jobs-parade:fork:dare': 'raid',
  ...each('jobs-parade:finale', 'friendly', ['volley', 'lap']),
  'jobs-parade:finale:stand': 'raid',
  ...each('jobs-parade:showdown', 'raid', ['duel', 'sprint', 'siege']),
  'jobs-parade:raider': 'raid', 'jobs-parade:rival-float': 'raid', 'jobs-parade:cannon': 'raid', 'jobs-parade:float-damage': 'harm',
  'jobs-parade:smash-through': 'harm', 'jobs-parade:scare-crowd': 'harm',

  'garage-pickup': 'friendly', 'garage-pickup-heist*': 'theft', 'garage-pickup-chase*': 'chase', 'garage-pickup-joyride*': 'chase',
  'garage-pickup:plain': 'friendly', 'garage-pickup:ram-out': 'harm', 'garage-pickup:encore': 'friendly',
  ...each('garage-pickup:chase', 'chase', ['joyride', 'showoff']),
  'garage-pickup:chase:getaway': 'getaway',
  ...each('garage-pickup:rush', 'friendly', ['favor', 'papers', 'race']),
  ...each('garage-pickup:lost', 'friendly', ['forgot', 'trail', 'fob']),
  ...each('garage-pickup:boxed', 'friendly', ['tailgate', 'movein', 'shoot']),
  ...each('garage-pickup:tagalong', 'friendly', ['errands', 'showoff', 'queasy']),
  ...each('garage-pickup:gentle', 'friendly', ['fragile', 'overheat', 'jalopy']),
  'garage-repo*': 'theft', 'garage-chop*': 'theft', 'garage-chase*': 'chase', 'garage-getaway*': 'getaway',

  'garage-showoff': 'friendly', 'garage-showoff:plain': 'friendly',
  ...each('garage-showoff:brief', 'friendly', ['film', 'stream', 'reunion', 'tailgate', 'expo', 'dorm']),
  ...each('garage-showoff:act', 'friendly', ['pass', 'drift', 'salute', 'slalom', 'duel', 'race', 'tail']),
  ...each('garage-shop', 'friendly', ['buy', 'sell', 'repair', 'respray', 'upgrade', 'deliver', 'club', 'stunts']),
  ...each('garage-shop:upgrade', 'friendly', ['engine', 'handling', 'nitro', 'armor', 'dashcam']),
  ...each('garage-shop:stunts', 'friendly', ['drift', 'oncoming', 'air', 'nearMiss']),
};

export const KEPT_JOBS = ['jobs-medic', 'jobs-care', 'jobs-fire', 'jobs-moving', 'jobs-delivery', 'jobs-parade', 'garage-pickup', 'garage-showoff', 'garage-shop'];

const PARADE = /^jobs-parade/, PICKUP = /^garage-pickup/, RESCUE = /^jobs-(medic|care|fire|moving)/;
const KEPT = /^(jobs-(medic|care|fire|moving|parade|delivery)|garage-(pickup|showoff))/;
const ROUGH = '(?:police chase|lose the|shake the|steal|stealing|thief|thieves|stolen|carjack|heist|loot|joyrid\\w*|repo|pursue|pursuit|takedown|stakeout|suspect|roadblock|getaway|raid|raiders|ambush\\w*|prank\\w*|kazoos?|ringleader|arrest|bounty|robbery|robber|hijack\\w*|kidnap\\w*|vandal\\w*|ram|ramming|smash|sabotage|fight|fighting|brawl|spar|sparring|scuffle|chasing|chase(?! bank)|punch(?!! bar))';
const CLEAN = `(?!.*\\b${ROUGH}\\b)`;

export const JOB_STEPS: StepRule[] = [
  { mission: PARADE, match: /\b(raid\w*|ambush\w*|prank\w*|kazoos?|blockade|pincer|water balloons|drive off|fend off|hold off|defend|fake detour|foam slick|balloon wall|snack bribe|against the rivals|rival’s solos|stop the van|protect our crowd|guard the floats)\b/i, verdict: 'raid' },
  { mission: PARADE, match: /\b(thief|thieves|steal|stolen|topper|which van has)\b/i, verdict: 'theft' },
  { mission: PARADE, match: /\b(ringleader|chase off|cut them off)\b/i, verdict: 'chase' },
  { mission: PARADE, match: /\b(smash|plough|plow) through\b/i, verdict: 'harm' },
  { mission: PICKUP, match: /\b(sneak up|joyrid\w*|borrower|talk (him|her|them) down|spin (him|her|them) out)\b|^stop (?!(at|by|for|to|there|here|near)\b)/i, verdict: 'chase' },
  { mission: RESCUE, match: /\barson\w*/i, verdict: 'chase' },
  { mission: RESCUE, match: /\bfight(ing)? (the )?(big )?(blaze|flames|fire|inferno)\b/i, verdict: 'friendly' },
  { mission: RESCUE, match: /\b(chase|chasing) (down )?(the )?(it|them|strays|acorns|luggage|sheet music|what bounces|wandering|jogger)\b/i, verdict: 'friendly' },
  { mission: /^garage-showoff/, match: /\b(no ramming|steal the show)\b/i, verdict: 'friendly' },
  { mission: KEPT, match: /\b(arrest|bounty|robbery|robbers?|hijack\w*|kidnap\w*|vandal\w*|arson\w*|ringleader|pranksters?)\b/i, verdict: 'chase' },
  { mission: KEPT, match: /\b(lose|shake|evade|outrun|ditch) the (police|cops)\b/i, verdict: 'getaway' },
  { mission: KEPT, match: new RegExp(`^${CLEAN}.*\\b(chase bank|punch! bar|upper bout)\\b`, 'i'), verdict: 'friendly' },
];
