
const FRIENDLY = /\b(fight(ing)? (off )?(a |the )?(yawn|fire|fires|flames|cold|boredom|sleep|urge|temptation)|fire ?fighters?|steal(s|ing)? (the )?(show|scene|spotlight|hearts?)|stole the (show|scene)|punch (the )?(clock|code|ticket|list)|punch(ing)? (in|out)|knock(ed)? (down|over) (the )?(pins|cans|cones|blocks)|knock(ed)? out of the park|boxing (up|in)|tackle (the|your|this) (list|homework|mess|problem|hill)|shove off|break free of|escape (the )?(heat|cold|rain|city)|escaped (the )?(heat|cold|rain)|out of sight, out of mind|out the other side of|last warning bell|chase (down )?(the bus|a bus|the train|your bus|the cab|the drone|the dog|the cat|the goose|the squirrel|the hat|the wind|the light|the sun|the storm|storms|the pack|the lead|the best|a record|a medal|gold|the medal|the bonus|the coins|the stars|the score|the clock|the delivery|the frisbee|the ball)|chase [a-z]+[’']s (runaway )?(ledger|flyers|papers|notes|hat|kite|dog|cat)|paper chase|scavenger chase|goose chase|treasure chase|run over (to|and|there|here)|ran over (to|and|there|here)|busted (tire|tyre|chain|bike|light|lamp|pipe)|cruiser bikes?|beach cruisers?|police escort|chase bank|surrender (your )?(seat|ticket)|wanted poster|help wanted|wanted (to|a|some)|kill(ed|ing)? (the vibe|time|it)|heart attack|snack attack|panic attack|attack of|flee(ing)? (a |the )?(goose|geese|rain|cold)|content spotted|spotted! hit the brakes|wiped out on)\b/gi;

const ROUGH = new RegExp([
  String.raw`\b(officer down|officers? (ahead|nearby|waiting|down|incoming)|police (nearby|incoming|patrol|search|backup|units?|alerted|called)|cruisers? (ahead|nearby|coming|behind|closing)|a cruiser|the cruiser|patrol cars?|searchlight|air one|witnesses? (saw|called|calling|is)|tip-?off|cut-?off ahead|cooling off \d|breaking away|shaking them|shake them off|no hiding|hiding spot|wanted car|that car is wanted|^wanted$|in custody|out of custody|fined \$|jail|criminal|alarm (went off|tripped)|tripped the alarm|set off the alarm|spike strip|pit man(eu|oeu)vre|ditch (the|your) car|ditched car|car to swap|suspicion)\b`,
  String.raw`\b(good moves give you a second wind|hold (to|down to) (block|guard)|dodge (the|his|her|their) (swing|blow|grab|attack)|counter (now|attack)|heavy (hit|blow|attack)|haymaker|knock(ed)? (him|her|them)|down for the count|lights out|^ko$|assault|attack(ed|ing|er)|scuffle|beatdown|beat up|brawled|fists|wrestl(e|ing)|choke ?hold|strangl\w*|kill(ed|ing)?|murder\w*|weapons?|fight club|^round two$|squared up|square up|^wiped out$)\b`,
  String.raw`\b(jack(ed|ing)? (a|the|that|his|her) (car|bike|ride)|snatch(ed|ing)? (a|the|his|her|their) (bag|wallet|bike|purse)|grab(bed)? (his|her|their) (bag|wallet|bike|purse)|looted|looting|swip(e|ed) (a|the|his|her) (bike|wallet|bag)|repo (man|job)|repossess\w*|rob(s|bing)?|burglar\w*|trespass\w*|smash and grab|chop ?shop|safe ?house|bounty|bounties|smuggl\w*|contraband|ransom|kidnapp?\w*)\b`,
  String.raw`\b(take (him|her|them) out|take out the (cops?|officers?|guards?|thugs?|cruisers?|suspects?)|run (him|her|them) off|spin (him|her|them) out|ram (the|that) (car|van|truck)|ramming|flee(ing)? (the )?(police|cops|scene)|outrun the (police|cops)|escape (the|from) (police|cops)|hit (a|the|some) (pedestrian|person|people|cyclist|rider)|ran (him|her|them) over|knocked (him|her|them) over|wreck (their|his|her)|sabotag\w*|mayhem|rampage)\b`,
  String.raw`\b(^spotted!|dodge!|counter!|ko!|break away!|grabbed you|pinned down|tackled|you.re wanted|you are wanted|you.re surrounded|surrounded by (cops|police|officers))`,
  String.raw`\{(key:)?(dodge|counter|guard)[^}]*\}`,
].join('|'), 'i');

export const withoutFriendly = (text: string) => text.replace(FRIENDLY, ' ');

export const moreRough = (text: string, friendly = false) => ROUGH.test(friendly ? text.replace(/\b(round two|dodge!|counter!|scuffle|mayhem|rampage|sabotag\w*)\b/gi, ' ') : text);

const ROUGH_KEY = /^(attack|heavy|punch|melee|fight|shove|steal|surrender)$/i;
const ROUGH_HINT = /^(attack|punch|shove|steal|surrender|fight|block|guard|counter|swap car)\b/i;
const PLAY_HINT = /^(block|guard|counter|dodge|grab|kick|swing|strike|hit|hide)\b/i;
export const roughKey = (k: string, label: string, friendly = false) => ROUGH_KEY.test(k) || (ROUGH_HINT.test(label) && !(friendly && PLAY_HINT.test(label)));

const ROUGH_PAY = /\b(fine|fines|fined|bail|bounty|robbery|stolen|theft|heist|bribe|ransom|fight|sparring|brawl|pursuit|takedown|getaway|impound\w*|citation|ticketed|joyrid\w*|carjack\w*)\b/i;
export const roughPay = (t: string) => ROUGH_PAY.test(t.replace(/[_-]/g, ' '));

const ROUGH_EFFECT = /\b(wanted|suspicio\w*|stolen|disguised?|adrenaline|rage|iron fists?|heavy hands|knockout|brawler|stealth|low profile|incognito|armou?r|brass knuckles|title bout|gauntlet|bout)\b/i;
export const roughEffect = (t: string) => ROUGH_EFFECT.test(t);
