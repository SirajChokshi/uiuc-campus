
import * as THREE from 'three/webgpu';
import { drawnLater } from '../../../../core/later-passes.ts';
import { GROUP } from '../../../../core/physics.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Stance, StanceWatch } from '../../../characters/api.ts';
import type { EstateSpec } from '../../estate.ts';
import type { FloorField } from '../../hifi-field.ts';
import type { HifiLight } from '../../hifi-spec.ts';
import type { RoomSwitches } from '../../int-homes/switch/circuits.ts';
import { Floor, RUN, newKey, seedAt, type Key, type Levels } from './light.ts';
import { Outline, SIDES } from './outline.ts';
import { ContactPass, type ContactLayer, type SceneGraph } from './pass.ts';
import { BODIES, RAYS, REACH, ROWS, footprint, pack, stands, type Cast } from './shape.ts';
import { Treads } from './treads.ts';

type Flight = EstateSpec['stairs'][number];
interface Live { day: { value: THREE.Vector3 }; lamp: { value: number }; on: { value: number }; switches?: RoomSwitches | null; lampShare(x: number, z: number, i: number): number }
interface Renderer { post?: { graph: SceneGraph }; shared?: { roomspeople?: { key?(): { x: number; z: number; rise: number; contrast: number } | null }; homecontact?: unknown; contactLayer?: ContactLayer }; capture?: boolean }

const NEAR = 14;

interface Held { key: Key; goal: Key; x: number; z: number; at: number; asked: number; stamp: number; fan: Float32Array; fx: number; fz: number; floor: Floor }

const shared = new WeakMap<Ctx, HomeContact>();
const vp = new THREE.Matrix4(), from = { x: 0, y: 0, z: 0 }, down = { x: 0, y: -1, z: 0 };

class HomeContact implements StanceWatch {
  private ctx: Ctx; private host: Renderer; private pass: ContactPass;
  home: ContactHome | null = null;
  private held = new WeakMap<object, Held>();
  private want = newKey();
  private cast: Cast = { x: 0, z: 0, lead: 0, lit: 1, ground: 0, stairs: false, treads: [NaN, NaN], fade: 1 };
  private order: Stance[] = [];
  private outline = new Outline();

  constructor(ctx: Ctx, host: Renderer) {
    this.ctx = ctx; this.host = host; this.pass = new ContactPass(host.post!.graph, host.shared!.contactLayer!);
    if (host.shared) host.shared.homecontact = this;
  }
  get count() { return this.pass.n; }

  enter(h: ContactHome | null) {
    if (h === this.home) return;
    this.home = h; this.held = new WeakMap();
    this.pass.attach(!!h);
    this.ctx.services.characters?.watchStances?.(h ? this : null);
  }

  takes(x: number, y: number, z: number) {
    const h = this.home;
    if (!h) return false;
    const e = this.ctx.camera.position;
    return Math.hypot(x - e.x, z - e.z) < NEAR && Math.abs(y - h.floorY) < 3.2 && h.holds(x, y, z);
  }

