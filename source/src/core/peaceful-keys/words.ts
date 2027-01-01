import { allows, type Rough } from '../peaceful.ts';

const FRIENDLY = /(?:\bpop )?\bsh(?:o|u)ve?[- ]?its?\b|(?:melon|indy|nose|tail|stalefish|mute|japan|benihana|method|crail) grabs?|land a grab|into a grab|grab your board|(?:fryer|stove|grill|oven|kitchen|fire|kettle|toaster) (?:picked|picks|is picking) a fight|(?:fryer|stove|grill|oven|fire) (?:is )?fighting back|suspects? (?:nothing|a thing)|kill(?:ing)? (?:the |that |this )?(?:fire|fires|flames?|blaze|embers|engine|lights|power|gas|time|switch)|move-in mayhem|kill ?switch|grab(?:bing)? (?:the |a )?driver[’']s (?:manual|map)|punch log|punch (?:a |the )?decoy|before you punch!|grab them all|run down the (?:row|street|hall|list|wall|block)|killed the vibe|fighting illini|fight song|fire ?fight(?:er|ers|ing)?|(?:snowball|food|pillow|water|snow) ?fights?|fight(?:ing)? (?:the |a |this )?(?:big |small )?(?:fires?|flames?|blaze|blazes|cold|traffic|wind|clock)|punch(?:ing)? (?:the |a |an |all |your |\d+ )?(?:controls?|flags?|cards?|tickets?|clocks?|it\b|[\w-]+-point flag)|punch(?:ed)? (?:bowl|line)|clean punch|fruit punch|punch ?(?:bowl|cards?|line)|punch! bar|steal (?:the show|a base|a glance|a look|a peek|the lead|the ball|second|third|home)|steal (?:the )?\w+ back|(?:recover|return|find|rescue) (?:the |a |your )?stolen|knock down (?:the )?(?:cardboard|cutouts?|decoys?)|confiscate the balloons|graffiti (?:cleanup|removal|tour)|clean up graffiti|loot recovered|heist foiled|chase (?:down )?(?:the )?(?:flyers|papers|balloons|leaves|bubbles|rover|kite|time|record|ghost|leader)|smash (?:the )?(?:record|time)|wreck (?:the )?(?:record|time)|escape room|escape the (?:heat|cold|rain|maze|puzzle|crowd)|chase (?:arlo|the (?:runaway|ledger|balloons?|kite))|hit (?:the )?(?:drums?|notes?|beat|ball|target)|kick(?:ing)? (?:the |a )?(?:ball|field goal)|kick ?flip|kick ?off|surrender the kazoos|shoot(?:ing)? (?:hoops|photos?|a photo|a video|baskets)|mug of|coffee mug|grab (?:a |the |some )?(?:snack|bite|coffee|board|seat)|grab in the air|tackle (?:the |a |your )?(?:grill|fires?|flames?|list|pile|mess|job|task|homework|dishes)|knock down (?:the |some )?(?:pins|cans|bottles|fake detour signs)|ram the fake signs|dodge (?:the )?(?:cones?|puddles?|balloons?|gusts?|confetti|obstacles?|traffic|rain|sprinklers?)|boxing (?:up|day|and fitness)|boxing & fitness|snack bribe|(?:balloon|confetti|snowball|pillow) ambush|break(?:ing)? into (?:a |an )?(?:song|dance|smile|run|sprint|sweat)|weekend getaway|run over (?:to|and|here|there|with|the (?:plan|list|notes|lines))|hurts? (?:the |your )?(?:cargo|score|engine|grade)|(?:not|isn.t|aren.t) hurt|hurt (?:far )?less|hurt engine|that one hurt|explosion of (?:confetti|colou?r|flavor)|confetti explosion|explosive (?:speed|start|acceleration)|(?:water|glue|nail|paint|spray|heat|staple|confetti) guns?|gun it|secret weapon|wanted ads|help wanted|swipe (?:a |the |your )?(?:card|screen|badge|pass|left|right)|jack (?:it |the car |the truck )?up|beat (?:him|her|them) to|goo (?:mostly )?dodged|punch(?:ed)? (?:this|that) flag|take down (?:the )?(?:sign|signs|banner|tent|decorations?)|shove off|pursuit of|in pursuit of/gi;

const ROUGH: readonly (readonly [Rough, RegExp])[] = [
  ['fight', /\b(?:fight(?:s|ing|er|ers)?|punch(?:es|ing|ed)?|jab(?:s|bing)?|uppercut|brawl(?:s|ing|er)?|spar(?:s|ring)?|shov(?:e|es|ing|ed)|tackl(?:e|es|ing|ed)|knock ?out|knockdown|knock(?:s|ing|ed)? (?:down|out|off)|knock(?:s|ing|ed)? (?:him|her|them|someone) over|attack(?:s|ing|ed)?|counter(?:attack|punch)|dodg(?:e|es|ing|ed)|block(?:ing)? (?:a |the )?(?:hit|blow|punch)|hold to block|block just in time|(?:raised|their|broken) guard|guard broken|grappling|grapple|wrestl(?:e|ing)|break free|break away|struggl(?:e|ing)|ambush(?:es)?|boxing|weapons?|combat|melee|headbutt|taunt|intimidat(?:e|ing)|heavy hit|combo hit|scuffl(?:e|ing)|takedowns?|beat ?up|beatdown|beat (?:him|her|them) up|bully|bullies|bullying|thugs?|goons?|bouncer|fists?|finisher|provoke|threaten|square up|hold your ground|let them go|back off|call off the fight|bluff|kick(?:ing)? (?:him|her|them|someone)|swat|(?:swing at|hit|slap|kick|smack|grab|shove|push|drag|throw|strike|clobber|whack|stomp|choke|slam) (?:him|her|them|someone|somebody|a pedestrian|the (?:driver|rider|officer|cop|rival|boss|bully))|take (?:him|her|them) down|take down the (?:driver|rider|suspect|boss|rival)|teach (?:him|her|them) a lesson)\b/i],
  ['theft', /\b(?:steal(?:s|ing)?|stolen|theft|thie(?:f|ves)|carjack(?:s|ing|er)?|hijack(?:s|ing)?|hot-?wir(?:e|ing)|break(?:ing)? ?(?:in|into)|break-in|smash(?:ing)? (?:the |a )?(?:window|lock|door|glass)|pick(?:ing)? (?:the |a )?lock|lock ?pick|shoplift(?:s|ing|er)?|pickpocket(?:s|ing)?|rob(?:s|bing|bery|ber|bers)?|burgl(?:e|ar|ars|ary)|mugg(?:ing|er)|mug (?:him|her|them|someone)|loot(?:ing)?|heist|joyrid(?:e|es|ing|er|ers)|pry open|force (?:the |a )?(?:door|lock)|chop shop|trespass(?:ing)?|vandal(?:s|ism|ize|ise)?|getaway|(?:push|pull|drag|yank|throw) (?:the )?(?:driver|rider) (?:out|off)|(?:snatch|swipe|nab|jack|boost) (?:a |the |his |her |their |someone.s )?(?:car|bike|scooter|wallet|bag|purse|vehicle|van)|sneak (?:in|into)|crack (?:the |a )?(?:safe|lock)|jimmy (?:the |a |open)|repossess(?:ion)?|repo|smuggl(?:e|ing|er)|raid(?:ing)? the (?:bank|store|shop)|fare ?dodg\w*|dodge (?:the )?fare)\b/i],
  ['police', /\b(?:wanted level|wanted stars?|(?:lose|evade|escape|shake off|shake|outrun|hide from|ditch|run from) (?:the )?(?:police|cops|chase|pursuit|heat|law)|police chase|(?:during|in|harder|get ready to) (?:a )?chase|pursuit|in pursuit|surrender|brib(?:e|es|ing)|arrest(?:s|ed|ing)?|busted|handcuffs?|cuff (?:him|her|them)|roadblocks?|spike strips?|manhunt|lay low|lie low|hideout|pay off (?:the )?(?:police|cops)|clear (?:the )?heat|chas(?:e|ed|ing) (?:them|him|her|down|the (?:boss|suspect|lookout|speeder))|escape the|resisting|break line of sight|crouch behind cover|quick respray|(?:to|and|or) hide|police (?:after you|are after|alerted|incoming|cut-off|patrol|fine)|(?:cops|police) (?:are )?(?:coming|after)|suspects?|stakeout|spring the trap|cut(?:ting)? (?:them|him|her) off|order them to pull over|tail them|bump them|spin (?:them|him|her) out|talk them down|stop them before|catch them on foot|vigilante|bounty hunt\w*|fugitives?|crooks?|criminals|get \S+ bike back|tail (?:chip|him|her)|pit maneuver|pursue|pursuing)\b/i],
  ['harm', /\b(?:run (?:over|down) (?:people|pedestrians|someone|them|him|her)|run (?:over|them over|him over|her over)|run down the|hit (?:a |the )?(?:people|pedestrians?|riders?|cyclists?)|hit and run|ram(?:s|ming|med)?|hurt(?:s|ing)?|injur(?:e|ing|y)|kill(?:s|ing|ed)?|explo(?:de|sion|sive)s?|grenades?|molotov|arson|set fire|guns?|shoot(?:ing)? (?:at|him|her|them|someone)|stab(?:bing)?|bombs?|kidnap\w*|hostages?|revenge|road rage|demolition derby|rampage|mayhem|assault|wreck (?:the|his|her|their) (?:car|van|truck)|(?:ram|run|force|knock|shove) \w+ off the road)\b/i],
];

const seen = new Map<string, Rough | null>(), seenElse = new Map<string, Rough | null>();
const PLAYFUL = /\b(?:knock(?:s|ing|ed)? (?:down|out)(?! (?:him|her|them|someone|the (?:driver|rival|boss|thief)))|kick(?:ing)? (?:down|in|over)|explo(?:de|sion|sive)s?|dodg(?:e|es|ing|ed)|ambush(?:es)?|set fire|break away|struggle)\b/gi;

export function roughIn(text: string | null | undefined): Rough | null {
  if (!text) return null;
  const had = seen.get(text);
  if (had !== undefined) return had;
  const t = text.replace(FRIENDLY, ' ');
  let out: Rough | null = null;
  for (const [k, r] of ROUGH) if (r.test(t)) { out = k; break; }
  if (seen.size > 2000) seen.clear();
  seen.set(text, out);
  return out;
}

export const withoutFriendly = (text: string) => text.replace(FRIENDLY, ' ');

export function roughBesidesTheft(text: string, play = false): Rough | null {
  const k = play ? `1${text}` : `0${text}`, had = seenElse.get(k);
  if (had !== undefined) return had;
  let t = text.replace(FRIENDLY, ' '), out: Rough | null = null;
  if (play) t = t.replace(PLAYFUL, ' ');
  for (const [r, re] of ROUGH) if (r !== 'theft' && re.test(t)) { out = r; break; }
  if (seenElse.size > 2000) seenElse.clear();
  seenElse.set(k, out);
  return out;
}

export function peacefulText(text: string | null | undefined): boolean {
  if (allows('fight')) return true;
  const k = roughIn(text);
  return !k || allows(k);
}
