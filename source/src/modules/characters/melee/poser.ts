import { crossfade, meet } from '../../player/entry-recoil/contact.ts';
import { draw, drawnOf, groundOf } from '../../player/entry-recoil/takes.ts';
import { Slope } from '../../player/entry-recoil/slope.ts';
import { frayLayer } from '../../player/fray/pose.ts';
import { Entry } from '../../player/entry-recoil/entry.ts';
import { felled } from '../../player/entry-recoil/heft.ts';
import { topple } from '../../player/entry-recoil/collide.ts';
import { fold } from '../../player/entry-recoil/cramped.ts';
import { recoilLayer } from '../../player/brawl/recoil.ts';
import { stanceLayer, stanceFeet, tapedStep } from '../../player/brawl/stance.ts';
import { feintLayer } from '../../player/entry-tactics/feint.ts';
import { Euler, Quaternion, Vector3 } from 'three/webgpu';
import type { Ground, Contact } from '../live.ts';
import { turnBy } from '../motionfx/additive.ts';
import { reelTake } from '../ncarin2/reel.ts';
import { CHEST, HEAD, HIPS, NB, NECK, Rig, SPINE, fing, foot, fore, hand, thigh, upper } from '../rig.ts';
import type { BrawlClip, BrawlClipInfo, BrawlMove, BrawlPose } from './api.ts';
import type { Take } from './clips.ts';
import { travelled, type Library } from './library.ts';

interface V3 { x: number; y: number; z: number }
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a || 1e-4)); return t * t * (3 - 2 * t); };
const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
const UP = new Vector3(0, 1, 0), q = new Quaternion(), e = new Euler(), v = new Vector3(), w3 = new Vector3(), ax = new Vector3();
const speedNow = (x: number, z: number, dt: number) => (dt > 0 ? Math.hypot(x, z) / dt : 0);
const c: Contact = { y: 0, nx: 0, ny: 1, nz: 0 };

export function warp(take: Pick<Take, 'dur' | 'windup' | 'impact'>, m: Pick<BrawlMove, 'seconds' | 'impact' | 'windup'>, t: number) {
  const D = Math.max(0.05, m.seconds);
  if (m.impact === undefined || take.impact <= 0 || take.impact >= take.dur) return clamp((t / D) * take.dur, 0, take.dur);
  const I = clamp(m.impact, 0.02, D - 0.02);
  if (t >= I) return take.impact + clamp((t - I) / (D - I)) * (take.dur - take.impact);
  if (take.windup > 0.005 && take.windup < take.impact) {
    const share = take.windup / take.impact;
    const W = clamp(m.windup ?? Math.max(I * share, I - (take.impact - take.windup) * 1.15), 0.005, I - 0.01);

    const nat = Math.max(take.windup * 1.3, W > 0.3 ? 0.26 : 0);
    if (t < W && W > nat * 1.3) return (0.9 * clamp(t / nat) + 0.1 * (t / W)) * take.windup;
    return t < W ? (t / W) * take.windup : take.windup + ((t - W) / (I - W)) * (take.impact - take.windup);
  }
  return (t / I) * take.impact;
}

interface Playing { m: BrawlMove; take: Take; met: boolean }

export class Poser implements BrawlPose {
  stance: BrawlPose['stance'] = 'none';
  t = 0;
  look: V3 | null = null;
  weary = 0;
  scale = 1;
  private lib: Library;
  private at: () => { x: number; y: number; z: number; yaw: number };
  private cur: Playing | null = null;
  private P: Rig; private S: Rig; private from: Rig; private shown: Rig;
  private fade = 1; private fadeFor = 0.1;
  private w = 0; private body = 0; private blockK = 0; private clock = 0; private seen = false;
  private x = 0; private y = 0; private z = 0; private yaw = 0;
  private mx = 0; private mz = 0; private phase = 0; private stepK = 0;
  private lift = [0, 0];
  private pts = { head: new Vector3(), body: new Vector3(), fistL: new Vector3(), fistR: new Vector3() };

