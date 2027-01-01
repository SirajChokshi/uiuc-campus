import { talk } from '../../packs/story/beats.ts';
import type { Line } from '../../packs/story/cast.ts';
import { via, type Base, type Chapter, type Script, type World } from '../../packs/story/chapter.ts';
import { waitingSpot } from '../../packs/story/framing.ts';
import { allowanceFor } from '../../packs/story/pacing.ts';
import { checkpoint } from '../../packs/story/resume.ts';
import type { Char, Stage } from '../../packs/story/stage.ts';
import { kit, type Step } from '../../plan.ts';
import { arlo } from './arlo/index.ts';
import { arrival } from './arrival/index.ts';
import { bea } from './bea/index.ts';
import { PARTY, type CrewId, type Grounds, type Ledger, type Member, type Rank } from './contract.ts';
import { sayFirst } from './kit.ts';
import { chain, nest } from './nest.ts';
import { copyLedger, fillTo, forced, layOut, readForced, ridersOf, type Posts } from './plan.ts';
import { chipAgain, of, Run } from './run.ts';
import { sal } from './sal/index.ts';
import { castCrew, extra, guardStage } from '../story-cast.ts';

export const MEMBERS: Record<CrewId, Member> = { arlo, bea, sal };
const LAST = ['Sherman Hall', 'Illini Tower', 'Krannert Center for the Performing Arts'];
const FIRST_KEPT = 1;

let held: { seed: number; at: Map<number, Ledger> } | null = null;

const hook = globalThis as { finale?: unknown; location?: { search: string } };
if (hook.location) Object.assign(forced, readForced(hook.location.search));
let live: Run | null = null;
hook.finale = {
  force(f: typeof forced) { for (const k of Object.keys(forced) as (keyof typeof forced)[]) delete forced[k]; Object.assign(forced, f); held = null; },
  get run() { return live; },
  get ledger() { return live && copyLedger(live.ledger); },
  variants: () => Object.values(MEMBERS).flatMap((m) => m.variants.map((v) => `${m.who}:${v.id}`)),
  jump(round: number) {
    const r = live;
    if (!r) return;
    const i = r.st.s.plan.steps.indexOf(r.steps[Math.min(3, round)]);
    if (i >= 0) r.st.s.goto(i);
  },
};

export function grounds(w: World, base: Base, next: Base): Grounds {
  const { A } = w, home = A.finish(via(w, base.stop, next, 600, LAST)[1]);
  const gate = home.to, lawn = A.sites.nearby(gate.curb, 55, 70, kit.yawTo(gate.center, gate.curb)), facing = kit.yawTo(lawn, gate.curb);
  return { w, A, base, gate, lawn, facing, back: A.beside(lawn, 6, facing + Math.PI), fans: [extra('Kofi', 3118, 'fan'), extra('Ines', 9127, 'fan')] };
}

