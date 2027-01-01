import { type Anim, firstName, type Gender, nameFor } from '../../../../characters/api.ts';
import type { VehicleKind } from '../../../../vehicles/api.ts';
import type { Icon } from '../../../icons.ts';
import type { Setting } from '../contract.ts';
import { type Namer } from '../../persona.ts';

export const tint = (p: string) => (/^(Illini|Illinois)/.test(p) ? p : p.toLowerCase());
export const fill = (t: string, w: Record<string, string>) => t.replace(/\{(\w+)\}/g, (m, k: string) => w[k] ?? m);

export interface LostTale {
  id: 'forgot' | 'trail' | 'fob';
  like: Setting[];
  title: string; pitch: string;
  intro: string[]; greet: string[];
    vague: string[];
    leads: string[];
    tells: string[];
  clue?: string; icon: Icon;
  found: string[]; handover: string;
}

export const LOST: LostTale[] = [
  {
    id: 'forgot', like: ['library', 'class', 'lab', 'office'], title: 'Where did I park?', pitch: 'ask around for a forgotten car', icon: 'search',
    intro: ['{c} pulled an all-nighter at {p} and lost a whole {car}. Go help look.', '{c} walked out of {p} with a degree’s worth of facts and no idea where the {car} is.'],
    greet: ['I remember parking. I just don’t remember the parking part.', 'Good news: I own a car. Bad news: geography.'],
    vague: ['I think I came from the {d}. Or that was a dream about the {d}.', 'People around here might have seen me. I was singing.'],
    leads: ['Ask around'],
    tells: ['That {paint} {car}? Yeah, the driver was yawning so hard. It’s off {d}, {n}.', 'Oh, that one! They locked it four times to be sure. Head {d}. It’s {n}.'],
    found: ['That’s my car! I was about to look there.', 'My baby! You look exactly how I forgot you.'],
    handover: 'Write down where you leave it. For me. Please.',
  },
  {
    id: 'trail', like: ['arts', 'cafe', 'dorm', 'greek', 'home'], title: 'Follow the trail', pitch: 'follow what the owner dropped', icon: 'book', clue: 'page',
    intro: ['{c} lost the {car} near {p}, but dropped half a notebook on the walk over. Follow the pages.', '{w} backpack was open all the way from the {car} to {p}. Handy, for once.'],
    greet: ['My notes blew everywhere. On the plus side: breadcrumbs!', 'I should zip my bag. But then where would the adventure be?'],
    vague: ['The first page is somewhere {d} of here. I saw it flutter.', 'Follow my notes. Don’t read page six.'],
    leads: ['page'],
    tells: ['“Remember where you parked.” Underlined twice. The next one blew in from the {d}.', 'A doodle of a car and an arrow. More pages off {d}.', '“Buy a zipper.” The trail goes on {d}.', 'Half a grocery list: eggs, confidence. Keep going {d}.'],
    found: ['You found it! And my homework!', 'Detective work! Keep the notes. Actually, don’t.'],
    handover: 'If you see any more pages, they’re the wind’s now.',
  },
  {
    id: 'fob', like: ['sport', 'food', 'shop', 'green'], title: 'Honk if you hear me', pitch: 'track a car down with its key fob', icon: 'parking',
    intro: ['{c} can’t find the {car} after stopping at {p}. The key fob still works, sort of.', 'Everyone parked near {p} today and {c} lost track of the {car}. Take the fob and listen.'],
    greet: ['Here’s the fob. The battery’s moody, like me.', 'Press the button and follow the honk. It’s basically sonar.'],
    vague: ['I heard a faint beep off to the {d}. I think.', 'Last thing I remember is walking a long way from the {d}.'],
    leads: [], tells: [],
    found: ['The honk led us home!', 'Never doubt the fob.'],
    handover: 'Bring the fob back too. I’ve grown attached.',
  },
];

export const SELLERS = ['Valet Vince', 'Nosy Nora', 'Gary'];
export const sellerNamer: Namer = (g, s, used) => firstName(g, s, SELLERS.filter((n) => !used.has(n)));
export const SELL = ['Psst. I know where every car on this block is. For a cut.', 'Looking for a car? I keep notes. Notes cost money.'];
export const SOLD = ['Pleasure doing business. It’s right over there.', 'Marked it for you. Tell no one about my notebook.'];

export interface BoxedTale {
  id: 'tailgate' | 'movein' | 'shoot';
  like: Setting[];
  title: string; pitch: string;
  intro: string[]; greet: string[];
    crowd: string;
    blockers: VehicleKind[]; paints: string[];
  props: string[][];
    poses: [Anim, string][];
  note: string;
  sorry: string[]; wrong: string[];
  cheer: string[]; wince: string[];
  handover: string;
}

