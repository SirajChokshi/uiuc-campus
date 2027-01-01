import type { Icon } from '../../../icons.ts';
import { clamp } from '../../../packs/jobs/rules.ts';
import type { Rng } from '../../../packs/jobs/roads.ts';
import { GOLD, type Branch, type Fork, type Offer, type PlaceKind, type PlanCtx } from '../api.ts';
import { FANS } from '../crowds.ts';
import { busyNote, busyWay, paradeAllows, paradeFights } from '../../../peaceful-missions/jobs/parade.ts';

export interface Perk { ease: number; bonus: number; text: string; line: string }

export const PERKS: Record<string, Perk> = {
  'route-loud': { ease: 0.15, bonus: 0, text: 'Warmed-up crowd', line: 'Half that crowd followed us here. Listen to them!' },
  'route-swift': { ease: 0, bonus: 0.06, text: 'Early arrival bonus', line: 'We got here early. The judges noticed!' },
  'route-dare': { ease: 0, bonus: 0.1, text: 'Daredevil bonus', line: 'You drove right through kazoo country. Legendary.' },
  'route-calm': { ease: 0.25, bonus: 0, text: 'Steady nerves', line: 'Nice calm drive. Everyone’s nerves are steady.' },
  'route-fed': { ease: 0.1, bonus: 0.03, text: 'Well-fed crew', line: 'The crew is full of snacks and ready for anything.' },
  'road-tidy': { ease: 0.05, bonus: 0.02, text: 'Grateful road crew', line: 'The folks you were nice to came to watch!' },
  'crowd-won': { ease: 0.05, bonus: 0.02, text: 'New fans in tow', line: 'Those people from the road followed us all the way here!' },
  'errand-confetti': { ease: 0, bonus: 0.03, text: 'Stocked with confetti', line: 'Good thing you fetched that confetti!' },
  'errand-drummer': { ease: 0.08, bonus: 0, text: 'Drummer on board', line: 'Hear that? Our drummer’s keeping everyone in time.' },
  'errand-snacks': { ease: 0.05, bonus: 0.01, text: 'Fed and happy', line: 'Full bellies, full hearts. Let’s go!' },
  'route-scenic': { ease: 0.05, bonus: 0.05, text: 'Tour group in tow', line: 'The whole tour group came along to watch!' },
};

interface Side {
  title: string; note: string; color: string; icon: Icon;
    pitch: string;
    go: string;
  at: PlaceKind[]; fans: string[];
  crowds: number; hype: number; pace: number; trouble: string[]; time: number; perk: string;
    long?: number;
}
export interface Pairing { id: string; ask: string; bold: Side; safe: Side }

const BLUE = '#5cb8ff', GREEN = '#5fc98a', PINK = '#ff6fa8', VIOLET = '#b07cff', ORANGE = '#ff8a3c', TEAL = '#3fd6c6';