  constructor(lib: Library, at: () => { x: number; y: number; z: number; yaw: number }, seed = 0) {
    this.lib = lib; this.at = at; this.clock = seed * 3;
    this.P = new Rig(lib.joints); this.S = new Rig(lib.joints); this.from = new Rig(lib.joints); this.shown = new Rig(lib.joints);
  }

  get clip() { return this.cur?.m.clip ?? null; }
  rest() { this.seen = this.was = false; this.shiftK = null; this.mx = this.mz = this.stepK = 0; }
  get idle() { return this.stance === 'none' && !this.cur && this.w <= 0 && this.body <= 0; }

  has(take: string) { return !!this.lib.take(take); }
  info(clip: BrawlClip): BrawlClipInfo {
    void this.lib.load();
    const k = this.lib.get(clip);
    return { hand: k?.hand ?? 1, reach: (k?.reach || 0.65) * this.scale, recorded: !!k?.recorded, aimed: k?.aimed, timing: k?.timing, travel: k?.travel && k.travel.dist * this.scale, way: k?.travel?.way };
  }
  gone(t: number) {
    const c = this.cur, g = c && groundOf(c.m, c.take), tr = g?.travel;
    return c && g && tr ? travelled(tr.from, tr.to, warp(g, c.m, Math.max(0, t))) : -1;
  }

  play(m: BrawlMove | null) {
    const take = draw(this.lib, m, m && (this.lib.take(m.take) ?? reelTake(m, this.lib.base) ?? this.lib.get(m.clip)), warp);
    if (m) void this.lib.load();
    const hit = !!m && /^(hit|stagger|block_hit)/.test(m.clip);
    this.cut(hit || m?.hold || take?.floor ? 0.08 : m ? drawnOf(m)?.fade ?? 0.09 : 0.16, hit);
    this.t = 0; this.entry.begin(m, this.w);
    this.cur = m && take ? { m, take, met: false } : null;
  }
  private struck = false;
  private entry = new Entry();
  private cut(s: number, struck = false) { this.struck = struck; if (this.seen && this.w > 0.05) { this.from.copy(this.shown); this.fade = 0; this.fadeFor = s; } }
  private shiftK: { take: Take; t: number; up: boolean } | null = null;
  private was = false;

  drop() { this.shiftK = null; this.was = false; this.stance = 'none'; this.cur = null; this.w = this.body = 0; this.seen = false; this.look = null; this.fade = 1; this.weary = 0; this.tilt = this.rise = 0; this.slope.reset(); this.entry.reset(); }

  point(where: 'head' | 'body' | 'fistL' | 'fistR', out: V3) {
    const o = this.at();
    if (this.seen && Math.hypot(o.x - this.x, o.z - this.z) < 0.6) {
      const p = this.pts[where];
      out.x = p.x + o.x - this.x; out.y = p.y + o.y - this.y; out.z = p.z + o.z - this.z;
      return out;
    }
    const h = where === 'body' ? 1.12 : where === 'head' ? 1.52 : 1.36;
    out.x = o.x - Math.sin(o.yaw) * 0.06; out.y = o.y + h * this.scale; out.z = o.z - Math.cos(o.yaw) * 0.06;
    return out;
  }

  private toRig(p: V3, o: Vector3) {
    const cs = Math.cos(this.yaw), sn = Math.sin(this.yaw), dx = (p.x - this.x) / this.scale, dz = (p.z - this.z) / this.scale;
    return o.set(dx * cs - dz * sn, (p.y - this.y) / this.scale, dx * sn + dz * cs);
  }
  private toWorld(p: Vector3, o: Vector3) {
    const cs = Math.cos(this.yaw), sn = Math.sin(this.yaw), S = this.scale;
    return o.set(this.x + (p.x * cs + p.z * sn) * S, this.y + p.y * S, this.z + (p.z * cs - p.x * sn) * S);
  }

