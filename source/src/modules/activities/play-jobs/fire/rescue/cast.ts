import { decideGender, personaOf, roleGender, type Recurring } from '../../../../characters/api.ts';
import { namedGender, part, type Part as Cast } from '../../../packs/jobs/people.ts';
import type { Rng } from '../../../packs/jobs/roads.ts';
import { pick } from '../../../sites.ts';
import type { Lines, Place, Setting, VictimSpec } from '../api.ts';
import { recurringNames, trappedRole } from '../people.ts';

export type Variant = 'door' | 'cook' | 'driver' | 'roof' | 'pair';

export interface Part {
  cast: Cast;
  thanks: string; alone: string; plea: string;
  escape: string;
}

type Who = [name: string, role: string, more: Partial<Recurring>];

const castOf = (cast: Who[]): Who[] => cast.map(([name, role, more]) => [personaOf({ name, role, gender: more.gender, seed: `fire-rescue-${name}` }).name, role, more]);

const FOLK = castOf([
  ['Maya', 'Sophomore', { outfit: 'student' }], ['Dev', 'Junior', { outfit: 'student' }],
  ['Priya', 'Grad student', { outfit: 'student' }], ['Otis', 'Neighbor', { outfit: 'casual', age: 'older' }],
  ['June', 'Neighbor', { outfit: 'casual', age: 'older' }], ['Kofi', 'Resident', { outfit: 'casual', age: 'adult' }],
  ['Lucia', 'Resident', { outfit: 'casual', age: 'adult' }], ['Wes', 'Jogger', { outfit: 'athlete' }],
  ['Hana', 'Senior', { outfit: 'student' }], ['Milo', 'Resident assistant', { outfit: 'student' }], ['Riley', 'Senior', { outfit: 'student' }],
  ['Avery', 'Neighbor', { outfit: 'casual', age: 'adult' }],
]);
const COOKS = castOf([
  ['Rosa', 'Line cook', { outfit: 'staff', age: 'adult', jobs: ['food_service'] }],
  ['Sal', 'Fry cook', { gender: 'male', outfit: 'staff', age: 'adult', jobs: ['food_service'] }],
  ['Imani', 'Sous chef', { outfit: 'staff', age: 'adult', jobs: ['food_service'] }],
  ['Benny', 'Prep cook', { outfit: 'staff', age: 'adult', jobs: ['food_service'] }],
]);
const DRIVERS = castOf([
  ['Theo', 'Commuter', { outfit: 'casual', age: 'adult' }], ['Nadia', 'Commuter', { outfit: 'casual', age: 'adult' }],
  ['Gus', 'Visiting dad', { outfit: 'casual', age: 'older' }], ['Bea', 'Student driver', { outfit: 'student' }],
]);
const CLIMBERS = castOf([
  ['Hank', 'Delivery driver', { outfit: 'staff', age: 'adult', jobs: ['worker', 'bus_driver'] }],
  ['Lou', 'Repair tech', { gender: 'male', outfit: 'staff', age: 'adult', jobs: ['worker'] }],
  ['Tess', 'Courier', { outfit: 'casual', age: 'adult' }],
]);

export const RESCUED: readonly Who[] = [...FOLK, ...COOKS, ...DRIVERS, ...CLIMBERS];

export function castFor(v: Variant, setting: Setting, rng: Rng, n = 1, place?: Place | string): { name: string; role: string; cast: Cast; was?: string }[] {
  let pool = v === 'cook' ? COOKS : v === 'driver' ? DRIVERS : v === 'roof' ? CLIMBERS : FOLK;
  if (v === 'door' || v === 'pair') pool = FOLK.filter((w) => (setting === 'dorm' || roleGender(setting) ? w[2].outfit === 'student' : setting === 'house' ? w[2].outfit !== 'student' : true));
  const at = typeof place === 'string' ? { name: place, setting } as Place : place ?? { name: '', setting } as Place;
  const how = v === 'cook' ? 'cornered' : v === 'driver' ? 'car' : v === 'roof' ? 'roof' : 'door';
  const roleOf = (role: string) => trappedRole(role, at, how), idOf = (name: string) => `fire-rescue-${name}`;
  const left = [...pool], out: { name: string; role: string; cast: Cast; was?: string }[] = [];
  for (let i = 0; i < n; i++) {
    const seed = Math.floor(rng() * 1e6);
    const gender = decideGender({ role: left.map((w) => roleOf(w[1])).find((r) => roleGender(r)), seed });
    const names = recurringNames(left, gender, idOf, roleOf), drawn = personaOf({ gender, seed, names }).name, k = Math.max(0, left.findIndex((w) => w[0] === drawn));
    const [name, was, more] = left.splice(k, 1)[0], r = roleOf(was);
    const role = roleGender(r) && /neighbou?r|jogger/i.test(was) ? 'Resident' : was;
    const cast = part({ name, id: idOf(name), backpack: false, ...more }, r);
    if (!namedGender(name) && roleGender(r)) cast.id = `${idOf(name)}:${cast.gender}`;
    out.push({ name: cast.name, role, cast, ...(name !== cast.name ? { was: name } : {}) });
  }
  return out;
}

