import * as THREE from 'three/webgpu';
import type { XZ } from '../../../core/data.ts';
import { wrapAngle, yawFromDir } from '../../../core/geo.ts';
import { GROUP } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Anim, Appearance, Character } from '../../characters/api.ts';
import { newOfficer, settle, shownBy } from '../people-cops/persona.ts';
import { approach } from '../driver.ts';
import { delayFor as entryDelay } from '../footcops/rules.ts';
import { FloorPath } from '../footcops/floorpath.ts';
import { Halls } from '../footcops/halls.ts';
import { Hunt } from '../nstairs/hunt.ts';
import type { Brawler } from '../footcops/scuffle.ts';
import { clamp } from '../nav.ts';

interface Crumb { x: number; y: number; z: number }
interface Follower { position: THREE.Vector3; yaw: number; ch: Character; look?: Appearance; i: number; speed: number; anim: string; n: number; sees: boolean; direct: boolean; way: Crumb | null; down: boolean; lent?: Brawler }

const frustum = new THREE.Frustum(), matrix = new THREE.Matrix4(), ball = new THREE.Sphere(new THREE.Vector3(), 1.1);

export class Indoors {
  readonly squad: Follower[] = [];
  trail: Crumb[] = [];
  door: XZ;
  eta: number;
  total = 0;
  out = 3;
  close = false;
  floor: FloorPath | null = null;
  readonly halls: Halls;
  readonly hunt: Hunt;
  private first: { at: Crumb; i: number } | null = null;
  private waited = 0;
  private readonly level: number;
  private readonly ctx: Ctx;
  private readonly onEnter: () => void;
  private key: unknown = null;
  private look = 0;
  private replan = 0;
  private held = false;
  faces: Appearance[] = [];
  known = 0;
  borrowed: (r: { ch: Character }) => boolean = () => false;
  letGo: () => void = () => {};

  constructor(ctx: Ctx, level: number, door: XZ, gap: number, onEnter: () => void) {
    this.ctx = ctx; this.level = level; this.door = door; this.onEnter = onEnter;
    this.halls = new Halls(ctx, level);
    this.hunt = this.halls.hunt = new Hunt(ctx, level);
    this.eta = entryDelay(gap, level);
    this.restart();
  }

  private get floorKey() { return this.ctx.services.interiors?.floor?.group ?? null; }

  private restart() {
    const p = this.ctx.services.player.position, grid = this.ctx.services.interiors?.floor?.survey?.grid;
    this.hunt.leave(this);
    this.dispose();
    this.trail = [{ x: p.x, y: p.y, z: p.z }];
    this.key = this.floorKey;
    this.floor = grid && grid.w * grid.h > 0 ? new FloorPath(grid) : null;
    this.first = null; this.waited = 0; this.replan = 0;
    this.halls.restart(this);
  }

  dispose() {
    const gone = this.squad.splice(0);
    if (gone.some((r) => r.lent)) this.letGo();
    for (const r of gone) { r.ch.object.removeFromParent(); r.ch.dispose(); }
  }
  brawlers(): Brawler[] {
    return this.squad.filter((r) => (r.sees && r.direct) || this.borrowed(r)).map((r) => (r.lent ??= this.lend(r)));
  }

  private lend(r: Follower): Brawler {
    const o = r.position;
    return {
      id: -1 - r.n, pos: o, ch: r.ch,
      get yaw() { return r.yaw; },
      turn: (y) => { r.yaw = r.ch.object.rotation.y = y; },
      shift: (x, z) => {
        const dx = x - o.x, dz = z - o.z, l = Math.hypot(dx, dz) || 1;
        const hit = this.ctx.physics.raycast({ x: o.x, y: o.y + 0.8, z: o.z }, { x: dx / l, y: 0, z: dz / l }, l + 0.3, GROUP.static | GROUP.prop);
        if (hit) return;
        o.x = x; o.z = z; r.ch.object.position.copy(o);
      },
      here: () => this.squad.includes(r),
      lie: (d) => { r.down = d; },
      resume: () => { r.down = false; r.speed = 0; r.anim = ''; r.way = null; this.look = 0; if (this.held) this.pose(r, 'interact'); },
      pose: (a, s) => this.pose(r, a, s || 0),
    };
  }

  near(d: number) {
    const p = this.ctx.services.player.position;
    if (this.hunt.gone) return 0;
    return this.squad.filter((r) => !r.down && Math.hypot(r.position.x - p.x, r.position.z - p.z) < d + this.halls.extra(r) && Math.abs(r.position.y - p.y) < 1.8).length;
  }

  private open(a: Crumb, b: Crumb, h = 1.5, mask: number = GROUP.static) {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, l = Math.hypot(dx, dy, dz);
    if (l < 0.4) return true;
    return !this.ctx.physics.raycast({ x: a.x, y: a.y + h, z: a.z }, { x: dx / l, y: dy / l, z: dz / l }, l, mask);
  }
  private walkable(a: Crumb, b: Crumb) { return Math.abs(a.y - b.y) < 0.4 && this.open(a, b, 0.5, GROUP.static | GROUP.prop); }

