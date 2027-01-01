import type * as THREE from 'three/webgpu';
import type { Ctx } from '../core/types.ts';
import { awaitingDriver } from '../modules/vehicles/nsound/ignition.ts';
import type { Any } from './api.ts';
import { lampKey, sceneryLamps, tap, type LampTap } from './envlink-tap.ts';
import { RoomLamps } from './inlamps-rooms.ts';



interface Lamp { kind: string; id: number; pos: number[]; range: number; color: number[]; decay: number; level: number; dir: number[]; cone: number; soft: number; own: boolean; vehicle: number }
interface Offer extends Lamp { score: number }
interface Flash { id: number; x: number; y: number; z: number; r: number; g: number; b: number; size: number; life: number; power: number; at: number }

const HEAD = [1, 0.88, 0.72], TAIL = [1, 0.04, 0.03], RED = [1, 0.08, 0.06], BLUE = [0.1, 0.3, 1], AMBER = [1, 0.5, 0.04], WHITE = [0.9, 0.95, 1], WARM = [1, 0.95, 0.82], FIRE = [1, 0.4, 0.1];
const CONE = Math.cos(0.6);
const CAR = 0, OTHER = 1 << 24, FLASH = 1 << 25, PLACED = 1 << 26;
const offer = (): Offer => ({ kind: 'other', id: 0, pos: [0, 0, 0], range: 1, color: [0, 0, 0], decay: 2, level: 1, dir: [0, -1, 0], cone: -1, soft: 0, own: false, vehicle: -1, score: 0 });
const byScore = (a: Offer, b: Offer) => a.score - b.score;

export class MovingLamps implements LampTap {
  private ctx: Ctx;
  private pool: Offer[] = [];
  private order: Offer[] = [];
  private n = 0;
  private flashes: Flash[] = [];
  private serial = 0;
  private told: { kind: string; id: number; v: number[] }[] = [];
  private toldN = 0;
  private toldAt = -1;
  private head: THREE.SpotLight | null = null;
  private fire: THREE.PointLight | null = null;
  private fx: THREE.Object3D | null = null;
  private placed: Any;
  private rooms: RoomLamps;
  private ids = new WeakMap<object, number>();
  private ex = 0; private ey = 0; private ez = 0;
  private reach = 120;

  constructor(ctx: Ctx, env: Any) {
    this.ctx = ctx;
    this.placed = env.host.lamps?.fixed?.() ?? null;
    this.rooms = new RoomLamps(ctx, env);
  }

  open() { tap.to = this; }
  close() { if (tap.to === this) tap.to = null; this.flashes.length = 0; this.toldN = 0; }

  flash(x: number, y: number, z: number, c: readonly number[], size: number, life: number, power: number) {
    const now = this.ctx.time;
    for (const f of this.flashes) if (now - f.at < f.life && Math.hypot(f.x - x, f.y - y, f.z - z) < 3) {
      if (size * power > f.size * f.power) Object.assign(f, { x, y, z, r: c[0], g: c[1], b: c[2], size, life, power, at: now });
      return;
    }
    if (this.flashes.length >= 8) this.flashes.shift();
    this.flashes.push({ id: FLASH + (this.serial++ & 0xffff), x, y, z, r: c[0], g: c[1], b: c[2], size, life: Math.max(life, 0.05), power, at: now });
  }

  private tell(kind: string, id: number) {
    if (this.toldAt !== this.ctx.time) { this.toldAt = this.ctx.time; this.toldN = 0; }
    const t = (this.told[this.toldN++] ??= { kind, id, v: [] });
    t.kind = kind; t.id = id;
    return t.v;
  }
  beam(kind: 'search' | 'torch', id: number, x: number, y: number, z: number, tx: number, ty: number, tz: number, r: number, level: number) {
    const v = this.tell(kind, OTHER + (kind === 'search' ? 0 : 16 + (id & 0xffff)));
    v[0] = x; v[1] = y; v[2] = z; v[3] = tx; v[4] = ty; v[5] = tz; v[6] = r; v[7] = level;
  }
  flare(id: number, x: number, y: number, z: number, level: number) {
    const v = this.tell('flare', OTHER + 0x20000 + id);
    v[0] = x; v[1] = y; v[2] = z; v[7] = level;
  }

