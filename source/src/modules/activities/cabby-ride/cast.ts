import { ridersMayBeHurt } from '../peaceful-cabby/index.ts';
import { shield, shielded, shieldPerson } from '../peaceful-cabby/safe.ts';
import type { XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Appearance, Character } from '../../characters/api.ts';
import type { Actor } from '../../pedestrians/api.ts';
import type { ActivityInfo } from '../api.ts';
import type { Passengers } from '../cabby-core/parts.ts';
import type { Offence, Person, PersonOpts, RealService } from '../play-real/api.ts';
import { letLeave, postBeside } from '../play-real/hard-play-realsweep/rules.ts';
import { roster } from '../play-real/jobs/enrol.ts';

const NEAR = 14;
export const RECOVER = 8;

export interface Watch {
  activity: ActivityInfo;
  name: string;
  party: number;
  seeds: readonly number[];
  looks?: readonly Appearance[];
  shut(): boolean;
  over(): boolean;
  bumped(o: Offence): void;
  recovered(): void;
}

export class Riders {
  private ctx: Ctx;
  private real?: RealService;
  private w: Watch;
  private people: Person[] = [];
  private making = false;
  private on = false;
  private at: XZ = [0, 0];
  private party?: Passengers;
  private offs: (() => void)[] = [];

  constructor(ctx: Ctx, w: Watch) {
    this.ctx = ctx; this.real = ctx.services?.real; this.w = w;
    if (ridersMayBeHurt()) return;
    const make = this.make as (at: XZ, f: () => Passengers, ...rest: unknown[]) => Passengers;
    this.make = ((at: XZ, f: () => Passengers, ...rest: unknown[]) => make.call(this, at, () => shielded(ctx, f), ...rest)) as Riders['make'];
  }

  get known(): readonly Person[] { return this.people; }

  make(at: XZ, make: () => Passengers): Passengers {
    const real = this.real;
    this.at = at; this.on = true;
    if (!real) return (this.party = make());
    this.offs.push(this.ctx.events.on('real:enrolled', ({ person }) => { if (person) this.seen(person); }));
    this.making = true;
    try { this.party = make(); } finally { this.making = false; }
    return this.party;
  }

  private seen(p: Person) {
    if (this.people.length >= Math.max(1, this.w.party) + (this.making ? 2 : 0)) return;
    if (!this.making) {
      const seed = p.look?.seed;
      const q = p.position, c = this.party?.position ?? this.at;
      const near = Math.hypot(q.x - c[0], q.z - c[1]) < NEAR || Math.hypot(q.x - this.at[0], q.z - this.at[1]) < NEAR;
      if (seed !== undefined && this.w.seeds.length ? !this.w.seeds.includes(seed) && !(near && p.source.startsWith('cabby')) : !near) return;
    }
    queueMicrotask(() => { if (this.on) this.claim(p); });
  }

  private claim(p: Person) {
    const who = (p.actor ?? p.body) as Actor | Character | null;
    if (p.role === 'exempt') shield(p.actor);
    if (!this.real || !who || !p.alive || p.released || p.role === 'exempt' || p.role === 'foe' || this.people.includes(p)) return;
    const was: PersonOpts = { ...p.opts }, w = this.w, at = p.look?.seed === undefined ? -1 : w.seeds.indexOf(p.look.seed);
    const first = at >= 0 ? at === 0 : !this.people.length, look = w.looks?.[at >= 0 ? at : first ? 0 : this.people.length];
    this.people.push(p);
    const opts: PersonOpts = {
      role: was.role ?? 'client',
      name: p.name || (first ? w.name : `${w.name}’s friend`),
      ...(look ? { look: p.look && p.look.gender === look.gender && p.look.role === look.role ? p.look : { ...p.look, ...look } } : {}),
      activity: was.activity ?? w.activity,
      touchable: () => ridersMayBeHurt() && (w.over() || !w.shut()) && (!was.touchable || was.touchable()),
      judge: (o) => {
        if (!ridersMayBeHurt()) return false;
        if (was.judge?.(o) === true) return true;
        if (w.over()) return false;
        if (w.shut()) return true;
        if (o.byPlayer && o.cause !== 'shove') w.bumped(o);
        return false;
      },
      resume: (at, yaw) => { was.resume?.(at, yaw); if (!w.over()) w.recovered(); },
    };
    this.real.person(who, opts);
    shieldPerson(p);
    postBeside(p);
    if (p.body) letLeave(p, () => !w.over() && w.shut());
  }

  get held() { return ridersMayBeHurt() && this.people.some((p) => p.alive && !p.released && (p.seized ? !p.yielding : !!p.hurt)); }

  free() {
    for (const p of this.people) {
      if (!p.alive || p.released || !p.seized) continue;
      try { if (p.ped) this.ctx.services.player?.melee?.release?.(p.ped); } catch {   }
      p.resume();
    }
  }

  stop() { this.on = false; for (const f of this.offs.splice(0)) f(); }
}

export function seeOff(ctx: Ctx, p: Passengers, seconds = 40) {
  const r = roster(ctx);
  if (!r) return;
  let t = 0;
  r.during((dt) => {
    if ((t += dt) > seconds) return false;
    try { p.tick(dt); } catch (e) { console.warn('[cabby] riders', e); return false; }
    return true;
  });
}