export const BOXED: BoxedTale[] = [
  {
    id: 'tailgate', like: ['sport', 'greek', 'green'], title: 'Tailgate trap', pitch: 'get a car out of a tailgate', crowd: 'tailgaters',
    intro: ['A tailgate sprang up around {w} {car} by {p}. It’s boxed in and smells of burgers.', '{c} parked by {p} before the game. Now the {car} is part of the tailgate.'],
    greet: ['I left for ten minutes and came back to a festival.', 'Someone is using my bumper as a condiment shelf.'],
    blockers: ['pickup', 'sedan', 'hatchback'], paints: ['#e8621c', '#1d3461', '#e8e8e8'],
    props: [['prop_grill_park_charcoal'], ['prop_table_picnic_wood', 'prop_front_picnic_table']],
    poses: [['dance', 'dancing like nobody’s watching'], ['cheer_pump', 'pumping their fists'], ['clap', 'clapping nonstop']],
    note: 'Gone to party. I’m the one {x}.',
    sorry: ['That’s my truck? I thought it was a goalpost. Moving!', 'Oops! I’ll move it. Want a hot dog for the road?'],
    wrong: ['Not mine! I came on a unicycle.', 'I’m just here for the burgers.'],
    cheer: ['Look at that parking!', 'Ten out of ten!'], wince: ['Ooh, that’s gonna buff out. Maybe.', 'Flag on the play!'],
    handover: 'We’re out! Best play of the whole game.',
  },
  {
    id: 'movein', like: ['dorm', 'home'], title: 'Move-in mayhem', pitch: 'free a car on move-in day', crowd: 'movers',
    intro: ['It’s move-in day at {p} and {w} {car} is walled in by vans.', 'Half the freshman class unloaded around {w} {car} at {p}. Dig it out?'],
    greet: ['Everyone brought a minifridge. Everyone.', 'I’ve counted nine lava lamps and zero exits.'],
    blockers: ['van', 'hatchback', 'sedan'], paints: ['#d8dadd', '#7a2a2a', '#4d6b53'],
    props: [['prop_sl_boxes', 'prop_box'], ['prop_sl_boxes', 'prop_box'], ['prop_chair_adirondack']],
    poses: [['phone_call', 'chatting on the phone'], ['hands_on_hips', 'standing with hands on hips'], ['film', 'filming a dorm tour']],
    note: 'Back in 5. Find me, I’m {x}.',
    sorry: ['So sorry! One more box. Kidding, I’m moving now.', 'My bad! I got lost carrying a beanbag.'],
    wrong: ['Not my van. I’m emotionally attached to a different van.', 'I don’t drive. I just carry lamps.'],
    cheer: ['Smooth! Can you move my couch next?', 'Whoa, nice driving!'], wince: ['Careful, my lamp collection!', 'That sounded expensive!'],
    handover: 'Free at last. I’m never moving again.',
  },
  {
    id: 'shoot', like: ['arts', 'food', 'cafe', 'shop', 'class'], title: 'Cut! Move that car', pitch: 'rescue a car from a film shoot', crowd: 'film crew',
    intro: ['A student film crew took over the street by {p}, with {w} {car} in the middle of the shot.', '{w} {car} got cast in a student film at {p} without asking. It’s boxed in.'],
    greet: ['They said my car has “great presence”. I want it back.', 'This is take forty. Of a car. Parked.'],
    blockers: ['van', 'sedan', 'sports'], paints: ['#22252a', '#eeeeee', '#5c6168'],
    props: [['prop_sl_crates', 'prop_box'], ['prop_traffic_cone']],
    poses: [['film', 'filming everything'], ['phone_call', 'chatting on the phone'], ['hands_on_hips', 'standing with hands on hips']],
    note: 'On set. I’m the one {x}.',
    sorry: ['Fine, I’ll move. But you’re ruining my vision.', 'Cut! Okay, okay, moving the van.'],
    wrong: ['I’m only the boom operator.', 'Not mine. I’m method acting as a pedestrian.'],
    cheer: ['Did we get that?! Print it!', 'One take! Incredible!'], wince: ['Keep rolling, this is cinema!', 'That’s coming out of the budget!'],
    handover: 'And scene. Thanks for the rescue.',
  },
];

export const NAMES = ['Jules', 'Sam', 'Nico', 'Bea', 'Kofi', 'Lena', 'Ravi', 'Tess', 'Marco', 'Ivy'];
export const witnessNamer: Namer = (g, s, used) => firstName(g, s, NAMES.filter((n) => !used.has(n)));
export const witnessName = (g: Gender, n: string, used: readonly string[]) => nameFor(g, n, n, NAMES.filter((q) => !used.includes(q)));
