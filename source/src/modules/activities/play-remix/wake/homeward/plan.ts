import { firstName } from '../../../../characters/api.ts';
import { wakeAllows, wakeDeal, wakeKind, wakePrizes } from '../../../peaceful-story/wake.ts';
import { friendly } from '../../../peaceful-story/words.ts';
import type { XZ } from '../../../../../core/data.ts';
import type { Path } from '../../../graph.ts';
import { grade } from '../../../missions/career.ts';
import { short, type Atlas } from '../../../packs/story/atlas.ts';
import type { Line } from '../../../packs/story/cast.ts';
import { drivePar } from '../../../packs/story/pacing.ts';
import type { PropKind } from '../../../packs/story/props.ts';
import { clamp, hasHairpin, toPath, turnsOf } from '../../../packs/story/rules.ts';
import type { Haul, Homecoming, Perk, Run } from '../contract.ts';
import { branches, nameOn as named, slice } from '../course.ts';
import { choose } from '../kit.ts';
import { treasureOf } from '../lore.ts';
import { ofMo } from '../mo.ts';
import { type Namer } from '../../persona.ts';

export type Kind = 'roof' | 'rally' | 'crew' | 'jam';
export const KINDS: Kind[] = ['roof', 'rally', 'crew', 'jam'];

export type Deal = 'errand' | 'gamble';
export type Way = 'main' | 'side';
export type WayId = 'errand' | 'sprint' | 'dash' | 'bypass';

export const wayId = (deal: Deal, way: Way): WayId => (deal === 'errand' ? (way === 'side' ? 'errand' : 'sprint') : way === 'side' ? 'bypass' : 'dash');

export interface Split {
  from: number; to: number;
  way: Path;
  full: Path;
  side: number;
  place: string;
  extra: number;
  lanes: boolean;
}

export interface Slot { kind: Kind;   s: number; on: Way | 'both'; risky: boolean }

export const nameOn = (A: Atlas, p: XZ) => { const n = named(A, p); return n === 'the corner' ? short(A.sites.streetAt(p) ?? 'the next block') : n; };

type Branch = ReturnType<typeof branches>[number];
const cache = new WeakMap<Path, Branch[]>();

function sideWays(A: Atlas, road: Path): Branch[] {
  const hit = cache.get(road);
  if (hit) return hit;
  const k = A.k, flows = (b: Branch) => {
    const a = road.sample(Math.max(0, b.from - 12)), z = road.sample(Math.min(road.length, b.to + 12)), p = b.way.sample(10), q = b.way.sample(b.way.length - 10);
    return a.dx * p.dx + a.dz * p.dz > -0.4 && z.dx * q.dx + z.dz * q.dz > -0.4;
  };
  const ok = (b: Branch) => flows(b) && b.way.length - (b.to - b.from) < 340 && b.way.length < 650 && turnsOf(b.way).length <= 4 && b.to - b.from > 100;
  const lo = Math.min(110 * k, road.length * 0.2), hi = road.length - Math.min(90 * k, road.length * 0.15);
  let out = branches(A, road, lo, hi).filter(ok);
  if (!out.length) out = branches(A, road, road.length * 0.08, road.length * 0.92).filter(ok);
  if (!out.length) out = branches(A, road, road.length * 0.08, road.length * 0.92, A.sites.graph('legal')).filter(ok);
  cache.set(road, out);
  return out;
}

