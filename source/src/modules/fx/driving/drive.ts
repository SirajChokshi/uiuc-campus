import { roofGrind } from '../ngarage/roofgrind.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { burnOn } from '../../traffic/nchase/scene.ts';
import type { Track } from '../decals.ts';
import { C, GREEN, type Effects, type RGB } from '../effects.ts';
import type { Surface } from '../ground.ts';
import { CHIP, HIT, MODE, TILE } from '../pool.ts';
import { skid } from '../ngarage/skid.ts';
import { DECAL_LIFT, type Fx } from '../system.ts';
import { HARD, nearestTouch, stillBeside, type Touch } from './contact.ts';
import { ventEngine } from '../drive-smoke/index.ts';
import { scrapeWall } from '../nbridge1/wallmarks.ts';
import { matterOfTag, shed } from './crash.ts';
import { FAR } from '../rendering/lightpop/steady.ts';
import { LAMPS } from './lamps.ts';
import { METAL, axleSlip, burntSlip, ruts, clamp01, damageOf, engineBay, fireStrength, looseOf, ramp, roadSpray, skidMark, tyreSmoke, type Damage, type Loose, type Matter } from './model.ts';

const HAZE: RGB = [0.56, 0.57, 0.6], TURF: RGB = [0.4, 0.36, 0.24], MIST: RGB = [0.5, 0.53, 0.56], MUD: RGB = [0.06, 0.045, 0.028], EARTH: RGB = [0.08, 0.065, 0.035];

export interface Car { v: Vehicle; vx: number; vz: number; acc: number; slip: number; surf: Surface; tracks: Track[]; wheels: [number, number][]; burn: number; scorched: boolean; more: More }
export interface Run { dt: number; g: number; grounded: boolean; speed: number; fwd: number; fx: number; fz: number; lod: number; hp: number; dist: number; mine: boolean; heavy: boolean; dynamic: boolean }

interface Wheel { surf: Surface; hold: number; mark: number; carry: number; dirt: RGB; puff: number; spray: number }

export class More {
  readonly w: Wheel[];
  readonly bay: { y: number; z: number };
  readonly dmg: Damage = damageOf(1);
  readonly tint: [number, number, number] = [0.3, 0.3, 0.3];
  readonly touch: Touch = { nx: 0, nz: 0, gap: 0 };
  live = false; sense = 0; heat = 0;
  rub = 0; glide = 0; spark = 0; matter: Matter = METAL; touched: unknown = null;
  since = 99; air = 0; fall = 0;
  constructor(v: Vehicle, wheels: number, surf: Surface) {
    this.w = Array.from({ length: wheels }, () => ({ surf, hold: 0, mark: 0, carry: 0, dirt: MUD, puff: 0, spray: 0 }));
    this.bay = engineBay(v.kind, v.size, v.seat);
  }
  reset() {
    this.sense = this.heat = this.rub = this.glide = this.air = this.fall = 0;
    for (const w of this.w) w.hold = w.mark = w.carry = 0;
  }
}

function bit(fx: Effects, surf: Surface, l: Loose, mud: boolean, x: number, gy: number, z: number, vx: number, vy: number, vz: number) {
  if (fx.chips.fill > 0.7) return;
  const blade = l.blades && fx.rand() < (mud ? 0.5 : 0.85);
  const c = fx.chip(x, gy + 0.12, z, gy, blade ? CHIP.leaf : CHIP.chunk, mud && !blade ? MUD : blade ? fx.pick(GREEN) : surf.bits ?? surf.color, l.size * fx.r(0.6, 1.3) * (mud && !blade ? 1.2 : 1));
  if (blade) { c.drag = 2.2; c.flutter = 0.25; c.stretch = 0.55; c.wind = 0.2; vy *= 1.5; }
  else c.bounce = mud ? 0.02 : l.bounce;
  c.vel(vx, vy, vz); c.life = 1.8; c.rest = 0.4;
  fx.chips.spawn(c);
}