  private add(kind: string, id: number, x: number, y: number, z: number, range: number, c: readonly number[], power: number, level: number, decay = 2, weight = 1): Offer {
    const o = (this.pool[this.n++] ??= offer());
    o.kind = kind; o.id = id; o.pos[0] = x; o.pos[1] = y; o.pos[2] = z; o.range = range;
    const k = power * level;
    o.color[0] = c[0] * k; o.color[1] = c[1] * k; o.color[2] = c[2] * k;
    o.decay = decay; o.level = Math.min(1, level); o.dir[0] = 0; o.dir[1] = -1; o.dir[2] = 0; o.cone = -1; o.soft = 0; o.own = false; o.vehicle = -1;
    o.score = Math.hypot(x - this.ex, y - this.ey, z - this.ez) * weight;
    return o;
  }
  private aim(o: Offer, dx: number, dy: number, dz: number, cone: number, soft: number) {
    const l = Math.hypot(dx, dy, dz) || 1;
    o.dir[0] = dx / l; o.dir[1] = dy / l; o.dir[2] = dz / l; o.cone = cone; o.soft = soft;
    return o;
  }

  gather(link: Any) {
    const { ctx } = this, e = ctx.camera.matrixWorld.elements, now = ctx.time;
    this.ex = e[12]; this.ey = e[13]; this.ez = e[14]; this.reach = link.lampRange; this.n = 0;
    this.cars(link.night, now);

    if (this.toldAt === now) for (let i = 0; i < this.toldN; i++) {
      const { kind, id, v } = this.told[i];
      if (kind === 'flare') { this.add('fire', id, v[0], v[1] + 0.4, v[2], 6, RED, 8, v[7]); continue; }
      const dx = v[3] - v[0], dy = v[4] - v[1], dz = v[5] - v[2], len = Math.hypot(dx, dy, dz) || 1, far = kind === 'search';
      const o = this.aim(this.add(kind, id, v[0], v[1], v[2], len + 12, far ? WHITE : WARM, far ? 4000 : 60, v[7]), dx, dy, dz, Math.cos(Math.atan(v[6] / len)), 0.4);
      o.score = Math.hypot(v[3] - this.ex, v[4] - this.ey, v[5] - this.ez) * 0.5;
    }

    this.fx ??= ctx.scene.children.find((o) => o.name === 'fx') ?? null;
    if (this.fx && !this.fire?.parent) this.fire = (this.fx.children.find((o) => (o as Any).isPointLight) as THREE.PointLight) ?? null;
    const F = this.fire;
    if (F?.parent && F.intensity > 0.05) {
      const o = this.add('fire', OTHER + 1, F.position.x, F.position.y, F.position.z, F.distance || 18, FIRE, 30, 1, F.decay, 0.7);
      o.color[0] = F.color.r * F.intensity; o.color[1] = F.color.g * F.intensity; o.color[2] = F.color.b * F.intensity; o.level = Math.min(1, F.intensity / 30);
    }

    let w = 0;
    for (const f of this.flashes) {
      const t = (now - f.at) / f.life;
      if (t >= 1 || t < 0) continue;
      this.flashes[w++] = f;
      const k = 6 * f.size * f.power * (1 - t);
      const o = this.add('flash', f.id, f.x, f.y, f.z, Math.min(30, 4 + f.size * 5), FIRE, 0, 1 - t, 2, 0.7);
      o.color[0] = f.r * k; o.color[1] = f.g * k; o.color[2] = f.b * k;
    }
    this.flashes.length = w;

    if (this.placed && link.lampLevel > 0) {
      const level = link.lampLevel;
      this.rooms.look();
      this.placed.around(this.ex, this.ez, Math.min(this.reach, 60), (l: Any) => {
        let id = this.ids.get(l);
        if (id === undefined) this.ids.set(l, (id = sceneryLamps.has(lampKey(l.x, l.y, l.z)) ? -1 : PLACED + (this.serial++ & 0xfffff)));
        if (id < 0 || this.rooms.has(l)) return;
        const k = this.placed.power(l) * level, o = this.add('lamp', id, l.x, l.y, l.z, l.range, FIRE, 0, level, 2, 1.5);
        o.color[0] = l.color.r * k; o.color[1] = l.color.g * k; o.color[2] = l.color.b * k;
      });
    }

    const out = link.lamps, max = Math.max(0, Math.min(out.max, link.lampMax | 0));
    const list = this.order;
    list.length = this.n;
    for (let i = 0; i < this.n; i++) list[i] = this.pool[i];
    if (this.n > 1) list.sort(byScore);
    out.count = Math.min(max, this.n);
    for (let i = 0; i < out.count; i++) {
      const a = list[i], b: Lamp = out.list[i];
      b.kind = a.kind; b.id = a.id; b.range = a.range; b.decay = a.decay; b.level = a.level; b.cone = a.cone; b.soft = a.soft; b.own = a.own; b.vehicle = a.vehicle;
      for (let j = 0; j < 3; j++) { b.pos[j] = a.pos[j]; b.color[j] = a.color[j]; b.dir[j] = a.dir[j]; }
    }
  }

