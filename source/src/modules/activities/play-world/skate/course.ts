import type { XZ } from '../../../../core/data.ts';
import { GROUP } from '../../../../core/physics.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Actor } from '../../../pedestrians/api.ts';
import { dist } from '../../graph.ts';
import type { PackHost } from '../../packs.ts';
import { hostLook, hostOf } from '../../packs/skate/hosts.ts';
import { Ground, lay, LAYOUTS, Park, type Piece } from '../../packs/skate/park.ts';
import { local, offsets, type Venue } from '../../packs/skate/venues.ts';
import { kit } from '../../plan.ts';
import type { Sites } from '../../sites.ts';
import { clearArea } from '../hooks.ts';
import { questWorld, type Area, type QuestSet, type QuestWorld, type SetOpts } from '../index.ts';

export type Kind = keyof typeof LAYOUTS;
export interface Spot { id: string; kind: Kind; venue: Venue; who?: string }
interface Floor { floor(p: XZ): number; clear(a: XZ, b: XZ, y: number): boolean }
export interface Plan { pieces: Piece[]; start: XZ; host: XZ; live: boolean }
export interface Course extends Plan { park: Park }

const SOFT = /grass|dirt|gravel|mulch|water|sand|soil/;
const DOWN = { x: 0, y: -1, z: 0 };

export const courseOpts = (s: Spot): SetOpts => ({ key: `skate:${s.id}`, layout: `${s.kind}:${Math.round(s.venue.at[0])},${Math.round(s.venue.at[1])}`, area: { at: s.venue.at, r: s.venue.len / 2 + 5 }, indoor: false });
export const strip = (v: Venue): Area => ({ path: [local(v.at, v.yaw, -v.len / 2 + v.wid / 2, 0), local(v.at, v.yaw, v.len / 2 - v.wid / 2, 0)], r: v.wid / 2 + 6 });

export function loaded(ctx: Ctx, v: Venue) {
  const W = ctx.services.world;
  return [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]].every(([u, w]) => {
    const p = local(v.at, v.yaw, (u * v.len) / 2, (w * v.wid) / 2), y = W?.groundY(p[0], p[1]) ?? ctx.geo.height(p[0], p[1]);
    return !!ctx.physics.raycast({ x: p[0], y: y + 3, z: p[1] }, DOWN, 6, GROUP.ground | GROUP.static);
  });
}

export function mapped(ctx: Ctx, sites: Sites, v: Venue): Floor {
  const W = ctx.services.world, N = ctx.services.nature, y0 = W?.groundY(v.at[0], v.at[1]) ?? ctx.geo.height(v.at[0], v.at[1]);
  const R = Math.hypot(v.len, v.wid) / 2 + 12;
  const feet = W?.footprintsNear?.(v.at[0], v.at[1], R) ?? [];
  const known = new Set(feet.map((f) => f.id));
  const posts = [...(W?.propsNear?.(v.at[0], v.at[1], R) ?? []).filter((q) => q.kind !== 'crossing' && !known.has(q.id)).map((q) => ({ x: q.x, z: q.z, r: q.radius || 0.5 })),
    ...(N?.treesNear?.(v.at[0], v.at[1], R) ?? []).map((t) => ({ x: t.x, z: t.z, r: (t.trunk || 0.3) + 0.2 }))];
  const hit = (p: XZ) => !!sites.solidAt(p[0], p[1]) || posts.some((q) => Math.hypot(q.x - p[0], q.z - p[1]) < q.r)
    || feet.some((f) => { const [u, w] = offsets([f.x, f.z], f.yaw, p[0], p[1]); return Math.abs(u) < f.d / 2 + 0.1 && Math.abs(w) < f.w / 2 + 0.1; });
  return {
    floor(p) {
      if (hit(p)) return NaN;
      const y = W?.groundY(p[0], p[1], y0) ?? y0;
      return SOFT.test(W?.surfaceAt(p[0], p[1], y) ?? '') ? NaN : y;
    },
    clear(a, b) {
      const n = Math.ceil(dist(a, b) / 0.6);
      for (let i = 0; i <= n; i++) if (hit([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n])) return false;
      return !sites.fenced(a, b);
    },
  };
}

