import { peacefulStarts } from '../peaceful-start/start.ts';
import type { Anim, Character } from '../../characters/api.ts';
import type { Actor } from '../../pedestrians/api.ts';
import type { Fighter, FighterState, MeleeBody, MeleeEnd } from '../melee/api.ts';
import type { LentBody } from './api.ts';

export class CastBody implements LentBody {
  readonly brawler = true as const;
  private find: () => Actor | null;
  private take: (a: Actor) => MeleeBody | null;
  private off: (b: CastBody) => void;
  private last: Actor;
  private inner: MeleeBody | null = null;
  private f: Fighter | null = null;
  private gone = false;
  private drop: (b: CastBody) => void;
  hold?: (a: Actor) => { sync(): void; free(): void } | null;
  private wrap: { sync(): void; free(): void } | null = null;

  constructor(a: Actor, find: () => Actor | null, take: (a: Actor) => MeleeBody | null, off: (b: CastBody) => void, drop: (b: CastBody) => void) { this.last = a; this.find = find; this.take = take; this.off = off; this.drop = drop; }
  get actor() { const a = this.inner ? null : this.find(); if (a) this.last = a; return this.last; }
  get id() { return this.actor.ped!.id; }
  get position() { return this.actor.position; }
  get yaw() { return this.actor.yaw; }
  set yaw(v: number) { if (this.inner) this.inner.yaw = v; }
  get spent() { return this.gone; }
  get held() { return !!this.inner; }
  get fighter() { return this.f; }
  character(): Character | null { return this.inner?.character() ?? ((this.actor.ped as { view?: { full?: Character | null } | null }).view?.full ?? null); }
  body() { return this.actor; }
  open() { const a = this.actor; return !this.gone && !this.inner && !!this.find() && !a.vehicle && a.state !== 'removed' && a.state !== 'board' && a.state !== 'ride'; }
  lend() { return this.open() ? this : null; }
   
  get a() { return this.actor.ped; }
  passing = false;
  get sim() { return (this.inner as { sim?: unknown } | null)?.sim; }
  borrow() {
    if (!this.open() || !peacefulStarts()) return false;
    this.inner = this.take(this.actor);
    if (this.inner) this.wrap = this.hold?.(this.last) ?? null;
    return !!this.inner;
  }
  bind(f: Fighter) { this.f = f; }
  alive() { return !!this.inner && (this.inner.alive?.() ?? true); }
  move(vx: number, vz: number, dt: number) { this.inner?.move(vx, vz, dt); this.wrap?.sync(); }
  play(a: Anim, s?: number) { this.inner?.play(a, s); }
  struck(h: Parameters<NonNullable<MeleeBody['struck']>>[0]) { return this.inner?.struck?.(h); }
  changed(s: FighterState) { this.inner?.changed?.(s); }
  back(why: MeleeEnd) { if (this.passing) { this.passing = false; this.f = null; return; } const i = this.inner, w = this.wrap; this.inner = null; this.f = null; this.wrap = null; i?.back?.(why); w?.sync(); w?.free(); }
  release() { if (this.inner) this.drop(this); }
  dispose() { this.off(this); this.release(); this.gone = true; }
}
