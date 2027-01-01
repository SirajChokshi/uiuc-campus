import { Euler, Quaternion, Vector3 } from 'three/webgpu';
import type { Contact, Ground } from '../../characters/live.ts';
import type { BrawlMove } from '../../characters/melee/api.ts';
import type { Take } from '../../characters/melee/clips.ts';
import type { Library } from '../../characters/melee/library.ts';
import { Spring } from '../../characters/motionfx/additive.ts';
import { clamp, damp, ease, mix, wrap } from '../../characters/motionfx/pose.ts';
import { CHEST, HEAD, HIPS, NECK, Rig, SPINE, foot, hand, shin, sx, thigh, toe, upper } from '../../characters/rig.ts';
import { Pins, Stride, evasiveOf } from '../entry-defend/recorded.ts';
import { Strides, lungeStep } from '../entry-feel/stride.ts';
import { Gait, Spot } from '../entry-stance/feet.ts';
import { Rhythm } from '../entry-stance/style.ts';
import type { Frame, Layer } from './layers.ts';

const UP = new Vector3(0, 1, 0), q = new Quaternion(), q2 = new Quaternion(), e = new Euler(0, 0, 0, 'YXZ');
const v = new Vector3(), w = new Vector3(), ax = new Vector3();
const c: Contact = { y: 0, nx: 0, ny: 1, nz: 0 };
const pair = () => [new Vector3(), new Vector3()], turns = () => [new Quaternion(), new Quaternion()];

const heading = (Q: Quaternion) => { v.set(0, 0, -1).applyQuaternion(Q); return Math.atan2(-v.x, -v.z); };
function bendBy(r: Rig, b: number, parent: number, lean: number, turn: number, tilt: number) {
  q.setFromEuler(e.set(-lean, turn, -tilt, 'YXZ'));
  if (parent < 0) r.local[b].premultiply(q);
  else r.local[b].copy(q2.copy(r.world[parent]).invert().multiply(q.multiply(r.world[b])));
  r.fk1(b);
}

interface Home { off: Vector3[]; q: Quaternion[]; deep: number; x: number[]; z: number[]; y: number[]; yaw: number[]; ax: number; az: number; lead: number }
const homes = new WeakMap<Take, Home>();
function homeOf(k: Take, joints: ArrayLike<number>): Home {
  let h = homes.get(k);
  if (h) return h;
  const r = new Rig(joints); k.pose(r, 0);
  const t = [r.at[toe(0)], r.at[toe(1)]], dx = t[0].x - t[1].x, dz = t[0].z - t[1].z, l = Math.hypot(dx, dz) || 1, lead = dz <= 0 ? 0 : 1, sg = lead ? -1 : 1;
  h = { off: [0, 1].map((s) => r.at[foot(s)].clone().sub(t[s])), q: [r.world[foot(0)].clone(), r.world[foot(1)].clone()], deep: ease(0.05, 0.09, -r.root.y), x: [t[0].x, t[1].x], z: [t[0].z, t[1].z], y: [t[0].y, t[1].y], yaw: [heading(r.world[foot(0)]), heading(r.world[foot(1)])], ax: (sg * dx) / l, az: (sg * dz) / l, lead };
  homes.set(k, h);
  return h;
}

const slips = (m: BrawlMove | null) => !!m && m.impact !== undefined && m.clip.startsWith('dodge_');
const borrowed = (m: BrawlMove | null) => slips(m) || m?.take === 'guard_break';

const bodies = new WeakMap<object, Stance>();
let born = 0;

