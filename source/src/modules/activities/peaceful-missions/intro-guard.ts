import type { Action } from '../../../core/input.ts';
import type { Interaction } from '../../../core/interactions.ts';
import type { Ctx } from '../../../core/types.ts';
import { allows } from '../../../core/peaceful.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { borrowed, borrowing } from '../../../core/peaceful-borrow/borrow.ts';
import { sentences } from '../lore.ts';
import type { PlanScript, Session } from '../packs.ts';
import type { Activity, Plan, Step } from '../plan.ts';
import type { Person } from '../play-real/api.ts';
import { borrowedRide, borrowPrompt, lentRide } from './borrow.ts';
import { onSkip } from './guard.ts';
import { stepAllowed } from './index.ts';
import { orientWords } from './intro-words.ts';
import { HARMLESS, INTRO, INTRO_STEPS, ROUGH_LESSONS, VARIANTS } from './intro.ts';

const owns = (id: string) => Object.hasOwn(INTRO, id);

export const variantAllowed = (key: string) => allows('mission') || (VARIANTS[key]?.verdict ?? 'friendly') === 'friendly';

export function scenicAllowed<T extends { kind: string; variants: readonly string[] }>(list: readonly T[]): readonly T[] {
  if (allows('mission')) return list;
  return list.flatMap((d) => {
    const variants = d.variants.filter((v) => variantAllowed(`scenic:${d.kind}:${v}`));
    return variants.length ? [{ ...d, variants }] : [];
  });
}

const ROOMS = /\b(?:boxing|wrestling|sparring|combatives?|fighting|grappling|takedowns?)(?: (?:and|&) \w+)? (?:rooms?|gyms?|gymnasium|halls?|studio|club|lounge|arena|practice room|training room|locker rooms?)\b/gi;
const STREET = /\b(?:\d{1,5}[a-z]? (?:[nsew]\.? )?)?(?:bash|chase|dodge|smash|wreck|burn) (?:court|ct|street|st|avenue|ave|road|rd|drive|dr|lane|ln|hall|lounge|boulevard|blvd|place|pl)\b/gi;
const SPORT = /^(?:(?:(?:floor|level|basement|b?\d{1,2}|g|l) ?\w{0,3} ?[·:-] ?)?|(?:(?:take|ride|use|climb|descend|ascend|walk|go|head|continue|follow|cross|open|through|up|down|upstairs|downstairs|to|into|stairs?|stairwell|staircase|elevator|lift|ramp|door|doorway|hallway)\b.*\b(?:to|into|toward|towards) )(?:the )?)(?:boxing|wrestling|combatives?)$/i;
const withoutPlaces = (label: string) => (SPORT.test(label.trim()) ? label.replace(/\S+\s*$/, 'room') : label.replace(ROOMS, 'room').replace(STREET, 'street'));

export function friendlyWords(text: string, id = 'intro'): boolean {
  if (allows('mission') || !text) return true;
  if (INTRO_STEPS.some((s) => s.verdict === 'friendly' && s.mission?.test(id) && s.match.test(text))) return true;
  const rest = withoutPlaces(text).replace(HARMLESS, ' ');
  return !ROUGH_LESSONS.some((s) => s.match.test(rest)) && stepAllowed(id, rest);
}

export function friendlyLine(text: string, id = 'intro'): string {
  if (friendlyWords(text, id)) return text;
  return sentences(text).filter((s) => friendlyWords(s, id)).join(' ');
}


const STRANGERS = new Set(['vehicles', 'traffic', 'police', 'transit']);
const starters = new WeakSet<object>();

export function fairRide(v: Vehicle): boolean {
  if (borrowedRide(v) || lentRide(v)) return true;
  if (borrowing()) return false;
  if ((v as { leftAt?: number }).leftAt === Infinity) starters.add(v);
  if (starters.has(v)) return true;
  return !!v.owner && !STRANGERS.has(v.owner);
}

function mark(m: unknown): unknown {
  if (typeof m !== 'function') return m;
  try { return (m as () => unknown)(); } catch { return true; }
}

export const introRide = (v: Vehicle, lent: Vehicle | null) => allows('theft') || v === lent || (fairRide(v) && v.owner !== 'veo');

