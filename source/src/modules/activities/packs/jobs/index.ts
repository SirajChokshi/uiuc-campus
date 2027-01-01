import { gigIdBlocked } from '../../peaceful-gigs/index.ts';
import type { XZ } from '../../../../core/data.ts';
import type { Vehicle, VehicleKind } from '../../../vehicles/api.ts';
import type { Icon } from '../../icons.ts';
import { gist } from '../../lore.ts';
import { definePack, type PackActivity, type PackHost, type Session } from '../../packs.ts';
import { fromRealStart } from '../../play-popin/realstart.ts';
import { waits } from '../../play-popin/waits.ts';
import { rngFrom } from '../../sites.ts';
import { bindFire, FireShift, planFire } from './fire.ts';
import { brief as fireBrief } from '../../play-jobs/fire/chain/plan.ts';
import { medicJob } from '../../play-remix/medic/index.ts';
import { movingJob as remixJob } from '../../play-remix/moving/index.ts';
import { paradeJob } from '../../play-remix/parade/index.ts';
import { Patrol as PursuitShift, planPursuit } from '../../play-popin/pursuit/patrol.ts';
import { Roads, type Rng, type Stop } from './roads.ts';
import { Career, MAX_LEVEL, fireLevel, levelRate, medicLevel, moveLevel, paradeLevel, rankOf, streakRate, type Store } from './rules.ts';
import { clearLeftovers, shiftPlan, tendLeftovers, type Outcome, type Setup, type Shift } from './shift.ts';
import { GOALS, withGoal } from '../../nplay/goals.ts';

interface Def<T> {
  id: string; kind: string; name: string; blurb: string; vehicle: VehicleKind; paint?: string;
  timeout: string; traffic?: number; crowd?: number;   lineup?: boolean;
  brief(level: number): string;
  plan(roads: Roads, from: XZ, level: number, rng: Rng, rough: boolean): Setup<T> | null;
  open(c: Setup<T>): { text: string; first: Stop; time: number };
  make(s: Session, c: Setup<T>, v: Vehicle): Shift<T>;
  goal?: string; work?(level: number): number;
}
const def = <T>(d: Def<T>) => d as unknown as Def<unknown>;
const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

type Look = readonly [string, string, Icon, VehicleKind];
const MEDIC: Look = ['paramedic', '#3fd6b5', 'cross', 'ambulance'], PARADE: Look = ['parade_escort', '#e868b0', 'intro', 'sedan'], FIRE: Look = ['firefighter', '#ff6a2a', 'bolt', 'firetruck'], MOVE: Look = ['furniture_delivery', '#f2a65a', 'delivery', 'pickup'];
const PATROL: Look = ['pursuit', '#5b8cff', 'dash', 'police'];
const ROSTER = [MEDIC, PATROL, PARADE, FIRE, MOVE];
const ORDINARY: VehicleKind[] = ['sedan', 'hatchback', 'suv', 'sports'];
const look = ([kind, , , vehicle]: Look) => ({ kind, vehicle });

const BLANK: Store = { num: () => 0, set() {} };
let store: Store = BLANK;
let host: PackHost | undefined;

let again: { id: string; at: number; until: number } | undefined;
let seatedAt = 0;

function jobs(tales: string[]): Def<unknown>[] {
  const moving = remixJob();
  return [
    def({ id: 'jobs-medic', ...look(MEDIC), name: 'Paramedic run',
      ...medicJob() }),
    def({ id: 'jobs-pursuit', ...look(PATROL), name: 'Patrol pursuit', traffic: 0.35,
      blurb: 'Work a chain of cases against campus pranksters. Spin them out, call roadblocks, run stakeouts and stings, and corner their ringleader.',
      timeout: 'The trail went cold', brief: (n) => `${n <= 4 ? 3 : 4} cases building up to the ringleader.`,
      plan: (r, f, n, rng) => planPursuit(r, f, n, rng),
      open: (c) => ({ text: 'Answer the first call', first: c.start, time: c.plan.time }), make: (s, c, v) => new PursuitShift(s, c, v) }),
    def({ id: 'jobs-parade', ...look(PARADE), name: 'Parade escort', paint: '#f26a1b', ...paradeJob() }),
    def({ id: 'jobs-fire', ...look(FIRE), name: 'Fire crew', traffic: 0.35,
      blurb: 'Answer a chain of calls across campus. Cut off spreading fires, free trapped people and decide which blaze comes first.',
      timeout: 'Another crew had to take over', brief: fireBrief,
      plan: planFire, open: (c) => ({ text: 'Race to the fire', first: c.plan.scenes[0].stop, time: c.plan.scenes[0].time }), make: (s, c, v) => new FireShift(s, c, v) }),
    def({ id: 'jobs-moving', ...look(MOVE), name: 'Moving day', paint: '#13294b', ...moving, make: (s, c, v) => moving.make(s, c, v, tales) }),
  ];
}

let defs: Def<unknown>[] = [];
const priced = new Map<string, number>();