export class Drive {
  private s: Fx;
  private p: V3 = { x: 0, y: 0, z: 0 };
  private vel: V3 = { x: 0, y: 0, z: 0 };
  private trail: V3 = { x: 0, y: 0, z: 0 };
  private others = 0;

  constructor(s: Fx) { this.s = s; }

  private at(v: Vehicle, lx: number, ly: number, lz: number) {
    const c = Math.cos(v.yaw), s = Math.sin(v.yaw), p = this.p;
    p.x = v.position.x + lx * c + lz * s; p.y = v.position.y + ly; p.z = v.position.z - lx * s + lz * c;
    return p;
  }
  private inherit(c: Car, k: number) { this.vel.x = c.vx * k; this.vel.y = 0; this.vel.z = c.vz * k; return this.vel; }
  engine(m: More, v: Vehicle) { return this.at(v, 0, m.bay.y, m.bay.z); }

  begin() {
    const s = this.s, f = s.fire, t = s.fx.now;
    s.lamps.clear(); this.others = 0;
    if (f.hold > 0) {
      const I = Math.min(1.5, f.power) * (0.25 + 0.75 * s.dark) * (1.8 + 0.4 * Math.sin(t * 17) * Math.sin(t * 7.3));
      s.lamps.add(f.x, f.y + 1, f.z, 5, I, I * 0.36, I * 0.08);
    }
  }

  run(c: Car, r: Run) {
    const m = c.more, two = c.wheels.length === 2;
    if (r.dynamic) this.landing(c, r);
    this.tyres(c, r);
    if (r.dynamic && !two && r.speed > 3 && (r.mine || (r.dist < 35 && this.others < 3))) { if (!r.mine) this.others++; this.scrape(c, r); }
    else m.rub = m.glide = 0;
    roofGrind(this.s, c, r);
    this.damage(c, r);
    if (this.s.dark > 0.15) this.lamps(c, r);
    m.sense -= r.dt;
  }

