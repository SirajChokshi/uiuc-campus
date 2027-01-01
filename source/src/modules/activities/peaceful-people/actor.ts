import type { ActorControl, Borrower, Loan } from '../../pedestrians/actors/host.ts';
import type { Actor } from '../../pedestrians/api.ts';
import { may, spares } from './rules.ts';

interface Opts { invulnerable?: boolean; onHit?: (...a: never[]) => void }
interface Inner extends Partial<ActorControl> {
  opts?: Opts;
  body?: { npc?: { opts?: Opts } | null };
  hurtKind?: string | null;
  pushCar?(c: { speed: number }): void;
}

const MOVING = 2.2;
const shielded = new WeakSet<object>();
let leading = false;

function once<T extends object>(o: T, f: () => T): T {
  if (shielded.has(o)) return o;
  const g = f();
  shielded.add(g);
  return g;
}

function invulnerable(o: Opts | undefined) {
  if (!o || shielded.has(o)) return;
  shielded.add(o);
  const was = Object.getOwnPropertyDescriptor(o, 'invulnerable');
  if (!was || was.configurable) {
    let own = o.invulnerable;
    Object.defineProperty(o, 'invulnerable', {
      configurable: true, enumerable: true,
      get: () => (!leading && !may('actor-hit')) || (was?.get ? was.get.call(o) : own),
      set: (v: boolean) => { own = v; was?.set?.call(o, v); },
    });
  }
  if (o.onHit) {
    const told = o.onHit;
    o.onHit = (...e) => { if (!spares('actor-hit')) told(...e); };
  }
}

const leads = (who: Borrower) => !!who.hit && !who.suspend;

export function shieldActor(actor: Actor) {
  if (may('actor-hit')) return;
  const a = actor as unknown as Inner;
  if (a.opts && !shielded.has(a) && !Object.getOwnPropertyDescriptor(a.opts, 'invulnerable')?.get) a.opts = { ...a.opts };
  invulnerable(a.opts);
  invulnerable(a.body?.npc?.opts);
  if (typeof a.hit === 'function') {
    const hit = a.hit;
    a.hit = once(hit, () => (...e: Parameters<typeof hit>) => { if (!spares('actor-hit')) hit.apply(a, e); });
  }
  if (typeof a.borrow === 'function') {
    const borrow = a.borrow;
    a.borrow = once(borrow, () => (who: Borrower): Loan | null => {
      if (!leads(who) && spares('actor-lend')) return null;
      const was = leading;
      leading = leads(who);
      let loan: Loan | null;
      try { loan = borrow.call(a, who); } finally { leading = was; }
      if (!loan || may('actor-hit')) return loan;
      return { ...loan, report: (...e) => { if (!spares('actor-hit')) loan.report(...e); },
        show: (s) => { if ((s !== 'hurt' && s !== 'down') || !spares('actor-hit')) loan.show(s); } };
    });
  }
  if (typeof a.pushCar === 'function') {
    const push = a.pushCar;
    a.pushCar = once(push, () => (c: { speed: number }) => { if (Math.abs(c.speed) < MOVING || !spares('car-shove')) push.call(a, c); });
  }
  if (shielded.has(a)) return;
  shielded.add(a);
  if (!Object.hasOwn(a, 'hurtKind')) return;
  let kind = a.hurtKind ?? null;
  Object.defineProperty(a, 'hurtKind', {
    configurable: true, enumerable: true,
    get: () => kind,
    set: (k: string | null) => { if (k === null || k === 'dodge' || !spares('topple')) kind = k; },
  });
}