function script(told: Chapter, w: World, base: Base, next: Base, retry: boolean): Script {
  castCrew();
  const old = told.script(w, base, next, retry), { A, fair } = w, g = grounds(w, base, next);
  if (!retry || !held) held = { seed: forced.seed ?? (Math.floor(Math.random() * 1e6) + 1), at: new Map() };
  const mem = held, posts: Posts = layOut(A, base.stop, g.gate, Object.values(MEMBERS), mem.seed);
  const kept = (round: number) => {
    const l = copyLedger(mem.at.get(round) ?? { seed: mem.seed, done: [] });
    fillTo(l, round, posts);
    return l;
  };
  const restore = (round: number) => (st: Stage) => { of(st).ledger = kept(round); };

  const steps: Step[] = [
    old.steps[0],
    talk({ at: base.host, with: ['junie', 'chip'], text: `Get ready for ${fair}`,
      enter: (st) => { if (!retry) st.carry([st.recall('chip') === 2 ? 'Chip: Good morning. Please let me help. See, I learned.' : 'Chip: Morning! I came to return the favor.']); },
      lines: retry ? ['Junie: Round two. Same crew, same optimism.'] : ['Junie: Arlo, Bea and Sal are all stuck somewhere. Separately!', 'Junie: You pick who we grab first. They get to theme our table.'] }),
    old.steps[2],
  ];
  const marks: Step[] = [];
  for (const round of [0, 1, 2] as Rank[]) {
    const seek = Run.seek(posts, round, 28), rescue = Run.rescue(posts, round);
    if (round < FIRST_KEPT) { const both = chain(seek, rescue); marks.push(both); steps.push(both); continue; }
    marks.push(seek);
    {
      const l = kept(round), car = posts[l.done[round - 1].who].stop;
      checkpoint({ car, crew: ['junie', ...ridersOf(l)], setup: (st) => { restore(round)(st); st.parkFollowers(true); st.exit('chip'); } }, seek);
    }
    steps.push(seek, rescue);
  }

  const end = kept(3), from = posts[end.done[2].who].stop;
  const final = nest({
    text: `Floor it to ${fair}`, at: g.gate.lane, time: allowanceFor(arrival.par.drive), radius: 13,
    section: { trouble: 'clock', to: g.gate.lane, yaw: g.gate.yaw },
    open: (st) => { const r = of(st); fillTo(r.ledger, 3, posts); r.keep(3, r.ledger); },
    build: (st) => {
      const r = of(st), step = arrival.drive(r.ending(arrival.dress, true)), sc = step.script!;
      step.script = { ...sc, enter: (s) => {
        sc.enter?.(s);
        r.gifts();
        if (r.past.fund === PARTY) st.carry(['Junie: Our balloon arch is already up. I bet there’s a line!']);
      } };
      return [step];
    },
    skip: (st) => { const f = of(st).ending(arrival.dress, true); f.ledger.arrival ??= { won: false }; },
  });
  marks.push(final);
  checkpoint({ car: from, crew: ['junie', ...ridersOf(end)], setup: (st) => { restore(3)(st); chipAgain(st, A, from); } }, final);

  const walk = nest({
    text: 'Rush to your table with the crew', at: g.lawn, time: allowanceFor(arrival.par.walk), radius: 5,
    section: { trouble: 'clock', to: g.lawn, crew: ['junie', 'arlo', 'sal', 'bea', 'chip'] },
    open: (st) => { const r = of(st); fillTo(r.ledger, 3, posts); r.keep(4, r.ledger); },
    build: (st) => { const r = of(st), f = r.ending(arrival.dress, false); r.chipArrives(); return [arrival.walk(f)]; },
    skip: (st) => { of(st).ending(arrival.dress, false); },
  });
  const all: Char[] = ['junie', 'arlo', 'sal', 'bea', 'chip'];
  checkpoint({ car: g.gate, walk: A.sites.open(waitingSpot(g.gate, [g.gate.dx, g.gate.dz], 0, 1, 3), 14, 1), crew: all, setup: (st) => { restore(4)(st); st.parkFollowers(true); } }, walk);

  const coda = old.steps[old.steps.length - 1], enter = coda.script!.enter;
  coda.script!.enter = (s) => {
    const st = s.data.story as Stage, f = of(st).ending(arrival.dress, false);
    const lines: Line[] = arrival.curtain(f).slice(0, 2);
    if (!s.note) s.note = f.theme.name;
    enter?.(s);
    sayFirst(st, lines);
  };
  steps.push(final, walk, coda);

  return {
    ...old, steps,
    setup(st) {
      guardStage(st);
      old.setup?.(st);
      const r = (live = new Run(st, g, posts, MEMBERS, { seed: mem.seed, done: [] }));
      r.steps = marks;
      r.keep = (round, l) => { mem.at.set(round, copyLedger(l)); };
      st.s.cleanup(() => { if (live === r) live = null; });
    },
  };
}

export const finale = (told: Chapter): Chapter => ({
  ...told, secs: Math.max(told.secs, 300),
  about: (w) => `${w.fair} is here, and the whole crew is scattered. Pick who to rescue first, sort out their trouble and open the fair your choices made.`,
  script: (w, base, next, retry) => script(told, w, base, next, retry),
});
