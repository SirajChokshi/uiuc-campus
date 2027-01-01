import type { Ctx } from '../../../core/types.ts';
import { ridersMayBeHurt } from './index.ts';

interface Body { opts?: { invulnerable?: boolean }; body?: { npc?: { opts?: { invulnerable?: boolean } } }; hit?(): void; borrow?(who: { hit?: unknown }): unknown }
interface Held { touchable(): boolean; seize(): boolean; actor: object | null }

const always = (o: object | undefined) => {
  if (o && Object.getOwnPropertyDescriptor(o, 'invulnerable')?.configurable !== false) Object.defineProperty(o, 'invulnerable', { get: () => true, set: () => {}, enumerable: true, configurable: true });
};

const kept = new WeakSet<object>();

export function shield(a: object | null | undefined) {
  if (!a || ridersMayBeHurt()) return;
  const b = a as Body;
  always(b.opts);
  always(b.body?.npc?.opts);
  if (b.hit) b.hit = () => {};
  const borrow = b.borrow;
  if (borrow && !kept.has(borrow)) {
    const safe = (who: { hit?: unknown }) => (who.hit ? borrow.call(b, who) : null);
    kept.add(safe);
    b.borrow = safe;
  }
}

export function shieldPerson(p: Held | null | undefined) {
  if (!p || ridersMayBeHurt()) return;
  shield(p.actor);
  p.touchable = () => false;
  p.seize = () => false;
}

export function shielded<T>(ctx: Ctx, make: () => T): T {
  const P = ctx.services?.pedestrians, spawn = P?.spawnActor;
  if (!P || !spawn || ridersMayBeHurt()) return make();
  const own = Object.hasOwn(P, 'spawnActor'), made: NonNullable<ReturnType<typeof spawn>>[] = [];
  const safe: typeof spawn = (at, yaw, o) => {
    const a = spawn.call(P, at, yaw, { ...o, invulnerable: true });
    shield(a);
    if (a) made.push(a);
    return a;
  };
  P.spawnActor = safe;
  try { return make(); } finally {
    if (P.spawnActor === safe) { if (own) P.spawnActor = spawn; else delete (P as { spawnActor?: unknown }).spawnActor; }
    for (const a of made) {
      shield(a);
      const p = ctx.services.real?.find(a);
      if (p && 'touchable' in p) shieldPerson(p);
    }
  }
}

const deaf = new WeakSet<object>();
export function noHits<T extends { on(name: never, fn: never): void }>(s: T) {
  if (ridersMayBeHurt() || deaf.has(s)) return;
  deaf.add(s);
  const o = s as unknown as { on(name: string, fn: unknown): void }, on = o.on;
  o.on = (name, fn) => { if (name !== 'ped:hit') on.call(o, name, fn); };
}