class Stance {
  o = new Spot(); g = new Gait(this.o); rh: Rhythm;
  home: Home | null = null;
  live = false; dt = 0; t = 0; still = 0; move: BrawlMove | null = null; was: BrawlMove | null = null; up = false; B = 0;
  k = 0; block = 0; moving = 0; hurry = 0; carry = 0;
  taped = false;
  stride = new Stride(); pins = new Pins(); bound = new Strides(this.o);
  held: '' | 'stride' | 'shift' = ''; vx = 0; vz = 0;
  rawA = pair(); rawB = pair(); rawQ = turns();
  sink = new Spring(); leanX = new Spring(); leanZ = new Spring();
  folX = 0; folZ = 0; lagX = 0; lagZ = 0; lagY = 0; drop = 0;
  off = pair(); offYaw = [0, 0];
  ank = pair(); ball = pair(); fq = turns(); hq = turns(); hand = pair();
  lastQ = Array.from({ length: 16 }, () => new Quaternion()); lastRoot = new Vector3();
  fromQ = Array.from({ length: 16 }, () => new Quaternion()); fromRoot = new Vector3();
  ease = 1; easeFor = 0.2; whole = false; hipsOnly = false;

  constructor(seed: number) { this.rh = new Rhythm(seed); this.g.quick = this.rh.s.quick; this.g.lift = this.rh.s.lift; }

  sway(r: Rig, f: Frame) {
    const m = (this.move = f.move), up = f.stance !== 'none';
    this.vx = f.vx; this.vz = f.vz;
    for (let s = 0; s < 2; s++) { this.rawA[s].copy(r.at[foot(s)]); this.rawB[s].copy(r.at[toe(s)]); this.rawQ[s].copy(r.world[foot(s)]); }
    this.still = m && m === this.was && f.t > 0 && f.t === this.t ? this.still + f.dt : 0;
    const dt = (this.dt = this.still > 0 && this.still < 0.15 ? 0 : f.dt);
    this.t = f.t;
    const fresh = !this.live;
    if (up && !this.up && !m) this.sink.v -= 0.55;
    this.up = up;
    let want = m ? 0 : 1;
    if (m && !m.upper && !m.reel && !m.hold) {
      const I = m.impact ?? m.seconds * 0.3, D = m.seconds;
      const gone = Math.max(0.03, Math.min(0.16, I * 0.7)), back = mix(I, D, 0.35);
      want = f.t < I ? 1 - ease(0, gone, f.t) : ease(back, D, f.t);
      if (m.weight !== undefined && m.weight < 1) want = Math.max(want, 1 - m.weight);
    }
    if (m && (m.clip === 'guard' || m.clip === 'block')) want = 1;
    if (m?.upper || m?.reel) want = 0;
    this.k = fresh ? (m ? 0 : 1) : this.k + (want - this.k) * damp(m && want < this.k ? 40 : 14, dt);
    if (m && this.k < 0.01 && want === 0) this.k = 0;
    this.block += ((f.stance === 'block' ? 1 : 0) - this.block) * damp(12, dt);
    const sp = Math.hypot(f.vx, f.vz);
    this.moving += (ease(0.2, 1.6, sp) - this.moving) * damp(8, dt);
    const weary = clamp(f.weary);
    this.rh.step(dt, weary, this.moving);
    if (this.g.landed) this.sink.v -= 0.06 + 0.06 * this.moving;
    const sink = clamp(this.sink.step(dt, 12, 0.75), -0.05, 0.03);
    const lx = this.leanX.step(dt, 9, 0.8, clamp(f.vx, -3, 3)), lz = this.leanZ.step(dt, 9, 0.8, clamp(f.vz, -3, 3));
    const k = this.k * (this.taped ? 1 - this.moving * 0.8 : 1);
    if (k < 0.002) return;

    const S = this.rh.s, R = this.rh, H = this.home;
    const free = (1 - 0.75 * this.block) * (1 - 0.6 * weary), axx = H?.ax ?? -0.5, azz = H?.az ?? -0.85, lead = H?.lead ?? 0;
    const rock = (R.rock + R.flick * 0.5) * S.rock * free, sw = R.sway * S.sway * free;
    let fx = 0, fz = 0;
    if (this.live && !this.taped) { fx = ((this.g.f[0].lx - this.g.f[0].hx) + (this.g.f[1].lx - this.g.f[1].hx)) * 0.12; fz = ((this.g.f[0].lz - this.g.f[0].hz) + (this.g.f[1].lz - this.g.f[1].hz)) * 0.12; }
    this.folX += (clamp(fx, -0.03, 0.03) - this.folX) * damp(5, dt); this.folZ += (clamp(fz, -0.03, 0.03) - this.folZ) * damp(5, dt);
    const ox = (axx * rock + sw + this.folX) * k, oz = (azz * rock + this.folZ) * k;
    const oy = (sink - (S.crouch * (1 - this.block * 0.5) + 0.045 * this.moving) * (1 - 0.6 * (H?.deep ?? 0)) - R.dip * S.bounce * free * (1 - 0.5 * this.moving)) * k;
    for (let s = 0; s < 2; s++) { this.hand[s].copy(r.at[hand(s)]); this.hq[s].copy(r.world[hand(s)]); }
    this.keepHead.copy(r.world[HEAD]);

    r.root.x += ox; r.root.y += oy; r.root.z += oz;
    const lean = (S.lean * (1 - this.block) + R.rock * 0.025 * free - lz * 0.03 + R.flick * 0.03 * free) * k;
    const tilt = (R.sway * 0.05 * free + lx * 0.025) * k;
    const turn = (S.turn * (1 - this.block) + (R.sway * 0.1 - R.rock * 0.06 + R.flick * 0.1) * free) * k;
    bendBy(r, HIPS, -1, lean * 0.2, turn * 0.3, -tilt * 0.3);
    r.fk1(SPINE); bendBy(r, SPINE, HIPS, lean * 0.4, turn * 0.35, tilt * 0.65);
    r.fk1(CHEST); bendBy(r, CHEST, SPINE, lean * 0.4, turn * 0.35, tilt * 0.65);
    r.fk1(NECK); r.fk1(HEAD);
    q.copy(r.world[HEAD]).slerp(this.keepHead, 0.6);
    this.keepHead.copy(q);
    r.setWorld(NECK, q.copy(r.world[NECK]).slerp(this.keepHead, 0.25)); r.fk1(HEAD);
    r.setWorld(HEAD, this.keepHead); r.fk1(5);
    for (let i = 6; i < 24; i++) r.fk1(i);

    const d = damp(11, dt);
    this.lagX += (ox - this.lagX) * d; this.lagY += (oy - this.lagY) * d; this.lagZ += (oz - this.lagZ) * d;
    for (let s = 0; s < 2; s++) {
      const t = this.hand[s], front = s === lead ? 1 : 0, ph = R.t * (2.2 + s * 0.7) + s * 2, loose = S.loose * free * k, st = (1 - this.block) * k;
      t.lerp(r.at[hand(s)], 0.55);
      t.x += (this.lagX - ox) * 0.6 + sx(s) * S.open * st + Math.sin(ph) * loose;
      t.y += (this.lagY - oy) * 0.8 + S.hands * st * (1 - weary) + Math.cos(ph * 1.3) * loose;
      t.z += (this.lagZ - oz) * 0.6 - front * (S.reach * st + R.flick * 0.05 * free * k) + Math.sin(ph * 0.8) * loose;
      r.reach(upper(s), t, -0.02);
      r.turnTo(hand(s), this.hq[s].slerp(r.world[hand(s)], 0.5));
    }
  }
  keepHead = new Quaternion();

