import type { RoomShot } from '../entry-roomcam/shot.ts';
import { Tuck } from '../nincam/tuck.ts';
import { TightFrame, type Choice } from '../tightrooms/frame.ts';

export interface P3 { x: number; y: number; z: number }
export type Clear = (from: P3, dir: P3, dist: number) => number;

export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
export const ramp = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class Glide {
  x = 0;
  v = 0;
  set(x = 0) { this.x = x; this.v = 0; return x; }
  to(goal: number, time: number, dt: number) {
    if (dt <= 0) return this.x;
    const w = 2 / time, d = this.x - goal, k = (this.v + w * d) * dt, e = Math.exp(-w * dt);
    this.v = (this.v - w * k) * e;
    return (this.x = goal + (d + k) * e);
  }
}

const VIEWS = [
  { tight: 2.65, open: 3.4, home: 1.95, fov: 66 },
  { tight: 3.2, open: 4.3, home: 2.6, fov: 64 },
  { tight: 1.7, open: 2.2, home: 1.5, fov: 64 },
];
export const ANCHOR = 1.65;
const REST = 0.13, PITCH = 0.11;
const TOP = 9, MOST = 0.32;
export const KEEP = 0.55;
export const MOST_TOE = 0.45;
const DA = 0.15, N = 9, WIDEST = DA * N;
const LEAST = 0.85;
const FLICK = 0.2, FLICKS = 8;
const TURNED = 0.3;
const SETTLE = 0.25;
const EYE_FOV = 70, EYE_DROP = 0.05;

export interface RigInput {
  at: P3;
  yaw: number; pitch: number;
  turn: number;
  zoom: number; dead: boolean; home: boolean;
  first?: boolean;
  vx: number; vz: number;
  ceiling: number;
  width: number; run: number;
  focus: number; focusDist: number; focusPitch: number;
  half: number; tall?: number;
  world?: number;
  kind?: string;
  gauge?: { width: number; run: number; height: number; kind: string } | null;
}

export const openness = (width: number, run: number, height: number) =>
  Math.max(ramp(2, 10, width), 0.35 * ramp(8, 24, run) * ramp(1.8, 3, width)) * clamp(height - 2.4, 0.6, 1);

function offset(out: P3, yaw: number, a: number, len: number, up: number) {
  out.x = Math.sin(yaw + a) * len; out.y = up; out.z = Math.cos(yaw + a) * len;
  return out;
}

export const toeFor = (a: number, keep = KEEP) => Math.sign(a) * Math.min(MOST_TOE, Math.max(0, Math.abs(a) - keep));

export function assist(d: number, turn: number, dt: number) {
  const m = Math.abs(turn) > 1e-4 ? Math.abs(turn) * 0.6 : 1.8 * dt;
  return clamp(d, -m, m);
}

export const within = (half: number, share: number) => Math.atan(share * Math.tan(half));

export class IndoorRig {
  readonly pos: P3 = { x: 0, y: 0, z: 0 };
  yaw = 0; pitch = 0; fov = 66; reach = 2;
  hidden = false;
  solid = 1;
  open = 0;

  clear: Clear;
  sight: Clear;
  doorway: (from: P3, dir: P3, dist: number) => number = () => Infinity;

