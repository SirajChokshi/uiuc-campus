import { wrapAngle, yawFromDir } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Ped } from '../../pedestrians/api.ts';
import type { Arena } from '../brawl/api.ts';
import { clamp, damp, lerp, ramp, Spring } from '../camrig/math.ts';
import type { Shot } from '../fray/api.ts';
import type { Fighter } from '../melee/api.ts';
import type { Ground } from '../melee/footing.ts';
import type { FightFrame, FrameView } from '../melee/frame.ts';
import { chased } from './chased.ts';
import { Clutter } from './clutter.ts';
import { clearOfMap, need, placeMap, type Lens, type Mark } from './lens.ts';

type Seen = Pick<Fighter, 'position' | 'state'> & Partial<Pick<Fighter, 'ped'>> & { closing?: boolean; answering?: boolean };
type View = FrameView & Partial<Pick<Arena, 'world' | 'ground'>>;
type Clear = (from: V3, dir: V3, len: number) => number;

const BOOM = 3.0, PIVOT = 1.48, REST = 0.13;
const TILT = 0.08, DROP = 0.3;
const SHORT = [3.5, 4.1], LONG = [4.7, 5.6], PAIR = 2.5;
const PLAIN_LONG = [4.5, 5.2];
const NEAR = 5.5, FAR = 7.5;
const SLACK = 1.0, ASTRAY = 1.2;
const PLAIN_SLACK = 0.8, PLAIN_ASTRAY = 1.05;
const CALM = 1.0, BRISK = 2.5;
const LINGER = 1.0;
const TRIES = 12, STEP = 0.25;
const GAIN = 0.8;
const WALLS = 2;
const LENGTHS = [4, 2.6, 1.5];

const farOf = (extra: number) => 1.2 + Math.max(0, extra - 0.1) / 0.4;

function elsewhere(m: View) {
  if (m.fromEyes) return true;
  const S = m.world?.services;
  return !!(S?.interiors?.inside || S?.homes?.current);
}

export class GroupView {
  private marks: Mark[] = [];
  private lens: Lens = { tx: 0.94, ty: 0.53, mapX: -0.6, mapY: -0.38 };
  private clutter = new Clutter();
  private mix = new Spring();
  private back = new Spring();
  private lift = new Spring();
  private low = new Spring();
  private slide = new Spring();
  private size = new Spring();
  private frame = 0;
  private linger = 0;
  private live = false;
  private fading = false;
  private weight = 0;
  private extra = 0;
  private up = 0;
  private down = 0;
  private rest = REST;
  private spare = 0;
  private heading = 0;
  private moving = false;
  private way = 0;
  private think = 0;
  private still = 0;
  private probe = 0;
  private astray = 0;
  private hidden = 0;
  private faced: Mark | null = null;
  private rooms = new Float32Array(16).fill(9);
  private a: V3 = { x: 0, y: 0, z: 0 };
  private b: V3 = { x: 0, y: 0, z: 0 };
  private foes: readonly Seen[] = [];
  private fighting = (p: Ped) => {
    for (const f of this.foes) if (f.ped === p || (f.position.x - p.position.x) ** 2 + (f.position.z - p.position.z) ** 2 < 0.04) return true;
    return false;
  };

  private steers = false;
  private plain = false;
  get steering() { return this.steers; }

  private reset(yaw: number) {
    this.marks.length = 0; this.faced = null; this.clutter.clear();
    this.linger = this.extra = this.up = this.down = this.think = this.still = this.probe = this.astray = this.hidden = this.spare = 0;
    this.mix.set(0); this.back.set(0); this.lift.set(0); this.low.set(0); this.slide.set(0); this.size.set(0);
    this.heading = yaw; this.moving = false; this.rooms.fill(9); this.rest = REST;
  }

