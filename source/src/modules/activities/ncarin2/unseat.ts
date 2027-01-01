import { personLook } from '../persona.ts';
import { ridersMayBeHit } from '../../vehicles/peaceful-riders/rules.ts';
import { Vector3 } from 'three/webgpu';
import { unseatAllowed } from '../peaceful-encounters/rules.ts';
import type { XZ } from '../../../core/data.ts';
import { genderOf, type Anim } from '../../characters/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { canUnseat, climbOff, layFrame, riderLook, throwOff, type Leaving } from '../../vehicles/ncarin2/unseat.ts';
import { spares } from '../peaceful-people/rules.ts';
import { mayCatch } from '../peaceful-people/staged.ts';
import { fwd, right } from '../packs/encounters/layout.ts';
import { groundAt, local, xz, type Person, type Rover, type Stage } from '../packs/encounters/stage.ts';

export type Catch = 'throw' | 'off';
const SLOW = 3;
const GIVE_IN = 2.5;

export function clearance(v: Pick<Vehicle, 'position' | 'yaw'>, here: XZ, car: Pick<Vehicle, 'position' | 'yaw' | 'size'> | null) {
  const F = fwd(v.yaw);
  let best = Infinity;
  for (const k of [-0.6, 0, 0.6]) {
    const x = v.position.x + F[0] * k, z = v.position.z + F[1] * k;
    if (!car) { best = Math.min(best, Math.hypot(x - here[0], z - here[1]) - 0.5); continue; }
    const f = fwd(car.yaw), r = right(car.yaw), dx = x - car.position.x, dz = z - car.position.z;
    const a = Math.max(0, Math.abs(dx * f[0] + dz * f[1]) - car.size.z / 2), b = Math.max(0, Math.abs(dx * r[0] + dz * r[1]) - car.size.x / 2);
    best = Math.min(best, Math.hypot(a, b) - 0.2);
  }
  return Math.max(0, best);
}

export class Pursuit {
  private near = 0;
  private yielding = false;

  check(r: Rover, here: XZ, car: Vehicle | null, reach: number, dt: number): Catch | null {
    if (!mayCatch() || !unseatAllowed()) return null;
    const v = r.v, at = xz(v), gap = Math.hypot(at[0] - here[0], at[1] - here[1]);
    if (gap > reach + 6 && !this.yielding) { this.near = 0; r.laneTo = 0; return null; }
    if (clearance(v, here, car) < (car ? 0.35 : 0.6)) return r.speed > SLOW ? 'throw' : 'off';
    if (this.yielding) {
      r.want = 0;
      return r.speed < 0.8 ? 'off' : null;
    }
    if (gap < reach) {
      if (r.speed < SLOW) return 'off';
      this.near += dt;
      r.want = Math.min(r.want, Math.max(SLOW + 1, Math.abs(car?.speed ?? 0) - 2.5));
      const q = r.path.sample(r.s), off = (here[0] - q.at[0]) * -q.dz + (here[1] - q.at[1]) * q.dx;
      r.laneTo = Math.max(-1.5, Math.min(1.5, off));
      if (this.near > GIVE_IN) this.yielding = true;
    } else this.near = Math.max(0, this.near - dt * 0.5);
    return null;
  }
  get pressed() { return this.near > 0 || this.yielding; }
}

const leaving = new WeakSet<Person>();
export const unseating = (p: Person | null) => !!p && leaving.has(p);

export function unseat(st: Stage, v: Vehicle, speed: number, how: Catch, here: XZ, pose: Anim): { thief: Person; leave(frame: Vehicle): void } | null {
  const ctx = st.ctx;
  if (!canUnseat(ctx, v)) return null;
  if (how === 'throw' && !ridersMayBeHit()) how = 'off';
  const at = xz(v), R = right(v.yaw), sites = st.host.sites;
  if (spares('unseat') || !unseatAllowed()) return null;
  let side = (here[0] - at[0]) * R[0] + (here[1] - at[1]) * R[1] > 0 ? -1 : 1;
  const free = (k: number, d: number) => !sites.blocked(local(v, k * d, 0), 0.3);
  if (!free(side, 1) && free(-side, 1)) side = -side;
  const sat = riderLook(ctx, v), look = personLook(sat, { gender: genderOf(sat) ?? ctx.services.characters?.genderOf?.(sat), role: 'thief' }, ctx.services.characters);
  let thief: Person, L: Leaving;
  if (how === 'throw') {
    const f = throwOff(ctx, v, speed, side, () => {
      st.sound('body_fall', xz({ position: f!.pos }), 0.8);
      ctx.services.fx?.burst('dust', { x: f!.pos.x, y: f!.pos.y + 0.1, z: f!.pos.z }, { count: 10, scale: 0.7 });
    });
    if (!f) return null;
    L = f;
    thief = st.person('Thief', [L.pos.x, L.pos.z], L.yaw, look, pose);
    thief.ch?.object.removeFromParent(); thief.ch?.dispose();
    if (L.who.appearance && L.who.gender !== look.gender) L.who.setAppearance(personLook(L.who.appearance, { gender: look.gender, role: look.role }, ctx.services.characters));
    thief.ch = L.who; st.root.add(L.who.object);
    st.sound('crash_bike', at, 0.7);
  } else {
    const to = local(v, side * 0.75, -0.1);
    thief = st.person('Thief', to, v.yaw, look, pose);
    if (!thief.ch) { st.drop(thief); return null; }
    L = climbOff(v, thief.ch, new Vector3(to[0], groundAt(ctx, to[0], to[1], v.position.y), to[1]), thief.pose);
    st.sound('bike_mount', at, 0.6, 0.9);
  }
  const ch = L.who, update = ch.update, falls = how === 'throw';
  const follow = () => { thief.pos[0] = L.pos.x; thief.pos[1] = L.pos.z; thief.position.copy(L.pos); thief.yaw = L.yaw; };
  const done = () => {
    if (!leaving.delete(thief)) return;
    ch.update = update;
    thief.place(thief.pos, L.yaw);
    if (falls) thief.borrowPose('idle');
    thief.unlend();
  };
  follow();
  leaving.add(thief);
  thief.lent = done;
  ch.update = (dt) => {
    if (falls) { ch.update = update; const more = L.step(dt); ch.update = drive; follow(); if (!more) done(); return; }
    const more = L.step(dt);
    follow(); update.call(ch, dt);
    if (!more) done();
  };
  const drive = ch.update;
  return { thief, leave(frame) { if (falls && frame !== v) layFrame(ctx, frame, L.side, speed); } };
}
