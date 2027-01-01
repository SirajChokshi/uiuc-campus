
import * as THREE from 'three/webgpu';
import type { Bounds, Polygon, XZ } from '../core/data.ts';
import { SpatialHash, boundsOf } from '../core/geo.ts';
import { street as walkedStreet } from '../core/hillclimb/walkin-street.ts';
import { GROUP } from '../core/physics.ts';
import type { Ctx, Quality } from '../core/types.ts';
import type {} from '../modules/audio/api.ts';
import { Flock, type Mover, type P } from '../modules/nature/birds/flock.ts';
import { BirdView } from '../modules/nature/birds/view.ts';
import { drawnElsewhere } from '../modules/squirrels/trunks.ts';
import { cut, type Any, type Lane } from './api.ts';
import { unzip } from './ground-zip.ts';
import { madeOf, thingsData, type ThingsData } from './things-kit.ts';
import { BakedTrunks } from './wildlife-bark.ts';
import { habitat, touches, type Mass } from './wildlife-habitat.ts';
import { makeModel, withModel, type Made } from './wildlife-model.ts';
import { routeWildlife } from './wildlife-street.ts';

const LIFE: Record<Quality, number> = { low: 0.6, medium: 0.8, high: 1, ultra: 1.3 };
const SOLID = GROUP.static | GROUP.prop;

function keptGround(ctx: Ctx, d: ThingsData) {
  const kept = new SpatialHash<{ poly: Polygon; b: Bounds; r: boolean }>(64);
  const add = (poly: Polygon, near: boolean) => {
    const b = boundsOf(poly[0]);
    kept.insert({ poly, b, r: near }, { minX: b.minX - 1, minZ: b.minZ - 1, maxX: b.maxX + 1, maxZ: b.maxZ + 1 });
  };
  for (const [ring, what] of (d.heroes?.clearance?.zones ?? []) as [XZ[], string[]][]) if (what.includes('plants') && ring.length >= 3) add([ring], false);
  const ids = new Set<unknown>();
  for (const e of ctx.assets?.entries?.values() ?? []) if (e.category === 'props' && e.extra?.covers_areas && Array.isArray(e.extra.placements)) for (const id of [e.extra.covers_areas].flat()) ids.add(id);
  if (ids.size) for (const a of ctx.data.areas) if (ids.has(a.id) && a.polygon?.[0]?.length >= 3) add(a.polygon, true);
  return (x: number, z: number, r: number) => {
    const l = kept.at(x, z);
    if (l) for (let i = 0; i < l.length; i++) if (touches(l[i].poly, l[i].b, x, z, l[i].r ? r : 0)) return true;
    return false;
  };
}

class Wildlife {
  readonly flock: Flock;
  readonly group = new THREE.Group();
  readonly notes = { setupMs: 0, flushed: 0, sounds: 0, threaded: false };
  view: BirdView | null = null;
  private ctx: Ctx;
  private me: Mover = { x: 0, z: 0, speed: 0 };
  private walkers: Mover[] = [];
  private quiet = 0;
  private frustum = new THREE.Frustum(); private pm = new THREE.Matrix4(); private ball = new THREE.Sphere(new THREE.Vector3(), 3);

  constructor(ctx: Ctx, d: ThingsData, model: Promise<Made | null>) {
    this.ctx = ctx;
    const S = ctx.services, detail = d.detail, max = Math.round(10 * (LIFE[ctx.config.quality] ?? 1));
    const gone = new Set<string>([...(d.buildings?.claimed ?? []), ...(d.buildings?.covered ?? [])]);
    const ready = (x: number, z: number) => !!detail && detail.under(x, z).every((c) => c.body || !c.len);
    this.flock = new Flock(habitat({
      data: ctx.data, geo: ctx.geo, world: S.world,
      trees: (x, z, r) => S.nature.treesNear(x, z, r),
      covered: keptGround(ctx, d),
      ray: (from, dir, l) => ctx.physics.raycast(from, dir, l, SOLID),
      roof: (x, z) => (ready(x, z) ? S.buildings?.roofHeight?.(x, z) : undefined),
      masses: (id): Mass[] | undefined => {
        const o = detail?.of(id);
        return o?.[0].body && !gone.has(id) && !S.buildings?.isHidden?.(id) ? madeOf(detail, o[0])?.recs[o[1]]?.masses : undefined;
      },
      seen: (x, y, z) => { this.ball.center.set(x, y, z); return this.frustum.intersectsSphere(this.ball); },
    }), ctx.rng('nature.birds'), max);
    this.flock.onFlush = (b) => this.wings(b);
    this.group.name = 'wildlife';
    ctx.scene.add(this.group);
    void model.then((m) => {
      this.notes.threaded = !!m;
      this.view = withModel(m, () => new BirdView(max + 8, ctx.config.quality !== 'low'));
      this.group.add(this.view.batch.mesh);
    }).catch((e) => console.warn('wildlife: no birds drawn', e));

    const E = ctx.events;
    E.on('vehicle:horn', (e) => this.startle(e.vehicle.position.x, e.vehicle.position.z, 30));
    E.on('player:attack', (e) => this.startle(e.x, e.z, 12));
    E.on('vehicle:crash', (e) => this.startle(e.x, e.z, 35));
    E.on('player:teleport', () => this.flock.reset());
    E.on('game:ready', () => this.update(0));
  }