function offerLent(s: Session, lent: () => Vehicle | null, car: boolean) {
  if (allows('theft')) return;
  const S = s.ctx.services;
  s.prompt({
    label: car ? 'Get in Casey’s car' : 'Hop on Casey’s bike', action: 'vehicle', at: null, priority: 9,
    enabled: () => {
      const v = lent(), o = S.vehicles?.offered;
      if (!v || !o || (introRide(o, v) || borrowedRide(o)) || S.player.mode !== 'foot') return false;
      return Math.hypot(v.position.x - s.here[0], v.position.z - s.here[1]) < 5;
    },
    run: () => { const v = lent(); if (v) S.vehicles.enter(v); },
  });
}

export function watchLent(plan: Plan, script: PlanScript, mount: number, car: boolean, lent: () => Vehicle | null, adopt: (v: Vehicle) => void, fits: (v: Vehicle) => boolean) {
  if (allows('theft')) return;
  const { begin } = script, note = `Hop off and take Casey’s ${car ? 'car' : 'bike'}`;
  script.begin = (s) => {
    begin?.(s);
    offerLent(s, lent, car);
    s.cleanup?.(() => { for (const v of taken) if (s.ctx.services.vehicles.all.includes(v)) s.ctx.services.vehicles.setDamageRules?.(v, null); });
  };
  const taken = new Set<Vehicle>();
  for (const q of plan.steps.slice(mount)) {
    const sc = q.script;
    if (!sc) continue;
    const { enter, tick } = sc;
    sc.enter = (s) => {
      enter?.(s);
      if (lent() || q.s === undefined) return;
      const v = s.ctx.services.vehicles.near(s.here[0], s.here[1], 30).find((o) => o.owner === 'activities' && o.driver === 'none' && fits(o));
      if (v) adopt(v);
    };
    sc.tick = (s, dt) => {
      const done = tick?.(s, dt);
      const on = lent();
      if (on && borrowed(on)) taken.add(on);
      if (s.car && !introRide(s.car, lent())) q.progress = note;
      else if (q.progress === note) q.progress = undefined;
      return done;
    };
  }
}


export function calmPlan(id: string, plan: Plan, about?: (s: Step) => string[]): Plan {
  if (allows('mission')) return plan;
  plan.steps.forEach((s, i) => {
    if (s.intro) { const t = friendlyLine(s.intro[1], id); if (t) s.intro = [s.intro[0], t]; else delete s.intro; }
    if (s.done && !friendlyWords(s.done[1], id)) {
      const other = about?.(s).find((t) => friendlyWords(t, id));
      const t = other ?? friendlyLine(s.done[1], id);
      if (t) s.done = [other ? 'Tour guide' : s.done[0], t]; else delete s.done;
      if (other || !t) delete s.lore;
    }
    if (stepAllowed(id, s.text)) return;
    const next = plan.steps.slice(i + 1).find((q) => stepAllowed(id, q.text));
    if (next) onSkip(s, () => {
      if (s.pay) { next.pay = (next.pay ?? 0) + s.pay; delete s.pay; }
      if (s.gift) { next.gift ??= s.gift; delete s.gift; }
      if (s.time) { next.time = (next.time ?? 0) + s.time; delete s.time; }
    });
  });
  if (plan.finale) { const t = friendlyLine(plan.finale[1], id); if (t) plan.finale = [plan.finale[0], t]; else delete plan.finale; }
  return plan;
}

export const raceAllowed = (text: string) => stepAllowed('intro', text);


interface Run { a: Activity; plan: Plan; restore: (() => void)[] }

