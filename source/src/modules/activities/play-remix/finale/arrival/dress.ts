import * as THREE from 'three/webgpu';
import type { XZ } from '../../../../../core/data.ts';
import { yawForward } from '../../../../../core/geo.ts';
import { type Anim, firstName, personaOf } from '../../../../characters/api.ts';
import { dist, type Path } from '../../../graph.ts';
import { Kit } from '../../../packs/quadlife/mesh.ts';
import { type Who } from '../../../packs/story/cast.ts';
import { pos } from '../../../packs/story/driver.ts';
import { anim, attempt } from '../../../packs/story/hooks.ts';
import type { Person } from '../../../packs/story/person.ts';
import { guest as fairGuest } from '../../../play-world/finale/keep.ts';
import { makeProp, type PropKind } from '../../../packs/story/props.ts';
import { segDist } from '../../../packs/story/rules.ts';
import { kit as game } from '../../../plan.ts';
import { memberOf, taken } from '../../../play-real/story/member.ts';
import { lookOf, raiseFair, watchFrom, type Built as Standing, type Mark } from '../../../play-world/finale/fair.ts';
import { PARTY, type CrewId, type Fair } from '../contract.ts';
import { groupsFor, place, signFor, type Built, type Thing } from './layout.ts';
import { build } from './pieces.ts';
import { tierOf } from './shape.ts';
import { extra, keepStory, storyLook } from '../../story-cast.ts';
import { type Namer } from '../../persona.ts';

const BUILT = new Set<string>(['tent', 'counter', 'flag', 'sign', 'easel', 'stage', 'speaker', 'lamp', 'rope', 'rug', 'beanbag', 'lights', 'floor', 'cooler', 'balloons', 'plinth']);
export const NAMES = ['Ivy', 'Gus', 'Maya', 'Jonah', 'Lucia', 'Rory', 'Hana', 'Rafael', 'Esme', 'Caleb', 'Zara', 'Owen', 'Talia', 'Milo'];
export const guestNamer: Namer = (g, s, used) => firstName(g, s, NAMES.filter((n) => !used.has(n)));
const GUESTS = NAMES.map((name, k) => personaOf({ role: 'fairgoer', seed: 7300 + k * 131, name }));
export const guestAt = (n: number, seed: number): Who => {
  const who = GUESTS[n % GUESTS.length];
  return extra(who.name, seed, 'fairgoer', who.gender);
};
const WELCOME: Record<CrewId, string[]> = { arlo: ['The sale’s this way!', 'Bargains ahead!'], bea: ['The stars are here!', 'Break a leg!'], sal: ['Lounge is that way!', 'Almost horizontal!'] };

export interface Visitor { p: Person; pose: Anim; say?: string; greeted: boolean }
export interface Dressed { guests: Visitor[]; greeters: Visitor[]; groups: string[]; sign?: XZ;   arrived?(): void }
const dressed = new WeakMap<Fair, Dressed>();
export const dressedFor = (f: Fair) => dressed.get(f);

export const idle = (f: Fair, v: Visitor) => f.st.get(v.p.who) === v.p && v.p.visible && v.p.mode === 'stand' && !attempt(() => taken(f.st.ctx, memberOf(v.p)?.person));

export function dress(f: Fair) {
  const st = f.st, S = f.A.sites, sv = st.ctx.services, tier = tierOf(f.score);
  const out: Dressed = { guests: [], greeters: [], groups: [] };
  dressed.set(f, out);
  const look = lookOf(f.host, tier, groupsFor(f).map((g) => g.id), f.past.fund === PARTY);
  raiseFair(st, f, look, (set) => lay(f, set.root), (b, people, set) => {
    b.marks.forEach((m, i) => {
      const w = storyLook(m.who, sv.characters, 'fairgoer');
      m.who = w;
      let p = people[i];
      if (p && !keepStory(p, w, sv.characters)) { p.remove(); p = people[i] = fairGuest(set, st, `g${i}`, w, m.at, m.pose, m.face, 'stay'); }
      if (m.pose === 'sit_ground') p.watch = false;
      (m.greeter ? out.greeters : out.guests).push({ p, pose: m.pose, say: m.say, greeted: false });
    });
    out.groups = b.groups; out.sign = b.sign;
    out.arrived = () => watchFrom(set, b, f.lawn);
    st.s.data.fair = { host: f.host, tier, groups: out.groups, guests: out.guests.length, greeters: out.greeters.length, sign: !!out.sign };
  });
}