  settle(r: Rig, m: BrawlMove | null, own: boolean) {
    if (this.live && m !== this.was) {
      const react = !!m && /^(hit|stagger|block)/.test(m.clip);
      if (!m || own) {
        for (let i = 0; i < 16; i++) this.fromQ[i].copy(this.lastQ[i]);
        this.fromRoot.copy(this.lastRoot);
        this.ease = 0; this.whole = !m; this.hipsOnly = react || !!this.was;
        this.easeFor = !m ? 0.24 : react ? 0.1 : Math.max(0.04, Math.min(0.14, (m.impact ?? 0.2) * 0.6));
      } else this.ease = 1;
    }
    if (this.ease < 1) {
      this.ease = Math.min(1, this.ease + this.dt / this.easeFor);
      const a = 1 - ease(0, 1, this.ease);
      if (a > 0) {
        r.root.lerp(this.fromRoot, a);
        for (let i = 0; i < (this.whole ? 16 : this.hipsOnly ? 1 : 3); i++) r.local[i].slerp(this.fromQ[i], a);
        r.fk();
      }
    }
  }

  rose: Rig | null = null;
  seenRoot = new Vector3(); seenQ = new Quaternion(); cutRoot = new Vector3(); cutQ = new Quaternion();
  watch(cut: Rig | null, shown: Rig) {
    this.rose = null;
    if (cut && (!cut.root.equals(this.cutRoot) || !cut.local[thigh(0)].equals(this.cutQ))) {
      this.cutRoot.copy(cut.root); this.cutQ.copy(cut.local[thigh(0)]);
      if (!cut.root.equals(this.seenRoot) || !cut.local[thigh(0)].equals(this.seenQ)) { this.live = false; this.was = null; this.k = this.move ? 0 : 1; this.rose = cut.fk(); }
    }
    this.seenRoot.copy(shown.root); this.seenQ.copy(shown.local[thigh(0)]);
  }

