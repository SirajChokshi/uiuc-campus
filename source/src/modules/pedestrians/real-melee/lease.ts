import type { Anim } from '../../characters/api.ts';
import { isSeatActivity } from '../../characters/climb/indoor/names.ts';
import { ActorBody } from '../actors/cast.ts';
import type { Borrower, Loan } from '../actors/host.ts';
import type { Agent } from '../agent.ts';
import { led, posted, unlead } from '../play-real/post.ts';
import type { CastErrand } from './api.ts';

const FIXED = new Set(['drive', 'ride', 'ride_stand', 'down', 'car_enter', 'car_exit', 'get_up', 'vault', 'mantle', 'jump', 'fall', 'roll']);
export const fixedPose = (a: string | undefined) => !!a && (FIXED.has(a) || a.startsWith('home_lie') || a.startsWith('home_get_up') || a.startsWith('tumble_'));
export const seatedPose = (a: string | undefined) => !!a && (a === 'sit' || a === 'sit_ground' || a === 'home_eat' || a === 'home_study' || isSeatActivity(a));

export const actorOf = (a: Agent) => (a.npc?.actor instanceof ActorBody ? a.npc.actor : null);

export function actorReady(c: ActorBody) {
  if (!c.alive || c.hidden || c.vehicle || (c['loan'] && !led(c)) || c['passage'] || c['hurtKind'] || c['afterglow'] || c['opts'].invulnerable || c['inSlip']()) return false;
  const k = c['order'].kind, post = posted(c);
  if (post && !post.awake) return post.can() && !fixedPose(c.body.npc!.anim);
  return k !== 'board' && k !== 'flee' && !fixedPose(c['idleAnim']);
}
export const actorSeated = (c: ActorBody) => (posted(c)?.awake === false ? seatedPose(c.body.npc!.anim) : c['order'].kind === 'idle' && seatedPose(c['idleAnim']));
export const actorErrand = (c: ActorBody): CastErrand => (c['order'].kind === 'idle' && !led(c) ? 'stand' : 'go');

const ORDERS = ['walkTo', 'lead', 'follow', 'flee', 'enter'] as const;
type Any = Record<string, unknown>;

export class Lease {
  readonly c: ActorBody;
  recalled = false;
  jumped = false;
  private loan: Loan;
  private pose: Anim | null;
  private sub: Borrower | null = null;
  private over = false;
  private undo: (() => void)[] = [];

  static of(c: ActorBody, lost: () => void) {
    unlead(c);
    const pose = actorSeated(c) && !posted(c) ? c['idleAnim'] : null;
    if (pose) c['idleAnim'] = 'idle';
    let lease: Lease | null = null;
    const loan = c.borrow({
      tick: (dt) => lease?.watch(dt),
      ended: (why) => { if (!lease) return; lease.close(); if (why !== 'back') lost(); },
    });
    if (!loan) { if (pose) c['idleAnim'] = pose; return null; }
    return (lease = new Lease(c, loan, pose));
  }
  private constructor(c: ActorBody, loan: Loan, pose: Anim | null) {
    this.c = c; this.loan = loan; this.pose = pose;
    const o = c as unknown as Any;
    for (const k of [...ORDERS, 'teleport']) {
      const was = o[k] as ((...a: unknown[]) => unknown) | undefined;
      if (typeof was !== 'function') continue;
      const own = Object.hasOwn(o, k);
      const heard = (...a: unknown[]) => { if (!this.over) { if (k === 'teleport') this.jumped = true; else this.recalled = true; } return was.apply(c, a); };
      o[k] = heard;
      this.undo.push(() => { if (o[k] === heard) { if (own) o[k] = was; else delete o[k]; } });
    }
  }

  get crime() { return this.c['opts'].crime !== false; }
  move(vx: number, vz: number, dt: number) { this.loan.move(vx, vz, dt); }
  report() { this.loan.report('punch', true, 3.2, false); }
  show(s: Parameters<Loan['show']>[0]) { this.loan.show(s); }
  clear(x: number, z: number) { const p = this.c.position; return this.c['clear'](p.x, p.z, x, z); }

  private watch(dt: number) {
    const c = this.c;
    if (c['inside'] || !c['cast'].cars.length) return;
    c['sense'](dt);
    if (!this.over && c['hurtKind'] === 'dodge') { c['hurtKind'] = null; c['hurt'] = 0; }
  }

  within<T>(take: () => T): T {
    const c = this.c, o = c as unknown as Any, outer = c.borrow, own = Object.hasOwn(o, 'borrow');
    c.borrow = (who: Borrower) => {
      this.sub = who;
      return { ...this.loan, giveBack: () => { if (this.sub === who) { this.sub = null; who.ended('back'); } } };
    };
    try { return take(); } finally { if (own) c.borrow = outer; else delete o.borrow; }
  }
  private close() {
    this.over = true;
    for (const u of this.undo) u();
    const s = this.sub; this.sub = null; s?.ended('replaced');
    const c = this.c;
    if (this.pose && c.alive && c['order'].kind === 'idle' && !this.recalled && !this.jumped) c['idleAnim'] = this.pose;
  }
  end() { if (!this.over) this.loan.giveBack(); }
}
