import * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import { isDrivable, wrapAngle, yawFromDir } from '../../../../core/geo.ts';
import type { V3 } from '../../../../core/physics.ts';
import type { Ctx } from '../../../../core/types.ts';
import { pickModel, type Anim, type Appearance, type Character, type CharactersService, type Gender, type ModelInfo } from '../../../characters/api.ts';
import { dist } from '../../graph.ts';
import { genderLook, lastingLook, regular, type Part } from '../../play-uniforms/gender.ts';
import type { Stamped } from '../../persona.ts';
import type { Sites } from '../../sites.ts';
import { guardGround, type Grounds } from './crowd.ts';
import { crewName, held, joinCrew, leaveCrew } from '../../play-real/sweep/pastimes.ts';
import { walkHome } from './home.ts';
import type { QuestSet } from '../../play-world/api.ts';
import { SPECTATOR } from './hosts.ts';
import { clamp } from './rules.ts';
import { arriving } from '../../free-roam/arrival.ts';
import { hostArrives, hostStays } from '../../free-roam/arrival-hosts.ts';
import { crewGame } from '../../play-real/sweep/pastimes.ts';
import { toLocal, toWorld, type Frame } from './venues.ts';

const NEAR = 95, GONE = 120, EARLY = 200;
const FIDGETS: Anim[] = ['stretch', 'look_around', 'check_watch', 'stretch'];

export const groundAt = (ctx: Ctx, x: number, z: number) => {
  const y = ctx.services.world?.groundY(x, z) ?? NaN;
  return Number.isFinite(y) ? y : ctx.geo.height(x, z);
};

export function freeSpot(sites: Sites, frame: Frame, centre: XZ, x: number, z: number): [number, number] {
  const [cx, cz] = toLocal(frame, centre);
  for (let k = 0; k < 1; k += 0.1) {
    const q: [number, number] = [x + (cx - x) * k, z + (cz - z) * k], p = toWorld(frame, q[0], q[1]);
    if (!sites.onRoadway(p) && !sites.blocked(p, 0.8) && !sites.fenced(p, centre)) return q;
  }
  return [cx, cz];
}

export interface Role { x: number; z: number; look: Appearance; who?: Part;   sex?: Gender; rest?: Anim; optional?: boolean;   or?: [number, number][] }

export function mateLook(r: Role, ch: CharactersService | undefined, host: boolean): Stamped {
  const plain: Appearance = { outfit: 'athlete', backpack: false, ...r.look }, part = r.who ?? { role: host ? 'host' : SPECTATOR, gender: r.sex };
  if (host && part.name) {
    const who = regular({ name: part.name, id: part.id, gender: part.gender, outfit: plain.outfit === 'staff' ? 'staff' : 'athlete', shirt: plain.shirt, backpack: false,
      ...(plain.outfit === 'staff' ? { age: 'adult' as const, jobs: ['coach', 'trainer'] } : {}) }, part.role);
    const cast = lastingLook(ch, who, plain);
    if (cast.identity) return cast;
  }
  const look = { ...genderLook(plain, part, ch) };
  if (!host) return look;
  const m = pickModel(hostModels(ch, look), look.gender, look.seed ?? 0);
  if (m) { look.model = m.id; if (!m.tintable) delete look.shirt; }
  return look;
}

function hostModels(ch: CharactersService | undefined, look: Appearance): ModelInfo[] {
  let list: ModelInfo[] = [];
  try { list = ch?.models?.(look.outfit) ?? []; } catch { return []; }
  return list.filter((q) => !q.onCall && !q.backpack && (!q.occupation || (look.outfit === 'athlete' && /^(athlete|student)$/.test(q.occupation)) || (look.outfit === 'staff' && /coach|trainer|athlet/.test(q.occupation))));
}

function unchosen(ch: CharactersService, look: Appearance, gender: Gender): ModelInfo[] {
  const m = !look.identity && look.model ? pickModel(hostModels(ch, look).filter((q) => q.id === look.model), gender, look.seed ?? 0) : null;
  return m ? [m] : [];
}

export function quietSpot(sites: Sites, frame: Frame, centre: XZ, spots: [number, number][]): [number, number] | null {
  for (const [x, z] of spots) {
    const p = toWorld(frame, x, z);
    if (sites.geo.roadsNear(p[0], p[1], 10).some((h) => h.dist < (h.road.width || 2) / 2 + (isDrivable(h.road) ? 2.5 : 0.8))) continue;
    if (!sites.blocked(p, 0.9) && !sites.fenced(p, centre)) return [x, z];
  }
  return null;
}

