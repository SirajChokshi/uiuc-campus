import { piece } from '../../play-real/sweep/pastimes.ts';
import * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import type { V3 } from '../../../../core/physics.ts';
import { Trigger } from '../../keys-games/trigger.ts';
import type { Session } from '../../packs.ts';
import type { SoundHandle } from '../../../audio/api.ts';
import { Crew } from './cast.ts';
import { hostAt, HOSTS } from './hosts.ts';
import { placeKick, swing } from './clips.ts';
import { cone, flagPole, football, goalposts, ORANGE, pennant, Scoreboard, tee, yardLines, type Halo } from './props.ts';
import { ball, clamp, crossing, GOAL, KICK_BAND, KICK_POINTS, kick, kickFill, kickPower, needPower, overkick, steadyPower, stepKick, type Ball, type Verdict } from './rules.ts';
import { Stage } from './stage.ts';
import { kickAdvice } from '../../play-fix/pastimes/fixes.ts';
import { toLocal, toWorld, YARD, type Field } from './venues.ts';

const DOTS = 26, KICK_BACK = 0.36, KICK_SIDE = 0.12;
const WORDS: Record<Verdict, string> = { good: 'It’s good!', left: 'Wide left', right: 'Wide right', short: 'Short' };

export function kicksCrew(v: Field): Crew {
  const e = Math.min(v.width, 12);
  return new Crew(v.frame, toWorld(v.frame, 0, 25), [{ x: -e + 1.5, z: 22, look: { seed: 7741, outfit: 'staff', shirt: '#13294b' }, who: hostAt(HOSTS.kicks, v.place) },
    { x: e - 1, z: 19, look: { seed: 8123, outfit: 'casual' } }, { x: e - 0.6, z: 20.6, look: { seed: 9100, outfit: 'casual' }, optional: true }], { x: 9, z0: -2, z1: Math.max(...v.kicks.map((k) => toLocal(v.frame, k)[1])) + 5 });
}

export class Kicks extends Stage {
  override trigger = new Trigger(this.s.ctx);
  venue: Field;
  i = 0;
  state: 'move' | 'aim' | 'charge' | 'runup' | 'fly' | 'after' = 'move';
  aim = 0; charge = 0; power = 0; wind = 0; clock = GOAL.clock; need = 0.5; wait = 0;
  b: Ball;
  private m: THREE.Mesh; private tee: THREE.Mesh; private dots: THREE.InstancedMesh; private target: THREE.Mesh;
  private ribbons: THREE.Mesh[]; private flag: THREE.Mesh; private board: Scoreboard; private mark: Halo;
  private breeze?: SoundHandle; private gust = 0; private grown = 1; private aimK = 0; private cued = 0; private blow = 0; private aimDot: THREE.MeshBasicNodeMaterial; private v3 = new THREE.Vector3();
  private spots: [number, number][]; private spin = 0; private aimHeld = 0; private look = new THREE.Vector3(); private trial = ball(0, 0, 0, 0.14);
  private mat = new THREE.Matrix4(); private from = new THREE.Vector2(); private stance = new THREE.Vector2(); private dir = new THREE.Vector2(); private rung = false; private flew = false;
  private weather: number;
  private zoom = 0;
  private kickClip: ReturnType<typeof placeKick>; private swung = false;
  private get runup() { return this.kickClip ? 0.44 : 0.36; }
  private get plant() { return this.kickClip ? Math.max(0.24, this.runup - this.kickClip.hit * 0.55) : this.runup; }

