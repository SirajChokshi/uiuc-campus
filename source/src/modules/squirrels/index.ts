import { street as walkedStreet } from '../../core/hillclimb/walkin-street.ts';
import * as THREE from 'three/webgpu';
import type { Polygon, Road } from '../../core/data.ts';
import { SpatialHash, boundsOf, inPolygon } from '../../core/geo.ts';
import { GROUP } from '../../core/physics.ts';
import { defineModule, type Ctx } from '../../core/types.ts';
import type { TreeInfo } from '../nature/api.ts';
import type { SquirrelInfo } from './api.ts';
import { buildModel, type Built } from './build.ts';
import { findHaunt, inHaunt } from './habitat.ts';
import { livableGround } from './census.ts';
import type { Interaction } from '../../core/interactions.ts';
import { Manners, OFFER_PRIORITY, OFFER_RADIUS } from './offer.ts';
import { Poser } from './pose.ts';
import { Colony, type Habitat, type Mover, type Player, type Squirrel, type Tree } from './sim.ts';
import { barkAt, barkTop } from './bark.ts';
import { Trunks } from './trunks.ts';
import { SquirrelView, type Drawn } from './view.ts';
import { calmAnimals } from './peaceful-groups/calm.ts';

const MAX = 20;
const SOFT = /grass|lawn|turf|meadow|dirt|soil|earth|mulch|moss|leaf|leaves|terrain|forest/;
const BARE: Record<string, number> = { oak: 0.24, maple: 0.24, elm: 0.26, ginkgo: 0.22, locust: 0.3, pine: 0.2, redbud: 0.3, cypress: 0.16, spruce: 0.05 };
const UP = new THREE.Vector3(0, 1, 0);

interface Live extends Drawn { s: Squirrel; wait: number; fresh: boolean; off: THREE.Vector3; lag: THREE.Quaternion; was: boolean; slide: number; up: THREE.Quaternion; strides: number; chew: number; gx: number; gz: number }

function buildOffThread(skipped: number): Promise<Built> {
  return new Promise((done) => {
    let w: Worker;
    const here = () => setTimeout(() => done(buildModel(1)), 0);
    try { w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }); } catch { here(); return; }
    w.onmessage = (e: MessageEvent<Built>) => { w.terminate(); done(e.data); };
    w.onerror = (e) => { e.preventDefault(); w.terminate(); console.warn('squirrels: worker failed', e.message); here(); };
    w.postMessage(skipped);
  });
}

class Squirrels {
  readonly colony: Colony;
  view: SquirrelView | null = null;
  readonly ready: Promise<void>;
  private ctx: Ctx;
  private live = new Map<Squirrel, Live>();
  private drawn: Live[] = [];
  private trunks: Trunks | null = null;
  private haunt: ReturnType<typeof findHaunt>;
  private trees = new Map<string, Tree>();
  private water = new SpatialHash<Polygon>(64);
  private lastWater: Polygon | null = null;
  private frustum = new THREE.Frustum(); private pm = new THREE.Matrix4(); private ball = new THREE.Sphere(new THREE.Vector3(), 1.2);
  private me: Player = { x: 0, y: 0, z: 0, vx: 0, vz: 0, foot: true, yaw: 0 };
  private senseIn = 0; private cpu = 0; private glance = 0;
  private rnd: () => number;
  private m4 = new THREE.Matrix4(); private ax = new THREE.Vector3(); private ay = new THREE.Vector3(); private az = new THREE.Vector3();

