import type { Appearance } from '../../../../characters/api.ts';
import { seedFor, wear, type Look } from '../../../packs/jobs/people.ts';
import type { Rng } from '../../../packs/jobs/roads.ts';
import { pick } from '../../../sites.ts';
import type { Lines, Place } from '../api.ts';
import { fireRoleAt } from '../people.ts';

export const VARIANTS = ['kitchen', 'dorm', 'roof', 'nextdoor', 'lab'] as const;
export type Variant = (typeof VARIANTS)[number];

interface Tale { who: string; here: string; bye: string; call: string }
export interface Script {
  title: string; goal: string; advice: string;
  good: readonly string[]; bad: readonly string[];
  won: string; lost: string; spread: string; clear: string;
  look: Partial<Appearance>;
  tales: readonly Tale[];
}

export const SCRIPTS: Record<Variant, Script> = {
  kitchen: {
    title: 'Kitchen fire', goal: 'Stop the kitchen fire climbing', advice: 'Save the grease bin and soak above the blaze',
    good: ['My fryer lives to fry another day!', 'Beautiful. That’s how I wish I cooked.'],
    bad: ['It’s climbing! Like my rent!', 'Not the good grease!'],
    won: 'Grease bin cooled', lost: 'Grease bin flared!', spread: 'Fire climbing!', clear: 'Put out the kitchen blaze',
    look: { outfit: 'staff', occupation: 'food_service' },
    tales: [
      { who: 'Line cook', call: 'Kitchen fire at {p}!', here: 'The recipe said “flambé.” It didn’t say stop.', bye: 'Free appetizers for life. Cold ones.' },
      { who: 'Shift manager', call: 'Smoke pouring out of {p}!', here: 'I turned my back for one health inspection!', bye: 'We’re rebranding as a salad bar.' },
      { who: 'Head chef', call: 'Grease trouble at {p}!', here: 'I invented extra-crispy. Too crispy.', bye: 'Tonight’s special is whatever’s left.' },
    ],
  },
  dorm: {
    title: 'Dorm fire', goal: 'Cut off the fire on this floor', advice: 'Soak the next room over before you fight the big blaze',
    good: ['You saved my mini fridge!', 'My roommate owes you a pizza.'],
    bad: ['That was my poster collection!', 'It’s going door to door!'],
    won: 'Hallway held', lost: 'Fire in the hallway!', spread: 'Next room caught!', clear: 'Put out the blaze',
    look: { outfit: 'student' },
    tales: [
      { who: 'RA', call: 'Fire running down a floor at {p}!', here: 'Someone microwaved a fork. For science.', bye: 'I’m banning forks. And microwaves.' },
      { who: 'Freshman', call: 'Dorm fire at {p}!', here: 'The hot plate was only mostly illegal.', bye: 'Please don’t tell my mom. Or housing.' },
      { who: 'RA', call: 'Flames on one floor of {p}!', here: 'Twelve candles. One scented “Finals Week.”', bye: 'Floor meeting tonight. Mandatory.' },
    ],
  },
  roof: {
    title: 'House fire', goal: 'Keep the fire out of the roof', advice: 'The small fire by the attic is headed for the roof. Hit it first!',
    good: ['My roof! My beautiful, leaky roof!', 'You just saved me a fortune in shingles.'],
    bad: ['Well, now I have a skylight.', 'There goes the attic!'],
    won: 'Roof saved', lost: 'Roof caught fire!', spread: 'Fire in the rafters!', clear: 'Finish off the bedroom blaze',
    look: { outfit: 'casual' },
    tales: [
      { who: 'Homeowner', call: 'Fire heading for the roof at {p}!', here: 'I tried to dry my socks in the toaster.', bye: 'From now on, damp socks only.' },
      { who: 'Tenant', call: 'House fire at {p}!', here: 'One power strip. Nine space heaters.', bye: 'The landlord’s gonna love this.' },
      { who: 'Homeowner', call: 'Smoke in the attic at {p}!', here: 'Indoor s’mores. I regret nothing. Some things.', bye: 'Thanks! Want a slightly warm marshmallow?' },
    ],
  },
  nextdoor: {
    title: 'Spreading house fire', goal: 'Stop the front heading next door', advice: 'Two fires. Stop the one creeping toward the neighbours',
    good: ['The neighbours will never know. Probably.', 'Crisis next door averted!'],
    bad: ['Oh no. Gary’s gonna bring this up for years.', 'It jumped the fence!'],
    won: 'Next door saved', lost: 'Fire jumped next door!', spread: 'Fire spreading!', clear: 'Finish off the front bedroom',
    look: { outfit: 'casual' },
    tales: [
      { who: 'Homeowner', call: 'Fire at {p}, heading next door!', here: 'I was welding a birdhouse. Indoors.', bye: 'Gary still has my ladder, by the way.' },
      { who: 'Neighbour', call: 'Flames spreading at {p}!', here: 'Their leaf blower met their candle shop.', bye: 'I’m moving my gnome collection anyway.' },
      { who: 'Homeowner', call: 'Two fronts burning at {p}!', here: 'The DIY sauna got a little ambitious.', bye: 'Back to regular, unheated rooms.' },
    ],
  },
  lab: {
    title: 'Lab mishap', goal: 'Contain the reaction', advice: 'Ignore the smoky office. Shut down the unstable experiment first',
    good: ['Hypothesis confirmed: water works.', 'Peer review will never hear of this.'],
    bad: ['Fascinating! Terrible, but fascinating.', 'That result is… reproducible.'],
    won: 'Reaction contained', lost: 'Reaction escaped!', spread: 'Reaction spreading!', clear: 'Put out the last of it',
    look: { outfit: 'staff', occupation: 'researcher' },
    tales: [
      { who: 'Grad student', call: 'Lab mishap at {p}!', here: 'My advisor said to “push the boundaries.”', bye: 'Can I cite you in my thesis?' },
      { who: 'Professor', call: 'Something’s gone pop at {p}!', here: 'In theory this was impossible.', bye: 'Splendid. Same experiment tomorrow?' },
      { who: 'Lab tech', call: 'Runaway experiment at {p}!', here: 'I mixed the blue one with the other blue one.', bye: 'I’m labelling everything. Twice.' },
    ],
  },
};

