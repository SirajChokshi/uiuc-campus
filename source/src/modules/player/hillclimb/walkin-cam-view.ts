
import { Hooks } from '../../../core/hillclimb/walkin-hooks.ts';
import * as THREE from 'three/webgpu';
import type { Way } from '../../../core/hillclimb/walkin-way.ts';
import type { RAPIER, V3 } from '../../../core/physics.ts';
import { Lift } from '../../interiors/hillclimb/walkin-dh-view.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Body } from '../body.ts';
import type { CamInput, CameraRig } from '../camera.ts';
import { IndoorCam } from '../indoorcam/index.ts';
import { ANCHOR, IndoorRig, toeFor, type RigInput } from '../indoorcam/rig.ts';
import type { Fade } from '../steadyview/fade.ts';
import type { Stay } from '../steadyview/view.ts';
import { clamp, lerp, ramp, wrap, type Cast, type Gate } from './walkin-cam-gate.ts';
import { CALM, copy, Glide, HURRY, pose, type Pace, type Pose } from './walkin-cam-glide.ts';
import type { Room } from './walkin-cam-survey.ts';

type Public<T> = { [K in keyof T]: T[K] };
interface InnerCam {
  stay: Stay; rig: Public<IndoorRig> & { entry: number; far: { x: number; set(x: number): number }; wide: { set(x: number): number }; eyes: { set(x: number): number } }; fade: Fade; faded: boolean;
  live: boolean; leave: number; tilt: number; layout: unknown; place: string;
  frame(...a: Parameters<IndoorCam['frame']>): number;
}
export type Rig = Public<CameraRig> & {
  indoorCam?: InnerCam; snapNext: boolean; blend: number; zoom: { foot: number }; glide: { on: boolean };
  foot: { dist: number; pivot: number; shoulder: number; fov: number };
  open: { set(x: number): number }; fov: { set(x: number): number }; dist: { set(x: number): number }; shelter: { set(x: number): number };
  blocks: (c: RAPIER.Collider) => boolean;
};

export interface Portal {
  gate: Gate; room: Room;
  inside: boolean;
  first: boolean;
  dir: number;
  led: boolean;
  mouth: number;
  turn: number;
  shell: Cast;
  way?: Way;
}

const EYE = ANCHOR - 0.05, EYE_FOV = 70, REST = 0.13;
const COMMIT = 1.6;
const TRAIL = 3.6;

export class View {
  portal: Portal | null = null;
  on = false;
  inward = false;
  probing = false;
  readonly glide = new Glide();
  readonly base = pose();
  readonly goal = pose();
  private ctx: Ctx;
  private rig: Rig;
  private body: Body;
  private euler = new THREE.Euler(0, 0, 0, 'YXZ');
  private baseFov = 60;
  private head: V3 = { x: 0, y: 0, z: 0 };
  private d: V3 = { x: 0, y: 0, z: 0 };
  private o: V3 = { x: 0, y: 0, z: 0 };
  private far: V3 = { x: 0, y: 0, z: 0 };
  private alt: V3 = { x: 0, y: 0, z: 0 };
  private last: V3 = { x: 0, y: 0, z: 0 };
  private pace: Pace = { ...CALM };
  private shadow: IndoorRig | null = null;
  private input: RigInput = { at: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, turn: 0, zoom: 0, dead: false, home: false, vx: 0, vz: 0, ceiling: 0, width: 0, run: 0, half: 0.9, focus: 0, focusDist: 0, focusPitch: 0, world: 0 };
  private cam: InnerCam | null = null;
  private plain: Cast = (_f, _d, n) => n;
  private sweep: Body['sweep'];
  private mask = 0; private shape: RAPIER.Shape | null = null; private pred: ((c: RAPIER.Collider) => boolean) | undefined;
  private idle = 0; private age = 0; private home = 0;
  private hidden = false; private solid = 1;
  private hold = { a: 0.2, len: 2.5, k: 0.12, pitch: 0.05, fov: 64 };
  private leading = false;
  private push = 0;
  private held = 0;
  private start = pose();
  private from = 3; private sure = false;
  private trail = TRAIL;
  private len = 0;
  private adopt = false;
  private through = false;
  private homing = false;
  private shut = false;
  private lift = new Lift(); private eased = new THREE.Vector3();

  private hooks = new Hooks();

  constructor(ctx: Ctx, rig: Rig, body: Body) {
    this.ctx = ctx; this.rig = rig; this.body = body;
    this.sweep = body.sweep.bind(body);
  }