  constructor(ctx: Ctx, model: Promise<Built>) {
    this.ctx = ctx;
    this.rnd = ctx.rng('squirrels.look');
    this.haunt = findHaunt(ctx.data);
    for (const a of ctx.data.areas ?? []) if (a.kind === 'water' && a.polygon?.[0]?.length) this.water.insert(a.polygon, boundsOf(a.polygon[0]));
    this.colony = new Colony(this.habitat(), ctx.rng('squirrels'), MAX, {
      flick: (s, n, a) => this.live.get(s)?.poser.flick(n, a),
      dirt: (s) => {
        if (this.far(s) < 7 && this.rnd() < 0.5) this.sound('step_dirt', s, 0.12, 1.5);
      },
      chatter: (s) => { if (this.far(s) < 14) this.sound(this.soft(s.x, s.z) ? 'scuff_soft' : 'scuff_hard', s, 0.25, 1.7); },
      beg: (s) => { this.live.get(s)?.poser.flick(2, 0.7); this.sound(this.rustle(s), s, 0.18, 1.5); ctx.events.emit('squirrel:beg', { squirrel: s }); },
      land: (k) => {
        const soft = this.soft(k.x, k.z);
        this.sound(soft ? 'step_grass' : 'step_concrete', k, soft ? 0.3 : 0.18, soft ? 1.6 : 2.2, true);
      },
      dodge: (s) => { if (this.far(s) < 14) this.sound('scuff_soft', s, 0.3, 1.6); },
      fed: (s) => {
        this.live.get(s)?.poser.flick(2, 0.8);
        this.sound('eat', s, 0.35, 1.7, true);
        ctx.input.rumble?.(0.15, 80);
        ctx.events.emit('squirrel:fed', { squirrel: s, x: s.x, y: s.y, z: s.z });
      },
    });
    this.ready = model.then((m) => {
      this.view = new SquirrelView(m, ctx.config.quality, MAX + 4, ctx.services.env?.uniforms);
      ctx.scene.add(this.view.group);
    }).catch((e) => console.warn(e));
  }

  boldAt(x: number, z: number) { return inHaunt(this.haunt, x, z); }

  private far(p: { x: number; z: number }) { return Math.hypot(p.x - this.me.x, p.z - this.me.z); }
  private soft(x: number, z: number) { const k = this.ctx.services.world?.surfaceAt(x, z, this.ctx.geo.height(x, z)); return k === undefined || SOFT.test(k); }
  private rustle(s: Squirrel) { return s.onTree ? 'step_wood' : this.soft(s.x, s.z) ? 'step_grass' : 'step_concrete'; }
  private quiet = 0;
  private sound(name: string, p: { x: number; y: number; z: number }, volume: number, pitch: number, urgent = false) {
    const A = this.ctx.services.audio;
    if (!A || (!urgent && this.ctx.time < this.quiet)) return;
    this.quiet = this.ctx.time + 0.18;
    A.play(name, { at: { x: p.x, y: p.y, z: p.z }, volume: volume * (0.8 + 0.4 * this.rnd()), pitch: pitch * (0.9 + 0.2 * this.rnd()) });
  }

  private tree(t: TreeInfo): Tree {
    let o = this.trees.get(t.id);
    if (!o) {
      const bare = t.height * (BARE[t.species] ?? (t.evergreen ? 0.1 : 0.22));
      this.trees.set(t.id, (o = { id: t.id, x: t.x, y: t.y, z: t.z, trunk: t.trunk, height: t.height, top: Math.min(bare * 0.95, 4.5) }));
    }
    return o;
  }

