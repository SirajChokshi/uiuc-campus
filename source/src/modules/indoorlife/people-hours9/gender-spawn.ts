import type { XZ } from '../../../core/data.ts';
import { reach } from '../../../core/hillclimb/walkin-folk-reach.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { decideGender, roleGender, type Appearance, type Character, type Crowd, type DrawnGenders } from '../../characters/api.ts';
import type { HeroSpec } from '../../interiors/hero-spec.ts';
import { HallAudience } from '../../interiors/int-interiors/hall-audience.ts';
import { fitHandover } from '../../pedestrians/actors/handover.ts';
import { labelRole } from '../../pedestrians/actors/persona.ts';
import type { Actor, ActorPoint, NpcOptions, PedestriansService } from '../../pedestrians/api.ts';
import { simOf } from '../../pedestrians/hillclimb/walkin-folk-bodies.ts';
import { Audience } from '../audience.ts';
import type { Part } from '../casting.ts';
import { authoredAt, authoredLook, authoredSpot, hookAuthored, knowAuthored, learn, placedNow, placedSpec } from './gender-authored.ts';
import { plainRole, recast } from './gender-cast.ts';
import { keepLook, lookGender, wardrobeFrom } from './gender-look.ts';
import { castRole, spotGender, type GenderPlace, type SpotLabel } from './gender-place.ts';
import { hookHostTalk } from './gender-voice.ts';
import { atFair, atStand, beforeStand, besideStand, isHost, isWcsRole, offStand, standSpot } from './wcs-stand.ts';

const xz = (p: ActorPoint): XZ => (Array.isArray(p) ? p : [p.x, p.z]);
const yOf = (p: ActorPoint, ctx: Ctx) => (Array.isArray(p) ? undefined : p.y) ?? ctx.services.player?.position.y ?? 0;

export type FloorAt = (x: number, z: number, y: number) => GenderPlace | null | undefined;

function placeAt(ctx: Ctx, floorAt: FloorAt, x: number, z: number, y: number, spot?: SpotLabel) {
  const g = floorAt(x, z, y);
  return spotGender(spot, g !== undefined ? g : authoredAt(x, z, y, ctx.services.interiors?.inside?.building.id, spot) ?? null);
}

export function spawnedLook(ctx: Ctx, a: Appearance, place: GenderPlace | null, o: NpcOptions = {}, role?: string): Appearance {
  const faces = ctx.services.characters, asked = (roleGender(o.role) ? o.role : roleGender(a.role) ? a.role : labelRole(o.name)) || o.role || a.role;
  if (a.gender && asked && (!place || roleGender(asked) || !o.name)) return keepLook({ ...a, gender: o.gender ?? a.gender, role: asked }, faces);
  const staff = a.outfit === 'staff' || a.outfit === 'police' || !!a.occupation;
  const own = asked || role || plainRole(a);
  const given = o.gender ?? o.sex;
  const r = roleGender(own) ? own : castRole(place, own, staff && !role);
  const gender = decideGender({ role: r, gender: given, name: o.name, model: lookGender({ ...a, role: undefined }, faces), seed: a.seed ?? 0 });
  return recast(a, gender, r, faces, wardrobeFrom(faces, (id) => ctx.assets?.get(id)));
}

function aside(ctx: Ctx, x: number, z: number, named = false): XZ {
  const list = named ? besideStand(x, z) : offStand(x, z), held = named ? beforeStand : atStand;
  for (const q of list) {
    const s = ctx.services.interiors?.freeSpot?.(q);
    if (s && !held(s.at[0], s.at[1], standSpot(x).y)) return s.at;
  }
  return list[0];
}

const guarded = new WeakMap<Actor, { back: (() => void) | null; walk: Actor['walkTo']; named: boolean }>();
const walkers = new Set<Actor>();