function lay(f: Fair, root: THREE.Group): Standing {
  const st = f.st, S = f.A.sites, sv = st.ctx.services, tier = tierOf(f.score);
  const k = new Kit(st.ctx.config?.quality ?? 'low');
  k.root.name = 'finale-fair';
  root.add(k.root);
  const out: Standing = { marks: [], groups: [], drop: () => k.dispose() };

  const way: Path | undefined = attempt(() => st.walkRoute(f.gate.curb, f.lawn));
  const path: XZ[] = way ? Array.from({ length: Math.ceil(way.length / 3) + 1 }, (_, i) => way.sample(Math.min(way.length, i * 3)).at) : [f.gate.curb, f.lawn];
  const offPath = (p: XZ) => path.reduce((m, q, i) => (i ? Math.min(m, segDist(p, path[i - 1], q)) : m), Infinity);
  const y0 = st.set.crowd.height(f.back);
  const things = [
    ...(attempt(() => sv.nature?.treesNear(f.back[0], f.back[1], 45)) ?? []).map((t) => ({ at: [t.x, t.z] as XZ, r: (t.trunk || 0.3) + 0.3 })),
    ...(attempt(() => sv.world?.propsNear?.(f.back[0], f.back[1], 40)) ?? []).filter((q) => !/crossing|manhole|power_line/.test(q.kind)).map((q) => ({ at: [q.x, q.z] as XZ, r: (q.radius ?? 0.3) + 0.2 })),
    ...(attempt(() => sv.vehicles?.near(f.back[0], f.back[1], 40)) ?? []).map((v) => ({ at: pos(v), r: (v.size?.z ?? 4) / 2 })),
    ...f.fans.flatMap((w) => { const p = st.get(w); return p ? [{ at: p.at, r: 0.6 }] : []; }),
  ];
  const open = (p: XZ, r: number) => {
    if (S.blocked(p, Math.min(r, 1.2)) || S.onRoadway(p) || Math.abs(st.set.crowd.height(p) - y0) > 1.5) return false;
    if (r > 1 && [0, 1, 2, 3].some((i) => S.blocked([p[0] + Math.cos(i * 1.57) * r * 0.8, p[1] + Math.sin(i * 1.57) * r * 0.8], 0.3))) return false;
    return !things.some((t) => dist(t.at, p) < t.r + r * 0.85);
  };
  const free = (p: XZ, r: number) => open(p, r) && offPath(p) > r + 2 && f.A.open(f.lawn, p);

  const holder = (at: XZ, yaw: number) => k.group(k.root, at[0], st.set.crowd.height(at), at[1], yaw);
  const put = (t: Thing, of: CrewId, at: XZ, yaw: number) => {
    const make = (what: string): THREE.Object3D => (BUILT.has(what) ? build(k, what as Built, of, t) : makeProp(what as PropKind));
    let o: THREE.Object3D;
    if (t.what.startsWith('prop_')) {
      const id = t.what, spare = t.or ?? 'boxes';
      if (st.ctx.assets?.get?.(id)) {
        o = new THREE.Group();
        const box = o, fall = () => { box.add(make(spare)); };
        st.ctx.assets.model(id, 1).then((m) => { if (m) box.add(m); else fall(); }, fall);
      } else o = make(spare);
    } else o = make(t.what);
    o.position.y = t.what === 'sign' ? 0 : t.up ?? 0;
    o.scale.setScalar(t.size ?? 1);
    holder(at, yaw + (t.turn ?? 0)).add(o);
  };

  const arch = f.past.fund === PARTY, sw = 6.4;
  for (const [a, r] of [[-3.2, 0], [-2.8, 0], [-4, 1.5], [-4, -1.5], [-3, 3], [-3, -3]]) {
    const feet = [-1, 1].map((s) => f.at(a, r + s * (sw / 2)));
    if (!feet.every((q) => open(q, 0.3)) || !open(f.at(a, r), 0.3)) continue;
    out.sign = f.at(a, r);
    put({ what: 'sign', x: 0, z: 0, w: sw, up: arch ? 5.6 : 3.9, ...signFor(f) }, f.host, out.sign, f.facing);
    for (const q of feet) things.push({ at: q, r: 0.4 });
    const wing: Record<CrewId, Thing[]> = {
      arlo: [{ what: 'boxes', x: 0, z: 0, size: 1.6 }, { what: 'balloons', x: 0.9, z: 0, w: 2.6, size: 1.4 }],
      bea: [{ what: 'speaker', x: 0, z: 0, size: 1.3 }, { what: 'balloons', x: 0.9, z: 0, w: 2.8, size: 1.4 }],
      sal: [{ what: 'beanbag', x: 0, z: 0, size: 1.5 }, { what: 'balloons', x: 0.9, z: 0, w: 2.4, size: 1.4 }],
    };
    for (const s of [-1, 1]) {
      const c = f.at(a, r + s * (sw / 2 + 1.3));
      if (!open(c, 0.9)) continue;
      for (const t of wing[f.host]) put({ ...t, x: t.what === 'beanbag' ? s : t.x }, f.host, f.at(a, r + s * (sw / 2 + 1.3 + t.x)), f.facing);
      things.push({ at: c, r: 1.2 });
    }
    break;
  }

  let n = 0;
  const guest = (at: XZ, face: XZ, pose: Anim, say?: string, greeter = false): Mark => {
    const who: Who = storyLook(guestAt(n, 7300 + n * 131 + (f.ledger.seed % 50)), st.ctx.services.characters, 'fairgoer'); n++;
    return { who, at, face, pose, say, greeter };
  };

  for (const { g, at, face } of place(groupsFor(f), { at: f.at, free })) {
    const yaw = game.yawTo(at, face), [fx, fz] = yawForward(yaw);
    const spot = (x: number, z: number): XZ => [at[0] + fx * z - fz * x, at[1] + fz * z + fx * x];
    for (const t of g.things) put(t, g.of, spot(t.x, t.z), yaw);
    for (const q of g.guests) {
      const s = spot(q.x, q.z);
      if (S.blocked(s, 0.3)) continue;
      out.marks.push(guest(s, q.inward ? at : spot(q.x, q.z + 6), q.plain ? anim(st.ctx, q.pose, q.plain) : q.pose, q.say));
    }
    out.groups.push(g.id);
    things.push({ at, r: g.r });
  }

  if (way && way.length > 30) {
    const count = Math.min(2, tier + 1);
    for (let i = 0; i < count; i++) {
      const s = way.length * (0.3 + (i / Math.max(1, count)) * 0.45), q = way.sample(s), side = i % 2 ? -1 : 1;
      const by = (o: number): XZ => [q.at[0] - q.dz * o * side, q.at[1] + q.dx * o * side];
      const p = [4.5, 6, -4.5, -6].map(by).find((c) => open(c, 0.6) && offPath(c) > 3.5 && dist(c, f.lawn) > 14);
      if (!p) continue;
      out.marks.push(guest(p, q.at, 'wave', WELCOME[f.host][i % 2], true));
      const post: XZ = [p[0] + q.dx * 1.4, p[1] + q.dz * 1.4];
      if (open(post, 0.4)) put({ what: 'flag', x: 0, z: 0, text: f.host === 'arlo' ? 'SALE' : f.host === 'bea' ? 'PREMIERE' : 'LOUNGE' }, f.host, post, game.yawTo(post, f.gate.curb));
    }
  }
  return out;
}