  private hook() {
    const { rig, body, hooks: H } = this;
    if (H.on) return;
    this.note(this.ctx.services.player.position);
    H.wrap(rig, 'update', (update) => (dt, s) => {
      if (!this.lift.idle || this.portal?.way?.floor) { const up = this.lift.step(this.portal?.way, s.target, dt); if (up) s = { ...s, target: this.eased.set(s.target.x, s.target.y + up, s.target.z) }; }
      if (!this.portal) { update(dt, s); this.note(s.target); return; }
      try { this.frame(update, dt, s); } catch (e) {
        console.warn('[walkin] camera', e);
        this.probing = false; this.shut = true; this.drop();
      }
    });
    H.get(rig, 'hides', (hides) => () => (this.on ? this.hidden : hides()));
    H.wrap(body, 'sweep', (sweep) => {
      this.sweep = sweep;
      return (from, dir, dist, shape, mask, ex, pred) => {
        if (!this.probing) return sweep(from, dir, dist, shape, mask, ex, pred);
        this.mask = mask; this.shape = shape; this.pred = pred;
        return this.portal!.gate.clear(from, dir, dist);
      };
    });
    H.wrap(rig.outdoorView.drawn, 'cast', (cast) => (p, d, dist) => {
      if (!this.probing) return cast(p, d, dist);
      const g = this.portal!.gate, a = g.along(p.x, p.z), va = g.da(d.x, d.z);
      if (a >= g.hi) {
        if (va > -0.05 || a + va * dist >= g.hi) return cast(p, d, dist);
        const t = (g.hi - a) / va, r = cast(p, d, t);
        return r < t ? r : dist;
      }
      if (va < 0.05 || a + va * dist <= g.hi) return dist;
      const t = (g.hi - a) / va, o = this.far;
      o.x = p.x + d.x * t; o.y = p.y + d.y * t; o.z = p.z + d.z * t;
      return t + cast(o, d, dist - t);
    });
  }

  rest() {
    if (this.on) this.drop();
    this.portal = null; this.shut = this.probing = false; this.lift.reset();
    this.hooks.off(); this.cam = null;
  }

  readonly street: Cast = (from, dir, dist) => this.sweep(from, dir, dist, this.shape!, this.mask, undefined, this.pred);
  readonly room: Cast = (from, dir, dist) => this.plain(from, dir, dist);

  private inner() {
    if (this.cam) return this.cam;
    const I = (this.cam = this.rig.indoorCam ??= new IndoorCam(this.ctx, this.body) as unknown as InnerCam);
    const plain = (this.plain = I.rig.clear);
    this.hooks.wrap(I.rig, 'clear', () => (from, dir, dist) => {
      const r = plain(from, dir, dist), p = this.portal;
      return p?.inside ? p.shell(from, dir, r) : r;
    });
    const pos = new THREE.Vector3(), rot = new THREE.Quaternion();
    this.hooks.wrap(I, 'frame', (frame) => (...a) => {
      if (!this.on || a[1].indoors) return frame(...a);
      const c = this.ctx.camera;
      pos.copy(c.position); rot.copy(c.quaternion);
      frame(...a);
      I.leave = 0; c.position.copy(pos); c.quaternion.copy(rot);
      return a[6];
    });
    return I;
  }

  begin(p: Portal) {
    this.hook();
    this.inner();
    this.portal = p; this.shut = this.adopt = false; this.idle = 0; this.shadow = null;
    this.inward = p.inside;
    this.through = this.on && !p.inside; this.leading = false;
  }

  close() {
    const p = this.portal;
    if (!p) return;
    p.dir = 0; p.led = false; this.shut = true;
    if (!p.inside && this.inward) { this.inward = this.leading = false; this.through = true; this.age = this.idle = 0; this.trail = TRAIL; }
    if (!this.on) { this.shut = false; this.portal = null; }
  }

  cross(inside: boolean) {
    const p = this.portal, R = this.rig;
    if (!p) return;
    p.inside = inside; this.adopt = true; this.inward = inside; this.idle = this.home = 0;
    if (!this.on) this.take();
    if (inside && !p.first && !this.leading) this.grab();
    this.age = 0; this.trail = TRAIL;
    if (inside) {
      const I = this.inner(), S = this.ctx.services.interiors, st = S?.inside;
      if (st) {
        I.layout = st.interior ?? st.building ?? st;
        I.place = `${st.building?.id ?? ''}|${st.interior?.id ?? ''}|${S?.floor?.rooms?.length ? 'built' : 'made'}`;
        I.stay.enter(I.place, () => p.first);
        R.open.set(p.room.open);
      }
    } else {
      this.through = true;
      R.shelter.set(0); R.dist.set(R.foot.dist); R.fov.set(R.foot.fov);
    }
  }