  apply(R: Rig, dt: number, x: number, y: number, z: number, yaw: number, scale: number, ground: Ground | null) {
    const jumped = !this.seen || Math.hypot(x - this.x, z - this.z) > 2.5;
    const mdx = jumped ? 0 : x - this.x, mdz = jumped ? 0 : z - this.z;
    this.x = x; this.y = y; this.z = z; this.yaw = yaw; this.scale = scale || 1;
    const step = Math.min(dt, 0.1);
    let cur = this.cur;
    if (cur && !cur.m.hold && this.t >= cur.m.seconds) {
      if (this.stance !== 'none') this.cut(0.16);
      this.clock = 0;
      this.cur = cur = null;
    } else if (cur && this.stance === 'none' && !cur.m.hold && this.t > cur.m.seconds * 0.72 && !cur.take.floor) {
      this.w = Math.min(this.w, 1 - ease(0.72, 1, this.t / cur.m.seconds)); this.body = Math.min(this.body, this.w);
    }
    const tailing = !!cur && this.stance === 'none' && !cur.m.hold && this.t > cur.m.seconds * 0.72 && !cur.take.floor;
    const up = this.stance !== 'none';
    if (cur) this.shiftK = null;
    else if (up !== this.was && dt > 0) {
      this.shiftK = null;
      const take = this.lib.get(up ? 'guard_enter' : 'guard_exit');
      if (take?.recorded && speedNow(mdx, mdz, dt) < 0.6 && (up ? this.w < 0.1 : this.w > 0.9)) { this.shiftK = { take, t: 0, up }; this.clock = 0; if (!up) this.cut(0.12); }
    }
    if (cur || dt > 0) this.was = up;
    let sh = this.shiftK;
    if (sh) {
      sh.t += step * 1.25;
      if (sh.t >= sh.take.dur || sh.up !== up || speedNow(mdx, mdz, dt) > 1.2) { if (sh.up || up) this.cut(0.1); this.shiftK = sh = null; }
    }
    if (sh && !cur) {
      const u = sh.t / sh.take.dur;
      this.w = this.body = sh.up ? Math.max(this.w, ease(0, 0.35, u)) : Math.min(this.w, 1 - ease(0.55, 1, u));
    } else if (!tailing) {
      const on = this.stance !== 'none' || cur ? 1 : 0, full = on && !cur?.m.upper ? 1 : 0;
      const due = Entry.due(cur?.m, this.t);
      this.w = on ? Entry.rise(this.w, step, cur ? this.entry.upper : 0.22, due) : Math.max(0, this.w - step / 0.3);
      this.body = full ? Entry.rise(this.body, step, cur ? this.entry.lower : 0.22, due) : Math.max(0, this.body - step / 0.3);
    }
    if (this.w <= 0) { this.record(R); this.seen = true; this.fade = 1; return; }

    if (!sh) this.clock += step;
    if (step > 0) {
      const cs = Math.cos(yaw), sn = Math.sin(yaw), k = damp(10, step);
      this.mx += ((clamp((mdx * cs - mdz * sn) / step, -6, 6) / this.scale) - this.mx) * k;
      this.mz += ((clamp((mdx * sn + mdz * cs) / step, -6, 6) / this.scale) - this.mz) * k;
    }
    const speed = Math.hypot(this.mx, this.mz);
    this.blockK += ((this.stance === 'block' ? 1 : 0) - this.blockK) * damp(18, step);
    const P = this.P;
    if (cur) {
      const { m, take } = cur;
      if (m.hold && take.after && this.t > m.seconds) take.after.pose(P, ((this.t - m.seconds) / take.after.dur) % 1);
      else take.pose(P, warp(take, m, Math.max(0, this.t)) / take.dur);
      if (m.weight !== undefined && m.weight < 1) { this.base(this.S, speed, step); P.blend(this.S, 1 - m.weight).fk(); }
      if (m.aim && take.reach > 0) this.reach(P, cur);
    } else if (sh) sh.take.pose(P, sh.t / sh.take.dur);
    else this.base(P, speed, step);
    if (!cur?.take.floor) {
      const fr = { who: this, stance: this.stance, move: cur?.m ?? null, t: this.t, at: cur ? warp(cur.take, cur.m, Math.max(0, this.t)) : 0, recorded: !!cur?.take.recorded, hand: cur?.take.hand ?? 1, vx: this.mx, vz: this.mz, dt: step, clock: this.clock, weary: this.weary, weight: this.w };
      feintLayer(P, fr); stanceLayer(P, fr); recoilLayer(P, fr); frayLayer(P, fr);
    } else { felled(this, P, cur.m, this.t, step, cur.take.recorded); fold(this, P, this.x, this.z, this.yaw, this.scale, step); topple(this, P, step); }
    if (this.fade < 1) { this.fade = Math.min(1, this.fade + step / this.fadeFor); crossfade(P, this.from, this.fade, this.struck); }
    this.shown.copy(P); this.seen = true;

    const lying = !!cur?.take.floor;
    if (!lying && this.look) this.watch(P, cur && !cur.take.reach ? 0.25 : 0.6);
    const W = ease(0, 1, this.w), B = ease(0, 1, this.body), A = this.entry.step(this.w, step, Entry.due(cur?.m, this.t));
    if (!lying) { this.ground(P, ground, B, R); this.tilt = this.rise = 0; this.slope.reset(); } else if (ground && cur!.take.timing) this.slope.lay(P, ground, this.x, this.y, this.z, this.yaw, this.scale, step); else this.lie(P, ground, step);
    R.local[HIPS].slerp(P.local[HIPS], B); R.root.lerp(P.root, B);
    R.local[SPINE].slerp(P.local[SPINE], Math.max(B, W * 0.6));
    for (let i = CHEST; i < 16; i++) R.local[i].slerp(P.local[i], i < 6 ? W : A);
    for (let i = 16; i < NB; i++) R.local[i].slerp(P.local[i], B);
    R.fk();
    this.record(R);
    if (cur?.m.aim && !cur.met && cur.m.impact !== undefined && this.t >= cur.m.impact - 1e-6) {
      cur.met = true;
      const f = this.pts[cur.take.hand ? 'fistR' : 'fistL'];
      this.contact = { clip: cur.m.clip, fist: { x: f.x, y: f.y, z: f.z }, aim: { ...cur.m.aim }, n: ++this.met };
    }
  }
  contact: { clip: BrawlClip; fist: V3; aim: V3; n: number } | null = null;
  private met = 0;