  constructor(s: Session, venue: Field, crew: Crew) {
    super(s, venue.frame, venue.base, GOAL, KICK_POINTS.length, { at: toWorld(venue.frame, 0, 25), r: 60 }, crew);
    this.venue = venue; this.accel = 70; this.kickClip = placeKick(s.ctx.services.characters);
    this.spots = venue.kicks.map((p) => this.local(p));
    const P = this.props;
    const rig = P.group(this.field);
    this.ribbons = goalposts(P, rig);
    this.solid(0, -1.8, 0.85, 2, 0.85);
    if (venue.own) yardLines(P, this.field, this.floor, venue.width);
    this.b = ball(0, 0, 0, 0.14, 0.5, 2.5);
    this.m = football(P); this.field.add(this.m);
    this.tee = tee(P); this.field.add(this.tee);
    this.mark = P.halo(1.1, ORANGE, 0.1, this.field);
    const dotMat = (this.aimDot = P.glow(0xffffff, 0.85));
    this.dots = P.keep(new THREE.InstancedMesh(P.shape('aimdot', () => new THREE.SphereGeometry(1, 8, 6)), dotMat, DOTS));
    this.dots.frustumCulled = false; this.field.add(this.dots);
    this.target = P.mesh(new THREE.RingGeometry(0.45, 0.62, 32), P.glow(0x6dffae, 0.95), this.field, false);
    const parts = P.parts(), edge = Math.min(venue.width, 12);
    const fx = edge, fz = 14;
    this.spots.forEach(([x, z]) => piece(P, parts, x + 1.6, this.floor(x + 1.6, z), z, 'cone', 'cone', (b, x, y, z) => cone(b, x, y, z), 'cone'));
    for (let z = 0; z <= 12; z += 12) for (const sx of [-1, 1]) if (venue.own || z === 0) { const x = sx * 4.5; piece(P, parts, x, this.floor(x, z), z, 'cone', 'pylon', (b, x, y, z) => b.box(0xff5a10, x, y + 0.22, z, 0.11, 0.45, 0.11), 'pylon'); }
    piece(P, parts, -edge, this.floor(-edge, 20), 20, 'crate', 'cooler', (b, x, y, z) => b.slab(0x1f4e8c, x, y + 0.3, z, 0.9, 0.6, 0.55, 0.06).slab(0xeeeeee, x, y + 0.64, z, 0.94, 0.1, 0.59, 0.03), 'cooler');
    piece(P, parts, -edge - 0.2, this.floor(-edge, 18.6), 18.6, 'crate', 'kit bag', (b, x, y, z) => b.slab(0x20242b, x, y + 0.22, z, 0.6, 0.44, 1.1, 0.18), 'kitbag');
    if (!parts.empty) P.mesh(parts, P.paint, this.field);
    const pole = P.group(this.field), mast = P.parts();
    pole.position.set(fx, this.floor(fx, fz), fz); flagPole(mast, 0, 0, 0, 3.4); P.mesh(mast, P.paint, pole);
    this.flag = pennant(P); pole.add(this.flag); this.flag.position.set(0, 3.1, 0);
    this.board = new Scoreboard(P, this.field, 'Field goals', 1.8);
    const [bx, bz] = this.spot(-9.5, -3);
    this.board.g.position.set(bx, this.floor(bx, bz), bz); this.board.g.rotation.y = 0.3;
    this.lamp(0, 9, 10, 40, 12); this.lamp(0, 9, 30, 40, 10);
    this.weather = /storm/.test(String(s.ctx.services.env?.weather)) ? 1.3 : 1;
    this.place();
  }
  get goal(): XZ | null { return this.state === 'move' && this.phase !== 'over' ? this.venue.kicks[this.i] : null; }
  get yards() { const [x, z] = this.spots[Math.min(this.i, this.spots.length - 1)]; return Math.round(Math.hypot(x, z) / YARD); }

  private place() {
    const [x, z] = this.spots[this.i], y = this.floor(x, z);
    Object.assign(this.b, ball(x, y + 0.24, z, 0.14, 0.5, 2.5));
    const d = Math.hypot(x, z);
    this.need = needPower(d, -y);
    const mag = this.i === 0 ? 0.2 : (0.9 + this.i * 0.35 + this.rng() * 0.5) * this.weather;
    this.wind = mag * (this.rng() < 0.5 ? -1 : 1);
    if (this.i > 0) this.grown = 0;
    this.aim = 0; this.charge = 0; this.power = 0; this.clock = GOAL.clock; this.rung = false; this.flew = false; this.swung = false;
    this.tee.position.set(x, y, z); this.mark.g.position.set(x, y + 0.08, z);
    this.showBoard();
  }
  private showBoard() { this.board.show(String(this.score), `${Math.min(this.i + 1, 5)} OF 5`, `BEST ${Math.max(this.ui.record, this.score)}`); }
  private windText() { const mph = Math.round(Math.abs(this.wind) * 7), many = '›'.repeat(clamp(Math.ceil(mph / 6), 1, 3)); return mph < 3 ? 'No wind' : this.wind > 0 ? `Wind ${mph} mph ${many}` : `${'‹'.repeat(many.length)} Wind ${mph} mph`; }

