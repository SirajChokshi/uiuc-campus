import { wrapAngle, yawFromDir } from '../../../core/geo.ts';
import { GROUP, type V3 } from '../../../core/physics.ts';
import type { AgilePose } from '../../characters/api.ts';
import type {} from '../../render/api.ts';
import { memberOf } from '../body.ts';
import { railed } from '../ncol2/rails.ts';
import type { Traversal } from '../moves/parkour.ts';
import { canJump } from '../jumpb/arc.ts';
import type { MeleeService } from '../melee/api.ts';
import { WET } from '../water/depth.ts';
import type { SlideEnd } from './api.ts';
import type { Host, Part } from './host.ts';
import { Crowd } from './slide-crowd.ts';
import { gripOf, Recovery, SLIDE, SlideMotion } from './slide-motion.ts';
import { LEAD, MOVES, SlidePose } from './slide-pose.ts';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const BUFFER = 0.2, AIR_BUFFER = 1.2;
const HARDEST = 11;
const SQUARE = 0.8;
const TOE = 0.9;
const CRAWL = 3.2;

type Phase = 'idle' | 'slide' | 'rise' | 'leap';

export class Slide implements Part {
  phase: Phase = 'idle';
  readonly motion = new SlideMotion();
  readonly recovery = new Recovery();
  readonly look: SlidePose;
  private crowd = new Crowd();
  private h: Host;
  private asked = 0;
  private armed = false;
  private tick = 0;
  private sense = 0;
  private surface = 'concrete';
  private grip = 1;
  private grade = 0;
  private slope = 0;
  private beat = 0;
  private lean = 0;
  private off = 0;
  private stuck = 0;
  private want = 0;
  private drove = false;
  private way: { from: V3; to: V3; t: number; back: boolean } | null = null;
  private refused = 0;
  private clear: V3 = { x: 0, y: 0, z: 0 };
  private rise = 0;
  private riseFor = 0;
  private rx = 0;
  private rz = 0;
  private bonked = false;
  private cx = 0;
  private at: V3 = { x: 0, y: 0, z: 0 };
  private ducked = false;
  private slipped = false;
  private leapt = false;
  private carry = 0;
  private cz = 0;

  constructor(h: Host, pose: AgilePose | null) { this.h = h; this.look = new SlidePose(pose); }

  get low() { return this.phase === 'slide'; }
  get quiet() { return this.phase === 'slide' || (this.phase === 'rise' && this.bonked); }

  private free() {
    const h = this.h, b = h.body;
    if (!h.active || h.locked || h.swing >= 0 || h.mount || h.doors.seq || h.wipes?.active || b.ghost || b.descent.active) return false;
    if (h.cam.director?.active) return false;
    const m = h.melee as Partial<MeleeService> | undefined;
    return !m || (!m.target && (m.action ?? 'none') === 'none' && !m.isFighting?.());
  }
  private wet() { const w = this.h.wading; return w.depth > WET || w.deep || w.swimming; }
  private tight() { const h = this.h; return h.indoors && (!!h.ctx.services.homes?.current || !(h.cam.spacious >= 0.6)); }

  frame(dt: number) {
    const h = this.h, b = h.body;
    if (this.phase !== 'idle' && !this.free()) this.cut();
    if (this.phase === 'idle' && this.look.on && !this.free()) this.look.stop(0.15);
    if (h.agility.asked && this.phase !== 'slide' && h.active && !h.ctx.input.blocked) {
      this.armed = !b.grounded || !!h.jumps.winding;
      this.asked = this.armed ? AIR_BUFFER : BUFFER;
    } else if (this.asked > 0) {
      if (this.armed && !b.grounded && h.agility.key.held()) this.asked = Math.max(this.asked, 0.3);
      this.asked -= dt;
    }
  }

