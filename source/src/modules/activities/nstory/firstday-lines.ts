import type { XZ } from '../../../core/data.ts';
import { dist, type Path } from '../graph.ts';
import type { Site, Sites } from '../sites.ts';

export const ABOUT = 'It’s your first day as a transfer student. Meet Casey, your orientation leader, and set out to find your crew on campus.';
export const CALL = 'Hey, transfer student! I’m Casey, your orientation leader. I’m the one in orange!';

export const HELLO = [
  'Casey: There you are! I’m Casey, a senior and your orientation leader.',
  'You: Hi. I just transferred in. It’s my first day and I know nobody.',
  'Casey: You know me now! My job is to help you find your crew here.',
];
export const AGAIN = ['Casey: I’m Casey, your orientation leader. Back for seconds? I love the commitment. Walk with me!'];

export const keepsake = (n: number) => `Casey: Grab that orange I. There are ${n} keepsakes like it.`;

export const goal = (junie: boolean) => junie
  ? ['You: So where do I find a crew?', 'Casey: My friend Junie’s Lost & Found Club needs one more member. I’ll get you there.']
  : ['You: So where do I start?', 'Casey: Help people out, win a few races and make a name for yourself.'];

export const treat = (where: string, cash: boolean) => `Casey: ${cash ? `That $15 is welcome money for ${where}.` : `Let’s get a treat at ${where}.`} Snacks heal and refuel you.`;
export const onward = (where: string) => `Casey: ${where} is this way. Come on!`;
export const after = (junie: boolean) => junie
  ? ['You: What’s the Lost & Found Club like?', 'Casey: Chaotic. Broke. The best people I know. You’ll fit right in.']
  : ['You: I think I’m going to like it here.', 'Casey: Told you. Give it a week and you’ll be giving the tours.'];

export const dare = (drink: boolean, prize: number, given: boolean) => drink
  ? `Casey: Race you! ${given ? 'Here, chug this energy drink.' : 'Chug your energy drink.'} $${prize} if you beat me.`
  : `Casey: Race you! Hold Shift to sprint. $${prize} if you beat me.`;
export const DRANK = 'Casey: Feel that? Your stamina barely drops now. Go, go, go!';
export const GO = 'Casey: No drink? Brave. Go, go, go!';
export const GO_PLAIN = 'Casey: Ready, set, go!';
export const won = (prize: number) => `Casey: You beat me! $${prize}, as promised.`;
export const LOST = 'Casey: Four years of practice. You’ll get me next time.';
export const GIFT = 'Casey: Take an energy drink for later. It’s in your backpack on your phone (P).';
export const SPARE = 'Casey: Here’s a spare energy drink. Use it from your backpack on your phone (P).';

const SIGHTS: Record<string, string> = {
  'Illini Union': 'Up ahead is the Illini Union. It has a bowling alley in the basement!',
  'Foellinger Auditorium': 'That’s Foellinger Auditorium. The dome has 396 bulbs and a pineapple on top.',
  'Lincoln Hall': 'That’s Lincoln Hall. Rub Lincoln’s nose inside for luck on exams.',
  'Alma Mater': 'That’s Alma Mater. Everyone gets a graduation photo with her.',
  'English Building': 'That’s the English Building. Legend says it has a ghost. I walk fast here.',
  'Illini Union Bookstore': 'That’s the Illini Union Bookstore. People lined up here for a squishy toy.',
};

export interface Sight { name: string; at: XZ;   s: number; line: string }

export const the = (n: string) => (/(union|building|library|center|centre|auditorium|stadium|museum|armory|observatory|institute|bookstore|fountain|tower|arboretum)$/i.test(n) && !/^the /i.test(n) ? `the ${n}` : n);

function lineFor(s: Site) {
  if (SIGHTS[s.name]) return `Casey: ${SIGHTS[s.name]}`;
  if (s.grounds) return `Casey: This is ${the(s.name)}. Remember it, it’s where everyone meets up.`;
  const first = s.fact?.split(/(?<=[.!?])\s/)[0];
  return first && first.length < 90 ? `Casey: ${first}` : `Casey: That’s ${the(s.name)}. A good landmark if you ever get lost.`;
}

export function sightAlong(sites: Sites, way: Path, skip?: string): Sight | null {
  let best: Sight | null = null, top = -Infinity;
  const consider = (site: Site, fame: number) => {
    if (site.name === skip) return;
    for (let s = Math.min(4, way.length); s <= way.length; s += 6) {
      const q = way.sample(s), ahead = way.sample(s + 8).at, l = dist(q.at, ahead) || 1, d = dist(q.at, site.center) || 1;
      const gap = Math.max(0, d - site.size), facing = ((ahead[0] - q.at[0]) * (site.center[0] - q.at[0]) + (ahead[1] - q.at[1]) * (site.center[1] - q.at[1])) / (l * d);
      if (gap > (site.known ? 150 : 60)) continue;
      const score = fame + (site.grounds ? -10 : facing * 25) - gap * 0.3 - s * 0.1;
      if (score > top) { top = score; best = { name: site.name, at: site.center, s, line: lineFor(site) }; }
    }
  };
  for (const l of sites.landmarks) if (dist(l.center, way.sample(way.length / 2).at) < way.length / 2 + 250) consider(l, (l.known ? 60 - (l.rank ?? 0) : 10) + (SIGHTS[l.name] ? 15 : 0));
  if (!best) for (const b of sites.buildingsAround(way.sample(way.length / 2).at, 0, Math.max(60, way.length / 2), /./, 8, (b) => !!b.name)) consider(b, 0);
  return best;
}

