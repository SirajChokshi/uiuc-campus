
const CHASED = 'rover|book rover|robot|biscuit|record|records|time|times|clock|ghost|pace|leader|lead|leaders|gold|medal|score|high score|combo|best|personal best|'
  + 'tip|tips|bonus|bonuses|prize|flag|flags|flyer|flyers|paper|papers|note|notes|leaf|leaves|balloon|balloons|bubble|bubbles|kite|kites|disc|frisbee|frisbees|'
  + 'fireflies|firefly|embers|sunset|sunrise|light|rainbow|lost things|lost items|oranges|books|cue cards|hat|scarf|umbrella|wind|ball|signal|customer|customers|recipient|recipients|jogger|joggers|tag|run|lap|rivals?|pack';
const DET = '(?:(?:the|a|an|your|our|his|her|their|that|those|some|my|more|another|runaway|loose|lost|stray|new|next|old|faster|cleaner|scattered|spilled|moving|\\$[\\d.]+|[\\w.]+[’\']s)\\s+){0,4}';

const PHRASES: RegExp[] = [
  new RegExp(`\\b(?:chase|chasing|pursue|pursuit of)\\s+(?:down\\s+)?${DET}(?:${CHASED})\\b`, 'gi'),
  /\b(?:scavenger|treasure|ghost|record|rover|paper|tag|friendly) chase\b/gi,
  /\b(?:smash|wreck|knock out) (?:the |a |your |that |this |his |her )?(?:personal )?(?:record|time|best|score|high score|lap|combo)s?\b/gi,
  /\bsmash (?:that|the) like button\b/gi,
  /\bpunch (?:the |a |every |each |all |more |another |that |your |some |next )*(?:[\w$-]+-point |rich |safe |next |fake |real |orange |bonus )?(?:flags?|controls?|cards?|tickets?|checkpoints?|decoys?|posts?)\b/gi,
  /\b(?:clean|fruit) punch\b|\bpunch log\b|\bbefore you punch\b|\bwhen you punch\b/gi,
  /\bfight songs?\b|\bshake off (?:a |the )?(?:copycat|copycats|pip|nerves|jitters)\b|\bshake (?:pip|the copycat) off\b/gi,
  /\b(?:i|we|you) suspect\b/gi,
  /\b(?:steal|stealing) (?:a |the )?(?:show|scene|spotlight|lead|glance|look|base|second|third|win)\b/gi,
  /\b(?:treasure|pirate|buried) loot\b|\bknock out (?:a |the |some )?(?:homework|errands?|reps|set)\b/gi,
  /\bescape the (?:cold|heat|rain|noise|crowd|library)\b/gi,
  /\bborrow(?:ed)? (?:an? |the |any |your )?(?:empty |parked )?(?:car|bike|scooter|truck|vehicle)\b/gi,
  /\bchase bank\b|\bpunch! bar\b|\bupper bout\b/gi,
  /\b(?:at|to|near|by|from|past|visit|of|outside|inside|behind|photograph|toward|towards|reach) chase\b(?=\s*(?:$|[,.:!)(]|for\b|and\b|or\b|on\b|to\b))/gi,
];

const ROUGH = /\b(?:fight|fighting|brawl|spar|sparring|punch|knock (?:him|her|them|out)|beat (?:him|her|them) up|scuffle|bout|steal|stealing|thief|thieves|stolen|carjack|heist|loot|joyrider|repo|chase|chasing|pursue|pursuit|takedown|take (?:him|her|them) down|tail (?:chip|him|her|them|the)|stakeout|suspect|spin (?:him|her|them) out|roadblock|getaway|lose the (?:police|cops)|shake off|escape the|outrun the (?:police|cops)|raid|raiders|ambush|ram|ramming|smash|wreck|run over|sabotage|tackle|shove|box in|rob|robbing|robbery|robbers?|hijack\w*|shoplift\w*|hotwire|pickpocket\w*|arrest\w*|arson\w*|ambush\w*|kidnap\w*|vandal\w*|siege|thugs?|goons?|bounty|vigilante|manhunt|repossess\w*|joyriders?|head (?:him|her|them) off|cut (?:him|her|them) off|hit (?:him|her|them))\b/i;

export function friendlyPhrase(text: string, extra: readonly RegExp[] = []): boolean {
  let rest = text;
  for (const p of extra) rest = rest.replace(p, ' ');
  for (const p of PHRASES) rest = rest.replace(p, ' ');
  return rest !== text && !ROUGH.test(rest);
}

export const matcher = (extra: readonly RegExp[] = []) => ({ test: (text: string) => friendlyPhrase(text, extra) }) as unknown as RegExp;
