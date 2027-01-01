
import * as THREE from 'three/webgpu';
import type { V3 } from '../../../core/physics.ts';
import { doorLight, type DoorLight, type LitPlace } from '../../render/hillclimb/walkin-light.ts';
import { fullVolume } from '../../render/hillclimb/walkin-light-volume.ts';
import type { HeroGrade } from '../api.ts';
import { Following } from '../blur/frontroom.ts';
import { gradeOf } from '../hero-grade.ts';
import { sealedIn, standIn } from '../hero-open.ts';
import { gap, levelOf, nearestLevel, roomIn, type HeroLevel, type HeroSpec } from '../hero-spec.ts';
import { authoredSurvey } from '../hero-survey.ts';
import type { Hero, Load } from '../hero.ts';
import { due, isNight } from '../int-interiors/after-dark.ts';
import { hour } from '../seamless/share.ts';
import { freshen, solidOf } from './walkin-cross-parts.ts';
import { hostLamps } from './walkin-light-host.ts';
import { roomsSeen, seesFrom, Slice } from './walkin-light-plan.ts';
import type { Doorway, Open, WalkIn } from './walkin-api.ts';

type N = any;

export interface LightAhead {
  readonly hero: Open;
  readonly level: HeroLevel;
  update(): void;
  release(): void;
}

export function gradeAhead(h: Open, load: Load, l: HeroLevel, at: { x: number; y?: number; z: number }): HeroGrade | null {
  if (!load.baked) return null;
  const g = gradeOf(h.e.extra?.interior, h.spec, l, roomIn(l, at.x, at.z, at.y), load.light?.scale ?? 1);
  if (load.light) g.light = load.light.measuredLight;
  return g;
}

export function lampsAhead(s: HeroSpec, l: HeroLevel, at: { x: number; z: number }, night: boolean, keep?: (q: HeroSpec['lamps'][number]) => boolean) {
  const d = (q: { at: V3 }) => Math.hypot(q.at.x - at.x, q.at.z - at.z), by = <T extends HeroSpec['lamps'][number]>(L: T[]) => L.filter((q) => q.level === l.level && (!keep || keep(q))).sort((a, b) => d(a) - d(b));
  return [...by(s.lamps).slice(0, 400), ...by(s.afterDark?.lamps ?? []).filter((q) => due(q.when, night)).slice(0, 200)];
}


const surveyOf = (ctx: WalkIn['ctx'], O: N, h: Open) => authoredSurvey(h, undefined, ctx.assets, (id) => O.tenant?.(id)?.name);

export class Prepared implements LightAhead {
  readonly hero: Open; readonly level: HeroLevel; readonly load: Load; readonly place: LitPlace;
  readonly at: V3;
  readonly exit: unknown;
  asked = false;
  seen = false;
  private w: WalkIn; private D: DoorLight | null;
  private amb = new THREE.Vector3();
  private slices = new Map<number, Slice>();
  private wait = 0;

  constructor(w: WalkIn, h: Open, load: Load, l: HeroLevel, door: Doorway | null) {
    this.w = w; this.hero = h; this.load = load; this.level = l; this.D = doorLight(w.ctx);
    const ctx = w.ctx, s = h.spec, p = ctx.services.player.position;
    const x = door?.exit ?? s.exits.filter((e) => e.inside.level === l.level).sort((a, b) => gap(a.at.at, [p.x, p.z]) - gap(b.at.at, [p.x, p.z]))[0];
    this.exit = x;
    this.at = door ? { x: door.at.x - door.nx * 0.3, y: door.in.y, z: door.at.z - door.nz * 0.3 } : x ? { x: x.inside.at[0], y: x.inside.y, z: x.inside.at[1] } : { x: (l.rooms[0]?.spot ?? s.spawn).at[0], y: l.y, z: (l.rooms[0]?.spot ?? s.spawn).at[1] };
    const r = roomIn(l, this.at.x, this.at.z, this.at.y) ?? (x ? roomIn(l, ...x.inside.at, x.inside.y) : null);
    const height = r && r.h > l.h + 0.5 ? Math.max(l.h, r.y + r.h - l.y) : l.h;
    const b = ctx.geo.buildings.get(s.b.id) ?? s.b, group = new THREE.Group();
    group.userData.shell = true;
    const real = surveyOf(ctx, w.owner, h);
    const L = load.light;
    const full = fullVolume(b, s.layout.floors, l.level, l.y, height), seen = roomsSeen(s, l);
    const night = isNight(ctx.services.env), parts = load.parts;
    let moves = parts?.moves, lamps = lampsAhead(s, l, this.at, night, parts?.winged ? (q) => parts.owns(q) : undefined);
    this.place = {
      id: s.id, building: b, level: l.level, grade: gradeAhead(h, load, l, r ? { x: r.spot.at[0], y: r.spot.y, z: r.spot.at[1] } : this.at), survey: real,
      within: (run) => { const was = h.here; h.here = was ?? { l, r }; try { run(); } finally { h.here = was; } },
      inside: { building: b, interior: s.layout, level: l.level, room: r?.room ?? null },
      floor: { level: l.level, floorY: l.y, height, rooms: [], group },
      volume: { ...full, rooms: seen.rooms, r0: Math.max(full.y0, seen.r0), r1: Math.min(full.y1, seen.r1), floorY: l.y, height, door: door ? { x: door.at.x, z: door.at.z, nx: door.nx, nz: door.nz, width: door.width } : undefined },
      lamps,
      gone: () => hostLamps(ctx, s),
      clear: (ax, y, az, bx, bz) => {
        const k = Math.round(y * 10);
        let S = this.slices.get(k);
        if (!S) this.slices.set(k, (S = new Slice(solidOf(load), y)));
        return S.clear(ax, az, bx, bz);
      },
      shown: false, ambient: null, leak: 0,
      sun: L ? { own: () => L.rig.sun.value, shared: hour.sun } : null,
      model: load.group,
      sill: door ? { x: door.exit.at.at[0], y: door.exit.at.y, z: door.exit.at.at[1], nx: door.nx, nz: door.nz, width: door.width } : undefined,
      follow: () => this.follow(),
    };
    if (parts?.winged) Object.defineProperty(this.place, 'lamps', { enumerable: true, get: () => {
      if (moves !== parts.moves) { moves = parts.moves; lamps = lampsAhead(s, l, this.at, night, (q) => parts.owns(q)); }
      return lamps;
    } });
    if (!h.here) {
      const sees = seesFrom(s, l, sealedIn(l, r));
      for (const q of s.levels) { const n = load.nodes.get(q.level); if (n) n.visible = sees(q); }
      load.group.updateMatrixWorld(true);
      if (L) freshen(load, true);
      Following.follow(load.group, this.at, 1.6);
    }
    this.update();
  }

