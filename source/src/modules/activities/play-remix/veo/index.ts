import type { XZ } from '../../../../core/data.ts';
import { shiftJob } from '../../packs/veo/jobs.ts';
import type { Network } from '../../packs/veo/hubs.ts';
import type { Rides } from '../../packs/veo/rides.ts';
import { dist } from '../../graph.ts';
import type { PackActivity } from '../../packs.ts';
import { fixture, onStart } from '../../play-world/veo/keep.ts';
import { deal, homeSet, stageHome, stageHub, takeHome, takeShift } from '../../play-world/veo/shift.ts';
import { rngFrom } from '../../sites.ts';
import { kit, type Plan, type Step } from '../../plan.ts';
import { LEAD } from './api.ts';
import { makeBoard, shapeFor, SHAPES } from './board.ts';
import { expose, wanted } from './debug.ts';
import { Campus } from './ground.ts';
import { mixFor, pair } from './offer.ts';
import { PLAIN } from './plain.ts';
import { QUIRKS } from './quirks/index.ts';
import { Shift, type Setup } from './shift.ts';
import { STRAYS } from './strays/index.ts';
import { leadLook, robinLook, withRobin } from './robin.ts';

export { CROSS, crossJob, SHIFT } from '../../packs/veo/jobs.ts';
export { remixShift as shiftJob };

export const KINDS = [...QUIRKS, ...STRAYS];

export function setupFor(c: Campus, n: number, rng: () => number, want: string[] = []): Setup | null {
  const shape = SHAPES.find((k) => want.includes(k)) ?? shapeFor(n), forced = [PLAIN, ...KINDS].find((k) => want.includes(k.id));
  const board = makeBoard(c, shape, rng);
  if (!board) return null;
  const first = pair({ c, from: c.home, leg: 0, groups: mixFor(n, 0), kinds: KINDS, plain: PLAIN, used: new Set(), toward: board.safe.map((i) => board.demands[i].stop.at), hubs: board.safe, rng, forced });
  return { c, board, n, seed: `veo${Math.floor(rng() * 1e9)}`, kinds: KINDS, forced, first };
}

export function remixShift(net: Network, big: boolean, get: () => Rides | undefined, taken: readonly XZ[] = []): PackActivity | null {
  const old = shiftJob(net, big, get, taken);
  if (!old) return null;
  const home = net.nearest(old.at, (h) => h.fit)?.hub;
  if (!home) return { ...old, plan: (from, n, rng) => withRobin(old.plan(from, n, rng), get()?.h?.ctx.services.characters) };
  let campus: Campus | undefined, live: Shift | null = null, last: unknown = null, tried: { draw: number; n: number; want: string[]; setup?: Setup } | null = null;
  expose(old.id, [...SHAPES, PLAIN.id, ...KINDS.map((k) => k.id)], () => live?.state() ?? last, () => live);
  const reward = kit.wage(150);
  let next: Setup | null = null, dealt = 0, played = 0;
  const upcoming = (n: number) => (next ??= setupFor((campus ??= new Campus(net, big, home)), n, rngFrom(`veo-next:${n}:${dealt++}:${Math.random()}`), wanted(get()?.h?.ctx)));
  onStart(net, old.id, (h, rides) => {
    const n = () => Math.max(played, h.completions?.(old.id) ?? 0);
    upcoming(n());
    fixture(h, homeSet((campus ??= new Campus(net, big, home)).home), old.id, (set, q) => { const S = upcoming(n()); if (S) stageHome(q, rides, S, set, 'stay'); });
  });
  return {
    ...old, reward,
    description: `Help ${LEAD} even out the bikes around campus. Three hubs near ${home.name} are running dry. Choose which stranded Veo to fetch and which hub to fill first: beat the rush before class lets out, chase a tip, and tame the odd quirky bike. For gold: fill each hub on time and handle every bike well.`,
    plan(from, n, rng) {
      if (n < 0) return withRobin(old.plan(from, n, rng), get()?.h?.ctx.services.characters);
      const draw = rng(), again = tried?.draw === draw ? tried : null;
      let peek: number | null = draw;
      tried = { draw, n: again ? again.n : n, want: again ? again.want : wanted(get()?.h?.ctx), setup: again?.setup };
      const same = next && next.forced?.id === [PLAIN, ...KINDS].find((k) => tried!.want.includes(k.id))?.id && (!SHAPES.some((k) => tried!.want.includes(k)) || tried.want.includes(next.board.shape));
      const setup = tried.setup ?? (same ? next : null) ?? setupFor((campus ??= new Campus(net, big, home)), tried.n, () => { const r = peek ?? rng(); peek = null; return r; }, tried.want);
      if (setup) tried.setup = setup;
      if (!setup) return withRobin(old.plan(from, n, rng), get()?.h?.ctx.services.characters);
      const { c, board } = setup, pay = kit.wage(board.par), each = Math.round((pay / 3) * 0.6);
      const plain = leadLook(kit.student(rng, { shirt: '#12a89a', backpack: false })), look = robinLook(plain, get()?.h?.ctx.services.characters);
      let sh: Shift | null = null;
      const steps: Step[] = [];
      board.safe.forEach((h, i) => {
        const d = board.demands[h].stop, at = i ? board.demands[board.safe[i - 1]].stop.at : setup.first[0].spot.at;
        const fetch: Step = {
          type: 'custom', at, radius: 4, text: 'Pick a Veo to bring back',
          npc: i ? undefined : kit.greeter(net.sites, c.home.at, at, look), quiet: i === 0,
          script: { hide: () => !!sh?.seeking, enter() { sh?.beginFetch(fetch); }, tick: () => !!sh?.tickFetch(fetch), draw() {} },
        };
        const drop: Step = {
          type: 'custom', at: d.at, radius: 11, text: `Ride it to the hub at ${d.name}`, pay: i < 2 ? each : undefined,
          script: { hide: () => !sh?.off, enter() { sh?.beginRide(drop); }, tick: (_s, dt) => !!sh?.tickRide(drop, dt), draw() {} },
        };
        steps.push(fetch, drop);
      });
      const plan: Plan = {
        reward: pay - each * 2, steps, finale: [LEAD, 'Every hub is stocked again. Thanks for the help!'],
        script: {
          police: false, traffic: 0.5, crowd: 0.7, fastTravel: false,
          stage(_w, h, ahead) {
            if (steps[0].npc) steps[0].npc.appearance = robinLook(plain, h.ctx.services.characters);
            const rides = get();
            if (!rides) return;
            const home = takeHome(h.ctx, setup), set = takeShift(h.ctx, setup);
            if (!ahead && dist(h.here, c.home.at) < 70) return;
            setup.later ??= deal(setup);
            stageHome(h, rides, setup, home, 'leave');
            for (const i of board.safe) stageHub(h, rides, setup, set, i, setup.later.get(i)!);
          },
          begin(s) {
            const host = steps[0].npc, C = s.ctx.services.characters, rides = get();
            if (host) host.appearance = robinLook(plain, C);
            if (!rides) { s.fail('No bikes available'); return; }
            live = sh = new Shift(s, rides, setup);
          },
          tick(_s, dt) { sh?.update(dt); },
          draw(_s, fx) { sh?.draw(fx); },
          end(_s, won) { if (!sh) return; last = sh.state(); sh.clear(won); live = sh = null; played = Math.max(played, setup.n + 1); next = won ? null : setup; },
        },
      };
      return plan;
    },
  };
}