  aim(s: Shot, m: View) {
    const F = s.who as FightFrame, dt = s.dt;
    this.steers = false;
    this.plain = chased(m) || (this.plain && !m.hostile.length);
    if (elsewhere(m)) { if (this.weight || this.mix.x) this.reset(s.yaw); this.weight = 0; return; }
    if (F.weight < this.weight - 0.2 || (this.fading && F.weight < 0.02)) this.reset(s.yaw);
    this.fading = false; this.live = true;
    const n = this.gather(s, m);
    if (n >= 2) this.linger = LINGER; else this.linger -= dt;
    const on = n >= 2 || (this.linger > 0 && n >= 1 && this.mix.x > 0);
    if (!on && this.mix.x === 0) return;
    const fresh = this.mix.x === 0;
    const k = this.mix.to(on ? 1 : 0, on ? 0.45 : 0.9, dt);
    if (!on && k < 0.01) { this.reset(s.yaw); return; }
    this.look(s, m, F);
    this.steers = on || k > 0.5;

    let hot = 0, count = 0;
    for (const q of this.marks) { hot = Math.max(hot, q.hot); count += q.w; }
    const many = clamp((count - 2) / 2, 0, 1);
    const big = fresh ? this.size.set(many) : this.size.to(many, 0.8, dt);
    const short = lerp(SHORT[0], SHORT[1], big), long = this.long(big);

    if ((this.probe -= dt) <= 0) {
      this.probe = 0.3;
      this.foes = m.hostile; this.clutter.gather(m.world?.services, s.me, this.fighting); this.foes = [];
      this.survey(s.me, m.ground, (F as { clear?: Clear | null }).clear);
    }

    const off = this.faced ? Math.abs(wrapAngle(yawFromDir(this.faced.x, this.faced.z) - s.yaw)) : 0;
    let goal = 0;
    if (s.free <= 0.01) { this.heading = s.yaw; this.moving = false; this.still = 0.6; this.astray = 0.2; this.think = 0; }
    else if (m.target) {
      this.astray = off > (this.plain ? PLAIN_ASTRAY : ASTRAY) ? this.astray + dt : 0;
      const sep = this.faced ? clamp(Math.hypot(this.faced.x, this.faced.z), 0.6, 1.4) * Math.sin(Math.min(off, 1.57)) : 1;
      this.hidden = sep < 0.5 && !this.plain ? this.hidden + dt : 0;
      this.steer(s, hot);
      const err = wrapAngle(this.heading - s.yaw), urge = Math.max(ramp(0.9, 2.2, off), 0.4 * hot, this.hidden > 0 ? 0.8 : 0);

      const most = lerp(CALM, BRISK, urge) * (m.action === 'dodge' ? 0.85 : 1);
      const free = lerp(s.free, Math.min(1, s.free * 3), ramp(0.9, 1.6, off));
      if (this.moving) goal = clamp(err * lerp(1.8, 2.8, urge), -most, most) * free;
    }

    const fx = -Math.sin(s.yaw), fz = -Math.cos(s.yaw), rx = -fz, rz = fx;
    let behind = 0, lo = 0, hi = 0, sum = 0, mass = 1.2;
    for (const q of this.marks) {
      const x = q.x * rx + q.z * rz, f = q.x * fx + q.z * fz, pull = q.w * (1 + 2.5 * q.hot + (q.target ? 1 : 0));
      behind = Math.max(behind, -f * q.w);
      lo = Math.min(lo, x * q.w); hi = Math.max(hi, x * q.w);
      sum += x * pull; mass += pull;
    }
    const heed = ramp(-0.25, 0.05, this.rest) * (1 - ramp(0.3, 0.7, this.rest));
    const up = this.lift.to((0.06 + 0.06 * big + (0.03 + 0.03 * big) * ramp(0.5, 2.5, behind)) * heed, 0.7, dt);
    const pitch = clamp(this.rest + TILT + up, 0, 1.1);

    const wide = lerp(0.9, 1.3, big);
    const side = this.slide.to(clamp(lerp((lo + hi) / 2, sum / mass, (this.plain ? 0.4 : 0.25) + 0.3 * hot), -wide, wide), 0.5, dt);

    let drop = DROP, least = Infinity;
    for (let i = 0; i <= 4; i++) {
      const d = DROP + i * lerp(0.08, 0.15, big), len = this.fit(fx, fz, side, pitch, d, long) + i * 0.06;
      if (len < least) { least = len; drop = d; }
    }
    const down = this.low.to(drop - DROP, 0.8, dt);
    const want = Math.max(0.3, clamp(this.fit(fx, fz, side, pitch, DROP + down, long), short, long) - BOOM - this.spare);
    const back = this.back.to(want, want > this.back.x ? 0.3 : 1.6, dt);

    s.far = lerp(Math.min(s.far, farOf(PAIR)), farOf(Math.min(back, PAIR)), k);
    this.extra = Math.max(0, back - PAIR) * k;
    this.up = up * k; this.down = down * k;
    s.across = lerp(s.across, side, k);
    s.goal = on ? goal : lerp(s.goal, goal, k);
  }