  get live() { return this.hero.got === this.load; }
  get drawn() { return !!this.load.group.parent && this.load.group.visible; }

  update() {
    const { load, level: l, place } = this, ctx = this.w.ctx;
    if (!this.live) return;
    if (this.hero.here) return;
    load.panes.update();
    const room = (ctx.services.env as N)?.room, L = load.light;
    if (!L) { place.leak = load.baked ? 0 : 1; return; }
    standIn(l, roomIn(l, this.at.x, this.at.z, this.at.y), [this.at.x, this.at.z]);
    if (!room) { L.update(l, this.at); return; }
    const a = room.ambient.value as THREE.Vector3, d = room.day.value as THREE.Vector3, leak = room.sunLeak.value;
    const ax = a.x, ay = a.y, az = a.z, dx = d.x, dy = d.y, dz = d.z;
    a.set(-1, -1, -1);
    L.update(l, this.at);
    place.leak = room.sunLeak.value > 0 ? 1 : 0;
    if (a.x >= 0) place.ambient = this.amb.copy(a);
    a.set(ax, ay, az); d.set(dx, dy, dz); room.sunLeak.value = leak;
  }

  private follow() {
    const on = this.drawn;
    if (on && !this.place.shown) { this.seen = true; this.wait = 0; }
    this.place.shown = on;
    if (!on) return;
    if (this.wait-- <= 0) { this.wait = 10; this.update(); Following.follow(this.load.group, this.w.ctx.camera.position); }
    else this.load.light?.rig.show();
  }

  release() { if (current.get(this.w) === this) { current.delete(this.w); this.D?.hold(null); } }
}

export const shadeOf = (ctx: WalkIn['ctx']) => doorLight(ctx)?.view ?? null;

const current = new WeakMap<WalkIn, Prepared>();
export const prepared = (w: WalkIn) => current.get(w) ?? null;

export function prepare(w: WalkIn, h: Open, level: number | HeroLevel | undefined, door: Doorway | null = null): Prepared | null {
  const load = h.got;
  if (!load || !h.spec.levels.length) return null;
  const n = typeof level === 'object' ? level.level : level ?? door?.exit.inside.level ?? h.spec.spawn.level;
  const l = levelOf(h.spec, n) ?? nearestLevel(h.spec, n), had = current.get(w);
  if (had && had.hero === h && had.load === load && had.level === l && (!door || !had.exit || had.exit === door.exit)) return had;
  const P = new Prepared(w, h, load, l, door);
  if (had?.hero === h) { P.asked = had.asked; P.seen = had.seen; P.place.early = had.place.early; }
  current.set(w, P);
  doorLight(w.ctx)?.hold(P.place);
  return P;
}

export function lightAhead(w: WalkIn, hero: Open | Hero, level?: number | HeroLevel): LightAhead | null {
  const h = hero as Open, c = w.now, P = prepare(w, h, level, c?.door.hero === h ? c.door : null);
  if (P) { P.asked = true; P.seen = P.drawn; P.place.shown = P.drawn && !h.here; }
  return P;
}