function guard(ctx: Ctx, a: Actor, named = false) {
  if (guarded.has(a)) return a;
  const walk = a.walkTo.bind(a), remove = a.remove.bind(a), follow = a.follow?.bind(a), lead = a.lead?.bind(a), teleport = a.teleport?.bind(a);
  const k = { back: null as (() => void) | null, walk, named };
  guarded.set(a, k);
  walkers.add(a);
  const off = (at: ActorPoint, margin = 0): ActorPoint => {
    const [x, z] = xz(at), y = Array.isArray(at) ? a.position.y : at.y ?? a.position.y;
    if (named ? !beforeStand(x, z, y) : !atStand(x, z, y, margin)) return at;
    const [u, v] = aside(ctx, x, z, named);
    return Array.isArray(at) ? [u, v] : { x: u, y: standSpot(x).y, z: v };
  };
  const stop = a.stop?.bind(a);
  if (stop) a.stop = () => { k.back = null; stop(); };
  a.walkTo = (at, o) => { k.back = null; return walk(off(at), o); };
  if (lead) a.lead = (at, o) => { k.back = null; return lead(off(at), o); };
  if (teleport) a.teleport = (at, yaw) => teleport(off(at), yaw);
  if (follow) a.follow = (target, o) => {
    const to = () => off(target(), 0.5);
    k.back = () => follow(to, o);
    follow(to, o);
  };
  a.remove = () => { walkers.delete(a); remove(); };
  return a;
}

let wait = 0;
export function tendStand(ctx: Ctx, dt: number) {
  if ((wait -= dt) > 0 || !walkers.size) return;
  wait = 0.5;
  for (const a of walkers) {
    if (a.state === 'removed') { walkers.delete(a); continue; }
    if (a.state !== 'idle' && a.state !== 'wait' && a.state !== 'follow') continue;
    const { x, y, z } = a.position;
    const k = guarded.get(a)!;
    if (!(k.named ? beforeStand(x, z, y) : atStand(x, z, y)) || (a.speed ?? 0) > 0.2) continue;
    if (a.state !== 'follow') k.back = null;
    const back = k.back;
    void k.walk(aside(ctx, x, z, k.named)).then(() => { if (back && k.back === back && a.state === 'idle') back(); });
  }
}

interface Sitter extends SpotLabel { at: XZ; y: number; level: number; room?: string }
let sitting: GenderPlace | null | undefined;
let hooked = false;
function hookAudiences(floorAt: FloorAt) {
  if (hooked) return;
  hooked = true;
  const H = HallAudience.prototype as unknown as { ctx: Ctx; spec: HeroSpec; come(s: Sitter): void };
  const come = H.come;
  H.come = function (s) {
    learn(this.ctx);
    knowAuthored(this.spec);
    const groups: (SpotLabel & { level: number; seats: { at: XZ }[] })[] = this.spec.audience ?? [];
    const group = groups.find((g) => g.level === s.level && g.seats.some((q) => q.at[0] === s.at[0] && q.at[1] === s.at[1]));
    const spot = { at: s.at, y: s.y, level: s.level, label: s.label ?? group?.label, tenant: s.tenant ?? group?.tenant, stand: s.stand ?? group?.stand, role: s.role ?? group?.role, club: s.club ?? group?.club, place: s.place ?? group?.place };
    const fallback = s.room ? this.spec.levels.find((l) => l.level === s.level)?.rooms.find((r) => r.room.id === s.room) ?? null : null;
    sitting = authoredSpot(this.spec, spot, fallback);
    try { come.call(this, s); } finally { sitting = undefined; }
  };
  const A = Audience.prototype as unknown as { ctx: Ctx; y: number; add(q: Part): (() => void) | null };
  const add = A.add;
  A.add = function (q) {
    const [x, z] = q.at, y = this.y + q.lift, place = sitting !== undefined ? sitting : placeAt(this.ctx, floorAt, x, z, y);
    const role = place && !place.closed ? 'spectator' : 'audience';
    q.look = spawnedLook(this.ctx, q.look, place, {}, role);
    return add.call(this, q);
  };
}