  private read(o: Pose, at: V3, fov: number) {
    const c = this.ctx.camera, e = this.euler.setFromQuaternion(c.quaternion, 'YXZ');
    o.x = c.position.x - at.x; o.y = c.position.y - at.y; o.z = c.position.z - at.z;
    o.toe = wrap(e.y - this.rig.yaw); o.pitch = -e.x; o.fov = fov;
  }

  private take() {
    const c = this.ctx.camera;
    this.read(this.base, this.last, c.fov);
    this.glide.set(this.base);
    this.baseFov = c.fov;
    this.hidden = this.rig.hides; this.solid = this.hidden ? 0 : 1;
    this.age = this.home = this.push = 0;
    this.on = true;
  }

  private drop() {
    this.on = this.adopt = this.leading = false;
    if (this.cam && !this.cam.live) this.cam.fade.release();
    if (this.shut) { this.shut = false; this.portal = null; }
  }

  private frame(update: (dt: number, s: CamInput) => void, dt: number, s: CamInput) {
    const p = this.portal!, R = this.rig, cam = this.ctx.camera, at = s.target;
    if (s.vehicle || s.dead || s.mode !== 'foot' || R.snapNext || R.blend < 1 || R.director.showing || R.glide.on || this.ctx.services.player?.mode !== 'foot') {
      if (this.on) this.drop();
      update(dt, s); this.note(at);
      return;
    }
    const g = p.gate, a = g.along(at.x, at.z), I = this.cam!;
    if (!this.shut) this.commit(p, a, s, dt);
    if (!this.on) { update(dt, s); this.note(at); return; }
    cam.fov = this.baseFov;
    if (this.adopt) {
      if (p.inside) this.write(at, this.glide.now);
      else { R.reach = Math.max(0.5, Math.hypot(this.glide.now.x, this.glide.now.z)); R.close = false; }
    }
    const yaw0 = R.yaw, pitch0 = R.pitch;
    this.probing = !p.inside && (a < g.hi + 0.4 || (this.through && this.idle < 0.6));
    try { update(dt, s); } finally { this.probing = false; }
    if (this.adopt) {
      this.adopt = false; I.tilt = 0; I.rig.entry = 0;
      if (p.inside && p.first) I.rig.eyes.set(1);
      if (p.inside) this.seed();
    }
    this.note(at);
    this.baseFov = cam.fov;
    this.read(this.base, at, cam.fov);
    if (p.inside && I.stay.on) { p.first = I.stay.first; if (p.first) this.leading = false; }
    if (Math.abs(s.lookX) + Math.abs(s.lookY) > 1e-5) {
      const t = wrap(R.yaw - yaw0), c = Math.cos(t), n = Math.sin(t), F = this.start, x = F.x;
      this.glide.turn(t, R.pitch - pitch0);
      F.x = x * c + F.z * n; F.z = F.z * c - x * n;
    }
    this.age += dt;
    this.aim(p, s, dt);
    if (p.inside) this.contain(p, at);
    this.write(at, this.glide.now);
    this.fade(p, dt);
    if (this.done(p, a, dt)) this.drop();
  }

  private note(at: V3) { this.last.x = at.x; this.last.y = at.y; this.last.z = at.z; }

  private grab() {
    const n = this.glide.now, H = this.hold, len = Math.hypot(n.x, n.z);
    H.a = len > 0.3 ? clamp(wrap(Math.atan2(n.x, n.z) - this.rig.yaw), -0.9, 0.9) : 0.2;
    H.len = clamp(len, 1.8, 3.4); H.k = len > 0.3 ? clamp((n.y - ANCHOR) / len, 0, 0.25) : 0.12;
    H.pitch = n.pitch; H.fov = n.fov; this.held = this.rig.pitch;
    this.leading = true; this.trail = TRAIL;
  }

  private hand() {
    if (!this.leading) return;
    this.leading = false;
    const I = this.cam, n = this.glide.now, p = this.portal;
    if (I?.live && p?.inside && !p.first) {
      I.rig.adopt({ x: n.x, y: n.y - ANCHOR, z: n.z }, this.rig.yaw, n.fov, this.last.y);
      I.rig.entry = 0;
      this.seed();
    }
  }

