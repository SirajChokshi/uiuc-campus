import * as THREE from 'three/webgpu';
import type { V3 } from '../../../../core/physics.ts';
import type { FireBurst, RGB, SmokeBurst } from '../api.ts';
import { FireBatch } from '../batch.ts';
import { driveKind, type DriveKind } from '../drive/owners.ts';
import { Bodies, BodyState, PATCHES, staysLow } from '../flames/body.ts';
import { leanOf } from '../flames/layout.ts';
import { FUELS } from '../fuels.ts';
import type { FireLayer, FireWorld, LiveFire, LivePatch } from '../layer.ts';
import { TILES, WISPS, puffAtlas } from './atlas.ts';
import { Cover } from './cover.ts';
import { Hull } from './hull.ts';
import { VECS, smokeMaterial, trim } from './material.ts';
import { PuffPool } from './pool.ts';
import { Tips, flamesOf } from './tips.ts';

const POOL = 400, SOURCES = 32, SHADED = 24, PATHS = 64;
const TAU = Math.PI * 2;
const ORDER = 20.5;
const FRONT = 21.5;

const sat = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a: number, b: number, v: number) => { const t = sat((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const fin = (v: number | undefined, d: number) => (v !== undefined && Number.isFinite(v) ? v : d);

interface Source {
  id: number; live: boolean; seen: boolean; warmed: boolean; puffs: number;
  smoke: number; steam: number; phase: number; turn: number;
  x: number; y: number; z: number; keep: number; clear: number; ending: number; surge: number; hidden: boolean; known: boolean; trail: number; mist: number; next: number; weight: number; steamWeight: number;
  cx: number; cz: number; extent: number; body: BodyState; nroots: number; dry: boolean; heavy: number; grown: number; tall: number; pan: number; burst: boolean; drive: DriveKind | null; placed: boolean; wheels: Float32Array; lx: number; lz: number; mx: number; my: number; mz: number; wet: number; soaked: number;
  fire: LiveFire | null; hull: Hull; speed: number; lit: boolean; tips: Tips; tip: number;
}

const source = (): Source => ({
  id: -1, live: false, seen: false, warmed: false, puffs: 0, smoke: 0, steam: 0, phase: 0, turn: 0,
  x: 0, y: 0, z: 0, keep: 1, clear: 0, ending: 0, surge: 0, hidden: false, known: false, trail: 0, mist: 0, next: 0, weight: 0, steamWeight: 0,
  cx: 0, cz: 0, extent: 0.5, body: new BodyState(), nroots: 0, dry: false, heavy: 0, grown: 0, tall: 0, pan: 0, burst: false, drive: null, placed: false, wheels: new Float32Array(PATHS), lx: 0, lz: 0, mx: 0, my: 0, mz: 0, wet: 0, soaked: 0, fire: null, hull: new Hull(), speed: 0, lit: false, tips: new Tips(), tip: 0,
});

function smokeOf(q: LivePatch) {
  if (q.smoke <= 0) return 0;
  const a = q.shape === 'seam' ? Math.max(q.width * q.length, Math.max(q.width, q.length) * 0.3) : q.width * q.length;
  return q.smoke * Math.sqrt(a) * (0.5 + q.height * (q.shape === 'opening' ? 0.6 : 1.2));
}
const lingerOf = (f: LiveFire) => Math.min(2.5, Math.max(0.05, fin(f.spec.linger, 1)));
const lightness = (soot: number) => 0.07 + 0.6 * Math.pow(1 - soot, 1.7);

class Smoke implements FireLayer {
  readonly meshes: THREE.Mesh[];
  readonly textures: THREE.Texture[] = [];
  readonly pool: PuffPool;
  private batch: FireBatch;
  private front: FireBatch;
  private srcs = Array.from({ length: SOURCES }, source);
  private frustum = new THREE.Frustum();
  private clip = new THREE.Matrix4();
  private sphere = new THREE.Sphere();
  private skip = new Uint8Array(8);
  private cursor = 0;
  private travel = 0;
  private bodies = new Bodies();
  private lean = { x: 0, y: 0, z: 0 };
  private placed = false;
  private dx = 0; private dy = 0; private dz = 0;
  private held = { x: 0, z: 0 };
  private cover = new Cover();
  private shown = new Float32Array(0);
  private dt = 0;
  private flames: THREE.Mesh | null = null;

  constructor(w: FireWorld) {
    const cell = w.quality === 'low' ? 64 : w.quality === 'medium' ? 96 : 128;
    this.pool = new PuffPool(Math.round(POOL * Math.max(0.5, w.density)));
    const atlas = puffAtlas(cell);
    this.textures.push(atlas.shape);
    this.shown = new Float32Array(this.pool.max);
    const m = smokeMaterial(w, atlas);
    this.batch = new FireBatch('smoke', m, this.pool.max, VECS, ORDER);
    const mf = smokeMaterial(w, atlas);
    this.front = new FireBatch('smoke-front', mf, this.pool.max, VECS, FRONT);
    this.meshes = [this.batch.mesh, this.front.mesh];
    for (const o of this.meshes) trim(o.geometry, atlas.outline);
  }

  join(layers: readonly FireLayer[]) { this.flames = flamesOf(layers); }

  prepare() { for (const t of this.textures) if (t.version === 0) t.needsUpdate = true; }

  private sourceOf(id: number) {
    for (let i = 0; i < SOURCES; i++) if (this.srcs[i].live && this.srcs[i].id === id) return i;
    return -1;
  }

  private adopt(f: LiveFire) {
    for (let i = 0; i < SOURCES; i++) {
      const s = this.srcs[i];
      if (s.live) continue;
      s.id = f.id; s.live = true; s.warmed = false; s.puffs = 0; s.smoke = 0.8; s.steam = 0.6;
      s.phase = f.seed * TAU; s.turn = f.seed * 9; s.x = f.x; s.y = f.y; s.z = f.z;
      s.body.fresh = true; s.body.join.fill(0); s.body.tongue.fill(0); s.drive = driveKind(f.spec); s.wheels.fill(0.5); s.burst = false; s.wet = s.soaked = 0; s.known = false; s.trail = s.mist = 0.5; s.hidden = false; s.keep = 1; s.clear = f.clear; s.ending = 0; s.surge = 0; s.fire = f; s.hull.on = false; s.speed = 0; s.lit = false; s.tips.count = 0; s.tip = 0;
      return i;
    }
    return -1;
  }

  step(dt: number, w: FireWorld) {
    const srcs = this.srcs, pool = this.pool, p = pool.f;
    this.dt += dt;
    for (let i = 0; i < SOURCES; i++) { srcs[i].seen = false; srcs[i].puffs = 0; }
    for (let j = 0; j < pool.count; j++) { const k = pool.src[pool.order[j]]; if (k >= 0) srcs[k].puffs++; }
    for (let i = 0; i < w.fires.length; i++) {
      const f = w.fires[i];
      let k = this.sourceOf(f.id);
      if (k < 0) { if (f.lod <= 0 || (f.smoke < 0.01 && f.steam < 0.01)) continue; k = this.adopt(f); }
      if (k < 0 && !driveKind(f.spec)) {
        for (let j = 0; j < SOURCES; j++) {
          if (!srcs[j].drive) continue;
          for (let e = 0; e < pool.count; e++) if (pool.src[pool.order[e]] === j) pool.kill(pool.order[e]);
          pool.sweep();
          srcs[j].live = false;
          k = this.adopt(f);
          break;
        }
      }
      if (k < 0) continue;
      const s = srcs[k];
      s.seen = true; s.hidden = f.seen === false; s.fire = f; s.clear = sat(fin(f.clear, 0));
      s.keep += ((f.lod > 0 ? 1 : 0) - s.keep) * (1 - Math.exp(-dt * 3));
      if (f.ending) { if (s.ending === 0 && !s.drive) this.loosen(k, f); s.ending += dt; }
      s.dry = !s.drive && !f.ending && f.heat > 0.3 && f.soot > 0.6 && f.douse < 0.05 && f.steam < 0.05 && f.smoke > 0.3;
      this.track(s, f, dt);
      this.measure(s, f, dt, w);
      if (s.hull.on && f.lod > 0) this.lift(k, f, w);
      else if (f.heat < 0.05) s.lit = false;
      if (f.lod > 0) {
        if (!s.warmed || f.prewarm) { s.warmed = true; if (!s.drive && (f.prewarm || (f.age > 0.5 && !f.ending))) this.prewarm(k, f, w); }
        this.emit(k, f, dt, w);
      }
    }
    for (let j = 0; j < pool.count; j++) {
      const i = pool.order[j], k = pool.src[i];
      if (k >= 0 && !srcs[k].seen) pool.kill(i);
      else if (p.fresh[i]) p.fresh[i] = 0;
      else this.move(i, dt, w);
    }
    pool.sweep();
    for (let i = 0; i < SOURCES; i++) {
      const s = srcs[i];
      if (s.live && !s.seen) { s.live = false; s.fire = null; s.id = -1; }
      s.puffs = 0;
    }
    for (let j = 0; j < pool.count; j++) { const k = pool.src[pool.order[j]]; if (k >= 0) srcs[k].puffs++; }
    if (pool.load > 0.85) for (let j = 0; j < pool.count; j++) {
      const i = pool.order[j];
      if (p.age[i] > p.life[i] * 0.5) p.age[i] += dt * 1.5;
    }
    this.shade(w, SHADED);
    w.stats.smoke += pool.count;
  }

  private loosen(k: number, f: LiveFire) {
    const pool = this.pool, p = pool.f, linger = lingerOf(f), least = linger < 0.5 ? 5.5 * linger : Math.min(7, Math.max(4, 5.5 * linger));
    for (let j = 0; j < pool.count; j++) {
      const i = pool.order[j];
      if (pool.src[i] !== k || p.age[i] < 0) continue;
      const t = p.age[i] / p.life[i], left = p.life[i] - p.age[i];
      const want = Math.min(11, Math.max(left, least * (1 - t * 0.6)));
      p.life[i] = want / Math.max(0.05, 1 - t);
      p.age[i] = t * p.life[i];
    }
  }

  private prewarm(k: number, f: LiveFire, w: FireWorld) {
    const pool = this.pool, from = pool.count, span = Math.min(8 * lingerOf(f), 12, f.age), n = Math.ceil(span * 5), h = span / n;
    const travel = this.travel;
    this.travel = 0;
    for (let t = 0; t < n; t++) {
      this.emit(k, f, h, w, span - t * h);
      for (let j = from; j < pool.count; j++) if (pool.alive[pool.order[j]]) this.move(pool.order[j], h, w);
    }
    this.travel = travel;
    pool.sweep();
    for (let j = 0; j < pool.count; j++) if (pool.src[pool.order[j]] === k) this.shadeOne(pool.order[j], w, 1);
  }

  private track(s: Source, f: LiveFire, dt: number) {
    const pose = (f as LiveFire & { pose?: V3 }).pose ?? f;
    const dx = pose.x - s.x, dy = pose.y - s.y, dz = pose.z - s.z, d = Math.hypot(dx, dy, dz);
    const ok = s.known && f.lod > 0 && d < 15 + 60 * dt;
    s.mx = s.my = s.mz = 0;
    if (ok) {
      s.mx = fin(f.vx, 0) * dt; s.my = fin(f.vy, 0) * dt; s.mz = fin(f.vz, 0) * dt;
      if (d > 0.01 && d > Math.hypot(s.mx, s.my, s.mz) * (f.spec.velocity ? 1.5 : 1)) { s.mx = dx; s.my = dy; s.mz = dz; }
      if (d < 0.005) s.mx = s.my = s.mz = 0;
    }
    this.travel = Math.hypot(s.mx, s.my, s.mz);
    s.speed = dt > 0 ? this.travel / dt : 0;
    s.known = f.lod > 0;
    s.x = pose.x; s.y = pose.y; s.z = pose.z;
  }

  private measure(s: Source, f: LiveFire, dt: number, w: FireWorld) {
    let weight = 0, steamWeight = 0, x = 0, z = 0, sum = 0, pan = 0;
    s.heavy = f.fuel === 'vehicle' || f.fuel === 'battery' ? smooth(0.1, 0.25, fin(f.spec.height, 1) - 1) : 0;
    s.placed = false;
    for (let i = 0; i < f.patches.length; i++) if (fin(f.patches[i].spec.smoke, 1) > 0 && this.steamBase(f, f.patches[i]) > 0) { s.placed = true; break; }
    this.placed = s.placed;
    for (let i = 0; i < f.patches.length; i++) {
      const q = f.patches[i], a = Math.sqrt(q.width * q.length), st = this.steamOf(f, q) * a, sm = this.smokeOf(f, q);
      weight += sm; steamWeight += st; pan += st * a;
      const k = sm + st * 0.3;
      x += q.x * k; z += q.z * k; sum += k;
    }
    s.weight = weight; s.steamWeight = steamWeight; s.pan = steamWeight > 0 ? pan / steamWeight : 0;
    if (sum > 1e-4) {
      s.cx = x / sum; s.cz = z / sum;
      let v = 0;
      for (let i = 0; i < f.patches.length; i++) {
        const q = f.patches[i], a = Math.sqrt(q.width * q.length), k = this.smokeOf(f, q) + this.steamOf(f, q) * a * 0.3;
        v += k * ((q.x - s.cx) ** 2 + (q.z - s.cz) ** 2 + (q.width * q.width + q.length * q.length) * 0.08);
      }
      s.extent = Math.max(0.02, Math.sqrt(v / sum) * 1.3);
    } else { s.cx = f.x; s.cz = f.z; s.extent = 0.3; }
    s.nroots = 0; s.tall = f.y + f.height;
    this.bodies.count = 0;
    this.bodies.of.fill(-1);
    if (!s.drive && f.heat > 0.01) {
      this.bodies.find(f, s.body, s.phase, dt);
      for (let i = 0; i < this.bodies.count; i++) if (this.bodies.heat[i] > 0.01) { s.nroots++; s.tall = Math.max(s.tall, this.bodies.y[i] + this.bodies.h[i] * 1.2); }
    }
    s.grown = s.heavy * smooth(0.8, 4, s.extent);
    s.hull.on = false;
    if (!s.drive && !f.ending && s.nroots && f.heat > (s.heavy > 0.3 ? 0.05 : 0.3) && (f.fuel === 'vehicle' || f.fuel === 'battery')) s.hull.measure(f, this.bodies, s.heavy > 0.3);
    s.tips.count = 0;
    if (s.hull.on && s.heavy > 0.3) s.tips.find(f, s.hull, this.bodies, this.flames?.visible && !f.prewarm ? this.flames : null, s.mx, s.my, s.mz);
    leanOf(f, w, this.lean);
    s.lx = this.lean.x; s.lz = this.lean.z;
  }

  private lift(k: number, f: LiveFire, w: FireWorld) {
    const s = this.srcs[k], H = s.hull, pool = this.pool, p = pool.f, r = w.rand;
    const first = !s.lit, dry = f.douse < 0.05, heavy = s.heavy > 0.3;
    s.lit = true;
    let n = 0;
    for (let j = 0; j < pool.count; j++) {
      const i = pool.order[j], own = pool.src[i] === k;
      if (!pool.alive[i] || (own ? !first : pool.src[i] >= 0 || !p.loose[i])) continue;
      if (!H.near(p.x[i], p.z[i], own ? 1 : 2.5) || p.y[i] > H.foot + 4) continue;
      if (p.steam[i] > 0.5 || p.soot[i] < 0.5) {
        if (!dry || f.steam > 0.05) continue;
        if (p.alpha[i] < 0.05) pool.kill(i);
        else {
          p.a[i] = p.alpha[i] * 1.1; p.s0[i] = p.s1[i] = p.size[i];
          p.fade[i] = 0.01; p.age[i] = 0.3; p.life[i] = 0.6; p.loose[i] = 0;
        }
        continue;
      }
      if (p.alpha[i] > 0.05 && p.age[i] > 0.1) {
        p.vy[i] = Math.max(p.vy[i], 3); p.vx[i] *= 0.3; p.vz[i] *= 0.3;
        p.rise[i] = Math.max(p.rise[i], 2.5);
        p.low[i] = heavy ? H.roof - 0.1 : H.foot - 0.3;
        p.root[i] = Math.max(p.root[i], p.y[i] - p.size[i] * 0.5);
        p.loose[i] = 0;
        pool.src[i] = k;
        continue;
      }
      if (!own && ++n > 6) { pool.kill(i); continue; }
      if (!own && p.age[i] >= 0 && n > 3) { pool.kill(i); continue; }
      const t = this.tongueOf(r());
      if (t < 0) continue;
      const B = this.bodies, size = Math.min(p.s0[i], heavy ? 2.6 : 1.8);
      H.hold(B.x[t] + (r() - 0.5) * B.wide[t] * 0.6, B.z[t] + (r() - 0.5) * B.wide[t] * 0.6, 0.3, this.held);
      const low = heavy ? Math.min(H.roof, B.y[t] + 0.2) - 0.15 : H.foot - 0.2;
      p.x[i] = this.held.x; p.z[i] = this.held.z;
      p.y[i] = Math.min(p.ceiling[i] - 0.2, Math.max(low + 0.4, B.y[t] + B.h[t] * (heavy ? 0.3 : 0.6)) + (n % 6) * 0.2);
      p.y0[i] = p.y[i];
      p.low[i] = low; p.root[i] = Math.max(low, B.y[t] + B.h[t] * (heavy ? 0.1 : 0.3));
      p.tall[i] = B.h[t] * 1.2;
      p.s0[i] = size; p.s1[i] = size * 2.2; p.size[i] = size;
      p.vx[i] = f.vx * 0.25; p.vy[i] = 0.8; p.vz[i] = f.vz * 0.25;
      p.ox[i] *= 2; p.oz[i] *= 2;
      p.rise[i] = Math.max(p.rise[i], 2.8);
      p.stretch[i] = 0.25; p.taper[i] = 0.8; p.tear[i] = 0.5; p.loose[i] = 0;
      p.kx[i] = p.x[i]; p.kz[i] = p.z[i]; p.slope[i] = heavy && s.speed < 1 ? 0.5 : 0;
      p.glow[i] = Math.min(p.glow[i], 0.2);
      p.ahead[i] = -1;
      if (p.age[i] < 0) p.age[i] = -0.1 * (n % 3);
      pool.src[i] = k;
      this.color(i, Math.max(p.soot[i], f.soot), null, false, f.fuel === 'battery', r());
    }
  }

  private tongueOf(v: number) {
    const B = this.bodies;
    let sum = 0, tongue = -1;
    for (let t = 0; t < B.count; t++) if (B.heat[t] > 0.01) sum += B.heat[t];
    v *= sum;
    for (let t = 0; t < B.count; t++) {
      if (B.heat[t] <= 0.01) continue;
      tongue = t; v -= B.heat[t];
      if (v <= 0) break;
    }
    return tongue;
  }

  private smokeOf(f: LiveFire, q: LivePatch) { return smokeOf(q) * (f.heat > 0.05 && fin(f.spec.height, 1) > 1.1 ? smooth(0.15, 0.7, q.caught) * (staysLow(q) ? 0.1 : 1) : 1); }

  private emit(k: number, f: LiveFire, dt: number, w: FireWorld, back = 0) {
    const s = this.srcs[k], r = w.rand;
    const speed = back > 0 ? Math.hypot(f.vx, f.vy, f.vz) : dt > 0 ? this.travel / dt : 0;
    this.placed = s.placed;
    if (s.drive) { this.drive(k, f, s.drive, dt, speed, w); return; }
    const detail = (0.45 + 0.55 * f.lod) * (s.hidden ? 0.5 : 1) * Math.sqrt(Math.min(1, w.density)) * (1 - 0.6 * smooth(0.6, 0.95, this.pool.load));
    s.phase += dt * TAU * Math.min(2.5, Math.max(0.6, f.puff));
    const roll = 1 + 0.12 * Math.sin(s.phase) + 0.08 * Math.sin(s.phase * 0.43 + 1);
    const spread = Math.min(1.8, 0.9 + 0.3 * Math.sqrt(s.extent)) + s.grown * 0.7;
    const flare = Math.max(0, f.surge - s.surge);
    s.surge = f.surge;
    const cap = (55 + 9 * Math.min(4, s.extent) + s.grown * 8 - s.heavy * 6) * Math.max(0.6, w.density);
    const room = 1 - smooth(cap * 0.8, cap * 1.1, s.puffs);
    const still = 1 - 0.5 * sat(speed / 8);
    if (s.weight > 1e-4) {
      const amount = Math.sqrt(Math.min(1.5, f.smoke)) * (1 - 0.5 * f.douse);
      const rate = (s.tips.count ? Math.max(5, Math.min(8, s.tips.count * 1.2)) : 6.2 - s.heavy * 1.2) * spread * roll * amount * detail * still * room;
      let first = 0;
      if (!s.burst && f.heat > 0.3 && f.smoke > 0.3) { s.burst = true; if (!back) first = 3 * detail; }
      s.smoke = Math.min(s.smoke + dt * rate + first + (back ? 0 : flare * 2 * detail * room), 10);
      const n = Math.floor(s.smoke);
      s.smoke -= n;
      for (let i = 0; i < n; i++) {
        s.next = (s.next + 0.618034) % 1;
        const q = this.pick(f, s.weight * s.next, false);
        this.lay(k, f, q, false, (n - i - 0.5) / n, dt, back, speed, 0, detail, w);
      }
    }
    const hit = Math.max(0, f.steam - s.wet);
    s.wet = f.steam > s.wet ? f.steam : s.wet + (f.steam - s.wet) * (1 - Math.exp(-dt * 0.2));
    s.soaked = sat(s.soaked + dt * (f.douse > 0.1 ? 0.2 : -0.1));
    if (s.steamWeight > 1e-4) {
      const rate = (s.pan < 0.2 ? 7 : 4) * spread * Math.sqrt(f.steam) * detail * (1 + 0.25 * Math.sin(s.phase * 1.7)) * still * room;
      s.steam = Math.min(s.steam + dt * rate + hit * 10 * detail, 12);
      const n = Math.floor(s.steam);
      s.steam -= n;
      for (let i = 0; i < n; i++) {
        const q = this.pick(f, s.steamWeight * r(), true);
        this.lay(k, f, q, true, (n - i - 0.5) / n, dt, back, speed, 0, detail, w);
      }
    }
    if (speed > 0.5) this.trail(k, f, dt, back, speed, detail, w);
  }

  private drive(k: number, f: LiveFire, kind: DriveKind, dt: number, speed: number, w: FireWorld) {
    if (f.smoke < 0.005 || f.ending) return;
    const s = this.srcs[k], detail = (0.5 + 0.5 * f.lod) * (s.hidden ? 0.5 : 1) * Math.sqrt(w.density) * (1 - 0.7 * smooth(0.5, 0.85, this.pool.load));
    switch (kind) {
      case 'exhaust': {
        const rate = 8 * Math.sqrt(f.smoke) + (speed > 0.5 ? (speed / 0.3) * Math.min(1, 0.6 + f.smoke * 0.6) : 0);
        s.smoke = Math.min(s.smoke + dt * rate, 8);
        const n = Math.floor(s.smoke);
        s.smoke -= n;
        for (let i = 0; i < n; i++) this.lay(k, f, this.pick(f, s.weight * w.rand(), false), false, (n - i - 0.5) / n, dt, 0, speed, 0, 1, w);
        return;
      }
      case 'tyres': {
        const count = Math.min(PATHS, f.patches.length);
        for (let i = 0; i < count; i++) {
          const q = f.patches[i];
          if (q.smoke < 0.02) continue;
          const gap = Math.max(0.4, q.width * 0.8), add = (dt * 5 + this.travel / gap) * Math.sqrt(q.smoke) * detail;
          const was = s.wheels[i], total = was + add, n = Math.floor(total), most = Math.min(n, 12);
          s.wheels[i] = total - n;
          for (let e = 0; e < most; e++) this.lay(k, f, i, false, 1 - (n > most ? (e + 0.5) / most : (e + 1 - was) / add), dt, 0, speed, this.travel > 0 ? gap * (n / most) : 0, 1, w);
        }
        return;
      }
      case 'boost': return;
      default: { const never: never = kind; return never; }
    }
  }

  private drivePuff(k: number, f: LiveFire, q: LivePatch, kind: DriveKind, speed: number, gap: number, w: FireWorld) {
    if (this.pool.load > 0.85) return -1;
    const i = this.pool.add();
    if (i < 0) return -1;
    const p = this.pool.f, r = w.rand, s = this.srcs[k], exhaust = kind === 'exhaust';
    const width = Math.sqrt(q.width * q.length), moving = sat(speed / 10), soot = sat(f.soot);
    const floor = Number.isFinite(f.floor) ? f.floor : q.y - 0.3;
    p.x[i] = q.x - this.dx; p.y[i] = Math.max(floor + 0.05, q.y - this.dy); p.z[i] = q.z - this.dz;
    p.y0[i] = p.y[i]; p.floor[i] = floor; p.ceiling[i] = Number.isFinite(f.ceiling) ? f.ceiling : 1e5;
    const push = exhaust ? 0.7 : 1.2;
    p.vx[i] = f.vx * 0.4 + q.ox * push; p.vy[i] = f.vy * 0.4 + q.oy * push; p.vz[i] = f.vz * 0.4 + q.oz * push;
    s.turn += 2.4;
    p.ox[i] = Math.cos(s.turn) * 0.08; p.oz[i] = Math.sin(s.turn) * 0.08;
    p.drag[i] = 1.6; p.rot[i] = r() * TAU; p.spin[i] = (r() - 0.5) * 0.8;
    p.seed[i] = r(); p.churn[i] = r() * 20;
    p.clear[i] = s.clear; p.fade[i] = 0.05; p.soot[i] = soot;
    p.life[i] = Math.max(0.25, 5.5 * lingerOf(f) * (0.8 + r() * 0.4) * (exhaust ? 1 : 1 - 0.2 * moving));
    const wisp = exhaust ? r() < 0.7 : r() < 0.25;
    p.tile[i] = wisp ? WISPS + Math.floor(r() * (TILES - WISPS)) : Math.floor(r() * WISPS);
    if (exhaust) {
      p.s0[i] = Math.max(0.1, width * 1.2);
      p.s1[i] = Math.max(0.35, (width - 0.04) * 5) * (0.85 + r() * 0.3);
      p.rise[i] = 0.3;
      p.a[i] = 0.1 + 0.22 * sat(f.smoke);
      p.steam[i] = soot > 0.3 ? 0 : 0.6;
    } else {
      p.s0[i] = Math.max(0.3, width * 0.6, gap * 2.2);
      p.s1[i] = Math.max(p.s0[i] * 1.5, width * 2.6) * (0.85 + r() * 0.3);
      p.rise[i] = 0.4;
      p.a[i] = (0.25 + 0.5 * sat(q.smoke)) * (wisp ? 0.6 : 1);
      p.steam[i] = 0.3;
    }
    const l = lightness(soot);
    p.r[i] = l; p.g[i] = l; p.b[i] = l * 1.03;
    p.size[i] = p.s0[i];
    this.pool.src[i] = k;
    w.stats.spawnedSmoke++;
    return i;
  }

  private trail(k: number, f: LiveFire, dt: number, back: number, speed: number, detail: number, w: FireWorld) {
    const s = this.srcs[k], d = back > 0 ? speed * dt : this.travel;
    const gap = Math.max(0.1, (0.15 + 0.7 * Math.min(2.5, s.extent)) * 0.7) * (1 + s.grown * 0.4 + s.heavy * 0.4) * (1 + 0.4 * (1 - Math.min(1, detail))) * (back > 0 ? 1.5 : 1);
    for (let m = 0; m < 2; m++) {
      const weight = m ? s.steamWeight : s.weight;
      if (weight < 1e-4) continue;
      const amount = m ? f.steam : f.smoke * (1 - 0.5 * f.douse);
      const add = (d / gap) * Math.min(1, 0.6 + amount * 0.6), was = Math.max(m ? s.mist : s.trail, add > 3 && !back ? 0.99 : 0), total = was + add, n = Math.floor(total);
      if (m) s.mist = total - n; else s.trail = total - n;
      const most = Math.min(n, 40);
      for (let e = 0; e < most; e++) {
        const along = n > most ? (e + 0.5) / most : (e + 1 - was) / add;
        s.next = (s.next + 0.618034) % 1;
        this.lay(k, f, this.pick(f, weight * s.next, m === 1), m === 1, 1 - along, dt, back, speed, gap * (n / most), detail, w);
      }
    }
  }

  private lay(k: number, f: LiveFire, patch: number, steam: boolean, lag: number, dt: number, back: number, speed: number, gap: number, detail: number, w: FireWorld) {
    const s = this.srcs[k];
    let dx = s.mx * lag, dy = s.my * lag, dz = s.mz * lag;
    if (back > 0) { const t = back - dt * (1 - lag); dx = f.vx * t; dy = f.vy * t; dz = f.vz * t; }
    this.dx = dx; this.dy = dy; this.dz = dz;
    const j = s.drive ? this.drivePuff(k, f, f.patches[patch], s.drive, speed, gap, w) : this.spawn(k, f, patch, steam, speed, gap, detail, w);
    if (j < 0) return;
    s.puffs++;
    if (back === 0) { this.move(j, Math.max(0.001, dt * lag), w); this.pool.f.fresh[j] = 1; }
  }

  private steamBase(f: LiveFire, q: LivePatch) { return f.steam * (f.heat < 0.05 ? 1 : Math.max(q.caught, 0.2)); }
  private steamOf(f: LiveFire, q: LivePatch) { return this.steamBase(f, q) * (this.placed ? Math.max(0, fin(q.spec.smoke, 1)) : 1); }

  private pick(f: LiveFire, v: number, steam: boolean) {
    let last = 0;
    for (let i = 0; i < f.patches.length; i++) {
      const q = f.patches[i], a = steam ? this.steamOf(f, q) * Math.sqrt(q.width * q.length) : this.smokeOf(f, q);
      if (a <= 0) continue;
      last = i; v -= a;
      if (v <= 0) break;
    }
    return last;
  }

  private spawn(k: number, f: LiveFire, patch: number, steam: boolean, speed: number, gap: number, detail: number, w: FireWorld) {
    if (this.pool.load > 0.94) return -1;
    const i = this.pool.add();
    if (i < 0) return -1;
    const p = this.pool.f, r = w.rand, s = this.srcs[k], q = f.patches[patch], h = q.height * 1.05 * (1 - f.douse * 0.45);
    const moving = sat(speed / 10), jitter = 0.6 - 0.3 * moving, vehicle = f.fuel === 'vehicle' || f.fuel === 'battery';
    let u = (r() - 0.5) * jitter, v = (r() - 0.5) * jitter;
    let up = 0, out = 0, push = 0, gather = 0.3;
    const hot = smooth(0, 0.3, q.heat);
    switch (q.shape) {
      case 'area': up = h * (steam ? 0.2 + r() * 0.2 : 0.65 + r() * 0.15); break;
      case 'seam': up = h * (steam ? 0.2 : 0.65 + r() * 0.15); break;
      case 'opening':
        v = 0.2 + r() * 0.2; up = h * (0.65 + r() * 0.15); out = vehicle ? 0.2 : 0.35 + h * 0.15; push = vehicle ? 0.2 : 0.6 + h * 0.3;
        gather = vehicle ? 0.3 : 0; break;
      case 'jet':
        out = 0.4 + h * (0.7 + r() * 0.3); push = 1.5 + h; gather = 0; break;
      case 'point':
        u = v = 0; up = h * 0.7; break;
      default: { const never: never = q.shape; return never; }
    }
    if (q.spec.out && q.shape !== 'jet' && q.shape !== 'opening') { out = 0.15 + h * 0.2; push = 0.4; }
    const ox = q.ox, oy = q.oy, oz = q.oz;
    const a = u * q.width, b = v * q.length;
    const foot = Math.min(3, 0.15 + 1.7 * Math.min(1, s.extent) + 0.5 * Math.max(0, Math.min(3, s.extent / Math.sqrt(Math.max(1, s.nroots / 4))) - 1)) + s.grown * 0.6 + s.heavy * 0.9;
    const size = foot * (1.1 + 0.06 * Math.min(3, f.height)) * (0.8 + r() * 0.4);
    const loose = 1 / Math.sqrt(Math.max(0.6, Math.min(1, detail))), linger = lingerOf(f);
    const small = steam ? sat(Math.min(s.extent, s.pan * 1.5) / 0.5) : 1;
    const B = this.bodies;
    let tongue = patch < PATCHES && !steam && s.nroots ? B.of[patch] : -1;
    if (s.heavy > 0 && !steam && s.nroots && q.shape !== 'jet') {
      tongue = this.tongueOf(s.next);
    } else if (s.hull.on && !steam && tongue < 0 && q.shape !== 'jet') tongue = this.tongueOf(s.next);
    const joined = tongue >= 0;
    let top = joined ? B.from[tongue] : 0;
    if (joined) for (let t = tongue; t >= 0; t--) if (B.lead[t]) { top = t; break; }
    const pull = joined ? (vehicle ? (0.15 + 0.75 * moving) * (1 - s.grown * 0.85) : 0.15) : Math.min(gather, 0.6 / Math.max(0.6, s.extent)) * hot;
    let gx = s.cx, gz = s.cz, tall = h, tip = -1;
    if (joined) {
      const t = B.h[tongue] * (0.6 - s.heavy * 0.4 + r() * (0.15 + s.heavy * 0.1)), tx = B.x[tongue] + B.ix[tongue] * 0.6, tz = B.z[tongue] + B.iz[tongue] * 0.6;
      gx = tx + (B.x[top] - tx) * pull; gz = tz + (B.z[top] - tz) * pull;
      tall = B.h[top] * 1.2;
      const e = B.wide[tongue] * 0.5, lean = t * (1 - 0.8 * moving);
      let x = gx + (r() - 0.5) * e, z = gz + (r() - 0.5) * e;
      if (s.hull.on) {
        s.hull.hold(x, z, 0.1, this.held); x = this.held.x; z = this.held.z;
        if (s.tips.count && q.shape !== 'jet') {
          tip = s.tips.pick(s.tip++);
          x = s.tips.x[tip] + (r() - 0.5) * s.tips.wide[tip] * 0.2;
          z = s.tips.z[tip] + (r() - 0.5) * s.tips.wide[tip] * 0.2;
        }
      }
      p.x[i] = x + s.lx * lean - this.dx;
      p.y[i] = B.y[tongue] + t + (B.y[top] + tall * (0.6 - s.heavy * 0.35) - B.y[tongue] - t) * pull * 0.5 - this.dy;
      if (tip >= 0) {
        p.x[i] = x - this.dx; p.z[i] = z - this.dz;
        p.y[i] = s.tips.y[tip] + (r() - 0.3) * 0.3 - this.dy;
        tall = (s.tips.y[tip] - s.tips.low[tip]) * 1.6;
      }
      p.z[i] = z + s.lz * lean - this.dz;
      push = s.hull.on ? 0 : push * 0.3;
    } else {
      p.x[i] = q.x + (q.rx * a + q.bx * b) * (1 - pull) + ox * out + s.lx * up * (1 - 0.5 * moving) + (gx - q.x) * pull - this.dx;
      p.y[i] = q.y + (q.ry * a + q.by * b) * (1 - pull) + oy * out + up - this.dy;
      p.z[i] = q.z + (q.rz * a + q.bz * b) * (1 - pull) + oz * out + s.lz * up * (1 - 0.5 * moving) + (gz - q.z) * pull - this.dz;
    }
    const floor = Number.isFinite(f.floor) ? f.floor : q.y - 1;
    const ceiling = Number.isFinite(f.ceiling) ? f.ceiling : 1e5;
    p.floor[i] = floor; p.ceiling[i] = ceiling;
    p.y[i] = Math.min(ceiling - 0.2 * small, Math.max(floor + 0.15 * small, p.y[i]));
    p.y0[i] = p.y[i];
    p.root[i] = steam || hot < 0.05 ? floor - 0.5 : p.y[i] - 0.3 - tall * 0.1;
    p.tall[i] = tall;
    if (joined) {
      p.root[i] = B.y[tongue] + B.h[tongue] * (0.2 - s.heavy * 0.25 + r() * (0.15 + s.heavy * 0.1)) - this.dy;
      p.tear[i] = Math.min(0.5, B.h[tongue] * 0.15);
      if (tip >= 0) { p.root[i] = s.tips.low[tip] + (s.tips.y[tip] - s.tips.low[tip]) * 0.35 + r() * 0.25 - this.dy; p.tear[i] = 0.25; p.neck[i] = 1; }
      p.kx[i] = p.x[i]; p.kz[i] = p.z[i];
      p.slope[i] = (0.15 + s.heavy * 0.15) * (1 - sat(speed / 3));
    } else if (!steam && hot > 0.05) p.tear[i] = Math.min(0.5, tall * 0.2);
    if (s.hull.on && q.shape !== 'jet') {
      p.low[i] = (s.heavy > 0.3 ? (tip >= 0 ? s.tips.low[tip] : joined ? Math.min(s.hull.roof, B.y[tongue] + 0.2) : s.hull.roof) - 0.15 : s.hull.foot - 0.4) - this.dy;
      p.low[i] = Math.min(p.low[i], ceiling - 0.8);
      p.root[i] = Math.max(p.root[i], p.low[i]);
      if (tip < 0 && p.y[i] < p.low[i] + 0.4) p.y[i] = p.y0[i] = Math.min(ceiling - 0.2, p.low[i] + 0.4);
    }

    s.turn += 2.4 + r() * 0.8;
    const ang = s.turn, wood = f.fuel === 'wood' || f.fuel === 'hearth', wisp = r() < (wood ? 0.8 : steam ? 0.6 : 0.1);
    const reach = (0.18 + 0.12 * Math.sqrt(s.extent) + s.heavy * 0.8) * (wisp ? 1.3 : 0.4 + r() * 1.1) * (1 + 0.1 * Math.sin(s.phase));
    p.ox[i] = Math.cos(ang) * reach; p.oz[i] = Math.sin(ang) * reach;
    if (joined && s.hull.on && s.heavy > 0.3) {
      const H = s.hull, mu = (H.a0 + H.a1) * 0.5, mv = (H.b0 + H.b1) * 0.5;
      const dx = p.x[i] + this.dx - (H.x + H.rx * mu + H.bx * mv), dz = p.z[i] + this.dz - (H.z + H.rz * mu + H.bz * mv), d = Math.hypot(dx, dz);
      const k = Math.min(1, d / 0.6) * 0.9, m = Math.max(d, 0.1);
      p.ox[i] = p.ox[i] * 0.5 + (dx / m) * reach * k; p.oz[i] = p.oz[i] * 0.5 + (dz / m) * reach * k;
      p.vx[i] = f.vx * 0.25; p.vz[i] = f.vz * 0.25;
    }
    const inward = joined ? 0 : pull;
    p.vy[i] = f.vy * 0.35 + oy * push;
    if (!joined || !s.hull.on || s.heavy <= 0.3) { p.vx[i] = f.vx * 0.25 + ox * push + (gx - q.x) * inward; p.vz[i] = f.vz * 0.25 + oz * push + (gz - q.z) * inward; }
    if (joined) { const k = 0.05 * (1 - s.heavy); p.vx[i] += (B.x[top] - gx) * k; p.vz[i] += (B.z[top] - gz) * k; }
    const lean = f.spec.lean;
    if (lean) { p.lean[i] = fin(lean.x, 0) * 1.5; p.leanz[i] = fin(lean.z, 0) * 1.5; }
    const pulse = 1 + 0.06 * (1 - moving) * Math.sin(s.phase);
    const clear = s.clear;
    p.drag[i] = 1.1 + moving * 0.6;
    p.rot[i] = r() * TAU; p.spin[i] = (r() < 0.5 ? -1 : 1) * (0.1 + r() * 0.2);
    p.seed[i] = r(); p.churn[i] = r() * 20;
    p.tile[i] = wisp ? WISPS + Math.floor(r() * (TILES - WISPS)) : Math.floor(r() * WISPS);
    p.clear[i] = clear;
    p.fade[i] = Math.min(0.1 - 0.07 * moving, linger);
    const grow = (2.35 + 0.3 * Math.sqrt(s.extent) + s.grown * 0.2 + s.heavy * 0.2) * (1 - 0.25 * moving);
    const lift = (0.9 + 1 * Math.sqrt(Math.max(0.1, s.extent)) * (0.5 + 0.5 * hot) + 0.2 * Math.min(4, f.height) + s.heavy * 0.5) * (0.88 + r() * 0.24) * (1 + f.surge * 0.3);
    if (steam) {
      p.steam[i] = 1; p.soot[i] = 0;
      p.s0[i] = Math.min(size, 0.05 + Math.min(s.extent, s.pan * 1.5) * 2.2) * loose * (0.85 + r() * 0.3); p.s1[i] = p.s0[i] * grow * (0.45 + 0.15 * small);
      p.life[i] = (3.2 + r() * 1.5) * (1 - 0.4 * moving) * (1 - 0.3 * clear) * linger * (0.5 + 0.5 * small);
      p.rise[i] = (lift * 0.6 + 0.3) * (0.35 + 0.65 * small);
      p.r[i] = 0.82; p.g[i] = 0.84; p.b[i] = 0.87;
      p.a[i] = 0.9 * Math.sqrt(sat(0.4 + f.steam)) * (0.5 + 0.5 * small);
      p.ox[i] *= 1.2 * small; p.oz[i] *= 1.2 * small;
      p.vx[i] += p.ox[i] * 1.5; p.vz[i] += p.oz[i] * 1.5;
      p.calm[i] = 0.25 + 0.75 * small;
      p.fade[i] = 0.1 - 0.06 * moving;
    } else {
      const soot = sat(wood ? 0.5 + f.soot * 0.6 : f.soot) * (1 - 0.25 * f.douse) * (1 - 0.75 * s.soaked);
      p.soot[i] = soot;
      p.s0[i] = size * loose * pulse * (wisp ? 1.2 : 1.15) * (1 - s.heavy * 0.3 * (1 - moving)) * (1 + (vehicle ? w.night * 0.1 * (1 - s.heavy) : 0));
      if (tip >= 0) p.s0[i] = Math.min(3, Math.max(2, s.tips.wide[tip] * 1.2 + 0.8)) * (0.9 + r() * 0.2);
      p.s1[i] = size * grow * loose * (0.9 + 0.2 * Math.min(1.5, f.smoke)) * (wisp ? 1.2 : 1.05) * (tip >= 0 ? 0.9 : 1);
      p.life[i] = (4.8 + 1.5 * soot + r() * 1.2 + s.heavy * 1) * (0.85 + 0.15 * Math.min(2, Math.sqrt(s.extent))) * (1 - 0.45 * moving) * (1 - 0.35 * clear) * (1 - 0.2 * w.rain) * linger;
      p.rise[i] = lift * (1 - 0.3 * moving) * (1 - 0.15 * w.rain);
      this.color(i, soot, f.tint ?? f.spec.tint ?? null, wood, f.fuel === 'battery', r());
      const dense = sat(0.7 + 0.5 * f.smoke) * (hot > 0.1 || f.smoke > 0.4 ? 1 : 0.4 + 1.5 * f.smoke);
      p.a[i] = dense * (0.8 + 0.2 * sat(soot * 1.3)) * (wisp ? 0.55 : 1) * (wood ? 0.75 : 1);
      p.stretch[i] = (0.05 + r() * 0.2) * (1 - 0.8 * moving);
      p.taper[i] = joined ? 0.4 + s.heavy * 0.3 : 0.3;
      if (tip >= 0) { p.stretch[i] = 0.4 * (1 - 0.8 * moving); p.flat[i] = -p.stretch[i]; p.fade[i] = Math.min(0.05, linger); p.tile[i] = Math.floor(r() * WISPS); p.a[i] = dense; }
      if (wood) { p.steam[i] = 0.5; p.s0[i] *= 0.7; p.s1[i] *= 0.75; p.stretch[i] = 0.6; p.ox[i] *= 0.6; p.oz[i] *= 0.6; }
      if (f.tint) p.a[i] = dense * (wisp ? 0.45 : 0.9);
      if (f.fuel === 'flare') { p.s0[i] *= 0.7; p.s1[i] *= 0.8; p.rise[i] *= 0.8; }
    }
    p.s0[i] = Math.max(p.s0[i], gap * 3.2 * Math.min(1, 0.5 + moving)); p.s1[i] = Math.max(p.s1[i], p.s0[i] * 1.6);
    p.a[i] *= 1 - 0.25 * clear;
    if (s.ending > 0) p.life[i] = Math.min(Math.max(p.life[i], linger < 0.5 ? 0 : 4), Math.max(0.5, 11 - s.ending));
    p.size[i] = p.s0[i];
    this.pool.src[i] = k;
    w.stats.spawnedSmoke++;
    return i;
  }

  private color(i: number, soot: number, tint: RGB | null, wood: boolean, battery: boolean, r: number) {
    const p = this.pool.f, l = lightness(soot) * (0.95 + r * 0.1);
    if (tint) { const v = 0.65 + r * 0.1; p.r[i] = sat(tint[0]) * v; p.g[i] = sat(tint[1]) * v; p.b[i] = sat(tint[2]) * v; return; }
    if (wood) { p.r[i] = l * 1.05; p.g[i] = l; p.b[i] = l * 0.95; return; }
    if (battery) { p.r[i] = l * 1.25; p.g[i] = l * 1.25; p.b[i] = l * 1.28; return; }
    p.r[i] = l * (1 + 0.03 * soot); p.g[i] = l * 0.98; p.b[i] = l * 1.02;
  }

  private move(i: number, dt: number, w: FireWorld) {
    const p = this.pool.f;
    const age = (p.age[i] += dt), life = p.life[i];
    if (age >= life) { this.pool.kill(i); return; }
    if (age < 0) return;
    const t = age / life, steam = p.steam[i], seed = p.seed[i] * TAU;
    const k = this.pool.src[i];
    if (k >= 0) {
      const s = this.srcs[k];
      p.clear[i] += (s.clear - p.clear[i]) * Math.min(1, dt * 3);
      if (s.dry && (steam > 0.5 || p.soot[i] < 0.4)) p.age[i] = Math.min(life, p.age[i] + dt * 6);
      if (s.ending > 10 && life - age > 11.5 - s.ending) p.age[i] = Math.min(life, p.age[i] + dt * 3);
    }
    if ((k < 0 || (this.srcs[k].ending > 0 && this.srcs[k].soaked === 0)) && (steam > 0.5 || p.soot[i] < 0.4) && this.burns(p.x[i], p.z[i], w)) p.age[i] = Math.min(life, p.age[i] + dt * 6);
    const drift = k >= 0 && !this.srcs[k].drive ? smooth(0, 2.5, this.srcs[k].ending) : 0;
    const e = Math.exp(-p.drag[i] * dt);
    p.vx[i] *= e; p.vy[i] *= e; p.vz[i] *= e;

    const lift = p.rise[i] * (0.8 + 0.2 * Math.exp(-age * 0.3)) * (1 - 0.2 * t) * (1 - 0.6 * drift) * (p.neck[i] ? 0.5 + 0.5 * smooth(0, 0.8, age) : 1);
    const wind = (0.6 + 0.4 * p.calm[i]) * 0.05 + 0.7 * Math.max(drift * 0.8, smooth(0.3, 4, age)) + 0.02 * Math.min(15, p.y[i] - p.y0[i]);
    const widen = (0.9 + 0.5 * smooth(0, 1.5, age) - (k >= 0 && !this.srcs[k].drive ? this.srcs[k].heavy * (0.75 - 1.2 * smooth(0.2, 1, age)) : 0)) * Math.exp(-age * 0.1);
    const eddy = (0.15 + 0.5 * t) * (1 + steam * 0.5) * p.calm[i];
    const sway = k >= 0 && !this.srcs[k].drive ? seed * 0.2 + this.srcs[k].id : seed, clock = k >= 0 && !this.srcs[k].drive ? w.time : age;
    const ex = Math.sin(clock * 0.9 + sway - p.y[i] * 0.35) * eddy, ez = Math.cos(clock * 0.75 + sway * 1.7 - p.y[i] * 0.3) * eddy;
    const ey = Math.sin(age * 1.3 + seed * 2.3) * eddy * 0.3;
    let dx = p.vx[i] + (w.wind.x + p.lean[i]) * wind + p.ox[i] * widen + ex;
    let dy = p.vy[i] + lift + ey;
    let dz = p.vz[i] + (w.wind.z + p.leanz[i]) * wind + p.oz[i] * widen + ez;

    const g = 1 - Math.pow(1 - t, 2.6 - steam + (k >= 0 && this.srcs[k].drive ? 1 : 0));
    const size = p.s0[i] + (p.s1[i] - p.s0[i]) * g;
    p.size[i] = size;

    const room = p.ceiling[i] - p.y[i], top = size * 0.22;
    if (room < top + 0.6 && dy > 0) {
      const hit = sat(1 - (room - top) / 0.6), turn = dy * hit;
      dy -= turn;
      const l = Math.hypot(p.ox[i], p.oz[i]);
      const sx = l > 1e-3 ? p.ox[i] / l : Math.cos(seed), sz = l > 1e-3 ? p.oz[i] / l : Math.sin(seed);
      dx += sx * turn * 0.8; dz += sz * turn * 0.8;
      p.spread[i] = Math.max(p.spread[i], hit);
      p.ox[i] += sx * turn * dt * 0.15; p.oz[i] += sz * turn * dt * 0.15;
    }
    p.flat[i] += (p.spread[i] - p.stretch[i] * (p.neck[i] ? 1 - 0.6 * smooth(0.3, 1.5, age) : 1) * (1 - p.spread[i]) - p.flat[i]) * Math.min(1, dt * 3);
    if (p.low[i] > -1e4 && p.root[i] < p.low[i]) p.root[i] = Math.min(p.low[i], p.root[i] + dt * 8);

    if (p.clear[i] > 0.01) {
      const cx = p.x[i] - w.cam.x, cy = p.y[i] - w.cam.y, cz = p.z[i] - w.cam.z, d = Math.hypot(cx, cy, cz), R = (3 + 4 * p.clear[i]) * Math.min(1, 0.2 + size * 0.4) + size * 0.4;
      if (d < R && d > 1e-3) {
        const push = (1 - d / R) * 5 * p.clear[i] / d;
        dx += cx * push; dy += (cy + 0.8) * push; dz += cz * push;
      }
    }

    p.x[i] += dx * dt; p.y[i] += dy * dt; p.z[i] += dz * dt;
    if (p.y[i] > p.ceiling[i] - top) p.y[i] = Math.max(p.floor[i] + 0.05, p.ceiling[i] - top);
    if (p.y[i] < p.floor[i] + size * 0.22) { p.y[i] = Math.min(p.ceiling[i] - top, p.floor[i] + size * 0.22); if (p.vy[i] < 0) p.vy[i] = 0; }

    p.rot[i] += p.spin[i] * dt;
    p.churn[i] += dt * (2.2 - 1.4 * t) * (1 + steam);
    p.glow[i] *= Math.exp(-dt * (k >= 0 ? 3 : 1.8));

    const born = smooth(0, p.fade[i], age);
    const end = smooth(0.6 - steam * 0.3, 1, t);
    p.alpha[i] = p.a[i] * born * (1 - end * end * (0.4 + 0.6 * end)) * (1 - smooth(0.85, 1, t));
    p.erode[i] = 0.02 + 0.4 * end + steam * 0.05 + 0.08 * (1 - born);
  }

  private burns(x: number, z: number, w: FireWorld) {
    let dry = false;
    for (let i = 0; i < w.fires.length; i++) {
      const f = w.fires[i];
      if (Math.hypot(f.x - x, f.z - z) > f.radius + 4) continue;
      if (f.douse > 0.05 || f.steam > 0.05) return false;
      if (f.heat > 0.3 && f.soot > 0.6 && f.smoke > 0.3) dry = true;
    }
    return dry;
  }

  private shade(w: FireWorld, n: number) {
    const c = this.pool.count;
    for (let j = 0; j < c && j < n; j++) {
      this.cursor = (this.cursor + 1) % c;
      const i = this.pool.order[this.cursor], k = this.pool.src[i];
      if (k < 0 || !this.srcs[k].hidden) this.shadeOne(i, w, 0.5);
    }
    for (let j = 0; j < c; j++) {
      const i = this.pool.order[j];
      if (this.pool.f.key[i] < 0) this.shadeOne(i, w, 1);
    }
  }

  private shadeOne(i: number, w: FireWorld, ease: number) {
    const pool = this.pool, p = pool.f, sx = w.sun.x, sy = Math.max(0.1, w.sun.y), sz = w.sun.z;
    const x = p.x[i], y = p.y[i], z = p.z[i], k = pool.src[i];
    let sun = 0, sky = 0, fire = 0, nx = 0, ny = 0, nz = 0, nm = 0;
    const f = k >= 0 ? this.srcs[k].fire : null;
    let fx = 0, fy = -1, fz = 0, fd = 0;
    if (f) {
      fx = f.x - x; fy = f.y + f.height * 0.4 - y; fz = f.z - z;
      fd = Math.hypot(fx, fy, fz) || 1;
      fx /= fd; fy /= fd; fz /= fd;
    }
    for (let j = 0; j < pool.count; j++) {
      const o = pool.order[j];
      if (o === i) continue;
      const dx = p.x[o] - x, dy = p.y[o] - y, dz = p.z[o] - z, rr = (p.size[o] + p.size[i]) * 0.25, r2 = rr * rr;
      if (dx * dx + dy * dy + dz * dz > 100) continue;
      const m = p.alpha[o] * (0.35 + 0.4 * p.soot[o]) * (1 - 0.6 * p.steam[o]);
      const dd = dx * dx + dy * dy + dz * dz;
      if (dd < r2 * 6) {
        const c = m * (1 - dd / (r2 * 6)), e = c / Math.sqrt(dd + 0.01);
        nx -= dx * e; ny -= dy * e; nz -= dz * e; nm += c;
      }
      const ts = dx * sx + dy * sy + dz * sz;
      if (ts > 0.05) {
        const d2 = dx * dx + dy * dy + dz * dz - ts * ts;
        if (d2 < r2) sun += m * (1 - d2 / r2);
      }
      if (dy > 0.05) {
        const d2 = dx * dx + dz * dz;
        if (d2 < r2 * 2) sky += m * (1 - d2 / (r2 * 2));
      }
      if (f) {
        const tf = dx * fx + dy * fy + dz * fz;
        if (tf > 0.05 && tf < fd) {
          const d2 = dx * dx + dy * dy + dz * dz - tf * tf;
          if (d2 < r2) fire += m * (1 - d2 / r2);
        }
      }
    }
    p.sun[i] += (0.35 + 0.65 * Math.exp(-sun * 0.4) - p.sun[i]) * ease;
    p.sky[i] += (0.65 + 0.35 * Math.exp(-sky * 0.3) - p.sky[i]) * ease;
    p.dim[i] += (0.7 + 0.3 * Math.exp(-fire * 0.4) - p.dim[i]) * ease;
    if (!w.indoors && y - p.floor[i] < p.size[i] + 2) {
      const g = w.floorAt(x, y + 0.3, z);
      if (Number.isFinite(g) && Math.abs(g - p.floor[i]) < 3) p.floor[i] += (g - p.floor[i]) * ease;
    }
    const o = 2 / (nm + 0.3), l = Math.max(1, Math.hypot(nx, ny, nz) * o);
    p.nx[i] += ((nx * o) / l - p.nx[i]) * ease; p.ny[i] += ((ny * o) / l - p.ny[i]) * ease; p.nz[i] += ((nz * o) / l - p.nz[i]) * ease;
  }

  burst(at: V3, o: FireBurst, w: FireWorld) {
    const look = FUELS[o.fuel ?? 'fuel'] ?? FUELS.fuel, smoke = sat(fin(o.smoke, 1) * look.smoke / 1.5) * 1.5 * Math.min(2, Math.max(0.2, fin(o.density, 1)));
    if (smoke < 0.05) return;
    const R = Math.min(8, Math.max(0.2, fin(o.radius, 1)));
    this.cloud(at, R, o.dir, o.velocity, o.fuel === 'wood' ? 0.74 : look.soot, o.tint ?? null, 0, smoke, 1.3, o.floor, 1, w);
  }

  puff(at: V3, o: SmokeBurst, w: FireWorld) {
    const R = Math.min(8, Math.max(0.03, fin(o.radius, 1)));
    this.cloud(at, R, o.dir, o.velocity, sat(fin(o.soot, 0.6)), o.tint ?? null, sat(fin(o.steam, 0)), Math.min(1.5, Math.max(0, fin(o.density, 1))), Math.min(4, Math.max(0.05, fin(o.linger, 1))), o.floor, 0, w);
  }

  private cloud(at: V3, R: number, dir: V3 | undefined, vel: V3 | undefined, soot: number, tint: RGB | null, steam: number, density: number, linger: number, ground: number | undefined, hot: number, w: FireWorld) {
    if (density <= 0.01 || Math.hypot(at.x - w.cam.x, at.y - w.cam.y, at.z - w.cam.z) > w.range * 1.3) return;
    const p = this.pool.f, r = w.rand, n = Math.max(2, Math.round((hot ? 8 : 4) * Math.sqrt(Math.max(0.5, R)) * Math.sqrt(w.density) * (hot ? density : Math.sqrt(density))));
    let dx = fin(dir?.x, 0), dy = fin(dir?.y, 1), dz = fin(dir?.z, 0);
    const dl = Math.hypot(dx, dy, dz) || 1;
    dx /= dl; dy /= dl; dz /= dl;
    const vx = fin(vel?.x, 0), vy = fin(vel?.y, 0), vz = fin(vel?.z, 0);
    const floor = fin(ground, Number.NaN), base = Number.isFinite(floor) ? floor : fin(w.floorAt(at.x, at.y + 0.3, at.z), at.y - 1);
    const sr = Math.sqrt(R);
    for (let j = 0; j < n; j++) {
      const i = this.pool.add();
      if (i < 0) break;
      const a = (j / n) * TAU * 2 + r(), h = hot ? 0.3 + r() * 0.7 : (r() - 0.2) * 0.8, c = Math.sqrt(Math.max(0, 1 - h * h));
      const ex = Math.cos(a) * c, ez = Math.sin(a) * c, d = R * (0.2 + r() * 0.4), sp = (hot ? 1.8 : 1.5) * sr * (0.6 + r() * 0.6);
      p.x[i] = at.x + ex * d; p.y[i] = Math.max(base + Math.min(0.2, R * 0.3), at.y + h * d); p.z[i] = at.z + ez * d;
      p.y0[i] = p.y[i];
      p.vx[i] = ex * sp * 0.7 + dx * sp * 0.5 + vx * 0.6; p.vy[i] = h * sp * 0.8 + dy * sp * 0.5 + vy * 0.6; p.vz[i] = ez * sp * 0.7 + dz * sp * 0.5 + vz * 0.6;
      p.calm[i] = Math.min(1, 0.25 + R * 1.5); p.ox[i] = ex * 0.15 * p.calm[i]; p.oz[i] = ez * 0.15 * p.calm[i];
      p.drag[i] = hot ? 2.4 : 1.8;
      p.s0[i] = R * (1 + r() * 0.4); p.s1[i] = R * (2 + r() * 0.8);
      p.size[i] = p.s0[i];
      const st = r() < steam ? 1 : 0;
      p.steam[i] = st; p.soot[i] = st ? 0 : soot;
      p.life[i] = (st ? 2 + r() : 3 + r() * 1.5) * linger * (hot ? 0.8 : 1) * Math.min(1.5, 0.7 + 0.3 * sr);
      p.rise[i] = (hot ? 2.8 : 1.2) * sr * (0.8 + r() * 0.4) * p.calm[i];
      p.rot[i] = r() * TAU; p.spin[i] = (r() - 0.5) * 0.8;
      p.seed[i] = r(); p.churn[i] = r() * 20;
      p.tile[i] = j % 4 === 3 || (j % 2 === 0 && (steam > 0.5 || soot < 0.5)) ? WISPS + Math.floor(r() * (TILES - WISPS)) : Math.floor(r() * WISPS);
      p.floor[i] = base;
      p.fade[i] = Math.min(hot ? 0.3 : 0.12, p.life[i] * 0.2);
      p.glow[i] = hot * 0.6;
      if (st) { p.r[i] = 0.82; p.g[i] = 0.84; p.b[i] = 0.87; } else this.color(i, soot, tint, false, false, r());
      p.a[i] = sat(0.4 + 0.6 * density) * (st ? 0.75 : 0.75 + 0.25 * soot);
      if (hot) { p.age[i] = -0.15 * r(); p.y[i] += R * 0.6; p.y0[i] = p.y[i]; }
      p.loose[i] = tint || R < 0.3 ? 0 : 1;
      p.stretch[i] = 0.2;
      w.stats.spawnedSmoke++;
    }
  }

  holds(id: number) {
    const k = this.sourceOf(id);
    return k >= 0 && this.srcs[k].puffs > 0;
  }

  sync(w: FireWorld) {
    const pool = this.pool, p = pool.f, b = this.batch, out = b.out, cam = w.ctx.camera as THREE.PerspectiveCamera | undefined;
    let cx = w.cam.x, cy = w.cam.y, cz = w.cam.z, cull = false;
    if (cam) {
      cam.updateMatrixWorld();
      cx = cam.matrixWorld.elements[12]; cy = cam.matrixWorld.elements[13]; cz = cam.matrixWorld.elements[14];
      this.clip.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      this.frustum.setFromProjectionMatrix(this.clip, cam.coordinateSystem, cam.reversedDepth);
      cull = true;
    }
    for (let j = 0; j < pool.count; j++) {
      const i = pool.order[j], dx = p.x[i] - cx, dy = p.y[i] - cy, dz = p.z[i] - cz;
      p.key[i] = dx * dx + dy * dy + dz * dz;
    }
    pool.sort();
    b.count = 0;
    this.front.count = 0;
    this.skipFireLamps(w);
    const lamps = w.lamps, far = w.range * 1.25, shown = this.shown, cover = this.cover;
    const ease = Math.min(1, this.dt * 8);
    this.dt = 0;
    if (cull) cover.begin(cam!.matrixWorldInverse.elements, cam!.projectionMatrix.elements[0], cam!.projectionMatrix.elements[5]);
    for (let j = pool.count - 1; j >= 0; j--) {
      const i = pool.order[j], size = p.size[i], d = Math.sqrt(p.key[i]);
      let a = p.alpha[i] * (1 - smooth(far * 0.8, far, d));
      const k = pool.src[i];
      shown[i] = 0;
      if (k >= 0) {
        const s = this.srcs[k];
        a *= s.keep;
        if (s.clear > 0.01 && s.fire) a *= this.sight(i, s, cx, cy, cz);
      }
      if (a < 0.03 || d < size * 0.15 + 0.2) continue;
      const low = Math.max(p.floor[i], p.low[i], p.root[i] - p.tear[i] * 0.4 - 0.3);
      if (p.y[i] + size * 0.55 < low) continue;
      if (cull) {
        this.sphere.center.set(p.x[i], p.y[i], p.z[i]); this.sphere.radius = size * 0.6;
        if (!this.frustum.intersectsSphere(this.sphere)) continue;
        if (cover.place(p.x[i], p.y[i], p.z[i], size * (1 + 0.5 * p.flat[i]), size * (1 - 0.45 * p.flat[i]), low + 0.3)) {
          const want = p.neck[i] && p.age[i] < 0.6 ? 1 : smooth(0.08, 0.2, cover.seen());
          p.show[i] = p.show[i] < 0 ? want : p.show[i] + (want - p.show[i]) * ease;
          if (p.show[i] < 0.1) continue;
          a *= p.show[i];
          const near = smooth(size * 0.15 + 0.2, size * 0.35 + Math.max(0.35, Math.min(0.9, size * 0.8)), d);
          const solid = p.tile[i] >= WISPS ? 0.6 : p.steam[i] > 0.5 ? 0.8 : 1;
          cover.add(a * near * solid * (1 - p.erode[i]) * (1 - 0.5 * p.clear[i]) * smooth(0.3, 0.8, p.age[i]));
        }
      }
      shown[i] = a;
    }
    for (let j = 0; j < pool.count; j++) {
      const i = pool.order[j], a = shown[i];
      if (a < 0.03) continue;
      const size = p.size[i], k = pool.src[i];
      const ahead = k >= 0 ? this.ahead(i, this.srcs[k], cx, cy, cz) : 0;
      const o = b.next();
      if (o < 0) break;
      const t = sat(p.age[i] / p.life[i]), pale = p.soot[i] * t * 0.02 * (p.r[i] < 0.2 ? 1 : 0.3);
      out[o] = p.x[i]; out[o + 1] = p.y[i]; out[o + 2] = p.z[i]; out[o + 3] = size;
      out[o + 4] = p.r[i] + pale; out[o + 5] = p.g[i] + pale; out[o + 6] = p.b[i] + pale * 1.1; out[o + 7] = a;
      out[o + 8] = p.rot[i]; out[o + 9] = p.tile[i]; out[o + 10] = p.erode[i]; out[o + 11] = p.churn[i];
      out[o + 12] = p.sun[i]; out[o + 13] = p.sky[i]; out[o + 14] = p.steam[i];
      const heavy = k >= 0 ? this.srcs[k].heavy : 0, fire = k >= 0 && !this.srcs[k].drive ? this.srcs[k].fire : null;
      const lit = fire && fire.heat > 0.05 && p.tall[i] > 0 && p.root[i] > p.floor[i] - 0.1 && p.steam[i] < 0.9;
      const fade = Math.exp(-Math.max(0, p.y[i] - p.y0[i]) / (1 + heavy));
      out[o + 15] = p.dim[i] * (lit ? Math.max(fade, w.night) * (1 + heavy * w.night * 0.6) : k >= 0 ? Math.exp(-Math.max(0, p.y[i] - p.y0[i]) * (1 - 0.7 * w.night) / (1 + heavy)) : 1);
      out[o + 16] = p.floor[i]; out[o + 17] = p.ceiling[i]; out[o + 18] = p.clear[i]; out[o + 19] = p.glow[i];
      let lr = 0, lg = 0, lb = 0;
      if (lamps) for (let m = 0; m < lamps.count; m++) {
        if (this.skip[m]) continue;
        const q = m * 4, x = p.x[i] - lamps.pos[q], y = p.y[i] - lamps.pos[q + 1], z = p.z[i] - lamps.pos[q + 2];
        const l = Math.max(0.05, Math.hypot(x, y, z));
        let f = sat(1 - l / lamps.pos[q + 3]);
        f *= f;
        if (lamps.col[q + 3] > 0) f *= smooth(0.8, 0.97, (x * lamps.dir[q] + y * lamps.dir[q + 1] + z * lamps.dir[q + 2]) / l);
        lr += lamps.col[q] * f; lg += lamps.col[q + 1] * f; lb += lamps.col[q + 2] * f;
      }
      out[o + 20] = lr; out[o + 21] = lg; out[o + 22] = lb; out[o + 23] = p.flat[i];
      out[o + 24] = p.nx[i]; out[o + 25] = p.ny[i]; out[o + 26] = p.nz[i]; out[o + 27] = p.root[i];
      out[o + 28] = p.taper[i] * (1 - smooth(0.5, 2, p.age[i]));
      out[o + 29] = lit ? Math.max(0.02, sat(fire!.heat * 1.5) * (3.6 - heavy * 0.4) * (1 - smooth(3, 9, Math.hypot(p.x[i] - this.srcs[k].cx, p.z[i] - this.srcs[k].cz) - this.srcs[k].extent))) : 0;
      out[o + 30] = p.tear[i];
      out[o + 31] = p.low[i];
      out[o + 32] = p.kx[i]; out[o + 33] = p.kz[i]; out[o + 34] = p.slope[i];
      out[o + 35] = fire ? 3.8 - heavy * 0.8 - heavy * (2.2 + 0.3 * smooth(1, 4, p.y[i] - p.y0[i])) : 1;
      if (ahead > 0) {
        const g = this.front.next(), to = this.front.out;
        for (let m = 0; m < b.stride; m++) to[g + m] = out[o + m];
        to[g + 27] = p.root[i] + p.tall[i] * 0.15;
        to[g + 30] = p.tear[i] * 1.3;
        b.count--;
      }
    }
    b.upload();
    this.front.upload();
  }

  private ahead(i: number, s: Source, cx: number, cy: number, cz: number) {
    const p = this.pool.f, f = s.fire;
    if (p.ahead[i] >= 0) return p.ahead[i];
    if (!f || s.drive || f.heat < 0.02 || p.seed[i] > 0.4 - s.heavy * 0.1) return (p.ahead[i] = 0);
    const x = cx - s.cx, y = cy - f.y, z = cz - s.cz, d = Math.hypot(x, y, z) || 1;
    const side = ((p.x[i] - s.cx) * x + (p.y[i] - f.y) * y * 0.5 + (p.z[i] - s.cz) * z) / d;
    return (p.ahead[i] = side > -0.3 ? 1 : 0);
  }

  private skipFireLamps(w: FireWorld) {
    const lamps = w.lamps;
    if (!lamps) return;
    for (let m = 0; m < lamps.count && m < this.skip.length; m++) {
      const q = m * 4, red = lamps.col[q], g = lamps.col[q + 1] / Math.max(1e-4, red), b = lamps.col[q + 2] / Math.max(1e-4, red);
      this.skip[m] = 0;
      if (lamps.col[q + 3] > 0 || Math.abs(g - 0.36) > 0.03 || Math.abs(b - 0.08) > 0.03) continue;
      for (let i = 0; i < w.fires.length; i++) {
        const f = w.fires[i];
        if (f.heat > 0.01 && Math.hypot(f.x - lamps.pos[q], f.z - lamps.pos[q + 2]) < f.radius + 2) { this.skip[m] = 1; break; }
      }
    }
  }

  private sight(i: number, s: Source, cx: number, cy: number, cz: number) {
    const p = this.pool.f, f = s.fire!, x = f.x - cx, y = f.y - cy, z = f.z - cz, l2 = x * x + y * y + z * z;
    if (l2 < 0.01) return 1;
    const px = p.x[i] - cx, py = p.y[i] - cy, pz = p.z[i] - cz, t = (px * x + py * y + pz * z) / l2;
    if (t <= 0 || t >= 1.1) return 1;
    const d = Math.hypot(px - x * t, py - y * t, pz - z * t), R = 0.5 * Math.min(1, p.size[i]) + 0.4 * p.size[i] + 0.1;
    return 1 - s.clear * 0.75 * (1 - smooth(R * 0.5, R * 1.6, d)) * (1 - smooth(0.85, 1.1, t));
  }

  clear() {
    this.pool.clear();
    for (let i = 0; i < SOURCES; i++) { this.srcs[i].live = false; this.srcs[i].fire = null; this.srcs[i].id = -1; this.srcs[i].puffs = 0; }
    this.batch.count = 0; this.front.count = 0;
    this.batch.upload(); this.front.upload();
    this.cursor = 0;
  }
}

export const createLayer = (w: FireWorld): FireLayer => new Smoke(w);
export const order = 0;