  plant(r: Rig, under: Rig, x: number, y: number, z: number, yaw: number, S: number, B: number, ground: Ground | null, own: boolean) {
    const o = this.o, g = this.g, m = this.move, dt = this.dt, H = this.home!;
    const dx = x - o.x, dz = z - o.z, dyaw = wrap(yaw - o.yaw);
    const fresh = !this.live || Math.hypot(dx, dz) > 2.5 || (B < 0.5 && this.B > B + 0.3);
    o.set(x, y, z, yaw, S);
    for (let s = 0; s < 2; s++) { this.ank[s].copy(r.at[foot(s)]); this.ball[s].copy(r.at[toe(s)]); this.fq[s].copy(r.world[foot(s)]); }

    if (fresh) {
      g.clear(); this.ease = 1; this.drop = 0; this.carry = own ? 0 : 1;
      for (let s = 0; s < 2; s++) {
        const src = B < 0.6 ? under : this.rose ?? r, t = src.at[toe(s)];
        const far = Math.hypot(t.x - H.x[s], t.z - H.z[s]) > 0.6;
        if (far || !own) g.set(s, this.ball[s].x, this.ball[s].z);
        else g.set(s, t.x, t.z, clamp(wrap(heading(src.world[foot(s)]) - H.yaw[s]), -0.6, 0.6), clamp(t.y - H.y[s], 0, 0.15));
        g.f[s].g = 0;
      }
      this.live = true;
      this.bound.on = null; this.holding = '';
      if (slips(m) && own) g.shove(m!.impact! + 0.06);
    } else {
      if (m !== this.was) {
        this.bound.on = null;
        const rec = own && this.carry === 0 ? evasiveOf(m) ?? lungeStep(m) : undefined;
        if (rec) { g.halt(); g.vx = g.vz = g.speed = g.dash = 0; this.bound.begin(rec, g.f); }
        else if (slips(m) && own) g.shove(m!.impact! + 0.06); else g.halt();
      }
      g.feel(dx, dz, dyaw, dt, !!m && m.take !== 'guard_break');
      this.settle(r, m, own);
      if (this.ease < 1) for (let s = 0; s < 2; s++) { this.ank[s].copy(r.at[foot(s)]); this.ball[s].copy(r.at[toe(s)]); this.fq[s].copy(r.world[foot(s)]); }
    }
    for (let i = 0; i < 16; i++) this.lastQ[i].copy(r.local[i]);
    this.lastRoot.copy(r.root);
    this.was = m; this.B = B;

    const held = own ? '' : this.held, began = held !== this.holding;
    const was = this.holding;
    if (held) this.recorded(r, held, began, Math.hypot(dx, dz) / S, fresh);
    else if (this.lower > 0.0005) { this.lower *= fresh ? 0 : 1 - damp(10, dt); r.root.y -= this.lower; r.fk(); }
    this.holding = held;
    if (was && !held && own) for (let s = 0; s < 2; s++) { this.base[s] = this.ball[s].y = H.y[s]; this.ank[s].y = H.y[s] + H.off[s].y; this.off[s].set(o.lx(this.keptX[s], this.keptZ[s]) - this.ball[s].x, this.keptUp[s], o.lz(this.keptX[s], this.keptZ[s]) - this.ball[s].z); }

    if (!own && this.carry === 0) for (let s = 0; s < 2; s++) { this.off[s].set(g.f[s].lx - this.ball[s].x, g.f[s].up, g.f[s].lz - this.ball[s].z); this.offYaw[s] = g.f[s].twist; }
    if (own && this.carry > 0) {
      for (let s = 0; s < 2; s++) g.set(s, this.ball[s].x + this.off[s].x, this.ball[s].z + this.off[s].z, clamp(wrap(heading(this.fq[s]) - H.yaw[s]) + this.offYaw[s], -0.6, 0.6), this.off[s].y);
      const rec = evasiveOf(m);
      if (rec && this.t < 0.05) { g.halt(); this.bound.begin(rec, g.f); }
    }
    if (held && began) for (let s = 0; s < 2; s++) {
      const b = this.ball[s], f = this.off[s];
      if (was) f.set(o.lx(this.keptX[s], this.keptZ[s]) - b.x, 0, o.lz(this.keptX[s], this.keptZ[s]) - b.z);
      this.pins.begin(o, s, b.x + f.x, b.z + f.z, b.x, b.z); f.set(0, 0, 0);
    }
    this.carry = own ? 0 : 1;

    const st = this.rh.s, leaving = !this.up && !m, slip = borrowed(m);
    this.plain = fresh ? (slip ? 1 : 0) : this.plain + ((slip ? 1 : 0) - this.plain) * damp(slip ? 30 : 12, dt);
    this.hurry += ((m ? 1 : 0) - this.hurry) * damp(m ? 30 : 6, dt);
    if (own) {
      for (let s = 0; s < 2; s++) {
        const f = g.f[s], sg = s === H.lead ? 1 : -1;
        let hx = H.x[s] + sx(s) * st.wide + H.ax * st.long * sg, hz = H.z[s] + H.az * st.long * sg;
        if (m && !slip) { hx += clamp(this.ball[s].x - H.x[s], -0.25, 0.25) * 0.7; hz += clamp(this.ball[s].z - H.z[s], -0.25, 0.25) * 0.7; }
        f.hyaw = 0;
        if (leaving) { hx = under.at[toe(s)].x; hz = under.at[toe(s)].z; f.hyaw = clamp(wrap(heading(under.world[foot(s)]) - H.yaw[s]), -0.6, 0.6); }
        const d = fresh || leaving ? 1 : damp(30, dt); f.hx += (hx - f.hx) * d; f.hz += (hz - f.hz) * d;
      }
      g.loose = leaving;
      if (this.bound.on) this.leap(r, dx, dz);
      else g.step(dt, leaving ? 1.6 : this.hurry, leaving ? 0.04 : 0.1);
    } else if (held) {
      g.landed = 0;
      for (let s = 0; s < 2; s++) {
        const b = this.ball[s];
        this.pins.hold(o, s, b.x, b.z, b.y - H.y[s], dt, this.off[s]);
        this.keptX[s] = o.wx(b.x + this.off[s].x, b.z + this.off[s].z); this.keptZ[s] = o.wz(b.x + this.off[s].x, b.z + this.off[s].z); this.keptUp[s] = Math.max(0, b.y - H.y[s]);
        this.offYaw[s] *= fresh ? 0 : 1 - damp(12, dt);
      }
    } else {
      const d = 1 - damp(12, dt);
      for (let s = 0; s < 2; s++) { this.off[s].multiplyScalar(fresh ? 0 : d); this.offYaw[s] *= fresh ? 0 : d; }
      g.landed = 0;
    }

    let low = 0;
    for (let s = 0; s < 2; s++) {
      const f = g.f[s], b = this.ball[s], a = this.ank[s], Q = this.fq[s];
      let bx: number, bz: number, tw: number, up: number, roll = 0;
      if (own && this.plain > 0.001) { Q.slerp(H.q[s], this.plain); w.subVectors(a, b).lerp(H.off[s], this.plain); b.y = mix(b.y, H.y[s], this.plain); a.addVectors(b, w); }
      const clipYaw = wrap(heading(Q) - H.yaw[s]);
      if (own) {
        bx = f.lx; bz = f.lz; up = f.up;
        tw = f.twist - clipYaw * (1 - this.hurry);
        if (f.air) roll = Math.sin(Math.PI * f.u) * 0.2;
        else {
          const loaded = (s === H.lead ? 1 : -1) * this.rh.rock;
          roll = Math.max(0, -loaded) * 0.16 * this.k * (1 - this.block) + ease(0.08, 0.3, Math.hypot(f.lx - f.hx, f.lz - f.hz)) * 0.2;
        }
        roll = this.heel[s] += (roll - this.heel[s]) * (fresh ? 1 : damp(18, dt));
      } else { bx = b.x + this.off[s].x; bz = b.z + this.off[s].z; up = this.off[s].y; tw = this.offYaw[s]; }
      let gy = 0;
      if (ground) { gy = ground(o.wx(bx, bz), y, o.wz(bx, bz), c) ? (c.y - y) / S : 0; if (Math.abs(gy) >= 0.35) gy = 0; }
      f.g = fresh ? gy : f.g + (gy - f.g) * damp(f.air ? 14 : 25, dt);
      low = Math.min(low, f.g);
      w.subVectors(a, b);
      q.setFromAxisAngle(UP, tw);
      if (roll > 0.001) { const hd = heading(Q); ax.set(Math.cos(hd), 0, -Math.sin(hd)); q.multiply(q2.setFromAxisAngle(ax, -roll)); }
      w.applyQuaternion(q); Q.premultiply(q);
      const by = own && !m ? H.y[s] : b.y;
      this.base[s] = fresh || held ? by : this.base[s] + (by - this.base[s]) * damp(m ? 40 : 15, dt);
      a.set(bx + w.x, Math.max(this.base[s], own ? H.y[s] - 0.01 : -1) + w.y + up + f.g, bz + w.z);
      this.tw[s] = tw; this.roll[s] = roll;
    }

    r.root.y += low; r.fk1(HIPS);
    let need = 0;
    for (let s = 0; s < 2; s++) {
      r.fk1(thigh(s));
      const h = r.at[thigh(s)], a = this.ank[s], L = (r.len(thigh(s), shin(s)) + r.len(shin(s), foot(s))) * 0.965;
      const flat = Math.min(L * 0.95, Math.hypot(a.x - h.x, a.z - h.z));
      need = Math.max(need, h.y - a.y - Math.sqrt(L * L - flat * flat));
      const f = g.f[s];
      if (own && f.air) {
        const left = (1 - f.u) * f.dur * S, px = o.lx(f.tx - g.vx * left, f.tz - g.vz * left) + (a.x - f.lx), pz = o.lz(f.tx - g.vx * left, f.tz - g.vz * left) + (a.z - f.lz);
        const fl = Math.min(L * 0.95, Math.hypot(px - h.x, pz - h.z));
        need = Math.max(need, (h.y - a.y + f.up - Math.sqrt(L * L - fl * fl)) * ease(0, 0.7, f.u));
      }
    }
    need = own ? Math.min(need, mix(mix(0.09, 0.06, this.hurry), 0.1, this.plain)) : held ? Math.min(need, 0.06) : 0;
    this.drop = fresh ? need : this.drop + (need - this.drop) * damp(need > this.drop ? 10 + 15 * this.plain : 5, dt);
    r.root.y -= this.drop;
    r.fk();
    const part = own && B < 1;
    if (part) {
      const hold = this.up || m ? 1 : ease(0.02, 0.4, B) * (1 - ease(1.5, 3, g.speed));
      this.hold = fresh ? hold : this.hold + clamp(hold - this.hold, -dt * 8, dt * 8);
      under.root.lerp(r.root, B); under.local[HIPS].slerp(r.local[HIPS], B); under.fk1(HIPS);
      for (let s = 0; s < 2; s++) {
        for (let i = thigh(s); i <= toe(s); i++) { under.local[i].slerp(r.local[i], B); under.fk1(i); }
        this.ank[s].lerp(under.at[foot(s)], 1 - this.hold); this.fq[s].slerp(under.world[foot(s)], 1 - this.hold);
      }
      let dip = 0;
      for (let s = 0; s < 2; s++) {
        const h = under.at[thigh(s)], a = this.ank[s], L = (under.len(thigh(s), shin(s)) + under.len(shin(s), foot(s))) * 0.995, fl = Math.min(L * 0.95, Math.hypot(a.x - h.x, a.z - h.z));
        dip = Math.max(dip, h.y - a.y - Math.sqrt(L * L - fl * fl));
      }
      dip = Math.min(dip, 0.06) * this.hold * ease(0, 0.3, B);
      under.root.y -= dip; r.root.copy(under.root); r.local[HIPS].copy(under.local[HIPS]); r.fk(); under.fk1(HIPS);
    } else this.hold = 1;
    const L0 = part ? under : r;
    for (let s = 0; s < 2; s++) {
      const h = L0.at[thigh(s)], a = this.ank[s], L = (L0.len(thigh(s), shin(s)) + L0.len(shin(s), foot(s))) * 0.99;
      const dy = h.y - a.y, flat = Math.hypot(a.x - h.x, a.z - h.z), most = Math.sqrt(Math.max(0.04, L * L - dy * dy));
      let over = flat;
      if (own && flat > most * 0.97) {
        const f = g.f[s], Q = this.fq[s], hd = heading(Q), lift = ease(most * 0.97, most * 1.12, flat) * 0.4;
        w.set(a.x - f.lx, a.y - (this.base[s] + f.up + f.g), a.z - f.lz);
        a.sub(w);
        q.setFromAxisAngle(ax.set(Math.cos(hd), 0, -Math.sin(hd)), -lift);
        a.add(w.applyQuaternion(q)); Q.premultiply(q); this.roll[s] += lift;
        over = Math.hypot(a.x - h.x, a.z - h.z);
      }
      const lim = Math.sqrt(Math.max(0.04, L * L - (h.y - a.y) ** 2));
      if (own && !part && over > lim) {
        const kx = ((a.x - h.x) / over) * (lim - over), kz = ((a.z - h.z) / over) * (lim - over), f = g.f[s];
        a.x += kx; a.z += kz; g.drag(f, f.lx + kx, f.lz + kz);
      }
      if (Math.abs(this.tw[s]) > 0.01) { L0.local[thigh(s)].premultiply(q.setFromAxisAngle(ax.copy(UP).applyQuaternion(q2.copy(L0.world[HIPS]).invert()), this.tw[s] * 0.6)); }
      L0.fk1(thigh(s)); L0.fk1(shin(s)); L0.fk1(foot(s));
      L0.reach(thigh(s), a, 0.05);
      if (this.roll[s] > 0.001) L0.local[toe(s)].multiply(q.setFromAxisAngle(ax.set(1, 0, 0), this.roll[s] * (g.f[s].air ? 0.3 : 1)));
      L0.turnTo(foot(s), this.fq[s]);
      if (part) for (let i = thigh(s); i <= toe(s); i++) { r.local[i].copy(under.local[i]); r.fk1(i); }
    }
  }
  holding: '' | 'stride' | 'shift' = '';
  lib: Library | null = null; loop: Take | undefined;