export function plan(g: Floor, sites: Sites, s: Spot, live: boolean): Plan {
  const v = s.venue, back = -v.len / 2 + 2;
  const slots: XZ[] = [[0, 0], [0, 0.4], [0, -0.4], [0.3, 0], [0.3, 0.5], [0.3, -0.5], [0.6, 0]].map(([u, w]) => local(v.at, v.yaw, back + u * v.len * 0.5, (w * v.wid) / 2));
  const start = slots.find((p) => { const y = g.floor(p); return !Number.isNaN(y) && g.clear(p, local(p, v.yaw, 7, 0), y + 0.5); }) ?? slots[0];
  const host = sites.open(local(start, v.yaw, 5, v.wid / 2 + 2.5), 8, 0.8);
  return { pieces: lay(g as Ground, v, LAYOUTS[s.kind], [start, local(start, v.yaw, 4, 0), host]), start, host, live };
}

const plans = new Map<string, Plan>();
export const forgetPlans = () => plans.clear();

function planFor(h: PackHost, s: Spot) {
  const key = `${s.id}:${courseOpts(s).layout}`, had = plans.get(key);
  if (had?.live) return had;
  const live = loaded(h.ctx, s.venue);
  if (had && !live) return had;
  const p = plan(live ? new Ground(h.ctx, s.venue.at) : mapped(h.ctx, h.sites, s.venue), h.sites, s, live);
  plans.set(key, p);
  return p;
}

export function course(set: QuestSet, h: PackHost, s: Spot): Course {
  return set.keep<Course>('course', {
    build: () => { const p = planFor(h, s), park = new Park(h.ctx, p.pieces); set.root.add(park.root); return { ...p, park }; },
    drop: (c) => c.park.remove(),
    alive: (c) => !!c.park.root.parent,
    at: s.venue.at, size: s.venue.len / 2, blocks: false,
  });
}

const where = (a: Actor): XZ => [a.position.x, a.position.z];
const coaches = new WeakMap<Actor, string>();
function spawn(ctx: Ctx, s: Spot, at: XZ, face: XZ) {
  const h = hostOf(s.kind, s.who), coach = hostLook(s.id, h, ctx.services.characters);
  const a = ctx.services.pedestrians?.spawnActor?.(at, kit.yawTo(at, face), { name: h.name, appearance: coach, gender: coach.gender, role: coach.role, indoor: false, greet: false, invulnerable: true, crime: false }) ?? null;
  if (a) { coaches.set(a, h.name); a.play('idle'); }
  return a;
}
const home = (a: Actor, c: Course, v: Venue) => {
  if (dist(where(a), c.host) > 1.5) void Promise.resolve(a.walkTo(c.host, { speed: 1.8, within: 1 })).then(() => { if (a.state !== 'removed') a.face(v.at); }, () => {});
  else a.face(v.at);
};

function coach(set: QuestSet, h: PackHost, s: Spot, c: Course, from: XZ = c.host) {
  return set.keep<Actor | null>('coach', {
    build: () => spawn(h.ctx, s, from, c.start),
    drop: (a) => { if (a && a.state !== 'removed') a.remove(); },
    alive: (a) => !!a && a.state !== 'removed',
    reuse: (a) => { if (coaches.get(a!) !== hostOf(s.kind, s.who).name) return false; a!.stop(); },
    rest: (a) => {
      if (!a) return;
      const tied = h.ctx.services.real?.find?.(a) as { opts?: { judge?: unknown } } | null | undefined;
      if (tied?.opts) delete tied.opts.judge;
      home(a, c, s.venue);
    },
    at: (a) => where(a!), size: 1, blocks: false, real: false,
  });
}

function entrance(h: PackHost, c: Course): XZ {
  const w = questWorld(h.ctx);
  for (const r of [18, 28, 40]) for (let i = 0; i < 12; i++) {
    const q = h.sites.open([c.host[0] + Math.cos(i * 0.52) * r, c.host[1] + Math.sin(i * 0.52) * r], 6, 0.6);
    if (!w.seen(q, 1) && dist(q, h.here) > 8) return q;
  }
  return h.sites.open(local(c.host, kit.yawTo(h.here, c.host), 30, 0), 10, 0.6);
}