  private start(landed: boolean) {
    const h = this.h, b = h.body, v = b.vel, f = b.feet, st = h.ctx.state;
    if (!this.recovery.ready || !b.grounded || h.jumps.winding || !this.free() || this.wet() || this.tight()) return false;
    if (h.exhausted || st.stamina < SLIDE.cost) return false;
    let sp = Math.hypot(v.x, v.z);
    const made = Math.hypot(h.velocity.x, h.velocity.z);
    if (!landed && made < sp * 0.6) return false;
    sp = Math.min(sp, Math.max(made, h.pace) + 1);
    if (sp < SLIDE.from) return false;
    const k = Math.hypot(v.x, v.z), dx = v.x / k, dz = v.z / k;
    if (h.wishSpeed > 0 && h.wishX * dx + h.wishZ * dz < -0.3) return false;
    const D = b.duck, grade = b.underground ? 0 : D.grade(f, dx, dz);
    if (grade > 0.6) return false;
    if (!b.underground) {
      if (D.walled(f, dx, dz, 0.8, grade)) return false;
      if (h.indoors && (D.cover(f, dx, dz, 4, grade) < 4 || D.ahead(f, dx, dz, 4, grade) < 4 || D.ahead(f, -dz, dx, 1.2) + D.ahead(f, dz, -dx, 1.2) < 1.6)) return false;
    }
    this.asked = 0; this.armed = false;
    this.motion.begin(dx * sp, dz * sp, this.recovery.charge);
    st.stamina = Math.max(1, st.stamina - SLIDE.cost);
    h.rest = 0;
    h.pose.cancel();
    h.jumps.handOver(f.y);
    h.absorb = 0;
    this.phase = 'slide';
    this.grade = this.slope = grade; this.beat = 0; this.lean = this.off = this.stuck = this.refused = 0;
    this.way = null; this.tick = 0.25;
    this.clear = { x: f.x, y: f.y, z: f.z };
    this.feel();
    if (!h.indoors && !b.underground && D.room(f.x, f.y, f.z)) D.set(true, true);
    this.ducked = D.low; this.slipped = false; this.crowd.reset(); this.mark();
    this.emit('start');
    this.tell(0);
    this.look.begin(landed);
    return true;
  }

  private mark() { const f = this.h.body.feet; this.at.x = f.x; this.at.y = f.y; this.at.z = f.z; }

  private feel() {
    const h = this.h, f = h.body.feet, env = h.indoors ? undefined : h.ctx.services.env;
    this.sense = 0.2;
    this.surface = h.surface() || 'concrete';
    let wet = env?.wetness ?? 0, snow = env?.snow ?? 0;
    if ((wet > 0.05 || snow > 0.05) && env?.sheltered?.(f.x, f.y + 0.5, f.z)) wet = snow = 0;
    this.grip = gripOf(this.surface, wet, snow);
  }

  private emit(phase: 'start' | 'hold' | 'end', end?: SlideEnd) {
    const f = this.h.body.feet, m = this.motion;
    this.h.ctx.events.emit('player:slide', { phase, ...(end && { end }), speed: m.speed, surface: this.surface, x: f.x, y: f.y, z: f.z, dx: m.dx, dz: m.dz, handled: false });
  }

  private open = (x: number, y: number, z: number) => {
    const h = this.h, f = h.body.feet;
    if (!h.body.free(x, y, z, GROUP.static | GROUP.ground | GROUP.prop)) return false;
    const d = Math.hypot(x - f.x, z - f.z) || 1;
    if (railed(h.ctx, { from: f, dx: (x - f.x) / d, dz: (z - f.z) / d, length: d, top: f.y + 0.5, kind: 'vault' } as Traversal)) return false;
    return !h.where.enclosure?.(x, y, z) || !!h.where.enclosure(f.x, f.y, f.z);
  };

  private covered() { const b = this.h.body, f = b.feet; return b.duck.low && !b.duck.room(f.x, f.y, f.z); }