  ideal() {
    const [x, z] = this.spots[this.i], t = ball(x, this.floor(x, z) + 0.2, z);
    kick(t, 0, this.need + KICK_BAND / 2);
    const c = crossing(t, this.wind)!;
    return -c.x / Math.hypot(x, z);
  }

  play(dt: number) {
    if (this.flew) {
      const gy = this.floor(this.b.x, this.b.z), v = stepKick(this.b, dt, this.wind, () => gy, this.state === 'fly', (w, sp) => {
        if (w === 'post') { if (!this.rung) { this.rumble(0.5, 180); this.punch(0.5); } this.rung = true; this.sound('impact_metal', this.world(this.b.x, GOAL.bar, 0), 2.5, 0.8); }
        if (w === 'floor' && sp > 3) this.s.ctx.services.fx?.burst('leaves', this.world(this.b.x, this.b.y, this.b.z), { count: 6, scale: 0.5, color: '#5b8a3a' });
      });
      if (v && this.phase === 'play') this.decide(v);
      this.spin += dt * 13;
    }
    if (this.phase !== 'play') return;
    const inp = this.s.ctx.input;
    this.ui.setClock(this.state === 'aim' || this.state === 'charge' ? `0:${String(Math.ceil(Math.max(0, this.clock))).padStart(2, '0')}` : `${this.i + 1}/5`, this.clock < 5 && (this.state === 'aim' || this.state === 'charge'));
    switch (this.state) {
      case 'move': {
        this.ui.setInfo(`Kick ${this.i + 1} · ${this.yards} yards · worth ${KICK_POINTS[this.i]}`);
        this.ui.setHint(['move', `Go to the ${this.yards}-yard kick`]);
        const [x, z] = this.local(this.s.here), [sx, sz] = this.spots[this.i], gap = Math.hypot(x - sx, z - sz);
        if (gap > 3.5 && this.t > 1 && inp.pressed('interact')) this.refuse('Walk up to the ball');
        if (gap < 1.7 && this.P.grounded !== false && this.hold(this.face(this.world(0, 0, 0)))) {
          this.state = 'aim'; this.wait = 0.3; this.ui.pip(this.i, 'now'); this.sound('pickup', undefined, 0.5); this.rumble(0.1, 60);
          const d = Math.hypot(sx, sz), ux = -sx / d, uz = -sz / d;
          const [bk, sd, far, off] = this.kickClip ? [KICK_BACK, KICK_SIDE, 1.9, 0.8] : [0.15, 0.35, 2.2, 1];
          const a = toWorld(this.frame, sx - ux * far + uz * off, sz - uz * far - ux * off), c = toWorld(this.frame, sx - ux * bk + uz * sd, sz - uz * bk - ux * sd);
          this.from.set(a[0] - this.P.position.x, a[1] - this.P.position.z); this.dir.set(c[0] - a[0], c[1] - a[1]);
          this.stance.set(a[0], a[1]);
          void this.body?.moveTo({ x: a[0], z: a[1] }, { speed: 5 });
          this.look.copy(this.goalTop() as THREE.Vector3);
          this.pose('idle');
          if (this.i === 1) this.ui.shout('Wind’s picking up', 'Aim into the wind', '#fff', 2.6);
        }
        return;
      }
      case 'aim': case 'charge': {
        this.clock -= dt; this.wait -= dt;
        if (this.clock < 5 && this.clock > 0 && Math.ceil(this.clock) !== Math.ceil(this.clock + dt)) { this.sound('timer_tick', undefined, 0.8); this.rumble(0.08, 40); }
        let turn = inp.axis('left', 'right') || inp.axis('lookLeft', 'lookRight') || (inp.blocked ? 0 : inp.stickX);
        this.aimHeld = Math.abs(turn) > 0.05 ? this.aimHeld + dt : 0;
        if (inp.usingPad) turn = Math.sign(turn) * Math.abs(turn) ** 1.8 * (0.16 + Math.min(0.2, this.aimHeld * 0.15) * Math.abs(turn));
        else turn *= 0.07 + Math.min(0.22, this.aimHeld * 0.25);
        const next = this.aim + turn * dt + (inp.blocked || inp.usingPad ? 0 : inp.lookX * 0.0004);
        this.aim = clamp(next, -0.35, 0.35);
        if (turn && this.aim !== next) this.refuse('That’s as far as you can aim');
        this.ui.setInfo(`${this.yards} yds · ${KICK_POINTS[this.i]} pt${KICK_POINTS[this.i] > 1 ? 's' : ''} · ${this.windText()}`);
        this.ui.setHint(['steer', 'Aim'], ['shoot', this.state === 'aim' ? 'Hold for power' : 'Release in the green']);
        if (this.state === 'aim') {
          const tap = this.wait <= 0 && this.tapped();
          if (tap && !this.down() && this.clock > 0) this.refuse('Hold to build power');
          if (tap && this.down()) { this.state = 'charge'; this.charge = 0; this.cued = 0; this.sound('cloth', undefined, 0.6); this.rumble(0.06, 40); }
          else if (this.clock <= 0) { this.sound('whistle'); this.decide(null); }
        } else {
          const before = this.charge;
          this.charge += dt; this.power = kickPower(this.charge, kickFill(this.i));
          const band = this.power < this.need ? 0 : this.power <= this.need + KICK_BAND ? 1 : 2;
          if (band !== this.cued) { if (band === 1) this.rumble(0.12, 40); this.cued = band; }
          if (inp.blocked) { this.state = 'aim'; this.power = 0; this.pose('idle'); } else if (!this.down() || this.clock < -2) {
            this.power = steadyPower(kickPower((before + this.charge) / 2, kickFill(this.i)), this.need);
            this.state = 'runup'; this.wait = 0; this.pose('sprint', 6);
            if (this.kickClip) void this.body?.moveTo({ x: this.stance.x + this.dir.x, z: this.stance.y + this.dir.y }, { speed: 8, within: 0.06 });
            this.ui.setHint(); if (this.s.ctx.services.audio?.has('stride_push')) this.sound('stride_push', undefined, 0.6);
          }
        }
        return;
      }
      case 'runup': {
        this.wait += dt;
        const K = this.kickClip, plant = this.plant;
        if (K && !this.swung && this.wait >= this.runup - K.hit) { this.swung = swing(this.P.character, K) >= 0; if (!this.swung) this.kickClip = null; }
        if (this.body && !K) {
          const p = this.P.position, left = Math.max(0.08, plant - this.wait + dt);
          this.body.move((this.stance.x + this.dir.x - p.x) / left, (this.stance.y + this.dir.y - p.z) / left);
        }
        if (this.wait < this.runup) return;
        if (!this.swung) void this.body?.moveTo({ x: this.stance.x + this.dir.x * 1.35, z: this.stance.y + this.dir.y * 1.35 }, { speed: 3.5, within: 0.1 });
        const off = overkick(this.power, this.need) * (this.rng() < 0.5 ? -1 : 1) * (0.7 + 0.3 * this.rng());
        let aim = this.aim;
        if (!off) {
          const [x, z] = this.spots[this.i], d = Math.hypot(x, z), miss = (aim - this.ideal()) * d;
          if (Math.abs(miss) > GOAL.half - 0.3 && Math.abs(miss) < GOAL.half + 0.7) aim -= (Math.sign(miss) * Math.min(0.9, Math.abs(miss) - GOAL.half + 0.4)) / d;
        }
        kick(this.b, aim + off, this.power);
        if (off) this.ui.shout('', 'Overcooked it', '#fff', 1);
        else if (this.power >= this.need) this.ui.shout('', 'Clean strike', '#fff', 0.9);
        this.sound('ball_kick', undefined, 0.9 + this.power * 0.6, 0.9); this.punch(0.4 + this.power * 0.5);
        this.s.ctx.services.fx?.burst('leaves', this.world(this.b.x, this.b.y, this.b.z), { count: 8, scale: 0.5, color: '#5b8a3a' });
        this.rumble(0.3 + this.power * 0.4, 130);
        this.state = 'fly'; this.flew = true; this.wait = 0; this.pose(this.swung ? 'idle' : 'jump_land');
        return;
      }
      case 'fly':
        this.wait += dt;
        if (this.wait > 0.5 && this.wait - dt <= 0.5) this.pose('idle');
        if (this.wait > 8) this.decide('short');
        return;
      case 'after':
        if ((this.wait -= dt) > 0) return;
        if (++this.i >= this.spots.length) { this.i = this.spots.length - 1; this.finish('Final'); this.state = 'move'; return; }
        this.state = 'move'; this.release(); this.place();
        if (this.score + KICK_POINTS.slice(this.i).reduce((a, b) => a + b, 0) < GOAL.pass) this.finish('Out of reach');
        return;
      default: { const never: never = this.state; void never; }
    }
  }
  private goalTop() { return this.world(0, 2.6, 0); }

