import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../../../core/data.ts';
import type { Anim, Appearance } from '../../../../characters/api.ts';
import type { Vehicle } from '../../../../vehicles/api.ts';
import { dist, Path } from '../../../graph.ts';
import { at, local, type Stop } from '../../../packs/jobs/roads.ts';
import { clamp, ease, mix } from '../../../packs/jobs/rules.ts';
import type { Figure } from '../../../packs/jobs/shift.ts';
import type { ThingOpts } from '../../../play-real/api.ts';
import { roster } from '../../../play-real/jobs/enrol.ts';
import { kit } from '../../../plan.ts';
import type { Sites } from '../../../sites.ts';
import type { PilotHint } from '../../job.ts';
import { MARSHAL, type Cast, type Drive, type Host, type OnRoute, type Place, type PlaceKind, type PlanCtx, type Rail, type Result, type Spot } from '../api.ts';
import { debug } from '../debug.ts';
import { sideStreet } from '../route.ts';
import { jostle, type Knock } from '../temper.ts';
import { castGender, castLook, castNameFor, castNameGender, groupRole, keepLook, recurringLook } from '../../persona.ts';

export interface Fit { fits: readonly PlaceKind[] }

export function choose<V extends string>(p: Pick<PlanCtx, 'variant' | 'used' | 'rng'>, table: Record<V, Fit>, where: PlaceKind): V {
  const all = Object.keys(table) as V[];
  if (p.variant && all.includes(p.variant as V)) return p.variant as V;
  const fresh = all.filter((v) => !p.used.includes(v)), pool = fresh.length ? fresh : all;
  const fit = pool.filter((v) => table[v].fits.includes(where)), from = fit.length ? fit : pool;
  return from[Math.floor(p.rng() * from.length) % from.length];
}

export function order<V extends string>(p: Pick<PlanCtx, 'variant' | 'used' | 'rng'>, all: V[]): V[] {
  if (p.variant && all.includes(p.variant as V)) return [p.variant as V];
  return all.map((v) => ({ v, k: p.rng() + (p.used.includes(v) ? 2 : 0) })).sort((a, b) => a.k - b.k).map((q) => q.v);
}

export const timely = (age: number, par: number, hard: number, low = 0.6) => mix(1, low, clamp((age - par * mix(1.15, 0.9, hard)) / par));

export function stretch(p: PlanCtx, span: number, back: number): OnRoute | null {
  const q = p.straight(span) ?? p.straight(Math.min(span, 24));
  if (q) return p.on(q.s + Math.min(back, span / 2));
  if (!p.variant) return null;
  return p.on((p.from + p.to) / 2);
}
export const spotAt = <D>(p: PlanCtx, q: OnRoute, variant: string, seconds: number, data: D): Spot<D> =>
  ({ s: q.s, at: q.at, place: p.place(q.at), variant, seconds: Math.round(seconds), data });

export function sideOf(on: OnRoute, q: XZ) { return (q[0] - on.at[0]) * Math.cos(on.yaw) - (q[1] - on.at[1]) * Math.sin(on.yaw) >= 0 ? 1 : -1; }

export function pavement(sites: Sites, path: Path, s: number, side: number, extra = 1.8): XZ | null {
  for (const du of [0, 2, -2, 4, -4, 7, -7]) {
    const q = path.sample(clamp(s + du, 0, path.length)), yaw = Math.atan2(-q.dx, -q.dz);
    for (const e of [extra, extra + 1.2, extra + 2.6]) {
      const c = local(q.at, yaw, 0, side * (q.width / 2 + e));
      if (!sites.blocked(c, 0.5) && !sites.onRoadway(c) && !sites.fenced(q.at, c)) return c;
    }
  }
  return null;
}
export function sides(sites: Sites, path: Path, s: number, prefer: number): { side: number; at: XZ } | null {
  for (const side of [prefer, -prefer]) { const c = pavement(sites, path, s, side); if (c) return { side, at: c }; }
  return null;
}
export function byStop(sites: Sites, st: Stop, along = 0, out = 1.2): XZ {
  const side = sideOf({ s: 0, at: st.center, yaw: st.yaw, width: st.width }, st.curb);
  for (const e of [out, out + 1, 0.3, out + 2.5]) {
    const c = local(st.curb, st.yaw, along, side * e);
    if (!sites.blocked(c, 0.4) && !sites.onRoadway(c)) return c;
  }
  return st.curb;
}


