import type { Rng } from '../../../packs/jobs/roads.ts';
import type { Kind, Lines, Place, Setting } from '../api.ts';
import { FINALES, SCRIPTS, type FinaleId } from './scripts.ts';
import { FAMOUS, TALES, type Tale } from './tales.ts';

export const CHIEF = 'Chief Okafor';
export const LONGEST = 79;

type Words = { title: string; advice: string; goal: string };
const T: Record<Exclude<Kind, 'finale'>, Words & { by?: Partial<Record<Setting, string>> }> = {
  building: { title: 'Building fire', advice: 'Soak the next window to cut off the spread', goal: 'Stop the fire spreading',
    by: { kitchen: 'Kitchen fire', dorm: 'Dorm fire', apartments: 'Apartment fire', house: 'House fire', campus: 'Campus fire' } },
  car: { title: 'Car fire', advice: 'Cool the fuel tank before it blows', goal: 'Put out the car fire', by: { kerb: 'Roadside car fire', lot: 'Parking lot fire' } },
  dumpster: { title: 'Dumpster fire', advice: 'Keep the fire off the building', goal: 'Put out the dumpster fire', by: { house: 'Trash fire' } },
  tailgate: { title: 'Grill fire', advice: 'Keep water on the grill when it surges', goal: 'Tame the runaway grill', by: { tailgate: 'Tailgate fire' } },
  rescue: { title: 'Rescue', advice: 'Beat down the fire blocking the way out', goal: 'Free the trapped person',
    by: { kitchen: 'Kitchen rescue', dorm: 'Dorm rescue', kerb: 'Roadside rescue', lot: 'Parking lot rescue' } },
  triage: { title: 'Multiple fires', advice: 'Take the most urgent fire first', goal: 'Deal with the fires in order' },
};

const GO = ['Race to', 'Rush to', 'Speed to', 'Hustle to', 'Get to'];
const VAGUE: Record<Setting, string> = { kitchen: 'a restaurant', dorm: 'a dorm', apartments: 'an apartment block', house: 'a house', campus: 'a campus building', lot: 'a parking lot', kerb: 'the roadside', tailgate: 'the tailgate' };

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export function shortName(name: string) {
  const n = name.replace(/\s*\(.*?\)/g, '').replace(/^University of Illinois /, '').replace(/\b(North|South|East|West) (?=\w)/, (m) => `${m[0]}. `)
    .replace(/ Street\b/, ' St').replace(/ Avenue\b/, ' Ave').replace(/ Drive\b/, ' Dr').replace(/ Road\b/, ' Rd').trim();
  return n || name;
}
const where = (name: string, s: Setting) => (s === 'kerb' ? `on ${name}` : `at ${name}`);

export function fill(t: string, p: Pick<Place, 'name' | 'setting'>): string {
  const put = (n: string) => cap(t.replace('{at}', where(n, p.setting)));
  for (const n of [p.name, shortName(p.name)]) { const out = put(n); if (out.length <= LONGEST) return out; }
  return put(VAGUE[p.setting] ?? 'the scene');
}

const told: Tale[] = [];
export const forgetTales = () => { told.length = 0; };
function fresh(list: readonly Tale[], rng: Rng): Tale {
  const open = list.filter((t) => !told.includes(t));
  const from = open.length ? open : [...list].sort((a, b) => told.indexOf(a) - told.indexOf(b)).slice(0, 1);
  const t = from[Math.floor(rng() * from.length)];
  const i = told.indexOf(t);
  if (i >= 0) told.splice(i, 1);
  told.push(t);
  if (told.length > 40) told.shift();
  return t;
}

export const isFinale = (v: string): v is FinaleId => (FINALES as readonly string[]).includes(v);

export function linesFor(kind: Kind, p: Place, rng: Rng, variant = ''): Lines {
  let w: Words, tale: Tale;
  if (kind === 'finale') {
    const id = isFinale(variant) ? variant : FINALES.find((f) => SCRIPTS[f].settings.includes(p.setting)) ?? 'finals';
    w = SCRIPTS[id]; tale = fresh(SCRIPTS[id].tales, rng);
  } else {
    const k = T[kind] ?? T.building, set = TALES[kind] ?? TALES.building;
    w = { ...k, title: k.by?.[p.setting] ?? k.title };
    const own = set[p.setting] ?? [], star = FAMOUS.find((f) => f.kind === kind && f.at.test(p.name) && !told.includes(f.tale));
    tale = fresh(star ? [star.tale] : own.some((t) => !told.includes(t)) && rng() < 0.75 ? own : [...own, ...set.any], rng);
  }
  const [call, who, here, bye] = tale;
  const verb = kind === 'finale' ? 'All hands to' : GO[Math.floor(rng() * GO.length)];
  const go = `${verb} ${p.name}`.length <= 60 ? `${verb} ${p.name}` : `${verb} ${shortName(p.name)}`;
  return { title: w.title, advice: w.advice, goal: w.goal, call: fill(call, p), go: go.length <= LONGEST ? go : `${verb} ${VAGUE[p.setting] ?? 'the fire'}`, who, here, bye };
}

export const NEXT = [
  'Lovely. Don’t get comfy, another fool called.',
  'Nice and soggy. Next emergency!',
  'Good splash. Somebody else needs you.',
  'Textbook! Now do it again, somewhere else.',
  'One down. This town is just getting warmed up.',
  'Beautiful. Shame the radio’s squawking again.',
  'Shake off the hose. We’ve got another!',
  'That’s how it’s done. Next one’s uglier!',
  'Dry your gloves later. Roll!',
  'I’d clap, but I’m holding the radio. Next call!',
  'Not bad! The day’s about to get hotter.',
  'Clean enough. Brace yourself for this next one.',
];
export const ROAD = [
  'Big truck, tiny patience. Let’s move!',
  'Dispatch calls it “mostly fine.” It is on fire.',
  'Roomier corners, please. This thing steers like a dorm.',
  'I skipped my sandwich for this. Floor it!',
  'If the smoke smells like popcorn, we found it.',
  'The siren means THEY move. Usually.',
  'Caller says it’s “a cozy amount of fire.” Hurry!',
  'Twelve tons of truck. Brake before the corner, not in it.',
  'Somebody on the scanner is rating your driving. Six out of ten.',
  'Follow the smoke. Or the map. The map is good too.',
  'I can hear the marshmallows roasting from here.',
  'Remember: water on fire. Fire bad. You good.',
  'The whole station’s betting on you. I bet a doughnut.',
  'Traffic ahead? That’s what the siren is for!',
  'This engine has two speeds: majestic and late.',
  'Caller’s filming it vertically. We must hurry.',
  'Keep it on the road. Lawns send complaints.',
  'Fun fact: I once parallel parked this. Took a week.',
  'They tried a fire blanket. Then a smaller blanket.',
  'Eyes up! Students cross wherever destiny takes them.',
  'My mustache tingles. We’re getting close.',
  'No pressure, but the chief before me retired over less.',
];
export const CHEERS = [
  'Nice hose work. My mustache salutes you.',
  'Clean job. Go let the truck drip in peace.',
  'All out! Now go apologize to the lawn.',
  'Flawless! I’m putting your photo above the coffee machine.',
  'Not a single scorch too many. Outstanding!',
  'That’s the finest spraying this town has ever seen.',
  'Shift’s over. You earned the big slice of pizza.',
  'Somebody get this firefighter a towel and a medal!',
  'The mayor called. I think that was cheering.',
  'Stone cold. Which is exactly how I like my fires.',
];
