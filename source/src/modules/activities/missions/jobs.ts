import { calmMood } from '../peaceful-cabby/index.ts';
import type { XZ } from '../../../core/data.ts';
import { FOOD, SNACKS } from '../goods.ts';
import { dist } from '../graph.ts';
import { ClassRuns, rideClock } from '../nrace/classrun.ts';
import { kit, type Activity, type Plan, type Step } from '../plan.ts';
import { pick, type Site, type Sites } from '../sites.ts';
import { calmRider, classicOrder, rushOrder, delicateOrder, diner, OFFICES, orderFormat, rider, shiftRiders, sideOf, type Contract, type OrderFormat, type RiderKind } from './gigs.ts';
import { asksFor } from './gigs/stories.ts';
import { roleGender } from '../../characters/api.ts';
import { roleAt as fareRole } from '../cabby-core/gender.ts';
import { dressedAs, personaFor, personLook, roleAmong, roleAt } from '../persona.ts';
import { nearerPickups } from '../bugseat/nearby.ts';
import { goldPace, nearFood, onTheWay, shorter, slackFor } from './gigs/tune.ts';

export type Contact = NonNullable<Step['npc']>;
export interface Job { title: string; deals: Map<Step, Contract>; keeps: Set<Step>; people: Map<Step, Contact>; cab: boolean; shop?: string; fragile?: boolean; via?: Detour }
export interface Detour { step: Step; deal?: Contract; ask: string }
const JOBS = new WeakMap<Plan, Job>();
export const jobOf = (p: Plan) => JOBS.get(p);

export interface Standing { level: number; owns(id: string): boolean;   walk?(a: XZ, b: XZ): number | undefined }

export const DASH_RECOVERY = 5;
export function dashClock(metres: number) {
  const d = Math.max(30, metres - 7), jog = d / 4.3, best = d <= 120 ? d / 6.8 : 17.6 + (d - 120) / 6.2;
  return { limit: Math.max(8, Math.floor(jog * 0.92)), par: best * 1.08 + 1, slow: Math.max(best * 1.15 + 2, jog * 0.86) };
}

export interface Dash { par: number; slow: number; from: XZ;   length: number;   ride?: boolean }
const DASH = new WeakMap<Plan, Dash>();
export const dashOf = (p: Plan) => DASH.get(p);

const LIVING = /dorm|residen|apartment|fraternity|sorority|greek/;
const { PACE, allowance, five, wage, along, go, greeter, student } = kit;

export function deepenJobs(list: Activity[], sites: Sites, who: () => Standing) {
  const runs = new ClassRuns(sites);
  for (const a of list) {
    if (!a.pack && a.kind === 'dash') { tightenDash(a, sites, who, runs); continue; }
    if (a.pack || a.themed || (a.kind !== 'delivery' && a.kind !== 'taxi')) continue;
    const plain = a.plan;
    a.description = a.kind === 'delivery' ? 'Run orders from nearby kitchens: rush orders, triple rounds and special requests. Each customer tips on how you did.'
      : 'Borrow a car and drive three passengers. Each wants something different, and good service earns bigger tips.';
    a.plan = (from, n, rng) => {
      const p = plain.call(a, from, n, rng);
      if (!p || n < 0 || p.script) return p;
      const deepen = a.kind === 'delivery' ? delivery : taxi;
      try { return deepen(sites, a.kind === 'taxi' ? nearerPickups(sites, p, n) : p, a.name, n, who(), rng); } catch (e) { console.warn('[activities] job', e); return p; }
    };
  }
}

