import { Group, type Object3D } from 'three/webgpu';
import { GROUP, RAPIER, groups, type Physics, type V3 } from '../../../../core/physics.ts';
import type { Prop, PropPhysService, PropProfile, PropQuery } from '../../../propphys/api.ts';
import type { Breakable, Breakables, Strike } from '../../../world/api.ts';

export const SOURCE = 'real';

export interface Offer {
  id: string; kind: string;
  x: number; y: number; z: number; yaw: number;
  size: V3;
  profile: PropProfile;
  collider?: RAPIER.Collider | null;
  take(): boolean;
  back(): void;
}

export interface Lent { prop: Prop; withdraw(): void }

interface Placed {
  id: string; kind: string; x: number; y: number; z: number; yaw: number; size: V3;
  collider: RAPIER.Collider;
  take(): { view: Object3D; restore(): void } | null;
}

type Service = PropPhysService & {
  add?(source: string, p: Placed): (() => void) | null;
  set?: Breakables | null;
  thing?(world: Breakable, key: string, q: PropQuery, x: number, y: number, z: number, yaw: number, size: V3, mid: V3, profile: PropProfile): Prop;
};

interface Piece { id: string; kind: string; material: string; mass: number; post: boolean; x: number; y: number; z: number; yaw: number; cols: never[]; down: boolean; body: RAPIER.RigidBody | null; offer: Offer; view: Object3D }

const shims = new WeakMap<Breakables, WeakMap<object, Piece>>();

function shim(set: Breakables, ph: Physics) {
  let mine = shims.get(set);
  if (mine) return mine;
  const all = (mine = new WeakMap<object, Piece>());
  shims.set(set, all);
  const knock = set.knock.bind(set), restore = set.restore.bind(set), viewOf = set.viewOf?.bind(set);
  set.knock = (b: Breakable, s: Strike) => {
    const p = all.get(b);
    if (!p) return knock(b, s);
    if (p.down || !p.offer.take()) return false;
    const { x, y, z } = p.offer.size, rot = { x: 0, y: Math.sin(p.yaw / 2), z: 0, w: Math.cos(p.yaw / 2) };
    p.body = ph.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(p.x, p.y + 0.05, p.z).setRotation(rot).setCcdEnabled(true));
    const h = Math.max(0.3, y);
    ph.tag(ph.world.createCollider(RAPIER.ColliderDesc.cuboid(x / 2, h / 2, z / 2).setTranslation(0, h / 2, 0).setMass(p.mass).setCollisionGroups(groups(GROUP.prop, GROUP.ground | GROUP.static)), p.body), { kind: 'debris', id: p.id, ref: p });
    p.down = true;
    if (p.offer.collider?.isValid()) p.offer.collider.setEnabled(false);
    p.view.position.set(p.x, p.y + 0.05, p.z); p.view.quaternion.copy(rot);
    return true;
  };
  set.restore = (b: Breakable) => {
    const p = all.get(b);
    if (!p) return restore(b);
    if (!p.down) return;
    if (p.body?.isValid()) ph.removeBody(p.body);
    p.down = false; p.body = null;
    if (p.offer.collider?.isValid()) p.offer.collider.setEnabled(true);
    p.offer.back();
  };
  set.viewOf = (b: Breakable) => all.get(b)?.view ?? viewOf?.(b) ?? null;
  return all;
}

export function lends(sys: PropPhysService | undefined): sys is PropPhysService {
  const s = sys as Service | undefined;
  return !!s?.active && (typeof s.add === 'function' || (typeof s.thing === 'function' && !!s.set));
}

export function lend(sys: PropPhysService, ph: Physics, o: Offer): Lent | null {
  const s = sys as Service, { id, kind, x, y, z, yaw, profile } = o, size = { x: o.size.x, y: o.size.y, z: o.size.z };
  const view = new Group();
  view.position.set(x, y, z); view.rotation.y = yaw;

  if (typeof s.add !== 'function') {
    if (!s.set || !s.thing) return null;
    const p: Piece = { id, kind, material: profile.material, mass: profile.mass, post: false, x, y, z, yaw, cols: [], down: false, body: null, offer: o, view };
    shim(s.set, ph).set(p, p);
    const prop = s.thing(p as unknown as Breakable, `${SOURCE}:${id}`, { source: SOURCE, id, kind, size: { ...size } }, x, y, z, yaw, size, { x: 0, y: size.y / 2, z: 0 }, profile);
    return { prop, withdraw: () => { if (prop.down) sys.restore(prop); } };
  }

  const own = o.collider?.isValid() ? o.collider : null;
  const collider = own ?? ph.world.createCollider(RAPIER.ColliderDesc.cuboid(size.x / 2, size.y / 2, size.z / 2)
    .setTranslation(x, y + size.y / 2, z).setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) })
    .setCollisionGroups(0).setEnabled(false));
  const free = () => { if (!own) ph.remove(collider); };

  const asked = Object.hasOwn(s, 'profile'), was = s.profile;
  s.profile = (q) => (q.source === SOURCE && q.id === id ? profile : was.call(s, q));
  let off: (() => void) | null = null;
  try {
    off = s.add(SOURCE, { id, kind, x, y, z, yaw, size, collider, take: () => (o.take() ? { view, restore: () => o.back() } : null) });
  } finally {
    if (asked) s.profile = was; else delete (s as Partial<Service>).profile;
  }
  if (!off) { free(); return null; }
  const prop = s.near(x, z, 0.05).find((p) => p.source === SOURCE && p.id === id);
  if (!prop) { off(); free(); return null; }
  if (prop.profile !== profile) (prop as { profile: PropProfile }).profile = profile;
  let gone = false;
  return { prop, withdraw: () => { if (gone) return; gone = true; off!(); free(); } };
}
