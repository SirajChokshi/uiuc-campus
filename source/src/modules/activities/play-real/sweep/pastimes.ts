import type { Object3D } from 'three/webgpu';
import type { V3 } from '../../../../core/physics.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Appearance } from '../../../characters/api.ts';
import type { ActivityInfo } from '../../api.ts';
import type { Role, Thing } from '../api.ts';
import { keepLook, partName } from '../../play-uniforms/gender.ts';
import { roster, rosterOf, type Hold, type Loose } from './enrol.ts';

const holds = new WeakMap<object, Hold>();
const games = new WeakMap<object, { id: string; who: string }>();
const rounds = new WeakMap<object, Loose>();
const loose = new WeakMap<object, { o: Object3D; what: string; name: string }[]>();

export const held = (m: object) => holds.get(m)?.held === true;
export const crewName = (crew: object) => games.get(crew)?.who ?? '';
export const nameCrew = (crew: object, id: string, who: string) => { games.set(crew, { id, who }); };
export const crewGame = (crew: object): string | undefined => games.get(crew)?.id;

export const mateRole = (id: string, first: boolean): Role => (!first ? 'extra' : id === 'pastimes-disc' ? 'ally' : 'host');

export function joinCrew(ctx: Ctx, crew: Loose, m: Loose, look: Appearance, first: boolean, name?: string) {
  const r = roster(ctx);
  if (!r) return;
  const g = games.get(crew) ?? { id: '', who: '' }, activity: ActivityInfo | null = g.id ? r.activity(g.id) : null;
  const put = (at: V3, yaw: number) => { m.x = at.x; m.y = at.y; m.z = at.z; m.yaw = yaw; };
  const kept = keepLook(look, first ? 'host' : 'spectator', ctx.services?.characters, first ? name || g.who : undefined);
  const h = r.enrol(m.c, {
    source: 'pastimes', role: mateRole(g.id, first), name: first && (name || g.who) ? partName(name || g.who, kept.gender) : '', look: kept, activity,
    touchable: () => !rounds.get(crew)?.locked,
    take: () => { m.speed = 0; m.lift = 0; m.hopT = 9; m.mood = 0; },
    follow: put,
    back: (at, yaw) => { put(at, yaw); m.speed = 0; m.mood = 0; m.anim = m.rest; m.c.play(m.rest); if (rounds.has(crew) && g.id !== 'pastimes-volley') astray.add(m); },
    judge: () => decided(rounds.get(crew)),
  });
  if (h) holds.set(m, h);
}
export const leaveCrew = (m: object) => holds.get(m)?.drop();

export const decided = (st: { phase: string } | undefined) => st?.phase === 'over';

export function piece<T>(P: Loose, merged: T, x: number, y: number, z: number, what: string, name: string, draw: (parts: T, x: number, y: number, z: number) => void, key?: string) {
  if (!rosterOf(P.root)) { draw(merged, x, y, z); return; }
  const make = () => { const b = P.parts(); draw(b, 0, 0, 0); return b; };
  const o: Object3D = key ? P.stock(`loose:${key}`, make) : P.mesh(make());
  o.position.set(x, y, z);
  const l = loose.get(P), e = { o, what, name };
  if (l) l.push(e); else loose.set(P, [e]);
}

export function standLoose(P: object, field: Object3D) { for (const e of loose.get(P) ?? []) field.add(e.o); loose.delete(P); }

export function openRound(st: Loose) {
  const r = roster(st.s.ctx);
  if (!r) return;
  rounds.set(st.crew, st);
  for (const m of st.mates ?? []) astray.delete(m);
  const P = st.props, made: Thing[] = [];
  const add = (o: Object3D | null | undefined, kind: Thing['kind'], what: string, name = what) => {
    if (!o?.isObject3D || !o.visible && kind !== 'exempt') return;
    const t = r.thing(o, { kind, what, name, source: 'pastimes', activity: st.s.activity, restore: 6 });
    if (t) made.push(t);
  };
  for (const e of loose.get(P) ?? []) { st.field.add(e.o); add(e.o, 'scenery', e.what, e.name); }
  loose.delete(P);
  for (const f of [...(st.flags ?? []), st.flag]) add(f?.parent, 'scenery', 'sign', 'flag');
  add(st.board?.g, 'scenery', 'sign', 'scoreboard');
  add(st.m, 'exempt', 'ball');
  add(st.tee, 'exempt', 'tee');
  st.s.cleanup(() => { rounds.delete(st.crew); for (const t of made) t.remove(); });
}
const astray = new WeakSet<object>();
export function regroup(st: Loose, dt: number) {
  for (const m of st.mates) {
    if (!astray.has(m) || held(m)) continue;
    m.face(m.home, dt, 12);
    if (m.go(m.home, 2.2, dt, st.s.ctx) < 0.05) { m.speed = 0; astray.delete(m); }
  }
}
export const settling = (crew: { mates: readonly object[] }) => crew.mates.some(held);