  posed(all: readonly Stance[]) {
    const h = this.home, P = this.pass, cam = this.ctx.camera, now = this.ctx.time;
    P.n = 0;
    if (!h) return;
    const me = this.ctx.services.player?.position;
    if (me && !h.near(me.x, me.z)) { this.enter(null); return; }
    if (me) h.approach(h.lx(me.x, me.z), h.lz(me.x, me.z), me.y - h.es.origin[1]);
    const list = this.order; list.length = 0;
    for (const s of all) if (s.hero) list.push(s);
    for (const s of all) if (!s.hero) list.push(s);
    vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    for (const s of list) {
      if (P.n >= BODIES) break;
      if (!stands(s.anim)) continue;
      const lx = h.lx(s.x, s.z), lz = h.lz(s.x, s.z), F = h.floorAt(s.y - h.es.origin[1]);
      if (!F) continue;
      let m = this.held.get(s.who);
      const stamp = h.stamp(), fresh = !m || m.floor !== F || Math.hypot(lx - m.x, lz - m.z) > 2 || now - m.at > 1;
      if (!m) this.held.set(s.who, (m = { key: newKey(), goal: newKey(), x: lx, z: lz, at: now, asked: -1, stamp, fan: new Float32Array(RAYS), fx: 1e9, fz: 0, floor: F }));
      const dt = Math.max(0, now - m.at);
      if (fresh || stamp !== m.stamp || (now - m.asked > 0.1 && (s.hero || Math.hypot(lx - m.x, lz - m.z) > 0.05)) || this.ctx.config.capture) {
        const K = this.want;
        K.x = m.key.x; K.z = m.key.z;
        if (!F.key(lx, lz, h.levels(F), K)) { K.lead = 0; K.run = 0.5; K.lit = 0.7; }
        const given = s.hero ? this.host.shared?.roomspeople?.key?.() : null;
        if (given) {
          const gx = h.dx(given.x, given.z), gz = h.dz(given.x, given.z), l = Math.hypot(gx, gz);
          if (l > 1e-3) {
            K.x = gx / l; K.z = gz / l;
            K.run = RUN.lampHigh + (RUN.window - RUN.lampHigh) * Math.min(1, Math.max(0, (0.65 - given.rise) / 0.3));
            K.lead = Math.max(K.lead, Math.min(1, l) * 0.8);
          }
        }
        Object.assign(m.goal, K); m.x = lx; m.z = lz; m.asked = now; m.stamp = stamp;
      }
      const G = m.goal, K = m.key, t = fresh || this.ctx.config.capture ? 1 : 1 - Math.exp(-dt * 4);
      K.x += (G.x - K.x) * t; K.z += (G.z - K.z) * t; K.lead += (G.lead - K.lead) * t; K.run += (G.run - K.run) * t; K.lit += (G.lit - K.lit) * t;
      m.at = now; m.floor = F;

      const c = this.cast, kl = Math.hypot(K.x, K.z) || 1;
      const floor = h.es.origin[1] + F.y;
      c.ground = Math.abs(s.y - floor) > 0.12 ? this.ground(s, floor) : s.y;
      const T = F.onStairs(lx, lz, 0.4) ? h.treads(lx, lz, c.ground - h.es.origin[1], !!this.ctx.config.capture) : null;
      c.stairs = !!T;
      if (T) {
        for (let f = 0; f < 2; f++) c.treads[f] = T.under(s.points, f * 12);
        if (Math.abs(c.ground - floor) < 0.03 && Math.abs(c.treads[0] - floor) < 0.03 && Math.abs(c.treads[1] - floor) < 0.03) c.stairs = false;
      }
      c.x = -h.wx(K.x, K.z) / kl * K.run; c.z = -h.wz(K.x, K.z) / kl * K.run;
      c.lead = K.lead; c.lit = K.lit;
      const e = cam.position;
      c.fade = s.hero ? 1 : Math.min(1, Math.max(0, (NEAR - Math.hypot(s.x - e.x, s.z - e.z)) / 3));
      const i = P.n; pack(P.data, i, s, c);
      const o = i * ROWS * 4, cx = P.data[o], cz = P.data[o + 2];
      if (fresh || Math.hypot(cx - m.fx, cz - m.fz) > 0.03) {
        F.reach(h.lx(cx, cz), h.lz(cx, cz), REACH, m.fan, 0, RAYS, h.es.yaw); m.fx = cx; m.fz = cz;
      }
      const band = P.data[o + 11];
      footprint(P.data, i, this.outline);
      if (!this.outline.project(vp.elements, c.ground - band, c.ground + band, 0.012, P.corners, i * SIDES, 3)) continue;
      P.fan.set(m.fan, i * RAYS);
      P.n++;
    }
    if (!P.n) return;
    P.upload();
  }

  private ground(s: Stance, floor: number) {
    from.x = s.x; from.y = s.y + 0.3; from.z = s.z;
    const hit = this.ctx.physics?.raycast(from, down, 2.5, GROUP.ground | GROUP.static);
    return hit ? hit.point.y : Math.min(s.y, Math.max(floor, s.y - 0.5));
  }
}

export class ContactHome {
  readonly es: EstateSpec;
  floorY = 0;
  private ctx: Ctx; private fields: FloorField[]; private L: Live; private lights: HifiLight[];
  private floors: (Floor | undefined)[] = [];
  private c: number; private s: number;
  private lv: Levels & { i: number };
  private model: THREE.Object3D; private steps = new Map<number[], Treads>();

  constructor(ctx: Ctx, es: EstateSpec, fields: FloorField[], L: Live, lights: HifiLight[], model: THREE.Object3D) {
    this.model = model; this.ctx = ctx; this.es = es; this.fields = fields; this.L = L; this.lights = lights;
    this.c = Math.cos(es.yaw); this.s = Math.sin(es.yaw);
    this.lv = { day: 1, lamp: 1, on: 1, i: 0, share: (x, z) => L.lampShare(x, z, this.lv.i) };
    const S = L.switches;
    if (S) { this.lv.ruled = (k) => S.cell(this.lv.i, k); this.lv.burns = (p) => S.burns(p.room ?? '', p.x, p.z, this.lv.i); }
  }

  static ahead(ctx: Ctx) { drawnLater({ make: () => { ContactHome.one(ctx); return []; } }); }