  private habitat(): Habitat {
    const { geo, services: S, physics } = this.ctx;
    const ground = (x: number, z: number) => {
      const t = geo.height(x, z), g = S.world?.groundY(x, z, t);
      return g !== undefined && Number.isFinite(g) && Math.abs(g - t) < 1.5 ? g : t;
    };
    const b = this.ctx.data.manifest.bounds;
    const wet = (x: number, z: number) => {
      if (this.lastWater && inPolygon(this.lastWater, x, z)) return true;
      for (const w of this.water.at(x, z) ?? []) if (inPolygon(w, x, z)) { this.lastWater = w; return true; }
      return false;
    };
    const road = (r: Road) => r.kind !== 'footway' && r.kind !== 'path' && r.kind !== 'cycleway' && r.kind !== 'service' && !r.tunnel && !r.bridge;
    const main = (r: Road) => (r.kind === 'primary' || r.kind === 'secondary' || r.kind === 'tertiary') && !r.tunnel;
    const walk = (r: Road) => (r.kind === 'footway' || r.kind === 'path' || r.kind === 'cycleway') && !r.tunnel && !r.bridge;
    const crossable = (r: Road) => walk(r) || (r.kind === 'residential' && !r.tunnel && !r.bridge);
    const trunks = (this.trunks = new Trunks(this.ctx.scene)), known = new Map<Tree, number>(), guess = new Map<Tree, number>();
    const from = { x: 0, y: 0, z: 0 }, dir = { x: 0, y: 0, z: 0 };
    return {
      ground,
      open: (x, z) => {
        return x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ && !geo.buildingAt(x, z) && !wet(x, z);
      },
      road: (x, z) => { const h = geo.nearestRoad(x, z, 16, road); return !!h && h.dist < h.road.width / 2 + 0.5; },
      soft: (x, z) => this.soft(x, z),
      trees: (x, z, r) => (S.nature?.treesNear(x, z, r) ?? []).map((t) => this.tree(t)),
      paths: (x, z, r) => geo.roadsNear(x, z, r, crossable).slice(0, 12).map((h) => ({ x: h.x, z: h.z, dx: h.dx, dz: h.dz, width: h.road.width, road: h.road.kind === 'residential' })),
      bold: (x, z) => this.boldAt(x, z),
      nearBold: (x, z, r) => !!this.haunt && Math.hypot(x - this.haunt.x, z - this.haunt.z) < this.haunt.r + r,
      livable: livableGround(this.ctx.data, (x, z) => { const h = geo.nearestRoad(x, z, 30, main); return h ? h.dist - h.road.width / 2 : Infinity; }),
      clear: (ax, az, bx, bz) => {
        const d = Math.hypot(bx - ax, bz - az);
        if (d < 0.3) return true;
        from.x = ax; from.z = az; from.y = ground(ax, az) + 0.2;
        const dy = ground(bx, bz) + 0.2 - from.y, l = Math.hypot(d, dy);
        dir.x = (bx - ax) / l; dir.y = dy / l; dir.z = (bz - az) / l;
        return !physics.raycast(from, dir, l, GROUP.static | GROUP.prop);
      },
      seen: (x, y, z) => { this.ball.center.set(x, y, z); return this.frustum.intersectsSphere(this.ball); },
      trunk: (t) => {
        let k = known.get(t);
        if (k === undefined) {
          let r = guess.get(t);
          if (r === undefined) {
            from.x = t.x + 2.5; from.y = t.y + 1; from.z = t.z; dir.x = -1; dir.y = 0; dir.z = 0;
            const hit = physics.raycast(from, dir, 2.5, GROUP.static);
            r = hit?.tag?.kind === 'tree' && hit.tag.id === t.id ? 2.5 - hit.dist : t.trunk;
            if (hit) guess.set(t, r);
          }
          t.bark = trunks.measure(t, r, this.forced);
          if (t.bark === null) return r;
          if (t.bark) t.top = Math.max(1, Math.min(t.top, barkTop(t.bark)));
          guess.delete(t);
          known.set(t, (k = t.bark ? barkAt(t.bark, 0.5, 0, { x: 0, z: 0, r: 0 }).r : r));
        }
        return k;
      },
    };
  }

  listen() {
    const { ctx } = this, E = ctx.events;
    E.on('player:teleport', () => { this.colony.reset(); this.manners.reset(); });
    E.on('player:attack', (e) => this.colony.swat(e.x, e.z));
    E.on('vehicle:horn', (e) => this.colony.startle(e.vehicle.position.x, e.vehicle.position.z, 20));
    E.on('vehicle:crash', (e) => { if (e.force > 3) this.colony.startle(e.x, e.z, 25); });
    E.on('player:land', (e) => { const p = ctx.services.player?.position; if (p && e.speed > 4) this.colony.startle(p.x, p.z, 6); });
    E.on('ped:react', (e) => { if (e.reaction === 'talk') this.manners.talking(e.ped ?? null, ctx.time); });
    this.offer = {
      label: 'Toss a nut to the squirrel',
      at: () => this.colony.beggar()?.position ?? { x: 1e9, y: 0, z: 1e9 },
      radius: OFFER_RADIUS, priority: OFFER_PRIORITY,
      enabled: () => !!this.offered(),
      run: () => this.feed(),
    };
    ctx.interactions.add(this.offer);
  }