export function splitFor(A: Atlas, road: Path, rng: () => number): Split {
  const L = road.length;
  const cost = (b: Branch) => (b.way.length - (b.to - b.from)) * 0.6 + turnsOf(b.way).length * 30 + Math.abs(b.from - L * 0.35) * 0.3 + rng() * 90;
  const b = sideWays(A, road).map((x) => [x, cost(x)] as const).sort((m, n) => m[1] - n[1])[0]?.[0];
  if (b) {
    const full = toPath([...slice(road, 0, b.from), ...b.way.points.slice(1).map((q) => q.at), ...slice(road, b.to, L).slice(1)]);
    if (!hasHairpin(full)) {
      const a = road.sample(Math.max(0, b.from - 10)), m = road.sample(b.from + 30), w = b.way.sample(Math.min(30, b.way.length / 2));
      const bend = (q: { dx: number; dz: number }) => Math.atan2(a.dz * q.dx - a.dx * q.dz, a.dx * q.dx + a.dz * q.dz);
      return { from: b.from, to: b.to, way: b.way, full, side: bend(w) - bend(m) > 0 ? 1 : -1, place: nameOn(A, b.way.sample(b.way.length / 2).at), extra: Math.max(0, drivePar(full) - drivePar(road)), lanes: false };
    }
  }
  const from = L * 0.35, to = L * 0.75;
  return { from, to, way: toPath(slice(road, from, to)), full: road, side: rng() < 0.5 ? 1 : -1, place: nameOn(A, road.sample((from + to) / 2).at), extra: 0, lanes: true };
}

export function clearSpot(p: Path, s: number, a: number, b: number, room = 26) {
  const turns = turnsOf(p), clear = (q: number) => turns.every((t) => q < t.s - room || q > t.s + room * 0.8);
  for (let o = 0; o <= 60; o += 8) for (const q of [s + o, s - o]) if (q >= a && q <= b && clear(q)) return q;
  return clamp(s, a, Math.max(a, b));
}

function spread(p: Path, a: number, b: number, every: number, least = 0): number[] {
  if (b < a) return least ? [clearSpot(p, (a + b) / 2, (a + b) / 2 - 10, (a + b) / 2 + 10)] : [];
  const n = Math.max(1, least, Math.round((b - a) / every) + (b - a > every * 0.5 ? 1 : 0));
  return Array.from({ length: n }, (_, i) => clearSpot(p, n === 1 ? (a + b) / 2 : a + ((b - a) * i) / (n - 1), a, b));
}

