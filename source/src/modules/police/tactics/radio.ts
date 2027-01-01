import type { Crime } from '../api.ts';
import type { Gender } from '../../characters/api.ts';
import { note } from '../nhome/channel.ts';
import { called } from '../people-cops/speakers.ts';
import { pronouns } from '../people-cops/words.ts';

export interface Scene { street?: string; cross?: string; heading?: string; look: string; mph?: number; where?: string; level: number; gender?: Gender | null }

export const ON_FOOT = 'suspect on foot';

export function compass(vx: number, vz: number) {
  if (Math.hypot(vx, vz) < 1.5) return undefined;
  const i = Math.round(Math.atan2(vx, -vz) / (Math.PI / 4));
  return ['northbound', 'northeast', 'eastbound', 'southeast', 'southbound', 'southwest', 'westbound', 'northwest'][(i + 8) % 8];
}

export function shortStreet(name: string | undefined) {
  if (!name || name.length > 34) return undefined;
  return name.replace(/^(North|South|East|West) (?=\S+ \S)/, (m) => m[0] + ' ').replace(/ Street$/, ' St').replace(/ Avenue$/, ' Ave').replace(/ Drive$/, ' Dr').replace(/ Road$/, ' Rd').replace(/ Boulevard$/, ' Blvd');
}

const CALLSIGNS = ['Waffle 12', 'Unit 4', 'Pretzel 7', 'Unit 21', 'Muffin 9', 'Unit 16', 'Biscuit 3', 'Unit 30'];
export const signOf = (id: number) => CALLSIGNS[Math.abs(id) % CALLSIGNS.length];
export const callsign = (id: number) => { const s = signOf(id); called(s, id); return s; };

const REPORT: Record<Crime, string> = {
  assault: 'scuffle in progress', carjack: 'stolen vehicle', hit_ped: 'pedestrian struck', reckless: 'reckless driver',
  hit_police: 'officer needs assistance', vandalism: 'vandalism complaint', trespass: 'trespasser',
};

