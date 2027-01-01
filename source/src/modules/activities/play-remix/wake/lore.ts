import { grade } from '../../missions/career.ts';
import type { Line } from '../../packs/story/cast.ts';
import type { PropKind } from '../../packs/story/props.ts';
import type { Echo, ForkKind, ForkResult, Haul, Perk, Run } from './contract.ts';
import { ofMo } from './mo.ts';

export interface Treasure {
  id: string; kind: PropKind; size: number; name: string;
  the: string;
  fell: Line; got: Line; gone: Line;
  echo: Line[];
  time: number; pay: number;
  boon: string;
}

export const TREASURES: Treasure[] = [
  { id: 'tuba', kind: 'tuba', size: 1.5, name: 'The club tuba', the: 'the club tuba', time: 3, pay: 10, boon: 'Louder honks and +3 s on the way home',
    fell: 'Sal: The club tuba! It’s bouncing off down the side street!', got: 'Sal: The tuba lives. Nobody can play it, but it lives.', gone: 'Sal: Bye, tuba. You were too loud for this world.',
    echo: ['Junie: You saved the tuba! Who’s going to play it?', 'Sal: Not me. I just blow into it emotionally.'] },
  { id: 'guitar', kind: 'guitar', size: 2.6, name: 'Sal’s guitar', the: 'Sal’s guitar', time: 0, pay: 35, boon: 'Busking money inside: +$35',
    fell: 'Sal: My guitar! I know almost two chords!', got: 'Sal: Both chords are safe.', gone: 'Sal: My guitar. Guess I’m a drummer now.',
    echo: ['Junie: Sal, is that your guitar? Play us something!', 'Sal: That was it. That was the song.'] },
  { id: 'acorn', kind: 'acorn', size: 4, name: 'The giant acorn', the: 'the giant acorn', time: 0, pay: 30, boon: 'Acorn fans chip in: +$30',
    fell: 'Sal: The ceremonial acorn! It’s rolling away!', got: 'Sal: Acorn secured. The squirrels will never know.', gone: 'Sal: That acorn belongs to the squirrels now.',
    echo: ['Junie: The ceremonial acorn! I thought we lost that in 2019.', 'Sal: We did. Then we found it. It’s our whole thing.'] },
  { id: 'charter', kind: 'crate', size: 1.2, name: 'The club charter', the: 'the club charter', time: 3, pay: 10, boon: 'Paperwork in hand: +3 s on the way home',
    fell: 'Sal: That’s the club charter! It’s on a very nice napkin!', got: 'Sal: Charter saved. We’re legal. Ish.', gone: 'Sal: There goes our paperwork. We’re a vibe now.',
    echo: ['Junie: The original charter! Why does it smell like pizza?', 'Sal: Historic pizza.'] },
];
export const treasureOf = (id: string | undefined) => TREASURES.find((t) => t.id === id);

export const CUTOFF_TIME = 3;

export const DETOURS: { why: string; line: Line }[] = [
  { why: 'Mo’s taking the scenic way', line: ofMo('Sal: Mo’s going the long way. {He} thinks it’s faster. It isn’t.') },
  { why: ofMo('Mo wants to pass {his} crush’s dorm'), line: ofMo('Sal: {He}’s looping past {his} crush’s place. Again. We can cut {him} off!') },
  { why: 'Mo’s GPS is from 2011', line: ofMo('Sal: {His} GPS still thinks that road is closed. Shortcut!') },
  { why: ofMo('Mo forgot which way {he}’s going'), line: ofMo('Sal: {He}’s lost. Confidently. Let’s get ahead of {him}.') },
];

export const FOUND = ['40 lanyards', 'one very old burrito', 'the glitter box', 'eleven left shoes', 'a single maraca', 'Sal’s backup pillow', 'mystery keys (not Sal’s)', 'the emergency stapler'];

export function forkCredit(r: Pick<ForkResult, 'kind' | 'took'>, stake: number) {
  if (r.took === 'stayed') return 0;
  if (r.took === 'won') return stake + 0.5;
  return r.kind === 'cutoff' ? Math.max(0, stake - 2) : 0;
}