  private seed() {
    const S = this.shadow, I = this.cam;
    if (!S || !I) return;
    I.rig.wide.set(S.open); I.rig.far.set((S as unknown as { far: { x: number } }).far.x);
  }

  private commit(p: Portal, a: number, s: CamInput, dt: number) {
    const g = p.gate, side = Math.abs(g.aside(s.target.x, s.target.z));
    if (p.inside) {
      this.inward = true;
      if (!p.first && !this.leading && p.dir > 0 && a > g.lo - 1 - Math.min(s.speed, 5) * 0.3 && !this.rig.hides) {
        if (!this.on) this.take();
        this.grab(); this.age = 0;
      }
      return;
    }
    const reach = Math.max(COMMIT, p.mouth + 0.9) + Math.min(s.speed, 6) * 0.3;
    if (!this.inward) {
      if (p.dir < 0 && a < reach && (s.speed > 0.8 || p.led)) {
        this.inward = true; this.idle = 0; this.shadow = null; this.through = false;
        if (!this.on) this.take();
        copy(this.start, this.glide.now); this.from = Math.max(a, 1.5); this.sure = false; this.held = this.rig.pitch;
        if (!p.first) this.grab();
        this.age = 0;
      } else if (!this.on && a < g.hi + 0.2 && side < g.half + 0.3) { this.take(); this.through = true; }
      return;
    }
    this.idle = p.dir < 0 || a < p.turn + 0.1 ? 0 : this.idle + dt;
    if ((p.dir > 0 && a > p.turn + 0.3) || this.idle > 0.7 || a > reach + 1) { this.inward = this.leading = false; this.through = true; this.age = this.idle = 0; this.trail = TRAIL; }
  }

  private aim(p: Portal, s: CamInput, dt: number) {
    const G = this.goal, at = s.target;
    let own = true;
    if (this.inward && !p.inside) this.foresee(p, s);
    else if (p.inside && this.leading) own = this.lead(p, s, dt);
    else if (!p.inside && this.through) own = this.outward(p, s, dt);
    else { copy(G, this.base); own = false; }
    if (own && this.inward && p.first) this.fit(p.gate, at, G);
    this.homing = !own;
    this.push = clamp(this.push + (this.blocked(p, at) ? 4 : -2) * dt, 0, 1);
    const k = Math.min(1, Math.max(this.push, ramp(3, 7, s.speed) * 0.5 + (this.homing ? ramp(1, 2.5, this.home) : 0))), P = this.pace;
    P.rate = lerp(CALM.rate, HURRY.rate, k); P.top = lerp(CALM.top, HURRY.top, k); P.acc = lerp(CALM.acc, HURRY.acc, k);
    this.glide.step(G, P, dt);
  }

  private route(p: Portal, at: V3, a: number, len: number, k: number, most = Infinity) {
    const G = this.goal, R = this.rig, g = p.gate, h = this.headAt(at);
    let r = g.route(h, R.yaw + a, len, k, this.o, most);
    if (r < Math.min(len, 1.8) - 0.1) {
      const back = g.da(Math.sin(R.yaw + a), Math.cos(R.yaw + a)) >= 0 ? 1 : -1, axis = Math.atan2(g.nx * back, g.nz * back);
      const off = wrap(axis - (R.yaw + a));
      if (Math.abs(off) < 1.4) {
        const r2 = g.route(h, R.yaw + a + off * 0.7, len, Math.min(k, 0.05), this.alt, most);
        if (r2 > r + 0.4) { r = r2; this.o.x = this.alt.x; this.o.y = this.alt.y; this.o.z = this.alt.z; }
      }
    }
    G.x = this.o.x; G.y = ANCHOR + this.o.y; G.z = this.o.z;
    G.toe = r > 0.4 ? toeFor(wrap(Math.atan2(G.x, G.z) - R.yaw)) : 0;
    return r;
  }