  private tyres(c: Car, r: Run) {
    const s = this.s, fx = s.fx, { v, more: m } = c, { dt, lod, speed, fx: hx, fz: hz } = r;
    const two = c.wheels.length === 2, rear = two ? 1 : 2, close = r.mine || r.dist < 40;
    const h = r.dynamic ? v.handling : undefined, wet = s.wet;
    const rx = -hz, rz = hx, cross = speed > 1 ? Math.abs(c.vx * rx + c.vz * rz) / speed : 0;
    const slip = Math.max(c.slip, (h?.drift ?? 0) * 0.75 * ramp(0.12, 0.35, cross) * ramp(4, 9, speed));
    const spin = Math.max(h?.wheelspin ?? 0, !v.braking && speed < 9 && (v.throttle ?? 0) > 0.3 && c.slip > 0.25 ? c.slip : 0);
    const foot = !!v.braking && !(h?.handbrake ?? (r.mine && s.ctx.input?.held('jump')));
    const burnt = !two && (h?.burnout ?? 0) > 0.05 ? h!.driven : undefined;
    const way = r.fwd < -0.5 ? -1 : 1, tw = r.heavy ? 0.34 : two ? 0.07 : 0.22, K = r.heavy ? 1.45 : two ? 0.5 : 1;
    const share = (r.heavy ? 1.1 : two ? 0.45 : 1) * lod, lifeK = 0.65 + 0.35 * Math.min(1, fx.density);
    m.heat += (slip - m.heat) * (1 - Math.exp(-dt * (slip > m.heat ? 4 : 0.8)));
    const sense = r.mine ? m.sense <= 0 && speed > 0.5 : close && m.sense <= 0 && speed > 3;
    if (sense) {
      m.sense = 0.2;
      for (let i = 0; i < c.wheels.length; i++) { const p = this.at(v, c.wheels[i][0], 0, c.wheels[i][1]); m.w[i].surf = s.surface(p.x, p.z, undefined, r.g); }
    }

    for (let i = 0; i < c.wheels.length; i++) {
      const [lx, lz] = c.wheels[i], isRear = i < rear, w = m.w[i], track = c.tracks[i];
      if (!r.grounded) { track.end(); w.hold = 0; continue; }
      const busy = isRear || !!burnt || slip > 0.15 || w.hold > 0 || c.surf.kind === 'water';
      if (!busy) continue;
      const p = this.at(v, lx, 0, lz), px = p.x, pz = p.z;
      if (!close || (speed <= 0.5 && m.sense <= 0)) w.surf = c.surf;
      const surf = w.surf, l = looseOf(surf), gy = s.ground(px, pz, r.g), out = Math.sign(lx);
      const amount = two ? slip : burnt ? burntSlip(slip, isRear, burnt) : axleSlip(slip, isRear, foot, cross);
      const mud = !!l.muddy && wet > 0.35;
      const ox = rx * out, oz = rz * out, bx = -hx * way, bz = -hz * way;

      if (r.mine || r.dist < 50) {
        const y = gy + DECAL_LIFT, width = tw * (1 + 0.5 * cross);
        const want = surf.kind === 'hard' ? skidMark(amount) : 0;
        w.hold = want > 0 ? 0.2 : w.hold - dt;
        w.mark += (want - w.mark) * (1 - Math.exp(-dt * (want > w.mark ? 14 : 6)));
        if (surf.kind === 'hard') {
          if (w.hold > 0) skid(fx.decals, track, c, r, i, px, y, pz, tw, Math.max(0.2, w.mark) * (1 - wet * 0.6), fx.now);
          else if (w.carry > 0.06 && isRear) track.add(fx.decals, 'rut', px, y, pz, tw, w.carry, fx.now, w.dirt);
          else track.end();
          w.carry -= (speed * dt) / 16;
        } else if (ruts(l, surf.kind === 'snow', mud, isRear, two, speed, amount) && (r.mine || r.dist < 30)) {
          track.add(fx.decals, 'rut', px, y, pz, width * 1.15, l.markAlpha * ((l.torn && !mud ? 0.55 : 0.65) + amount * 0.7), fx.now, mud || (l.torn && amount > 0.6) ? MUD : l.mark);
        } else track.end();
        if (l.carry && isRear && close && !two) {
          const most = l.carry * (mud ? 1.3 : 0.3 + amount);
          if (w.carry < most) w.carry = Math.min(1, most, w.carry + speed * dt * 0.3);
          w.dirt = mud ? MUD : l.blades ? EARTH : l.mark;
        }
      } else track.end();

      const smoke = surf.kind === 'hard' ? tyreSmoke(amount, wet) : 0;
      const loose = l.dust && isRear && (speed > 3 || amount > 0.25) ? (surf.kind === 'snow' ? 1 : 1 - ramp(0.1, 0.5, wet)) : 0;
      const drive = ramp(4, 22, speed);
      const rate = smoke > 0 ? (7 + smoke * 23) * (0.75 + 0.25 * m.heat) * (isRear ? 1 : 0.6)
        : loose > 0 ? surf.dust * l.dust * loose * ((l.torn ? ramp(5, 22, speed) * 30 + 3 : drive * 44 + 6) + ramp(0.25, 1, amount) * 24) : 0;
      if (rate > 0) {
        const inc = rate * share * dt, n = Math.min(6, Math.floor(w.puff + inc));
        w.puff = (w.puff + inc) % 1;
        fx.spawned[smoke > 0 ? 'smoke' : 'dust'] += n;
        for (let j = 0; j < n; j++) {
          const lag = ((j + fx.rand()) / n) * dt, x = px - c.vx * lag + ox * 0.22 + bx * (isRear ? 0.35 : 0), z = pz - c.vz * lag + oz * 0.22 + bz * (isRear ? 0.35 : 0);
          if (smoke > 0) {
            const q = fx.puff(x, gy + 0.22, z, gy + 0.3, HAZE, 0.15 + smoke * 0.17);
            const o = fx.r(0.3, 1.3), keep = fx.r(0.4, 0.62), fling = spin * 3;
            q.vel(c.vx * keep + ox * o + bx * fling + fx.sym(0.5), fx.r(0.2, 0.8) + spin * 0.5, c.vz * keep + oz * o + bz * fling + fx.sym(0.5));
            q.size(0.65 * K, (2 + fx.r(0.4, 1.6) * (0.5 + smoke * 0.6)) * K);
            q.life = fx.r(1.6, 3) * lifeK; q.drag = 1.7; q.gravity = -0.55; q.wind = 0.8; q.swirl = 0.5;
            q.fadeIn = 0.08; q.fadeOut = 0.25; q.erode = 0.6; q.spin = fx.sym(0.8);
            fx.loosen(q, 0.3);
          } else {
            const hard = Math.max(drive, amount), broad = !l.falls && l.hang > 1 && fx.rand() < 0.3;
            const q = fx.puff(x, gy + 0.22, z, gy + 0.25, l.torn ? TURF : surf.color, surf.kind === 'snow' ? 0.4 : l.falls ? 0.36 : l.torn ? 0.1 + 0.14 * amount + 0.06 * drive : broad ? 0.2 : 0.28 + 0.16 * hard);
            const o = fx.r(-0.6, 1.2), keep = fx.r(0.6, 0.8), fling = spin * 3 + amount;
            q.vel(c.vx * keep + ox * o + bx * fling + fx.sym(0.5), l.falls ? fx.r(1.4, 2.8) * (0.6 + hard * 0.6) : fx.r(0.4, 1.2), c.vz * keep + oz * o + bz * fling + fx.sym(0.5));
            q.size(0.8 * K, (broad ? fx.r(3.2, 4.4) : fx.r(1.8, 2.8) + hard * 0.9) * K);
            q.life = (broad ? fx.r(2.4, 3.2) : fx.r(1.3, 2.2)) * l.hang * lifeK;
            q.drag = l.falls ? 2.2 : 1.8; q.gravity = l.falls ? 1.3 : -0.25; q.wind = 0.8; q.swirl = 0.5; q.fadeIn = 0.08; q.fadeOut = 0.25;
            fx.loosen(q, broad ? 1 : l.falls ? 0.2 : l.torn ? 0.7 : 0.45);
          }
        }
      } else w.puff = 0.9;

      if (isRear && l.bits && close && (amount > 0.28 || spin > 0.3 || (c.acc > 4.5 && speed > 1) || speed > 12)) {
        const k2 = (4 + amount * 24 + spin * 16) * l.bits * (mud ? 1.4 : 1) * (l.torn && amount < 0.28 ? 0.8 : 1);
        for (let j = fx.n(k2 * share * dt); j > 0; j--) {
          const f = (1.5 + amount * 3 + spin * 4) * fx.r(0.5, 1.3);
          bit(fx, surf, l, mud, px + bx * 0.3, gy, pz + bz * 0.3, c.vx * 0.6 + bx * f + fx.sym(0.9), fx.r(1.2, 3.2), c.vz * 0.6 + bz * f + fx.sym(0.9));
        }
      }

      const wade = surf.kind === 'water';
      let water = wade ? ramp(0.8, 6, speed) * 1.6 : surf.kind === 'hard' || surf.kind === 'turf' ? roadSpray(speed, wet) : 0;
      if (!isRear) water *= wade ? 1 : 0.35;
      if (water <= 0.02) continue;
      water *= 0.8 + 0.2 * Math.sin(px * 0.21 + pz * 0.13) * Math.sin(pz * 0.17 - px * 0.07);
      const inc = (8 + water * 34) * share * dt * (isRear ? 1 : 0.6), n = Math.min(6, Math.floor(w.spray + inc));
      w.spray = (w.spray + inc) % 1;
      fx.spawned.splash += n;
      for (let j = 0; j < n; j++) {
        const lag = ((j + fx.rand()) / n) * dt, a = Math.min(1.5, water);
        const x = px - c.vx * lag + bx * 0.35 + ox * 0.12, z = pz - c.vz * lag + bz * 0.35 + oz * 0.12;
        const keep = fx.r(0.72, 0.86), o = fx.r(0.2, 0.9) + (wade ? 2 : 0);
        if (close || j === 0) {
          const q = fx.s.reset().at(x, gy + 0.2, z).color(MIST[0], MIST[1], MIST[2], Math.min(1, (0.2 + 0.26 * a) * fx.boost));
          q.vel(c.vx * keep + ox * o + fx.sym(0.3), fx.r(0.9, 1.7) + a * (wade ? 2.2 : 0.9), c.vz * keep + oz * o + fx.sym(0.3)).size(0.3 * K, (0.55 + 0.6 * a) * K);
          q.mode = MODE.sheet; q.tile = TILE.spray; q.stretch = 2.2; q.life = fx.r(0.28, 0.42) + (wade ? 0.3 : 0);
          q.gravity = 7; q.drag = 0.7; q.floor = gy + 0.12; q.hit = HIT.slide; q.fadeIn = 0.1; q.fadeOut = 0.35; q.erode = 0.6; q.sheen = 1;
          fx.soft.spawn(q);
        }
        if (fx.rand() < 0.55 || !close) {
          const q = fx.puff(x, gy + 0.35, z, gy + 0.3, MIST, 0.09 + 0.14 * a);
          q.tile = TILE.wisp + (j & 1);
          q.vel(c.vx * 0.8 + ox * o * 0.7, fx.r(0.5, 1.2), c.vz * 0.8 + oz * o * 0.7).size(0.6 * K, (1.2 + 1.1 * a) * K * fx.r(0.85, 1.15));
          q.life = fx.r(0.6, 1.1); q.drag = 1.1; q.gravity = 0.5; q.sheen = 1; q.fadeIn = 0.15; q.fadeOut = 0.2;
          fx.soft.spawn(q);
        }
        if (close) for (let d = wade ? 3 : 1; d > 0; d--) {
          const q = fx.s.reset().at(x, gy + 0.15, z).color(0.62, 0.66, 0.7, 0.4).size(fx.r(0.014, 0.024));
          q.vel(c.vx * keep + ox * o * 1.4 + fx.sym(0.8), fx.r(1.2, 3) * (wade ? 1.4 : 1), c.vz * keep + oz * o * 1.4 + fx.sym(0.8));
          q.mode = MODE.streak; q.tile = TILE.drop; q.stretch = 0.012; q.gravity = 9.8; q.drag = 0.5; q.life = 0.8; q.floor = gy; q.hit = HIT.die; q.fadeIn = 0; q.sheen = 1;
          fx.soft.spawn(q);
        }
      }
    }
  }