  private record(R: Rig) {
    const h = R.rest[HEAD], ch = R.rest[CHEST];
    this.toWorld(R.carry(HEAD, 0, h.y - 0.04, h.z - 0.06, v), this.pts.head);
    this.toWorld(R.carry(CHEST, 0, ch.y + 0.02, ch.z - 0.1, v), this.pts.body);
    this.toWorld(R.at[fing(0)], this.pts.fistL); this.toWorld(R.at[fing(1)], this.pts.fistR);
  }

  private base(P: Rig, speed: number, dt: number) {
    const G = this.lib.get('guard')!;
    G.pose(P, (this.clock / G.dur) % 1);
    this.stepK += (ease(0.25, 1.1, speed) - this.stepK) * damp(12, dt);
    if (this.stepK > 0.01) {
      const one = tapedStep(this.lib, this.mx, this.mz), S = one && (this.lib.get(this.mx < 0 ? 'step_left' : 'step_right') ?? one), F = one && (this.lib.get(this.mz < 0 ? 'step_forward' : 'step_back') ?? one), stride = S?.speed ? S.speed * S.dur : 0.9;
      if (dt > 0 && P === this.P) this.phase = (this.phase + (speed * dt) / stride) % 1;
      if (S && F) {
        const ahead = ease(0.25, 0.75, Math.abs(this.mz) / (Math.abs(this.mx) + Math.abs(this.mz) || 1));
        (ahead < 1 ? S : F).pose(this.O, this.phase);
        if (ahead > 0 && ahead < 1) { F.pose(this.Q, this.phase); this.O.blend(this.Q, ahead); }
        P.blend(this.O, this.stepK).fk();
      }
    }
    if (this.blockK > 0.01) {
      const Bt = this.lib.get('block')!;
      Bt.pose(this.O, (this.clock / Bt.dur) % 1);
      if (this.stepK > 0.3 && tapedStep(this.lib, this.mx, this.mz)) { for (let i = SPINE; i < 16; i++) P.local[i].slerp(this.O.local[i], this.blockK); } else P.blend(this.O, this.blockK);
      P.fk();
    }
    const tired = clamp(this.weary) * (1 - this.blockK * 0.6);
    if (tired > 0.02) {
      const heave = Math.sin(this.clock * 5.5) * 0.035;
      this.keep(P);
      P.root.y -= 0.04 * tired; P.fk(); this.put(P);
      turnBy(P, SPINE, q.setFromEuler(e.set(-(0.16 + heave) * tired, 0, Math.sin(this.clock * 1.7) * 0.06 * tired)));
      for (let s = 0; s < 2; s++) turnBy(P, upper(s), q.setFromAxisAngle(ax.set(1, 0, 0), -0.4 * tired));
    }
  }