function calm(ctx: Ctx, r: Run) {
  const id = r.a.id, S = ctx.services, off: (() => void)[] = [];
  let on = true;
  for (const v of S.vehicles?.all ?? []) fairRide(v);

  const hud = S.hud;
  if (hud) {
    const { toast, banner, subtitle } = hud;
    const words = (t: string) => (on && id === 'explore-compass' ? orientWords(t) : t);
    const t: typeof toast = (text, secs) => { text = words(text); if (!on || friendlyWords(text, id)) toast.call(hud, text, secs); };
    const b: typeof banner = (title, sub) => { if (!on || friendlyWords(`${title} ${sub ?? ''}`, id)) banner.call(hud, title, sub); };
    const w: typeof subtitle = (who, text, secs) => { text = words(text); const q = on && text ? friendlyLine(text, id) : text; if (q || !text) subtitle.call(hud, who, q, secs); };
    hud.toast = t; hud.banner = b; hud.subtitle = w;
    off.push(() => { if (hud.toast === t) hud.toast = toast; if (hud.banner === b) hud.banner = banner; if (hud.subtitle === w) hud.subtitle = subtitle; });
  }

  const I = ctx.interactions;
  if (I) {
    const was = I.withhold;
    const mine = (i: Interaction) => {
      if (!on) return !!was?.(i);
      const label = typeof i.label === 'function' ? i.label() : i.label;
      if (i.action === 'vehicle' && S.player.mode === 'foot' && borrowPrompt(ctx, label)) return !!was?.(i);
      const marks = i as { rough?: unknown; theft?: unknown }, rough = mark(marks.rough);
      if (mark(marks.theft) === true || rough) return true;
      if (rough !== false && !friendlyWords(label, id)) return true;
      if (i.action === 'attack') return true;
      if (i.action === 'vehicle' && S.player.mode === 'foot' && (label === '' || /^(Ride|Drive|Flip over and drive) /.test(label))) {
        const v = S.vehicles?.offered;
        if (label === '' || (v && !fairRide(v) && !RENTAL.test(label))) return true;
      }
      return !!was?.(i);
    };
    I.withhold = mine;
    off.push(() => { if (I.withhold === mine) I.withhold = was; });
  }

  const input = ctx.input;
  if (input) {
    const was = input.veto;
    const mine = (a: Action, fresh: boolean) => (on && (a === 'attack' || (a as string) === 'heavy')) || !!was?.(a, fresh);
    input.veto = mine;
    off.push(() => { if (input.veto === mine) input.veto = was; });
  }

  const police = S.police;
  if (police) {
    if (police.level > 0) police.clear();
    if (!police.suspended) { police.suspended = true; off.push(() => { police.suspended = false; }); }
  }

  const real = S.real;
  if (real) {
    const shielded = new Map<Person, Person['opts']['touchable']>();
    const shield = (p?: Person) => {
      if (!p || !on) return;
      if (p.opts.touchable === never) return;
      shielded.set(p, p.opts.touchable);
      p.opts.touchable = never;
    };
    const sweep = () => { for (const p of real.people) shield(p); };
    sweep();
    const person = real.person;
    const enrolled: typeof person = (who, o) => { const p = person.call(real, who, o); if (p) shield(p); return p; };
    real.person = enrolled;
    const fail = real.fail, dock = real.dock;
    const noFail: typeof fail = (why) => { if (!on) fail.call(real, why); };
    const noDock: typeof dock = (share) => { if (!on) dock.call(real, share); };
    real.fail = noFail; real.dock = noDock;
    off.push(ctx.events.on('real:enrolled', (e) => shield(e.person)));
    off.push(ctx.events.on('activity:checkpoint', sweep));
    off.push(() => {
      if (real.person === enrolled) real.person = person;
      if (real.fail === noFail) real.fail = fail;
      if (real.dock === noDock) real.dock = dock;
      for (const [p, t] of shielded) if (p.opts.touchable === never) p.opts.touchable = t;
    });
  }

  r.restore.push(() => { on = false; for (const f of off) f(); });
}
const never = () => false;
const RENTAL = /^Ride (Veo · |this Veo)/;

export function guardIntro(ctx: Ctx, list: Activity[]) {
  if (allows('mission')) return;
  const d = ctx.services.activities as unknown as { run?: Run | null; launch?(a: Activity, travel: boolean): void; journal?: { lore?: { about(s: NonNullable<Step['site']>): { text: string }[] } } } | undefined;
  const about = (s: Step) => (s.site ? d?.journal?.lore?.about(s.site).map((l) => l.text) ?? [] : []);
  for (const a of list) {
    if (!owns(a.id)) continue;
    const plan = a.plan;
    a.plan = (from, n, rng) => { const p = plan.call(a, from, n, rng); return p && calmPlan(a.id, p, about); };
  }
  const launch = d?.launch?.bind(d);
  if (d && launch) d.launch = (a, travel) => {
    const police = ctx.services.police;
    if (owns(a.id) && police && police.level > 0) police.clear();
    launch(a, travel);
  };
  ctx.events?.on('activity:start', ({ activity }) => {
    const r = d?.run;
    if (!r || r.a.id !== activity.id || !owns(activity.id) || activity.id === 'settle-in' || !r.restore) return;
    calmPlan(activity.id, r.plan, about);
    calm(ctx, r);
  });
}