export class Mate {
  c: Character; x: number; z: number; y: number; yaw: number;
  home: XZ; rest: Anim;
  private mood = 0; private anim: Anim = 'idle';
  speed = 0; lift = 0; hopT = 9; hopH = 0;
  constructor(c: Character, at: V3, yaw: number, rest: Anim = 'idle') {
    this.c = c; this.x = at.x; this.y = at.y; this.z = at.z; this.yaw = yaw; this.home = [at.x, at.z]; this.rest = rest;
    c.object.name = 'courtside-mate'; this.set(rest); this.place();
  }
  get at(): XZ { return [this.x, this.z]; }
  act(a: Anim, secs = 1.6) { if (held(this)) return; this.mood = secs; this.set(a); }
  gesture(a: Anim, fallback: Anim, secs: number, upper?: boolean) { if (held(this)) return; if (this.rest !== 'sit_ground' && !this.c.oneShot?.(a, { seconds: secs, upper })) this.act(fallback, secs); }
  hop(h = 0.45) { this.hopT = 0; this.hopH = h; }
  private set(a: Anim, speed?: number) { if (a !== this.anim || speed !== undefined) { this.anim = a; this.c.play(a, speed); } }
  face(p: XZ, dt: number, rate = 6) { this.yaw = wrapAngle(this.yaw + wrapAngle(yawFromDir(p[0] - this.x, p[1] - this.z) - this.yaw) * Math.min(1, dt * rate)); }
  place() { if (held(this)) return; this.c.object.position.set(this.x, this.y + this.lift, this.z); this.c.object.rotation.set(0, this.yaw, 0); }
  go(p: XZ, top: number, dt: number, ctx: Ctx) {
    if (held(this)) return Math.hypot(p[0] - this.x, p[1] - this.z);
    const dx = p[0] - this.x, dz = p[1] - this.z, d = Math.hypot(dx, dz);
    const want = d < 0.08 ? 0 : Math.min(top, d * 5 + 0.6);
    this.speed += clamp(want - this.speed, -30 * dt, 24 * dt);
    const s = Math.min(d, this.speed * dt);
    if (d > 1e-4 && s > 0) { this.x += (dx / d) * s; this.z += (dz / d) * s; this.y = groundAt(ctx, this.x, this.z); }
    if (d <= s) this.speed = Math.min(this.speed, 0.5);
    return d - s;
  }
  idle(dt: number) {
    if (held(this)) return;
    if (this.hopT < 0.5) { this.hopT += dt; const u = Math.min(1, this.hopT / 0.5); this.lift = 4 * u * (1 - u) * this.hopH; }
    if (this.speed > 0.5 && this.mood <= 0.3) { this.mood = 0; this.set('run', this.speed); }
    else if (this.mood > 0) this.mood -= dt;
    else this.set(this.rest);
  }
}

export class Crew {
  frame: Frame; centre: XZ; roles: Role[];
  mates: Mate[] = [];
  busy = false;
  private spots?: ([number, number] | null)[];
  private made = 0; private waved = false; private fidget = 4; private turns = 1; private acc = 0; private lookOn = false;
  grounds: Grounds;
  constructor(frame: Frame, centre: XZ, roles: Role[], grounds: Grounds) { this.frame = frame; this.centre = centre; this.roles = roles; this.grounds = grounds; }

  guard(set: QuestSet) { guardGround(set, this.frame, this.grounds); }

  private homes(ctx: Ctx, sites: Sites) {
    const fine = ctx.config.quality !== 'low';
    if (this.spots) return this.spots;
    const spots = (this.spots = this.roles.map((r) => {
      if (r.optional && !fine) return null;
      if (r.or) return quietSpot(sites, this.frame, this.centre, [[r.x, r.z], ...r.or]);
      const q = freeSpot(sites, this.frame, this.centre, r.x, r.z);
      return Math.hypot(q[0] - r.x, q[1] - r.z) > 6 ? null : q;
    }));
    const spare = spots[0] ? -1 : spots.findIndex((q) => !!q);
    if (spare > 0) { spots[0] = spots[spare]; spots[spare] = null; }
    return spots;
  }
  fill(ctx: Ctx, sites: Sites, all: boolean) {
    const ch = ctx.services.characters, homes = this.homes(ctx, sites);
    if (!ch) return;
    while (this.made < this.roles.length) {
      const r = this.settled(ctx.services.characters, this.made), q = homes[this.made++];
      if (!q) continue;
      const [x, z] = toWorld(this.frame, q[0], q[1]);
      const look: Appearance = { outfit: 'athlete', backpack: false, ...r.look };
      if (r.sex) {
        const fits = unchosen(ch, look, r.sex);
        const m = fits[(look.seed ?? 0) % Math.max(1, fits.length)];
        if (m) { look.model = m.id; if (!m.tintable) delete look.shirt; }
      }
      const m = new Mate(ch.create(look), { x, y: groundAt(ctx, x, z), z }, yawFromDir(this.centre[0] - x, this.centre[1] - z), r.rest);
      root(ctx).add(m.c.object);
      m.c.update(0.05);
      this.mates.push(m); joinCrew(ctx, this, m, look, r === this.roles[0]);
      if (!all) return;
    }
  }
  empty() {
    for (const m of this.mates) { leaveCrew(m); m.c.object.removeFromParent(); m.c.dispose(); }
    this.mates = []; this.made = 0; this.waved = this.lookOn = false;
  }
  private settled(ch: CharactersService, i: number): Role {
    const r = this.roles[i], named = i === 0 && !r.who ? crewName(this) : '';
    const look = mateLook(named ? { ...r, who: { name: named, role: 'host' } } : r, ch, i === 0);
    return (this.roles[i] = { ...r, look, sex: look.gender });
  }
  get host() { return this.roles[0]?.who?.name; }
  get any() { return this.made > 0; }
  get full() { return this.made >= this.roles.length; }
  arrives(ctx: Ctx, sites: Sites) {
    if (!arriving(ctx)) return true;
    const game = crewGame(this), id = game ?? `pastimes:${Math.round(this.centre[0])},${Math.round(this.centre[1])}`;
    if (this.any) { hostStays(ctx, id); return true; }
    const q = this.homes(ctx, sites).find((s) => !!s), post = q ? toWorld(this.frame, q[0], q[1]) : this.centre;
    const start = (game && ctx.services.activities?.list?.find((a) => a.id === game)?.at) || this.centre;
    return hostArrives(ctx, id, start, post);
  }