  private tilt = 0; private rise = 0; private slope = new Slope();
  private lie(P: Rig, ground: Ground | null, dt: number) {
    if (!ground) return;
    const h = P.at[HIPS], k = ease(0.85, 0.35, h.y / this.P.rest[HIPS].y);
    const hx = P.at[HEAD].x - (P.at[foot(0)].x + P.at[foot(1)].x) / 2, hz = P.at[HEAD].z - (P.at[foot(0)].z + P.at[foot(1)].z) / 2, len = Math.hypot(hx, hz);
    if (len > 0.5 && k > 0) {
      const at = (x: number, z: number) => { this.toWorld(w3.set(x, 0, z), v); return ground(v.x, this.y + this.rise, v.z, c) ? clamp((c.y - this.y) / this.scale, -0.6, 0.6) : NaN; };
      const mid = at(h.x, h.z), top = at(h.x + (hx / len) * 0.6, h.z + (hz / len) * 0.6), end = at(h.x - (hx / len) * 0.6, h.z - (hz / len) * 0.6);
      const g = Number.isNaN(top + end) ? 0 : clamp(Math.atan2(top - end, 1.2), -0.5, 0.5);
      const up = Number.isNaN(mid) ? 0 : mid;
      const r = damp(10, dt || 0.1);
      this.tilt += ((Math.abs(g) < 0.06 ? 0 : g) - this.tilt) * r; this.rise += (up - this.rise) * r;
      this.lean.set(hx / len, 0, hz / len);
    }
    if (Math.abs(this.tilt) < 0.01 && Math.abs(this.rise) < 0.01) return;
    ax.crossVectors(this.lean, UP).normalize();
    q.setFromAxisAngle(ax, this.tilt * k);
    P.root.add(P.rest[HIPS]).applyQuaternion(q);
    P.root.y = h.y + this.rise * k;
    P.root.sub(P.rest[HIPS]);
    P.local[HIPS].premultiply(q);
    P.fk();
  }
  private lean = new Vector3(0, 0, 1);
  private Q_?: Rig;
  private get Q() { return (this.Q_ ??= new Rig(this.lib.joints)); }
  private O_?: Rig;
  private get O() { return (this.O_ ??= new Rig(this.lib.joints)); }

  private feet = [0, 1].map(() => ({ p: new Vector3(), q: new Quaternion() }));
  private keep(P: Rig) { for (let s = 0; s < 2; s++) { this.feet[s].p.copy(P.at[foot(s)]); this.feet[s].q.copy(P.world[foot(s)]); } }
  private put(P: Rig) { for (let s = 0; s < 2; s++) { P.reach(thigh(s), this.feet[s].p, 0.05); P.turnTo(foot(s), this.feet[s].q); } }

  private shuffle(P: Rig, under: Rig, ground: Ground | null, B: number) {
    const c = this.cur, free = !!this.shiftK || (!!c && (!!c.m.hold || (c.take.recorded && !!c.take.travel)));
    return stanceFeet(this, this.lib, P, under, this.x, this.y, this.z, this.yaw, this.scale, B, this.mx, this.mz, ground, free, this.stance !== 'none', this.fade < 1 ? this.from : null, this.shown);
  }