  private static one(ctx: Ctx): HomeContact | undefined {
    let one = shared.get(ctx);
    if (!one) {
      const host = (ctx.services.env as { host?: Renderer } | undefined)?.host;
      if (!host?.post?.graph?.buf?.indirect || !host.post.graph.buf.normal || !host.shared?.contactLayer || !ctx.services.characters?.watchStances) return;
      shared.set(ctx, (one = new HomeContact(ctx, host)));
    }
    return one;
  }

  show(i: number) {
    if (i < 0 || !this.fields[i]) { const one = shared.get(this.ctx); if (one?.home === this) one.enter(null); return; }
    const one = ContactHome.one(this.ctx);
    if (!one) return;
    this.floorY = this.es.origin[1] + this.es.floors[i].y;
    one.enter(this);
  }

  lx(x: number, z: number) { return (x - this.es.origin[0]) * this.c - (z - this.es.origin[2]) * this.s; }
  lz(x: number, z: number) { return (x - this.es.origin[0]) * this.s + (z - this.es.origin[2]) * this.c; }
  dx(x: number, z: number) { return x * this.c - z * this.s; }
  dz(x: number, z: number) { return x * this.s + z * this.c; }
  wx(x: number, z: number) { return x * this.c + z * this.s; }
  wz(x: number, z: number) { return z * this.c - x * this.s; }

  floorAt(y: number): Floor | null {
    const F = this.es.floors;
    let i = -1;
    for (let k = 0; k < F.length; k++) if (y > F[k].y - 0.5) i = k;
    if (i < 0 || y > F[i].y + F[i].h) return null;
    return (this.floors[i] ??= new Floor(this.fields[i], F[i].y,
      this.lights.filter((l) => l.level === F[i].level && !l.outdoor && !l.daylight && l.power > 0).map((l) => ({ x: l.p[0], y: l.p[1], z: l.p[2], power: l.power, range: l.range, switchable: l.switchable, room: l.room })),
      this.es.boxes, this.es.stairs.filter((q) => q.from === F[i].level || q.to === F[i].level).map((q) => q.rect)));
  }
  ahead(i: number) {
    if (this.floors[i] || !this.es.floors[i]) return false;
    return !!this.floorAt(this.es.floors[i].y);
  }
  near(x: number, z: number) {
    const G = this.fields[0].G, a = this.lx(x, z) - G.x0, b = this.lz(x, z) - G.z0;
    return a > -8 && b > -8 && a < G.nx * G.cell + 8 && b < G.nz * G.cell + 8;
  }
  holds(x: number, y: number, z: number) {
    const F = this.floorAt(y - this.es.origin[1]);
    if (!F) return false;
    const a = this.lx(x, z), b = this.lz(x, z);
    return seedAt(F.f, a, b, 0.5) >= 0 || F.onStairs(a, b, 0.3);
  }
  approach(x: number, z: number, y: number) {
    for (const q of this.es.stairs) if (this.by(q, x, z, y, 5)) { const t = this.flight(q); if (!t.done) { t.work(1); return; } }
  }
  treads(x: number, z: number, y: number, wait: boolean): Treads | null {
    for (const q of this.es.stairs) if (this.by(q, x, z, y, 0.5)) { const t = this.flight(q); return t.work(wait ? Infinity : 2) && !t.tri.length ? null : t; }
    return null;
  }
  private by(q: Flight, x: number, z: number, y: number, grow: number) {
    const r = q.rect;
    return x > r[0] - grow && z > r[1] - grow && x < r[2] + grow && z < r[3] + grow && y > this.storey(q.from) - 0.2 && y < this.storey(q.to) + 0.2;
  }
  private flight(q: Flight) {
    const r = q.rect;
    let t = this.steps.get(r);
    if (!t) {
      const box = new THREE.Box3(), o = this.es.origin;
      for (const a of [r[0] - 1, r[2] + 1]) for (const b of [r[1] - 1, r[3] + 1]) box.expandByPoint(new THREE.Vector3(o[0] + this.wx(a, b), 0, o[2] + this.wz(a, b)));
      box.min.y = o[1] + this.storey(q.from) - 0.05; box.max.y = o[1] + this.storey(q.to) + 0.05;
      this.steps.set(r, (t = Treads.read(this.model, box)));
    }
    return t;
  }
  private storey(level: number) { for (const f of this.es.floors) if (f.level === level) return f.y; return 0; }
  levels(F: Floor): Levels {
    const l = this.lv;
    l.day = this.L.day.value.y; l.lamp = this.L.lamp.value; l.on = this.L.on.value; l.i = this.fields.indexOf(F.f);
    return l;
  }
  stamp() { return Math.round(this.L.day.value.y * 50) * 10 + Math.round(this.L.on.value * 4) + (this.L.switches?.flips ?? 0) * 100000; }
}
