
import * as THREE from 'three/webgpu';
import type { AssetEntry } from '../../../core/assets.ts';
import type { TerrainGrid } from '../../../core/data.ts';
import { Events } from '../../../core/events.ts';
import { yawFromDir } from '../../../core/geo.ts';
import { Interactions } from '../../../core/interactions.ts';
import { makeRng } from '../../../core/load.ts';
import { Physics, STEP, type V3 } from '../../../core/physics.ts';
import { createState } from '../../../core/state.ts';
import type { Ctx } from '../../../core/types.ts';
import type { WalkInState } from '../../homes/api.ts';
import type { Body } from '../../player/body.ts';
import { ledges, type Ledges } from '../../player/buginwalk/ledge.ts';
import { Player } from '../../player/player.ts';
import type { FloorInfo, InsideState } from '../api.ts';
import { locate, roomIn, type HeroSpec, type Place } from '../hero-spec.ts';
import { authoredSurvey } from '../hero-survey.ts';
import { Hero, type Load } from '../hero.ts';

export interface Solid { v: Float32Array; i: Uint32Array; boxes: Load['boxes'] }
export type Around = Pick<Ctx, 'data' | 'geo' | 'assets'>;

export interface Attempt { from: V3; dx: number; dz: number; run: number }
export interface Outcome {
  end: V3;
  path: V3[];
  ended: 'caught' | 'wedged' | 'out' | null;
  grounded: boolean;
  own: boolean;
}

type Mover = {
  body: Body; settled: boolean; placed: boolean; exhausted: boolean; sinceHurt: number; buriedFor: number; dead: boolean; mode: string;
  cam: { yaw: number; open: { x: number }; openness(): number };
  where: { atHeight(x: number, y: number, z: number): V3 };
  rooms?: { sense(a: boolean, b: boolean, dt: number, c: boolean): void };
  stairLimit?: unknown; slide?: unknown; wishX: number; wishZ: number; probed: boolean; scout: number; safeTimer: number;
  put(p: V3, yaw: number, cut?: boolean): void;
};
type Shown = { got: Load | null; sync(): void; safe: Place };

function crop(t: TerrainGrid, x0: number, z0: number, x1: number, z1: number): TerrainGrid {
  const c0 = Math.max(0, Math.floor((x0 - t.minX) / t.cell)), c1 = Math.min(t.cols - 1, Math.ceil((x1 - t.minX) / t.cell));
  const r0 = Math.max(0, Math.floor((z0 - t.minZ) / t.cell)), r1 = Math.min(t.rows - 1, Math.ceil((z1 - t.minZ) / t.cell));
  if (c1 - c0 < 1 || r1 - r0 < 1) return t;
  const heights: number[] = [];
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) heights.push(t.heights[r * t.cols + c]);
  return { ...t, minX: t.minX + c0 * t.cell, minZ: t.minZ + r0 * t.cell, cols: c1 - c0 + 1, rows: r1 - r0 + 1, heights };
}

export function boundsOfSolid({ v }: Solid) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let k = 0; k < v.length; k++) { const a = k % 3; if (v[k] < lo[a]) lo[a] = v[k]; if (v[k] > hi[a]) hi[a] = v[k]; }
  return { lo, hi };
}

const HOLD = 0.9, REST = 3;

export class Rig {
  readonly ctx: Ctx;
  readonly physics: Physics;
  readonly hero: Hero;
  readonly player: Player;
  readonly body: Body;
  private M: Mover;
  private H: Shown;
  private held = new Set<string>();
  private hit = new Set<string>();
  private ended: Outcome['ended'] = null;
  private stop: Ledges | undefined;
  private running = false;
  private report: (s: WalkInState) => void;

  static async make(around: Around, e: AssetEntry, spec: HeroSpec, solid: Solid) {
    const { lo, hi } = boundsOfSolid(solid);
    const physics = await Physics.create(crop(around.data.terrain, lo[0] - 60, lo[2] - 60, hi[0] + 60, hi[2] + 60));
    return new Rig(around, e, spec, solid, physics);
  }

