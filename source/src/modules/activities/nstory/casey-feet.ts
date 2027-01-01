import type { XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import type { Path } from '../graph.ts';
import { notCompanion } from '../companions/roster.ts';
import type { Escort } from '../packs/story/escort.ts';
import type { Crowd, Person } from '../packs/story/person.ts';
import { over } from '../peaceful-missions/over.ts';
import { memberOf } from '../play-real/story/member.ts';
import { stepApart, steerPlayer } from './casey-apart.ts';
import { JOG, caseyCap } from './casey-pace.ts';
import { Round } from './casey-round.ts';

type Fn = (...a: any[]) => any;
interface Inner { path: Path | null; s: number; escort: Escort | null; actor: object | null; lagT: number; cap: number; capT: number; top: number; w: Crowd; sync(): void; draw(dt: number): void; finished(): void }
interface Guard { may: () => boolean; cap: number; hurry: () => boolean; round: Round; apart(a: object, from: XZ, dt: number): void; on(): void; off(): void }

const guards = new WeakMap<Person, Guard>();
const actors = new WeakSet<object>();
const has = (o: object, k: string) => typeof (o as Record<string, unknown>)[k] === 'function';

function guardActor(a: object, g: Guard) {
  if (actors.has(a)) return;
  actors.add(a);
  over<Fn>(a, 'follow', (f) => (to, o) => { if (g.may()) f()?.call(a, () => g.round.mark(to()), { ...o, speed: Math.min(o?.speed ?? g.cap, g.cap), catchUp: false, ride: false }); });
  if (has(a, 'teleport')) over<Fn>(a, 'teleport', () => () => {});
  if (has(a, 'rejoin')) over<Fn>(a, 'rejoin', () => () => false);
  if (has(a, 'land')) over<Fn>(a, 'land', () => () => {});
  if (has(a, 'shutIn')) over<Fn>(a, 'shutIn', () => () => {});
  if (has(a, 'setPath')) over<Fn>(a, 'setPath', (f) => (r) => {
    if (r?.slip?.hop !== undefined) r.slip = undefined;
    f()?.call(a, g.round.route(a as never, r));
  });
  if (has(a, 'tick')) over<Fn>(a, 'tick', (f) => (dt) => {
    const q = (a as { position: { x: number; z: number } }).position, from: XZ = [q.x, q.z];
    f()?.call(a, dt);
    g.apart(a, from, dt);
    g.round.walked(a as never, from, dt);
  });
}

export function keepOnFoot(c: Person, may: () => boolean, hurry: () => boolean = () => false) {
  notCompanion(c, c.walker);
  const old = guards.get(c);
  if (old) { old.may = may; old.hurry = hurry; old.on(); tendFeet(c); return; }
  const p = c as unknown as Inner, g: Guard = { may, hurry, cap: JOG, round: new Round(c), apart: () => {}, on: () => {}, off: () => {} };
  guards.set(c, g);
  const indoors = () => !!p.w.ctx.services.interiors?.inside;
  const open = (q: XZ) => g.round.free(q) && (indoors() || !p.w.sites?.blocked?.(q, 0.2));
  g.apart = (a, from, dt) => {
    const w = a as { position: { x: number; y: number; z: number }; ped?: unknown; ride?: unknown; loan?: unknown; passage?: unknown; hurtKind?: unknown; hidden?: boolean; inside?: string | null; clear?(ax: number, az: number, bx: number, bz: number): boolean };
    if (w.ride || w.loan || w.passage || w.hurtKind || w.hidden || c.walker !== a) return;
    const to: XZ = [w.position.x, w.position.z];
    const stuck = !w.inside && w.clear?.(to[0], to[1], to[0], to[1]) === false;
    const q = stepApart(p.w.ctx, from, to, w.position.y, dt, a, (o) => g.round.free(o) && (stuck || (w.clear?.(to[0], to[1], o[0], o[1]) ?? open(o))), memberOf(c)?.person);
    w.position.x = q[0]; w.position.z = q[1];
  };
  g.on = () => { g.off(); g.off = steerPlayer(p.w.ctx, { at: () => c.at, y: () => c.y, v: () => { const [fx, fz] = yawForward(c.yaw); return [fx * c.speed, fz * c.speed]; }, live: () => !c.retired && !c.seat && !(c.walker as { hidden?: boolean } | null)?.hidden }); };
  g.on();
  const capNow = (e: Escort | null) => {
    const v = p.w.ctx.services.player.velocity, pace = Math.max(e?.pace ?? 0, Math.hypot(v.x, v.z));
    return g.hurry() ? Math.min(14, Math.max(9.5, p.top, pace * 1.3 + 1)) : caseyCap(pace);
  };
  over<Fn>(c, 'place', () => () => {});
  over<Fn>(c, 'keepUp', () => (dt: number, me: XZ) => {
    const e = p.escort;
    if (!e) return;
    if (!g.may()) { c.stand('idle', me); return; }
    g.round.escort(e, dt, me);
    p.lagT = 0;
    const cap = (g.cap = capNow(e));
    if (!p.actor) return;
    p.capT -= dt;
    const o = (p.actor as { order?: { kind: string; top?: number } }).order;
    if (o?.kind === 'follow') { o.top = p.cap = cap; return; }
    if (Math.abs(cap - p.cap) > 0.3 || (p.capT <= 0 && cap !== p.cap)) { p.cap = cap; p.capT = 1; (c as unknown as { orderEscort(): void }).orderEscort(); }
  });
  over<Fn>(c, 'move', (f) => (to, want, dt) => f()?.call(c, g.round.steer(to), c.escort && c.mode === 'follow' ? Math.min(g.round.next ? Math.max(want, 2.5) : want, g.cap) : want, dt));
  over<Fn>(c, 'accompany', (f) => (e) => { tendFeet(c); g.cap = p.cap = capNow(e); if (g.may()) f()?.call(c, e); });
  over<Fn>(c, 'follow', (f) => (goal, gap) => { tendFeet(c); g.cap = p.cap = capNow(c.escort); if (g.may()) f()?.call(c, goal, gap); });
  over<Fn>(c, 'orderEscort', (f) => () => { tendFeet(c); if (g.may()) f()?.call(c); });
  over<Fn>(c, 'walk', (f) => (to, pace, arrive, exact) => {
    const end = to instanceof Array ? g.round.spot(to as XZ) : to;
    f()?.call(c, end, pace, arrive, exact);
    if (!c.walker && p.path) p.path = g.round.walk(p.path);
  });
  over<Fn>(c, 'drop', (f) => () => {
    const had = !!c.walker;
    f()?.call(c);
    if (had && !c.walker && p.path) { p.path = g.round.walk(p.path); p.s = 0; }
  });
  over<Fn>(c, 'update', (f) => (dt, me) => {
    g.round.before(dt);
    const from: XZ = [c.at[0], c.at[1]], body = !c.walker;
    f()?.call(c, dt, me);
    if (body) g.round.moved(from, dt);
    else if (c.walker) {
      const a = c.walker, was: XZ = [a.position.x, a.position.z];
      g.apart(a, was, dt);
      if (a.position.x !== was[0] || a.position.z !== was[1]) { c.at[0] = a.position.x; c.at[1] = a.position.z; p.sync(); }
    }
    if (!c.walker && !c.seat && !c.retired && (!(memberOf(c) as unknown as { held?: boolean } | undefined)?.held)) {
      const to: XZ = [c.at[0], c.at[1]], q = stepApart(p.w.ctx, from, to, c.y, dt, null, open, memberOf(c)?.person);
      if (q !== to) {
        c.at[0] = q[0]; c.at[1] = q[1];
        if (p.path && c.mode === 'walk' && !g.round.shift(q)) p.finished();
        p.sync(); p.draw(0);
      }
    }
  });
  over<Fn>(c, 'remove', (f) => () => { g.off(); f()?.call(c); });
  g.round.refresh();
  tendFeet(c);
}

export const clearFor = (c: Person, p: XZ) => guards.get(c)?.round.free(p) ?? true;
export const openFor = (c: Person, a: XZ, b: XZ) => guards.get(c)?.round.open(a, b) ?? true;

export function tendFeet(c: Person) {
  const g = guards.get(c), a = c.walker;
  if (!g || !a) return;
  guardActor(a, g);
  if (!g.may() && c.mode === 'follow') c.stand('idle');
}