  private manners = new Manners();
  private offer: Interaction | null = null;
  private talker = false;
  private offered(): Squirrel | null {
    const { ctx } = this;
    return this.view && this.manners.clear(ctx.time) && !ctx.services.activities?.active ? this.colony.beggar() : null;
  }

  private feed() {
    const s = this.offered(), p = this.ctx.services.player;
    if (!s || !p) return;
    const to = this.colony.aim(s), ch = p.character;
    let dx = to.x - p.position.x, dz = to.z - p.position.z, delay = 0.05;
    const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
    let reach = 0.3;
    const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
    if (ch?.oneShot && dx * fx + dz * fz > 0 && ch.oneShot('handoff', { seconds: 0.8, upper: true }) > 0) { delay = 0.32; reach = 0.42; dx = fx; dz = fz; }
    if (ch?.lookAt) { ch.lookAt(() => (s.gone ? null : s.position)); this.glance = 3.5; }
    this.live.get(s)?.poser.flick(1, 0.6);
    this.sound('cloth', { x: p.position.x, y: p.position.y + 1, z: p.position.z }, 0.5, 1.3, true);
    this.ctx.input.rumble?.(0.1, 50);
    this.colony.toss({ x: p.position.x + dx * reach, y: p.position.y + 1.05, z: p.position.z + dz * reach }, to, true, delay, s);
  }

  private traffic() {
    const S = this.ctx.services, out = this.colony.movers, L = this.colony.list;
    out.length = 0;
    if (!L.length) return;
    for (let i = 0; i < this.people.length; i++) out.push(this.people[i]);
    let n = 0;
    const all = S.vehicles?.all;
    for (let i = 0; all && i < all.length; i++) {
      const v = all[i], sp = v.speed;
      if (sp > -0.4 && sp < 0.4) continue;
      const reach = 20 + Math.abs(sp) * 1.6;
      let near = false;
      for (let j = 0; j < L.length && !near; j++) { const q = L[j].position; near = Math.abs(v.position.x - q.x) < reach && Math.abs(v.position.z - q.z) < reach; }
      if (!near) continue;
      const m = (this.cars[n] ??= { x: 0, z: 0, vx: 0, vz: 0, kind: 'car' }); n++;
      m.fx = -Math.sin(v.yaw); m.fz = -Math.cos(v.yaw);
      m.x = v.position.x; m.z = v.position.z; m.vx = m.fx * sp; m.vz = m.fz * sp;
      m.kind = v.kind === 'bike' || v.kind === 'scooter' ? 'bike' : 'car'; m.hw = v.size.x / 2; m.hl = v.size.z / 2;
      out.push(m);
    }
    const pl = S.player, sp = Math.hypot(this.me.vx, this.me.vz);
    if (!pl.vehicle && pl.mode !== 'locked' && sp > (pl.mode === 'foot' && !this.riding() ? 9 : 1)) {
      const m = (this.cars[n] ??= { x: 0, z: 0, vx: 0, vz: 0, kind: 'bike' });
      Object.assign(m, { x: this.me.x, z: this.me.z, vx: this.me.vx, vz: this.me.vz, kind: 'bike', fx: this.me.vx / sp, fz: this.me.vz / sp, hw: 0.35, hl: 0.5 });
      out.push(m);
    }
  }
  private riding() { return !!(this.ctx.services as { skate?: { riding?: boolean } }).skate?.riding; }
  private cars: Mover[] = []; private people: Mover[] = [];

  private gather() {
    const S = this.ctx.services, p = this.me, out = this.people, peds = S.pedestrians;
    this.talker = false; out.length = 0;
    if (!peds) return;
    if (this.colony.visiting()) for (const o of peds.near(p.x, p.z, 5)) if (o.reaction === 'talk') this.talker = true;
    let n = 0;
    for (const s of this.colony.list) {
      if (s.onTree || this.far(s) > (s.bold ? 25 : 60)) continue;
      const by = peds.near(s.x, s.z, s.bold ? 4 : 11);
      for (let i = 0; i < by.length; i++) {
        const o = by[i], v = o.velocity;
        if (!v) continue;
        const m = (this.walkers[n++] ??= { x: 0, z: 0, vx: 0, vz: 0, kind: 'person' });
        m.x = o.position.x; m.z = o.position.z; m.vx = v.x; m.vz = v.z;
        out.push(m);
      }
    }
  }
  private walkers: Mover[] = [];

