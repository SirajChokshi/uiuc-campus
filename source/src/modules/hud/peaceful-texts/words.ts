import { roughWords } from '../peaceful-hud/allowed.ts';

const words = (s: string, f = 'i') => new RegExp(`\\b(?:${s})\\b`, f);
const THEM = 'him|her|them|me|you|u|someone|somebody|anyone|people|pedestrians?|everyone';
const FOE = 'rival|rivals|guy|guys|man|men|driver|thug|thugs|goons?|boss|leader|bully|bullies|guard|guards|bouncer|enemy|enemies|foes?|pedestrians?|crowd';
const THING = 'cars?|bikes?|scooters?|trucks?|vans?|bus|ride|bags?|purses?|wallets?|backpacks?|phones?|laptops?|stuff|goods|cash|money|vehicle';
const LAW = 'police|cops?|law|heat|cruisers?|patrol|feds';

const HARMLESS = words([
  'fire ?fight\\w*', '(?:snowball|pillow|food|water|nerf|foam|balloon|thumb|dance|rap|trivia|chess) ?fight\\w*', 'fight(?:ing|in.?)? (?:illini|song)',
  'fight(?:ing)? (?:the |a |this |my |your |off )?(?:fires?|blaze|flames|traffic|crowds?|sleep|urge|fatigue|boredom|cold|wind|clock|headwind|internet battles|battles)',
  'fight(?:ing)? with (?:my|the|this|that) (?:laptop|code|wifi|wi-fi|printer|computer|zipper|umbrella|phone|map|gps|alarm|schedule|door|lock|bike|car|tent)', 'fighting chance', 'fought a goose', 'fight it once',
  '(?:fruit |hawaiian |party )punch', 'punch(?:ed|ing)? (?:bowl|cards?|line|lines|tickets?|clock|list|in)', 'punch(?:ed|ing)? (?:a|the|my|your|our) (?:ticket|card|code|order)',
  'knock(?:ed|ing)? out (?:the |a |my |your |our |all |these |those |some |two |three )?(?:orders?|lists?|deliver(?:y|ies)|errands?|homework|assignments?|essays?|shifts?|runs?|jobs?|chores?|tasks?|papers?|readings?|labs?|sets?|reps?)',
  'knock(?:ed|ing)? it out of the park', 'boxing (?:day|up)', 'boxing (?:the )?(?:books|leftovers|stuff|orders)', 'fist ?(?:bump|pump)\\w*', 'beat (?:him|her|them|me|you) (?:to|there|back|at|in|by|home|again)',
  '(?:steal(?:s|ing)?|stole|stolen) (?:a |the |my |your )?(?:glance|look|peek|moment|kiss|scene|show|lead|thunder|spotlight|heart|bases?)', 'steal away', 'steal their secrets\\. politely', '(?:a|total|absolute|real|such a) steal(?= for| at|[.!,]|$)',
  'bounty of', 'harvest bounty', 'scavenger', 'treasure', 'snatch(?:ed)? (?:a )?(?:bite|nap|win|victory|breath|seat|spot)', 'swipe (?:a |the |your )?(?:card|screen|badge|pass|left|right)', 'swiped (?:a |the |my |your )?(?:card|screen|badge|pass|left|right|in)',
  'chas(?:e|es|ed|ing) (?:down )?(?:a |the |my |your |our |that |their |after |some )?(?:dreams?|sunsets?|sunrise|records?|gold|medals?|time|times|best|personal best|leaderboard|goals?|glory|butterflies|bubbles|squirrels?|balloons?|leaves|dogs?|pupp(?:y|ies)|geese|goose|ducks?|discs?|frisbees?|balls?|bus|buses|clues?|storms?|stars?|score|high score|pb|fireflies|robots?|rovers?|strays?|flags?|lanterns?|papers?|flyers?|hat|hats|wind|light|shadows?|tail|boxes|box|packages?|parcels?|kites?|umbrellas?|scarves|scarf|acorns?|clues?|trophies|trophy|leader|lead|pack|best time|lap|laps|record|runaway (?:flyers|papers|balloons|leaves|bubbles|rover|kite|time|record|ghost|leader)|ghost|ghosts|wandering joggers|joggers|lost things|lost items|lost stuff|tip|tips|rivals?|race rivals?|rival racers?|rival drivers?|rival couriers?|customers?|patients?|stragglers?|friends?|classmates?|tourists?|visitors?|guests?|lost (?:dog|cat|puppy|pet)s?|runaway (?:dog|cat|puppy|pet)s?|five[- ]stars?|stars|tips|fares|rides|streaks?|wins|victory|points|combos?|tricks|badges?|trophies|keepsakes?|collectibles?|landmarks?|views?|photos?|shots?|rainbows?|golden hour|light|daylight|leader|lead|pack|pack|front|first place|podium|prize|prizes|rewards?|bonus|bonuses|cash|money|paycheck|bucks|dollars)', 'chas(?:e|es|ed|ing) down (?:the |a )?(?:club’s |club\'s |loose |lost |runaway |stray |scattered )?(?:boxes|box|packages?|parcels?|papers?|flyers?|balloons?|clues?|robots?|rovers?)',
  '(?:wild goose|paper|gold|medal|record|sunset|clue|disc|balloon|squirrel|robot|rover|goose) chases?', '(?:goose|geese|dog|puppy|squirrel) chased', 'cut to the chase', 'chase (?:bank|hall|street|st)',
  '(?:weekend|summer|winter|spring|little|scenic|cozy|romantic|quiet|road trip) getaway', 'getaway weekend', 'escape (?:rooms?|artist)', 'pursuit of', '(?:i|we|you|they) suspect', 'suspect(?:s)? (?:that|so|nothing)',
  'busted (?:tires?|tyres?|bikes?|chains?|spokes?|lights?|lamps?|pipes?|boards?|wheels?|phones?|screens?|skateboards?|scooters?|engines?|batter(?:y|ies)|locks?|radiators?|speakers?|printers?|vending)',
  '(?:bike|tire|tyre|chain|phone|screen|engine|printer|battery|speaker|laptop|board|wheel|car|van|truck|light|lamp|pipe|radiator|skateboard|scooter)(?: is|’s|\'s| was| looks| got| is totally| is completely) busted',
  '(?:whole|the old|our|my|your) gang', 'gang(?:’s|\'s| is) (?:all )?here', 'help wanted', 'wanted ads',
  'kill(?:s|ed|ing)? (?:it|time|the lights|every show|the vibe|the mood|the engine)', 'killer (?:view|idea|move|beat|playlist|party|set|deal|show|song|look|trick|coffee|pizza|line|app)', 'killing me', 'kill for', 'killing for',
  '(?:glue|nail|heat|water|squirt|spray|staple|paint|caulk|t-shirt|bubble|foam|confetti|starting) guns?', 'gun (?:it|the engine)', 'secret weapons?', 'blood (?:drive|donor|donors|pressure|test|bank|type|sugar)',
  'hit (?:me|us|you|him|her|them) (?:up|with|later|back)', 'kick(?:ed|ing)? (?:me|you|him|her|them) out', 'slap (?:a |the )?(?:sticker|label|stamp)', 'shove off',
  'break(?:ing)? into (?:a |the )?(?:song|dance|smile|run|sprint|sweat|laugh\\w*)', 'true crime', 'crime against', 'fashion crime', 'crime of', 'is a crime', 'is criminal', 'crime to', 'criminal(?:ly)? (?:good|underrated|cheap|tasty)',
  'shoot (?:me|us) a (?:text|message|line|note|dm)', 'stab at', 'take a stab', 'stab in the dark', 'bomb(?:ed)? (?:the|a|my|that|this) (?:test|exam|quiz|midterm|final|interview)', 'the bomb', 'is bomb', 'was bomb',
  'attack of', 'snack attack', 'hurt (?:my|your|his|her|their|anyone’s|anyone\'s|someone’s|someone\'s) feelings', '(?:doesn|wouldn|couldn|can|didn)(?:’|\')t hurt', 'no harm', 'harm in', 'nobody(?:’s|\'s| is| got| was) hurt', 'no one(?:’s|\'s| is| got| was) hurt',
  '(?:back|knee|knees|feet|legs?|calves|arms?|head|brain|eyes|stomach|shoulders?|pride|ego|wallet|hands?|neck|ankles?) hurts?', 'hurts in (?:advance|solidarity)',
  'police (?:station|department|academy)', 'fun police', 'fashion police', 'grammar police', 'cop a', 'cop out', 'siren song', 'tornado sirens?', 'sirens? test', 'test(?:ing)? (?:the )?sirens?', 'sirens go off',
  'bail(?:ed|ing)? (?:on|out on)', 'bail(?:ed|ing)? out of', 'bruised ego', 'ego (?:is )?bruised', 'hijack(?:ed)? (?:the|my|your) (?:conversation|chat|thread|aux|playlist|speaker)',
  'sabotag(?:e|ed|ing) (?:my|your) (?:diet|sleep)', 'self-sabotage', 'beach cruisers?', 'bike cruisers?', '(?:robot|rover|litter|ski|lifeguard|fire|goose|squirrel|snack|beach) patrol',
  'take (?:me|you|him|her|them|us) out (?:to|for)', 'took (?:me|you|him|her|them|us) out (?:to|for)', 'taking (?:me|you|him|her|them|us) out (?:to|for)', 'jump(?:ed)? (?:you|me) (?:up)', 'jump(?:ed)? in',
  'run (?:it )?over (?:to|by|and|with|for|before|after|here|there|now|the (?:plan|list|notes|lines|script|details|order))', 'ran over (?:to|by|and|with|for|here|there)', 'smashed (?:it|the record)', 'hot wheels',
  'got away from (?:me|us|you)', 'escape (?:the|from the) (?:quad|library|dorm|heat|cold|rain|crowd|noise|lab|city|class|office|routine)', 'escaping the', 'escaped the (?:quad|library|dorm|cold|rain|crowd|noise|lab|city|class|office|routine)',
  'jump(?:ed)? (?:me|you) (?:ahead)', 'deck(?:ed)? (?:the|out)', 'knock(?:ed)? (?:me|you|him|her|them) dead', 'threatened by', 'feel threatened', 'so threatened', 'personal vendetta', 'vendetta against (?:me|my)',
  'wind has a personal vendetta', 'the wind', 'shoot(?:ing)? (?:them|it) (?:on|with)', 'shoot them\\. heading', 'i’ll shoot them', 'i\'ll shoot them', 'rob(?:bed)? of', 'robbed by the (?:ref|refs|judges)',
].join('|'), 'gi');