export function friendly(h: Host, name?: string, hit?: (q: Knock) => void, more: Partial<Cast> = {}, speaker = name): Cast {
  return {
    role: 'extra', name,
    judge(o) {
      if (o.cause === 'punch') return false;
      if (o.byPlayer && o.cause === 'vehicle') { const q = jostle(h, o, 0.04, speaker); if (q) hit?.(q); }
      return true;
    },
    ...more,
  };
}
export const look = (h: Host, shirt: string, outfit: Appearance['outfit'] = 'casual', name?: string, role = 'helper', group?: string | null) => {
  const plain = kit.student(h.rng, { outfit, shirt, backpack: false });
  const out = castLook(plain, { role, name, group, gender: castNameGender(name) ? castGender({ role: groupRole(role, group), name, seed: name }) : undefined });
  if (!name || !castNameGender(name)) return out;
  const fixed = castNameFor(out.gender, name, name);
  return recurringLook(h.sh?.S?.characters, { name: fixed, id: `parade:${fixed}`, gender: out.gender, shirt, backpack: false, outfit: outfit === 'player' ? undefined : outfit }, out, out.role);
};

export function recastTale<T extends { who: string; call(p: Place): string }>(t: T, role: string, group?: string | null): T {
  const who = castNameFor(castGender({ role: groupRole(role, group), name: t.who, seed: t.who }), t.who, t.who);
  return who === t.who ? t : { ...t, who, call: (p: Place) => t.call(p).replace(t.who, who) };
}

export function stand(h: Host, p: XZ, face: XZ, l: Appearance, anim: Anim, cast: Cast): Figure | null {
  const who = keepLook(l, { role: 'helper', name: cast.name });
  const f = h.person(p, kit.yawTo(p, face), who, 'idle', cast.name ? { ...cast, name: castNameFor(who.gender, who.seed ?? 0, cast.name) } : cast);
  if (f) { f.play(anim, 'idle'); f.then = f.anim; }
  return f;
}
export const present = (h: Host, f: Figure | null | undefined): f is Figure => !!f && h.sh.stage.figs.has(f);

export function send(h: Host, f: Figure | null, to: () => XZ, speed: number, done: () => void, then: Anim = 'idle', slack = 4) {
  let over = false;
  const once = () => { if (!over) { over = true; done(); } };
  if (!present(h, f)) { h.later(0.3, once); return; }
  const t = dist(f.p, to()) / speed;
  f.walk(to, speed, once, then);
  h.later(t + slack, () => { if (!over && h.lost(f)) once(); });
  h.later(t + slack + 6, once);
}

export function board(h: Host, f: Figure | null, v: Vehicle, done: () => void, speed = 4.4) {
  let over = false;
  const once = () => { if (!over) { over = true; done(); } };
  if (!present(h, f)) { h.later(0.4, once); return; }
  const door = () => {
    const c = at(v.position), side = sideOf({ s: 0, at: c, yaw: v.yaw, width: 0 }, f.p);
    return local(c, v.yaw, v.size.z * 0.15, side * (v.size.x / 2 + 0.5));
  };
  const goal = door(), t = dist(f.p, goal) / speed;
  const climb = () => {
    if (over) return;
    if (h.lost(f) || dist(f.p, at(v.position)) > 7) { once(); return; }
    f.enter(v, () => { h.sh.drop(f); v.unoccupied = false; once(); });
  };
  f.walk(() => goal, speed, climb);
  f.around(v);
  h.later(t + 5, () => { if (!over && h.lost(f)) once(); });
  h.later(t + 10, once);
}

