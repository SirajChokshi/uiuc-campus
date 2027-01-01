import * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import { wrapAngle, yawForward } from '../../../../core/geo.ts';
import { dist } from '../../graph.ts';
import type { Session } from '../../packs.ts';
import { Crew } from './cast.ts';
import { hostAt, HOSTS } from './hosts.ts';
import { piece } from '../../play-real/sweep/pastimes.ts';
import { aura, cone, disc, flagPole, NAVY, ORANGE, pennant, Scoreboard, trail, type Halo } from './props.ts';
import { canCatch, catchPoints, clamp, DISC, discRun, discTime, glide, isHigh, type Flight } from './rules.ts';
import { Stage, type Mate } from './stage.ts';
import { segDist, type Lawn } from './venues.ts';

const TRAIL = 24;
const BLUE = 0x27c4f5;

export const discCrew = (l: Lawn) => new Crew(l.frame, l.frame.at, [{ x: 0, z: -(l.radius + 8), look: { seed: 20917 }, who: hostAt(HOSTS.disc, l.place) },
  { x: 5, z: -(l.radius + 7.2), look: { seed: 4410, outfit: 'casual' }, rest: 'sit_ground' }], { r: l.radius + 3 });

export class Catch extends Stage {
  lawn: Lawn;
  i = 0; streak = 0;
  state: 'wind' | 'fly' | 'after' = 'wind';
  wait = 0; f: Flight | null = null; caught = false;
  private m: THREE.Mesh; private trail: THREE.InstancedMesh; private mat = new THREE.Matrix4();
  private ring: Halo; private shrink: Halo; private air = 0; private landed = -9; private dropped = 0; private urged = false;
  private glow: THREE.Sprite;
  private thrower: Mate | null; private src: XZ; private flags: THREE.Mesh[] = []; private board: Scoreboard;
  private grab = new THREE.Vector3(); private warned = false; private watching = false; private jumpedAt = -9;