const MORE = words([
  'fought', 'fist ?fight\\w*', 'street ?fight\\w*', 'fists', 'beat ?down', 'beat-?down', 'slugfest', 'knock ?outs?', 'tko', 'uppercuts?', 'haymakers?', 'scuffles?', 'melee', 'brawlers?',
  'thugs?', 'goons?', 'gangsters?', 'mobsters?', 'turf war', 'bouncers?', 'bodyguards?', 'bullies', 'bully', 'bullied', 'bullying', 'ambush\\w*', 'bruisers?', 'sparred', 'boxers?', 'boxing gloves?', 'heavy bag', 'speed bag', 'mouthguard', 'gloves up',
  'punched', 'throw(?:ing)? hands', 'shov(?:e|ed|es|ing)', 'slapped', 'pummel\\w*', 'clobber\\w*', 'wallop\\w*', 'assault\\w*', 'takedowns?', 'take-?downs?', 'black eye', 'bloody nose', 'spar',
  `(?:beat|beating|beaten|roughed|rough|roughing) (?:${THEM}) up`, `(?:beat|beating) up`, `(?:kick|kicked|kicking|smack|smacked|smacking|whack|whacked|socked|slugged|slap|decked|thrash|thrashed|tackled|tackle|attack|attacked|attacking) (?:${THEM}|the (?:${FOE}))`,
  `(?:hit|hitting) (?:${THEM}|the (?:${FOE}))(?! (?:with|up|later|back|on the|at))`, `knock(?:ed|ing|s)? (?:${THEM}|the (?:${FOE})) (?:out|down|flat|over)`, `(?:take|took|taking) (?:him|her|them|the (?:${FOE})) down`,
  'teach (?:him|her|them|you) a lesson', 'settle (?:it|this|the score) with (?:your )?fists', 'put (?:’|\')em up', 'come at me', 'want some of this', 'square up',
  'heists?', 'car ?jack\\w*', 'hijack\\w*', 'hot-?wir\\w*', 'shoplift\\w*', 'burgl\\w*', 'robbers?', 'robberies', 'rob (?:a|an|the|him|her|them|you|me|us|someone|somebody|people|banks?|stores?|shops?)', 'robbed', 'robbing', 'joyrid\\w*', 'repossess\\w*', 'repo', 'smuggl\\w*', 'contraband', 'chop ?shop', 'break-?ins?', 'breaking and entering', 'five[- ]finger discount',
  'pickpocket\\w*', 'mugg(?:ed|er|ers|ing)', 'looting', 'looted', 'bandits?', 'crooks?', 'snatcher', 'bag snatch\\w*', 'snatched', 'pilfer\\w*', 'larceny', 'vandal\\w*', 'extort\\w*', 'ransom', 'bribe\\w*', 'bribery', 'blackmail\\w*',
  `(?:swiped|snatch|jacked|jack|boosted|nabbed|pinched|grabbed) (?:a|an|the|my|your|his|her|their|someone’s|someone's|somebody’s|somebody's) (?:${THING})`,
  '(?:break|breaking|broke|broken|sneak|sneaking|snuck) into (?:a|the|my|your|his|her|their|that|someone’s|someone\'s) (?:car|house|store|shop|van|truck|apartment|building|garage|office|dorm)',
  'crack(?:ed|ing)? (?:the|a) safe', 'pick(?:ed|ing)? (?:the|a) lock', 'lock ?pick\\w*', 'without the asking part', 'borrowed without', 'clearly not theirs', 'no questions asked', 'fell off (?:a|the) truck',
  `(?:rode|drove|ran|took|peeled) off with (?:my|your|his|her|their|someone’s|someone's|somebody’s|somebody's) (?:${THING})`,
  'cops?', 'police', 'law enforcement', 'sheriff', 'sirens?', 'squad cars?', 'patrol cars?', 'police cars?', 'roadblocks?', 'spike strips?', 'manhunt', 'stakeouts?', 'vigilantes?', 'bounties', 'bounty hunt\\w*',
  'suspects?', 'perps?', 'perpetrators?', 'fugitives?', 'criminals?', 'crimes?', 'in pursuit', 'pursuits?', 'pursu(?:e|ed|ing)', 'most wanted', 'wanted poster', 'wanted for', 'arrests?', 'arresting', 'handcuff\\w*', 'cuffed', 'in custody', 'jail\\w*', 'prison', 'bail', 'mugshots?', 'mug shots?',
  'evad(?:e|ed|ing|es)', 'evasive', 'getaways?', 'chas(?:e|es|ed|ing)', 'lay low', 'laying low', 'lie low', 'lying low', 'on your tail', 'on my tail', 'on their tail', 'ride their tail', 'bump them', 'pranksters?', 'speeders?', 'ringleader', 'accomplice', 'hideout', 'respray',
  `(?:lose|lost|losing|shake|shook|outrun|outran|escape|escaped|escaping|ditch|ditched|dodge|dodged|outsmart|flee from|run from|ran from|hide from|hid from|get away from|got away from) (?:the )?(?:${LAW})`,
  `(?:catch|caught|stop|stopped|corner|nab|hunt|tackle|intercept|run down|spin out|box in) (?:down |off )?(?:the |a |an |that |those |some )?(?:suspects?|thie(?:f|ves)|crooks?|criminals?|fugitives?|robbers?|bandits?|joyriders?|burglars?|vandals?|getaway|stolen)`,
  'go(?:ing)? after (?:him|her|them)', 'fined you', 'let off with a warning', 'scanner app', 'walked off by', 'grabbed a bag', 'grabbed (?:a|my|your) bag', 'illini-alert', 'wanted (?:by|dead)', 'most wanted', 'tail (?:him|her|them)', 'cut (?:him|her|them) off', 'on patrol', 'campus patrol', 'patrol shift',
  'kill(?:s|ed|ing|er|ers)?', 'murder\\w*', 'stab(?:s|bed|bing)?', 'guns?', 'gunfire', 'gunshots?', 'weapons?', 'knives', 'knife', 'blood', 'bloody', 'bleeding', 'bombs?', 'bombing', 'arson\\w*', 'sabotag\\w*', 'saboteur', 'intimidat\\w*', 'rampage', 'kidnap\\w*', 'hostages?', 'riots?', 'rioting', 'terror\\w*', 'massacre', 'carnage', 'demolition derby', 'road rage', 'hit[- ]and[- ]run',
  `(?:ran|run|running|runs|drove|drive|driving) (?:${THEM}) (?:over|down|off the road)`, '(?:ran|run|running|runs) over (?:a |the |some )?(?:pedestrians?|people|person|someone|somebody|crowd|cyclists?|riders?|skaters?|squirrels?|dogs?|cats?)', 'mow(?:ed|ing)? down',
  'ram(?:med|ming)', 'ram (?:the|his|her|their|him|her|them|into)', 'drive (?:into|through) (?:the )?crowd', 'wreck(?:ed|ing)? (?:the|his|her|their|someone’s|someone\'s) (?:car|cars|van|truck|shop|store)', 'smash(?:ed|ing)? up', 'trash(?:ed|ing)? (?:the|his|her|their) (?:car|shop|store|house|place)',
  `(?:hurt|hurting|harm|harmed|harming|injure|injured) (?:${THEM}|the (?:${FOE}))`, '(?:are|were|got|been|is) (?:you |they |he |she |anyone |somebody |someone )?(?:hurt|injured)', 'get (?:him|her|them|you|me) hurt', 'violen(?:t|ce)', 'attack(?:s|ed|ing)?', 'revenge', 'payback', 'vendetta', 'threaten\\w*', 'threats?', 'corpses?',
  'shoot(?:ing)? (?:him|her|them|me|you)', 'shot (?:him|her|them|me|you)', 'you(?:’|\')ll pay for', 'make (?:him|her|them|you) pay', 'you(?:’|\')re dead', 'concussion',
].join('|'));

