import { watchOwnPassengers } from './passengers.ts';
import { keepBorrowedRides } from './borrow.ts';
import { calmMissions, parkedAt } from './park.ts';
import { actAllowed, guardEncounters } from './entries.ts';
import { allows } from '../../../core/peaceful.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Activity, Plan, Step } from '../plan.ts';
import { missionAllowed, planAllowed, stepAllowed, type Mission } from './index.ts';
import { allowedRows, guardPacks, guardPrompts, offerAllowed } from './prompts.ts';
import { idAllowed, judgeSaves, keepProgress, noteRemoved, parkUnfinished, removedOne, settleUnfinished, UNFINISHED } from './saves.ts';

interface Session { leaveStep(): void; settle?(i: number): boolean; call?<T>(f: () => T): T | undefined }
interface Run { a: Activity; plan: Plan; i: number; approach: boolean; session?: Session; npc?: () => void; paid?: number; time?: number; given?: number }
interface Eco { num(k: string): number; set(k: string, v: number | string | undefined): void; bump(k: string, by?: number): number; earn(a: number, why: string): void; grant?(b: never): void; menu?(t: string, r: { label: string }[]): void }
interface Save { money: number; flags: Record<string, number | string | boolean>; waypoint?: [number, number] | null; save(): void }
interface Guarded {
  acts: Activity[];
  run: Run | null;
  nearActs?: Activity[];
  ctx?: { state: Save; interactions?: Parameters<typeof guardPrompts>[0]['interactions']; services?: { hud?: Parameters<typeof guardPrompts>[0]['hud'] } };
  packs?: Parameters<typeof guardPacks>[0];
  eco?: Eco;
  journal?: { learn(id: string, quiet: boolean): boolean; entry?: { id: string } };
  allowed?(m: Mission | string): boolean;
  sync(): void;
  offered(a: Activity): boolean;
  unlocked(a: Activity): boolean;
  offer(a: Activity): void;
  start?(id: string, o?: { travel?: boolean }): void;
  launch(a: Activity, travel: boolean): void;
  deliver?(a: Activity, k: never): void;
  begin?(r: Run): void;
  travel?(r: Run): Promise<void>;
  update?(dt: number): void;
  scan?(p: [number, number]): void;
  advance?(): void;
  refreshObjective?(): void;
  scaled?(k: string, v: number): number;
  enterStep(r: Run): void;
  tick(r: Run, p: [number, number], dt: number, jump: number): void;
  win(r: Run): void;
  end(success: boolean): void;
}
interface Host { completions(id: string): number; medal?(id: string): string | undefined; start?(id: string, travel?: boolean): void; list?(): readonly Activity[]; eco?: Eco; ctx?: { state: Save } }
interface Bridge { launch(a: Activity, travel: boolean, kitchen?: never): void; unlocked(a: Activity): boolean; offered?(): Activity[]; stop(): void; apps?(): { label: string | ((h: never) => string) }[] }
interface Attempt { a: Activity }
interface Flow {
  plan(a: Activity, ...rest: never[]): { plan: Plan | null };
  owed?(r: Run): boolean;
  retry?(): boolean;
  take?(): void;
  update?(dt: number): void;
  ended?(r: Run, ok: boolean): unknown;
  lead?: Attempt;
  failed?: { t: Attempt };
  attempt?: Attempt;
  coming?: Attempt;
  tab?: { streak: number };
}

const skips = new WeakMap<Step, (s?: Session) => void>();
export const onSkip = (s: Step, f: (s?: Session) => void) => { skips.set(s, f); };

export { guardEncounters };
const guarded = new WeakSet<object>();
const answers = new WeakMap<object, (id: string) => boolean>();

export const missionOpen = (m: Mission | string): boolean =>
  allows('mission') || (idAllowed(typeof m === 'string' ? m : m.id) && (typeof m === 'string' || wordsOpen(m)));

const said = new WeakMap<object, { id: string; kind?: string; name?: string; description?: string; ok: boolean }>();
function wordsOpen(m: Mission) {
  const s = said.get(m), { id, kind, name, description } = m;
  if (s && s.id === id && s.kind === kind && s.name === name && s.description === description) return s.ok;
  const ok = missionAllowed(m);
  if (typeof id === 'string' && [kind, name, description].every((w) => w === undefined || typeof w === 'string')) said.set(m, { id, kind, name, description, ok });
  return ok;
}