  private lead(p: Portal, s: CamInput, dt: number) {
    const G = this.goal, H = this.hold, g = p.gate, at = s.target, n = this.glide.now, a = g.along(at.x, at.z);
    const depth = g.lo - a, leaving = p.dir > 0;
    this.idle = s.speed < 0.5 ? this.idle + dt : 0;
    const want = leaving ? TRAIL : clamp(TRAIL - Math.max(0, depth) * 1.6, Math.max(0, 1.7 - depth), TRAIL);
    this.trail += clamp(want - this.trail, -3.5 * dt, 3 * dt);
    const r = this.route(p, at, H.a, H.len, H.k, this.trail);
    G.pitch = H.pitch + (this.rig.pitch - this.held); G.fov = H.fov;
    const inside = !g.spans(at, n.x, n.z, 0.1), I = this.cam!.rig, theirs = I.hidden ? 0 : Math.min(Math.hypot(this.base.x, this.base.z), I.chosen?.len ?? 0);
    const fair = theirs > 1.3 && this.age > 0.5 && (this.idle > 0.8 || (depth > 1.2 && this.trail < 0.8 && theirs > r - 0.4));
    const stale = this.shut && (this.idle > 2.5 || this.age > 8);
    const over = stale || (leaving ? depth > 3 : (inside && depth > 0.5 && this.age > 0.3) || fair || (r < 1.3 && theirs > r + 0.2) || (r < 0.9 && this.age > 0.5));
    if (!over) return true;
    if (inside) { this.hand(); copy(this.base, n); } else this.leading = false;
    copy(G, this.base);
    return false;
  }

  private headAt(at: V3) { const h = this.head; h.x = at.x; h.y = at.y + ANCHOR; h.z = at.z; return h; }

  private reach(g: Gate, at: V3, n: V3) {
    const d = this.d, l = Math.hypot(n.x, n.y - ANCHOR, n.z);
    if (l < 0.05) return (this.len = 0);
    d.x = n.x / l; d.y = (n.y - ANCHOR) / l; d.z = n.z / l;
    this.len = l;
    return g.clear(this.headAt(at), d, l);
  }

  private fit(g: Gate, at: V3, G: Pose) {
    const r = this.reach(g, at, G), d = this.d;
    if (r < this.len) { G.x = d.x * r; G.y = ANCHOR + d.y * r; G.z = d.z * r; }
  }

  private foresee(p: Portal, s: CamInput) {
    const G = this.goal, R = this.rig, cam = this.ctx.camera;
    if (p.first) {
      const a = p.gate.along(s.target.x, s.target.z);
      if (p.led || a < p.turn + 0.35 + s.speed * 0.12) this.sure = true;
      const k = this.sure ? 1 : 0.45 * ramp(this.from, p.turn + 0.5, a), F = this.start;
      G.x = F.x * (1 - k); G.z = F.z * (1 - k); G.y = lerp(F.y, EYE, k); G.toe = F.toe * (1 - k);
      G.pitch = lerp(F.pitch + (R.pitch - this.held), R.pitch - REST * 0.6, k); G.fov = lerp(F.fov, EYE_FOV, k);
      return;
    }
    const I = this.input, room = p.room, g = p.gate, H = this.hold;
    if (!this.shadow) {
      const S = (this.shadow = new IndoorRig(g.clear, g.inner));
      I.at = room.at; I.yaw = Math.atan2(g.nx, g.nz); I.pitch = clamp(R.pitch, -0.45, 0.35); I.zoom = R.zoom.foot; I.home = room.home; I.first = false;
      I.ceiling = room.ceiling; I.gauge = room; I.kind = room.kind;
      I.tall = (cam.fov * Math.PI) / 360; I.half = Math.atan(Math.tan(I.tall) * cam.aspect);
      S.update(0, I, true);
      const c = S.chosen;
      if (c) { H.a = clamp(c.a, -0.4, 0.4); H.len = clamp(c.full, 1.8, 3.4); H.k = clamp(c.k, 0, 0.2); }
      H.pitch = S.pitch; H.fov = S.fov; this.held = I.pitch;
    }
    this.route(p, s.target, H.a, H.len, H.k);
    G.pitch = H.pitch + (clamp(R.pitch, -0.45, 0.35) - this.held); G.fov = H.fov;
  }