  private recorded(r: Rig, held: 'stride' | 'shift', began: boolean, moved: number, fresh: boolean) {
    const H = this.home!;
    if (held === 'shift') {
      for (let s = 0; s < 2; s++) { this.ank[s].copy(this.rawA[s]); this.ball[s].copy(this.rawB[s]); this.fq[s].copy(this.rawQ[s]); }
      return;
    }
    const T = this.stride;
    T.run(this.lib!, this.loop!, this.vx, this.vz, fresh ? 0 : moved, this.dt, began);
    for (let s = 0; s < 2; s++) {
      this.ball[s].set(T.x[s], H.y[s] + T.up[s], T.z[s]);
      this.ank[s].addVectors(this.ball[s], H.off[s]); this.fq[s].copy(H.q[s]);
    }
    this.lower += (clamp(r.root.y - T.root, 0, 0.05) - this.lower) * damp(6, this.dt);
    r.root.y -= this.lower; r.fk();
  }
  halted = 0; lower = 0; keptX = [0, 0]; keptZ = [0, 0]; keptUp = [0, 0];

  private leap(r: Rig, dx: number, dz: number) {
    const B = this.bound, g = this.g, o = this.o;
    B.run(this.t, dx, dz);
    g.landed = 0;
    let far = 0;
    for (let s = 0; s < 2; s++) {
      const f = g.f[s];
      f.x = B.x[s]; f.z = B.z[s]; f.up = B.up[s]; f.u = -1; f.down = 0.2;
      f.lx = o.lx(f.x, f.z); f.lz = o.lz(f.x, f.z); f.twist = clamp(wrap(f.yaw - o.yaw), -0.6, 0.6);
      far = Math.max(far, Math.hypot(f.lx - f.hx, f.lz - f.hz));
    }
    if (this.t > B.on!.glide.over + 0.05 && far > 0.3) { this.bound.on = null; return; }
    const ox = (B.hx * o.cs - B.hz * o.sn) / o.S, oz = (B.hx * o.sn + B.hz * o.cs) / o.S;
    r.root.x += ox; r.root.z += oz;
    this.lastRoot.x += ox; this.lastRoot.z += oz;
    r.fk();
  }
  plain = 0; heel = [0, 0]; hold = 1; base = [0, 0]; tw = [0, 0]; roll = [0, 0];
}