  private stand() {
    const h = this.h, b = h.body, f = b.feet;
    if (!b.duck.low) return;
    if (!b.duck.room(f.x, f.y, f.z)) {
      const c = this.clear, s = b.duck.room(c.x, c.y, c.z) ? c : b.findSpot(f.x, f.y, f.z, { max: 6 }) ?? h.safe;
      b.place(s.x, s.y, s.z);
      h.position.set(s.x, s.y, s.z); h.prev.set(s.x, s.y, s.z); h.view.set(s.x, s.y, s.z);
    }
    b.duck.set(false, b.grounded);
  }

  private end(why: SlideEnd) {
    const h = this.h, v = h.body.vel, m = this.motion;
    this.emit('end', why);
    this.stand();
    this.way = null;
    this.recovery.ended(why === 'jump');
    if (why !== 'jump') this.look.finish(why);
    this.phase = 'idle';
    this.rise = 0;
    if (why === 'stop' || why === 'bonk') {
      this.phase = 'rise'; this.bonked = why === 'bonk';
      this.riseFor = this.bonked ? 0.45 : MOVES.stop - 0.1;
      if (!this.bonked) { this.rx = m.dx * m.speed; this.rz = m.dz * m.speed; }
      v.x = this.rx; v.z = this.rz;
    } else if (why === 'jump') { this.phase = 'leap'; this.leapt = false; this.cx = v.x; this.cz = v.z; }
    else if (why === 'run') h.pace = m.speed;
  }

  private cut() {
    if (this.phase === 'slide') this.end('cut');
    this.phase = 'idle'; this.asked = this.carry = 0; this.armed = false; this.drove = false;
    this.look.stop(0.15);
  }

  reset(fade = 0) { this.cut(); this.look.stop(fade); this.recovery.reset(); }

  land(speed: number) {
    if (this.phase !== 'idle' || !(this.asked > 0)) return false;
    if (speed > HARDEST) { this.asked = 0; return false; }
    return this.start(true);
  }

  drive(dt: number) {
    const h = this.h, b = h.body, v = b.vel;
    this.drove = false;
    if (this.phase === 'idle') {
      this.recovery.tick(dt);
      if (!(this.asked > 0) || !b.grounded) return false;
      if (this.armed) { this.armed = false; this.asked = Math.min(this.asked, BUFFER); }
      if (!this.start(b.landed > 0)) return false;
    }
    if (!this.free()) { this.cut(); return false; }
    if (this.phase === 'slide' && (Math.hypot(b.feet.x - this.at.x, b.feet.z - this.at.z) > 0.5 || (this.ducked && !b.duck.low && this.refused <= 0))) { this.cut(); return false; }
    if (this.phase === 'rise') return this.rising(dt);
    if (this.phase === 'leap') {
      if (!h.jumps.winding) { this.phase = 'idle'; return false; }
      v.x = this.cx; v.z = this.cz;
      return true;
    }

    const m = this.motion, f = b.feet, D = b.duck, under = this.covered();
    if (!under) {
      this.clear.x = f.x; this.clear.y = f.y; this.clear.z = f.z;
      if (this.wet() || (this.tight() && h.cam.spacious < 0.4)) {
        if (h.wading.swimming) this.end('cut');
        else if (h.wishSpeed > 0 && m.speed > SLIDE.rest) { v.x = m.dx * m.speed; v.z = m.dz * m.speed; this.end('run'); }
        else { m.speed = Math.min(m.speed, SLIDE.rest); this.end('stop'); }
        return this.phase !== 'idle';
      }
      if (canJump(h.jumpBuffer - dt, b.grounded, h.jumped, h.airTime)) {
        v.x = m.dx * m.speed; v.z = m.dz * m.speed;
        if (!(h.wish.speed > 0)) { h.wish.x = m.dx; h.wish.z = m.dz; h.wish.speed = m.speed; }
        this.end('jump');
        return false;
      }
    }
    const going = h.wishSpeed > 0, held = h.agility.key.held();
    if (b.grounded) {
      if ((this.sense -= dt) <= 0) this.feel();
      if (this.beat++ % 3 === 0) this.slope = b.underground ? h.steps.grade : D.grade(f, m.dx, m.dz);
      this.grade += (this.slope - this.grade) * (1 - Math.exp(-8 * dt));
      const led = !!this.way;
      m.step(h.wishX, h.wishZ, going && !led, this.grade, this.grip, dt);
      if (led) { m.rate = 0; m.speed = Math.max(m.speed, CRAWL); }
      else if (m.spent(going, held) && !under) { this.end(going && !m.braking ? 'run' : 'stop'); return this.phase !== 'idle'; }
      if (this.look.on) {
        const left = m.left(going, held), runs = going && !m.braking && !led;
        if (!this.look.leading) { if (runs && left < LEAD) this.look.lead(true); }
        else if (!runs || left > LEAD + 0.25) this.look.lead(false);
      }
      if (D.low || this.refused > 0) this.scout(dt, under);
      if (this.phase === 'slide' && !this.way && !under) this.meet(dt);
    } else if (this.way) m.speed = Math.max(m.speed, CRAWL);
    if (this.phase !== 'slide') return this.phase !== 'idle';
    v.x = m.dx * m.speed; v.z = m.dz * m.speed;
    this.want = m.speed * dt;
    this.drove = true;
    if ((this.tick -= dt) <= 0) { this.tick += 0.25; this.emit('hold'); }
    return true;
  }

