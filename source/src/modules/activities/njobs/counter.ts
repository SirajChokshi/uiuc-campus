import type { XZ } from '../../../core/data.ts';
import { dist } from '../graph.ts';
import type { LiveRun } from '../missions/flow.ts';
import { jobOf } from '../missions/jobs.ts';
import { kit, type Activity, type Plan, type Step } from '../plan.ts';
import type { Director } from '../session.ts';
import type { Shop } from '../sites.ts';

interface Try { from: XZ; yaw: number; kitchen?: Shop; outdoors: boolean; retried: boolean }
interface Crew { enter(s: Step): void; heard(line: [string, string] | undefined, cuts?: boolean): void; later?: unknown[]; tick(dt: number): void }
interface Gauge { tick(dt: number): void }

const REACH = 150;
export const HANDOVER = ['Here you go, packed and ready!', 'Order’s up. It’s all yours!', 'Thanks for taking this one. Here it is!', 'Fresh off the line. Get it there hot!'];

const taken = new WeakSet<Plan>();

export const handsOver = (a: Activity) => a.kind === 'delivery' && a.dynamic && !a.pack && !a.themed;

export function takeOrder(a: Activity, indoors: boolean, start: () => void) {
  if (!indoors || !handsOver(a)) return false;
  start();
  return true;
}

export function overCounter(p: Plan | null, t: Pick<Try, 'kitchen'> | undefined, here: XZ) {
  const job = p && t?.kitchen ? jobOf(p) : undefined;
  if (!p || !job || job.cab || p.from || p.script || p.vehicle || p.steps.length < 2) return false;
  const first = p.steps[0];
  return job.people.has(first) && !job.deals.has(first) && first.site?.id === t!.kitchen!.business.id && dist(here, first.at) < REACH;
}

export function packOrder<T extends { plan: Plan | null; t: Try }>(made: T, d: Pick<Director, 'here'>): T {
  const { plan, t } = made;
  if (plan && t.kitchen && overCounter(plan, t, d.here())) {
    taken.add(plan);
    plan.steps[0].text = plan.steps[1].text;
  }
  return made;
}

interface Loop {
  d: Director; b: { run(): LiveRun | null }; attempt?: Try; meter?: Gauge; company: Crew; people: object;
  plan(a: Activity, here: XZ, n: number, kitchen: Shop | undefined): { plan: Plan | null; t: Try };
  began(r: LiveRun, seated: boolean): void;
  ended(r: LiveRun, success: boolean): unknown;
}

const loops = new WeakMap<object, Counter>();
const held = new WeakSet<object>();

export const carryingOut = (people: object) => held.has(people);

export function serveAtCounter(flow: object) { loops.set(flow, new Counter(flow as Loop)); }

export function handOver(flow: object, advance: () => void) { loops.get(flow)?.hand(advance); }

class Counter {
  private f: Loop;
  private enter: (s: Step) => void;
  private run?: LiveRun;
  private leg?: Step;
  private served = 0;

  constructor(f: Loop) {
    this.f = f;
    const plan = f.plan.bind(f), began = f.began.bind(f), ended = f.ended.bind(f), crew = f.company;
    const enter = (this.enter = crew.enter.bind(crew)), tick = crew.tick.bind(crew);
    f.plan = (a, here, n, kitchen) => (kitchen ? packOrder(plan(a, here, n, kitchen), f.d) : plan(a, here, n, kitchen));
    f.began = (r, seated) => { this.end(); this.note(r); began(r, seated); };
    f.ended = (r, ok) => { this.end(); return ended(r, ok); };
    crew.enter = (s) => {
      if (this.run?.i === 1 && !this.leg && f.d.indoors()) { this.leg = s; return; }
      this.end(); enter(s);
    };
    crew.tick = (dt) => { if (this.run) this.out(); tick(dt); };
  }

  private note(r: LiveRun) {
    const t = this.f.attempt;
    if (!t || t.outdoors || !taken.has(r.plan)) return;
    const [first, next] = r.plan.steps;
    t.from = [first.at[0], first.at[1]];
    t.yaw = kit.yawTo(first.at, next.at);
    t.outdoors = true;
  }

  hand(advance: () => void) {
    const { d, company, attempt } = this.f, r = this.f.b.run();
    if (!r || r.i !== 0 || r.approach || !taken.has(r.plan)) return;
    const [first, next] = r.plan.steps, P = d.ctx.services.player, fresh = !attempt?.retried;
    if (d.indoors()) { this.run = r; held.add(this.f.people); }
    if (fresh) {
      if (Array.isArray(company.later)) company.later = [];
      if (!first.done && !next.intro) {
        const line: [string, string] = [first.site!.name, HANDOVER[this.served++ % HANDOVER.length]];
        d.say(line); company.heard(line, false);
      }
    }
    advance();
    if (fresh && P.mode === 'foot') P.character?.oneShot?.('receive', { seconds: 0.9 });
    if (this.run) this.f.meter?.tick(0.001);
  }

  private out() {
    if (this.f.d.indoors()) return;
    const s = this.leg;
    this.end();
    if (s) this.enter(s);
  }

  private end() { if (this.run) held.delete(this.f.people); this.run = this.leg = undefined; }
}