  settle(F: FightFrame) {
    const w = F.weight;
    if (!this.live) { this.fading = true; if (w < this.weight - 0.2 || w < 0.02) this.reset(this.heading); }
    this.live = false; this.weight = w;
    if (!this.mix.x) return;
    F.dist += w * this.extra; F.tilt += w * this.up; F.drop += w * this.down;
  }

  private gather(s: Shot, m: View) {
    const id = ++this.frame, dt = s.dt, me = s.me;
    let n = 0;
    for (let i = 0; i < m.hostile.length; i++) {
      const h = m.hostile[i] as Seen, p = h.position;
      if (h.state === 'out') continue;
      const x = p.x - me.x, y = p.y - me.y, z = p.z - me.z, d = Math.hypot(x, z);
      if (d > FAR || Math.abs(y) > 2.5) continue;
      if (d < NEAR + 1) n++;
      let q: Mark | undefined;
      for (const o of this.marks) if (o.key === h) { q = o; break; }
      if (!q) { q = { key: h, x, y, z, w: this.mix.x > 0.2 ? 0 : 1, hot: 0, target: false, held: 0, seen: id }; this.marks.push(q); }
      const w = (1 - ramp(NEAR, FAR, d)) * (h.state === 'down' ? 0.5 : 1);
      const hot = h.state === 'windup' || h.state === 'strike' ? 1 : h.closing || h.answering ? (this.plain ? 0.7 : 1) : 0;
      q.x = x; q.y = y; q.z = z; q.seen = id; q.target = h === m.target;
      if (q.target) { this.faced = q; q.held = 1; } else q.held -= q.held * damp(0.25, dt);
      q.w += (w - q.w) * damp(4, dt);
      q.hot += (hot - q.hot) * damp(hot > q.hot ? 10 : 1.2, dt);
    }
    for (let i = this.marks.length - 1; i >= 0; i--) {
      const q = this.marks[i];
      if (q.seen === id) continue;
      q.w -= q.w * damp(2.5, dt); q.hot = 0; q.target = false;
      if (q.w < 0.03) { if (q === this.faced) this.faced = null; this.marks.splice(i, 1); }
    }
    return n;
  }

  private look(s: Shot, m: View, F: FightFrame) {
    const cam = (m.world as Partial<Ctx> | undefined)?.camera;
    if (!cam?.fov) return;
    this.lens.ty = Math.tan((clamp(cam.fov, 40, 80) * Math.PI) / 360);
    this.lens.tx = this.lens.ty * clamp(cam.aspect || 16 / 9, 0.6, 3);
    if (typeof innerWidth === 'number' && innerWidth > 0 && innerHeight > 0) placeMap(this.lens, innerWidth, innerHeight);
    const e = cam.matrixWorld?.elements;
    if (!e || !cam.position || m.world?.services?.player?.cameraShotActive) return;
    const rest = clamp(Math.asin(clamp(e[9], -1, 1)) - F.tilt, -0.6, 1.25);
    this.rest += (rest - this.rest) * damp(3, s.dt);
    const c = cam.position, me = s.me, len = Math.hypot(c.x - me.x - Math.cos(s.yaw) * F.side, c.y - me.y - (PIVOT - F.drop), c.z - me.z + Math.sin(s.yaw) * F.side);
    this.spare += (clamp(len - F.dist - BOOM - 0.4, 0, 1.6) - this.spare) * damp(0.8, s.dt);
  }

  private long(big: number) { const L = this.plain ? PLAIN_LONG : LONG; return lerp(L[0], L[1], big); }

  private fit(fx: number, fz: number, side: number, pitch: number, drop: number, long: number) {
    const y = drop - PIVOT;
    let most = need(this.lens, -side, 0, y, pitch, 0.7);
    for (const q of this.marks) {
      const x = q.z * fx - q.x * fz, f = q.x * fx + q.z * fz;
      const care = Math.max(q.hot, q.target ? 0.8 : 0), reach = lerp(3.2, 4.2, care) * q.w, d = Math.hypot(q.x, q.z);
      const k = d > reach ? reach / d : 1;
      if (this.plain) { most = Math.max(most, Math.min(need(this.lens, x * k - side, f * k, y + q.y * q.w, pitch, lerp(0.92, 0.82, care)), long - 0.2 * (1 - care))); continue; }
      const len = Math.max(need(this.lens, x * k - side, f * k, y + q.y * q.w, pitch, lerp(0.8, 0.76, care)), clearOfMap(this.lens, x * k - side, f * k, y + q.y * q.w, pitch));
      most = Math.max(most, Math.min(len, long));
    }
    return most;
  }

