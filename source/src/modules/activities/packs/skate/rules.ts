import type { SkateSession, TrickKind } from '../../../skate/api.ts';
import type { Medal } from '../../api.ts';
import { teachCalls } from '../../keys-skate/hints.ts';

export type Ladder = [number, number, number];
export const MEDALS: Medal[] = ['bronze', 'silver', 'gold'];
export const title = (m: string) => m[0].toUpperCase() + m.slice(1);
export const fmt = (n: number) => Math.round(n).toLocaleString('en-US');

export const LESSON = { seconds: 90, ladder: [4, 8, 12] as Ladder, limit: 16 };
export const JAM = { seconds: 90, ladder: [2000, 8000, 20000] as Ladder };

export const rankOf = (score: number, l: Ladder) => l.filter((t) => score >= t).length;
export const medalOf = (score: number, l: Ladder): Medal | null => MEDALS[rankOf(score, l) - 1] ?? null;

export function climb(score: number, l: Ladder) {
  const r = rankOf(score, l);
  if (r === 3) return 1;
  const from = r ? l[r - 1] : 0;
  return (r + Math.max(0, score - from) / (l[r] - from)) / 3;
}

export const JUDGES: SkateSession = {
  maxMult: 5,
  dodge: true,
  worth({ kind }, times) {
    const lean = { ollie: 1, flip: 1, grab: 1.25, grind: 1.2, manual: 0.5, spin: 1.4, gap: 1 }[kind];
    return kind === 'manual' ? lean : lean * Math.max(0.45, 1 - 0.1 * Math.max(0, times - 1));
  },
};

export interface Chain { points: number; count: number }

export class Jam {
  score = 0;
  best = 0;
  bank(c: Chain) {
    this.score += c.points;
    this.best = Math.max(this.best, c.points);
    return c.points;
  }
}

export interface Trick { name: string; kind: TrickKind; spin?: number }
export type Hint = [string[], string[], string];
const JUMP: Hint = [['Space'], ['A'], 'Ollie'];
const IN_AIR = (k: string, p: string, t: string): Hint[] => [JUMP, [[k], [p], t]];
const HOP: Hint = [['E'], ['X'], 'Press beside a ledge or rail'];
const LINKS: Hint[] = [[['E'], ['X'], 'Hold to link with a manual'], [['Space'], ['A'], 'Jump out of it']];

export interface Call { id: string; text: string; hints: Hint[];   quips: string[]; trick?(t: Trick, before: Trick | undefined): boolean;   chain?: number }

const spins = (t: Trick) => t.kind === 'spin' || (t.spin ?? 0) > 0;
const after = (a: TrickKind, k: TrickKind) => (t: Trick, b?: Trick) => t.kind === k && b?.kind === a;

const CALLS = {
  ollie: { id: 'ollie', quips: ['Hop! Like you remembered a due date.', 'A little hop to warm up. Formally, an ollie.'], text: 'Land an ollie', hints: [JUMP], trick: (t: Trick) => t.kind !== 'manual' && t.kind !== 'grind' },
  flip: { id: 'flip', quips: ['Make the board flip. I brought a foam finger for this.', 'Spin the board. Try to still be above it after.'], text: 'Land a flip trick', hints: IN_AIR('E', 'X', 'Flip in the air'), trick: (t: Trick) => t.kind === 'flip' },
  manual: { id: 'manual', quips: ['Two wheels. Budget cuts took the other two.', 'Balance it like five classes and a social life.'], text: 'Hold a manual', hints: [[['W'], ['LS ↑'], 'Get rolling'], [['E'], ['X'], 'Hold to manual']], trick: (t: Trick) => t.kind === 'manual' },
  grind: { id: 'grind', quips: ['Scrape along that. It’s called applied physics.', 'Grind time. The concrete has been expecting you.'], text: 'Grind a ledge or rail', hints: [HOP], trick: (t: Trick) => t.kind === 'grind' },
  grab: { id: 'grab', quips: ['Grab it like the last seat in the library.', 'Hold onto the board up there. It gets lonely.'], text: 'Land a grab', hints: IN_AIR('Shift', 'B', 'Press in the air to grab'), trick: (t: Trick) => t.kind === 'grab' },
  spin: { id: 'spin', quips: ['Spin around and check nobody saw the last one.', 'Half a turn, whole new major.'], text: 'Land a 180', hints: [JUMP, [['A', 'D'], ['LS'], 'Turn in the air']], trick: spins },
  link: { id: 'link', quips: ['Flip and stick the balance. My knees said no, so you go.', 'Flip into a manual. Fluid, like my career plans.'], text: 'Flip into a manual', hints: IN_AIR('E', 'X', 'Flip and keep holding'), trick: after('flip', 'manual') },
  into: { id: 'into', quips: ['Ride off that edge and keep the cool going.', 'From the grind straight into balance. Very résumé.'], text: 'Grind into a manual', hints: [HOP, [['E'], ['X'], 'Keep holding as you ride off']], trick: after('grind', 'manual') },
  two: { id: 'two', quips: ['Two tricks in a row. Think of it as a group project.', 'Pair them up. Even tricks need a study buddy.'], text: 'Chain 2 tricks in one combo', hints: LINKS, chain: 2 },
  three: { id: 'three', quips: ['Three in a row. That’s basically a credit hour.', 'Three tricks, one line. Minimum viable combo.'], text: 'Chain 3 tricks in one combo', hints: LINKS, chain: 3 },
  four: { id: 'four', quips: ['Four in one go. I’m logging this as research.', 'Four tricks. My attention span only has two.'], text: 'Chain 4 tricks in one combo', hints: LINKS, chain: 4 },
  out: { id: 'out', quips: ['Manual, then flip out. I do that every Sunday.', 'Balance first. Panic second. Make the panic a flip.'], text: 'Manual into a flip', hints: [[['E'], ['X'], 'Hold to manual'], [['Space', 'E'], ['A', 'X'], 'Jump out and flip']], trick: after('manual', 'flip') },
  reach: { id: 'reach', quips: ['Balance first, then grab it. Multitasking!', 'Coast on two wheels and snatch the board. Extra credit.'], text: 'Manual into a grab', hints: [[['E'], ['X'], 'Hold to manual'], [['Space', 'Shift'], ['A', 'B'], 'Jump out and grab']], trick: after('manual', 'grab') },
} satisfies Record<string, Call>;
teachCalls(CALLS);