  startle(x: number, z: number, r = 15) { this.flock.startle(x, z, r * 1.3); }

  private wings(at: P) {
    this.notes.flushed++;
    if (this.ctx.time < this.quiet) return;
    this.quiet = this.ctx.time + 1.2;
    this.notes.sounds++;
    this.ctx.services.audio?.play('wings', { at: { x: at.x, y: at.y, z: at.z }, volume: 0.6 });
  }

  private people = (): Mover[] => {
    const out = this.walkers, near = this.ctx.services.pedestrians?.near(this.me.x, this.me.z, 40) ?? [];
    out.length = 0;
    for (const p of near) if (p.velocity) out.push({ x: p.position.x, z: p.position.z, speed: Math.hypot(p.velocity.x, p.velocity.z) });
    return out;
  };

  update(dt: number) {
    const { ctx, me, flock } = this, S = ctx.services, pl = S.player, e = S.env;
    if (!pl) return;
    me.x = pl.position.x; me.z = pl.position.z; me.speed = Math.hypot(pl.velocity.x, pl.velocity.z);
    if (dt > 0 && flock.birds.length) {
      if (pl.mode !== 'foot') this.startle(me.x, me.z, 10);
      const cars = S.vehicles?.near(me.x, me.z, 60);
      if (cars) for (let i = 0; i < cars.length; i++) if (Math.abs(cars[i].speed) > 2) this.startle(cars[i].position.x, cars[i].position.z, 8);
    }
    const cam = ctx.camera, w = e?.weather ?? '';
    this.frustum.setFromProjectionMatrix(this.pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), cam.coordinateSystem);
    flock.update(dt, me, (e?.night ?? 0) < 0.6 && !/storm|rain|snow/.test(w), this.people);
    this.group.visible = !S.interiors?.inside || walkedStreet.full;
    if (this.group.visible) this.view?.draw(flock.birds, cam);
  }

  stats() {
    const B = this.view?.batch, n = B && this.group.visible ? B.count : 0;
    return { birds: this.flock.birds.length, drawCalls: n ? 1 : 0, triangles: n * (B?.tris ?? 0) };
  }
}

let life: Wildlife | undefined;
const off = (ctx: Ctx) => ctx.config.params.get('wildlife') === 'off';

function serveTrunks() {
  const app = cut.engine?.app, file = app?.world?.trunks;
  if (typeof file !== 'string' || typeof app.get !== 'function') return;
  const notes = (cut.notes.trunks = { trees: 0, found: 0, missed: 0 });
  drawnElsewhere.measure = () => null;
  (async () => {
    const T = new BakedTrunks(await unzip(await (await app.get(file)).arrayBuffer()));
    notes.trees = T.count;
    drawnElsewhere.measure = (t) => { const b = T.bark(t); if (b) notes.found++; else notes.missed++; return b; };
    (globalThis as Any).__trunks = T;
  })().catch((e) => { drawnElsewhere.measure = undefined; console.warn('wildlife: no trunk shapes', e); });
}

let waiting = false;
function join() {
  const I = (globalThis as Any).__inlight;
  if (!waiting || !I) return;
  waiting = false;
  routeWildlife(cut.ctx!, I, cut.ctx!.services.env);
}

export const lane: Lane = {
  open(ctx) { if (!off(ctx)) drawnElsewhere.measure = () => null; },
  start(ctx) {
    if (off(ctx)) return;
    drawnElsewhere.measure = undefined;
    serveTrunks();
    waiting = ctx.config.params.get('wildlifestreet') !== 'off';
    join();
  },
  lateUpdate() { if (waiting) join(); },
  parts: {
    nature: {
      async init(ctx) {
        const nature: Any = ctx.services.nature;
        if (!nature || off(ctx)) return;
        const model = makeModel(ctx.config.quality !== 'low'), d = await thingsData(ctx), t0 = performance.now();
        const L = (life = new Wildlife(ctx, d, model)), stats = nature.stats;
        L.notes.setupMs = Math.round((performance.now() - t0) * 10) / 10;
        nature.startle = (x: number, z: number, r?: number) => L.startle(x, z, r);
        nature.stats = () => ({ ...stats(), ...L.stats() });
        cut.notes.wildlife = L.notes;
        (globalThis as Any).__wildlife = L;
      },
      update(dt) { life?.update(dt); },
    },
  },
};
