import { Object3D } from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import type { Appearance } from '../../../characters/api.ts';
import type { Person, Trip } from '../../packs/roadtrips/trip.ts';
import type { Role, Thing } from '../api.ts';
import type { Ctx } from '../../../../core/types.ts';
import { enrolled, enrol, goHome, letGo, roster, safe } from './enrol.ts';

interface Walk { to: XZ; then?: () => void; speed: number }
const walks = new WeakMap<Person, Walk>(), ctxs = new WeakMap<Person, Ctx>();
const ROLES: Record<string, Role> = { precision_parking: 'host', driving_school: 'host', scenic_tour: 'client' };

export function tripPerson(t: Trip, f: Person, look: Appearance) {
  if (!roster(t.s.ctx)) return;
  const kind: string = t.s.activity?.kind ?? '', first = t.people[0] === f;
  const who = first ? (t.talk as unknown as { who?: string }).who : undefined;
  const home = f.p, scenic = kind === 'scenic_tour' && first;
  ctxs.set(f, t.s.ctx);
  enrol(t.s.ctx, f.a, {
    role: first ? ROLES[kind] ?? 'client' : 'extra', name: who, look, activity: t.s.activity ?? null,
    touchable: () => !f.gone && !f.seated && f.boarding < 0 && !(scenic && t.s.live && (t as unknown as { phase?: string }).phase === 'board'),
    resume: () => {
      if (f.gone || f.seated || f.boarding >= 0) return;
      const w = walks.get(f);
      if (w) { if (f.a.state !== 'walk') f.walk(w.to, w.then, w.speed); }
      else if (first && t.s.live) goHome(f.a, home);
    },
  });
}

export function tripWalk(f: Person, to: XZ, then: (() => void) | undefined, speed: number) {
  if (!enrolled(f.a)) return then;
  const w: Walk = { to, then, speed };
  walks.set(f, w);
  return () => { if (walks.get(f) === w) walks.delete(f); then?.(); };
}
export function tripBoard(f: Person) { walks.delete(f); letGo(ctxs.get(f), f.a); }

interface Cone { p: XZ; v: XZ; fall: number; yaw: number; down: boolean }

export function tripCones(t: Trip & { dropped: number }, cones: Cone[], move: (dt: number) => void, bump: () => void) {
  const r = roster(t.s.ctx);
  if (!r || !cones.length) return;
  safe(() => {
    const live: { c: Cone; o: Object3D; t: Thing | null }[] = [];
    for (const c of cones) {
      const o = new Object3D();
      o.name = 'roadtrips-cone';
      o.position.set(c.p[0], t.ground(c.p[0], c.p[1]), c.p[1]);
      t.root.add(o);
      const t0 = r.now(o, {
        kind: 'gear', what: 'cone', name: 'Cone', size: { x: 0.42, y: 0.7, z: 0.42 }, activity: t.s.activity ?? null,
        judge: (e) => {
          if (c.down) return true;
          const mine = e.byPlayer && t.driving;
          const from = mine ? t.car.position : e.vehicle?.position ?? (e.byPlayer ? t.S.player.position : e.at);
          const dx = c.p[0] - from.x, dz = c.p[1] - from.z, l = Math.hypot(dx, dz) || 1;
          const push = 1.5 + Math.abs(mine ? t.car.speed : e.speed ?? e.force * 3) * 0.8;
          c.down = true; c.v = [(dx / l) * push, (dz / l) * push]; c.yaw = Math.atan2(-c.v[0], -c.v[1]);
          if (mine) { t.dropped++; t.fx('dust', c.p, 0.2, 6, 0.4); bump(); }
          else t.sound('impact_plastic', 0.7, o.position);
          return true;
        },
      });
      live.push({ c, o, t: t0 });
    }
    const off = t.s.ctx?.events?.on?.('real:offence', (e) => { if (e.thing && live.some((q) => q.t === e.thing)) e.thing.opts.judge?.(e); });
    r.during((dt) => {
      if (!t.s.live) { off?.(); return false; }
      const driving = t.driving;
      if (!driving) move(dt);
      for (const q of live) {
        const { c, o } = q;
        if (q.t) q.t.kind = driving || c.down ? 'exempt' : 'gear';
        if (c.down) { o.position.x = c.p[0]; o.position.z = c.p[1]; o.rotation.set(0, 0, 0); }
      }
      return true;
    });
  });
}