  constructor(s: Session, lawn: Lawn, crew: Crew) {
    super(s, lawn.frame, lawn.frame.at, DISC, DISC.throws, { at: lawn.frame.at, r: lawn.radius + 35 }, crew);
    this.lawn = lawn; this.src = lawn.thrower;
    const P = this.props;
    this.m = disc(P); this.m.visible = false;
    this.glow = aura(P, 1); this.trail = trail(P, TRAIL, 0xffc070);
    this.ring = P.halo(DISC.reach, BLUE, 0.14, P.root, 0.16);
    this.shrink = P.halo(1, 0xffffff, 0.05, P.root, 0);
    const R = lawn.radius + 2.5, parts = P.parts();
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2, x = Math.cos(a) * R, z = Math.sin(a) * R, w = this.world(x, 0, z);
      if (s.sites.blocked([w.x, w.z], 0.5) || s.sites.onRoadway([w.x, w.z])) continue;
      const y = this.floor(x, z);
      if (k % 4 === 2) {
        const g = P.group(this.field), pole = P.parts(), f = pennant(P);
        g.position.set(x, y, z);
        flagPole(pole, 0, 0, 0, 2.6); P.mesh(pole, P.paint, g); g.add(f); f.position.set(0, 2.3, 0); this.flags.push(f);
      }
      else piece(P, parts, x, y, z, 'cone', 'cone', (b, x, y, z) => cone(b, x, y, z, k % 2 ? BLUE : ORANGE, 0.36), `cone${k % 2}`);
    }
    const px = 5, pz = -(lawn.radius + 7), w = this.world(px, 0, pz);
    if (!s.sites.blocked([w.x, w.z], 2)) {
      const y = this.floor(px, pz);
      for (let a = 0; a < 4; a++) for (let c = 0; c < 3; c++) parts.box((a + c) % 2 ? 0xe9e2d0 : 0xb8432a, px - 0.9 + a * 0.6, y + 0.04, pz - 0.6 + c * 0.6, 0.6, 0.03, 0.6);
      piece(P, parts, px + 0.5, y + 0.05, pz + 0.3, 'crate', 'picnic bag', (b, x, y, z) => b.slab(NAVY, x, y + 0.17, z, 0.4, 0.34, 0.3, 0.1), 'picnic');
    }
    if (!parts.empty) P.mesh(parts, P.paint, this.field);
    this.thrower = this.host ?? null;
    if (this.thrower) this.src = this.thrower.at;
    this.board = new Scoreboard(P, this.field, 'Disc catch', 1.1);
    const [bx, bz] = this.spot(-3.5, -(lawn.radius + 9));
    this.board.g.position.set(bx, this.floor(bx, bz), bz);
    this.lamp(0, 8, 0, 40, 10);
    s.on('player:jump', () => { this.jumpedAt = s.ctx.time; });
    s.on('player:land', () => { this.landed = s.ctx.time; });
    this.showBoard();
  }
  private showBoard() { this.board.show(String(this.score), `${Math.min(this.i + 1, DISC.throws)}/10`, `BEST ${Math.max(this.score, this.ui.record)}`); }
  get goal(): XZ | null { return this.f && this.state !== 'after' && this.phase === 'play' ? [this.f.bx, this.f.bz] : null; }

  begin() { this.next(); }

  private next() {
    const here = this.s.here, run = clamp(discRun(this.i) + (this.rng() - 0.5) * 2, 5, this.lawn.radius * 1.3);
    let best: XZ = this.lawn.cells[0], top = -Infinity;
    const [vx, vz] = yawForward(this.P.cameraYaw), toSrc = dist(here, this.src) || 1;
    const folk = this.s.ctx.services.pedestrians?.near(this.lawn.frame.at[0], this.lawn.frame.at[1], this.lawn.radius + 10) ?? [];
    for (let k = 0; k < 60; k++) {
      const c = this.lawn.cells[Math.floor(this.rng() * this.lawn.cells.length)], d = dist(c, here), far = dist(c, this.src);
      if (far < 10) continue;
      const clear = this.lawn.obstacles.every((o) => segDist(o, here, c) > o.r + 1 && segDist(o, this.src, c) > o.r + 0.5);
      const ux = (c[0] - here[0]) / (d || 1), uz = (c[1] - here[1]) / (d || 1);
      const toward = (ux * (this.src[0] - here[0]) + uz * (this.src[1] - here[1])) / toSrc, ahead = ux * vx + uz * vz;
      const view = ahead < -0.1 ? 5 : 0;
      const sc = -Math.abs(d - run) * 0.8 - (clear ? 0 : 20) - Math.abs(toward - 0.45) * 6 - view - folk.filter((q) => segDist(q.position, here, c) < 2.5 || segDist(q.position, this.src, c) < 1.5).length * 6 + this.rng() * 2;
      if (sc > top) { top = sc; best = c; }
    }
    const high = isHigh(this.i), d = dist(best, here), T = (discTime(d, this.i) + (high ? 0.25 : 0)) * (1 + Math.min(2, this.dropped) * 0.08), len = dist(best, this.src);
    this.f = { ax: this.src[0], az: this.src[1], bx: best[0], bz: best[1], T, high, end: high ? 2.75 : 1.25, lift: high ? 2.2 : 1.0 + len * 0.025, bend: (this.rng() < 0.5 ? -1 : 1) * len * (0.06 + this.rng() * 0.08) };
    this.watching = this.urged = false; this.ring.k = this.shrink.k = 0; this.state = 'wind'; this.wait = this.i === 0 ? 1.3 : 0.9; this.caught = false;
    this.ring.g.position.set(best[0], this.groundY(best[0], best[1]) + 0.2, best[1]);
    this.shrink.g.position.copy(this.ring.g.position).y += 0.03;
    this.ring.tint(high ? 0xffc21a : BLUE);
    this.ui.pip(this.i, 'now');
    this.ui.setInfo(high ? 'High throw · jump to catch (+2)' : this.streak > 1 ? `${this.streak} in a row · every third earns +1` : `Throw ${this.i + 1} of ${DISC.throws}`);
    if (high && !this.warned) { this.warned = true; this.ui.shout('High one!', `Press ${this.ui.key('jump')} to leap for it`, '#ffcc33', 1.8); }
    if (this.i === 0) this.thrower?.gesture('point', 'wave', 1.1);
    this.sound('whistle', undefined, 0.25, 1.3);
    const err = Math.abs(wrapAngle(this.face({ x: best[0], y: 0, z: best[1] }) - this.P.cameraYaw));
    if (err > 1.2 && !this.running()) this.P.focusCamera?.(this.ring.g.position, { seconds: 1 });
    this.showBoard();
  }
  private running() { return Math.hypot(this.P.velocity.x, this.P.velocity.z) > 1.5; }
  private get airborne() { const t = this.s.ctx.time; return this.P.grounded === false || t - this.jumpedAt < 0.2 || t - this.landed < 0.15 || this.s.ctx.input.pressed('jump'); }
  private at(t: number, out: THREE.Vector3) { const g = glide(this.f!, t); return out.set(g.x, this.groundY(g.x, g.z) + g.y, g.z); }

  play(dt: number) {
    if (this.phase !== 'play' || !this.f) return;
    const st = this.s.ctx.state;
    st.stamina = Math.min(100, st.stamina + (this.state === 'fly' ? 3 : 14) * dt);
    this.ui.setClock(`${this.i + 1}/${DISC.throws}`);
    const f = this.f, away = Math.hypot(f.bx - this.P.position.x, f.bz - this.P.position.z);
    if (this.state === 'after') this.ui.setHint();
    else if (away < 2.2) this.ui.setHint(['jump', f.high ? 'Jump as the rings meet' : 'Leap for +1']);
    else this.ui.setHint(['move', 'Run to the ring'], ['sprint', 'Sprint']);
    if (this.s.ctx.input.pressed('interact') && this.state === 'fly' && away > 6) this.refuse('Get into the ring');
    switch (this.state) {
      case 'wind':
        if ((this.wait -= dt) <= 0.33 && this.wait + dt > 0.33) this.thrower?.gesture('throw', 'interact', 0.7);
        if (this.wait <= 0) { this.state = 'fly'; this.wait = 0; this.rumble(0.08, 50); this.sound('whoosh_post', this.thrower ? { x: this.thrower.x, y: this.thrower.y + 1, z: this.thrower.z } : undefined, 2, 0.7); }
        return;
      case 'fly': {
        this.wait += dt;
        const g = glide(f, this.wait), gap = Math.hypot(g.x - this.P.position.x, g.z - this.P.position.z), air = this.airborne;
        if (!this.watching && Math.hypot(f.bx - this.P.position.x, f.bz - this.P.position.z) < 2 && gap > 4 && !this.running()) {
          this.watching = true;
          this.P.focusCamera?.(() => this.m.position, { seconds: 3 });
        }
        const left = f.T - this.wait;
        if (!this.urged && left < 0.9 && away - DISC.reach > left * 7.2 + 0.9) { this.urged = true; this.sound('timer_tick', undefined, 0.7); this.ring.tint(0xff8a50); this.rumble(0.12, 80); }
        if (f.high && left < 0.3 && left + dt >= 0.3) this.sound('hover', undefined, 1);
        if (this.wait > 0.8 && !this.P.vehicle && g.y > 0.3 && canCatch(gap, g.y, air)) return this.land(true, air);
        if (g.y <= 0.3) this.land(false, false);
        return;
      }
      case 'after':
        this.wait += dt;
        this.throwBack(dt);
        if (this.wait < 1.5) return;
        if (++this.i >= DISC.throws) { this.i = DISC.throws - 1; this.f = null; this.finish('Game over'); return; }
        this.next();
        return;
      default: { const never: never = this.state; void never; }
    }
  }
  private throwBack(dt: number) {
    if (!this.caught) return;
    if (this.wait > 0.25 && this.wait - dt <= 0.25) this.act('throw', null, 0.55);
    if (this.wait > 0.5 && this.wait - dt <= 0.5) this.sound('whoosh_post', undefined, 0.6, 1.1);
    if (this.wait > 1.25 && this.wait - dt <= 1.25) this.thrower?.gesture('catch', 'interact', 0.6);
  }

  private land(ok: boolean, air: boolean) {
    this.at(this.wait, this.grab);
    this.state = 'after'; this.wait = ok ? 0 : -0.3; this.caught = ok;
    if (this.watching) this.P.focusCamera?.(null);
    if (ok) {
      this.P.focusCamera?.(null);
      if (!air) this.act('catch', null, 0.6);
      this.streak++; this.dropped = 0;
      const pts = catchPoints(air, this.streak), note = this.add(pts);
      this.ui.pip(this.i, pts > 1 ? 'bonus' : 'hit');
      this.ui.shout(`${air ? 'Leaping grab!' : 'Caught!'} +${pts}`, note || (this.streak % 3 === 0 ? `${this.streak} in a row bonus` : ''), air ? '#ffcc33' : '#6dffae', 1.2);
      this.sound('clap', undefined, 1); this.sound('checkpoint', undefined, 0.6, 1 + Math.min(this.streak, 6) * 0.04);
      this.rumble(pts > 1 ? 0.5 : 0.3, pts > 1 ? 150 : 100); this.punch(pts > 1 ? 0.5 : 0.25);
      if (air || this.streak % 3 === 0) { this.ui.flash(air ? 'gold' : 'good', 0.7); this.react(true, true); this.s.ctx.services.fx?.burst('confetti', this.grab, { count: 20, scale: 0.7 }); }
      this.s.ctx.state.stamina = Math.min(100, this.s.ctx.state.stamina + 10);
    } else {
      this.streak = 0; this.dropped++; this.ui.pip(this.i, 'miss'); this.rumble(0.15, 140);
      this.s.ctx.services.fx?.burst('leaves', this.grab, { count: 8, scale: 0.5, color: '#5b8a3a' }); this.thrower?.gesture('shrug', 'idle', 1.1);
      this.ui.shout('Dropped', this.f!.high ? 'Jump to reach the high ones' : this.i > 3 ? `Hold ${this.ui.key('sprint')} to sprint` : 'Head for the ring as soon as it shows', '#ff8a80', 1.4);
      this.sound('impact_soft', this.grab, 1.5); this.sound('error', undefined, 0.4);
    }
    this.showBoard();
  }

  leave() { if (this.watching && this.state === 'fly') this.P.focusCamera?.(null); }
  rest() { this.m.visible = false; }

  guideColor() { return this.f?.high ? '#ffcc33' : this.s.color; }

  private tmpV = new THREE.Vector3();
  view(dt: number) {
    const f = this.f, t = this.s.ctx.time, live = !!f && this.phase === 'play';
    for (let k = 0; k < this.flags.length; k++) this.flags[k].rotation.set(0, 0.6 + Math.sin(t * 2 + k) * 0.3, -0.25 + Math.sin(t * 5 + k) * 0.1, 'YXZ');
    this.air = clamp(this.air + (live && this.state === 'fly' ? 6 : -6) * dt, 0, 1);
    this.m.visible = live; this.glow.visible = this.air > 0; this.glow.material.opacity = this.air; this.trail.visible = live && this.state === 'fly';
    this.ring.show(live && this.state !== 'after', dt); this.shrink.show(live && this.state === 'fly', dt);
    if (!live || !f) return;
    this.m.scale.setScalar(clamp(this.i === 0 && this.state === 'wind' ? (1.3 - this.wait) * 4 : !this.caught && this.state === 'after' ? (1.5 - this.wait) * 3 : !this.caught && this.state === 'wind' ? (0.9 - this.wait) * 4 : 1, 0.001, 1));
    const hand = (x: number, y: number, z: number, yaw: number) => this.tmpV.set(x - Math.sin(yaw) * 0.45 + Math.cos(yaw) * 0.2, y + 1.15, z - Math.cos(yaw) * 0.45 - Math.sin(yaw) * 0.2);
    const srcY = this.groundY(this.src[0], this.src[1]), yaw = this.thrower?.yaw ?? 0;
    if (this.state === 'wind') {
      this.m.position.copy(hand(this.src[0], srcY, this.src[1], yaw)); this.m.rotation.set(0, 0, 0.5);
      this.ring.g.scale.setScalar(1 + Math.sin(t * 10) * 0.1);
    } else if (this.state === 'fly') {
      const g = glide(f, this.wait);
      this.at(this.wait, this.m.position); this.glow.position.copy(this.m.position);
      this.m.rotation.set(0.08, Math.atan2(f.bx - f.ax, f.bz - f.az), -g.bank, 'YXZ');
      this.m.rotateY(t * 18);
      for (let k = 0; k < TRAIL; k++) {
        const tt = Math.max(0, this.wait - (k + 1) * 0.03), s = 0.11 * (1 - k / TRAIL) * (tt > 0 ? 1 : 0);
        this.trail.setMatrixAt(k, this.mat.makeScale(s, s, s).setPosition(this.at(tt, this.tmpV)));
      }
      this.trail.instanceMatrix.needsUpdate = true;
      const left = clamp(1 - this.wait / f.T, 0, 1);
      this.shrink.g.scale.setScalar(DISC.reach * (f.high ? 1.4 : 1) + left * 2.2);
      this.ring.g.scale.setScalar(f.high ? DISC.leap / DISC.reach : 1);
    } else {
      const o = this.P.character.object;
      if (!this.caught) { this.m.position.set(this.grab.x, this.groundY(this.grab.x, this.grab.z) + 0.05, this.grab.z); this.m.rotation.set(0.05, 0, 0); }
      else if (this.wait < 0.5) this.m.position.copy(this.grab).lerp(hand(o.position.x, o.position.y, o.position.z, this.P.yaw), clamp(this.wait * 8, 0, 1));
      else {
        const u = clamp((this.wait - 0.5) / 1, 0, 1);
        this.m.position.set(o.position.x + (this.src[0] - o.position.x) * u, o.position.y + 1.2 + (srcY - o.position.y) * u + Math.sin(Math.PI * u) * 1.5, o.position.z + (this.src[1] - o.position.z) * u);
        this.m.rotation.set(0, t * 18, 0.15);
      }
    }
  }
}