const script = (v: Variant, p: Place): Script => (v === 'dorm' && p.setting === 'apartments' ? { ...SCRIPTS.dorm, ...FLATS } : SCRIPTS[v]);
const fill = (t: string, p: Place, or: string) => { const s = t.replace('{p}', p.name); return s.length < 80 ? s : or; };

export function linesOf(v: Variant, p: Place, rng: Rng, more: Partial<Lines> = {}): Lines {
  const S = script(v, p), t = pick(S.tales, rng);
  return { title: S.title, goal: S.goal, advice: S.advice, who: t.who, here: t.here, bye: t.bye,
    call: fill(t.call, p, `${S.title}! Get moving!`), go: fill('Race to {p}', p, 'Race to the fire'), ...more };
}

export const DORM_ROOMS = ['Popcorn blaze', 'Room next door', 'Study lounge', 'End of the hall'];
export const FLAT_ROOMS = ['Candle blaze', 'Flat next door', 'Corner flat', 'End unit'];

export const FLATS: Partial<Script> = {
  title: 'Apartment fire', goal: 'Cut off the fire along this floor', advice: 'Soak the flat next door before you fight the big blaze',
  good: ['You saved my record collection!', 'Best thing that’s happened in this building.'],
  bad: ['There goes my security deposit!', 'It’s spreading down the hall!'],
  spread: 'Next flat caught!', look: { outfit: 'casual' },
  tales: [
    { who: 'Resident', call: 'Fire running along a floor at {p}!', here: 'Forty scented candles. The scent was “Panic.”', bye: 'I’m switching to plug-in air fresheners.' },
    { who: 'Super', call: 'Apartment fire at {p}!', here: 'I fixed that wiring with a twist tie.', bye: 'Rent’s going up anyway.' },
  ],
};

export function callerOf(v: Variant, p: Place, who?: string): Look {
  const S = script(v, p), role = who || S.tales[0].who;
  return wear({ ...S.look, seed: seedFor(`${p.name}:${v}`) }, { role: fireRoleAt(role, p), name: role });
}

export const scriptOf = (v: Variant, p: Place, who?: string): Script => ({ ...script(v, p), look: callerOf(v, p, who) });

export function labRooms(name: string): readonly [string, string, string, string] {
  if (/comput|siebel|electr|everitt/i.test(name)) return ['Smoky office', 'Overclocked server', 'Server rack', 'Robotics lab'];
  if (/physic|loomis|material|engineer|mechan/i.test(name)) return ['Smoky office', 'Plasma rig', 'Magnet lab', 'Wind tunnel'];
  if (/chem|noye|roger adams/i.test(name)) return ['Smoky office', 'Bubbling fume hood', 'Solvent store', 'Mixing lab'];
  if (/life|bio|natural|plant|morrill|burrill|turner|madigan|mumford/i.test(name)) return ['Smoky office', 'Runaway incubator', 'Specimen lab', 'Growth chamber'];
  return ['Smoky office', 'Science fair volcano', 'Supply closet', 'Demo lab'];
}