  private landing(c: Car, r: Run) {
    const { v, more: m } = c, h = v.handling;
    let force = 0;
    if (h) {
      const since = h.sinceLanding ?? 99;
      if (since < m.since && since < 0.3 && (h.landing ?? 0) > 3) force = h.landing!;
      m.since = since;
    } else if (v.position.y - r.g > 0.8) { m.air += r.dt; m.fall = Math.max(m.fall, -v.body!.linvel().y); }
    else { if (m.air > 0.3 && m.fall > 4) force = m.fall; m.air = m.fall = 0; }
    if (!force || r.dist > 60) return;
    const s = this.s, k = ramp(3, 12, force), at = { x: v.position.x, y: r.g + 0.1, z: v.position.z }, vel = { x: c.vx * 0.4, y: 0, z: c.vz * 0.4 };
    const two = c.wheels.length === 2;
    s.defer(() => {
      if (c.surf.kind === 'water' || (s.wet > 0.5 && c.surf.kind === 'hard')) s.auto('splash', at, { count: Math.ceil(16 + k * 30), scale: 1.2, radius: v.size.x / 2, velocity: vel, floor: r.g, film: c.surf.kind !== 'water' });
      else s.auto('dust', at, { count: Math.ceil((6 + k * 10) * (0.4 + s.fx.density * 0.6)), scale: (two ? 0.5 : 0.8) + k * 0.5, radius: v.size.x / 2, rgb: c.surf.color, alpha: c.surf.dust ? 0.8 : 0.4, velocity: vel, floor: r.g });
    });
  }