function refresh() {
  if (!host || host.active) return;
  for (const d of defs) {
    const a = host.activities.find((q) => q.id === d.id);
    if (!a) continue;
    const c = new Career(store, d.id);
    if (!priced.has(d.id)) priced.set(d.id, a.reward);
    a.name = `${d.name} · ${c.mastered ? 'Master' : `Level ${c.level}`}`;
    a.description = describe(d, c);
    const n = rise(d, c.level);
    a.reward = Math.round((priced.get(d.id)! * n) / 5) * 5;
  }
}
const rise = (d: Def<unknown>, level: number) => {
  const work = (n: number) => (d.work ? d.work(n) : d.id === 'jobs-medic' ? medicLevel(n).patients * 0.8 + 0.5 : d.id === 'jobs-pursuit' ? (n <= 4 ? 3 : 4) : d.id === 'jobs-parade' ? paradeLevel(n).length / paradeLevel(n).fast : d.id === 'jobs-fire' ? fireLevel(n).calls + fireLevel(n).blazes * 0.3 : moveLevel(n).drops) * levelRate(n);
  return work(level) / work(1);
};

function describe(d: Def<unknown>, c: Career) {
  const parts = [d.blurb, `Up next as ${rankOf(c.level)}: ${d.brief(c.level)}`, c.mastered ? 'All levels mastered.' : `${c.cleared} of ${MAX_LEVEL} levels cleared.`];
  if (c.streak) parts.push(`Streak ${c.streak}, worth +${Math.round(streakRate(c.streak + 1) * 100)}% next time.`);
  if (c.best > 1) parts.push(`Best streak ${c.best}.`);
  return withGoal(d.id, parts.join(' '));
}

function ended(o: Outcome) {
  if (!host) return;
  const now = host.ctx.time;
  again = { id: o.id, at: now + 3, until: now + 60 };
  dirty = true;
}
let dirty = false;

const offer = (h: PackHost) => {
  const v = h.car, now = h.ctx.time;
  if (!v || h.active || h.ctx.state.health <= 0 || (h.ctx.services.police?.level ?? 0) > 0) return undefined;
  const last = again && defs.find((q) => q.id === again!.id);
  const d = last?.lineup && ORDINARY.includes(v.kind) && now < again!.until ? last : defs.find((q) => q.vehicle === v.kind);
  if (d && gigIdBlocked(d.id, d.name)) return undefined;
  if (!d || !priced.has(d.id)) return undefined;
  if (again && now >= again.until) again = undefined;
  if (again?.id === d.id) return now >= again.at ? d : undefined;
  const slow = Math.abs(v.speed) < 6, fresh = now - seatedAt < 30;
  if (d.lineup) return undefined;
  if (d.vehicle === 'pickup') return fresh && slow ? d : undefined;
  return fresh || slow ? d : undefined;
};

export default definePack({
  kinds: Object.fromEntries(ROSTER.map(([kind, color, icon, vehicle]) => [kind, { color, icon, fits: (k: VehicleKind) => k === vehicle || (kind === PARADE[0] && ORDINARY.includes(k)) }])),
  build({ sites, pc, ctx }) {
    again = undefined; dirty = false; host = undefined; priced.clear(); clearLeftovers();
    store = BLANK;
    const roads = new Roads(sites);
    if (ctx) roads.router = (a, b) => ctx.services.world?.route(a, b, 'drive') ?? [];
    if (!roads.usable) { defs = []; return []; }
    defs = jobs((pc.lore?.all ?? []).filter((l) => /move-in|moving day|"the turn"/i.test(l.name) && l.text).map((l) => gist(l.text)));
    for (const d of defs) if (d.goal) GOALS[d.id] = d.goal;
    const out: PackActivity[] = [];
    for (const d of defs) {
      const sample = d.plan(roads, sites.spawn, 1, rngFrom(d.id), true);
      if (!sample) continue;
      out.push({
        id: d.id, kind: d.kind, name: `${d.name} · Level 1`, description: describe(d, new Career(store, d.id)), at: sites.spawn, reward: sample.pay, start: 'anywhere',
        plan(from, attempt, rng) {
          let c = d.plan(roads, from, new Career(store, d.id).level, rng, attempt < 0);
          if (!c) return null;
          let extra = 0;
          if (ctx && attempt >= 0 && !d.lineup && d.id !== 'jobs-pursuit') ({ c, extra } = fromRealStart(roads, c, from, (f) => d.plan(roads, f, c!.level, rng, false), (q) => d.open(q).first.lane, (q) => waits(ctx, roads, d.vehicle, q)));
          const o = d.open(c);
          const plan = shiftPlan(c, { kind: d.vehicle, color: d.paint, text: o.text, first: o.first.lane, time: o.time + extra, timeout: d.timeout, traffic: d.traffic, crowd: d.crowd, lineup: d.lineup, make: d.make, done: ended });
          if (attempt < 0) plan.steps[0].time = undefined;
          return plan;
        },
      });
    }
    return out;
  },
  setup(h) {
    host = h; store = h.eco; bindFire(h.sites, h.ctx);
    refresh();
    h.ctx.events.on('vehicle:enter', () => { seatedAt = h.ctx.time; });
    h.ctx.interactions.add({
      at: null, priority: -5, enabled: () => !!offer(h),
      label: () => {
        const d = offer(h);
        if (!d) return '';
        const c = new Career(store, d.id);
        return `${again?.id === d.id ? (c.streak ? 'Next' : 'Retry') : 'Start'}: ${d.name} level ${c.level}${c.streak ? ` (streak ${c.streak})` : ''}`;
      },
      run: () => { const d = offer(h); if (d) h.start(d.id); },
    });
  },
  update(dt, h) { tendLeftovers(dt, !!h.active); if (dirty && host && !host.active) { dirty = false; refresh(); } },
});