  inView(s: Crumb) {
    const cam = this.ctx.camera;
    cam.updateMatrixWorld();
    frustum.setFromProjectionMatrix(matrix.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), cam.coordinateSystem, cam.reversedDepth);
    ball.center.set(s.x, s.y + 0.9, s.z);
    if (!frustum.intersectsSphere(ball)) return false;
    const eye = { x: cam.position.x, y: cam.position.y - 1.5, z: cam.position.z };
    return this.open(eye, s) || this.open({ ...eye, y: eye.y + 0.6 }, s, 0.9);
  }

  private onFloor(at: XZ, y: number): Crumb {
    if (this.halls.mesh) return this.halls.under(at, y);
    const hit = this.ctx.physics.raycast({ x: at[0], y: y + 1, z: at[1] }, { x: 0, y: -1, z: 0 }, 2.5, GROUP.static | GROUP.ground);
    return { x: at[0], y: hit ? hit.point.y : y, z: at[1] };
  }

  private entry(): { at: Crumb; i: number } | null {
    const c = this.trail[0], p = this.ctx.services.player.position, F = this.floor;
    const gap = (s: Crumb) => Math.hypot(s.x - p.x, s.z - p.z);
    const least = this.waited > 5 ? 3 : this.waited > 2 ? 5 : 8;
    const fits = (s: Crumb) => gap(s) >= least && !this.inView(s);
    if (this.first && gap(this.first.at) < 45 && fits(this.first.at)) return this.first;
    if (F && F.aim(p.x, p.z)) {
      const y = this.ctx.services.interiors.floor?.floorY ?? p.y;
      if (F.left(c.x, c.z) < 50 && fits(c)) return { at: c, i: 0 };
      const ways = (this.ctx.services.interiors.floor?.survey?.ways ?? []).map((w) => ({ at: w.land, d: F.left(w.land[0], w.land[1]) }))
        .filter((w) => w.d > least + 2 && w.d < 45).sort((a, b) => a.d - b.d).slice(0, 6).map((w) => this.onFloor(w.at, y));
      const door = ways.find(fits);
      if (door) return { at: door, i: -1 };
      for (const [lo, hi] of [[10, 24], [24, 45]]) {
        const s = F.ring(lo, hi).map((a) => this.onFloor(a, y)).find(fits);
        if (s) return { at: s, i: -1 };
      }
      if (this.waited > 6) { const s = F.ring(4, 60, 24).map((a) => this.onFloor(a, y)).find(fits); if (s) return { at: s, i: -1 }; }
      return null;
    }
    for (let i = 0; i < this.trail.length; i += 2) if (gap(this.trail[i]) < 40 && fits(this.trail[i])) return { at: this.trail[i], i };
    const anchor = this.trail.findIndex((t) => gap(t) < 20), from = this.trail[Math.max(0, anchor)];
    for (const r of [12, 8, 5]) for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2, s = { x: from.x + Math.cos(a) * r, y: from.y, z: from.z + Math.sin(a) * r };
      if (gap(s) >= least && this.walkable(from, s) && !this.inView(s)) return { at: this.onFloor([s.x, s.z], from.y), i: Math.max(0, anchor) };
    }
    return null;
  }

  private enter() {
    const e = this.hunt.entry(this, () => this.halls.entry(this, this.waited, () => this.entry())), n = this.squad.length, p = this.ctx.services.player.position;
    if (!e) { this.waited += 0.5; this.eta = 0.5; return; }
    this.first = e; this.waited = n ? 0 : this.halls.shown ? 0 : 4;
    const at = e.at;
    const C = this.ctx.services.characters, asked = settle(C, this.faces[n] ?? newOfficer(C, 4001 + n * 977 + Math.floor(Math.abs(p.x)))), ch = C.create(asked);
    const look = (this.faces[n] = shownBy(C, ch, asked) ?? asked);
    const r: Follower = { position: new THREE.Vector3(at.x, at.y, at.z), yaw: yawFromDir(p.x - at.x, p.z - at.z), ch, look, i: Math.max(0, e.i), speed: 0, anim: '', n, sees: false, direct: false, way: null, down: false };
    ch.object.position.copy(r.position); ch.object.rotation.y = r.yaw;
    this.ctx.scene.add(ch.object);
    this.squad.push(r);
    this.look = 0;
    if (!n) this.onEnter();
    this.eta = 1.2;
  }

  hold() {
    this.held = true;
    const p = this.ctx.services.player.position;
    for (const r of this.squad) { if (this.borrowed(r)) continue; r.yaw = r.ch.object.rotation.y = yawFromDir(p.x - r.position.x, p.z - r.position.z); this.pose(r, 'interact'); }
  }

  private pose(r: Follower, a: Anim, speed = 0) {
    const key = `${a}${Math.round(speed * 2)}`;
    if (key !== r.anim) { r.anim = key; r.ch.play(a, speed || undefined); }
  }

  private steer(r: Follower, d: number) {
    const p = this.ctx.services.player.position, o = r.position, tr = this.trail, F = this.floor;
    r.sees = d < 35 && (d < 2.5 || this.open(o, p));
    r.direct = r.sees && (d < 2 || this.walkable(o, p));
    r.way = null;
    if (this.hunt.steer(this, r) || this.halls.steer(this, r, d)) return;
    if (r.direct) { r.i = tr.length; return; }
    const next = F?.next(o.x, o.z);
    if (next) { r.way = this.onFloor(next, o.y); r.i = tr.length; return; }
    if (r.i >= tr.length) {
      let best = tr.length - 1;
      for (let k = tr.length - 1; k >= Math.max(0, tr.length - 30); k -= 2) if (this.walkable(o, tr[k])) { best = k; break; }
      r.i = best;
    } else for (let k = Math.min(tr.length - 1, r.i + 8); k > r.i + 1; k -= 2) if (this.walkable(o, tr[k])) { r.i = k; break; }
  }

  update(dt: number) {
    if (this.held) { for (const r of this.squad) r.ch.update(dt); return; }
    this.total += dt;
    const S = this.ctx.services, p = S.player.position, tr = this.trail;
    const last = tr[tr.length - 1], step = Math.hypot(p.x - last.x, p.z - last.z);
    if (this.floorKey !== this.key && this.halls.stays(this)) this.key = this.floorKey;
    if (this.floorKey !== this.key || step > 8 || Math.abs(p.y - last.y) > 2.5) { this.restart(); this.eta = this.hunt.delay(Math.max(2.5, 6 - this.total / 15)); return; }
    if (step > 1) tr.push({ x: p.x, y: p.y, z: p.z });
    this.halls.update(dt, this);
    const hunting = this.hunt.searching, gone = this.hunt.gone;
    this.hunt.update(dt, this);
    if (hunting !== this.hunt.searching || gone !== this.hunt.gone) this.look = 0;
    const up = this.halls.rouse(this);
    if ((this.eta -= dt) <= 0 && this.squad.length < this.halls.crew && !this.hunt.gone && this.halls.admits(this)) this.enter();
    this.close = this.near(15) > 0;
    if ((this.replan -= dt) <= 0 && this.floor && this.squad.length) { this.replan = 0.8; this.floor.aim(p.x, p.z); }
    const check = (this.look -= dt) <= 0;
    if (check) this.look = 0.25;
    for (const r of this.squad) {
      const o = r.position, d = Math.hypot(p.x - o.x, p.z - o.z);
      if (this.borrowed(r)) { r.ch.update(dt); continue; }
      if (check || (r.way && !this.hunt.looks(r) && Math.hypot(r.way.x - o.x, r.way.z - o.z) < 0.1)) this.steer(r, d);
      let g: Crumb = r.way ?? (r.i < tr.length ? tr[r.i] : p);
      if (!r.way) while (r.i < tr.length && Math.hypot(g.x - o.x, g.z - o.z) < 0.5) { r.i++; g = r.i < tr.length ? tr[r.i] : p; }
      const gx = g.x - o.x, gz = g.z - o.z, gl = Math.hypot(gx, gz);
      const go = !this.hunt.looks(r) && (d > 1.2 + r.n * 0.6 || !(r.direct || r.sees)) && gl > 0.05 && (S.player.mode !== 'locked' || up);
      const top = this.hunt.pace(this, r, Math.min(7.6, 4.8 + this.level * 0.3 + Math.max(0, this.total - 15) * 0.08));
      r.speed = approach(r.speed, go ? Math.min(top, r.sees ? this.hunt.ease(this, 1.2 + (d - 1) * 0.9) : top) : 0, dt * 8);
      let nx = o.x, nz = o.z;
      if (go) {
        const m = Math.min(gl, r.speed * dt) / gl;
        nx += gx * m; nz += gz * m; o.y += (g.y - o.y) * Math.min(1, m * 2 + dt * 4);
      }
      for (const q of this.squad) if (q !== r && r.n > q.n) {
        const qx = nx - q.position.x, qz = nz - q.position.z, ql = Math.hypot(qx, qz);
        if (ql < 0.8) {
          const k = (0.8 - ql) * 0.2, ux = ql > 0.01 ? qx / ql : -gz / (gl || 1), uz = ql > 0.01 ? qz / ql : gx / (gl || 1);
          const i = this.floor?.idx(nx + ux * k, nz + uz * k) ?? -1;
          if (!this.floor || (i >= 0 && this.floor.g.reach[i])) { nx += ux * k; nz += uz * k; }
        }
      }
      o.x = nx; o.z = nz;
      const face = go ? yawFromDir(gx, gz) : this.hunt.looks(r) ? this.hunt.face(r) : yawFromDir(p.x - o.x, p.z - o.z);
      r.yaw = wrapAngle(r.yaw + clamp(wrapAngle(face - r.yaw), -8 * dt, 8 * dt));
      if (r.speed > 0.4) this.pose(r, r.speed > 2.8 ? 'run' : 'walk', r.speed); else this.pose(r, this.hunt.looks(r) ? 'look_around' : d < 4 ? 'interact' : 'idle');
      r.ch.object.position.copy(o); r.ch.object.rotation.y = r.yaw;
      r.ch.update(dt);
    }
  }
}