export const RADIO = {
  report: ['All units, {what} near {street}. Suspect: {person} in a {look}.', 'Caller reports {what} on {street}. Look for a {look}.', '{what_} near {street}. Who is closest?'],
  copy: ['Copy, rolling now.', 'Copy that. I was just about to eat.', 'On my way. Keep the callers coming.', 'En route. Nobody touch my sandwich.'],
  visual: ['Eyes on the {look}, {heading} on {street}.', 'In pursuit on {street}, {heading}.', 'Visual on the {look}. {Street_}, {heading}.'],
  footVisual: ['There! On foot, {heading} by {street}. Stop!', 'I see the runner near {street}! Hey, you!'],
  chase: [
    '{look_} still {heading} on {street}, about {mph} miles an hour.',
    'Keeping pace with the {look} on {street}.',
    'Still with {him} {heading}. This driver skipped every stop sign since Tuesday.',
    'Doing {mph} on {street}. My coffee is on the ceiling.',
    '{heading_} on {street}. Where is my backup?',
  ],
  turn: ['Turning {heading} onto {street}.', '{She} took {street}, {heading}.', 'Now {heading} on {street}. Somebody saw that coming?'],
  offroad: ['{She} left the road! That is somebody\'s lawn!', 'Suspect off the pavement. Mind the sprinklers.', 'Off-roading in a {look}. Bold choice.'],
  wrongWay: ['Wrong way on {street}! All units watch your front.', '{She} is going against traffic on {street}.'],
  crash: ['Suspect just hit something. Keep the pressure on.', 'Collision on {street}. {She} is still moving!', 'Ouch. That is coming out of {his} deposit.'],
  fast: ['Clocked {him} over {mph}! This one is in a hurry.', 'The {look} is flying at {mph}!'],
  bail: ['Suspect is out of the car, on foot near {street}!', 'Foot pursuit! Foot pursuit on {street}!', '{She} ditched the {look}. Going on foot.'],
  boarded: ['Suspect has a vehicle now: {look}.', '{She} is mobile in a {look}. Update the description.'],
  foot: ['{heading_} on foot near {street}.', 'Still running near {street}. Cardio day came early.', 'Suspect on foot, {heading}. Cut {him} off at the corner!', 'Why is everyone on this campus so fit?'],
  cleared: ['All units, call it off. Officially, this never happened.', 'Stand down. I am writing "suspect left in a hurry" and going to lunch.', 'Break it off. Whoever lost {him} is buying the pretzels.', 'Forget it. Tell the chief {she} was a really tall squirrel.'],
  ram: ['Going in for a love tap!', 'Permission to boop the bumper?', 'Bumper tap coming up. Sorry in advance, insurance!', 'Warming up the nudge. Hold my juice box.'],
  ramHit: ['Nudge delivered! Everybody okay back there?', 'Boop! That is another dent in the budget.', 'Tapped {him}! My air freshener flew off.'],
  ramMiss: ['Missed! I meant to do that.', 'Whoa, {she} moved. Nobody said {she} would move.', 'Let the record show I did not hit anything.'],
  pit: ['Lining up a spin-out. This will be dazzling!', 'Setting up a twirl. Watch and learn!', 'Going for the merry-go-round move!'],
  pitHit: ['Look at {him} twirl! Just like the training video!', 'Nailed it! Somebody write that down!', 'Textbook twirl! I have waited six years for this.'],
  pitMiss: ['Twirl cancelled. Nobody saw that, right?', '{She} wriggled out of it! Rude.', 'That was a practice lunge. Still pursuing.'],
  box: ['Boxed special! Surround the sandwich!', 'Forming the hug. Everybody squeeze gently!', 'Operation Corral is a go!'],
  boxBroken: ['The box is broken! Regroup!', '{She} slipped out of the sandwich!', 'Who left that side open? Oh. That was on purpose.'],
  stopNow: ['This is your last polite request. Pull over!', 'Pull over or I am calling my friends!', 'Stop the car! Do not make this worse!'],
  cutoff: ['I will go round the back!', 'Keep {him} coming, I am circling ahead!', 'Splitting up! You take the long way!'],
  dash: ['Engaging turbo legs!', 'This is what all those stadium stairs were for!', 'Second wind! I found a second wind!', 'Hey! That is not even a sidewalk!'],
  tackle: ['Going in for the big hug!', 'Clear the runway! Officer incoming!', 'I am doing the dive! Watch this!'],
  tackled: ['Got a handful of sleeve!', 'Tag! Is that how tackles work?', 'Gotcha! Mostly gotcha!'],
  whiff: ['Oof! The ground came out of nowhere!', 'I meant to check this grass!', 'Tell my shoes I tried!'],
  vault: ['{She} hopped the fence! Since when do we hop fences?', 'Show-off! I am taking the gate!', 'My knees filed a complaint!'],
  puff: ['Everybody pause! Group breather!', 'Water break! Mandatory water break!', 'Hold on, we are all out of puff!', 'Time out! Since when are there this many corners?'],
  muddle: ['Which way? Everybody pick a different way!', 'Where did {she} go? I was right there!', 'Rendezvous here! Whose idea was the rendezvous?'],
  huff: ['Stitch... in my... side...', 'Go on! I will guard this patch of grass.', 'These are dress shoes!'],
  garage: ['Try the parking garages! Who has change for the meter?', 'Search the decks! I will take the one with shade.'],
  foundFoot: ['Aha! There you are!', 'Found {him}! I want the sticker for this!', 'Peekaboo! Hi! Stop running!'],
  flank: ['Getting out in front of {him}.', 'I will take the lead. Stay close.', 'Moving up ahead to pace {him}.'],
  intercept: ['Cutting across to get ahead at {where}.', 'Taking the side streets. Meet you at {where}.', 'I will head {him} off at {where}.'],
  roadblock: ['Roadblock set on {where}.', '{where_} is blocked ahead. Funnel {him} in.', 'We have cars across {where}.'],
  lose: ['Losing {him}! Which way did {she} go?', '{She} ducked out of sight near {street}.'],
  lost: ['Lost the {look} near {street}, last {heading}.', 'No visual. {look_} last seen {heading} on {street}. Search the area.', 'All units, {look} went missing near {street} going {heading}.'],
  search: ['Nothing on {street}. Checking the next block.', 'Sweeping {heading}. Keep an eye out for the {look}.', 'Any sign of the {look}? ...No? Great.', 'Check the alleys off {street}. Anybody?', 'Has anyone tried looking where {she} actually went?'],
  winding: ['Running out of places to look.', 'One more sweep, then we call it.', 'I think this one got away.'],
  found: ['Got {him} again on {street}!', 'That is our suspect, {heading} on {street}!', 'Reacquired. {Street_}, heading {heading}.'],
  unmasked: ['{She} switched rides! Now in a {look}!', 'New description: same {person}, now in a {look}. Sneaky.'],
  repainted: ['Same driver, new paint! That {look} is the one.', 'Fresh paint does not fool me. Going after the {look}.'],
  shaky: ['{She} keeps cutting corners on me!', 'Where did that turn come from?', 'Hard to stay with this one.'],
  grapple: ['Hold still for one second!', 'We are doing this the silly way, then.', 'I took one wrestling class and I passed it!'],
  floored: ['Oof. That one had some pepper on it.', 'Officer needs a minute!', 'I am fine. Send help. But I am fine.'],
  pinned: ['Suspect is down. In custody.', 'Got {him}. That is enough.', 'Stay down. We are done here.'],
  inside: ['{She} went indoors! Wipe your feet, people.', '{She} went inside. Two officers follow, the rest cover the exits.', 'Suspect entered a building. Officers are going in after {him}.'],
  hall: ['Police! Stop right there!', 'We know you are in here. Come on out.', 'Excuse us, coming through!'],
  winded: ['This has gone on long enough. Units, give it one last push.', 'Fuel is getting low out here.'],
} satisfies Record<string, string[]>;