  private meet(dt: number) {
    const h = this.h, b = h.body, f = b.feet, D = b.duck, m = this.motion;
    const people = h.indoors ? undefined : h.ctx.services.pedestrians?.near(f.x, f.z, 1.3);
    const q = people ? this.crowd.meet(f, m.dx, m.dz, m.speed, people, dt) : null;
    if (q) {
      h.character?.impact?.(q.who.position, 0.7);
      const to = m.course + q.turn;
      if (q.halt || (!b.underground && D.ahead(f, -Math.sin(to), -Math.cos(to), 0.8, this.grade) < 0.8)) {
        m.speed = Math.min(m.speed, 1.2);
        this.end('stop');
        return;
      }
      m.deflect(to, q.keep);
      return;
    }
    if (b.underground || m.speed < 2.5 || m.t < 0.1) return;
    const t = D.strike(f, m.dx, m.dz, TOE, this.grade, SQUARE);
    if (!t) return;
    const nx = t.nx, nz = t.nz;
    if (!this.slipped && D.past(f, m.dx, m.dz, TOE)) return;
    this.bonk(nx, nz);
  }

  private scout(dt: number, under: boolean) {
    const b = this.h.body, f = b.feet, D = b.duck, m = this.motion;
    if (this.refused > 0) {
      this.refused -= dt;
      if (this.refused <= 0) { if (D.room(f.x, f.y, f.z) && !D.guarded(f, m.dx, m.dz)) D.set(true, b.grounded); else this.refused = 0.1; }
      return;
    }
    const w = this.way;
    if (w) {
      w.t += dt;
      const tx = w.to.x - f.x, tz = w.to.z - f.z, d = Math.hypot(tx, tz);
      if (!under && (tx * m.dx + tz * m.dz <= 0.05 || (w.back && d < 0.2))) {
        this.way = null;
        if (w.back) { m.course = wrapAngle(m.course + Math.PI); this.bonk(-m.dx, -m.dz, 0.3); }
        return;
      }
      if (d > 0.05) m.course = yawFromDir(tx, tz);
      if (w.t > 3) this.end('cut');
      return;
    }
    if (under) {
      this.way = { from: { ...this.clear }, to: { ...this.clear }, t: 0, back: true };
      return;
    }
    if (this.beat % 3 === 1 && D.guarded(f, m.dx, m.dz)) { D.set(false, b.grounded); this.refused = 0.2; return; }
    const look = Math.max(0.5, m.speed * 0.12), c = D.cover(f, m.dx, m.dz, look, this.grade);
    if (c >= look) return;
    if (D.ahead(f, m.dx, m.dz, look + 0.3, this.grade, false) < c + 0.25) return;
    const to = D.through(f, m.dx, m.dz, c, this.open);
    if (to) this.way = { from: { x: f.x, y: f.y, z: f.z }, to, t: 0, back: false };
    else { D.set(false, b.grounded); this.refused = 0.3; }
  }

