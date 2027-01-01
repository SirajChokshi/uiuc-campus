import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Person } from '../play-real/api.ts';
import { addCompanion, companions, type Companion } from './api.ts';
import { hostileBody, hostilePerson, hostileRun, hostileWords } from './hostile.ts';

export const HEAD = 2.05;

export interface Joining {
  name: string;
  role: string;
  at(): V3 | null;
  with(): boolean;
  here(): boolean;
  body?(): object | null | undefined;
  lift?(): number;
  free?: boolean;
}

interface Entry { owner: object; c: Companion; j: Joining; ctx: Ctx; off: () => void; run: string; bad: boolean; next: number }

const entries = new Map<object, Entry>();
const ours = new WeakMap<Companion, Entry>();
const yielded = new WeakSet<object>();
const refused = new WeakSet<object>();
const watched = new WeakSet<object>();
const known = new WeakSet<object>();

export const claimed = (b: object) => known.has(b);
export const claim = (b: object | null | undefined) => { if (b) known.add(b); };

export function notCompanion(owner: object, body?: object | null) { refused.add(owner); claim(body); part(owner); }

export const joined = (owner: object) => entries.has(owner);
export const isOurs = (c: Companion) => ours.has(c);
export const liftOf = (c: Companion) => ours.get(c)?.j.lift?.() ?? HEAD;
export const turned = (c: Companion) => ours.get(c)?.bad;

const safely = <T>(f: () => T, or: T): T => { try { return f(); } catch { return or; } };
const runOf = (ctx: Ctx) => ctx.services?.activities?.active?.id ?? '';
const near = (a: V3 | null, b: V3 | null) => !!a && !!b && (a.x - b.x) ** 2 + (a.z - b.z) ** 2 < 0.25;

function taken(name: string, at: V3 | null) {
  for (const c of companions()) if (!ours.has(c) && (c.name === name || near(safely(() => c.at(), null), at))) return true;
  return false;
}

function against(ctx: Ctx, j: Joining) {
  if (hostileWords(j.name) || hostileWords(j.role) || (!j.free && hostileRun(ctx))) return true;
  const b = j.body?.();
  if (!b) return false;
  const p = ctx.services?.real?.find?.(b as never) as Person | null | undefined;
  return (!!p && 'role' in p && hostilePerson(p, ctx)) || hostileBody(ctx, b);
}

function watch(ctx: Ctx) {
  if (watched.has(ctx) || !ctx.events?.on) return;
  watched.add(ctx);
  ctx.events.on('activity:end', () => { for (const e of [...entries.values()]) if (e.ctx === ctx && e.run) part(e.owner); });
}

export function join(ctx: Ctx, owner: object, j: Joining): boolean {
  claim(safely(() => j.body?.(), null));
  if (refused.has(owner) || yielded.has(owner)) return false;
  const had = entries.get(owner);
  if (had) {
    if (safely(() => against(ctx, j), true)) { part(owner); return false; }
    had.j = j; had.c.name = j.name; had.c.role = j.role;
    return true;
  }
  if (taken(j.name, safely(() => j.at(), null))) { yielded.add(owner); return false; }
  if (safely(() => against(ctx, j), true)) return false;
  watch(ctx);
  const e: Entry = {
    owner, j, ctx, off: () => {}, run: j.free ? '' : runOf(ctx), bad: false, next: 0,
    c: { name: j.name, role: j.role, at: () => safely(() => e.j.at(), null), with: () => safely(() => e.j.with(), false) },
  };
  e.off = addCompanion(owner, e.c);
  entries.set(owner, e);
  ours.set(e.c, e);
  return true;
}

export function recast(owner: object, role: string) { const e = entries.get(owner); if (e) e.j.role = e.c.role = role; }

export function part(owner: object | null | undefined) {
  const e = owner && entries.get(owner);
  if (!e) return;
  entries.delete(e.owner);
  e.off();
}

const live = new Set<Companion>();

export function tend(now: number) {
  if (!entries.size) return;
  live.clear();
  let others = false;
  for (const c of companions()) { live.add(c); if (!ours.has(c)) others = true; }
  for (const e of entries.values()) {
    if (!live.has(e.c) || (others && taken(e.c.name, e.c.at()))) { yielded.add(e.owner); part(e.owner); continue; }
    if ((e.run && runOf(e.ctx) !== e.run) || !safely(() => e.j.here(), false)) { part(e.owner); continue; }
    if (now < e.next && e.next - now < 1) continue;
    e.next = now + 0.25;
    claim(safely(() => e.j.body?.(), null));
    e.bad = safely(() => against(e.ctx, e.j), true);
  }
  live.clear();
}

export function actorGone(a: object | null | undefined) {
  const b = a as { state?: string; going?: unknown } | null | undefined;
  return !!b && (b.state === 'removed' || !!b.going);
}
export const actorHidden = (a: object | null | undefined) => !!(a as { hidden?: boolean } | null | undefined)?.hidden;
