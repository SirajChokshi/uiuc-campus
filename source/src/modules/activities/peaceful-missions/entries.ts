import { allows } from '../../../core/peaceful.ts';
import type { Interaction } from '../../../core/interactions.ts';
import { missionAllowed, stepAllowed } from './index.ts';

const guarded = new WeakSet<object>();

interface Encounters {
  forced: string;
  live?: { kind: { id: string }; started?: boolean } | null;
  offer(id: string, ...rest: unknown[]): boolean;
  offers?(k: { id: string }): boolean;
  plan?(k: { id: string }): unknown;
  end?(how: string, linger: number, abrupt: boolean): void;
}

export const encounterAllowed = (id: string) => missionAllowed(`encounters-${id}`);

function seal(e: Encounters) {
  if (guarded.has(e)) return;
  guarded.add(e);
  const offer = e.offer.bind(e);
  e.offer = (id, ...rest) => encounterAllowed(id) && offer(id, ...rest);
  if (e.offers) { const offers = e.offers.bind(e); e.offers = (k) => encounterAllowed(k.id) && offers(k); }
  if (e.plan) { const plan = e.plan.bind(e); e.plan = (k) => (encounterAllowed(k.id) ? plan(k) : null); }
  let forced = e.forced;
  const keep = (id: string) => (id && !encounterAllowed(id) ? '' : id);
  forced = keep(forced);
  Object.defineProperty(e, 'forced', { configurable: true, get: () => forced, set: (id: string) => { forced = keep(id); } });
}

export function guardEncounters() {
  const w = globalThis as { encounters?: Encounters };
  if (allows('mission') || !w.encounters) return;
  if (!guarded.has(w)) {
    guarded.add(w);
    let now = w.encounters;
    Object.defineProperty(w, 'encounters', {
      configurable: true, get: () => now,
      set: (e: Encounters) => { now = e; if (e) seal(e); },
    });
  }
  const e = w.encounters;
  seal(e);
  if (e.live && !e.live.started && !encounterAllowed(e.live.kind.id)) e.end?.('unseen', 0, true);
}

const acts = new WeakMap<object, string>();
export const noteAct = (step: object, act: string | undefined) => { if (act) acts.set(step, act); };
export const actAllowed = (id: string, step: object) => { const act = acts.get(step); return !act || stepAllowed(id, act); };

const labelOf = (l: Interaction['label']) => (typeof l === 'function' ? l() : l);

export function guardPrompt(id: string, i: Interaction): Interaction {
  if (allows('mission')) return i;
  const ok = () => missionAllowed(id) && stepAllowed(id, labelOf(i.label) ?? '');
  return { ...i, enabled: () => (i.enabled?.() ?? true) && ok(), run: () => { if (ok()) i.run(); } };
}

interface Offer { label(): string; open(): boolean; run(): void; why?: () => string }
interface Errand { s: { activity: { id: string } }; offers: Offer[]; offer(...a: unknown[]): void }

export function guardErrand(errand: unknown) {
  const st = errand as Errand;
  if (allows('mission') || guarded.has(st)) return;
  guarded.add(st);
  const wrap = (o: Offer) => {
    if (guarded.has(o)) return;
    guarded.add(o);
    const open = o.open, run = o.run, why = o.why, ok = () => missionAllowed(st.s.activity.id) && stepAllowed(st.s.activity.id, o.label());
    const closedOk = () => { try { return ok(); } catch { return missionAllowed(st.s.activity.id); } };
    o.open = () => open() && ok();
    o.run = () => { if (open() ? ok() : closedOk()) run(); };
    if (why) o.why = () => ((open() ? ok() : closedOk()) ? why() : '');
  };
  st.offers.forEach(wrap);
  const offer = st.offer.bind(st);
  st.offer = (...a) => { offer(...a); st.offers.forEach(wrap); };
}
