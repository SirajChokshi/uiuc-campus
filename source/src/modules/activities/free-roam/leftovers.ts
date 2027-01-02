import { stopActor } from './actors.ts';
import { safely, type Loose } from './follow-rules.ts';

export const NAMED = /^(followers?|buddy|companion|escort)$/i;

const isSet = (v: Loose) => !!v && (v.length ?? v.size ?? 1) > 0;
const call = (o: Loose, k: string, ...a: Loose[]) => typeof o?.[k] === 'function' && (safely(() => o[k](...a)), true);
const put = (o: Loose, k: string, v: Loose) => { safely(() => { o[k] = v; }); };

function letGo(v: Loose) {
  if (!v || typeof v !== 'object') return;
  if (typeof v.stop === 'function' && v.position) { stopActor(v); return; }
  if (!call(v, 'leave', false) && !call(v, 'end', false) && !call(v, 'stop') && !call(v, 'stand')) call(v, 'dismiss');
  for (const k of ['a', 'actor', 'walker']) stopActor(v[k]);
}

export function clearGuide(outings: Loose) {
  if (!outings || !(outings.guide || safely(() => outings.state?.guide))) return false;
  const g = outings.guide;
  call(outings, 'end', false);
  if (outings.guide) {
    if (!call(outings.guide, 'leave', false)) letGo(outings.guide);
    put(outings, 'guide', undefined);
  }
  if (g && typeof g === 'object') {
    if (g.mode === 'follow') g.mode = 'wait';
    stopActor(g.a ?? g.actor);
  }
  return true;
}

export function clearBuddy(company: Loose) {
  if (!company || !(company.buddy || safely(() => company.state?.buddy))) return false;
  const b = company.buddy;
  call(company, 'end');
  if (company.buddy) { letGo(company.buddy); put(company, 'buddy', undefined); }
  stopActor(b);
  return true;
}

export function settleHandovers(h: Loose) {
  if (!Array.isArray(h?.list) || !h.list.length) return;
  for (const c of h.list.splice(0)) {
    safely(() => c.a?.stop?.());
    safely(() => c.then?.(true));
  }
}

export function clearGuests(people: Loose) {
  if (!people) return;
  settleHandovers(people.handovers);
  if (people.who || people.job) call(people, 'end');
  for (const l of people.leaving ?? []) stopActor(l?.a);
}

const named = new WeakMap<object, { keys: string[]; left: number }>();

function namedKeys(flow: object) {
  let k = named.get(flow);
  if (!k || k.left-- <= 0) named.set(flow, (k = { keys: Object.keys(flow).filter((q) => NAMED.test(q)), left: 60 }));
  return k.keys;
}

export const forgetNamed = (flow: object) => { named.delete(flow); };

export function clearNamed(flow: Loose) {
  for (const k of namedKeys(flow)) {
    const v = flow[k];
    if (!isSet(v)) continue;
    if (Array.isArray(v)) { for (const q of v.splice(0)) letGo(q); continue; }
    if (v instanceof Map || v instanceof Set) { for (const q of [...v.values()]) letGo(q); v.clear(); continue; }
    letGo(v);
    put(flow, k, typeof v === 'boolean' ? false : undefined);
  }
}

export function clearFlow(flow: Loose, all = true) {
  if (all) forgetNamed(flow);
  clearGuide(flow.outings);
  clearBuddy(flow.company);
  clearGuests(flow.people);
  clearNamed(flow);
}