  private cars(night: number, time: number) {
    const V = this.ctx.services.vehicles;
    if (!V?.all) return;
    const mine: Any = V.current ?? null, dark = night > 0.2;
    if (mine && !this.head) this.head = (this.ctx.scene.children.find((o) => o.name === 'vehicles')?.children.find((o) => (o as Any).isSpotLight) as THREE.SpotLight) ?? null;
    const H = this.head;
    if (mine && H && H.intensity > 0) {
      const p = H.position, t = H.target.position, full = mine.spec?.two ? 120 : 360;
      const o = this.aim(this.add('head', CAR + mine.id * 4, p.x, p.y, p.z, H.distance || 70, HEAD, 0, H.intensity / full, H.decay), t.x - p.x, t.y - p.y, t.z - p.z, Math.cos(H.angle), H.penumbra);
      o.color[0] = H.color.r * H.intensity; o.color[1] = H.color.g * H.intensity; o.color[2] = H.color.b * H.intensity;
      o.own = true; o.vehicle = mine.id; o.score = -1;
    }
    for (const v of V.all as readonly Any[]) {
      const work = v.model?.work, siren = v.siren && v.spec?.emergency;
      if (!dark && !siren && !work) continue;
      if (!(v.lights || siren || work || v.braking) || v.flooded || v.sheltered || v.object?.visible === false) continue;
      const p = v.position, d = Math.hypot(p.x - this.ex, p.z - this.ez);
      if (d > this.reach) continue;
      const own = v === mine, two = !!v.spec?.two, M = v.model, c = Math.cos(v.yaw), s = Math.sin(v.yaw);
      const on = v.driver !== 'none' && v.health > 0 && !awaitingDriver(v), id = CAR + v.id * 4;
      const at = (kind: string, k: number, lx: number, ly: number, lz: number, range: number, col: number[], power: number, level: number, decay = 2, weight = 1) => {
        const o = this.add(kind, id + k, p.x + lx * c + lz * s, p.y + ly, p.z - lx * s + lz * c, range, col, power, level, decay, weight);
        o.vehicle = v.id; o.own = own; if (own) o.score = -0.5;
        return o;
      };
      const lit = v.lights && v.health > 0;
      if (dark && lit && !(own && H)) {
        const hz = M?.head?.[2] ?? -v.size.z / 2, hy = Math.max(M?.head?.[1] ?? 0.7, 0.7) + 1;
        this.aim(at('head', 0, 0, hy, hz + 1, two ? 50 : 110, HEAD, two ? 120 : 360, night, 1.1), -s * 13, -hy, -c * 13, CONE, 0.9);
      }
      const brake = on && v.braking;
      if (dark && !two && (lit || brake) && d < 75) at('tail', 1, 0, M?.tail?.[1] ?? 0.9, (M?.tail?.[2] ?? v.size.z / 2) + 0.4, brake ? 8 : 5, TAIL, brake ? 10 : 4, night, 2, 2);
      if (siren) {
        const ph = (time * 1.6 + v.id * 0.37) % 1;
        if ((ph * 8) % 1 < 0.65) {
          const left = ph < 0.5;
          at('emergency', 2, left ? -0.4 : 0.4, (M?.beacon?.[1] ?? v.size.y + 0.1) + 0.3, M?.beacon?.[2] ?? 0, 16, !left && v.kind === 'police' ? BLUE : RED, 60, 0.25 + 0.75 * night, 2, 0.5);
        }
      } else if (on && work && dark) {
        const white = work.color === 'white', ph = (time * (white ? 1.4 : 1.1) + v.id * 0.37) % 1, half = (ph * 2) % 1;
        if (half < 0.22 || (half > 0.34 && half < 0.56)) at('emergency', 2, (ph < 0.5 ? -0.6 : 0.6), (M?.beacon?.[1] ?? v.size.y) + 0.3, M?.beacon?.[2] ?? 0, 10, white ? WHITE : AMBER, 20, night);
      }
    }
  }
}