type Id = keyof typeof CALLS;
const ORDER: Id[] = ['ollie', 'flip', 'manual', 'grind', 'grab', 'spin', 'two', 'link', 'grind', 'three', 'into', 'four'];
const EASY: Id[] = ['flip', 'manual', 'grab', 'spin'];
const ENCORE: Id[] = ['spin', 'grab', 'grind', 'link', 'three', 'into'];
const PAIRS: Id[] = ['link', 'out', 'reach'];

export function shuffle<T>(list: T[], rng: () => number) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

function rematch(grinds: boolean, rng: () => number): Id[] {
  const [a, b, c] = shuffle(PAIRS, rng);
  const tiers: Id[][] = [EASY, ['two', a, b, grinds ? 'grind' : c], grinds ? ['three', 'four', c, 'into'] : ['three', 'four', 'spin', 'grab']];
  return tiers.flatMap((t) => shuffle(t, rng));
}

export class Lesson {
  done = 0;
  private list: Call[];
  private spare: Id[];
  private chain: Trick[] = [];
  private fresh = 0;
  private early = false;
  private rng: () => number;

  constructor(grinds: boolean, rng: () => number, again = false) {
    this.rng = rng;
    const ok = (k: Id) => grinds || (k !== 'grind' && k !== 'into');
    this.list = (again ? rematch(grinds, rng) : ORDER.filter(ok)).map((k) => CALLS[k]);
    if (!grinds && !again) { this.list[this.list.indexOf(CALLS.two)] = CALLS.flip; this.list.splice(3, 0, CALLS.two); }
    this.spare = (again ? [...ENCORE, 'out', 'reach'] as Id[] : ENCORE).filter(ok);
    while (this.list.length <= LESSON.limit) this.list.push(this.pick(this.spare, ...this.list.slice(again ? -3 : -1).map((c) => c.id)));
  }
  get call() { return this.list[this.done]; }
  get linked() { return this.call.chain ? Math.min(this.fresh, this.call.chain) : 0; }

  private pick(from: Id[], ...not: string[]): Call {
    const pool = from.filter((k) => !not.includes(k));
    return CALLS[pool[Math.floor(this.rng() * pool.length)]];
  }

  private answers(t: Trick, n: number) {
    const c = this.call;
    return c.chain ? n >= c.chain : !!c.trick?.(t, this.chain[this.chain.length - 1]);
  }
  private advance() { this.done++; this.fresh = 0; return true; }

  holding(t: Trick) {
    if (this.early || !this.answers(t, this.fresh + 1)) return false;
    this.early = true;
    return this.advance();
  }
  trick(t: Trick) {
    const paid = this.early && (t.kind === 'grind' || t.kind === 'manual');
    if (paid) this.early = false;
    const hit = !paid && this.answers(t, this.fresh + 1);
    this.chain.push(t);
    this.fresh++;
    return hit && this.advance();
  }
  swap() {
    const c = this.call;
    this.list[this.done] = this.pick(EASY, c.id, this.list[this.done + 1]?.id ?? '', this.list[this.done - 1]?.id ?? '');
    this.fresh = 0;
  }
  end() { this.chain = []; this.fresh = 0; this.early = false; }
}