  update(dt: number) {
    const { ctx, colony } = this, S = ctx.services, pl = S.player;
    if (!pl || !this.view || dt <= 0) return;
    const t0 = performance.now();
    const shown = !S.interiors?.inside || walkedStreet.full, view = this.view;
    view.group.visible = shown;
    if (!shown) return;
    const m = this.me;
    m.x = pl.position.x; m.y = pl.position.y; m.z = pl.position.z; m.vx = pl.velocity.x; m.vz = pl.velocity.z; m.foot = pl.mode === 'foot' && !pl.dead && !this.riding(); m.yaw = pl.cameraYaw;
    const env = S.env;
    if (env) colony.activity = env.night > 0.7 || env.weather === 'storm' || env.weather === 'rain' ? 0 : env.night > 0.45 ? 0.6 : 1;
    const cam = ctx.camera;
    this.idle += dt;
    if (!colony.list.length && !colony.snacks.length && !colony.pending && this.idle < 0.5 && Math.abs(m.x - colony.player.x) < 20 && Math.abs(m.z - colony.player.z) < 20) return;
    dt = this.idle; this.idle = 0;
    this.frustum.setFromProjectionMatrix(this.pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), cam.coordinateSystem);
    if ((this.senseIn -= dt) <= 0) { this.senseIn = 0.25; this.gather(); }
    this.trunks?.frame();
    this.traffic();
    const active = ctx.interactions.active;
    let other = walkedStreet.full;
    for (let i = 0; i < active.length; i++) if (active[i].action === 'interact') { other = active[i].item !== this.offer; break; }
    this.manners.update(ctx.time, m, other, ctx.input.pressed('interact'), this.talker);
    if (this.glance > 0 && (this.glance -= dt) <= 0) pl.character?.lookAt?.(null);
    colony.update(dt, m);