export type Topic = keyof typeof RADIO;

export function fill(line: string, s: Partial<Scene> & { what?: string }) {
  const vars: Record<string, string | undefined> = {
    street: s.street, heading: s.heading, look: s.look, what: s.what, where: s.cross ?? s.where ?? s.street,
    mph: s.mph ? String(Math.round(s.mph / 5) * 5) : undefined,
  };
  const out = pronouns(line, s.gender).replace(/\{(\w+?)(_?)\}/g, (_, k: string, cap: string) => {
    const v = vars[k.toLowerCase()] ?? '';
    return cap ? v.charAt(0).toUpperCase() + v.slice(1) : v;
  }).replace(/\ba (SUV|ambulance)/, 'an $1');
  return out;
}

const usable = (line: string, s: Scene) =>
  (!/\{street/i.test(line) || !!s.street) && (!/\{heading/i.test(line) || !!s.heading) && (!/\{mph\}/.test(line) || (s.mph ?? 0) >= 10) &&
  (!/\{where/i.test(line) || !!(s.cross ?? s.where ?? s.street)) && !(s.look === ON_FOOT && /\{look/i.test(line));

const PLAIN: Partial<Record<Topic, string>> = {
  report: 'Dispatch to all units, we have a {what} reported.',
  visual: 'I have eyes on the {look}!', footVisual: 'There they are! Stop right there!',
  chase: 'Still right behind the {look}.', turn: 'Suspect is turning!', foot: 'Dispatch, I am in a foot pursuit over here.',
  lost: 'Lost visual on the {look}. Units, search the area.', search: 'Nothing over here yet.', found: 'Found them! All units converge.',
  bail: 'Suspect bailed out and is running!',
};

export class Radio {
  private bags = new Map<string, string[]>();
  private heard = new Map<string, number>();
  private rng: () => number;
  constructor(rng: () => number) { this.rng = rng; }

  due(topic: string, now: number, gap: number) {
    if (now - (this.heard.get(topic) ?? -Infinity) < gap) return false;
    this.heard.set(topic, now);
    return true;
  }

  line(topic: Topic, s: Scene, crime?: Crime) { return note(topic, s, crime, this.pick(topic, s, crime)); }

  private pick(topic: Topic, s: Scene, crime?: Crime) {
    const all: string[] = RADIO[topic], ok = all.filter((l) => usable(l, s)), what = crime ? REPORT[crime] : undefined;
    if (!ok.length) {
      const near = { ...s, street: s.street ?? 'the corner', heading: s.heading ?? 'moving', where: s.where ?? 'the next intersection', mph: Math.max(s.mph ?? 0, 10) };
      return tidy(fill(PLAIN[topic] ?? all[all.length - 1], { ...near, what }));
    }
    let bag = (this.bags.get(topic) ?? []).filter((l) => ok.includes(l));
    if (!bag.length) {
      bag = ok.slice();
      for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(this.rng() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; }
    }
    this.bags.set(topic, bag);
    return tidy(fill(bag.pop()!, { ...s, what }));
  }
}

const tidy = (t: string) => (t.charAt(0).toUpperCase() + t.slice(1)).replace(/suspect on foot/g, 'runner');
