import { narrowness, tightness } from './scale.ts';

interface P3 { x: number; y: number; z: number }
type Clear = (from: P3, dir: P3, dist: number) => number;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ramp = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

const BOOM = [2.1, 2.6, 1.55], FOV = [73, 71, 72];
const REST = 0.13, ANCHOR = 1.65;
const UNDER = 0.24;
const DA = 0.15, N = 9;
const PASS = 0.5, PASSING = 0.3;

export interface Choice {
  o: P3; f: P3; yaw: number; lead: number; ahead: number; rate: number; turning: boolean;
  a: number; len: number; goalA: number; aside: boolean; bound: number; snap: boolean; pitch: number;
  clear: Clear; sight: Clear; doorway: (from: P3, dir: P3, dist: number) => number;
}

class Spring {
  x = 0; v = 0;
  set(x: number) { this.x = x; this.v = 0; return x; }
  to(goal: number, time: number, dt: number) {
    if (dt <= 0) return this.x;
    const w = 2 / time, d = this.x - goal, k = (this.v + w * d) * dt, e = Math.exp(-w * dt);
    this.v = (this.v - w * k) * e;
    return (this.x = goal + (d + k) * e);
  }
}

export class TightFrame {
  w = 0;
  narrow = 0;
  on = false;
  a = 0; len = 2; k = 0.2; aside = false; room = 2;

  drawn: { at(x: number, z: number): number } | null = null;

  private anew = true;
  private goal = 0; private eased = 0; private slot = 0; private width = 4;
  private roof = 0.5; private rise = 0.3; private top = 0.3;
  private duck = 0; private low = 0.05; private lid = 0; private hand = 1;
  private calm = 0; private aimed = false;
  private fan = new Float32Array(2 * N + 1);
  private raw = new Float32Array(2 * N + 1);
  private d: P3 = { x: 0, y: 0, z: 0 };
  private q: P3 = { x: 0, y: 0, z: 0 };
  private aim = new Spring();

  slim: Clear | null = null;
  private passing = 0;

  exit: ((from: P3, dir: P3, dist: number) => number) | null = null;

  sense(width: number, run: number, height: number, own: boolean, kind: string) {
    this.goal = tightness(width, run, height, own, kind);
    this.slot = narrowness(width); this.width = width;
  }

  enter() { this.passing = 0; this.anew = true; this.aimed = false; this.on = false; }

  update(dt: number, snap: boolean, calm: number) {
    const first = snap || this.anew;
    if (first) { this.anew = false; this.eased = this.goal; this.narrow = this.slot; this.duck = 0; this.hand = 1; }
    else {
      this.eased += clamp((this.goal - this.eased) * damp(this.goal > this.eased ? 4 : 1.2, dt), -2.5 * dt, 4 * dt);
      if (this.goal === 0 && this.eased < 0.01) this.eased = 0;
      this.narrow += (this.slot - this.narrow) * damp(1.5, dt);
      this.duck -= dt;
    }
    calm = clamp(calm, 0, 1);
    this.calm = first ? calm : this.calm + clamp(calm - this.calm, -2 * dt, 3 * dt);
    this.w = this.eased * (1 - this.calm);
    this.on = first ? this.w > 0.45 : this.on ? this.w > 0.35 : this.w > 0.55;
    return this.w;
  }

  boom(zoom: number, usual: number) { return this.w > 0 ? lerp(usual, BOOM[zoom] ?? BOOM[0], this.w) : usual; }
  fov(zoom: number, usual: number) { return this.w > 0 ? lerp(usual, FOV[zoom] ?? FOV[0], this.w) : usual; }

  private free(c: Choice, from: P3, t: number, len: number, k: number) {
    const L = Math.hypot(1, k), d = this.d;
    d.x = Math.sin(t) / L; d.y = k / L; d.z = Math.cos(t) / L;
    return c.clear(from, d, len * L) / L;
  }
  private above(clear: Clear, o: P3, th: number, t: number, max: number) {
    const q = this.q, d = this.d;
    q.x = o.x + Math.sin(th) * t; q.y = o.y; q.z = o.z + Math.cos(th) * t;
    d.x = d.z = 0; d.y = 1;
    return clear(q, d, max);
  }

  private look(c: Choice, a: number, len: number, k: number) {
    const r = this.free(c, c.o, c.yaw + a, len, k);
    if (c.snap || r <= 1.25 || (c.lead <= 0.1 && (!c.turning || Math.abs(c.ahead) <= 0.05))) return r;
    return Math.min(r, Math.max(1.25, this.free(c, c.f, c.yaw + (c.turning ? c.ahead : 0) + a, r, k) + 0.15));
  }