  private scrape(c: Car, r: Run) {
    const s = this.s, fx = s.fx, { v, more: m } = c, t = m.touch, h = v.handling, told = clamp01(h?.scrape ?? 0);
    const speed = r.speed;
    if (nearestTouch(s.ctx.physics, v.body!, told > 0 ? 0.6 : m.rub > 0 ? 0.3 : 0.1 + speed * Math.min(r.dt, 0.02), t)) {
      if (told <= 0 && m.rub <= 0) {
        const reach = v.size.x / 2 + 1.2, way = c.vz * t.nx - c.vx * t.nz < 0 ? -1.5 : 1.5;
        if (!stillBeside(s.ctx.physics, v.position, t, reach, HARD, -t.nz * way, t.nx * way) || !stillBeside(s.ctx.physics, v.position, t, reach, HARD)) return;
      }
      const key = t.tag?.id ?? t.tag?.kind;
      if (key !== m.touched) { m.touched = key; m.matter = t.tag?.kind === 'vehicle' ? METAL : matterOfTag(s, t.tag?.kind, t.tag?.id); }
      m.rub = 0.12;
    } else {
      m.rub -= r.dt; m.glide -= r.dt;
      if ((m.rub <= 0 || m.glide > 0) && !(m.glide > 0 && stillBeside(s.ctx.physics, v.position, t, v.size.x / 2 + 0.6))) { m.rub = m.glide = 0; return; }
    }
    if (told > 0) m.glide = 0.6;
    let tx = -t.nz, tz = t.nx, along = c.vx * tx + c.vz * tz;
    if (along < 0) { tx = -tx; tz = -tz; along = -along; }
    if (c.vx * t.nx + c.vz * t.nz > 2.5) { m.rub = m.glide = 0; return; }
    const k = ramp(3, 22, along);
    if (k <= 0 || Math.abs(r.fwd) < speed * 0.75) { m.rub = m.glide = 0; return; }

    if (Math.abs(-r.fz * t.nx + r.fx * t.nz) < 0.5) { m.rub = m.glide = 0; return; }

    const rx = -r.fz, rz = r.fx, lean = rx * t.nx + rz * t.nz, side = lean > 0 ? -1 : 1, hl = v.size.z / 2, tail = r.fwd > 0 ? 1 : -1;
    const p = this.at(v, side * (v.size.x / 2), 0, tail * hl * 0.85), gy = r.g;
    const x = p.x + t.nx * 0.15 - tx * 0.2, y = Math.max(gy, v.position.y) + (r.heavy ? 0.85 : 0.6), z = p.z + t.nz * 0.15 - tz * 0.2, M = m.matter;
    const lod = Math.max(0.5, fx.density), burst = 0.75 + 0.25 * Math.sin(fx.now * 23) * Math.sin(fx.now * 9.1 + 2);

    s.counts.scrape++;
    scrapeWall(s, v, t, M, x, y, z, k);
    const n = fx.n((130 + k * 260) * M.sparks * burst * lod * r.dt);
    fx.spawned.sparks += n;
    for (let i = 0; i < n; i++) {
      const lag = fx.rand() * r.dt, a = fx.r(-0.35, 0.3);
      const q = fx.s.reset().at(x - c.vx * lag + tx * a, y + fx.sym(0.2), z - c.vz * lag + tz * a).color(1, fx.r(0.38, 0.52), fx.r(0.1, 0.18)).to(1, 0.45, 0.3);
      const carry = along - fx.r(2, 8), o = fx.r(0.2, 2.2), w = fx.r(0.03, 0.042);
      q.vel(tx * carry + t.nx * o + fx.sym(0.3), fx.r(-1, 3), tz * carry + t.nz * o + fx.sym(0.3));
      q.mode = MODE.streak; q.tile = TILE.streak; q.size(w, w * 0.6); q.stretch = Math.min(0.03, 0.4 / (along + 4)); q.life = fx.r(0.2, 0.5);
      q.gravity = 9.8; q.drag = 0.6; q.glow = 4 + s.dark * 3.5; q.fadeIn = 0; q.fadeOut = 0.5; q.floor = gy + 0.02; q.hit = HIT.bounce; q.bounce = 0.35;
      fx.soft.spawn(q);
    }
    if (M.sparks > 0.5 && fx.rand() < r.dt * 18) {
      const q = fx.s.reset().at(x + t.nx * 0.15, y, z + t.nz * 0.15).vel(c.vx, 0, c.vz).color(C.spark[0], C.spark[1], C.spark[2], 0.5).size(0.8 + k * 0.6);
      q.tile = TILE.glow; q.life = 0.08; q.glow = 1.6; q.fadeIn = 0; q.fadeOut = 0.2;
      fx.soft.spawn(q);
    }
    if (M.dust >= 1) for (let i = fx.n((14 + k * 20) * M.dust * lod * r.dt); i > 0; i--) {
      fx.spawned.dust++;
      const q = fx.puff(x + t.nx * 0.2, y, z + t.nz * 0.2, gy + 0.2, M.haze, 0.16);
      q.vel(c.vx * 0.35 + t.nx * 0.8, fx.r(0, 0.7), c.vz * 0.35 + t.nz * 0.8).size(0.3, fx.r(1, 1.6)); q.life = fx.r(0.7, 1.3); q.drag = 2.5;
      fx.loosen(q, 0.3);
    }
    shed(fx, M, x, y, z, gy, (4 + k * 12) * lod * r.dt, c.vx * 0.4 + t.nx * 1.2, c.vz * 0.4 + t.nz * 1.2, 1.6);
  }