function of(who: object, clock = 0) {
  let s = bodies.get(who);
  if (!s) bodies.set(who, (s = new Stance(born++ + (clock % 1) * 0.5)));
  return s;
}

export function carryAs(who: object, s: Partial<Rhythm['s']>) { const o = of(who); Object.assign(o.rh.s, s); o.g.quick = o.rh.s.quick; o.g.lift = o.rh.s.lift; }

export const stanceLayer: Layer = (r, f) => { of(f.who, f.clock).sway(r, f); };

export function tapedStep(lib: Library, vx: number, vz: number) {
  return Math.abs(vx) > Math.abs(vz) ? lib.get(vx < 0 ? 'step_left' : 'step_right') : lib.get(vz < 0 ? 'step_forward' : 'step_back');
}

export function stanceFeet(who: object, lib: Library, r: Rig, under: Rig, x: number, y: number, z: number, yaw: number, S: number, B: number, vx: number, vz: number, ground: Ground | null, free: boolean, stance: boolean, cut: Rig | null, shown: Rig) {
  const s = of(who), m = s.move;
  s.watch(cut, shown);
  if (B <= 0 || m?.upper || m?.reel || (!s.live && !stance)) { s.live = false; s.up = false; s.was = null; return false; }
  const G = lib.get('guard')!;
  s.home = homeOf(G, lib.joints);
  const sp = Math.hypot(vx, vz);
  const loop = m ? undefined : tapedStep(lib, vx, vz);
  const paced = Stride.has(lib, loop);
  if (paced && s.dt > 0) s.halted = s.live && Math.hypot(x - s.o.x, z - s.o.z) < 0.15 * S * s.dt ? s.halted + s.dt : 0;
  const going = !paced || s.halted < 0.05;
  if (!m) s.taped = sp > (s.taped ? 0.2 : 0.3) && !!loop && going;
  s.lib = lib; s.loop = loop;
  s.held = m ? '' : free ? 'shift' : s.taped && paced ? 'stride' : '';
  if (free && m && !m.hold && borrowed(m)) free = false;
  s.plant(r, under, x, y, z, yaw, S, B, ground, !free && !(s.taped && !m));
  return true;
}
