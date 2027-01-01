import type { V3 } from '../../../core/physics.ts';
import { railedOff } from '../entry-counter/barrier.ts';
import { Levels } from '../entry-stance/perched.ts';
import type { Field } from '../fray/api.ts';
import type { Foe } from '../melee/foe.ts';
import { REACH, wrap, yawOf, type Mark } from '../melee/rules.ts';

export type Aimed = Mark & { foe?: Foe };

export const FAR = REACH + 0.6;
export const NEAR = 7;
const TURN = 0.5;
const TAP = 0.35;

export const bearing = (me: V3, p: { x: number; z: number }) => yawOf(p.x - me.x, p.z - me.z);
export const offBy = (me: V3, p: { x: number; z: number }, yaw: number) => Math.abs(wrap(bearing(me, p) - yaw));

const levels = new WeakMap<Field, Levels>();
export function stand(F: Field, dt: number) {
  let L = levels.get(F);
  if (!L) levels.set(F, (L = new Levels()));
  L.stand(F.player.position, (F.ground as { grounded?: boolean }).grounded ?? true, dt);
}
export function level(F: Field, f: Foe, held = F.guarding && f === F.focus) {
  let L = levels.get(F);
  if (!L) { stand(F, 0); L = levels.get(F)!; }
  return L.near(F.ground, f, f.position, f.dist, held);
}

export const near = (F: Field, f: Foe, r = NEAR) => !f.ended && !f.timid && f.dist < r && !(f.astray && f.state === 'approach' && f.dist > 3) && level(F, f);

export function around(F: Field, down = false) {
  let n = 0;
  if (F.foes.length < 2) return 0;
  for (const f of F.foes) if ((down || f.up) && near(F, f)) n++;
  return n;
}

export function seen(F: Field, p: V3) {
  const me = F.player.position;
  return F.ground.clearLine({ x: me.x, y: me.y + 1.2, z: me.z }, { x: p.x, y: p.y + 1.2, z: p.z }) && !railedOff(F.ctx, F.ground, me, p);
}

export class Stick {
  private F: Field;
  private rel: number | null = null;
  fresh = false;
  private was = 0;
  private gone = -9;
  constructor(F: Field) { this.F = F; }

  watch() {
    const [x, z, s] = this.F.wish();
    if (s <= 0) {
      if (this.fresh) this.gone = this.F.ctx.time;
      this.rel = null; this.fresh = false; return;
    }
    const r = (this.was = wrap(yawOf(x, z) - this.F.player.cameraYaw));
    if (this.rel === null || Math.abs(wrap(r - this.rel)) > TURN) { this.rel = r; this.fresh = true; }
  }
  get held() { return this.rel !== null; }
  spend() { this.fresh = false; this.gone = -9; }

  tapped(): number | null {
    const F = this.F, f = F.focus;
    if (this.held || !f || F.ctx.time - this.gone > TAP) return null;
    const view = F.player.cameraYaw, to = bearing(F.player.position, f.position);
    return wrap(!wide(F) && Math.abs(wrap(to - view)) < 1.3 ? to + this.was : view + this.was);
  }
}

export function markOf<T extends Aimed>(F: Field, marks: readonly T[], f: object | null | undefined): T | null {
  if (!f) return null;
  for (const t of marks) if (t.foe === f) return open(F, t) ? t : null;
  return null;
}

export function open(F: Field, t: Aimed) {
  const f = t.foe;
  return !!f && f.up && !f.timid && Math.abs(t.y - F.player.position.y) <= 1.5 && f.dist <= FAR && seen(F, t);
}

const wide = (F: Field) => !F.inside && !F.player.firstPerson;

export function pointed<T extends Aimed>(F: Field, marks: readonly T[], held: Foe | null, aim: number, cone: number): T | null {
  const me = F.player.position, [x, z, s0] = F.wish(), raw = s0 > 0 ? yawOf(x, z) : aim;
  if (wide(F)) aim = raw;
  const stay = held ? offBy(me, held.position, aim) : 9;
  if (stay < 0.35) return null;
  let best: T | null = null, score = Infinity;
  for (const t of marks) {
    if (!t.foe || t.foe === held) continue;
    const off = Math.min(offBy(me, t, aim), offBy(me, t, raw) + 0.25);
    if (off > cone || off > stay - 0.2) continue;
    const s = off * 2 + t.foe.dist * 0.5;
    if (s < score && open(F, t)) { score = s; best = t; }
  }
  return best;
}

export function next<T extends Aimed>(F: Field, marks: readonly T[], aim: number): T | null {
  const me = F.player.position;
  let best: T | null = null, score = Infinity;
  for (const t of marks) {
    const f = t.foe;
    if (!f) continue;
    const s = f.dist + offBy(me, t, aim) * 0.7 - (f.exposed > 0 ? 0.6 : 0);
    if (s < score && open(F, t)) { score = s; best = t; }
  }
  return best;
}