  private damage(c: Car, r: Run) {
    const s = this.s, fx = s.fx, { v, more: m } = c, { dt, hp, speed } = r;
    if (hp >= 0.5 || c.wheels.length === 2) { c.scorched = false; c.burn = 0; ventEngine(s, c, r); return; }
    if (c.surf.kind === 'water' && s.ctx.services.vehicles?.status?.(v).condition === 'flooded') return;
    const ev = !!v.object.userData.electric, d = damageOf(hp, ev, m.dmg), size = v.size, y = v.position.y;
    c.burn = hp <= 0 ? burnOn(v, c.burn, dt) : 0;
    const fire = hp <= 0 ? fireStrength(c.burn) : 0, spent = hp <= 0 ? ramp(40, 110, c.burn) : 0;
    const who = s.ctx.services?.player, seen = who?.wipingOut && Math.hypot(who.position.x - v.position.x, who.position.z - v.position.z) < 18 ? 0.25 : 1;
    if (ventEngine(s, c, r)) return;
    const K = r.heavy ? 1.5 : 1, lod = Math.max(r.lod, 0.3) * seen, back = v.kind === 'bus' ? -1 : 1;
    const nose = -back * (size.z / 2 - 0.2);
    const tr = this.trail, fill = 1 + Math.min(1.5, speed / 12);
    tr.x = c.vx * dt; tr.z = c.vz * dt;

    const surge = 0.75 + 0.35 * Math.sin(fx.now * 2.1 + v.id) * Math.sin(fx.now * 0.8 + v.id);
    const ns = fx.n(d.steam * surge * 12 * fill * lod * dt);
    if (ns) {
      const p = fx.rand() < 0.45 ? this.at(v, fx.sym(size.x * 0.25), m.bay.y - 0.25, nose) : this.at(v, fx.sym(size.x * 0.3), m.bay.y, m.bay.z + back * 0.4);
      fx.emit('steam', p, { count: ns, scale: 0.55 * K, alpha: 1.1, velocity: this.inherit(c, 0.6), trail: tr, stream: true, floor: y, radius: 0.12, linger: 0.75 });
    }
    const nm = fx.n(d.smoke * (hp <= 0 ? 15 : 13) * (1 - spent * 0.6) * fill * lod * dt);
    if (nm) {
      const g = d.shade + spent * 0.2, p = this.engine(m, v);
      m.tint[0] = g; m.tint[1] = g; m.tint[2] = g * (ev ? 1.05 : 0.97);
      p.y += fire * 0.6 * K;
      fx.emit('smoke', p, { count: nm, scale: (0.45 + d.smoke * 0.45 + fire * 0.15 - spent * 0.35) * K, rgb: m.tint, alpha: 0.6 + d.smoke * 0.4 - spent * 0.35,
        velocity: this.inherit(c, 0.6), trail: tr, stream: true, floor: y, radius: 0.25 * K * (1 + fire * 0.4), linger: 0.85 + fire * 0.35 });
    }
    if (d.lick > 0 && Math.sin(fx.now * 1.7 + v.id) + 0.5 * Math.sin(fx.now * 4.3) > 0.9 - d.lick * 1.5) {
      const f = fx.n(16 * d.lick * lod * dt);
      if (f) fx.emit('fire', this.engine(m, v), { count: f, scale: 0.4 * K, velocity: this.inherit(c, 0.9), stream: true, rooted: true, floor: y, radius: 0.2 });
      if ((m.spark -= dt) < 0) { m.spark = fx.r(0.5, 1.8); fx.emit('sparks', this.engine(m, v), { count: 6, scale: 0.7, power: 0.4, velocity: this.vel, floor: y, stream: true }); }
    }
    if (hp > 0) c.scorched = false;
    if (fire <= 0.02) return;
    const grow = 0.4 + 0.6 * ramp(1, 12, c.burn), f = fx.n((10 + 22 * fire) * Math.max(r.lod, 0.4) * dt);
    this.inherit(c, 0.92);
    for (let i = 0; i < f; i++) {
      const p = this.at(v, fx.sym(size.x * 0.4 * grow), m.bay.y + 0.02, m.bay.z + fx.sym(0.4) * grow);
      fx.emit('fire', p, { count: 1, scale: (0.45 + 0.75 * fire) * K * fx.r(0.75, 1.2), velocity: this.vel, stream: true, rooted: true, floor: y, radius: 0.08 });
    }
    if (!c.scorched && speed < 1 && r.grounded && c.burn > 2) { const p = this.engine(m, v); c.scorched = true; s.decal('scorch', { x: p.x, y, z: p.z }, { size: size.x * 1.6, length: size.z * 0.7, yaw: v.yaw }); }
  }