export function exposeAllowed(director: unknown) {
  const d = director as Guarded | null | undefined;
  if (!d) return;
  d.allowed = (m) => {
    if (allows('mission')) return true;
    const id = typeof m === 'string' ? m : m?.id;
    if (typeof id !== 'string') return false;
    const known = d.acts?.find((a) => a.id === id);
    if (removedOne(id) || !idAllowed(id)) return false;
    if (known && !missionAllowed(known)) return false;
    if (known && answers.get(d)?.(id) === false) return false;
    return typeof m === 'string' || missionAllowed(known ? { ...known, ...m } : m);
  };
}

const stepOpen = (id: string, s: Step) => stepAllowed(id, s.text ?? '') && (!s.act || stepAllowed(id, s.act)) && actAllowed(id, s);
const planOpen = (a: Activity, p: Plan) => planAllowed(a, p.steps, p.vehicle?.kind) && planAllowed(a, p.steps.map((s) => ({ text: s.act ?? '' })));

export function guardMissions(director: unknown, host: Host, b: Bridge, flow: Flow): boolean {
  const d = director as Guarded | null;
  if (!d || !Array.isArray(d.acts)) return false;
  exposeAllowed(d);
  if (guarded.has(d)) return true;
  guarded.add(d);
  const save = d.ctx?.state ?? host.ctx?.state;
  if (allows('mission')) { settleUnfinished(save); return true; }

  const gone: Activity[] = [];
  const drop = () => {
    const acts = d.acts;
    let n = 0;
    for (const a of acts) {
      if (missionOpen(a)) acts[n++] = a;
      else { noteRemoved(a); gone.push(a); }
    }
    acts.length = n;
    if (d.nearActs?.length && d.nearActs.some((a) => !missionOpen(a))) d.nearActs = d.nearActs.filter(missionOpen);
  };
  const hide = (a: Activity) => { noteRemoved(a); drop(); };
  drop();
  let acts = d.acts;
  const seal = (l: Activity[]) => {
    const push = l.push.bind(l), unshift = l.unshift.bind(l);
    Object.defineProperties(l, {
      push: { configurable: true, value: (...m: Activity[]) => { push(...m); drop(); return l.length; } },
      unshift: { configurable: true, value: (...m: Activity[]) => { unshift(...m); drop(); return l.length; } },
    });
  };
  seal(acts);
  Object.defineProperty(d, 'acts', { configurable: true, get: () => acts, set: (l: Activity[]) => { acts = l; seal(l); drop(); } });

  const listed = host.list?.bind(host);
  const hidden = (id: string) => {
    const a = d.acts.find((q) => q.id === id), l = listed?.();
    return !!a && !!l && l !== d.acts && !l.includes(a);
  };
  answers.set(d, (id) => !hidden(id));
  judgeSaves((id) => !hidden(id));
  const open = (a: Activity) => missionOpen(a) && !hidden(a.id);

  const unmark = () => { if (save) { save.waypoint = null; delete save.flags['hud.waypoint']; save.save(); } };
  const old = save?.flags[UNFINISHED];
  settleUnfinished(save, idAllowed);
  parkUnfinished();
  if (save && old !== undefined && save.flags[UNFINISHED] === undefined) unmark();
  if (save?.waypoint) {
    const [x, z] = save.waypoint, near = (a: Activity) => !!a.at && !a.dynamic && Math.hypot(a.at[0] - x, a.at[1] - z) < 8;
    if (gone.some(near) && !d.acts.some(near)) unmark();
  }

  const stop = (r: Run) => {
    if (d.run !== r) return;
    settleUnfinished(save, (id) => id !== r.a.id && idAllowed(id));
    const streak = flow.tab?.streak;
    keepProgress(save, () => d.end(false));
    if (flow.tab && streak !== undefined) flow.tab.streak = streak;
    if (flow.failed?.t.a === r.a) flow.failed = undefined;
    unmark();
  };
  const sweep = () => {
    drop();
    if (d.run && !missionOpen(d.run.a)) stop(d.run);
    if (flow.lead && !open(flow.lead.a)) flow.lead = undefined;
    if (flow.failed && !open(flow.failed.t.a)) flow.failed = undefined;
  };

  sweep();
  guardPrompts({ interactions: d.ctx?.interactions, hud: d.ctx?.services?.hud, ctx: (d.ctx ?? host.ctx) as Ctx | undefined }, gone, () => d.acts);
  if (d.packs) d.packs = guardPacks(d.packs, new Set(gone.map((a) => a.kind as string)), new Set(d.acts.map((a) => a.kind as string)));
  let lead = flow.lead, failed = flow.failed;
  Object.defineProperties(flow, {
    lead: { configurable: true, get: () => lead, set: (l: Attempt | undefined) => { lead = l && !open(l.a) ? undefined : l; } },
    failed: { configurable: true, get: () => failed, set: (f: { t: Attempt } | undefined) => { failed = f && !open(f.t.a) ? undefined : f; } },
  });
  calmMissions(() => { settleUnfinished(save, idAllowed); sweep(); guardEncounters(); });

  const sync = d.sync.bind(d), offered = d.offered.bind(d), unlocked = d.unlocked.bind(d), offer = d.offer.bind(d), launch = d.launch.bind(d);
  const enter = d.enterStep.bind(d), tick = d.tick.bind(d), win = d.win.bind(d);
  d.sync = () => { drop(); guardEncounters(); sync(); };

  const asking = new Set<string>();
  const eco = d.eco ?? host.eco, num = eco?.num.bind(eco);
  const ask = (a: Activity) => {
    if (!eco || !num) return unlocked(a);
    const was = eco.num;
    eco.num = (k) => {
      const v = num(k) || (save ? Number(parkedAt(save, `activities.${k}`)) || 0 : 0), id = /^(done|medal)\.(.+)$/.exec(k)?.[2];
      return id && !v && waived(id) ? 1 : v;
    };
    try { return unlocked(a); } finally { eco.num = was; }
  };
  const waived = (id: string): boolean => {
    if (idAllowed(id)) return false;
    const a = removedOne(id) as Activity | undefined;
    if (!a?.available || asking.has(id) || !id.startsWith('story')) return true;
    asking.add(id);
    try { return ask(a); } finally { asking.delete(id); }
  };
  const completions = host.completions.bind(host);
  host.completions = (id) => Math.max(completions(id), save ? Number(parkedAt(save, `activities.done.${id}`)) || 0 : 0, waived(id) ? 1 : 0);
  if (host.medal) { const medal = host.medal.bind(host); host.medal = (id) => medal(id) ?? (waived(id) ? 'bronze' : undefined); }
  if (host.start) { const start = host.start.bind(host); host.start = (id, t) => { if (idAllowed(id)) start(id, t); }; }
  if (listed) host.list = () => { drop(); return listed(); };
  d.unlocked = (a) => missionOpen(a) && ask(a);
  if (eco?.menu) { const menu = eco.menu.bind(eco); eco.menu = (t, rows) => menu(t, allowedRows(rows)); }
  if (b.apps) {
    const apps = b.apps;
    b.apps = () => apps().filter((q) => { try { return offerAllowed(typeof q.label === 'function' ? q.label(host as never) : q.label); } catch { return true; } });
  }

  d.offered = (a) => missionOpen(a) && offered(a);
  d.offer = (a) => { if (missionOpen(a)) offer(a); };
  d.launch = (a, travel) => { if (missionOpen(a)) launch(a, travel); };
  if (d.start) { const start = d.start.bind(d); d.start = (id, o) => { if (id === d.journal?.entry?.id || idAllowed(id)) start(id, o); }; }
  if (d.deliver) { const deliver = d.deliver.bind(d); d.deliver = (a, k) => { if (missionOpen(a)) deliver(a, k); }; }
  if (d.begin) { const begin = d.begin.bind(d); d.begin = (r) => { if (missionOpen(r.a) && planOpen(r.a, r.plan)) begin(r); else { hide(r.a); stop(r); } }; }
  if (d.travel) { const travel = d.travel.bind(d); d.travel = (r) => { if (missionOpen(r.a)) return travel(r); stop(r); return Promise.resolve(); }; }
  if (d.update) { const update = d.update.bind(d); d.update = (dt) => { sweep(); update(dt); sweep(); }; }
  if (d.scan) { const scan = d.scan.bind(d); d.scan = (p) => { drop(); scan(p); }; }
  d.win = (r) => { if (missionOpen(r.a)) win(r); else stop(r); };

  const paid = new WeakMap<Run, Set<number>>();
  const handOver = (r: Run, k: number) => {
    const s = r.plan.steps[k];
    let got = paid.get(r);
    if (!got) paid.set(r, (got = new Set()));
    if (got.has(k)) return;
    got.add(k);
    for (const id of s.lore ?? []) d.journal?.learn(id, true);
    if (!eco) return;
    if (s.buff) eco.grant?.(s.buff as never);
    if (r.a.kind === 'intro') { if (s.pay) eco.set('intro.cash', 1); if (s.gift) eco.set('intro.gift', 1); }
    if (s.pay && (flow.owed?.({ ...r, i: k }) ?? true)) {
      const v = d.scaled?.(r.a.kind, s.pay) ?? s.pay;
      eco.earn(v, r.a.name);
      if (r.a.kind !== 'intro') r.paid = (r.paid ?? 0) + v;
      (flow.attempt as { claimed?: Set<number> } | undefined)?.claimed?.add(k);
    }
    if (s.gift) eco.bump(`item.${s.gift}`);
  };
  const turned = new WeakMap<Run, Set<Step>>();
  const removedStep = (r: Run, s: Step) => !!turned.get(r)?.has(s) || !stepOpen(r.a.id, s);
  const leave = (r: Run, s: Step) => {
    let t = turned.get(r);
    if (!t) turned.set(r, (t = new Set()));
    t.add(s);
    r.session?.leaveStep(); r.npc?.(); r.npc = undefined;
  };
  const skip = (r: Run) => {
    const steps = r.plan.steps, was = d.run, moved = () => d.run !== was;
    for (let guard = 0; guard < steps.length * 2 + 2; guard++) {
      const s = steps[r.i];
      if (!s) { d.win(r); return; }
      if (!removedStep(r, s)) {
        const i = r.i;
        enter(r);
        if (moved() || r.i !== i || !removedStep(r, s)) return;
        if (!planOpen(r.a, r.plan)) { hide(r.a); stop(r); return; }
        leave(r, s);
      }
      const k = r.i;
      handOver(r, k);
      if (s.time && !r.plan.time && r.time !== undefined) { r.given = (r.given ?? r.time) - r.time; r.time = undefined; }
      try { skips.get(s)?.(r.session); } catch (e) { console.warn('[activities] skipped step', e); }
      if (moved()) return;
      if (r.session?.settle && !r.session.settle(k)) return;
      r.i = k + 1;
    }
    d.win(r);
  };
  d.enterStep = (r) => { if (missionOpen(r.a)) skip(r); else stop(r); };
  const mend = (r: Run) => {
    if (d.run !== r) return false;
    if (!missionOpen(r.a)) { stop(r); return false; }
    const s = r.plan.steps[r.i];
    if (r.approach || !s || !removedStep(r, s)) return true;
    if (!planOpen(r.a, r.plan)) { hide(r.a); stop(r); return false; }
    leave(r, s);
    skip(r);
    return false;
  };
  d.tick = (r, p, dt, jump) => {
    if (!mend(r)) return;
    tick(r, p, dt, jump);
    mend(r);
  };
  if (d.advance) { const advance = d.advance.bind(d); d.advance = () => { if (!d.run || mend(d.run)) advance(); }; }
  if (d.refreshObjective) {
    const refresh = d.refreshObjective.bind(d);
    d.refreshObjective = () => {
      const r = d.run;
      if (r && !mend(r)) return;
      if (r?.approach && r.plan.from && r.plan.steps[0] && removedStep(r, r.plan.steps[0])) {
        const i = r.i, j = r.plan.steps.findIndex((s) => !removedStep(r, s));
        if (j > 0) { r.i = j; try { refresh(); } finally { r.i = i; } return; }
      }
      refresh();
    };
  }

  const go = b.launch, isOpen = b.unlocked;
  b.launch = (a, travel, k) => { if (missionOpen(a)) go(a, travel, k); };
  b.unlocked = (a) => missionOpen(a) && isOpen(a);
  if (b.offered) { const all = b.offered; b.offered = () => all().filter(missionOpen); }
  if (flow.retry) {
    const retry = flow.retry.bind(flow);
    flow.retry = () => {
      const a = d.run?.a ?? flow.failed?.t.a;
      if (a && !open(a)) { sweep(); return false; }
      return retry();
    };
  }
  if (flow.take) { const take = flow.take.bind(flow); flow.take = () => { sweep(); take(); }; }
  if (flow.update) { const update = flow.update.bind(flow); flow.update = (dt) => { sweep(); update(dt); sweep(); }; }
  if (flow.ended) {
    const ended = flow.ended.bind(flow);
    flow.ended = (r, ok) => { const m = ended(r, ok); if (flow.failed && !open(flow.failed.t.a)) flow.failed = undefined; return m; };
  }
  const plan = flow.plan.bind(flow);
  flow.plan = (a, ...rest) => {
    if (!missionOpen(a)) return { plan: null };
    const r = plan(a, ...rest);
    if (!r.plan || planOpen(a, r.plan)) return r;
    if (!flow.coming) for (let n = 1; n <= 3; n++) {
      const again = rest.slice() as unknown as unknown[];
      if (typeof again[1] !== 'number') break;
      again[1] += n;
      const q = plan(a, ...(again as never[]));
      if (q.plan && planOpen(a, q.plan)) return q;
    }
    hide(a);
    r.plan = null;
    return r;
  };
  watchOwnPassengers();
  keepBorrowedRides(d, (d.ctx ?? host.ctx) as Ctx | undefined);
  return true;
}