const EXEMPT = /\b(?:fight song|fighting illini|punch (?:bowl|card)|steal(?:ing)? (?:a )?base|scavenger|treasure|chase (?:down )?(?:the )?(?:runaway )?(?:flyers|papers|balloons|leaves|bubbles|rover|kite|time|record|ghost|leader))\b/gi;
const EMOJI = /[👊🤛🤜🥊🔫🔪🗡💣🩸🚓🚔🥷🪓⚔⛓]/u;
const cache = new Map<string, boolean>();

export function roughText(text: string | null | undefined): boolean {
  if (!text || typeof text !== 'string') return false;
  const had = cache.get(text);
  if (had !== undefined) return had;
  const rest = text.replace(HARMLESS, ' ').replace(EXEMPT, ' ');
  const v = EMOJI.test(rest) || MORE.test(rest) || roughWords(rest);
  if (cache.size > 3000) cache.clear();
  cache.set(text, v);
  return v;
}

const norm = (k: unknown) => String(k ?? '').replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
const parts = (s: string) => new RegExp(`(?:^|_)(?:${s})(?:_|$)`);
const ROUGH_ID = parts([
  'fight\\w*', 'brawl\\w*', 'spar', 'sparring', 'boxing', 'boxer', 'melee', 'combat', 'duel', 'knockout', 'knockdown', 'takedown', 'ambush', 'raid', 'raids', 'thug\\w*', 'goon\\w*', 'gang\\w*', 'bouncer', 'bodyguard', 'bully', 'revenge', 'vendetta', 'punch\\w*', 'shove', 'fists?', 'gloves?',
  'thie(?:f|ves)', 'theft', 'steal\\w*', 'stole', 'stolen', 'heist\\w*', 'rob (?:a|an|the|him|her|them|you|me|us|someone|somebody|people|banks?|stores?|shops?)', 'robbed', 'robbing', 'robber\\w*', 'burgl\\w*', 'carjack\\w*', 'jack', 'jacking', 'hijack\\w*', 'joyrid\\w*', 'shoplift\\w*', 'pickpocket\\w*', 'break_?in', 'loot\\w*', 'smuggl\\w*', 'contraband', 'chop_?shop', 'hotwire', 'bandit\\w*', 'mugg\\w*', 'snatch\\w*', 'getaway\\w*', 'repo', 'repossess\\w*', 'crooks?',
  'police', 'cops?', 'pursuit', 'pursue', 'chase', 'chased', 'chasing', 'bounty', 'bounties', 'evade', 'evaded', 'evasion', 'escape', 'escaped', 'busted', 'bust\\d*', 'arrest\\w*', 'wanted', 'stakeout', 'manhunt', 'roadblock', 'fugitive', 'suspect\\w*', 'crime\\w*', 'criminal\\w*', 'bail', 'jail', 'vigilante', 'patrol', 'speeder', 'prankster', 'hideout', 'respray', 'impound', 'siren', 'sirens', 'handcuffs', 'cuffs', 'esc\\d+',
  'hitman', 'assassin\\w*', 'sabotage', 'vandal\\w*', 'arson\\w*', 'extort\\w*', 'rampage', 'carnage', 'kidnap\\w*', 'riot', 'weapons?', 'guns?', 'knife', 'blood', 'bomb', 'ramming', 'hit_and_run', 'road_rage', 'run_?over', 'hurt', 'injur\\w*', 'violence', 'violent', 'attack', 'kill\\w*', 'enemy', 'foe', 'threat\\w*', 'skull', 'destructive',
].join('|'));
const CALM_ID = /(?:^|_)(?:fire_?fight(?:er|ers|ing)?|food_fight|pillow_fight|snowball_fight|water_fight|fight_song|fighting_illini|punch_(?:bowl|card)|fruit_punch|escape_rooms?|help_wanted|wanted_ads|police_station|boxing_day|boxing_up|blood_drive|(?:glue|nail|paint|water|heat)_gun|(?:robot|rover|squirrel|goose|balloon|treasure|scavenger|sunset|gold|disc|dog|paper)_chase|chase_(?:robot|rover|squirrel|goose|balloon|treasure|sunset)|(?:robot|rover|litter|ski|lifeguard|fire|goose)_patrol|jack_o_lantern|knockout_round|spar_k|lost_found)(?=_|$)/g;

export function roughId(id: string | null | undefined): boolean {
  if (!id || typeof id !== 'string') return false;
  const k = norm(id).replace(CALM_ID, '_').replace(/_+/g, '_');
  return ROUGH_ID.test(k);
}