  private lamps(c: Car, r: Run) {
    const { v, more: m } = c, L = this.s.lamps, d = this.s.dark;
    if (v.driver === 'none' || L.count >= LAMPS || (!r.mine && r.dist > (L.steady ? FAR : 25))) return;
    L.steady?.of(v, r.dist, d, r.mine);
    const half = v.size.z / 2;
    if (v.siren) {
      const red = Math.floor(this.s.fx.now * 5) % 2 === 0, p = this.at(v, red ? -0.4 : 0.4, v.size.y + 0.1, 0);
      L.add(p.x, p.y, p.z, 9, red ? 1.8 : 0.15, red ? 0.1 : 0.35, red ? 0.06 : 2.2, 0, 0, true);
    }
    if (!v.lights && !v.braking) return;
    if (c.wheels.length > 2) {
      const p = this.at(v, 0, m.bay.y, half + 0.1), I = (v.braking ? 0.8 : 0.4) * d;
      L.add(p.x, p.y, p.z, (v.braking ? 3.4 : 3) + v.size.x * 0.4, I, I * 0.05, I * 0.02);
    }
    if (v.lights && (!r.mine || this.s.ctx.config.quality === 'low')) {
      const p = this.at(v, 0, 0.8, -half + 0.6), I = 1.8 * d;
      L.add(p.x, p.y, p.z, 20, I, I * 0.93, I * 0.82, r.fx, r.fz);
    }
  }
}
