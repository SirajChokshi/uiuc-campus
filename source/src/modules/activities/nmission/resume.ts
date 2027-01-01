import type { XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import type { VehicleKind } from '../../vehicles/api.ts';
import type { Bridge, LiveRun } from '../missions/flow.ts';
import { opening } from '../free-roam/api.ts';
import { freeRoam, type Roam } from '../free-roam/index.ts';
import { wished } from '../free-roam/gate.ts';
import { idAllowed } from '../peaceful-missions/saves.ts';
import { castPlan, type KeptPerson } from '../missions/cast.ts';
import { castSteps } from '../packs/resume/cast.ts';
import { definePack, type Pack, type PackHost } from '../packs.ts';
import { kit, type Activity, type Plan, type PlannerCtx, type Step } from '../plan.ts';
import type { Director } from '../session.ts';
import { rngFrom } from '../sites.ts';

export const KEY = 'intro.resume';
const OWED = 'intro.invite';

export interface Kept {
  from: XZ; seed: string; n: number;
  i: number; total: number; type: string; text: string;
  gems: string[]; had: string[];
  bonus: number;
  cast?: unknown;
}

export function readKept(raw: unknown): Kept | null {
  if (typeof raw !== 'string') return null;
  try {
    const k = JSON.parse(raw) as Kept;
    const list = (l: unknown) => Array.isArray(l) && l.every((x) => typeof x === 'string');
    const ok = Array.isArray(k?.from) && [k.from[0], k.from[1], k.n, k.i, k.total, k.bonus].every(Number.isFinite) && Number.isInteger(k.i) && k.i >= 0
      && [k.seed, k.type, k.text].every((x) => typeof x === 'string') && list(k.gems) && list(k.had);
    return ok ? k : null;
  } catch { return null; }
}

export function stepFor(steps: readonly Step[], k: Pick<Kept, 'i' | 'total' | 'type' | 'text'>) {
  const same = steps[k.i];
  if (same && steps.length === k.total && same.type === k.type) return k.i;
  const named = steps.findIndex((s) => s.type === k.type && s.text === k.text);
  if (named >= 0) return named;
  const like = steps.findIndex((s, i) => s.type === k.type && s.type !== 'go' && s.type !== 'custom' && i > 0);
  return like >= 0 ? like : Math.max(0, Math.min(k.i, steps.length - 1));
}

const onCourse = (s: Step | undefined) => !!s && s.s !== undefined && !!s.script;
export function rideFor(steps: readonly Step[], first: number): VehicleKind | undefined {
  const ask = steps[first - 1];
  if (!ask || !/\(F\)/.test(ask.text)) return undefined;
  return /bike|cycle/i.test(ask.text) ? 'bike' : /scooter/i.test(ask.text) ? 'scooter' : 'hatchback';
}

interface Try { a: Activity; from: XZ; n: number; seed: string; cast?: KeptPerson[] }
type Run = LiveRun & { looked?: number };
interface Loop {
  d: Director; b: Bridge; guided: boolean; attempt?: Try;
  plan(a: Activity, here: XZ, n: number, kitchen: unknown): { plan: Plan | null; t: Try };
  began(r: Run, seated: boolean): void;
  entered(s: Step): void;
}
interface Inner { introAt?: number }

const HANDOUTS = ['gift', 'cash'] as const;
let planner: PlannerCtx | undefined;
let replay: Kept | null = null;

export function watchPlanner(pc: PlannerCtx) {
  planner = pc;
  const found = pc.found, given = pc.given;
  pc.found = (id) => (replay?.gems.includes(id) ? false : found(id));
  if (given) pc.given = (what) => (replay ? replay.had.includes(what) : given(what));
}

export function rebuild(a: Activity, k: Kept, pc: PlannerCtx): { plan: Plan; i: number } | null {
  let plan: Plan | null;
  replay = k;
  try { plan = a.plan(k.from, k.n, rngFrom(k.seed)); } finally { replay = null; }
  if (!plan?.steps.length) return null;
  let i = stepFor(plan.steps, k);
  const steps = plan.steps;
  const carry = (s: Step, to: Step | undefined) => { if (to) { if (s.pay && !to.pay) to.pay = s.pay; if (s.gift && !to.gift) to.gift = s.gift; } };
  for (const [j, s] of steps.entries()) {
    if (s.pay && pc.given?.('cash')) delete s.pay;
    if (s.gift && pc.given?.('gift')) delete s.gift;
    if (j < i) { if (s.type === 'collect') carry(s, steps[i]); delete s.pay; delete s.gift; }
  }
  while (i < steps.length - 1 && steps[i].type === 'collect' && steps[i].site && pc.found(steps[i].site!.id)) { carry(steps[i], steps[i + 1]); delete steps[i].pay; delete steps[i].gift; i++; }
  return { plan, i };
}

export class Resume {
  private f: Loop;
  private h: PackHost;
  private pc: PlannerCtx;
  private waiting: Kept | null;
  private next?: { plan: Plan; i: number; k: Kept };
  private now?: { r: Run; k: Kept };
  private due = -1;

  constructor(f: Loop, h: PackHost, pc: PlannerCtx) {
    this.f = f; this.h = h; this.pc = pc;
    const { ctx } = h, ev = ctx.events, inner = ctx.services.activities as unknown as Inner;
    this.waiting = !idAllowed('intro') || h.completions('intro') ? null : readKept(ctx.state.flags[`activities.${KEY}`]);
    if (!this.waiting && idAllowed('intro') && ctx.state.flags[`activities.${KEY}`] !== undefined) this.forget();
    const plan = f.plan.bind(f), began = f.began.bind(f), entered = f.entered.bind(f);
    f.plan = (a, here, n, kitchen) => {
      if (a.id === 'intro') this.next = undefined;
      const k = a.id === 'intro' ? this.waiting : null;
      if (k) {
        try {
          const got = rebuild(a, k, pc);
          if (got) {
            castSteps(got.plan.steps, ctx.state.flags, undefined, ctx.services.characters, k.cast);
            this.next = { ...got, k };
            return { plan: got.plan, t: { a, from: k.from, yaw: ctx.services.player.yaw, n: k.n, seed: k.seed, outdoors: true, claimed: new Set(), retried: false, debut: 0, cast: castPlan(got.plan, undefined, ctx.services.characters) } as Try };
          }
        } catch (e) { console.warn('[activities] resume', e); }
      }
      return plan(a, here, n, kitchen);
    };
    f.began = (r, seated) => { began(r, seated); if (r.a.id === 'intro') this.begin(r); };
    f.entered = (s) => { entered(s); if (this.now && f.b.run() === this.now.r) this.note(); };
    opening.saved = () => !!this.waiting;
    ev.on('game:ready', () => { if (this.waiting && wished(inner)) this.schedule(1.5, inner); });
    ev.on('activity:start', () => { this.due = -1; });
    ev.on('activity:end', ({ activity, success, cause }) => {
      if (activity.id !== 'intro') return;
      this.now = undefined;
      const k = !success && cause !== 'quit' ? readKept(ctx.state.flags[`activities.${KEY}`]) : null;
      if (k) this.waiting = k; else this.forget();
    });
  }

  saved(a: Activity) { return this.waiting ? rebuild(a, this.waiting, this.pc)?.plan ?? null : null; }

  private schedule(secs: number, inner: Inner) {
    if (typeof inner.introAt === 'number') inner.introAt = this.h.ctx.time + secs;
    this.due = this.h.ctx.time + secs;
    pack.update = (dt) => { this.update(); roam?.update(dt); if (this.due < 0) pack.update = roam?.update; };
  }

  private forget() { if (this.h.ctx.state.flags[`activities.${KEY}`] !== undefined) this.h.eco.set(KEY, undefined); }

  private begin(r: Run) {
    const next = this.next?.plan === r.plan ? this.next : undefined, t = this.f.attempt;
    this.next = undefined; this.waiting = null;
    if (this.h.completions('intro') || !t) return;
    const steps = r.plan.steps;
    const k: Kept = next ? { ...next.k, i: next.i, total: steps.length }
      : { from: [t.from[0], t.from[1]], seed: t.seed, n: t.n, i: 0, total: steps.length, type: '', text: '', bonus: 0,
        gems: steps.flatMap((s) => (s.type === 'collect' && s.site ? [s.site.id] : [])), had: HANDOUTS.filter((w) => this.pc.given?.(w)) };
    castSteps(steps, this.h.ctx.state.flags, this.h.eco, this.h.ctx.services.characters, k.cast);
    t.cast = castPlan(r.plan, undefined, this.h.ctx.services.characters);
    delete k.cast;
    this.now = { r, k };
    if (!next) return;
    r.i = next.i;
    r.bonus = k.bonus;
    if (r.i > 0) r.looked = 1;
    if (onCourse(steps[r.i])) this.prime(r);
    this.h.hud.toast('Picking up where you left off', 3);
  }

  private prime(r: Run) {
    const steps = r.plan.steps, ses = r.session, first = steps.findIndex(onCourse), s = steps[r.i];
    if (!ses) return;
    const kind = rideFor(steps, first), vs = this.h.ctx.services.vehicles, here = this.h.here;
    if (kind && vs && !this.h.car) {
      const yaw = kit.yawTo(here, s.at), [fx, fz] = yawForward(yaw), car = kind === 'hatchback';
      const near: XZ = [here[0] + fx * 2.5, here[1] + fz * 2.5];
      const spot = car || this.h.sites.blocked(near, 0.5) ? vs.findSpawnSpot?.(kind, near[0], near[1], { yaw, radius: 20, where: car ? 'curb' : 'any' }) : null;
      const at: XZ = spot ? [spot.x, spot.z] : this.h.sites.open(near, 10, 0.5);
      const v = ses.spawn(kind, at, spot?.yaw ?? yaw, { color: '#ff6a13', driver: 'none', y: spot?.y });
      if (v) { vs.setDamageRules?.(v, { scale: 0 }); ses.cleanup(() => { if (vs.all.includes(v)) vs.setDamageRules?.(v, null); }); }
    }
    if (r.i > first) {
      const sc = s.script!, enter = sc.enter;
      let once = true;
      sc.enter = (x) => { if (once) { once = false; steps[first].script?.enter?.(x); } enter?.call(sc, x); };
    }
  }

  private note() {
    const { r, k } = this.now!, s = r.plan.steps[r.i];
    if (!s) return;
    Object.assign(k, { i: r.i, type: s.type, text: s.text, bonus: r.bonus });
    this.h.eco.set(KEY, JSON.stringify(k));
  }

  update() {
    if (this.due < 0 || this.h.ctx.time < this.due + 1) return;
    const S = this.h.ctx.services, P = S.player;
    if (!this.waiting || this.f.b.run()) { this.due = -1; return; }
    if (this.waiting.i > 0 && this.waiting.type !== 'custom' && this.h.indoors && P.mode === 'foot' && !P.dead && this.h.ctx.state.health > 0 && !S.homes?.busy && !((S.police?.level ?? 0) > 0)) {
      this.due = -1;
      this.h.start('intro');
    }
  }
}

export function lateInvite(h: PackHost, id: string, success: boolean, chapter: string) {
  const owed = !!h.eco.num(OWED);
  if (id !== 'intro' && !owed) return false;
  const S = h.ctx.services.activities as { flow?: { guided?: boolean; outcome?: string } } | undefined;
  if (!S?.flow?.guided) return false;
  const cause = S.flow.outcome;
  if (h.eco.num('story.invited') || h.completions(chapter) || id === chapter) { if (owed) h.eco.set(OWED, undefined); return false; }
  if (id === 'intro' && (success || cause === 'down')) return false;
  if (cause === 'swapped') { if (!owed) h.eco.set(OWED, 1); return false; }
  if (owed) h.eco.set(OWED, undefined);
  return true;
}

let roam: Roam | null = null;

export const pack: Pack & { resume?: Resume } = definePack({
  patch(_list, w) { if (w.ctx) watchPlanner(w.pc); },
  setup(h) {
    const f = (h.ctx.services.activities as { flow?: Loop } | undefined)?.flow;
    roam = freeRoam(h, (a) => pack.resume?.saved(a) ?? null);
    pack.resume = f?.guided && planner ? new Resume(f, h, planner) : undefined;
    if (!pack.resume) opening.saved = () => false;
    if (roam) pack.update = roam.update;
  },
});