  private constructor(around: Around, e: AssetEntry, spec: HeroSpec, solid: Solid, physics: Physics) {
    this.physics = physics;
    const { held, hit } = this, none = () => {};
    const input = {
      held: (a: string) => held.has(a), pressed: (a: string) => hit.has(a), released: () => false, value: (a: string) => (held.has(a) ? 1 : 0),
      axis: (n: string, p: string) => +held.has(p) - +held.has(n), keyDown: () => false, keyPressed: () => false, padHeld: () => false,
      usingPad: false, blocked: false, strolling: false, lookX: 0, lookY: 0, stickX: 0, stickY: 0, sensitivity: 1, invertY: false, pad: null, rumble: none,
    };
    const character = { object: new THREE.Object3D(), play: none, update: none, setAppearance: none, jumper: () => ({ show: none, choose: (s: number) => (s > 1.2 ? { push: 0, windup: 0.1 } : null) }) };
    const group = new THREE.Group();
    const I = {
      inside: null as InsideState | null, floor: null as FloorInfo | null, clearance: null,
      get heroInteriors() { return [hero.describe()]; },
      get authoredSurvey() { return I.inside ? authoredSurvey(hero, undefined, around.assets) : null; },
      canEnter: () => true, room: (id: string) => hero.room(id), freeSpot: (at?: [number, number], id?: string) => hero.freeSpot(at, id), exit: async () => {},
    };
    const ctx = (this.ctx = {
      data: around.data, geo: around.geo, assets: around.assets, scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1000),
      config: { quality: 'low', params: new URLSearchParams(), capture: true, seed: 1 }, chunks: { settle: async () => {}, focus: { x: 0, z: 0 } },
      physics, input, events: new Events(), interactions: new Interactions(), state: createState(false), time: 100, render: none, asset: (p: string) => p,
      rng: (n: string) => makeRng(1, n), services: { interiors: I, characters: { create: () => character } },
    } as unknown as Ctx);
    this.player = new Player(ctx);
    (ctx.services as { player: unknown }).player = this.player;
    this.M = this.player as unknown as Mover;
    this.body = this.M.body;
    this.M.settled = this.M.placed = true;
    const put = this.M.put.bind(this.player);
    this.M.put = (p, yaw, cut) => { if (this.running) this.ended ??= this.body.buried ? 'wedged' : 'caught'; put(p, yaw, cut); };