function tightenDash(a: Activity, sites: Sites, who: () => Standing, runs: ClassRuns) {
  const plain = a.plan;
  a.plan = (from, n, rng) => {
    const p = plain.call(a, from, n, rng);
    let s = p?.steps[0];
    if (!p || n < 0 || p.script || !p.time || !s || p.steps.length !== 1) return p;
    const run = runs.choose(p, p.from ?? from, n, rng);
    if (run) s = run.step;
    if (run?.ride) {
      const { length, vehicle, carried } = run.ride, c = rideClock(length), pay = wage(c.par);
      const out: Plan = { ...p, ...(carried ? { from: vehicle.at } : {}), steps: [{ ...s }], vehicle, time: c.limit + (who().owns('notes') ? 8 : 0), reward: pay, bonus: five(pay * 0.4) };
      DASH.set(out, { par: c.par, slow: c.slow, from: vehicle.at, length, ride: true });
      return out;
    }
    const w = who(), start = p.from ?? from, d = dist(start, s.at);
    const way = w.walk?.(start, s.at) || sites.graph('walk').route(start, s.at)?.length || d * 1.25;
    const length = Math.min(Math.max(way, d), d * 2.5 + 80), { limit, par, slow } = dashClock(length);
    const out: Plan = { ...p, steps: [{ ...s }], time: limit + (w.owns('notes') ? 8 : 0) };
    if (run?.moved) { out.reward = wage(Math.max(length, d * 1.3) / PACE.foot); out.bonus = five(out.reward * 0.4); }
    DASH.set(out, { par, slow, from: start, length });
    return out;
  };
}

export function stroll(sites: Sites, home: XZ, rng: () => number): XZ[] {
  const out: XZ[] = [];
  for (let i = 0; i < 10 && out.length < 3; i++) {
    const q = sites.nearby(home, 25, 55, rng() * 6.28);
    if (dist(q, home) > 15 && !sites.blocked(q) && out.every((o) => dist(o, q) > 20)) out.push(q);
  }
  return [...out, home];
}

const newJob = (title: string, cab: boolean): Job => ({ title, cab, deals: new Map(), keeps: new Set(), people: new Map() });
const handOver = (job: Job, s: Step, act: string) => {
  if (!s.npc) return;
  job.people.set(s, s.npc);
  delete s.npc;
  s.type = 'ritual'; s.act = act;
};

function nearer(sites: Sites, kitchen: XZ, f: OrderFormat, rng: () => number) {
  const drops: Site[] = [];
  for (let j = 0; j < f.drops; j++) {
    const prev = drops[j - 1]?.at ?? kitchen, avoid = [kitchen, ...drops.map((s) => s.at)];
    const walk = sites.graph('walk').reachFrom(prev, f.far * 1.5);
    const ok = (s: Site) => avoid.every((a) => dist(a, s.at) > 50) && walk(s.at) < f.far * 1.5;
    const kind = f.kind === 'catering' ? OFFICES : LIVING;
    const best = sites.buildingsAround(prev, f.near, f.far, f.kind === 'catering' ? OFFICES : /^dorm/, 6).filter(ok);
    let opts = best.length >= 2 ? best : [...best, ...sites.buildingsAround(prev, f.near, f.far, kind, 8).filter(ok)];
    if (f.kind === 'classic') opts = shorter(opts, prev);
    if (j === f.drops - 1) opts = nearFood(opts, sites.shops.filter((s) => FOOD.has(s.kind)));
    const d = opts.length ? pick(opts, rng) : sites.destination(prev, f.near, f.far, kind, rng, avoid);
    if (d) drops.push(d);
  }
  return drops;
}