export function clearOff(h: Host, f: Figure | null, to: XZ, speed = 3.6, then: Anim = 'wave') {
  if (!present(h, f)) return;
  f.watch(null);
  f.walk(() => to, speed, () => f.face(h.here), then);
}



export const fixed = (h: Host, id: string, p: XZ, yaw = 0, spare = 'box') => h.model(id, p, yaw, { spare, thing: { kind: 'exempt' } });
export const loose = (h: Host, id: string, p: XZ, yaw: number, what: string, more: ThingOpts = {}) =>
  h.model(id, p, yaw, { spare: 'box', thing: { kind: 'scenery', what, judge: () => true, ...more } });

export function slide(h: Host, o: THREE.Object3D, to: XZ, secs = 1.4, delay = 0, turn = 0) {
  roster(h.sh.s.ctx)?.prop(o, { kind: 'exempt' });
  const t = h.sh.S.real?.find(o);
  if (t && 'object' in t) t.remove();
  const a = o.position.clone(), b = h.sh.s.ground(to), r = o.rotation.y;
  h.sh.stage.animate(secs, (k) => {
    const u = ease(k);
    o.position.set(mix(a.x, b.x, u), mix(a.y, b.y, u) + Math.sin(u * Math.PI) * 0.15, mix(a.z, b.z, u));
    o.rotation.y = r + turn * u;
  }, undefined, delay);
}
export function scoop(h: Host, o: THREE.Object3D) {
  const a = o.position.clone(), v = h.sh.ride, s0 = o.scale.x;
  h.sh.stage.animate(0.4, (k) => {
    const u = ease(k);
    o.position.set(mix(a.x, v.position.x, u), mix(a.y, v.position.y + 1.2, u) + Math.sin(u * Math.PI) * 0.8, mix(a.z, v.position.z, u));
    o.scale.setScalar(Math.max(0.01, s0 * (1 - u * u)));
  }, () => o.removeFromParent());
}

export function driveOff(h: Host, r: Rail, s: number, cruise = 13) {
  r.v.indicator = null; r.v.unoccupied = false;
  const here = r.at, off = sideStreet(h.sh.s.sites, h.path, s + 70, 160, h.rng);
  const j = off && h.path.project(off.points[0].at).s;
  if (off && j !== null && j > s + 8) r.follow(new Path([{ at: here, width: 8 }, ...kit.trim(h.path, s + 4, j).points, ...off.points.slice(1)]));
  else r.side = 2.4;
  r.cruise = cruise;
}


export function announce(h: Host, title: string, place: Place, line: string) {
  h.sh.alarm(title, place.name, 'notify');
  h.sh.say(MARSHAL, line);
}
export const within = (h: Host, p: XZ, r: number) => dist(h.here, p) < r;
export const other = () => debug.hasty;

export function hasty(h: Host, r: Result, secs = 20): Result {
  const merry = h.spirit >= 0.7;
  return { pay: 0.07, spirit: -0.05, ...r, score: merry ? 0.9 : 0.72, rush: secs, note: `+${secs} s on schedule${merry ? ' · the crowd loved it' : ''}` };
}
export const quick = (h: Host) => (h.spirit >= 0.7 ? 'quick way, crowd will cheer' : 'quick way, gains time');
export const tap = (h: Host, key = 'KeyE', on = true) => (on && Math.floor(h.age * 5) % 3 === 0 ? [key] : []);
export const go = (h: Host, p: XZ, o: Drive = {}): PilotHint => h.drive(p, { cruise: 16, keys: [], ...o });
export const stay = (h: Host, keys: string[] = []): PilotHint => ({ goal: h.here, stop: true, keys });
