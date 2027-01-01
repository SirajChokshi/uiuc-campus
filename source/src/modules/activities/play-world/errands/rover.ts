import type { Object3D } from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import { wrapAngle, yawFromDir } from '../../../../core/geo.ts';
import { dist, type Path } from '../../graph.ts';
import { Circuit } from '../../packs/errands/places.ts';
import type { Props } from '../../packs/errands/props.ts';
import { kit, type Plan } from '../../plan.ts';
import { kindOf, spotKey, xz, type Member, type Scene } from './scene.ts';
import { addVenue, errandGender, errandLook, errandModels, inWorld, type Bound, type Survey } from './venues.ts';
import { decideGender, pickModel } from '../../../characters/api.ts';

const ID = 'errands-rover', EYES = 0x7fe7ff;
type Bot = ReturnType<Props['rover']>;
interface Parked { bot: Bot; pos: XZ; yaw: number; home: XZ; homeYaw: number; wait: number; way?: Path; s: number; v: number; g: Survey }

const turn = (a: number, b: number, k: number) => a + Math.max(-k, Math.min(k, wrapAngle(b - a)));

function show(sc: Scene, b: Parked) {
  const g = sc.h.ground(b.pos);
  b.bot.g.position.set(g.x, g.y, g.z);
  b.bot.g.rotation.set(0, b.yaw, 0, 'YXZ');
}
function park(sc: Scene, b: Parked) { b.pos = b.home; b.yaw = b.homeYaw; b.way = undefined; b.v = 0; show(sc, b); }
const hidden = (sc: Scene, b: Parked) => !sc.w.seen(b.pos, 1.5) && !sc.w.seen(b.home, 1.5);

function drive(sc: Scene, b: Parked, dt: number, top: number) {
  if (!b.way) { b.way = b.g.route(b.pos, b.home, dist(b.pos, b.home) > 60); b.s = 0; }
  b.v = Math.min(top, b.v + 4 * dt, 1 + (b.way.length - b.s) * 1.5);
  b.s += b.v * dt;
  if (b.s >= b.way.length) { park(sc, b); return true; }
  const q = b.way.sample(b.s);
  b.pos = q.at; b.yaw = turn(b.yaw, yawFromDir(q.dx, q.dz), dt * 6);
  show(sc, b);
  return false;
}

function keepBot(sc: Scene, g: Survey, home: XZ, homeYaw: number) {
  return sc.keep<Parked>('bot', {
    size: 1.5, blocks: false, at: (b) => b.pos,
    build: () => { const b: Parked = { bot: sc.own(() => sc.props.rover()), pos: home, yaw: homeYaw, home, homeYaw, wait: 0, s: 0, v: 0, g }; show(sc, b); return b; },
    reuse: (b) => { if (dist(b.pos, b.home) > 1 && hidden(sc, b)) park(sc, b); },
    rest: (b, won) => {
      b.pos = xz(b.bot.g.position); b.yaw = b.bot.g.rotation.y; b.way = undefined; b.v = 0;
      b.wait = won ? 6 : 1.5; b.bot.eye.color.setHex(EYES); show(sc, b);
    },
    idle: (b, dt) => {
      if (dist(b.pos, b.home) < 0.5 || (b.wait -= dt) > 0) return;
      if (!b.way && dist(b.pos, b.home) > 40 && hidden(sc, b)) { park(sc, b); return; }
      drive(sc, b, dt, dist(b.pos, b.home) > 40 ? 5 : 3);
    },
    drop: (b) => { b.bot.g.removeFromParent(); sc.disown(); },
  });
}

export function roverVenue(c: { path: Path; at: XZ }) {
  const track = new Circuit(c.path), q = track.at(track.path.project(c.at).s + 9), yaw = yawFromDir(q.dx, q.dz);
  addVenue({
    id: ID, at: c.at, area: { at: c.at, r: 40 },
    host: { name: 'Ines', seed: 17, pose: 'kneel', hail: 'Careful! Biscuit’s about to bolt again.' },
    post: (g) => { const at = g.beside(q.at, 1.8, yaw + 1.57); return { at, yaw: kit.yawTo(at, q.at) }; },
    furnish: (sc, g) => { keepBot(sc, g, q.at, yaw); },
  });
}

export function roverLayout(plan: Plan, at: XZ, course: { id: string; path: Path }, home: XZ) {
  const pts = course.path.points.filter((_q, i, all) => i % Math.max(1, Math.floor(all.length / 24)) === 0).map((q) => q.at);
  return inWorld(plan, ID, {
    layout: `${course.id}>${spotKey(home)}`, area: { path: pts, r: 30 },
    stage(sc, g) {
      const spot = g.onWay(home);
      const gender = decideGender({ gender: errandGender({}, 'Hollis', 26), role: 'clerk', name: 'Hollis', seed: 26 });
      const look = errandLook(sc.ctx, sc, { name: 'Hollis', seed: 26, gender, role: 'clerk' }, pickModel(errandModels(sc.ctx, sc, 'grown'), gender, 26), 'grown');
      sc.person({ id: 'who:Hollis', name: 'Hollis', at: spot, yaw: kit.yawTo(spot, at), look, anim: 'hands_on_hips', named: true, slack: 6, reach: 120 });
    },
  });
}

export class Borrowed {
  private sc: Scene; private b: Parked;
  constructor(sc: Scene, b: Parked) { this.sc = sc; this.b = b; }
  get bot() { return this.b.bot; }
  get pos() { return this.b.pos; }
  get yaw() { return this.b.yaw; }
  get away() { return dist(this.b.pos, this.b.home) > 1; }
  comeBack(dt: number) {
    if (!this.away) return true;
    if (hidden(this.sc, this.b)) { park(this.sc, this.b); return true; }
    return drive(this.sc, this.b, dt, dist(this.b.pos, this.b.home) > 50 ? 10 : 6);
  }
  leave(o: Object3D) {
    const kind = kindOf(o), at = xz(o.position), i = /^book(\d)$/.exec(kind);
    if (!i) { o.removeFromParent(); return; }
    const id = `left:${(this.sc.data.left = ((this.sc.data.left ?? 0) + 1))}`, yaw = o.rotation.y, y = o.position.y;
    this.sc.keep<Object3D>(id, {
      at, size: 0.5, after: 'leave',
      build: () => { const k = this.sc.own(() => this.sc.props.book(+i[1])); k.position.set(at[0], y, at[1]); k.rotation.y = yaw; return k; },
      drop: (k) => { k.removeFromParent(); this.sc.disown(); },
    }, true);
    this.sc.set.release(id, 'leave');
    o.removeFromParent();
  }
}

export function borrow(w: Bound | undefined): Borrowed | undefined {
  const b = w?.sc.get<Parked>('bot');
  if (!w || !b) return undefined;
  if (dist(b.pos, b.home) > 1 && hidden(w.sc, b)) park(w.sc, b);
  const m = w.sc.get<Member>('host');
  if (m && dist(xz(m.a.position), m.home) > 3 && !w.sc.w.seen(xz(m.a.position), 1) && !w.sc.w.seen(m.home, 1)) m.a.teleport?.(m.home, m.yaw);
  return new Borrowed(w.sc, b);
}