export const PAIRINGS: Pairing[] = [
  {
    id: 'party', ask: 'Fork ahead! Loud or quick?',
    bold: { title: 'Block party', note: 'Packed and loud, trouble likely', pitch: 'a packed block party', go: 'Block party it is! Mind the conga line.', color: PINK, icon: 'intro',
      at: ['greek', 'dorm', 'sports', 'food'], fans: ['Intramural champ', 'A cappella fan', 'Napper'], crowds: 4, hype: 1.5, pace: 0.85, trouble: ['prank', 'block'], time: 15, perk: 'route-loud' },
    safe: { title: 'Express lane', note: 'Few fans, fast floats', pitch: 'the express lane', go: 'Express lane! The floats are doing their best sprint.', color: BLUE, icon: 'dash',
      at: ['street', 'class', 'engineering'], fans: ['Grad student', 'Roboticist'], crowds: 1, hype: 1, pace: 1.3, trouble: [], time: 0, perk: 'route-swift', long: -1 },
  },
  {
    id: 'dare', ask: 'I hear kazoos. Face them or slip past?',
    bold: { title: 'Kazoo ambush', note: 'Pranksters ahead, big payoff', pitch: 'the kazoo ambush', go: 'Into kazoo country. Brave. Slightly unwise. Love it.', color: VIOLET, icon: 'street_race',
      at: ['engineering', 'greek', 'arts', 'street'], fans: ['Roboticist', 'Intramural champ', 'A cappella fan'], crowds: 2, hype: 2, pace: 1, trouble: ['prank', 'stray'], time: 20, perk: 'route-dare' },
    safe: { title: 'Sneaky back way', note: 'Less trouble, extra time', pitch: 'the sneaky back way', go: 'Shh. We’re a very quiet parade now.', color: GREEN, icon: 'tour',
      at: ['library', 'dorm', 'class', 'quad'], fans: ['Napper', 'Debater'], crowds: 2, hype: 0.9, pace: 1.1, trouble: [], time: 10, perk: 'route-calm' },
  },
  {
    id: 'tour', ask: 'Take in the sights or cut across?',
    bold: { title: 'Scenic route', note: 'Slow and scenic, loyal fans', pitch: 'the scenic route', go: 'Scenic route! Somebody point at a building.', color: GOLD, icon: 'photo',
      at: ['quad', 'arts', 'library', 'class'], fans: ['Tourist', 'Alum', 'Proud parent'], crowds: 3, hype: 1.4, pace: 0.9, trouble: ['stray', 'block'], time: 20, perk: 'route-scenic', long: 1 },
    safe: { title: 'Shortcut', note: 'One crowd, full speed', pitch: 'the shortcut', go: 'Shortcut! I always wanted to say that.', color: TEAL, icon: 'bolt',
      at: ['street', 'engineering', 'shops', 'dorm'], fans: ['Grad student', 'Debater'], crowds: 1, hype: 1.2, pace: 1.35, trouble: [], time: 0, perk: 'route-swift', long: -1 },
  },
  {
    id: 'snacks', ask: 'Snack stop or straight through?',
    bold: { title: 'Snack crawl', note: 'Hungry crowds, cluttered road', pitch: 'the snack crawl', go: 'Snack crawl! Save me something fried.', color: ORANGE, icon: 'food',
      at: ['food', 'shops', 'greek', 'dorm'], fans: ['Proud parent', 'Grad student', 'Tourist'], crowds: 3, hype: 1.6, pace: 0.85, trouble: ['block', 'prank'], time: 15, perk: 'route-fed' },
    safe: { title: 'Study break', note: 'Calm fans, less trouble', pitch: 'the study break', go: 'Study break. Wave quietly, everyone.', color: BLUE, icon: 'book',
      at: ['library', 'class', 'engineering', 'quad'], fans: ['Debater', 'Napper', 'Roboticist'], crowds: 2, hype: 1.1, pace: 1.1, trouble: [], time: 5, perk: 'route-calm' },
  },
  {
    id: 'rally', ask: 'Two crowds want us. Pick one!',
    bold: { title: 'Pep rally', note: 'Wild fans, floats may wander', pitch: 'the pep rally', go: 'Pep rally! Hold on to your floats.', color: ORANGE, icon: 'collectibles',
      at: ['sports', 'greek', 'quad', 'street'], fans: ['Intramural champ', 'Alum', 'A cappella fan'], crowds: 3, hype: 1.8, pace: 1.05, trouble: ['stray', 'prank'], time: 10, perk: 'route-loud' },
    safe: { title: 'Family row', note: 'Friendly parents, spare time', pitch: 'family row', go: 'Family row! Smile, you’re in forty photo albums.', color: GREEN, icon: 'check',
      at: ['food', 'shops', 'dorm', 'arts', 'class'], fans: ['Proud parent', 'Tourist', 'Debater'], crowds: 3, hype: 1, pace: 1, trouble: [], time: 15, perk: 'route-scenic' },
  },
  {
    id: 'showoff', ask: 'Show off or play it safe?',
    bold: { title: 'Show-off sprint', note: 'Fast and flashy, trouble ahead', pitch: 'the show-off sprint', go: 'Show-off sprint! Try to look effortless.', color: GOLD, icon: 'bolt',
      at: ['engineering', 'sports', 'street', 'arts'], fans: ['Roboticist', 'Intramural champ', 'Alum'], crowds: 2, hype: 1.7, pace: 1.25, trouble: ['block', 'prank'], time: 10, perk: 'route-dare' },
    safe: { title: 'Easy stroll', note: 'Steady crowds, lots of time', pitch: 'the easy stroll', go: 'Easy stroll. Ahh. This is the life.', color: TEAL, icon: 'coffee',
      at: ['quad', 'library', 'food', 'class', 'dorm'], fans: ['Napper', 'Grad student', 'Tourist'], crowds: 3, hype: 1, pace: 0.95, trouble: [], time: 25, perk: 'route-calm', long: 0.5 },
  },
];

export interface Dressed { pairing: Pairing; side: Side; where: string; crowds: number }
export const dressed = new WeakMap<Offer, Dressed>();

