import type { Object3D } from 'three/webgpu';
import { wrapAngle } from '../../../../core/geo.ts';
import type { V3 } from '../../../../core/physics.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Appearance, RideFit } from '../../../characters/api.ts';
import type {} from '../../../pedestrians/api.ts';
import type { Role, Thing } from '../api.ts';
import { ahead } from '../cast/gender.ts';
import { bodyGender, genderLook, keepLook, partName } from '../../play-uniforms/gender.ts';
import { roster, rosterOf, type Hold, type Loose } from './enrol.ts';

const holds = new WeakMap<object, Hold>();
const looks = new WeakMap<object, Appearance>();
const names = new WeakMap<object, string>();
const fits = new WeakMap<object, RideFit>();
const perched = new WeakSet<object>();
export const seatOn = (c: Loose, fit: RideFit) => { fits.set(c, fit); perched.add(c.c); };

export function unperch(ctx: Ctx) {
  const C = ctx.services.pedestrians?.brawls?.cast;
  if (!C?.double) return false;
  const make = C.double.bind(C);
  C.double = (d, look, name) => {
    const c = d.character();
    if (c && perched.has(c)) { const anim = d.anim.bind(d); d.anim = () => { const a = anim(); return a === 'ride' ? 'sit' : a; }; }
    return make(d, ahead(look ?? {}, name, 'extra'), name);
  };
  return true;
}
const tags = new WeakMap<Object3D, { what: string; name: string }>();

export const held = (c: object) => holds.get(c)?.held === true;
export const noteCast = (c: object, look: Appearance, who?: string) => { looks.set(c, keepLook({ backpack: false, ...look }, 'quad visitor', undefined, who)); if (who) names.set(c, who); };
export function tag<T extends Object3D>(o: T, what: string, name: string): T { tags.set(o, { what, name }); return o; }

export function piece<T>(k: Loose, parent: Object3D, merged: T, x: number, y: number, z: number, yaw: number, what: string, name: string, draw: (p: T, x: number, y: number, z: number, yaw: number) => void) {
  if (!rosterOf(k.root)) { draw(merged, x, y, z, yaw); return; }
  const b = k.parts(10);
  draw(b, 0, 0, 0, 0);
  const g = tag(k.group(parent, x, y, z, yaw) as Object3D, what, name);
  k.mesh(b, g);
}

function toLocal(c: Loose, a: Loose, at: V3, yaw: number) {
  const F = a.field as Object3D, t = F.rotation.y, s = Math.sin(t), k = Math.cos(t), dx = at.x - F.position.x, dz = at.z - F.position.z;
  c.x = dx * k - dz * s; c.z = dx * s + dz * k; c.y = a.floor(c.x, c.z); c.turn = wrapAngle(yaw - t);
}

export function openArena(a: Loose, who: string) {
  const r = roster(a.s.ctx);
  if (!r) return;
  const activity = a.s.activity, crew: { c: Loose; st: Loose }[] = a.crew ?? [];
  const mine: Hold[] = [], made: Thing[] = [];
  for (const c of a.cast as Loose[]) {
    const seat = crew.findIndex((q) => q.c === c), lead = c === a.host || seat === 0;
    const role: Role = lead ? 'host' : seat > 0 ? 'ally' : 'extra';
    const home = { x: c.x, z: c.z, y: c.y, turn: c.turn, lift: c.lift, rest: c.rest };
    const fit = fits.get(c) ?? null;
    const sticks: Object3D[] = seat >= 0 ? crew[seat].st.sticks : [];
    const put = (at: V3, yaw: number) => toLocal(c, a, at, yaw);
    const h: Hold | null = r.enrol(c.c, {
      source: 'quadlife', role, ...enrolled(c, lead ? who : '', a.s.ctx), activity,
      touchable: () => !a.body && a.s.live,
      judge: () => a.phase === 'over',
      take: () => {
        c.v = 0; c.mood = 0;
        for (const q of sticks) q.visible = false;
        if (c.lift) { const p = h!.person!, at = { ...p.position }; at.y -= c.lift; c.lift = 0; c.c.fitRide?.(null); p.place(at, p.yaw); }
      },
      follow: put,
      back: (at, yaw) => {
        put(at, yaw);
        c.v = 0; c.mood = 0; c.now = '';
        if (seat >= 0) {
          c.rest = 'idle';
          returning.set(c, { x: home.x, z: home.z, sit: () => {
            Object.assign(c, home); c.now = '';
            if (fit) c.c.fitRide?.(fit);
            for (const q of sticks) q.visible = true;
            c.set(c.rest); c.place();
          } });
        }
        c.set(c.rest); c.place();
      },
    });
    if (h) { holds.set(c, h); mine.push(h); }
  }
  for (const o of [...(a.field.children as Object3D[])]) {
    const k = tags.get(o);
    if (!k) continue;
    const t = r.thing(o, { ...k, kind: 'scenery', source: 'quadlife', activity, restore: 5 });
    if (t) made.push(t);
  }
  a.s.cleanup(() => { for (const h of mine) h.drop(); for (const t of made) t.remove(); });
}
export function enrolled(c: Loose, lead: string, ctx: Ctx) {
  const C = ctx.services?.characters, noted = looks.get(c), was = c.c.appearance ?? noted ?? {}, look = genderLook(was, { role: noted?.role || was.role || 'quad visitor', gender: bodyGender(c.c, C, was) ?? undefined }, C);
  const name = names.get(c) ?? lead;
  return { name: name ? partName(name, look.gender) : '', look };
}
const returning = new WeakMap<object, { x: number; z: number; sit: () => void }>();
export function regroup(a: Loose, dt: number) {
  for (const c of a.cast as Loose[]) {
    const to = returning.get(c);
    if (!to || held(c) || !c.go(to.x, to.z, 2, dt)) continue;
    returning.delete(c); to.sit();
  }
}
export const settling = (a: Loose) => !!a?.cast?.some((c: object) => held(c) || returning.has(c));