function delivery(sites: Sites, p: Plan, name: string, n: number, { level, owns }: Standing, rng: () => number): Plan {
  const [first, ...rest] = p.steps, kitchen = first.site;
  if (!kitchen || first.type !== 'go' || !rest.length || !rest.every((s) => s.type === 'go' && s.site && s.time)) return p;
  const shop = sites.shops.find((s) => s.business.id === kitchen.id)?.kind;
  const told = rest.some((s) => s.lore?.length);
  let f = told ? classicOrder() : orderFormat(n, level, rng);
  let drops = rest.map((s) => s.site!);
  let moved = false;
  if (f.kind !== 'classic' || (n > 0 && !told)) {
    const own = nearer(sites, kitchen.at, f, rng);
    if (own.length && (f.kind !== 'classic' || own.length === drops.length)) { drops = own; moved = true; } else f = classicOrder();
  }
  const job = newJob(f.kind === 'classic' ? name : f.title, false);
  const start: Step = { ...first, progress: `0/${drops.length}` }, steps = [start];
  handOver(job, start, 'Collect the order');
  const fragile = f.kind === 'delicate' ? delicateOrder(shop) : undefined;
  job.shop = shop; job.fragile = !!fragile;
  if (fragile) start.text = `Pick up ${fragile.what} from ${kitchen.name}`;
  if (f.kind === 'catering') start.text = `Pick up the catering trays from ${kitchen.name}`;
  let prev = kitchen.at, total = 0, before = { par: 0, time: 0, worth: 0 };

  if (f.kind === 'detour') {
    const v = onTheWay(sites.shops.filter((s) => s.business.id !== kitchen.id && sites.within(s.at) && SNACKS.has(s.kind) && /coffee|tea|dessert|bakery|convenience|grocery/.test(s.kind)), kitchen.at, drops[0].at, rng);
    if (v) {
      const stop = sites.shopSite(v), { act: ask, why } = pick(asksFor(v.kind), rng), leg = along(sites, 'walk', prev, stop.at);
      before = { par: leg / goldPace(f.kind, n) + 8, time: allowance(leg, PACE.walk, 18), worth: wage(leg / PACE.foot, 0.8) };
      total += before.worth;
      steps.push(go(stop, `${ask} at ${stop.name}`, { time: before.time, refill: true, progress: 'Extra stop',
        npc: greeter(sites, stop.at, prev, student(rng, { outfit: 'staff', backpack: false }, { role: 'shop staff' })) }));
      handOver(job, steps[steps.length - 1], ask);
      job.via = { step: steps[steps.length - 1], ask: why.replace('{at}', stop.name) };
      f = { ...f, brief: `The customer has one more request: ${ask.toLowerCase()} at ${stop.name} on the way.` };
      prev = stop.at;
    } else { f = rushOrder(); job.title = f.title; }
  }

  drops.forEach((d, j) => {
    const leg = along(sites, 'walk', prev, d.at), part = wage(leg / PACE.foot, f.pay), was = moved ? undefined : rest[j];
    total += part;
    const time = fragile ? allowance(leg, 3.6, 18) : Math.ceil((n === 0 ? allowance(leg, PACE.walk, 18) : allowance(leg, 4.4, slackFor(f.kind))) * f.clock) + 3;
    const deal = diner(f, (before.par + leg / goldPace(f.kind, n) + 8) * (owns('liner') ? 1.25 : 1), time + before.time, part + before.worth, shop, rng);
    if (job.via) job.via.deal = deal;
    deal.par = Math.min(deal.par, (time + before.time) * 0.85);
    const step: Step = was ? { ...was, time } : go(d, `Deliver to ${d.name}`, { time, progress: `${j}/${drops.length}`, npc: greeter(sites, d.at, prev, student(rng, {}, { role: roleAt('customer', d.name) })), pay: j < drops.length - 1 ? five(part * 0.6) : 0 });
    if (was?.lore?.length && was.done) { deal.who = was.done[0]; job.keeps.add(step); }
    else step.done = [deal.who, deal.okay];
    if (f.kind === 'meetup') {
      deal.roam = d.at; step.text = `Catch up with your customer near ${d.name}`; step.site = { ...d, buildingId: undefined };
    }
    if (step.npc) step.npc = { ...step.npc, appearance: dressedAs(step.npc.appearance, {}, { role: roleAmong(roleAt(step.npc.appearance.role ?? 'customer', d.name), deal.who) }) };
    handOver(job, step, fragile ? 'Hand it over carefully' : 'Hand over the order');
    job.deals.set(step, deal);
    steps.push(step);
    prev = d.at;
  });
  const brief = fragile ? `You’re carrying ${fragile.what}. Jog it over. Long sprints and hard knocks will wreck it.` : f.brief;
  if (brief) { if (start.done) steps[1].intro = ['Dispatch', brief]; else start.done = ['Dispatch', brief]; }
  const custom = !moved;
  const out: Plan = { ...p, steps, bonus: undefined, reward: custom ? p.reward : five(total - steps.reduce((t, s) => t + (s.pay ?? 0), 0)) };
  JOBS.set(out, job);
  return out;
}