  private aimV = new Vector3();
  private reach(P: Rig, { m, take }: Playing) {
    if (m.aim && meet(P, m, take, this.t, this.toRig(m.aim, this.aimV))) return;
    const s = take.hand, I = m.impact ?? 0.15, t = this.t;
    const k = ease(take.recorded ? Math.max(0, I - 0.09) : Math.max(0, I * 0.45 - 0.02), I, t) * (1 - ease(I + 0.04, I + Math.min(0.22, (m.seconds - I) * 0.7), t));
    if (k <= 0.001 || !m.aim) return;
    const A = this.toRig(m.aim, this.aimV);
    const arm = P.len(upper(s), fore(s)) + P.len(fore(s), hand(s)) + P.len(hand(s), fing(s));
    const d = P.at[upper(s)].distanceTo(A), need = clamp(d - arm * 0.93, -0.08, 0.3);
    const far = Math.hypot(A.x, A.z);
    if (far > 1.6) return;
    if (Math.abs(need) > 0.005) {
      this.keep(P);
      const n = need * k, ux = far > 0.01 ? A.x / far : 0, uz = far > 0.01 ? A.z / far : -1;
      P.root.x += ux * n * 0.5; P.root.z += uz * n * 0.5; P.root.y -= Math.max(0, n) * 0.15 + clamp((P.at[upper(s)].y - A.y - 0.15) * 0.5, 0, 0.25) * k;
      P.local[SPINE].premultiply(q.setFromEuler(e.set(-clamp(n * 2.2, -0.15, 0.4), 0, 0)));
      P.fk(); this.put(P);
      turnBy(P, HEAD, q.setFromAxisAngle(ax.set(1, 0, 0).applyQuaternion(P.world[HEAD]), clamp(n * 1.8, -0.1, 0.3)));
    }
    const dir = w3.subVectors(P.at[hand(s)], P.at[fore(s)]).normalize().lerp(v.subVectors(A, P.at[upper(s)]).normalize(), 0.5).normalize();
    const target = this.wrist.copy(A).addScaledVector(dir, -P.len(hand(s), fing(s)));
    target.lerp(P.at[hand(s)], 1 - k);
    const hq = this.hq.copy(P.local[hand(s)]);
    P.reach(upper(s), target, -0.03);
    P.local[hand(s)].copy(hq);
    P.fk1(hand(s)); P.fk1(fing(s));
  }
  private wrist = new Vector3(); private hq = new Quaternion();

  private watch(P: Rig, k: number) {
    const L = this.toRig(this.look!, this.aimV), h = P.at[HEAD];
    const want = Math.atan2(-(L.x - h.x), -(L.z - h.z));
    if (Math.abs(want) > 1.8) return;
    v.set(0, 0, -1).applyQuaternion(P.world[HEAD]);
    let d = want - Math.atan2(-v.x, -v.z); d = Math.atan2(Math.sin(d), Math.cos(d));
    d = clamp(d, -0.8, 0.8) * k;
    turnBy(P, NECK, q.setFromAxisAngle(UP, d * 0.5)); turnBy(P, HEAD, q.setFromAxisAngle(UP, d * 0.5));
  }

  private ground(P: Rig, ground: Ground | null, B: number, under: Rig) {
    if (this.shuffle(P, under, ground, B) || !ground || B <= 0) return;
    let any = false;
    for (let s = 0; s < 2; s++) {
      const p = this.toWorld(P.at[foot(s)], v), g = ground(p.x, this.y, p.z, c) ? (c.y - this.y) / this.scale : 0;
      this.lift[s] = Math.abs(g) < 0.35 ? g : 0;
      if (Math.abs(this.lift[s]) > 0.01) any = true;
    }
    if (!any) return;
    this.keep(P);
    P.root.y += Math.min(0, this.lift[0], this.lift[1]);
    for (let s = 0; s < 2; s++) this.feet[s].p.y += this.lift[s];
    P.fk(); this.put(P);
  }
}