  private cost(yaw: number, from: number) {
    if (this.plain) return this.plainCost(yaw, from);
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw), pitch = clamp(this.rest + TILT + this.lift.x, 0.1, 1.1);
    const long = lerp(LONG[0], LONG[1], this.size.x), turn = wrapAngle(yaw - from), span = this.fit(fx, fz, 0, pitch, DROP + this.low.x, 9);
    let c = 1.0 * Math.abs(turn), rest = 0.8 * (Math.min(span, long) - BOOM), path = 0, crowd = 2.5 * Math.max(0, span - long);
    if (this.moving && turn * this.way < 0) c += 1.5;
    const T = this.faced, late = ramp(0.5, 1.5, this.astray);
    if (T) {
      const off = Math.abs(wrapAngle(yawFromDir(T.x, T.z) - yaw));
      c += 7 * Math.max(0, off - SLACK);
      const d = clamp(Math.hypot(T.x, T.z), 0.6, 1.4), sep = d * Math.sin(Math.min(off, 1.57));
      c += 8 * (1 - ramp(0.45, 0.8, sep));
      const was = wrapAngle(yawFromDir(T.x, T.z) - from);
      if (Math.abs(was) < 1.6 && was * turn > 0 && Math.abs(turn) > Math.abs(was)) path += 3;
    }
    for (const q of this.marks) {
      const x = q.z * fx - q.x * fz, f = q.x * fx + q.z * fz, d = Math.hypot(x, f) || 1, care = 0.4 + 5 * q.hot;
      if (q !== T && q.hot > 0.2) crowd += 5 * q.hot * q.w * (1 - ramp(0.4, 0.75, clamp(d, 0.6, 1.4) * Math.abs(x) / d));
      rest += q.w * care * (1 - ramp(0.3, 0.75, (Math.abs(x) / d) * 1.3)) * (f < 0 ? 1.2 : 1);
      const likely = Math.max(q.held, q.hot);
      if (q !== T && likely > 0.1) rest += 3 * likely * q.w * Math.min(1, Math.max(0, Math.abs(wrapAngle(yawFromDir(q.x, q.z) - yaw)) - 1.0));
      const close = 1 - ramp(2.6, 3.6, d);
      rest += q.w * (0.3 + 0.9 * close + 1.2 * q.hot) * ramp(0.2, 2.2, -f);
      if (q !== T) {
        crowd += 6 * q.w * ramp(0.3, 1.0, -f) * (1 - ramp(0.9, 1.8, Math.abs(x)));
        const back = wrapAngle(yawFromDir(q.x, q.z) + Math.PI - from);
        if (back * turn > 0 && Math.abs(turn) > Math.abs(back) - 0.3) path += 4 * q.w;
      }
    }
    c += (10 * Math.tanh(rest / 10) + 7 * Math.tanh(crowd / 7)) * (1 - 0.6 * late) + Math.min(path, 4) * (1 - late);
    if (!this.clutter.empty) {
      const len = BOOM + Math.max(this.back.x, 0.6) + this.spare, flat = len * Math.cos(pitch), cy = PIVOT - DROP - this.low.x + len * Math.sin(pitch);
      const cx = -fx * flat, cz = -fz * flat;
      c += (1 - 0.6 * late) * Math.min(10, 5 * this.clutter.between(cx, cy, cz, 0, 0) + (T ? 4 * this.clutter.between(cx, cy, cz, T.x, T.z) : 0));
    }
    return c + 7 * Math.max(0, 3.6 - this.room(yaw));
  }

  private plainCost(yaw: number, from: number) {
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw), pitch = clamp(this.rest + TILT + this.lift.x, 0.1, 1.1);
    const big = this.size.x, long = this.long(big), turn = wrapAngle(yaw - from);
    let c = 1.0 * Math.abs(turn), rest = 0.5 * (this.fit(fx, fz, 0, pitch, DROP + this.low.x, long) - BOOM);
    if (this.moving && turn * this.way < 0) c += 1.5;
    const T = this.faced, late = ramp(0.5, 1.5, this.astray);
    if (T) {
      const off = Math.abs(wrapAngle(yawFromDir(T.x, T.z) - yaw));
      c += 7 * Math.max(0, off - PLAIN_SLACK) + 0.6 * off;
    }
    for (const q of this.marks) {
      const x = q.z * fx - q.x * fz, f = q.x * fx + q.z * fz, d = Math.hypot(x, f) || 1, care = 0.4 + 3 * q.hot + (q.target ? 1.6 : 0);
      rest += q.w * care * (1 - ramp(0.3, 0.75, (Math.abs(x) / d) * 1.3)) * (f < 0 ? 1.2 : 1);
      const likely = Math.max(q.held, q.hot);
      if (q !== T && likely > 0.1) rest += 3 * likely * q.w * Math.min(1, Math.max(0, Math.abs(wrapAngle(yawFromDir(q.x, q.z) - yaw)) - 1.0));
      const close = 1 - ramp(2.6, 3.6, d);
      rest += q.w * (0.3 + 0.9 * close + 1.2 * q.hot) * ramp(0.2, 2.2, -f);
      if (f < -2) rest += q.w * 0.8 * ramp(2, 3.5, -f) * (1 - ramp(1, 2.5, Math.abs(x)));
    }
    c += 10 * Math.tanh(rest / 10) * (1 - 0.6 * late);
    if (!this.clutter.empty) {
      const len = BOOM + Math.max(this.back.x, 0.6) + this.spare, flat = len * Math.cos(pitch), cy = PIVOT - DROP - this.low.x + len * Math.sin(pitch);
      const cx = -fx * flat, cz = -fz * flat;
      c += (1 - 0.6 * late) * Math.min(6, 3 * this.clutter.between(cx, cy, cz, 0, 0) + (T ? 2.5 * this.clutter.between(cx, cy, cz, T.x, T.z) : 0));
    }
    return c + 4 * Math.max(0, 3.6 - this.room(yaw));
  }

  private steer(s: Shot, hot: number) {
    const dt = s.dt;
    if (this.moving && Math.abs(wrapAngle(this.heading - s.yaw)) < 0.06) { this.moving = false; this.still = 0.6; }
    this.still -= dt;
    if ((this.think -= dt) > 0) return;
    this.think = 0.15;
    const now = this.cost(this.moving ? this.heading : s.yaw, s.yaw);
    const lost = this.astray > 0.12 || this.hidden > 0.1;
    let best = s.yaw, least = now;
    for (let i = -TRIES; i <= TRIES; i++) {
      const yaw = wrapAngle(s.yaw + i * STEP), c = this.cost(yaw, s.yaw);
      if (c < least) { least = c; best = yaw; }
    }
    if (this.still > 0 && hot < 0.5 && !lost && this.room(s.yaw) >= 2.6) return;
    if (now - least > (lost ? 0.3 : lerp(GAIN, GAIN * 0.7, hot))) {
      const err = wrapAngle(best - s.yaw);
      this.heading = best; this.moving = Math.abs(err) > 0.06; this.way = Math.sign(err);
    }
  }

  private survey(me: V3, G: Ground | undefined, clear: Clear | null | undefined) {
    if (!G && !clear) return;
    const a = this.a, b = this.b, n = this.rooms.length, rise = 0.4, c = Math.cos(rise);
    a.x = me.x; a.y = me.y + 1.1; a.z = me.z;
    for (let i = 0; i < n; i++) {
      const yaw = (i / n) * Math.PI * 2, dx = Math.sin(yaw) * c, dy = Math.sin(rise), dz = Math.cos(yaw) * c;
      if (clear && !G) { b.x = dx; b.y = dy; b.z = dz; this.rooms[i] = clear(a, b, 4); continue; }
      let r = 4;
      for (const len of LENGTHS) {
        b.x = a.x + dx * len; b.y = a.y + dy * len; b.z = a.z + dz * len;
        if (G!.clearLine(a, b, WALLS)) break;
        r = len * 0.6;
      }
      this.rooms[i] = r;
    }
  }

  private room(yaw: number) {
    const n = this.rooms.length, i = Math.round((yaw / (Math.PI * 2)) * n);
    return this.rooms[((i % n) + n) % n];
  }
}