  private decide(v: Verdict | null) {
    this.state = 'after'; this.wait = v === 'good' ? 2.1 : 1.9;
    this.body?.stop();
    this.ui.setHint(); this.ui.gauge(false); this.ui.setInfo('');
    if (v === 'good') {
      const pts = KICK_POINTS[this.i], note = this.add(pts), mid = Math.abs(this.b.x) < 0.8;
      this.ui.pip(this.i, 'hit');
      this.ui.shout(`${this.rung ? 'Doink, and in!' : mid ? 'Splits them!' : WORDS.good} +${pts}`, note, '#6dffae', 1.9);
      this.sound('checkpoint', undefined, 1, 1 + this.i * 0.03); this.react(true, true); this.act('cheer_pump', 'cheer', 1.8);
      this.rumble(0.3 + pts * 0.08, 220); this.punch(0.3); this.ui.flash(pts > 2 ? 'gold' : 'good', 0.5 + pts * 0.12);
      this.s.ctx.services.fx?.burst('confetti', this.world(0, 6, 0), { count: 20 + pts * 12, scale: 2, radius: 2.5 });
    } else {
      this.ui.pip(this.i, 'miss');
      this.ui.shout(this.rung ? 'Off the post!' : v ? WORDS[v] : 'Delay of game', kickAdvice(v, overkick(this.power, this.need) > 0, this.windText() === 'No wind'), '#ff8a80', 1.8);
      this.sound('error', undefined, 0.5); this.react(false, true); this.act('shake_head', null, 1.2); this.rumble(0.15, 150);
    }
    this.showBoard();
  }