export interface Tally { got: number; total: number; rescued: number; credit: number }

export function chaseMark(t: Tally) {
  if (!t.total) return 1;
  return grade((t.got - t.rescued * 0.5 + t.credit) / t.total, 0.68, 0.9);
}

export const chasePay = (got: number, perk?: Perk) => Math.round((got * 5 * (perk === 'cheer' ? 1.5 : 1)) / 5) * 5;

export function settleHaul(got: number, of: number, forks: ForkResult[]): Haul {
  const treasures = forks.filter((f) => f.kind === 'prize' && f.took === 'won' && f.treasure).map((f) => f.treasure!);
  const headstart = Math.min(5, forks.filter((f) => f.kind === 'cutoff' && f.took === 'won').length * CUTOFF_TIME + treasures.reduce((t, id) => t + (treasureOf(id)?.time ?? 0), 0));
  return { got, of, forks, treasures, headstart };
}

export const raceTime = (left: number, perk?: Perk) => (left / 17 + 3) * (perk === 'headstart' ? 1.15 : 1);
export function racePace(mine: number, secs: number, left: number, speed: number) {
  const eta = Math.min(secs, left / Math.max(12, speed) + 1.8);
  return Math.min(30, Math.max(8, (mine / Math.max(0.5, eta)) * 1.2));
}

export function meetPace(mine: number, left: number, speed: number) {
  const secs = Math.max(2, left / Math.max(15, speed) - 2);
  return Math.min(28, Math.max(8, (mine / secs) * 1.2));
}

export function echoOf(f: ForkResult): Echo | null {
  const t = treasureOf(f.treasure);
  if (f.kind === 'prize') {
    if (!t) return null;
    if (f.took === 'won') return { lines: t.echo, tag: t.name.replace(/^The (.)/, (_m, c: string) => c.toUpperCase()), prop: t.kind };
    if (f.took === 'lost') return { lines: [`Sal: I almost saved ${t.the}. Almost is my best event.`] };
    return { lines: [`Sal: ${t.name} is out there somewhere. Living its truth.`] };
  }
  if (f.took === 'won') return { lines: [ofMo('Junie: Mo says you appeared out of nowhere. {He}’s calling it witchcraft.')], tag: 'Headed off Mo' };
  if (f.took === 'lost') return { lines: ['Sal: My shortcut was more of a longcut.'] };
  return null;
}

export function ending(run: Run, got: number, of: number): { lines: Line[]; tags: string[]; props: PropKind[] } {
  const lines: Line[] = got < of * 0.7 ? ['Junie: A few boxes! We’ll call it a minimalist club.', ...(run.roused ? [] : ['Sal: The rest are on a gap year.'])]
    : [got >= of ? 'Junie: Every single box! And Sal, upright!' : 'Junie: Most of a club’s worth of boxes! And Sal, upright!'];
  const forks = run.haul?.forks ?? [];
  const echoes = forks.map(echoOf).filter((e): e is Echo => !!e);
  const all: (Echo | undefined)[] = [run.roused, ...echoes, run.home];
  const bold = forks.filter((f) => f.took !== 'stayed').map(echoOf).filter((e): e is Echo => !!e);
  const again = run.home?.tag === 'Second look';
  const chase = again ? null : bold[0] ?? (forks.length ? { lines: ['Junie: You stuck with Mo the whole way? Loyal. Slightly concerning.'] } : null);
  if (run.roused) lines.push(...run.roused.lines.slice(0, 2));
  else if (got >= of * 0.7) lines.push('Sal: I’m growing.');
  if (chase) lines.push(...chase.lines.slice(0, 2));
  if (run.home) lines.push(...run.home.lines.slice(0, 1));
  return { lines, tags: all.flatMap((e) => (e?.tag ? [e.tag] : [])), props: [...new Set(all.flatMap((e) => (e?.prop ? [e.prop] : [])))].slice(0, 3) };
}

export function pilotTakes(kind: ForkKind, force: string | undefined) {
  if (!force) return true;
  return force === 'all' || force.split('+').includes(kind);
}