  choose(c: Choice, D: number, roof: number) {
    const o = c.o, yaw = c.yaw;
    this.stuck = Infinity;
    const pref = this.preferred(D), along = c.snap ? pref : c.goalA;
    this.roof = Math.max(0, Math.min(roof + 0.06, this.under(o, yaw + along, D), this.under(c.f, yaw + along, 0)));
    this.rise = clamp(lerp(0.36, 0.5, this.narrow) + clamp((c.pitch - REST) * 0.8, -0.45, 0.2), -0.1, this.roof);
    const k0 = clamp(this.rise / clamp(c.snap ? D : c.len, 1.4, D), -0.1, 0.36);

    let k = k0;
    if (k0 > 0.05) {
      const top = this.free(c, o, yaw + along, D, k0);
      const low = top < D - 0.15 && Math.abs(c.rate) < 2 ? this.free(c, o, yaw + along, D, 0) : 0;
      if (low > top + 0.35 && low > 1 && this.above(c.sight, o, yaw + along, top + 0.15, k0 * (top + 0.15) + 0.17) < k0 * (top + 0.15) + 0.17) {
        let lo = 0, hi = k0;
        for (let i = 0; i < 3; i++) { const m = (lo + hi) / 2; if (this.free(c, o, yaw + along, low - 0.05, m) >= low - 0.07) lo = m; else hi = m; }
        lo *= 0.8;
        k = this.low = lo; this.duck = 1; this.lid = lo * low;
      } else if (this.duck > 0 && !c.snap) k = Math.min(k0, this.low);
    }
    this.top = this.duck > 0 ? Math.min(this.rise, Math.max(0, this.lid)) : this.rise;
    this.k = k;

    const good = Math.min(D * 0.9, 1.5);
    const here = this.look(c, pref, D, k);
    let a = pref, len = here, aside = false;
    this.room = here;
    if (here < (c.aside && !c.snap ? good + 0.15 : good - 0.1)) {
      const L = Math.min(D, good + 0.5), F = this.fan, W = this.raw;
      let room = 0, near = 0;
      for (let i = 0; i <= 2 * N; i++) {
        const b = (i - N) * DA;
        F[i] = this.look(c, b, L, k);
        if (Math.abs(b) <= c.bound + 0.01) room = Math.max(room, F[i]);
      }
      for (let i = 0; i <= 2 * N; i++) {
        const r = F[i];
        W[i] = Math.min(r, Math.max(Math.min(F[Math.max(0, i - 1)], F[Math.min(2 * N, i + 1)]) + 0.35, r * 0.8));
        if (Math.abs(i - N) <= 4) near = Math.max(near, W[i]);
      }
      const from = clamp(Math.round(c.a / DA) + N, 0, 2 * N);
      let best = -Infinity;
      for (let i = 0; i <= 2 * N; i++) {
        const b = (i - N) * DA, w = Math.abs(b), r = W[i], off = Math.abs(b - c.goalA), mine = !c.snap && c.aside && off < 0.25;
        if (w > c.bound + 0.01 || (w > 0.61 && near >= 1.2 && !mine)) continue;
        let sc = Math.min(r, good) * 3.5 + Math.max(0, r - good) * 0.6 + ramp(0.75, 0.95, r) * 3 - Math.abs(b - pref) * 0.7 - Math.max(0, w - 0.55) * 2;
        if (!c.snap) {
          sc -= Math.abs(b - c.a) * 1.2;
          sc += clamp(b * c.rate * 0.7, -1.6, 1.6);
          if (off < DA * 0.6) sc += 0.6;
          let low = 9;
          for (let j = Math.min(from, i); j <= Math.max(from, i); j++) low = Math.min(low, F[j]);
          sc -= Math.max(0, 0.85 - low) * 3;
        }
        if (sc > best) { best = sc; a = b; len = F[i]; }
      }
      aside = true; this.room = room;
      if (!c.snap && Math.abs(a) > 0.1 && Math.abs(a) < 0.6) this.hand = Math.sign(a);
    } else if (len > 1.8) {
      const d = this.d; d.x = Math.sin(yaw + a); d.y = 0; d.z = Math.cos(yaw + a);
      const door = this.exit ? this.exit(o, d, len) : c.doorway(o, d, len);
      if (door > 1.5) len = Math.min(len, Math.max(1.9, door - 0.25));
    }
    if (len > 0.3) this.k = this.height(len * k, len, o, yaw + a, c.sight, c.clear) / len;
    this.a = a; this.len = len; this.aside = aside;
  }

