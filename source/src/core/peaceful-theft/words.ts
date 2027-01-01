
const LEAD = /^(?:(?:hold|press|tap)\b[^a-z]*[a-z0-9]{0,6}\s+to\s+|(?:try to|sneak up and|go|quickly|quietly|secretly|sneakily)\s+)+/;
const PREFIX = /^(?:[^a-z]+|(?:hold|press|tap)\s+[a-z0-9]{1,6}\s*[·:-]\s*)/;
const OWN = /\b(?:your|your own|my|my own|our|own|yours)\b/;

const THEFT = /^(?:shoplift|pick ?pocket|pick (?:(?:a|the|his|her|their|someone's) )?pockets?|steal|rob|burgle|burglari[sz]e|pilfer|filch|purloin|thieve|loot|ransack|carjack|hijack|hot ?wire|joyride|lock ?pick|pick (?:(?:a|the|this|that|his|her|their) )?(?:pad)?lock|jimmy (?:open|the|a|this)|break (?:in|into)|bust into|sneak (?:in|into|past)|trespass|dine and dash|dash without paying|dodge (?:the )?fare|fare ?dodg\w*|jump (?:the )?turnstile|siphon|embezzle|mug (?:him|her|them|someone|a|the)|hold up (?:the |a )?(?:store|shop|clerk|cashier|bank)|raid (?:the |a )?(?:till|register|cash|store|shop|locker|fridge|pantry|safe)|crack (?:the |a )?(?:safe|vault)|crack open (?:the |a )?(?:safe|vault)|(?:empty|raid) (?:the |a )?(?:till|register|cash register|tip jar|cash box)|(?:pull|push|drag|yank|throw) (?:the )?(?:driver|rider) (?:out|off)|yank (?:the )?(?:driver|rider))\b/;
const VANDAL = /^(?:vandali[sz]e|deface|graffiti|(?:spray|paint|draw|leave|do|add) graffiti|spray ?paint|sabotage|desecrate|trash (?:the|a|this|their|his|her)|wreck|destroy|demolish|smash|shatter|bash|slash|puncture|key (?:the|a|this|their|his|her)|egg (?:the|a|this|their|his|her)|toilet ?paper|tp (?:the|a|this|their|his|her)|prank (?:the|a|this|their|his|her|them|him)|pull (?:a )?prank|pry|crowbar|force (?:open|entry|the|a|this)|kick (?:in|down|open|over)|knock (?:over|down)|tip over|topple|trample|litter|set (?:off )?(?:the )?(?:fire )?alarm|pull (?:the )?fire alarm|set fire|burn (?:the|a|this|their|his|her|down)|ignite (?:the|a|this)|scribble on|scrawl|tag (?:the |a |this )?(?:wall|bench|car|door|sign|fence|bus|shelter|building|statue)|spray (?:the |a |this )?(?:wall|tag|bench|car|door|sign|fence|statue)|cut (?:the |a |this )?(?:pad)?lock|cut (?:the |a |this )?(?:chain|fence|brake|brakes|tyres?|tires?)|let (?:the )?air out|throw (?:a |an |the )?(?:rock|brick|egg|stone)|kick (?:the |a |this )?(?:bin|trash|vending|door|car|sign|bench|meter|mailbox|cone|lamp|window|fence|hydrant)|punch (?:the |a |this )?(?:bin|vending|car|sign|window|door|wall)|tear (?:down|up|off)|rip (?:down|up|off)|break (?:down|off|open|through|the|a|an|this|that|their|his|her|it|windows?|glass|lock|door))\b/;
const TAKING = /^(?:take|grab|snatch|swipe|snag|nab|pinch|pocket|lift|nick|make off with|run off with|walk off with|walk away with|sneak|keep|help yourself to|borrow|open|search|rummage)\b/;
const THEIRS = /\b(?:without paying|without asking|unattended|someone's|somebody's|stranger's|someone else's|somebody else's|from (?:the )?(?:till|register|cash register|tip jar)|tip jar|cash register|cash box|(?:the|a) till|locked (?:door|locker|safe|car|bike|case|cabinet|trunk))\b/;
const SNEAKY = /^(?:snatch|swipe|nab|pinch|nick|pocket|make off with|run off with|walk off with|walk away with) \S/;
const ANYWHERE = /\b(?:without paying|five finger discount|smash and grab|dine and dash|stolen goods)\b/;

const HARMLESS = /^(?:steal (?:the show|a look|a glance|a peek|a base|second|third|home|the ball|back)|steal .{0,30} back|steal (?:the )?(?:spotlight|lead|win|victory|march|a march|a base)|steal .{0,20}(?:ball|base)|snatch (?:the )?(?:playbills|lead|win|victory)|rob (?:the )?cradle|break (?:a sweat|a leg|a record|a tie|the ice|the record|the tie|the news|the spell|the streak|the silence|the huddle|the line|the seal|the ribbon|the egg|the eggs|it up|their guard|the guard|through the|into a|into song|into dance|in the new|in your|in my)|smash (?:hit|burgers?|the ball|the shuttle|the serve|back|return|that like)|smash$|slash$|burn (?:the )?calories|ignite (?:the |a )?(?:crowd|lantern|lanterns|candle|candles|grill|stove|campfire|beacon)|pocket (?:camera|watch|knife|book|guide|map|notebook|torch|radio|change|edition|size|sized|lantern|compass|mirror|game|diary|dictionary)|swipe (?:(?:a|the|your|my) )?(?:card|id|badge|pass|i ?card|left|right|up|down|in)|swipe$|nick$|pinch (?:of|to)|loot (?:overboard|grabbed)|loot$|joyride$|prank (?:van|winding)|destroy (?:the )?record|litter (?:pick|cleanup|clean up|picker|patrol)|tag (?:along|in|out)|heist (?:called|foiled)|joyride recovery|loot recovered|burn props|burn this text|graffiti (?:cleanup|clean up|removal|tour|walk)|vandal(?:ism)? (?:report|cleanup)|kick (?:in|off) (?:the )?(?:music|song|beat|turbo)|kick in$|knock (?:down|over) .{0,20}(?:cardboard|cutouts?|fake|decoy)|tear (?:down|up|off) .{0,20}(?:fake|decoy)|tip over their bucket|throw (?:a |the )?(?:rock|stone)s? (?:in|into|across) (?:the )?(?:creek|pond|lake)|sneak (?:in|into) (?:a )?(?:peek|look|nap|snack)|open (?:the |a )?hydrant to|break (?:an )?egg|tear (?:off|up) (?:the |a )?(?:ticket|receipt|coupon|tab))\b/;
const PLAYFUL = /\b(?:cardboard|cutouts?|pinata|piñata|piñatas|decoy|fake|confetti|volleyball|badminton|shuttlecock|kazoo|kazoos|raider|raiders|balloons?|ball|pins|flames?|embers|rescue|rescues|swimmer|patient|to save)\b/;
const FREE = /\b(?:free|loaner|lost and found|sample|samples|gift|reward|prize|your|my|own)\b/;
const RETURN = /\b(?:back|to return|for return)\b/;

const clean = (s: string) => s.toLowerCase().replace(/[’`]/g, "'").replace(/[-_]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^(?:start|replay|retry|next|again|go):\s*/, '').replace(PREFIX, '').replace(LEAD, '');

const seen = new Map<string, boolean>(), played = new Map<string, boolean>();

function judge(label: string): boolean {
  const t = clean(label);
  if (!t) return false;
  if (ANYWHERE.test(t)) return true;
  if (HARMLESS.test(t)) return false;
  if (THEFT.test(t)) return !(OWN.test(t) && /^(?:pick (?:the )?lock|lock ?pick|break|sneak|jimmy|raid|crack)/.test(t));
  if (VANDAL.test(t)) return PLAIN.test(t) || (!PLAYFUL.test(t) && !OWN.test(t));
  if (SNEAKY.test(t)) return THEIRS.test(t) ? !OWN.test(t) && !RETURN.test(t) : !PLAYFUL.test(t) && !FREE.test(t) && !RETURN.test(t);
  if (TAKING.test(t)) return THEIRS.test(t) && !FREE.test(t) && !RETURN.test(t) && !PLAYFUL.test(t);
  return false;
}

export function theftWords(label: string): boolean {
  let r = seen.get(label);
  if (r === undefined) {
    if (seen.size > 2000) seen.clear();
    seen.set(label, (r = judge(label)));
  }
  return r;
}

const PLAIN = /^(?:shoplift|pick ?pocket|pick (?:(?:a|the|his|her|their|someone's) )?pockets?|steal|rob|burgle|burglari[sz]e|pilfer|filch|purloin|thieve|carjack|hijack|hot ?wire|loot|ransack|dine and dash|dash without paying|dodge (?:the )?fare|embezzle|mug (?:him|her|them|someone|a|the)|hold up (?:the |a )?(?:store|shop|clerk|cashier|bank)|(?:empty|raid) (?:the |a )?(?:till|register|cash register|tip jar|cash box)|(?:pull|push|drag|yank|throw) (?:the )?(?:driver|rider) (?:out|off)|vandali[sz]e|deface|graffiti|(?:spray|paint|draw|leave|do|add) graffiti|spray ?paint|desecrate|slash (?:the |a |this |their )?(?:tires?|tyres?)|egg (?:the|a|this|their|his|her))\b/;

export function theftInPlay(label: string): boolean {
  let r = played.get(label);
  if (r === undefined) {
    if (played.size > 2000) played.clear();
    const t = clean(label);
    played.set(label, (r = ANYWHERE.test(t) || (!HARMLESS.test(t) && PLAIN.test(t))));
  }
  return r;
}

const PROCEEDS = /^(?:shoplift\w*|pickpocket\w*|stole|steal\w*|robbery|robbed|rob|burglar\w*|burgled|loot|looted|fenced goods|chop shop|mugging|mugged|vandal\w*|graffiti|pilfer\w*|filch\w*|ransack\w*)\b/i;
const REWARD = /\b(?:show|spotlight|lead|grabbed|overboard|recover\w*|return\w*|reward|foiled|stopped|caught|cleanup|clean up|removal|removed|deterrent|prevention|roundup)\b/i;
export const theftProceeds = (reason: string): boolean => PROCEEDS.test(reason.trim()) && !REWARD.test(reason);