function shuffle<T>(xs: readonly T[], rng: () => number) {
  const out = [...xs];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

export interface Forced { deal?: Deal; way?: Way; kind?: Kind }
export function parseForce(f: string | undefined): Forced {
  const out: Forced = {};
  for (const w of f?.split('+') ?? []) {
    if (w === 'errand') Object.assign(out, { deal: 'errand', way: 'side' });
    else if (w === 'sprint') Object.assign(out, { deal: 'errand', way: 'main' });
    else if (w === 'dash') Object.assign(out, { deal: 'gamble', way: 'main' });
    else if (w === 'bypass') Object.assign(out, { deal: 'gamble', way: 'side' });
    else if (w === 'main' || w === 'side') out.way = w;
    else if ((KINDS as string[]).includes(w)) out.kind = w as Kind;
  }
  return out;
}

export interface Plan { deal: Deal; split: Split; slots: Slot[]; pilot: Way;   prize: number; pick: number }

export function planFor(A: Atlas, road: Path, rng: () => number, force?: string): Plan {
  const f = parseForce(force), split = splitFor(A, road, rng);
  const rolled: Deal = rng() < 0.55 ? 'errand' : 'gamble', deal = wakeDeal(f.deal ?? rolled);
  const pilot: Way = f.way ?? (rng() < 0.5 ? 'side' : 'main');
  const slots: Slot[] = [];
  const L = road.length, first = Math.min(110, L * 0.2), last = Math.min(80, L * 0.15);
  const a = split.from, z = split.from + split.way.length;
  const prize = clearSpot(split.full, (a + z) / 2, a + 40, z - 30);
  const put = (at: number[], on: Slot['on'], risky = false) => at.forEach((s) => slots.push({ kind: 'rally', s, on, risky }));
  put(spread(road, first, split.from - 90, 170), 'both');
  put(spread(road, split.from + 55, split.to - 30, deal === 'gamble' ? 70 : 120, 1).slice(0, deal === 'gamble' ? 3 : 2), 'main', deal === 'gamble');
  put(deal === 'errand' ? [...spread(split.full, a + 60, prize - 90, 200), ...spread(split.full, prize + 100, z - 30, 200)] : spread(split.full, a + 70, z - 40, 170, 1), 'side');
  put(spread(road, split.to + 60, L - last, 170), 'both');
  for (const q of slots) {
    const near = slots.filter((o) => o !== q && (o.on === q.on || o.on === 'both' || q.on === 'both'));
    const crowded = near.some((o) => o.s > q.s && o.s - q.s < 100) || (q.on === 'both' && q.s < split.from && split.from - q.s < 140)
      || (q.on === 'side' && deal === 'errand' && prize > q.s && prize - q.s < 100) || (q.on === 'main' && split.to - q.s < 40);
    const used = (k: Kind) => near.filter((o) => slots.indexOf(o) < slots.indexOf(q) && o.kind === k).length;
    const bends = turnsOf(q.on === 'side' ? split.full : road), tight = bends.some((t) => q.s > t.s - 30 && q.s < t.s + 45) || q.s < 100 || used('jam') > 0;
    const pool = (q.risky ? ['jam', 'crew', 'roof'] : q.on === 'side' && deal === 'gamble' ? ['rally', 'roof'] : KINDS).filter((k) => wakeAllows(k) && !(crowded && k === 'roof') && !(tight && k === 'jam')) as Kind[];
    q.kind = wakeKind(f.kind ?? shuffle(KINDS, rng).filter((k) => pool.includes(k)).sort((m, n) => used(m) - used(n))[0] ?? 'rally');
  }
  return { deal, split, slots, pilot, prize, pick: rng() };
}


export interface Edge {
  reach: number; honk: number; time: number; pay: number;
  fine: number;
  tuba: boolean; guitar: boolean; acorn: boolean;
  note?: string;
}

const EDGE_NOTE: Record<Perk, string> = {
  reach: 'Sal reaches further from the car',
  chance: 'Sal shrugs off slip-ups and calms down fast',
  headstart: 'Warmed up: +3 s to start',
  cheer: 'Rewards on the way home are bigger',
};

export function edgeOf(run: Run): Edge {
  const perk = run.roused?.perk, has = (id: string) => !!run.haul?.treasures?.includes(id);
  return {
    reach: perk === 'reach' ? 1.8 : 0,
    honk: (perk === 'reach' ? 25 : 0) + (has('tuba') ? 35 : 0),
    time: perk === 'headstart' ? 3 : 0,
    pay: perk === 'cheer' ? 1.5 : 1,
    fine: has('charter') ? 1 : 3,
    tuba: has('tuba'), guitar: has('guitar'), acorn: has('acorn'),
    ...(perk && EDGE_NOTE[perk] ? { note: EDGE_NOTE[perk] } : {}),
  };
}

export const paid = (dollars: number, e: Edge) => Math.round((dollars * e.pay) / 5) * 5;

const TREASURE_NODS: Record<string, Line> = {
  tuba: 'Sal: Honk away. The tuba on the roof adds bass.',
  guitar: 'Sal: People wave more when there’s a guitar on the car. Science.',
  acorn: 'Sal: The acorn’s riding shotgun. Emotionally. It’s on the roof.',
  charter: 'Sal: With the charter aboard, I feel legally unstoppable.',
};

export function opening(haul: Haul | undefined): Line[] {
  const out: Line[] = [];
  if (!haul || !haul.of) out.push('Sal: To Junie. Try to keep the boxes on the outside of the car. On top, I mean.');
  else if (haul.got >= haul.of) out.push(`Sal: All ${haul.of} boxes. I’ve never finished anything before.`);
  else if (haul.got >= haul.of * 0.7) out.push(`Sal: ${haul.got} out of ${haul.of}. That’s a passing grade. I checked once.`);
  else out.push(`Sal: ${haul.got} out of ${haul.of} boxes. We’ll stack them in a confident way.`);
  const nod = haul?.treasures?.map((id) => TREASURE_NODS[id]).find(Boolean);
  if (nod) out.push(nod);
  else if (haul?.forks?.some((q) => q.kind === 'cutoff' && q.took === 'won')) out.push(ofMo('Sal: Mo’s still wondering how we got ahead of {him}. So am I.'));
  return out;
}


export interface Prize {
  id: string; kind: PropKind; size: number; name: string; the: string;
  ask(place: string): Line; got: Line; gone: Line; echo: Line; tag: string;
  box?: boolean;
}

export const PRIZES: Prize[] = [
  { id: 'stray', kind: 'parcel', size: 2, name: 'Stray box', the: 'the stray box', box: true, tag: 'Found a stray',
    ask: (p) => `Text from Junie: Someone found one of our boxes by ${p}!`, got: 'Sal: Welcome back, box. We never stopped looking. We stopped a little.', gone: 'Sal: Stray box stays stray. It’s wild now.',
    echo: 'Junie: You went out of your way for one more box? That’s love.' },
  { id: 'cake', kind: 'cake', size: 2.2, name: 'Welcome cake', the: 'the welcome cake', tag: 'Brought cake',
    ask: (p) => `Text from Junie: Our welcome cake is waiting by ${p}. Can you swing by?`, got: 'Sal: Cake secured. I only looked at it. Hard.', gone: 'Sal: We drove past the cake. This will haunt me.',
    echo: 'Junie: You remembered the cake! There’s a finger mark in it, Sal.' },
  { id: 'mascot', kind: 'rider', size: 1.8, name: 'Club mascot', the: 'the club mascot', tag: 'Mascot aboard',
    ask: (p) => `Text from Junie: The mascot’s back from the cleaners, by ${p}!`, got: 'Sal: He smells like lemons. He has never smelled like lemons.', gone: 'Sal: The mascot saw us drive by. I saw him see us.',
    echo: 'Junie: The mascot’s clean! Don’t breathe near him.' },
  { id: 'muffins', kind: 'muffins', size: 1.8, name: 'Chip’s muffins', the: 'Chip’s spare muffins', tag: 'Liberated muffins',
    ask: (p) => `Sal: Chip’s crew left free muffins by ${p}. Finders keepers. It’s our motto.`, got: 'Sal: Muffins. And their table. I panicked.', gone: 'Sal: No muffins. Chip wins this round.',
    echo: 'Sal: Brought muffins. Don’t ask whose. Chip’s. They’re Chip’s.' },
];

function second(id: string): Prize | null {
  const t = treasureOf(id);
  if (!t) return null;
  return { id: `again-${id}`, kind: t.kind, size: t.size, name: t.name, the: t.the, tag: 'Second look',
    ask: (p) => `Sal: Wait. Someone spotted ${t.the} by ${p}. Round two?`, got: `Sal: Got ${t.the} after all. I planned that.`, gone: `Sal: Lost ${t.the} twice. That’s a streak.`,
    echo: `Sal: ${t.name} made it. Took us two tries. Personal best.` };
}

export function prizeFor(haul: Haul | undefined, pick: number): Prize {
  const left = haul?.forks?.find((f) => f.kind === 'prize' && f.took !== 'won' && f.treasure && !haul.treasures?.includes(f.treasure));
  const again = left && pick < 0.6 ? second(left.treasure!) : null;
  if (again) return again;
  if (haul && haul.got < haul.of && pick < 0.6) return PRIZES[0];
  return choose(wakePrizes(PRIZES.slice(1)), () => pick);
}


export interface Words { big: string; small: string; tell: Line; hint: string; yay: string; good: Line[]; bad: Line }

export const WORDS: Record<Kind, Words> = {
  roof: { big: 'Box overboard!', get small() { return friendly('Run it down before it gets away'); }, tell: 'Sal: One slid off the roof! Catch it before it finds a new home.', hint: 'Catch the box', yay: 'Caught!',
    good: ['Sal: Nice catch. I’m taking partial credit.', 'Sal: That box wanted freedom. Too bad.'], bad: 'Sal: That one’s a mailbox now.' },
  rally: { big: 'Friends ahead!', small: 'Honk to rally them for setup', tell: 'Sal: Junie’s friends! Honk and they’ll help set up.', hint: 'Honk for', yay: 'Rallied!',
    good: ['Text from Junie: Heard you! My friends will hold our spot.', 'Sal: I know that person. Vaguely. From a nap.'], bad: 'Sal: They waved. We ignored them. Very mysterious of us.' },
  crew: { big: 'Chip’s crew!', small: 'Flatten their cardboard Chips', tell: 'Sal: Chip’s crew put up cardboard Chips. Flatten them. It’s recycling.', hint: 'Flatten that Chip', yay: 'Flattened!',
    good: ['Sal: Cardboard Chip had it coming.', 'Text from Chip: Those cutouts were artisanal!'], bad: 'Sal: We let Cardboard Chip live. Bold mercy.' },
  jam: { big: 'Traffic jam!', small: 'Slip through the open gap', tell: 'Sal: Jam ahead. Somebody’s been parallel parking since Tuesday. Go round.', hint: 'Slip past the jam', yay: 'Threaded it!',
    good: ['Sal: Smooth. I barely spilled anything.', 'Sal: Gerald fits in places Gerald shouldn’t.'], bad: 'Sal: We’re part of the jam now.' },
};

export const FRIENDS = ['Rosa', 'Marcus', 'Tess', 'Omar', 'Lena', 'Dev', 'Grace', 'Nadia', 'Sam', 'Riley'];
export const friendNamer: Namer = (g, s, used) => firstName(g, s, FRIENDS.filter((n) => !used.has(n)));
export const CHEERS: Record<string, string[]> = {
  any: ['Is that Sal? Upright?!', 'I’ve got your spot!', 'See you at setup!', 'Go, Gerald!'],
  tuba: ['Nice tuba!', 'Play the tuba!'],
  guitar: ['Play us a song!', 'Rock on, Sal!'],
  acorn: ['THE ACORN!', 'All hail the acorn!'],
  charter: ['Long live the charter!', 'Love the napkin!'],
  full: ['Every box?! Legend!', 'Look at that stack!'],
  thin: ['Nice… few boxes!', 'Quality over quantity!'],
};

export function cheersFor(haul: Haul | undefined): string[] {
  const t = haul?.treasures?.find((id) => CHEERS[id]);
  const mood = !haul?.of ? [] : haul.got >= haul.of ? CHEERS.full : haul.got < haul.of * 0.7 ? CHEERS.thin : [];
  const own = [...(t ? CHEERS[t] : []), ...mood];
  return own.length ? [...own, ...CHEERS.any.slice(0, 2)] : CHEERS.any;
}


export const WEIGHT = 0.75;
export const PAY = { risky: 10, prize: 25, sprint: 20, dash: 10, bypass: 15 };

export const sprintTime = (metres: number, perk?: Perk) => Math.ceil(metres / 16 + 2.5 + (perk === 'chance' ? 3 : 0));

export const clockFor = (par: number) => Math.ceil(par * 1.4 + 5);
export const MOST_HEAD = 5;
export const GIFT = 1;

export function homeMark(credit: number, of: number) {
  return of ? grade(credit / of, 0.55, 0.85) : 0.8;
}

export function homecoming(id: WayId, mark: number, won: boolean, prize: Prize): Homecoming {
  const out = (line: Line, tag: string, prop?: PropKind): Homecoming => ({ id, mark, lines: [line], tag, ...(prop ? { prop } : {}) });
  if (id === 'errand') return won ? out(prize.echo, prize.tag, prize.kind) : out('Sal: We took the scenic route and brought back scenery.', 'Scenic route');
  if (id === 'sprint') return won ? out('Junie: You’re early! Sal has never been early. Is he okay?', 'Beat the rush') : out('Sal: We took the direct way. Indirectly fast.', 'Direct route');
  if (id === 'dash') return won ? out('Junie: Chip’s crew says a pink hatchback ruined their afternoon.', 'Ran the gauntlet', 'pennant') : out('Sal: The shortcut fought back. I’d call it a draw.', 'Bumpy dash');
  return out('Sal: We went around all the trouble. Very mature. Very sleepy.', 'Took the long way');
}
