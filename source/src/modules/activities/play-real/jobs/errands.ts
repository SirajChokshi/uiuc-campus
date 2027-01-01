import type { BufferGeometry, Object3D } from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import type { Appearance } from '../../../characters/api.ts';
import type { Actor } from '../../../pedestrians/api.ts';
import type { Person, Stage } from '../../packs/errands/stage.ts';
import type { Role } from '../api.ts';
import { enrol, held, roster, safe, xz } from './enrol.ts';

interface Order { walk?: { to: XZ; speed: number; within?: number }; follow?: [number, number]; home: XZ; yaw: number; posted: boolean }
const orders = new WeakMap<Person, Order>(), again = new WeakSet<Actor>();

export function errandPerson(st: Stage, p: Person, look: Appearance, named: boolean) {
  const r = roster(st.s.ctx);
  if (!r) return;
  const kind: string | undefined = st.s.activity?.kind, first = st.people[0] === p;
  const role: Role = first ? 'host' : named ? 'client' : 'extra';
  const a = p.actor;
  if (!a) return;
  const o: Order = { home: p.at, yaw: a.yaw, posted: kind === 'errand_drink' && !first };
  orders.set(p, o);
  enrol(st.s.ctx, a, {
    role, name: named ? p.name : undefined, look, activity: st.s.activity ?? null,
    resume: () => carryOn(p, a, o),
  });
}

function carryOn(p: Person, a: Actor, o: Order) {
  if (p.gone) { again.add(a); return; }
  const at = xz(a.position);
  if (p.hold === 'follow') { if (o.follow && a.state !== 'follow') p.follow(...o.follow); return; }
  if (p.hold === 'walk') {
    if (o.walk && a.state === 'idle') void a.walkTo(o.walk.to, { speed: o.walk.speed, within: o.walk.within });
    return;
  }
  if (a.state && a.state !== 'idle') return;
  if (o.posted && Math.hypot(at[0] - o.home[0], at[1] - o.home[1]) > 0.8) {
    const ahead: XZ = [o.home[0] - Math.sin(o.yaw) * 5, o.home[1] - Math.cos(o.yaw) * 5];
    p.walk(o.home, 1.6, () => p.face(ahead), 0.3);
    return;
  }
  a.play(p.rest);
}

export function errandWalk(p: Person, to: XZ, speed: number, within?: number) { const o = orders.get(p); if (o) { o.walk = { to, speed, within }; o.follow = undefined; } }
export function errandFollow(p: Person, speed: number, gap: number) { const o = orders.get(p); if (o) { o.follow = [speed, gap]; o.walk = undefined; } }
export function errandFree(p: Person) { const o = orders.get(p); if (o) o.walk = o.follow = undefined; }

export function errandHeld(p: Person) {
  const a = p.actor;
  if (!a || !held(a)) return false;
  p.live.x = a.position.x; p.live.y = a.position.y; p.live.z = a.position.z;
  return true;
}
export function errandLinger(l: { a: Actor; t: number; hold: number }) {
  if (held(l.a)) return true;
  if (again.delete(l.a)) l.hold = Math.min(l.hold, l.t + 1);
  return false;
}

const keyOf = (o: Object3D) => (o as { geometry?: BufferGeometry }).geometry?.name ?? '';

const PROPS: Record<string, [string, string]> = { mailcart: ['cart', 'Mail cart'], table: ['table', 'Party table'] };

export function errandProp(st: Stage, o: Object3D) {
  const r = roster(st.s.ctx), known = PROPS[keyOf(o)];
  if (r && known) safe(() => r.prop(o, { kind: 'scenery', what: known[0], name: known[1], activity: st.s.activity ?? null }, 0.5));
}
