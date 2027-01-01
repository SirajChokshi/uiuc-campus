import type { Ctx } from '../../../../core/types.ts';
import { SHOW, showJob as original } from '../../packs/garage/jobs.ts';
import type { Stunts } from '../../packs/garage/stunts.ts';
import type { PackActivity } from '../../packs.ts';
import type { Step } from '../../plan.ts';
import type { Sites } from '../../sites.ts';
import { ACTS, BRIEFS, DEZ } from './briefs.ts';
import { briefFor, LEN, parseForced, target, type Forced } from './rules.ts';
import { Show } from './show.ts';

let pending: Forced | null = null;
let lastKey = -1, turn = -1;

const page = () => (typeof window === 'undefined' ? undefined : (window as unknown as { game?: { ctx?: Ctx }; showDebug?: unknown }));

function expose() {
  const w = page();
  if (!w) return;
  w.showDebug = {
    briefs: BRIEFS.map((b) => b.id), acts: [...ACTS],
    start(q: string) {
      const A = page()?.game?.ctx?.services.activities;
      if (!A) return;
      if (A.active) A.abandon();
      pending = parseForced(q);
      A.start(SHOW);
      setTimeout(() => { pending = null; }, 8000);
    },
  };
}

export function showJob(sites: Sites, stunts: () => Stunts | undefined): PackActivity | null {
  const base = original(sites, stunts);
  if (!base) return null;
  expose();
  return {
    ...base,
    description: 'Dez books you a different crowd every show. Bank your stunt points or risk them for a bigger multiplier, take requests around campus and outdo rival performers.',
    plan(from, n, rng) {
      const old = base.plan(from, n, rng);
      if (!old || n < 0 || !rng) return old;
      const forced = pending ?? parseForced(page()?.game?.ctx?.config?.params?.get('show'));
      const key = rng();
      if (key !== lastKey) { lastKey = key; turn = turn < 0 ? Math.max(0, n) : turn + 1; }
      const brief = briefFor(turn, forced?.brief);
      let show: Show | null = null;
      const step: Step = {
        type: 'custom', text: `Put on a show for ${brief.crowd}`, at: old.steps[0].at, radius: 5,
        intro: [brief.host, brief.intro],
        script: { hide: () => show?.hidden ?? true, tick: (_s, dt) => show?.tick(dt) ?? false, draw: (_s, fx) => show?.draw(fx) },
      };
      return {
        reward: old.reward, time: LEN, steps: [step], vehicle: old.vehicle, finale: [DEZ, old.finale?.[1] ?? ''],
        script: {
          police: false, traffic: 0.8, countdown: 3, timeout: 'The crowd wanted more',
          begin(s) {
            const q = stunts();
            if (!q || !s.ride) { s.fail('No car for the show'); return; }
            pending = null;
            show = s.data.show = new Show(s, q, s.ride, brief, target(s.completions(SHOW)), rng, forced);
            s.data.st = q;
          },
        },
      };
    },
  };
}