const fitted = new WeakSet<PedestriansService>();
export function hookSpawns(ctx: Ctx, floorAt: FloorAt) {
  hookAuthored();
  hookAudiences(floorAt);
  const peds = ctx.services.pedestrians;
  if (!peds || fitted.has(peds)) return;
  fitted.add(peds);
  const sim = simOf(ctx);
  if (sim) fitHandover(peds, sim);
  hookHostTalk(sim);
  const indoors = (o: NpcOptions, x: number, z: number, y: number) => o.indoor === true || (o.indoor === undefined && !!ctx.services.interiors?.inside && (floorAt(x, z, y) !== undefined || authoredAt(x, z, y) !== undefined));
  const dress = (o: NpcOptions, x: number, z: number, y: number): NpcOptions => {
    const a = o.appearance ?? { seed: Math.abs(Math.floor(x * 7919 + z * 104729)) % 1e9 };
    if (a.outfit === 'player' || a.identity === 'player') return o;
    const now = placedNow(), spec = placedSpec();
    const look = now && spec ? authoredLook(spec, now, a, ctx.services.characters, wardrobeFrom(ctx.services.characters, (id) => ctx.assets?.get(id)))
      : spawnedLook(ctx, a, sitting !== undefined ? sitting : placeAt(ctx, floorAt, x, z, y, o as SpotLabel), o);
    return { ...o, appearance: look, gender: look.gender, role: look.role };
  };
  const npc = peds.spawnNpc;
  if (npc) peds.spawnNpc = (at, yaw, o = {}) => {
    if (!indoors(o, at.x, at.z, at.y)) return npc.call(peds, at, yaw, o);
    const now = placedNow(), host = now ? isHost(now.p) : !atFair(at.x, at.z, at.y) && isWcsRole(o.role ?? o.appearance?.role);
    let spot: V3 = at, opts = o;
    if (!host && atStand(at.x, at.z, at.y)) {
      const [x, z] = aside(ctx, at.x, at.z);
      spot = { x, y: standSpot(x).y, z };
      if (/^sit/.test(o.anim ?? '')) opts = { ...o, anim: 'idle' };
    }
    return npc.call(peds, spot, yaw, dress(opts, spot.x, spot.z, spot.y));
  };
  const actor = peds.spawnActor;
  if (actor) peds.spawnActor = (at, yaw, o = {}) => {
    const [x, z] = xz(at), y = yOf(at, ctx);
    const inside = indoors(o, x, z, y);
    const wcs = !atFair(x, z, y) && isWcsRole(o.role ?? o.appearance?.role);
    const named = !!o.name;
    const spot = !wcs && (named ? beforeStand(x, z, y) : atStand(x, z, y)) ? aside(ctx, x, z, named) : null;
    const to: ActorPoint = spot ? { x: spot[0], y: standSpot(x).y, z: spot[1] } : at;
    const a = actor.call(peds, to, yaw, inside ? dress(o, spot?.[0] ?? x, spot?.[1] ?? z, y) : o);
    return a && !wcs && !isWcsRole(a.role) ? guard(ctx, a, named) : a;
  };
  const adopt = peds.adopt;
  if (adopt) peds.adopt = (a) => {
    const got = adopt.call(peds, a);
    if (!got) return got;
    const release = got.release.bind(got);
    return { ped: got.ped, release() { const b = release(); return b && !isWcsRole(b.role) ? guard(ctx, b, !!b.name) : b; } };
  };
}

export function drawnOf(ctx: Ctx, ped: object): DrawnGenders | null {
  const v = (ped as { view?: { full?: Character | null; crowd?: number | null } | null }).view;
  if (v?.full) return v.full.drawnGenders?.() ?? null;
  if (v?.crowd === null || v?.crowd === undefined) return null;
  return reach<{ crowd?: Crowd }>(ctx, 'pedview')?.crowd?.drawnGenders?.(v.crowd) ?? null;
}