  private rising(dt: number) {
    const h = this.h, v = h.body.vel;
    this.rise += dt;
    const away = h.wishSpeed > 0 && (!this.bonked || h.wishX * this.motion.dx + h.wishZ * this.motion.dz < 0.3);
    if (this.rise >= this.riseFor || !h.body.grounded || h.jumpBuffer > 0 || (away && this.rise > (this.bonked ? 0.2 : 0.12))) {
      this.phase = 'idle';
      if (h.jumpBuffer > 0 || (away && this.look.shown > 0.1)) this.look.stop(0.2);
      if (this.bonked) v.x = v.z = 0;
      return false;
    }
    const k = Math.max(0, 1 - this.rise / (this.bonked ? 0.3 : SLIDE.settle));
    v.x = this.rx * k; v.z = this.rz * k;
    return true;
  }

  private bonk(nx: number, nz: number, force = 1) {
    const kick = clamp(this.motion.speed * 0.25, 0.8, 2) * force;
    this.rx = nx * kick; this.rz = nz * kick;
    this.end('bonk');
  }

  after(dt: number) {
    const h = this.h, b = h.body, v = b.vel, f = b.feet, m = this.motion;
    if (this.phase === 'leap') {
      if (!this.leapt) { this.leapt = true; this.look.finish('jump', clamp(h.jumps.state.windup * 3, 0.42, MOVES.jump)); }
      if (!b.grounded) {
        this.phase = 'idle';
        if (h.jumped && !h.jumps.stretched && h.jumps.aimedFrom === null) {
          const c = Math.hypot(this.cx, this.cz), s = Math.hypot(v.x, v.z);
          if (s < c) { const ux = s > 1 ? v.x / s : this.cx / c, uz = s > 1 ? v.z / s : this.cz / c; v.x = ux * c; v.z = uz * c; }
          const S = h.jumps.state; S.v0 = S.speed = this.carry = Math.max(s, c);
        }
      } else if (!h.jumps.winding) this.phase = 'idle';
      return;
    }
    if (this.carry > 0) {
      const s = Math.hypot(v.x, v.z), made = Math.hypot(h.velocity.x, h.velocity.z);
      if (b.grounded || !h.jumps.flying || s < 1 || made < s * 0.7 || (h.wishSpeed > 0 && (h.wishX * v.x + h.wishZ * v.z) / s < 0)) this.carry = 0;
      else if (s < this.carry) { v.x *= this.carry / s; v.z *= this.carry / s; }
      return;
    }
    if (this.phase !== 'slide') return;
    this.mark();
    if (!this.drove) { if (!this.free()) this.cut(); return; }
    this.drove = false;
    if (b.duck.low && !b.duck.room(f.x, f.y, f.z)) h.safe = { ...this.clear };

    if (!b.grounded) {
      this.off += dt;
      const g = b.floorAt(f.x + m.dx * 0.4, f.y + 0.3, f.z + m.dz * 0.4, 1.3);
      if ((((!g || f.y - g.y > 0.6) && this.off > dt * 1.5) || this.off > 0.25) && !this.way) { v.x = m.dx * m.speed; v.z = m.dz * m.speed; this.end('air'); }
      return;
    }
    this.off = 0;
    const mx = f.x - h.prev.x, mz = f.z - h.prev.z, up = f.y - h.prev.y, want = this.want;
    if (want < 1e-3) return;
    if (Math.hypot(v.x - m.dx * m.speed, v.z - m.dz * m.speed) > 1.5 && !this.way && !this.covered()) {
      if ((this.crowd.since < 1 || (!this.h.indoors && this.h.ctx.services.pedestrians?.near(f.x, f.z, 1.3).length)) && !this.h.ctx.services.vehicles?.near(f.x, f.z, 6).some((c) => Math.abs(c.speed) > 0.3)) { v.x = m.dx * m.speed; v.z = m.dz * m.speed; return; }
      this.end('cut'); return;
    }
    const lip = up - Math.max(0, this.grade) * want;
    if (lip > 0.04) m.lose(1 - Math.min(0.3, lip * 0.8));
    const along = (mx * m.dx + mz * m.dz) / want, aside = Math.abs(mx * m.dz - mz * m.dx) / want;
    if (along > 0.85 && aside < 0.12) { this.stuck = 0; return; }
    if (this.way) {
      if (along < 0.4 && (this.stuck += dt) > 0.15) {
        this.stuck = 0;
        if (!this.covered()) this.bonk(-m.dx, -m.dz);
        else if (this.way.back) this.end('cut');
        else { this.way.to = this.way.from; this.way.back = true; this.way.t = 0; }
      }
      return;
    }
    if (along < 0.85 && this.stuck < 0.1 && !b.underground && b.duck.lip(f, m.dx, m.dz)) { this.stuck += dt; return; }
    const t = b.underground ? null : b.duck.feel(f, m.dx, m.dz, want);
    if (along > 0.85 && (!t || t.into >= SQUARE)) return;
    if (!t) {
      if (along < 0.4) { if ((this.stuck += dt) > 0.08) this.bonk(-m.dx, -m.dz); }
      else m.lose(1 - 1.5 * dt);
      return;
    }
    const c = t.collider, p = c?.parent();
    if (c && memberOf(c, GROUP.ped)) { this.glance(t.nx, t.nz, t.into, 0.97); if (t.into > 0.95) this.end('stop'); return; }
    if (p?.isDynamic() && p.mass() < 60) { m.lose(1 - 3 * dt); if ((this.stuck += dt) > 0.3) this.end('stop'); return; }
    if (t.into >= SQUARE) {
      const side = this.slipped ? 0 : b.duck.past(f, m.dx, m.dz);
      if (side) { this.slipped = true; m.deflect(m.course + side * 0.6, 0.85); v.x = m.dx * m.speed; v.z = m.dz * m.speed; return; }
      if (m.speed < 2.5) { m.lose(0); this.end('stop'); } else this.bonk(t.nx, t.nz);
      return;
    }
    this.glance(t.nx, t.nz, t.into, 1 - 0.45 * t.into * t.into);
  }