export const memory = { pairing: '', finale: '' };

const span = (b: Branch) => b.to - b.from;

function fit(side: Side, b: Branch, other: Branch) {
  const longer = clamp((span(b) - span(other)) / 80, -1, 1);
  return (side.at.includes(b.place.kind) ? 2 : 0) + (side.long ?? 0) * longer;
}

export function choosePairing(fork: Fork, rng: Rng, forced?: string, used: readonly string[] = []): { pairing: Pairing; bold: number } {
  const [a, b] = fork.branches, open = PAIRINGS.filter((q) => paradeAllows('fork', q.id));
  let best = { pairing: open[0], bold: 0 }, top = -Infinity;
  const asked = open.find((q) => q.id === forced);
  const fresh = open.filter((q) => !used.includes(q.id));
  for (const pairing of asked ? [asked] : fresh.length ? fresh : open) {
    const lean = fit(pairing.bold, a, b) + fit(pairing.safe, b, a) - fit(pairing.bold, b, a) - fit(pairing.safe, a, b);
    const bold = Math.abs(lean) < 0.2 ? (rng() < 0.5 ? 0 : 1) : lean > 0 ? 0 : 1;
    const v = fit(pairing.bold, fork.branches[bold], fork.branches[1 - bold]) + fit(pairing.safe, fork.branches[1 - bold], fork.branches[bold]) + rng() * 3.5;
    if (v > top) { top = v; best = { pairing, bold }; }
  }
  return best;
}

function fansFor(side: Side, kind: PlaceKind) {
  const local = FANS.filter((f) => f.at.includes(kind)).map((f) => f.short);
  return [...new Set([...side.fans.filter((f) => local.includes(f)), ...local.slice(0, 1), ...side.fans])].slice(0, 3);
}

export function offerFor(pairing: Pairing, side: Side, b: Branch, other: Branch, hard: number): Offer {
  const room = Math.max(1, Math.floor((span(b) - 50) / 55));
  const crowds = Math.min(side.crowds, room);
  const hype = Math.round(Math.min(2.4, side.hype * (side.crowds / crowds) ** 0.6) * 100) / 100;
  const extra = Math.max(0, Math.round((span(b) - span(other)) / 8 / 5) * 5);
  const time = side.time + Math.min(20, extra) + (side.trouble.length ? Math.round(hard * 2) * 5 : 0);
  const where = b.place.name === other.place.name && b.place.street ? b.place.street : b.place.name;
  const offer: Offer = {
    title: `${side.title} by ${where}`, note: paradeFights() ? side.note : busyNote(side.note), color: side.color, icon: side.icon,
    crowds, fans: fansFor(side, b.place.kind), hype, pace: side.pace, trouble: paradeFights() ? [...side.trouble] : busyWay(side.trouble), time,
    tags: [!paradeFights() && side.perk === 'route-dare' ? 'route-loud' : side.perk, side === pairing.bold ? 'busy-route' : 'quiet-route'],
  };
  dressed.set(offer, { pairing, side, where, crowds });
  return offer;
}

export function dress(p: PlanCtx, fork: Fork) {
  const { pairing, bold } = choosePairing(fork, p.rng, p.variant, [...p.used, memory.pairing]);
  fork.branches.forEach((b, i) => { b.offer = offerFor(pairing, i === bold ? pairing.bold : pairing.safe, b, fork.branches[1 - i], p.hard); });
}

export function facts(o: Offer, crowds = o.crowds): { text: string; good: boolean }[] {
  const out: { text: string; good: boolean }[] = [];
  const n = crowds || o.crowds;
  out.push({ text: `${n} crowd${n === 1 ? '' : 's'}${o.hype !== 1 ? ` ×${+o.hype.toFixed(1)}` : ''}`, good: n * o.hype >= 2.5 });
  if (Math.abs(o.pace - 1) >= 0.05) out.push({ text: `Floats ${o.pace > 1 ? '+' : '−'}${Math.round(Math.abs(o.pace - 1) * 100)}% speed`, good: o.pace > 1 });
  out.push(o.trouble.length ? { text: paradeFights() ? 'Trouble ahead' : 'Errands ahead', good: false } : { text: paradeFights() ? 'Less trouble' : 'Fewer errands', good: true });
  if (o.time > 0) out.push({ text: `+${o.time} s`, good: true });
  const perk = o.tags?.map((t) => PERKS[t]).find(Boolean);
  if (perk) out.push({ text: perk.text, good: true });
  return out;
}