    this.drawn.length = 0;
    const far = view.tier.far;
    for (let i = 0; i < colony.list.length; i++) {
      const s = colony.list[i];
      let L = this.live.get(s);
      if (!L) {
        L = { s, x: s.x, y: s.y, z: s.z, yaw: s.yaw, orient: new THREE.Quaternion(), size: s.size, poser: new Poser(this.rnd()), alpha: s.alpha, fox: s.kind === 'fox' ? 1 : this.rnd() * 0.2, tone: s.tone, wait: 0, fresh: true, off: new THREE.Vector3(), lag: new THREE.Quaternion(), up: new THREE.Quaternion(), was: s.onTree, slide: 0, strides: 0, chew: 1, gx: NaN, gz: NaN };
        this.live.set(s, L);
      }
      L.wait += dt;
      this.drawn.push(L);
      this.ball.center.set(s.x, s.y + 0.1, s.z);
      const d = this.ball.center.distanceTo(cam.position);
      if (!this.forced && (d > far + 6 || (d > 6 && !this.frustum.intersectsSphere(this.ball)))) { L.was = s.onTree; L.slide = 0; L.x = s.x; L.y = s.y; L.z = s.z; continue; }
      this.place(L, dt);
      const still = s.speed === 0 && L.poser.move < 0.05 && s.age > 0.6;
      if (L.fresh || L.wait >= (d > 30 ? 0.12 : d > 16 ? (still ? 0.1 : 0.06) : still ? (d > 8 ? 0.06 : 0.03) : 0)) {
        colony.controls(s, L.poser.want);
        L.poser.foodSize = s.food;
        const pose = L.poser, step = Math.min(L.wait, 0.25);
        if (L.fresh || L.wait > 0.4) pose.snap();
        pose.track(L.x, L.z, L.yaw, L.size, !s.onTree && L.slide <= 0 && d < 18);
        L.fresh = false;
        pose.update(step);
        L.wait = 0;
        if (d < 9) this.foley(L);
      }
    }
    if (this.live.size > colony.list.length || (this.sweep -= dt) < 0) { this.sweep = 10; for (const s of this.live.keys()) if (s.gone || !colony.list.includes(s)) this.live.delete(s); }
    this.spent = performance.now() - t0;
  }
  private spent = 0; private idle = 0; private sweep = 10;
  forced = false;

  private foley(L: Live) {
    const s = L.s, P = L.poser;
    if (P.strides !== L.strides) {
      L.strides = P.strides;
      if (s.speed > 1 && this.rnd() < 0.5) this.sound(this.rustle(s), s, s.onTree ? 0.06 : 0.1, 1.7);
    }
    if (s.state === 'eat' && P.time > L.chew) { L.chew = P.time + 2.5 + this.rnd() * 3; if (this.far(s) < 4) this.sound('eat', s, 0.15, 1.8); }
  }

  private place(L: Live, dt: number) {
    const s = L.s, { m4 } = this;
    if (s.onTree !== L.was) { L.was = s.onTree; L.off.set(L.x - s.x, L.y - s.y, L.z - s.z); L.lag.copy(L.orient); L.slide = 1; }
    L.x = s.x; L.y = s.y; L.z = s.z; L.yaw = s.yaw; L.alpha = s.alpha;
    if (s.onTree) {
      const c = Math.cos(s.ang), n = Math.sin(s.ang), up = Math.cos(s.climbDir), side = Math.sin(s.climbDir);
      this.ay.set(c, 0, n);
      this.az.set(n * side, -up, -c * side).normalize();
      this.ax.crossVectors(this.ay, this.az);
      L.orient.setFromRotationMatrix(m4.makeBasis(this.ax, this.ay, this.az));
    } else {
      L.orient.setFromAxisAngle(UP, s.yaw);
      if (s.x !== L.gx || s.z !== L.gz) {
        L.gx = s.x; L.gz = s.z;
        const geo = this.ctx.geo, e = 0.5, gx = geo.height(s.x + e, s.z) - geo.height(s.x - e, s.z), gz = geo.height(s.x, s.z + e) - geo.height(s.x, s.z - e);
        L.up.setFromUnitVectors(UP, this.ay.set(-gx, 1, -gz).normalize());
      }
      L.orient.premultiply(L.up);
    }
    if (L.slide > 0) {
      L.slide = Math.max(0, L.slide - dt * 5);
      const k = L.slide * L.slide * (3 - 2 * L.slide);
      L.x += L.off.x * k; L.y += L.off.y * k; L.z += L.off.z * k;
      L.orient.slerp(L.lag, k);
    }
  }

  draw() {
    if (!this.view?.group.visible) return;
    const t0 = performance.now();
    this.view.sync(this.drawn, this.ctx.camera, this.colony.snacks);
    if (this.spent) { this.cpu += (this.spent + performance.now() - t0 - this.cpu) * 0.05; this.spent = 0; }
  }

  stats() {
    const v = this.view;
    return { count: this.colony.list.length, drawn: v?.drawn ?? 0, drawCalls: v?.drawCalls ?? 0, triangles: v?.triangles ?? 0, cpuMs: this.cpu };
  }
  near(x: number, z: number, r: number): SquirrelInfo[] { return this.colony.near(x, z, r); }
}

let sq: Squirrels, model: Promise<Built>;

export default defineModule({
  name: 'squirrels',
  order: 86,
  init(ctx) {
    calmAnimals(ctx.events);
    model = buildOffThread(ctx.config.quality === 'low' ? 1 : 0);
    ctx.services.squirrels = {
      near: (x, z, r) => sq?.near(x, z, r) ?? [],
      boldAt: (x, z) => sq?.boldAt(x, z) ?? false,
      toss: (from, to) => { sq?.colony.toss(from, to, true); },
      startle: (x, z, r = 12) => sq?.colony.startle(x, z, r),
      stats: () => sq?.stats() ?? { count: 0, drawn: 0, drawCalls: 0, triangles: 0, cpuMs: 0 },
    };
  },
  start(ctx) {
    sq = new Squirrels(ctx, model);
    sq.listen();
    if (ctx.config.capture) (globalThis as { __squirrels?: Squirrels }).__squirrels = sq;
  },
  update(dt) { sq.update(dt); },
  lateUpdate() { sq.draw(); },
});