  private swing = new Glide(); private lift = new Glide(); private nod = new Glide(); private far = new Glide();
  private lens = new Glide(); private wide = new Glide(); private eye = new Glide(); private down = new Glide(); private eyes = new Glide();
  private a = 0; private len = 2; private up = 0.3; private toe = 0; private pace = 0;
  private goalA = 0; private goalLen = 2; private slope = PITCH;
  private bound = WIDEST; private deep = 0;
  private entry = 0; private pull = 0;
  private within = false; private swung = 0;
  private aside = false; private raised = false;
  private shut = false; private pressed = 0;
  private tuck = new Tuck();
  private room = 2;
  private still = 0; private rest = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, want: 0, world: 0 };
  private since = 1; private sensed = 1; private held = 0; private covered = 0; private rate = 0; private ducked = 0;
  private space = 0; private breadth = 3;
  private o: P3 = { x: 0, y: 0, z: 0 }; private d: P3 = { x: 0, y: 0, z: 0 }; private f: P3 = { x: 0, y: 0, z: 0 }; private q: P3 = { x: 0, y: 0, z: 0 };
  private spans = [0, 0, 0, 0];
  private fan = new Float32Array(2 * N + 1);
  readonly tight = new TightFrame();
  private pick: Choice | null = null;
  kept: { a: number; len: number; k: number } | null = null;
  cab: { rest(o: P3, yaw: number, hold: boolean): { a: number; len: number; k: number } | null } | null = null;
  holdCab = false;
  private most = 2;
  bout: RoomShot | null = null;

  constructor(clear: Clear, sight: Clear = clear) { this.clear = clear; this.sight = sight; }

  private free(from: P3, yaw: number, a: number, len: number, k: number) {
    if (len <= 1e-3) return 0;
    const L = Math.hypot(1, k);
    offset(this.d, yaw, a, 1 / L, k / L);
    return this.clear(from, this.d, len * L) / L;
  }

  adopt(rel: P3, yaw: number, fov: number, feet: number) {
    this.reset();
    this.pose(clamp(wrap(Math.atan2(rel.x, rel.z) - yaw), -WIDEST, WIDEST), Math.hypot(rel.x, rel.z), rel.y);
    this.eye.set(feet); this.lens.set(fov); this.far.set(Math.max(1.5, this.len)); this.wide.set(0);
    this.shut = this.hidden = this.len < 0.6; this.solid = this.hidden ? 0 : 1;
    this.goalA = this.a; this.goalLen = this.len; this.entry = 1; this.within = false; this.swung = 0;
  }

  carry(d: P3, turn: number) {
    const r = this.rest, c = Math.cos(turn), s = Math.sin(turn), x = this.pos.x, z = this.pos.z;
    this.eye.x += d.y; r.x += d.x; r.y += d.y; r.z += d.z; r.yaw = wrap(r.yaw + turn);
    this.yaw = wrap(this.yaw + turn); this.pos.x = x * c + z * s; this.pos.z = z * c - x * s;
    this.o.x += d.x; this.o.y += d.y; this.o.z += d.z;
  }
  settle(yaw: number, e: P3) {
    if (this.entry > 0) { this.entry = 0; this.within = true; }
    const l = this.len, u = this.up;
    if (l > 0.05) {
      this.hold(yaw);
      if (this.len < l) {
        this.pos.x *= this.len / l; this.pos.z *= this.len / l;
        this.pos.y -= u - this.up;
        this.reach = this.len; this.since = 1; this.still = 0;
      }
    }
    this.keep(e);
  }
  heed(world: number) { this.rest.world = world; }

  private reset() {
    this.pressed = this.toe = this.covered = this.still = this.rate = this.ducked = 0; this.nod.set(0); this.down.set(0);
    this.since = this.sensed = this.held = 1; this.aside = this.raised = false; this.deep = this.entry = this.pull = 0; this.tight.enter();
  }

  private pose(a: number, len: number, up: number) { this.a = this.swing.set(a); this.len = len; this.up = this.lift.set(up); this.pace = 0; }

  private sense(s: RigInput) {
    const height = s.ceiling - s.at.y;
    let width = s.width, run = s.run;
    if (!width) {
      const d = this.d, hit = (t: number) => { d.x = Math.cos(t); d.y = 0; d.z = Math.sin(t); return this.sight(this.o, d, 16); };
      for (let i = 0; i < 4; i++) { const t = s.yaw + (i * Math.PI) / 4; this.spans[i] = hit(t) + hit(t + Math.PI); }
      this.spans.sort((p, q) => p - q);
      width = this.spans[0]; run = this.spans[3];
    }
    this.breadth = width;
    const G = s.gauge;
    if (G) this.tight.sense(G.width, G.run, G.height, false, G.kind);
    else this.tight.sense(width, run, height, s.home, s.kind ?? '');
    this.space = s.home ? 0 : openness(width, run, height);
  }

  update(dt: number, s: RigInput, snap: boolean) {
    const V = VIEWS[s.zoom] ?? VIEWS[0], o = this.o, first = !!s.first && !s.dead;
    if (snap) this.reset();
    else if (first !== this.shut) { this.since = this.sensed = this.held = 1; this.rest.want = -1; }
    this.shut = first;
    this.resting(dt, s);
    if (this.bout) this.still = 0;
    let eye = snap ? this.eye.set(s.at.y) : this.eye.to(s.at.y, 0.18, dt);
    if (Math.abs(eye - s.at.y) > 0.4) eye = this.eye.x = s.at.y + Math.sign(eye - s.at.y) * 0.4;
    const down = snap ? this.down.set(s.dead ? 1 : 0) : this.down.to(s.dead ? 1 : 0, 0.5, dt);
    o.x = s.at.x; o.y = eye + ANCHOR - down * 0.7; o.z = s.at.z;
    const awake = snap || this.still < SETTLE;
    if (!snap && dt > 0) this.rate += (clamp(s.turn / dt, -8, 8) - this.rate) * damp(14, dt);
    if (this.entry > 0 && !snap) {
      if (!this.within) this.within = this.sees(s.yaw - s.turn);
      this.swung += Math.abs(s.turn);
      if ((Math.abs(s.turn) > FLICK && Math.abs(s.turn) > FLICKS * dt) || this.swung > TURNED || (this.within && Math.abs(s.turn) > 0.02)) this.entry = 0;
    }
    const framing = !first || (!snap && (this.len > 0 || this.toe !== 0 || this.deep > 0.002 || this.nod.x > 0.002));
    if (snap || (framing && awake && (this.sensed += dt) > 0.12)) { this.sensed = 0; this.sense(s); }
    this.open = snap ? this.wide.set(this.space) : this.wide.to(this.space, 0.8, dt);

    let want = s.home ? V.home : lerp(V.tight, V.open, this.open);
    const T = this.tight;
    if (T.update(dt, snap, Math.max(s.focus, s.dead ? 1 : down)) > 0) want = T.boom(s.zoom, want);
    if (s.focusDist > 0) want = lerp(want, clamp(s.focusDist, 1.6, 6), s.focus);
    const dist = snap ? this.far.set(want) : this.far.to(want, 0.4, dt);
    const roof = Math.max(0, s.ceiling - o.y - 0.32);
    const k = clamp(PITCH + 0.03 * this.open + (s.pitch - REST) * 0.5 + down * 0.5, -0.2, roof / dist);
    const side = (s.home ? 0.6 : clamp(0.28 * this.breadth, 0.55, 0.8)) * (1 - down);
    const usual = Math.hypot(dist, side), full = this.bout ? this.bout.boom(usual, this.len, dt) : usual, ideal = Math.min(0.4, Math.atan2(side, dist));

    this.bound = clamp(MOST_TOE + within(s.half, 0.86), 1.05, WIDEST);
    if (!snap && this.aside && !first && s.turn) {
      const toward = s.turn * this.a > 0;
      const hold = toward ? clamp(s.turn, -Math.abs(this.a), Math.abs(this.a)) : s.turn * 0.4 * (1 - ramp(this.bound - 0.25, this.bound + 0.1, Math.abs(this.a)));
      this.a = this.swing.x = this.a - hold;
      this.goalA = clamp(this.goalA - hold, -WIDEST, WIDEST);
    }

    this.ducked -= dt;
    this.since += dt;
    if (!first && !awake && this.since > 0.25) {
      const now = this.free(o, s.yaw, this.goalA, Math.min(full, this.goalLen + 0.3), this.slope);
      this.since = 0;
      if (now < this.goalLen - 0.1) this.still = 0;
    }
    if (T.on && !snap && this.still > 0.1 && this.still - dt <= 0.1) this.since = 1;
    if (!first && (snap || (this.still < SETTLE && this.since > 0.05))) { if (!this.bout?.on || snap) this.choose(s, ideal, usual, k, roof, snap); this.since = 0; this.most = T.on ? this.far.x : full;
      if (this.bout?.on && !snap) { this.aim(this.bout.a, this.bout.len, this.bout.k, false); this.room = this.bout.len; }
      if (this.kept) this.aim(this.kept.a, snap ? this.kept.len : this.free(o, s.yaw, this.kept.a, this.kept.len, this.kept.k), this.kept.k, true); }
    const cab = !first && this.cab?.rest(o, s.yaw, this.holdCab);
    if (cab) { this.aim(cab.a, Math.min(cab.len, this.free(o, s.yaw, cab.a, cab.len, cab.k)), cab.k, true); this.room = this.goalLen; }
    this.tuck.update(this.goalLen, dt, snap, !first && !s.dead && !cab);
    if (snap) {
      if (first) { this.aim(0, 0, 0, false); this.deep = 0; }
      const len = first || this.tuck.on ? 0 : this.goalLen;
      this.pose(this.goalA, len, len * this.slope);
      if (len > 0.05) this.hold(s.yaw);
      this.solid = this.body();
      this.hidden = this.solid <= 0.05;
    } else if (dt > 0) this.move(dt, s, full);
    else if (this.len > 0.05) this.hold(s.yaw);
    if (this.entry > 0 && !this.within) this.within = this.sees(s.yaw);

    const eyes = snap ? this.eyes.set(first ? 1 : 0) : this.eyes.to(first ? 1 : 0, 0.3, dt);
    offset(this.pos, s.yaw, this.a, this.len, this.up + o.y - s.at.y - ANCHOR - EYE_DROP * eyes);
    this.reach = this.len;

    const keep = Math.min(KEEP, within(s.half, 0.5));
    const toe = first || this.tuck.on ? 0 : toeFor(this.a, keep) * ramp(0.25, 0.6, this.len) * (1 - s.focus);
    if (snap) this.toe = toe;
    else if (dt > 0) {
      let d = (toe - this.toe) * damp(Math.abs(toe) > Math.abs(this.toe) || toe * this.toe < 0 ? 14 : 8, dt);
      const edge = within(s.half, 0.86), w = Math.sign(this.a), need = Math.min(Math.abs(toe), Math.abs(this.a) - edge);
      if (need > 0 && w * (this.toe + d) < need) d = w * need - this.toe;
      this.toe += assist(d, s.turn, dt);
      if (toe === 0 && Math.abs(this.toe) < 1e-3) this.toe = 0;
    }
    const aimToe = this.bout && !first ? this.bout.aim(this.toe, this.pos, dt) : this.toe;
    this.yaw = s.yaw + aimToe;

    const crowded = 1 - ramp(1, 2.1, this.len), framed = ramp(0.3, 0.8, this.len);
    const nod = (crowded * 0.18 + Math.max(0, this.up - k * this.len) * 0.35) * framed;
    const n = snap ? this.nod.set(nod) : this.nod.to(nod, 0.45, dt);
    const view = lerp(s.pitch - 0.1 * framed + n, 0.5, down);
    const fore = Math.max(0.2, this.len * Math.cos(this.a - aimToe)), drop = ANCHOR + this.up - 1.3;
    const need = first ? 0 : clamp(Math.atan2(drop, fore) - within(s.tall ?? 0.58, 0.72) - view + Math.min(0, s.pitch - REST), 0, 0.35) * ramp(0.35, 0.7, this.len);
    this.deep = snap ? need : this.deep < need ? this.deep + Math.min((need - this.deep) * damp(30, dt), 4 * dt) : this.deep + (need - this.deep) * damp(5, dt);
    const dip = lerp(eyes < 0.999 ? T.pitch(view + this.deep, s, fore, this.up, first ? 0 : this.len, dt, snap) : 0, s.pitch - REST * 0.6, eyes);
    const aimed = this.bout && !first ? this.bout.tilt(dip, this.pos, aimToe, dt) : dip;
    this.pitch = s.focus ? lerp(aimed, s.focusPitch, s.focus * 0.85) : aimed;
    const fov = first ? EYE_FOV : T.fov(s.zoom, V.fov - this.open * 4 + crowded * 4 + (s.home ? 2 : 0) + 3 * ramp(0.7, 1.25, Math.abs(this.a)));
    this.fov = snap ? this.lens.set(fov) : this.lens.to(this.bout && !first ? this.bout.fov(fov, this.len) : fov, 0.6, dt);
  }

  private resting(dt: number, s: RigInput) {
    const r = this.rest, a = s.at, want = s.zoom + s.focusDist * s.focus, world = s.world ?? 0;
    if (s.dead || Math.abs(a.x - r.x) + Math.abs(a.y - r.y) + Math.abs(a.z - r.z) > 0.01 || Math.abs(wrap(s.yaw - r.yaw)) + Math.abs(s.pitch - r.pitch) > 0.004
      || Math.abs(want - r.want) > 0.02 || world !== r.world) {
      r.x = a.x; r.y = a.y; r.z = a.z; r.yaw = s.yaw; r.pitch = s.pitch; r.want = want; r.world = world;
      this.still = 0;
    } else this.still += dt;
  }

  private body() { return this.shut ? 0 : this.down.x > 0.5 ? 1 : this.tuck.body(this.len); }

  get chosen() { return this.shut ? null : { o: this.o, a: this.goalA, len: this.goalLen, k: this.slope, full: this.most, bound: this.bound }; }

  private aim(a: number, len: number, k: number, aside: boolean, raised = false) {
    this.goalA = a; this.goalLen = len; this.slope = k; this.aside = aside; this.raised = raised;
  }

  private choose(s: RigInput, ideal: number, full: number, k: number, roof: number, snap: boolean) {
    const o = this.o, f = this.f, yaw = s.yaw;
    const sp = Math.hypot(s.vx, s.vz), ahead = snap ? 0 : clamp(this.rate * 0.25, -0.4, 0.4);
    let lead = 0;
    f.x = o.x; f.y = o.y; f.z = o.z;
    if (!snap && sp > 0.6) {
      this.d.x = s.vx / sp; this.d.y = 0; this.d.z = s.vz / sp;
      lead = Math.max(0, this.clear(o, this.d, Math.min(1.3, sp * 0.35)) - 0.05);
      f.x += (s.vx / sp) * lead; f.z += (s.vz / sp) * lead;
    }
    const good = Math.min(full * 0.92, s.home ? 1.3 : 1.7), floor = Math.min(good, s.home ? 1.05 : 1.4);
    const probe = (a: number, len: number, kk: number) => {
      const r = this.free(o, yaw, a, len, kk);
      return r > floor && (lead > 0.1 || Math.abs(ahead) > 0.05) ? Math.min(r, Math.max(floor, this.free(f, yaw + ahead, a, r, kk) + 0.15)) : r;
    };

    if (this.tight.on) {
      const T = this.tight, c = (this.pick ??= {} as Choice);
      c.o = o; c.f = f; c.clear = this.clear; c.sight = this.sight; c.doorway = this.doorway;
      c.turning = Math.abs(s.turn) > 1e-4; c.yaw = yaw; c.lead = lead; c.ahead = ahead; c.rate = this.rate; c.a = this.a; c.len = this.len; c.goalA = this.goalA; c.aside = this.aside; c.bound = this.bound; c.snap = snap; c.pitch = s.pitch;
      T.choose(c, this.far.x, roof);
      this.room = T.room;
      return this.aim(T.a, T.len, T.k, T.aside);
    }
    let here = probe(ideal, full, k), kk = k, use = full;
    if (here > 1.8) {
      offset(this.d, yaw, ideal, 1, 0);
      const door = this.doorway(o, this.d, here);
      if (door > 1.4) { use = Math.min(full, Math.max(1.9, door - 0.3)); here = Math.min(here, use); }
    }
    const enough = Math.min(use * 0.92, this.aside || this.raised ? good + 0.15 : good * 0.92);
    if (here < use - 0.1 && k > 0.03) {
      const level = probe(ideal, use, 0);
      if (level > here + 0.4 && level >= good) { here = level; kk = 0; this.ducked = 0.6; }
    } else if (this.ducked > 0 && !snap) { kk = Math.min(k, 0.02); here = probe(ideal, use, kk); }
    if (here >= enough) { this.room = here; return this.aim(ideal, here, kk, false); }

    const top = kk > 0.03 ? Math.min(roof / full, k + 0.2) : kk;
    if (top > kk + 0.08) {
      const r = probe(ideal, full, top);
      if (r >= good && r > here + (this.raised ? 0.2 : 0.45)) { this.room = r; return this.aim(ideal, r, top, false, true); }
    }

    const L = Math.min(full, good + 0.35), kd = Math.min(Math.max(kk, 0.14), roof / L), F = this.fan, at = (i: number) => F[clamp(i, -N, N) + N];
    this.room = 0;
    for (let i = -N; i <= N; i++) { F[i + N] = probe(i * DA, L, kd); if (Math.abs(i * DA) <= this.bound + 0.01) this.room = Math.max(this.room, F[i + N]); }
    const safe = (i: number) => { const r = at(i); return Math.min(r, Math.max(Math.min(at(i - 1), at(i + 1)) + 0.35, r * 0.8)); };
    let near = 0, best = -Infinity, pick = 0;
    for (let i = -4; i <= 4; i++) near = Math.max(near, safe(i));
    const from = clamp(Math.round(this.a / DA), -N, N);
    for (let i = -N; i <= N; i++) {
      const a = i * DA, w = Math.abs(a), wide = Math.max(0, w - 0.6);
      if (w > this.bound + 0.01) continue;
      if (wide > 0.01 && near >= 1.15 && !(this.aside && Math.abs(a - this.goalA) < 0.25)) continue;
      const r = safe(i);
      let sc = Math.min(r, good) * 2.5 + (r >= LEAST ? 3 : 0) - Math.abs(a - ideal) * 0.6 - wide * 1.6;
      if (!snap) {
        sc -= Math.abs(a - this.a) * 0.7;
        sc += clamp(a * this.rate * 0.6, -1.6, 1.6);
        if (this.aside && Math.abs(a - this.goalA) < DA * 0.6) sc += 0.45;
        let low = 9;
        for (let j = Math.min(from, i); j <= Math.max(from, i); j++) low = Math.min(low, at(j));
        sc -= Math.max(0, LEAST - low) * 2.5;
      }
      if (sc <= best) continue;
      if (w > 0.4 && r >= LEAST) {
        offset(this.q, yaw, a, r, r * kd); this.q.x += o.x; this.q.y += o.y; this.q.z += o.z;
        const h = yaw + toeFor(a), deep = r * Math.cos(w - wide) + 0.5;
        this.d.x = -Math.sin(h); this.d.y = 0; this.d.z = -Math.cos(h);
        sc -= 1.2 * (1 - this.sight(this.q, this.d, deep) / deep);
      }
      if (sc > best) { best = sc; pick = i; }
    }
    this.aim(pick * DA, at(pick), kd, true);
  }

  private hold(yaw: number) {
    const T = this.tight, k = this.up / this.len;
    const hard = T.pass(this.free(this.o, yaw, this.a, this.len, k), this.o, yaw + this.a, this.len, k);
    const L = Math.hypot(1, k);
    offset(this.d, yaw, this.a, 1 / L, k / L);
    const seen = this.sight(this.o, this.d, this.len * L);
    const wall = Math.min(T.wall(hard, this.o, yaw + this.a, this.len, k, this.sight), seen < this.len * L ? Math.max(0, seen - 0.05) / L : this.len);
    if (wall < this.len) { this.up = wall * k; this.len = wall; this.lift.set(this.up); this.held = this.pace = 0; }
  }

  private sees(yaw: number) {
    const l = Math.hypot(this.len, this.up);
    if (l < 0.05) return true;
    offset(this.d, yaw, this.a, this.len / l, this.up / l);
    return this.sight(this.o, this.d, l) >= l - 1e-4;
  }

  keep(e: P3) {
    const o = this.o, d = this.d, l = Math.hypot(e.x - o.x, e.y - o.y, e.z - o.z);
    if (l < 1e-3 || (this.entry > 0 && !this.within)) return;
    d.x = (e.x - o.x) / l; d.y = (e.y - o.y) / l; d.z = (e.z - o.z) / l;
    const x = d.x, y = d.y, z = d.z, room = this.clear(o, d, l);
    if (room >= l - 1e-4 && this.sight(o, d, l) >= l - 1e-4) return;
    d.x = x; d.y = y; d.z = z;
    const T = this.tight, sight = Math.max(0, this.sight(o, d, l) - 0.05);
    const wall = Math.min(sight, Math.max(room, T.slim ? T.slim(o, d, l) : l));
    if (wall >= l) return;
    e.x = o.x + x * wall; e.y = o.y + y * wall; e.z = o.z + z * wall;
  }

  private move(dt: number, s: RigInput, full: number) {
    const o = this.o, yaw = s.yaw, a0 = this.a, l0 = this.len, u0 = this.up;
    const most = (this.tight.on ? 0.85 : 1) * Math.min(TOP * dt, Math.max(MOST, 6.5 * dt)), cap = most - clamp(Math.abs(s.turn) * l0 + most - MOST, 0, most / 3), arc = Math.max(l0, 0.6), goalA = this.goalA;
    const k0 = l0 > 0.1 ? u0 / l0 : this.slope;
    const shut = this.shut || this.tuck.on;
    let goal = shut ? 0 : this.free(o, yaw, goalA, Math.min(full, this.goalLen), this.slope);
    if (this.tight.on && !this.cab && !shut && l0 > 0.1 && goal > l0) goal = this.tight.cap(goal, l0, Math.abs(u0 - l0 * this.slope) > 0.02 && Math.abs(goalA - a0) <= 0.05 ? this.free(o, yaw, goalA, goal, k0) : goal, this.still >= SETTLE);
    const hurry = Math.abs(goalA - a0) > 0.3 && l0 < this.goalLen - 0.25 && l0 < 1.2 ? 0.1 : 0;
    const spin = ((hurry ? 9 : 6) * dt) / arc;
    let a1 = l0 < 0.2 ? goalA : a0 + clamp(this.swing.to(goalA, hurry || (this.aside || l0 < this.goalLen - 0.3 ? 0.18 : 0.45), dt) - a0, -spin, spin);
    const T = this.tight;
    T.swing(dt, Math.abs(goalA - a0), l0, this.goalLen, this.still < SETTLE, s.home && !shut && !s.dead && !this.hidden && !this.kept && !this.cab && !this.entry);
    if (!shut && Math.abs(goalA - a1) > 0.05) goal = Math.min(goal, T.pass(this.free(o, yaw, a1, goal, k0), o, yaw + a1, goal, k0));

    const spun = clamp(Math.abs(s.turn) > Math.abs(this.rate) * dt ? s.turn / dt : this.rate, -12, 12);
    if (!shut && l0 > 0.6 && Math.abs(goalA - a1) > 0.05 && !this.entry) {
      for (let i = 1; i <= 4; i++) {
        const b = lerp(a1, goalA, i / 5), t = Math.abs(b - a1) / 6 * arc;
        const r = T.pass(this.free(o, yaw, b, goal, k0), o, yaw + b, goal, k0);
        if (l0 - r > t * 4) goal = Math.min(goal, r + t * 4);
      }
    }
    if (!shut && l0 > 0.6 && Math.abs(spun) > 0.8) {
      const carried = this.aside ? 0.5 : 1;
      for (let t = 0.05; t < 0.3; t += 0.05) {
        const b = a1 + spun * t * carried;
        const r = T.pass(this.free(o, yaw, b, goal, k0), o, yaw + b, goal, k0);
        if (l0 - r > t * 4) goal = Math.min(goal, r + t * 4);
      }
    }

    const sp = Math.hypot(s.vx, s.vz);
    if (!shut && l0 > 0.6 && sp > 0.6 && !this.entry) {
      const f = this.f;
      for (let t = 0.05; t < 0.3; t += 0.05) {
        f.x = o.x + s.vx * t; f.y = o.y; f.z = o.z + s.vz * t;
        const b = a1 + spun * t * (this.aside ? 0.5 : 1), r = Math.max(0.85, T.wall(this.free(f, yaw, b, goal, k0), f, yaw + b, goal, k0, this.sight));
        if (l0 - r > t * 4) goal = Math.min(goal, r + t * 4);
      }
    }
    let l1 = l0;
    let lim = cap;
    if (this.entry > 0) {
      const short = l0 - goal;
      this.entry = short < 0.05 && this.entry < 0.7 ? 0 : Math.max(0, this.entry - dt);
      this.pull = Math.min(8, Math.max(2.5, short * 5 + 1.5), this.pull + 40 * dt);
      lim = Math.min(cap, this.pull * dt);
    }
    if (shut && l0 <= 0.03) l1 = 0;
    else if (goal < l0 - 0.02) { l1 = Math.max(goal, l0 - Math.min(lim, (l0 - goal) * damp(14, dt) + dt * 1)); this.held = this.pace = 0; }
    else {
      this.held += dt;
      const close = l0 < (s.home ? 1.2 : 1.4);
      if (goal > l0 + 0.01 && (close || this.held > (s.home ? 0.8 : 0.6) || this.pace > 0)) {
        const top = close ? 6 : 1.6, v = Math.max(0.1, Math.min((goal - l0) * (close ? 8 : 2), top));
        if (l0 < 0.8) this.pace = Math.max(this.pace, 2.5);
        this.pace += clamp(v - this.pace, -10 * dt, (close ? 40 : 3) * dt);
        l1 = Math.min(goal, l0 + this.pace * dt);
      }
      if (l1 >= goal) this.pace = 0;
    }
    let u1 = this.lift.to(l1 * this.slope, this.slope * l1 < u0 ? 0.15 : this.tight.on ? 0.3 : 0.5, dt);

    if (!shut && l0 > 0.5 && this.still < SETTLE + 0.5 && !this.bout?.on && !this.cab) {
      const kk = u1 / Math.max(l1, 0.05), keep = Math.max(l1, Math.min(l0, this.goalLen)), here = this.free(o, yaw, a1, keep + 0.05, kk);
      if (here < keep - 0.02) {
        const want = Math.min(keep, Math.max(LEAST + 0.15, here + 0.35)), way = goalA >= a1 ? 1 : -1;
        let slip = NaN;
        find: for (let i = 1; i <= 6; i++) for (const w of [way, -way]) {
          const t = a1 + w * i * 0.08;
          if (Math.abs(t) > this.bound || (want > 1.3 && Math.abs(t) > Math.max(0.9, Math.abs(goalA), Math.abs(a0)))) continue;
          if (this.free(o, yaw, t, want, kk) >= want - 0.03) { const t2 = t + w * 0.08; slip = this.free(o, yaw, t2, want, kk) >= want - 0.03 ? t2 : t; break find; }
        }
        if (!Number.isNaN(slip)) {
          const m = (7 * dt) / Math.max(l0, 0.8);
          a1 = a0 + clamp(slip - a0, -m, m); this.swing.v = 0;
          l1 = Math.min(keep, Math.max(l1, this.free(o, yaw, a1, keep, kk)));
          if (this.free(o, yaw, this.goalA, want, kk) < want - 0.05) { this.goalA = slip; this.aside = true; this.goalLen = Math.max(Math.min(this.goalLen, full), want); }
        }
      }
    }

    const step = Math.hypot(l1 * Math.sin(a1) - l0 * Math.sin(a0), u1 - u0, l1 * Math.cos(a1) - l0 * Math.cos(a0));
    if (this.cab) lim = Math.min(lim, 6 * dt);
    if (step > lim) { const m = lim / step; a1 = lerp(a0, a1, m); l1 = lerp(l0, l1, m); u1 = lerp(u0, u1, m); }
    const hard = l1 > 0.05 ? T.pass(this.free(o, yaw, a1, l1, u1 / l1), o, yaw + a1, l1, u1 / l1) : l1;
    if (hard < l1 - 0.03) {
      if (!this.entry) this.covered += dt;
      const to = this.covered > 0.3 && l0 - hard <= lim * 1.1 ? hard : Math.max(hard, Math.min(l1, l0 - lim));
      u1 *= to / l1; l1 = to; this.held = this.pace = 0;
    } else this.covered = 0;
    if (this.entry > 0 && this.within && l1 > hard + 1e-4) this.entry = 0;
    if (l1 > hard + 1e-4 && !this.entry) {
      const k = u1 / l1;
      let wall = T.wall(hard, o, yaw + a1, l1, k, this.sight);
      if (wall < l1 - lim * 0.8) {
        const back = s.turn ? -Math.sign(s.turn) : goalA >= a1 ? 1 : -1, reach = Math.max(Math.min(Math.abs(s.turn), 0.6) + 0.1, lim / Math.max(l1, 0.8));
        let best = wall, at = a1;
        for (let i = 1; i <= 10 && best < l1 - lim * 0.8; i++) {
          const b = a1 + back * reach * (i <= 7 ? i / 7 : (7 - i) / 3);
          if (Math.abs(b) > this.bound) continue;
          const r = T.wall(T.pass(this.free(o, yaw, b, l1, k), o, yaw + b, l1, k), o, yaw + b, l1, k, this.sight);
          if (Math.min(r, l1) - Math.abs(b - a1) * l1 * 0.3 > best + 0.02) { best = Math.min(r, l1) - Math.abs(b - a1) * l1 * 0.3; at = b; wall = r; }
        }
        if (at !== a1) { a1 = at; wall = best; this.swing.v = 0; }
      }
      if (wall < l1) { u1 = wall * k; l1 = wall; this.lift.v = 0; this.held = this.pace = 0; }
    }
    this.a = this.swing.x = a1; this.len = l1; this.up = this.lift.x = u1;

    const want = this.body();
    this.pressed = want <= 0.05 ? this.pressed + dt : 0;
    if (this.tuck.on) this.pressed = 1;
    const to = shut || this.hidden || this.pressed > 0.25 ? want : Math.max(want, 0.3);
    this.solid = Math.min(this.solid + clamp(to - this.solid, -7 * dt, 4 * dt), want ? 1 : this.tuck.most(l1));
    this.hidden = this.solid <= (this.hidden ? (shut ? 0.2 : 0.4) : 0.05);
  }
}