export const THANKS: Record<VictimSpec['how'], string[]> = {
  door: ['My hero! Also, sorry about the popcorn.', 'You saved me! And my one good hoodie!', 'I owe you a pizza. A cold one.'],
  cornered: ['Oh thank goodness. I’m taking my break now.', 'Beautiful! Ten out of ten, would flee again.', 'I knew that shortcut was a mistake!'],
  car: ['Bless you! I’m walking from now on.', 'My insurance guy is going to faint.', 'Thank you! Parallel parking is cursed.'],
  roof: ['Sweet, sweet ground!', 'Five stars. Would be rescued again.', 'I am never climbing anything again. Not even stairs.'],
};
export const ALONE: Record<VictimSpec['how'], [string, string][]> = {
  door: [['Made a break for it', 'It’s fine! I held my breath! Very heroic of me.'], ['Dashed out alone', 'I got tired of waiting and did a dramatic exit!']],
  cornered: [['Rolled out alone', 'Don’t mind me! Did a little parkour!'], ['Sprinted out alone', 'I got bored and saved myself. You’re welcome!']],
  car: [['Kicked the door open', 'One good kick! Ow. I mean, ta-da!'], ['Bailed out alone', 'I bailed out like an action hero! Nobody saw? Shame.']],
  roof: [['Jumped for it', 'Nailed the landing! Did anyone film that?'], ['Rolled to safety', 'Tuck and roll! Learned that in gym class!']],
};
export const PLEA: Record<VictimSpec['how'], string[]> = {
  door: ['Hey! Down here! By the door!', 'A little water over here, please!'],
  cornered: ['Over here! I’m boxed in!', 'Little help? This is not my best corner!'],
  car: ['Hello?! Person in the car!', 'I can’t open my door! Honk honk!'],
  roof: ['Hi! Yes, I’m on the roof!', 'Whenever you’re ready! Ish!'],
};

const fit = (long: string, short: string) => (long.length < 80 ? long : short);
const where = (p: Place) => (p.setting === 'kerb' ? `on ${p.name}` : /^the lot/.test(p.name) ? `in ${p.name}` : `at ${p.name}`);

export function rescueLines(v: Variant, p: Place, names: string[], rng: Rng, o: { where?: string; risk?: string } = {}): Lines {
  const [a, b] = names, at = p.name, go = fit(`Race to ${at}`, 'Race to the rescue');
  const who = a;
  switch (v) {
    case 'door': return {
      title: 'Smoky doorway', go, who,
      call: fit(`${a} is stuck in a smoky doorway at ${at}!`, `${a} is stuck in a smoky doorway!`),
      goal: `Free ${a} from the doorway`,
      advice: `Free ${a} first, then cut off the spread`,
      here: pick(['The big fire can wait! I’m the one with plans tonight!', 'Help! My air fryer has ambitions!'], rng),
      bye: 'I’m banning candles. And toast. Possibly soup.',
    };
    case 'cook': return {
      title: 'Cook cornered', go, who,
      call: fit(`A cook is trapped ${o.where ?? 'outside'} ${at}!`, 'A cook is trapped by a kitchen fire!'),
      goal: `Get ${a} out of the corner`,
      advice: `Knock the fire down, then switch away as soon as ${a} is out`,
      here: pick(['I only came out here to yell at a raccoon!', 'This is why we don’t flambé the trash!'], rng),
      bye: 'Free fries for life! Well, for a week.',
    };
    case 'driver': return {
      title: 'Driver stuck', go, who,
      call: fit(`${a} is stuck in a car ${where(p)}!`, `${a} is stuck in a car beside a fire!`),
      goal: `Get ${a} out of the car`,
      advice: `Free ${a}, then finish that fire before its fuel tank blows`,
      here: pick(['I paid four dollars to park here!', 'Is this covered? Please say this is covered!'], rng),
      bye: 'From now on I take the bus. The bus loves me.',
    };
    case 'roof': return {
      title: 'Stuck on a van', go, who,
      call: fit(`${a} is stranded on top of a van ${where(p)}!`, `${a} is stranded on top of a van!`),
      goal: `Get ${a} down off the van`,
      advice: `${o.risk ?? 'Stop the other fire'} first. ${a} can hang on a moment`,
      here: `${o.risk ?? 'Save the other car'} first! I’m weirdly fine up here!`,
      bye: 'Great view, terrible neighborhood.',
    };
    case 'pair': return {
      title: 'Double rescue', go, who,
      call: fit(`Two people trapped at ${at}! ${a} needs you first.`, `Two people trapped! ${a} needs you first.`),
      goal: `Free ${a}, then ${b}`,
      advice: `${a} is running out of time. ${b} can wait a few seconds`,
      here: `Me first! ${b} does yoga, ${b}’s calm!`,
      bye: 'We should start a club. A club that meets outdoors.',
    };
    default: { const never: never = v; return never; }
  }
}
