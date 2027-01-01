import { firstName } from '../../../characters/api.ts';
import type { Icon } from '../../icons.ts';
import type { Cargo } from '../../njobs/veocargo.ts';
import { type Namer } from '../persona.ts';

export const KINDS = ['fragile', 'rival', 'detour', 'relay', 'scatter', 'melt'] as const;
export type Kind = (typeof KINDS)[number];

export interface Errand {
  kind: Kind;
    item: Cargo;
    what: string;
  title: string;
  start: string; mid: string; fast: string; late: string;
    ouch: string[];
    gauge?: string;
  stops?: { what: string; ask: string; thanks: string; icon: Icon }[];
  rival?: { name: string; shirt: string; taunt: string[]; beaten: string; gloat: string };
}

export const ERRANDS: readonly Errand[] = [
  { kind: 'fragile', item: 'cake', what: 'the club cake', title: 'Cake under pressure', gauge: 'Cake',
    start: 'My club’s three-layer cake is on your rack. Keep it layered!', mid: 'Is it still a cake? Don’t answer. Just ride.',
    fast: 'Not a crumb out of place! I almost don’t want to eat it. Almost.', late: 'It’s more of a cake dip now. We’ll call it artisanal.',
    ouch: ['I felt that in my frosting!', 'Gentle! That cake has a mortgage.'] },
  { kind: 'rival', item: 'laptop', what: 'Robin’s laptop', title: 'Demo showdown',
    start: 'Dash wants my demo slot! Get my laptop here before Dash does.', mid: 'Dash has been warming up since Tuesday. Go go go!',
    fast: 'First slot is ours! Now it wants to install updates.', late: 'Dash went first. Their demo was a spreadsheet. A smug one.',
    ouch: ['Easy! My whole semester’s on there.'],
    rival: { name: 'Dash', shirt: '#8a4dff', taunt: ['Is that thing even charged?', 'See you at the podium. From the audience.', 'Nice rack. Shame about the rider.'], beaten: 'My chain slipped. Obviously.', gloat: 'Better luck next semester!' } },
  { kind: 'detour', item: 'pencil', what: 'the lucky pencil', title: 'Exam-day scramble',
    start: 'Forgot my lucky exam pencil. It’s on your rack. Hurry!', mid: 'That pencil got me through chemistry. I mostly held it.',
    fast: 'Pencil in hand, and early! I may actually study.', late: 'Got it. I’ll tell my professor the pencil was commuting.',
    ouch: ['Careful, you’ll knock the luck out!'],
    stops: [{ what: 'the calculator', ask: 'Ooh, {f} has my calculator by {p}. Swing past if you can!', thanks: 'Calculator! Now I can be wrong with decimals.', icon: 'bolt' }] },
  { kind: 'relay', item: 'keys', what: 'the spare keys', title: 'Locked out twice',
    start: 'I’m locked out. The keys are on your rack, but I need my ID too!', mid: 'These are the spare keys. I lost the spare spares.',
    fast: 'Keys and ID! Wait. This is my roommate’s door.', late: 'Thanks! I’ve named every brick by this door.',
    ouch: ['Don’t lose those too!'],
    stops: [{ what: 'the ID card', ask: '{f} has my ID by {p}.', thanks: 'That’s my ID! Ignore the photo.', icon: 'bag' }, { what: 'a visitor pass', ask: 'Or {f} can lend a visitor pass by {p}.', thanks: 'A visitor pass. I’m a guest in my own home.', icon: 'check' }] },
  { kind: 'scatter', item: 'pencil', what: 'Robin’s speech', title: 'Speech in the wind', gauge: 'Cue cards',
    start: 'My speech blew all over campus! Grab the cue cards on your way.', mid: 'Card nine is just “pause for laughter”. Very important.',
    fast: 'Every card! Well, enough cards. I’ll improvise the verbs.', late: 'I’ll wing it. How hard can a toast for a goldfish be?',
    ouch: ['Whoa! Hold on to those cards!'] },
  { kind: 'melt', item: 'cake', what: 'the ice cream cake', title: 'Meltdown', gauge: 'Frozen',
    start: 'Ice cream cake on your rack! It’s melting as we speak.', mid: 'Is it dripping? Tell me it’s not dripping.',
    fast: 'Still frozen! You’re an ice-cold legend.', late: 'It’s soup now. Birthday soup. Grab a straw.',
    ouch: ['It’s sloshing! Cakes shouldn’t slosh!'],
    stops: [{ what: 'a bag of ice', ask: '{f} has a bag of ice by {p} if it starts to drip.', thanks: 'Refrozen! Science is beautiful.', icon: 'food' }] },

  { kind: 'fragile', item: 'laptop', what: 'the science project', title: 'Handle with care', gauge: 'Project',
    start: 'My volcano project’s in that bag. It’s already fizzing!', mid: 'If it erupts, tell people that was the plan.',
    fast: 'Intact! The judges will fear this volcano.', late: 'Well. Now it’s a project about earthquakes.',
    ouch: ['The magma! Mind the magma!', 'That was a tectonic event!'] },
  { kind: 'rival', item: 'keys', what: 'the trophy case key', title: 'Trophy dash',
    start: 'Vic’s racing you to claim the trophy! The case key’s on your rack.', mid: 'Vic polishes that trophy in their dreams. Don’t let it happen!',
    fast: 'The trophy is ours! It’s heavier than my GPA.', late: 'Vic got there first. We’ll win it back. Eventually. Maybe.',
    ouch: ['Keep that key safe!'],
    rival: { name: 'Vic', shirt: '#e8452c', taunt: ['I’ve already engraved my name!', 'Pedal faster, rookie!', 'Is this a race or a parade?'], beaten: 'I demand a recount. Of a race.', gloat: 'Polish looks good on me!' } },
  { kind: 'detour', item: 'laptop', what: 'the film reel', title: 'Premiere panic',
    start: 'My student film premieres soon and it’s on that laptop. Ride!', mid: 'Spoiler: the butler did it. There’s no butler.',
    fast: 'In time for the opening credits! They’re nine minutes long.', late: 'We missed the trailers. Those were my other films.',
    ouch: ['That’s the only copy!'],
    stops: [{ what: 'the popcorn', ask: '{f} popped popcorn for the premiere by {p}. Worth a detour?', thanks: 'Popcorn secured. Now it’s cinema.', icon: 'food' }] },
  { kind: 'relay', item: 'cake', what: 'the potluck pie', title: 'Potluck relay',
    start: 'Potluck emergency! The pie’s on your rack. We need one more dish.', mid: 'I signed up to bring “vibes”. They said no.',
    fast: 'Pie and a side! I’m the hero of the potluck.', late: 'Fashionably late. The napkins are gone, though.',
    ouch: ['Not the pie!'],
    stops: [{ what: 'the salad', ask: '{f} made a salad, waiting by {p}.', thanks: 'Salad! People will think I’m healthy.', icon: 'food' }, { what: 'the lemonade', ask: 'Or grab {f}’s lemonade by {p}.', thanks: 'Lemonade! Slightly shaken, very stirred.', icon: 'coffee' }] },
  { kind: 'scatter', item: 'keys', what: 'the scavenger list', title: 'Scavenger sprint', gauge: 'Clues',
    start: 'Club scavenger hunt! Grab the clues along the way and bring them in.', mid: 'One clue just says “look harder”. Thanks, treasurer.',
    fast: 'We cracked the hunt! The prize is a coupon. Glorious.', late: 'Half a hunt is still a hunt. A short one.',
    ouch: ['Eyes on the path, detective!'] },
  { kind: 'melt', item: 'laptop', what: 'the dying laptop', title: 'Two percent', gauge: 'Battery',
    start: 'That laptop has my thesis and almost no battery. Hurry!', mid: 'Is the screen dimming? I can hear it dimming.',
    fast: 'One percent left and we’re here! Plugging in now.', late: 'It died. Did I save? I want to say I saved.',
    ouch: ['Don’t jostle the battery!'],
    stops: [{ what: 'a power bank', ask: '{f} has a power bank by {p}. Detour if you’re nervous!', thanks: 'Charging! I can breathe again.', icon: 'bolt' }] },
];

export const FRIENDS = ['Jules', 'Sam', 'Nico', 'Bea', 'Kofi', 'Lena'];
export const friendNamer: Namer = (g, s, used) => firstName(g, s, FRIENDS.filter((n) => !used.has(n)));

export const CROWDS: readonly { name: string; warn: string; lines: string[] }[] = [
  { name: 'Class change', warn: 'Class just let out on the short way!', lines: ['Whoa, bike!', 'On your left? My left?', 'I’m late too!'] },
  { name: 'Tour group', warn: 'A campus tour is clogging the short way.', lines: ['And on your right, a blur!', 'Is that bike on the tour?', 'Walk backwards, they said.'] },
  { name: 'Club fair', warn: 'The club fair spilled onto the short way.', lines: ['Sign our petition!', 'Join the juggling club!', 'Free kazoo?'] },
  { name: 'Fun run', warn: 'There’s a fun run on the short way.', lines: ['This is not fun!', 'Share the path!', 'My knees!'] },
];

export const fill = (t: string, p: string, f: string) => t.replaceAll('{p}', p).replaceAll('{f}', f);