const reserved = new WeakMap<object, () => void>();
export function install(h: PackHost, spots: Spot[]) {
  const w = questWorld(h.ctx), done: Spot[] = [], offs: (() => void)[] = [];
  reserved.get(h.ctx)?.();
  for (const s of spots) {
    if (done.some((o) => dist(o.venue.at, s.venue.at) < 30)) continue;
    done.push(s);
    const lot = clearArea(h.ctx, strip(s.venue), { parked: true }, (p, r) => w.seen(p, r));
    offs.push(lot.off);
    offs.push(w.fixture({ ...courseOpts(s), activity: s.id, patience: 0, open: (q) => !!q.ctx.services.skate?.mount,
      stage: (set, q) => { const c = course(set, q, s); coach(set, q, s, c); } }));
  }
  const off = () => { for (const f of offs.splice(0)) f(); };
  reserved.set(h.ctx, off);
  return { count: done.length, off };
}

export function ahead(w: QuestWorld, h: PackHost, s: Spot, coming: boolean) {
  if (!coming || !h?.ctx?.physics) return;
  const o = courseOpts(s);
  if (w.find(o.key)) return;
  const set = w.take(o);
  coach(set, h, s, course(set, h, s));
}

export function take(h: PackHost, s: Spot) {
  const w = questWorld(h.ctx), set = w.take(courseOpts(s)), c = course(set, h, s);
  const host = set.get<Actor>('coach') ? coach(set, h, s, c) : coach(set, h, s, c, w.seen(c.host, 1) ? entrance(h, c) : c.host);
  const walking = !!host && dist(where(host), c.host) > 2;
  if (host && walking) void Promise.resolve(host.walkTo(c.host, { speed: 3, within: 1 })).catch(() => false);
  set.clear({ people: 0, watchers: { kind: 'game' }, stay: false }, { at: s.venue.at, r: s.venue.len / 2 + 5 });
  set.clear({ people: 0.3, traffic: 0.5, stay: false }, { at: s.venue.at, r: 150 });
  return { set, course: c, host, walking };
}

export function roomy(g: Floor, v: Venue, p: XZ, yaw: number) {
  const [u, w] = offsets(v.at, v.yaw, p[0], p[1]);
  if (Math.abs(u) > v.len / 2 + 8 || Math.abs(w) > v.wid / 2 + 6) return false;
  const y = g.floor(p);
  return !Number.isNaN(y) && g.clear(p, local(p, yaw, 6, 0), y + 0.5);
}
export const onCourse = (v: Venue, p: XZ) => dist(p, v.at) < v.len / 2 + 12;
export const facing = (v: Venue, p: XZ) => (offsets(v.at, v.yaw, p[0], p[1])[0] > 0 ? v.yaw + Math.PI : v.yaw);

export function launch(g: Floor, v: Venue, p: XZ): { at: XZ; yaw: number } | null {
  const yaw = facing(v, p);
  for (const [du, dw] of [[0, 0], [0, 1.5], [0, -1.5], [1.5, 0], [-1.5, 0], [2, 2], [-2, -2], [2, -2], [-2, 2]]) {
    const at = du || dw ? local(p, yaw, du, dw) : p;
    for (const turn of [0, 0.5, -0.5, 1, -1, Math.PI]) if (roomy(g, v, at, yaw + turn)) return { at, yaw: yaw + turn };
  }
  return null;
}

export function launchFrom(ctx: Ctx, v: Venue, p: XZ) {
  const g = new Ground(ctx, v.at), W = ctx.services.world;
  return launch(g, v, p) ?? launch({ floor: (q) => W?.groundY(q[0], q[1]) ?? ctx.geo.height(q[0], q[1]), clear: (a, b, y) => g.clear(a, b, y) && g.clear(a, b, y - 0.3) }, v, p);
}
