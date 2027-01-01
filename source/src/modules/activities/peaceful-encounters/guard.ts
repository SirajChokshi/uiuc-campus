import type { Env, Kind, Offer } from '../packs/encounters/common.ts';
import type { Pacer } from '../packs/encounters/pacing.ts';
import type { Stage } from '../packs/encounters/stage.ts';
import type { Plan } from '../plan.ts';
import { stepAllowed } from '../peaceful-missions/index.ts';
import { encounterAllowed, encounterPlanAllowed, encountersPeaceful, offerAllowed, RETRY_AFTER, variantAllowed } from './rules.ts';

interface Live { kind: Kind<any>; offer: Offer; st: Stage; started: boolean; offs: (() => void)[]; badge: { removeFromParent(): void } }
interface Manager {
  live: Live | null; forced: string; pacer: Pacer; misses: number; host: { ctx: { services: { activities?: { abandon(): void } } } };
  offers(k: Kind<any>): boolean;
  offer(id: string, force?: boolean, e?: Env | null): boolean;
  present(k: Kind<any>, offer: Offer, st: Stage, b: unknown, mode: string): boolean;
  plan(k: Kind<any>): Plan | null;
  update(dt: number): void;
  drop(l: Live): void;
  env(rng: () => number, force?: boolean): Env | null;
  rng: () => number;
}

const guarded = new WeakSet<object>();
const dropped = new WeakMap<object, Kind<any>[]>();

const triedNow: string[] = [];
const AGAIN = 3;

const refused = (): Plan => ({ reward: 0, steps: [{ type: 'custom', text: '', at: [0, 0], radius: 1 }], script: { begin: (s) => s.fail('The moment has passed') } });

export function guardKind<L>(k: Kind<L>): Kind<L> {
  if (guarded.has(k)) return k;
  guarded.add(k);
  const { weight, layout, stage } = k;
  k.weight = (e) => (encounterAllowed(k) ? weight.call(k, e) : 0);
  k.layout = (e) => (encounterAllowed(k) ? layout.call(k, e) : null);
  if (k.world?.lay) { const lay = k.world.lay; k.world.lay = (e, hidden) => (encounterAllowed(k) ? lay(e, hidden) : null); }
  k.stage = (l, st, e) => {
    if (!encounterAllowed(k)) return null;
    const o = stage.call(k, l, st, e);
    if (!o || !encountersPeaceful()) return o;
    if (!offerAllowed(k, o.label)) return null;
    guardOffer(k, o);
    return o;
  };
  return k;
}

export function guardVariants<L>(k: Kind<L>, of: (l: L) => string, asks?: (l: L) => string) {
  const { layout, stage } = k, may = (l: L) => variantAllowed(k.id, of(l), asks?.(l));
  k.layout = (e) => {
    for (let i = 0; i < (encountersPeaceful() ? 6 : 1); i++) { const l = layout.call(k, e); if (!l || may(l)) return l; }
    return null;
  };
  k.stage = (l, st, e) => (may(l) ? stage.call(k, l, st, e) : null);
}

function guardOffer(k: Kind<any>, o: Offer) {
  if (guarded.has(o)) return;
  guarded.add(o);
  const plan = o.plan.bind(o), over = o.over?.bind(o);
  o.plan = () => {
    if (!encounterAllowed(k)) return refused();
    const p = plan();
    return encounterPlanAllowed(k, p) ? p : refused();
  };
  o.over = () => !offerAllowed(k, o.label) || !!over?.();
}

function clear(m: Manager, L: Live) {
  m.live = null;
  m.drop(L);
  L.st.clear();
  if (L.started) m.host.ctx.services.activities?.abandon();
}

export function guardEncounters(proto: unknown, kinds: Kind<any>[]) {
  if (!encountersPeaceful()) { const was = dropped.get(kinds); if (was?.length) kinds.push(...was.splice(0)); return; }
  const m = proto as Manager;
  for (const k of kinds) guardKind(k);
  const gone = dropped.get(kinds) ?? [];
  dropped.set(kinds, gone);
  const kept = () => {
    let n = 0;
    for (const k of kinds) if (encounterAllowed(k)) kinds[n++] = guardKind(k); else if (!gone.includes(k)) gone.push(k);
    kinds.length = n;
  };
  kept();
  if (guarded.has(m)) return;
  guarded.add(m);
  const { offers, offer, present, plan, update } = m;
  const find = (id: string) => kinds.find((k) => k.id === id);
  const ok = (id: string) => { const k = find(id); return k ? encounterAllowed(k) : encounterAllowed(id); };
  const sweep = (me: Manager) => {
    kept();
    if (me.forced && me.forced !== 'manual' && !ok(me.forced)) me.forced = '';
    const L = me.live;
    if (L && !offerAllowed(L.kind, L.offer.label)) clear(me, L);
  };
  m.offers = function (this: Manager, k) { return encounterAllowed(k) && offers.call(this, k); };
  m.offer = function (this: Manager, id, ...rest) {
    if (!encountersPeaceful()) return offer.call(this, id, ...rest);
    sweep(this);
    if (!ok(id)) return false;
    triedNow.push(id);
    return offer.call(this, id, ...rest);
  };
  m.present = function (this: Manager, k, o, st, b, mode) {
    if (!encountersPeaceful()) return present.call(this, k, o, st, b, mode);
    if (!offerAllowed(k, o.label)) { st.clear(); (b as Live['badge'] | null)?.removeFromParent(); return false; }
    guardOffer(k, o);
    return present.call(this, k, o, st, b, mode);
  };
  m.plan = function (this: Manager, k) {
    if (!encountersPeaceful()) return plan.call(this, k);
    if (!encounterAllowed(k)) return null;
    const p = plan.call(this, k);
    if (!p) return p;
    if (!encounterPlanAllowed(k, p)) { if (this.live) clear(this, this.live); return null; }
    const tick = p.script?.tick;
    if (p.script) p.script.tick = (s, dt) => {
      const st = s.step;
      if (st && !stepAllowed(`encounters-${k.id}`, st.text)) { s.fail('The moment has passed'); return; }
      tick?.(s, dt);
    };
    return p;
  };
  m.update = function (this: Manager, dt) {
    if (!encountersPeaceful()) { update.call(this, dt); return; }
    sweep(this);
    const misses = this.misses, L = this.live;
    triedNow.length = 0;
    update.call(this, dt);
    if (L || this.live || this.misses <= misses || this.forced) return;
    const e = this.env(this.rng);
    if (!e) return;
    const tried = triedNow.splice(0), last = this.pacer.recent[0];
    const rest = kinds.filter((k) => !tried.includes(k.id) && k.weight(e) > 0 && (k.id !== last || this.misses > RETRY_AFTER)).map((k) => k.id);
    rest.sort((a, b) => Number(a === last) - Number(b === last));
    for (const id of rest) if (this.offer(id, false, e)) { this.misses = 0; return; }
    this.pacer.wait = Math.min(this.pacer.wait, AGAIN);
  };
}