const TIPPED_APPROACH = 250;

function pairFare(up: Step, down: Step, was: string) {
  if (!up.npc) return was;
  const look = up.npc.appearance ?? {}, waits = up.site?.name ?? /^Pick up .+? near (.+)$/.exec(up.text)?.[1];
  const ends = [waits, down.site?.name], role = ends.map((e) => fareRole(e)).find((r) => roleGender(r)) ?? roleAt(look.role || 'rider', ...ends);
  const appearance = personLook({ ...look, role }, { role, name: was });
  const who = personaFor({ gender: appearance.gender, role, name: was, seed: look.seed }).name;
  up.npc = { ...up.npc, appearance, name: who };
  if (who !== was) for (const s of [up, down]) {
    s.text = s.text.split(was).join(who);
    if (s.intro?.[0] === was) s.intro = [who, s.intro[1]];
    if (s.done?.[0] === was) s.done = [who, s.done[1]];
  }
  return who;
}

function taxi(sites: Sites, p: Plan, name: string, n: number, { level, owns }: Standing, rng: () => number): Plan {
  if (p.steps.length % 2 || p.steps.some((s) => s.type !== 'stop')) return p;
  const job = newJob(name, true), moods = shiftRiders(n, level, rng), steps: Step[] = [];
  for (let i = 0; i < p.steps.length; i += 2) {
    const up: Step = { ...p.steps[i] }, down: Step = { ...p.steps[i + 1] }, was = down.done?.[0] ?? up.done?.[0];
    steps.push(up, down);
    if (!was || !down.pay || !down.site || !down.time) continue;
    const who = pairFare(up, down, was);
    const leg = along(sites, 'legal', up.at, down.at);
    let mood: RiderKind = calmMood(moods[(i / 2) % moods.length]), favor: XZ | undefined, extra = 0;
    if (mood === 'errand') for (const side of [1, -1]) {
      const k = sites.curb(sideOf(up.at, down.at, side), 120);
      if (!k || dist(k.lane, up.at) < 70 || dist(k.lane, down.at) < 70) continue;
      const more = along(sites, 'legal', up.at, k.lane) + along(sites, 'legal', k.lane, down.at) - leg;
      if (more < 260) { favor = k.lane; extra = Math.max(60, more) + 60; break; }
    }
    if (mood === 'errand' && !favor) mood = 'regular';
    const calm = calmRider(mood);
    if (n > 0) { down.time = Math.min(down.time, allowance(leg, 9.5, 18)); if (up.time) up.time = Math.ceil(up.time * 0.9); }
    down.time = Math.ceil(down.time * (calm ? 1.2 : 1) + extra / PACE.traffic);
    const worth = Math.min(down.pay, wage((leg + TIPPED_APPROACH) / PACE.drive + 10)) * (mood === 'star' ? 1.5 : 1);
    if (mood === 'star') down.pay = five(down.pay * 1.5);
    const par = (leg + extra) / (calm ? 9.5 : n > 0 ? 13 : 11.5) + 7;
    const r = rider(mood, who, down.site.name, Math.min(par, down.time * 0.8), down.time, Math.min(worth, 140), rng, favor);
    if (owns('seats')) r.contract.tender *= 0.6;
    if (up.npc) up.npc = { ...up.npc, name: who, appearance: dressedAs(up.npc.appearance, r.look ?? {}, { name: who, role: roleAmong(up.npc.appearance.role, 'rider') }) };
    if (up.npc) { job.people.set(up, up.npc); delete up.npc; }
    up.done = [who, r.hello];
    delete up.lore;
    down.done = [who, r.contract.okay];
    job.deals.set(down, r.contract);
  }
  const out: Plan = { ...p, steps, bonus: undefined };
  if (owns('livery') && p.vehicle) out.vehicle = { ...p.vehicle, color: '#c9a227' };
  JOBS.set(out, job);
  return out;
}