  borrow(ctx: Ctx, sites: Sites, set: QuestSet) { this.guard(set); this.fill(ctx, sites, true); this.busy = true; return this.mates; }
  giveBack() {
    this.busy = false; this.lookOn = false; this.waved = true;
    for (const m of this.mates) { m.c.lookAt?.(null); m.speed = 0; }
  }

  live(dt: number, ctx: Ctx, here: XZ) {
    const d = dist(here, this.centre);
    this.acc += dt;
    if (d > 45 && this.acc < 0.1) return;
    const step = Math.min(0.2, this.acc);
    this.acc = 0;
    const P = ctx.services.player, close = d < 22 && !P.dead;
    if (close !== this.lookOn) { this.lookOn = close; for (const m of this.mates) m.c.lookAt?.(close ? () => ({ x: P.position.x, y: P.position.y + 1.6, z: P.position.z }) : null); }
    if (d > 40) this.waved = false;
    this.mates.forEach((m, i) => {
      if (dist(m.at, m.home) > 0.1 || m.speed > 0) { m.go(m.home, 2.2, step, ctx); m.face(m.home, step); }
      else m.face(close && m.rest !== 'sit_ground' ? here : this.centre, step, 3);
      if (i === 0 && !this.waved && dist(here, m.at) < 16 && !P.dead) { this.waved = true; m.gesture('wave', 'wave', 1.6); }
      m.idle(step); m.place(); if (!held(m)) m.c.update(step);
    });
    if ((this.fidget -= step) < 0 && this.mates.length) {
      const n = this.turns++, m = this.mates[n % this.mates.length];
      this.fidget = 5 + ((n * 7) % 6);
      if (!m.speed) m.gesture(FIDGETS[(n * 3) % FIDGETS.length], 'idle', 2.6);
    }
  }
}

let holder: THREE.Group | undefined;
function root(ctx: Ctx) {
  if (holder?.parent !== ctx.scene) {
    holder = new THREE.Group(); holder.name = 'courtside-cast'; ctx.scene.add(holder); }
  return holder;
}

export const EXIT = 0.5;

export function tend(dt: number, ctx: Ctx, sites: Sites, here: XZ, crews: readonly Crew[], seen?: (p: XZ, r?: number) => boolean) {
  walkHome(dt);
  for (let i = 0; i < crews.length; i++) {
    const c = crews[i];
    if (c.busy) continue;
    const dx = here[0] - c.centre[0], dz = here[1] - c.centre[1], d2 = dx * dx + dz * dz;
    if (seen) {
      if (d2 > EARLY * EARLY * 1.44) { if (c.any) c.empty(); continue; }
      if (d2 < EARLY * EARLY && !c.full && !ctx.services.player?.vehicle && (d2 < 50 * 50 || c.any || !seen(c.centre, 15)) && c.arrives(ctx, sites)) c.fill(ctx, sites, d2 < 50 * 50);
    } else {
      if (d2 > GONE * GONE) { if (c.any) c.empty(); continue; }
      if (d2 < NEAR * NEAR && !c.full && !ctx.services.player?.vehicle && c.arrives(ctx, sites)) c.fill(ctx, sites, d2 < 50 * 50);
    }
    if (c.mates.length) c.live(dt, ctx, here);
  }
}