  private outward(p: Portal, s: CamInput, dt: number) {
    const G = this.goal, R = this.rig, F = R.foot, g = p.gate, W = R.outdoorView, at = s.target, a = g.along(at.x, at.z);
    const boom = Math.max(R.pitch, -0.12), flat = Math.cos(boom) * F.dist, len = Math.hypot(flat, F.shoulder);
    const th = R.yaw + Math.atan2(F.shoulder, flat), up = F.pivot + Math.sin(boom) * F.dist - ANCHOR;
    const reaches = g.spans(at, Math.sin(th) * len, Math.cos(th) * len, 0.2);
    const cramped = W.orbit.mix > 0.05 || W.closed;
    this.leading = false;
    this.idle = s.speed < 0.5 ? this.idle + dt : 0;
    const depth = a - g.hi;
    const want = clamp(TRAIL - Math.max(0, depth - 1.5) * 1.2, 0, TRAIL);
    this.trail += clamp(want - this.trail, -3.5 * dt, 3 * dt);
    const r = this.route(p, at, th - R.yaw, len, up / len, this.trail);
    const theirs = Math.hypot(this.base.x, this.base.z);
    const poor = r < 1.4 && theirs > r - 0.2 && this.age > 0.4;
    const clear = !g.spans(at, this.glide.now.x, this.glide.now.z);
    const linger = (depth > 0.4 && this.idle > 1.5 && (theirs > 1.2 || this.idle > 4)) || (this.shut && (this.idle > 1.5 || this.age > 8));
    if ((!reaches && (!cramped || this.age > 1.5)) || poor || linger || (this.trail <= 0 && clear)) { copy(G, this.base); this.through = false; return false; }
    G.pitch = R.pitch; G.fov = F.fov;
    return true;
  }

  private blocked(p: Portal, at: V3) {
    if (this.homing && this.glide.gap(this.base) < 0.15) return false;
    const r = this.reach(p.gate, at, this.glide.now);
    return r < this.len - 0.03;
  }

  private contain(p: Portal, at: V3) {
    const n = this.glide.now, I = this.cam!;
    if (!I.live) return;
    const r = this.reach(p.gate, at, n), l = this.len;
    if (l < 0.05) return;
    const h = this.headAt(at), d = { x: this.d.x, y: this.d.y, z: this.d.z }, g = p.gate;
    const indoors = g.along(at.x, at.z) <= g.lo && g.along(at.x + n.x, at.z + n.z) <= g.lo;
    if (!indoors) return;
    const sight = (I.rig.sight ?? I.rig.clear)(h, d, l);
    if (sight >= l - 1e-3 && r >= l - 1e-3) return;
    const to = Math.max(0, Math.min(sight - 0.05, Math.max(r, I.rig.tight?.slim?.(h, d, l) ?? r)));
    if (to >= l - 1e-3) return;
    n.x = d.x * to; n.y = ANCHOR + d.y * to; n.z = d.z * to;
    this.glide.set(n);
  }

  private write(at: V3, n: Pose) {
    const cam = this.ctx.camera;
    cam.position.set(at.x + n.x, at.y + n.y, at.z + n.z);
    cam.quaternion.setFromEuler(this.euler.set(-n.pitch, this.rig.yaw + n.toe, 0, 'YXZ'));
    if (Math.abs(cam.fov - n.fov) > 0.01) { cam.fov = n.fov; cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld();
  }

  private fade(p: Portal, dt: number) {
    const n = this.glide.now, gap = Math.hypot(n.x, n.y - ANCHOR, n.z), I = this.cam!;
    const eyes = this.inward && p.first && (p.inside || this.sure);
    if (eyes) this.hidden ||= gap < 0.8;
    else if (this.hidden) this.hidden = gap < 0.7;
    else this.hidden = gap < 0.4 && (p.inside ? I.rig.hidden : this.rig.close);
    const want = this.hidden ? 0 : eyes ? ramp(0.75, 1.6, gap) : this.homing && p.inside ? Math.max(I.rig.solid, ramp(0.8, 1.2, gap)) : ramp(0.5, 0.9, gap);
    this.solid = this.hidden ? 0 : this.solid + clamp(want - this.solid, -8 * dt, 6 * dt);
    const body = this.ctx.services.player?.character?.object;
    if (body && (I.faded || !p.first)) { I.faded = true; I.fade.set(body, this.solid, dt); }
  }

  private done(p: Portal, a: number, dt: number) {
    if (!this.homing) { this.home = 0; return false; }
    this.home += dt;
    if (!p.inside && a < p.gate.hi + 0.2 && !this.shut) return false;
    const theirs = p.inside ? this.cam!.rig.hidden : this.rig.reach < 0.4;
    if (theirs !== this.hidden && this.home < 2.5) return false;
    return (this.home > 0.25 && this.glide.settled(this.base, Math.min(3, 1 + this.home))) || (this.home > 5 && this.glide.gap(this.base) < 0.15) || this.home > 8;
  }
}