  private under(o: P3, t: number, len: number) {
    if (!this.drawn) return Infinity;
    const sx = Math.sin(t), sz = Math.cos(t);
    let y = Infinity;
    for (let s = 0; s <= len + 0.01; s += 0.4) y = Math.min(y, this.drawn.at(o.x + sx * s, o.z + sz * s));
    y = Math.min(y, this.drawn.at(o.x + sx * len, o.z + sz * len));
    return Math.max(0, y - o.y - UNDER);
  }

  private preferred(D: number) { return this.hand * Math.min(0.4, Math.atan2(clamp((this.width - 0.6) * 0.7, 0.15, 0.6), D)); }

  private height(usual: number, len: number, o: P3, t: number, sight: Clear, clear: Clear) {
    let want = this.duck > 0 ? this.top : Math.max(this.top, Math.min(this.roof, 0.45) * (1 - ramp(0.5, 1.1, len)));
    if (this.drawn) want = Math.min(want, this.under(o, t, len + 0.3));
    if (want > 0.05 && len > 0.3) {
      for (let i = 0; i < 2; i++) {
        const h = this.above(sight, o, t, i ? len - 0.1 : len * 0.5, want + 0.17);
        if (h > 0.08 && h < want + 0.17) want = Math.max(0, h - 0.18);
      }
    }
    if (Math.abs(want - usual) > 0.005) {
      const spare = want + (want > usual ? 0.06 : -0.04);
      if (!this.reaches(clear, o, t, len + 0.08, (spare * (len + 0.08)) / len)) want = usual;
    }
    return want;
  }

  swing(dt: number, turn: number, len: number, goal: number, moving: boolean, free: boolean) {
    if (!free || !this.on || !this.slim || goal < 0.9) this.passing = 0;
    else if (moving && turn > 0.1 && len > 0.6) this.passing = PASSING;
    else this.passing = Math.max(0, this.passing - dt);
  }

  pass(room: number, o: P3, t: number, len: number, k: number) {
    if (this.passing <= 0 || room >= PASS || len <= room || !this.slim) return room;
    const L = Math.hypot(1, k), d = this.d, most = Math.min(len, PASS);
    d.x = Math.sin(t) / L; d.y = k / L; d.z = Math.cos(t) / L;
    return Math.max(room, this.slim(o, d, most * L) / L);
  }

  wall(room: number, o: P3, t: number, len: number, k: number, sight: Clear) {
    if (room >= len) return len;
    const L = Math.hypot(1, k), d = this.d;
    d.x = Math.sin(t) / L; d.y = k / L; d.z = Math.cos(t) / L;
    return Math.max(room, Math.min(this.slim ? this.slim(o, d, len * L) : sight(o, d, len * L) - UNDER, sight(o, d, len * L) - 0.02) / L);
  }

  cap(goal: number, len: number, room: number, still: boolean) {
    if (room < goal - 0.02) { goal = Math.max(len, room); if (still) this.stuck = Math.min(this.stuck, goal); }
    return still ? Math.min(goal, Math.max(len, this.stuck)) : goal;
  }
  private stuck = Infinity;

  private reaches(clear: Clear, o: P3, t: number, len: number, up: number) {
    const L = Math.hypot(len, up), d = this.d;
    d.x = (Math.sin(t) * len) / L; d.y = up / L; d.z = (Math.cos(t) * len) / L;
    return clear(o, d, L) >= L - 0.01;
  }

  pitch(usual: number, s: { pitch: number; tall?: number }, fore: number, up: number, len: number, dt: number, snap: boolean) {
    if (this.w <= 0) { this.aimed = false; return usual; }
    const tall = Math.tan(s.tall ?? 0.64), f = Math.max(0.3, fore), eye = ANCHOR + up, user = s.pitch - REST, shown = ramp(0.3, 0.7, len);
    const seat = Math.atan2(eye - 1.6, f) - Math.atan(lerp(0.22, 0.3, this.narrow) * tall);
    const keep = Math.atan2(eye - 1.3, f) - Math.atan(0.7 * tall);
    const want = user + clamp(Math.max(seat, keep) * shown, 0.03 * shown, 0.45);
    const eased = snap || !this.aimed ? this.aim.set(want) : this.aim.to(want, want > this.aim.x ? 0.15 : 0.45, dt);
    this.aimed = true;
    return lerp(usual, len > 0.45 ? Math.max(eased, Math.min(0.5, user + keep - 0.08)) : eased, this.w);
  }
}