export const findWay = (where: string, junie: boolean) => junie
  ? `Junie’s club is out by ${where}. My friend Theo will meet you there. Press M for the map.`
  : `Last lesson! My friend Theo is at ${where}, guarding snacks. Press M to find the way.`;
export const takeRideBlind = (what: string, where: string) => `Take my ${what} to ${where}. My friend Theo is waiting near Junie’s club.`;
export const MIDWAY = 'Casey told me about you, new kid! I’m by the finish.';
export const LAST = 'Nearly there! Junie’s pink car is just past Theo.';
export const farewell = (quick: boolean, map: boolean): [string, string] => ['Theo',
  `${quick ? 'I’m Theo. Nice speed!' : 'I’m Theo. You made it!'} Go join Junie’s club.${map ? ' M is the map.' : ''} More to do is on your phone (P).`];

export const TALK = 'Talk to Casey', WAIT = 'Wait here, Casey', WALK = 'Walk with me, Casey';
export const WITH = 'Casey, orientation leader, is with you';
export const WAITING = 'Casey is waiting at ';
export const waitingAt = (place: string) => `${WAITING}${place}`;
export const getDown = (kind: string) => `${kind === 'bike' || kind === 'scooter' ? `Hop off your ${kind}` : 'Get out of the car'} (F) and meet Casey`;
export const GO_BACK = 'Meet Casey, your orientation leader';
export const POST = 'the orientation spot', FINISH = 'the finish line', RIDE = 'her ride';

export const BACK = 'Casey: Welcome back! I’m Casey, your orientation leader. Ready to walk?';
export const BACK_WAITING = 'Casey: Welcome back! I’m Casey, your orientation leader. I’ll keep waiting here until you’re ready.';
export const sentOff = (place: string) => `Casey: Sure thing! I’ll wait for you at ${place}. Come back whenever you like.`;
export const wandered = (place: string) => `Casey: Going exploring? I’ll wait for you at ${place}.`;
export const droveOff = (place: string) => `Casey: Have a nice ride! I’ll wait for you at ${place}.`;
export const fellBehind = (place: string) => `Casey: You’re fast! I’ll wait for you at ${place}.`;
export const waitOutside = (place: string) => `Casey: I’ll wait for you outside at ${place}.`;
export const waitAtFinish = (place: string) => `Casey: I’ll wait for you at ${place}.`;
export const REJOIN = [
  'Casey: There you are! Let’s keep going.',
  'Casey: I knew you’d be back. This way!',
  'Casey: Ready when you are. Let’s walk!',
];
export const CHAT = [
  'Casey: I got lost on my first day too. It led me to the best pizza on campus.',
  'Casey: Say hi to someone today. That’s how most friendships start here.',
  'Casey: I love this walk. It feels like the first day of summer.',
  'Casey: If you need a study spot, try the library in the morning.',
  'Casey: You’re doing great. You already look like you belong here.',
  'Casey: My orange shirt is so you can find me. It works every time.',
];
export const KEEPSAKE_FOUND = 'Casey: Nice find! That keepsake looks good on you.';
export const ANSWERS = [
  'Casey: I’m a senior. I lead orientation because it made me feel at home.',
  'Casey: Clubs are a great way to meet people. Try one this week!',
  'Casey: Coffee keeps you going, and a good snack helps too.',
  'Casey: Want to look around on your own? Just ask me to wait here.',
  'Casey: Ask me anything. I know every shortcut on this side of campus.',
];
export const WAITING_ANSWER = 'Casey: I’m happy here. Say the word and we’ll walk on.';

export const THEO_MAP = 'Not sure of the way? Press M to open the map.';
export const theoWay = (where: string) => `I’m Theo, and I’m waiting at ${where} with snacks. Press M to find the way.`;
export const theoRide = (what: string) => `Casey left an orange ${what} for you. Hop on and follow the route to me.`;
export const theoOff = (car: boolean, par: string, prize: number) => `${car ? 'Go!' : 'Go! Hold Shift for speed.'} Tokens pay. Beat ${par} for $${prize} more!`;
export const THEO_LAST = 'Last stretch! I’m doing the welcome dance.';
export const THEO_LAST_JUNIE = 'Nearly there! Junie’s pink car is just past me.';
export const THEO_MIDWAY = 'I’m practicing my wave. See you soon!';
export const theoNote = (text: string) => text.replace('Your route leads to Theo.', 'Your route leads to me.');