  view(dt: number) {
    const t = this.s.ctx.time, b = this.b, aiming = this.phase === 'play' && (this.state === 'aim' || this.state === 'charge');
    this.blow += (this.wind - this.blow) * Math.min(1, dt * 2);
    const strength = clamp(Math.abs(this.blow) / 2.5, 0, 1);
    if (this.phase !== 'walk' && !this.breeze) this.breeze = this.s.ctx.services.audio?.loop('amb_wind', { volume: 0 });
    this.gust += ((this.phase === 'play' ? 0.05 + strength * 0.35 : 0) - this.gust) * Math.min(1, dt * 1.5);
    this.breeze?.setVolume(this.gust);
    for (const [k, r] of [...this.ribbons, this.flag].entries()) {
      r.rotation.set(Math.sin(t * 9 + k) * 0.25, this.blow < 0 ? Math.PI : 0, -1.35 * (1 - strength) - 0.1 + Math.sin(t * 7 + k * 2) * 0.08 * (0.3 + strength), 'YXZ');
    }
    this.mark.show(this.state === 'move' && this.phase !== 'over', dt);
    this.grown = clamp(this.grown + (this.state === 'after' && this.wait < 0.4 && this.i < this.spots.length - 1 ? -2.6 : 2.5) * dt, 0, 1);
    this.m.scale.setScalar(Math.max(0.001, this.grown)); this.tee.scale.setScalar(Math.max(0.001, this.grown));
    this.mark.g.scale.setScalar(1 + Math.sin(t * 6) * 0.08);
    this.m.position.set(b.x, b.y, b.z);
    if (this.flew) {
      this.m.rotation.set(this.spin, Math.atan2(b.vx, b.vz), 0, 'YXZ');
    } else { this.m.rotation.set(-0.15, Math.atan2(-b.x, -b.z), 0, 'YXZ'); }

    this.aimK = clamp(this.aimK + (aiming || this.state === 'runup' ? 4 : -4) * dt, 0, 1);
    this.aimDot.opacity = 0.85 * this.aimK; (this.target.material as THREE.MeshBasicNodeMaterial).opacity = 0.95 * this.aimK;
    this.dots.visible = this.aimK > 0; if (this.aimK <= 0 || this.i > 0) this.target.visible = false;
    if (aiming) {
      Object.assign(this.trial, b);
      kick(this.trial, this.aim, this.need + KICK_BAND / 2);
      const c = crossing(this.trial, this.wind), T = c?.T ?? 1, share = [1, 0.75, 0.6, 0.5, 0.4][this.i];
      for (let k = 0; k < DOTS; k++) {
        const u = (((k + (t * 3) % 1) + 1) / DOTS) * T * share, q = this.trial;
        const sz = 0.045 + u * 0.075;
        this.mat.makeScale(sz, sz, sz).setPosition(q.x + q.vx * u + 0.5 * this.wind * u * u, q.y + q.vy * u - 4.905 * u * u, q.z + q.vz * u);
        this.dots.setMatrixAt(k, this.mat);
      }
      this.dots.instanceMatrix.needsUpdate = true;
      this.target.visible = !!c && share === 1;
      if (c) { this.target.position.set(c.x, c.y, 0.2); (this.target.material as THREE.MeshBasicNodeMaterial).color.set(Math.abs(c.x) < GOAL.half - 0.4 ? 0x6dffae : 0xff5a64); }
    }
    if (!this.locked) return;
    const stride = this.state === 'runup' ? clamp(this.wait / this.plant, 0, 1) : this.state === 'fly' || this.state === 'after' ? (this.flew ? 1 + (this.swung ? 0 : Math.min(0.4, (this.state === 'after' ? 1 : this.wait) * 1.2)) : 0) : 0;
    if (!this.real) {
      this.offset.x += (this.from.x + this.dir.x * stride - this.offset.x) * Math.min(1, dt * (stride ? 30 : 10));
      this.offset.y += (this.from.y + this.dir.y * stride - this.offset.y) * Math.min(1, dt * (stride ? 30 : 10));
    }
    this.zoom += ((this.state === 'fly' && this.wait > 0.3 ? 1 : 0) - this.zoom) * Math.min(1, dt * 1.8);
    const eye = this.standEye(), want: V3 = this.state === 'fly' ? this.world(b.x * 0.5, 4.2 + Math.max(0, b.y - 4) * 0.45, b.z * 0.3) : this.goalTop();
    this.look.lerp(this.v3.set(want.x, want.y, want.z), Math.min(1, dt * 5));
    this.aimView(eye, this.look);
    const hot = this.power > this.need + KICK_BAND, run = this.state === 'runup';
    this.ui.gauge(aiming || run, this.state === 'aim' ? 0 : this.power, this.need, Math.min(1, this.need + KICK_BAND), run ? (hot ? 'Too hard' : this.power < this.need ? 'Too soft' : 'Clean') : this.state === 'charge' && hot ? 'Too hard' : 'Power', 0.76, 0.56, !run, run ? (hot || this.power < this.need ? '#ffb36b' : '#6dffae') : '');
  }
  leave() { this.breeze?.stop(); }
  rest() {
    const b = this.b;
    this.m.scale.setScalar(1); this.tee.scale.setScalar(1);
    if (this.flew) { this.m.position.set(b.x, this.floor(b.x, b.z) + 0.12, b.z); this.m.rotation.set(Math.PI / 2, this.m.rotation.y, 0, 'YXZ'); }
  }
  private standEye(): V3 {
    const [x, z] = this.spots[this.i], d = Math.hypot(x, z) || 1, ux = x / d, uz = z / d;
    const back = 8.5 - this.zoom * d * 0.4, side = 1.2 + this.zoom * 1.5;
    return this.world(x + ux * back - uz * side, this.floor(x, z) + 2.9 + this.zoom * 1.5, z + uz * back + ux * side);
  }
}