    const shell = new THREE.Group();
    this.report = (s) => {
      const room = s.roomId == null ? null : spec.layout.floors?.find((f) => f?.level === s.level)?.rooms?.find((r) => r?.id === s.roomId) ?? null;
      I.floor = { level: s.level, floorY: s.floorY, height: s.height, rooms: [], group: shell };
      if (I.inside) { I.inside.level = s.level; I.inside.room = room; } else I.inside = { building: spec.b, interior: spec.layout, level: s.level, room };
    };
    const hero = (this.hero = new Hero(ctx, e, spec, async () => {}, {
      free: () => true, go: () => { this.ended ??= 'out'; }, move: async () => { this.ended ??= 'caught'; },
      leave: async () => {}, onward: async () => {}, report: this.report,
    }));
    this.H = hero as unknown as Shown;
    this.H.sync = () => {
      const { l, r } = hero.here!, tall = r && r.h > l.h + 0.5;
      this.report({ buildingId: spec.b.id, level: l.level, roomId: r?.room.id ?? null, floorY: l.y, height: tall ? Math.max(l.h, r.y + r.h - l.y) : l.h });
    };
    this.H.got = { group, nodes: new Map(), v: solid.v, i: solid.i, boxes: solid.boxes, free: none, baked: false, light: null, panes: { any: false, update: none }, walls: [] };
    hero.show();
    this.stop = ledges.get(physics);
  }

  private tick(yaw: number) {
    (this.ctx as { time: number }).time += STEP;
    this.M.cam.yaw = yaw;
    this.player.update(STEP);
    this.physics.update(STEP);
    if (!this.ended) this.hero.update(STEP, this.player.position);
    this.hit.clear();
  }

  place(p: V3, yaw: number) {
    const { M, hero, ctx } = this, spec = hero.spec, { l } = locate(spec, p.x, p.y, p.z);
    this.held.clear(); this.hit.clear(); this.running = false; this.ended = null;
    ctx.state.health = 100; ctx.state.stamina = 100;
    M.dead = false; M.exhausted = false; M.sinceHurt = 10; M.buriedFor = 0;
    (this.player as { mode: string }).mode = 'foot';
    const at: Place = { at: [p.x, p.z], y: p.y, yaw, level: l.level };
    hero.here = { l, r: roomIn(l, p.x, p.z) }; this.H.safe = at; this.H.sync();
    this.body.underground = false; this.body.ghost = null;
    const s = M.where.atHeight(p.x, p.y, p.z);
    if (Math.hypot(s.x - p.x, s.z - p.z) > 0.05 || Math.abs(s.y - p.y) > 0.3 || this.body.ghost || !this.body.free(s.x, s.y, s.z)) return false;
    M.put(s, yaw, false);
    M.rooms?.sense(false, false, STEP, false);
    M.stairLimit = M.slide = undefined; M.wishX = M.wishZ = M.scout = M.safeTimer = 0; M.probed = false;
    const B = this.body as unknown as { side: number; ledge: unknown; ledges: { base: number; dropped: boolean; seen: { y: number } }; pinch: { trail: { x: number }[]; open: { x: number } } };
    B.side = 1; B.ledge = null; B.ledges.base = B.ledges.seen.y = B.pinch.open.x = NaN; B.ledges.dropped = false;
    for (const q of B.pinch.trail) q.x = NaN;
    M.cam.open.x = M.cam.openness();
    this.hero.update(1.5, { x: s.x + 50, y: s.y, z: s.z });
    this.ended = null;
    for (let k = 0; k < 2; k++) this.tick(yaw);
    this.hero.update(0.25, this.player.position);
    this.ended = null;
    return this.body.grounded && !this.body.buried && Math.hypot(this.body.feet.x - s.x, this.body.feet.z - s.z) < 0.05;
  }

  attempt(a: Attempt, bare = false): Outcome | null {
    const yaw = yawFromDir(a.dx, a.dz);
    if (!this.place(a.from, yaw)) return null;
    if (bare && this.stop) ledges.set(this.physics, { own: this.stop.own, out: () => true });
    this.running = true;
    const f = this.body.feet, at = (): V3 => ({ x: f.x, y: f.y, z: f.z });
    const path = [at()], lead = Math.round(a.run / STEP), hold = lead + Math.round(HOLD / STEP);
    try {
      this.held.add('forward'); this.held.add('sprint');
      let still = 0;
      for (let k = 0; k < hold + REST / STEP && !this.ended; k++) {
        if (k === lead) this.hit.add('jump');
        if (k === hold) this.held.clear();
        this.tick(yaw);
        if (this.ended) break;
        if (k % 3 === 2) path.push(at());
        if (k > hold) {
          const v = this.player.velocity;
          still = this.body.grounded && Math.hypot(v.x, v.z) < 0.2 ? still + 1 : 0;
          if (still > 22) break;
        }
      }
      if (this.player.dead) this.ended ??= 'caught';
      const end = this.ended ? path[path.length - 1] : at();
      if (!this.ended) path.push(end);
      const c = this.body.floor;
      return { end, path, ended: this.ended, grounded: this.body.grounded, own: !!c && c !== this.physics.ground };
    } finally {
      this.running = false; this.held.clear();
      if (bare && this.stop) ledges.set(this.physics, this.stop);
    }
  }

  dispose() {
    this.H.got = null;
    this.hero.hide();
    this.physics.world.free();
  }
}