  private glance(nx: number, nz: number, into: number, keep: number) {
    const m = this.motion;
    let tx = m.dx + nx * into, tz = m.dz + nz * into;
    if (Math.hypot(tx, tz) < 0.05) { tx = -nz; tz = nx; }
    m.deflect(yawFromDir(tx + nx * 0.03, tz + nz * 0.03), keep);
    this.h.body.vel.x = m.dx * m.speed; this.h.body.vel.z = m.dz * m.speed;
  }

  face() { return this.phase === 'idle' || this.phase === 'leap' ? null : this.motion.course; }

  private tell(dt: number) {
    const s = this.look.steer, m = this.motion, v = this.h.body.vel;
    const on = this.phase === 'slide';
    this.lean += ((on ? clamp(m.rate / SLIDE.turn, -1, 1) : 0) - this.lean) * (1 - Math.exp(-8 * dt));
    s.speed = on ? m.speed : Math.hypot(v.x, v.z);
    s.lean = this.lean; s.grade = this.grade; s.vy = this.h.body.grounded ? 0 : v.y;
  }

  late(dt: number) {
    if (!this.look.on) return;
    const h = this.h, e = this.look.ending;
    if ((e === 'jump' && h.body.grounded && this.phase !== 'leap' && this.look.shown > 0.1) || (e === 'stop' && this.phase === 'idle' && h.wishSpeed > 0)) { this.look.stop(0.2); return; }
    this.tell(dt);
    this.look.tick(dt);
  }
}

export function slide(h: Host, pose: AgilePose | null): Part | null { return h.body?.duck ? new Slide(h, pose) : null; }
