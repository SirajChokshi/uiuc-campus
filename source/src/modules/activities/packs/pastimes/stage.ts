import { length } from '../../controls/units.ts';
import { watchPastimes } from '../../companions/games.ts';
import * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import { wrapAngle, yawFromDir } from '../../../../core/geo.ts';
import type { Action } from '../../../../core/input.ts';
import { GROUP, type V3 } from '../../../../core/physics.ts';
import type { Anim } from '../../../characters/api.ts';
import type { PlayerService } from '../../../player/api.ts';
import type { Markers } from '../../fx.ts';
import { dist } from '../../graph.ts';
import type { Trigger } from '../../keys-games/trigger.ts';
import { LeaveHint } from '../../nplay/leave.ts';
import type { Session } from '../../packs.ts';
import { EXIT, freeSpot, groundAt, Crew, type Mate } from './cast.ts';
import { takeGear, venueOpts, type Gear } from '../../play-world/pastimes/venue.ts';
import type { QuestSet } from '../../play-world/api.ts';
import { canSteer, comeHome, dropHome, steer, type Steer } from './home.ts';
import { Props } from './props.ts';
import { held, regroup, standLoose } from '../../play-real/sweep/pastimes.ts';
import { Buffer, clamp, medal, type Ladder } from './rules.ts';
import { Board, MEDALS } from './ui.ts';
import { frameYaw, toLocal, toWorld, type Frame } from './venues.ts';

export const recordKey = (id: string) => `pastimes.best.${id}`;
export type { Mate };
const TUNED = /^(countdown|checkpoint|level_up|unlock_reward|notify|timer_tick|collect|buzzer|error|objective)/;

export abstract class Stage {
  s: Session; P: PlayerService; props: Props; ui: Board; frame: Frame; field: THREE.Group; base: number;
  rng: () => number; ladder: Ladder & { pass: number };
  crew: Crew; mates: Mate[];
  score = 0;
  phase: 'walk' | 'count' | 'play' | 'over' = 'walk';
  t = 0;
  won = false;
  set: QuestSet | null = null; gear: Gear;
  private fresh: boolean;
  buffer = new Buffer(0.3);
  private held = false; private fading = false; private away = 0;
  private poseYaw = 0; hop = 0; offset = new THREE.Vector2();
  private focusT = 0;
  private camW = 0; private camOn = false; camPos = new THREE.Vector3(); camLook = new THREE.Vector3();
  private eye = new THREE.Vector3(); private ray = new THREE.Vector3();
  private shot = { from: this.eye, at: this.camLook }; private follow = () => (this.camOn ? this.shot : null);
  private m4 = new THREE.Matrix4(); private q = new THREE.Quaternion(); private tmp = new THREE.Vector3(); private last = 0;
  abstract get goal(): XZ | null;
  bounds: { at: XZ; r: number };

  constructor(s: Session, frame: Frame, baseAt: XZ, ladder: Ladder & { pass: number }, pips: number, bounds: { at: XZ; r: number }, crew: Crew) {
    this.s = s; this.P = s.ctx.services.player; this.frame = frame; this.ladder = ladder; this.bounds = bounds;
    this.rng = s.ctx.rng(`pastimes:${s.activity.id}`);
    this.last = s.ctx.time;
    const make = (): Gear => ({ props: new Props(s.ctx.config.quality), offs: [] });
    const ahead = !!s.data.gear;
    if (ahead) this.gear = make();
    else ({ set: this.set, gear: this.gear } = takeGear(s.ctx, venueOpts(s.activity.id, crew.centre), make, () => this.rest()));
    this.props = this.gear.props as Props; this.fresh = !this.props.built;
    if (!ahead) s.cleanup(() => this.dispose());
    this.crew = crew; this.mates = ahead ? [] : crew.borrow(s.ctx, s.sites, this.set!);
    if (!this.props.root.parent) (s.data.gear as QuestSet).root.add(this.props.root);
    this.ui = new Board(s.ctx.ui, s.ctx.input, s.color, ladder, s.eco.num(recordKey(s.activity.id)), pips);
    this.ui.setScore(0);
    this.ui.visible = false;
    this.base = s.ctx.geo.height(baseAt[0], baseAt[1]);
    this.field = this.props.group();
    this.field.position.set(frame.at[0], this.base, frame.at[1]);
    this.field.rotation.y = frameYaw(frame);
  }
  sealGear() {
    if (!this.set) standLoose(this.props, this.field);
    this.view(0); this.props.seal();
  }
  shelve() { this.ui.remove(); this.rest(); }
  rest() {}
  get host(): Mate | undefined { return this.mates[0]; }

  begin() {}
  abstract play(dt: number): void;
  abstract view(dt: number): void;
  summary = () => `${this.score} ${this.score === 1 ? 'point' : 'points'}`;

  get ready() { return this.phase !== 'walk'; }
  private exit?: LeaveHint;
  tick(dt: number) {
    if ((this.exit ??= new LeaveHint(this.s, this.ui.root)).tick(dt, this.phase !== 'over')) return false;
    if (this.phase === 'over') {
      this.t -= dt; this.play(dt); this.ui.tick(dt);
      this.stir(dt);
      if (this.t < EXIT) this.ui.visible = false;
      if (this.t > 0) return false;
      if (this.won) return true;
      this.s.fail(this.loss());
      return false;
    }
    const v = this.P.vehicle;
    this.away = v || this.s.indoors || dist(this.s.here, this.bounds.at) > this.bounds.r ? this.away + dt : 0;
    if (this.away > 1.5 && this.away - dt <= 1.5 && !v && !this.s.indoors) this.ui.shout('Come back!', 'The game ends if you stay away', '#ff8a80', 3);
    if (this.away > 6) { this.s.fail(v ? 'This one is played on foot' : 'You left the game'); return false; }
    if (this.phase === 'count') {
      const before = Math.ceil(this.t);
      if ((this.t -= dt) <= 0) { this.phase = 'play'; this.t = 0; this.sound('whistle', undefined, 0.8); this.ui.shout('GO!', '', '#6dffae', 0.8); this.rumble(0.3, 160); this.music(this.intensity()); this.begin(); }
      else if (Math.ceil(this.t) !== before) this.count();
    } else {
      this.buffer.feed(this.tap(), dt);
      this.t += dt; this.play(dt);
      if (this.phase === 'play' && (this.beat += dt) > 5) { this.beat = 0; this.music(this.intensity()); }
    }
    this.stir(dt);
    this.s.step.progress = this.progress();
    this.ui.tick(dt);
    return false;
  }
  progress() { return this.summary(); }
  loss() { return `${this.summary()}, ${this.ladder.pass} needed`; }
  award(): string { return `${medal(this.score, this.ladder).name} medal`; }
  stir(dt: number) { for (const m of this.mates) { m.idle(dt); m.face(this.s.here, dt); m.place(); } }
  private count() { this.sound('countdown'); this.rumble(0.12, 60); this.ui.shout(String(Math.ceil(this.t)), '', '#fff', 0.95); }
  private eyesAt = { x: 0, y: 0, z: 0 };
  get eyes(): V3 { const p = this.P.position, e = this.eyesAt; e.x = p.x; e.y = p.y + 1.6; e.z = p.z; return e; }
  start() {
    for (const m of this.mates) m.c.lookAt?.(() => this.eyes);
    this.trigger?.take();
    this.phase = 'count'; this.t = 3; this.ui.visible = true; this.s.ctx.state.stamina = 100; this.sound('countdown'); this.ui.shout('3', '', '#fff', 1); }

  add(n: number) {
    const was = medal(this.score, this.ladder).rank, rec = this.ui.record, before = this.score;
    this.score += n; this.ui.setScore(this.score);
    const now = medal(this.score, this.ladder);
    if (rec && before <= rec && this.score > rec && this.score >= this.ladder.pass) { this.sound('level_up', undefined, 0.6); return 'New best!'; }
    if (now.rank > was) { this.sound('unlock_reward', undefined, 0.45); return now.rank === 1 ? 'Bronze, you’re through!' : `${now.name}!`; }
    return '';
  }

  finish(title = 'Time!') {
    if (this.phase !== 'play') return;
    this.phase = 'over'; this.t = 2.2; this.s.time = undefined;
    const key = recordKey(this.s.activity.id), best = this.ui.record, m = medal(this.score, this.ladder), fresh = this.score > best;
    this.won = this.score >= this.ladder.pass;
    if (fresh && this.keeps(this.won)) this.s.eco.set(key, this.score);
    this.ui.gauge(false); this.ui.setHint(); this.ui.point(false); this.ui.setInfo('');
    const line = this.epilogue(fresh, best);
    if (this.won) {
      this.ui.shout(this.award(), line, MEDALS[m.rank], 2.4);
      this.s.bonus += Math.round(this.s.plan.reward * [0, 0, 0.3, 0.6][m.rank]) + (fresh && best ? 10 : 0);
      this.s.award = (['bronze', 'silver', 'gold'] as const)[m.rank - 1];
      this.s.note = `${this.summary()}${fresh && best ? ' · New best' : ''}`;
      this.sound('cheer', undefined, 0.4 + m.rank * 0.15); this.rumble(0.25 + m.rank * 0.1, 300); this.ui.flash(m.rank === 3 ? 'gold' : 'good');
      this.outcome(true);
    } else { this.ui.shout(title, this.shortfall(line), '#ff8a80', 2.4); this.ui.flash('bad', 0.7); this.rumble(0.2, 250); this.outcome(false); }
    if (!this.lingers) this.release();
  }

  lingers = false;
  keeps(_won: boolean) { return true; }
  epilogue(fresh: boolean, best: number) { return `${this.summary()}${fresh && best ? ' · New best!' : best ? ` · Best ${best}` : ''}`; }
  shortfall(line: string) { return `${line} · ${this.ladder.pass} needed`; }
  outcome(won: boolean) {
    for (const q of this.mates) {
      if (won) q.act('cheer', 3);
      else if (q === this.host) q.gesture('shrug', 'idle', 1.4);
    }
    if (won) this.act('cheer_jump', null, 2);
  }
  get aside(): boolean | 'small' { return this.locked && this.phase === 'play'; }

  draw(fx: Markers) {
    const now = this.s.ctx.time, dt = clamp(now - this.last, 0, 0.1);
    this.last = now;
    this.view(dt);
    regroup(this, dt);
    for (const m of this.mates) { m.place(); if (!held(m)) m.c.update(dt); }
    this.frameView(dt);
    this.ui.aside(this.aside);
    if (this.phase === 'walk') { for (const m of this.mates) m.idle(dt); this.ui.tick(dt); }
    this.ui.point(false);
    const here = this.s.here;
    if (this.phase === 'walk') {
      if (dist(this.startAt, here) > 6) fx.beacon(this.startAt[0], this.startAt[1], 1.6, this.s.color, this.s.icon, !this.s.sites.inVista(this.startAt));
      return;
    }
    const g = this.phase === 'play' && !this.locked ? this.goal : null, d = g ? dist(here, g) : 0;
    if (!g || d < 2.5) return;
    const pts: XZ[] = [];
    for (let m = Math.min(16, Math.floor(d - 1.5)); m >= 1.5; m -= 1.5) pts.push([g[0] + ((here[0] - g[0]) * m) / d, g[1] + ((here[1] - g[1]) * m) / d]);
    if (pts.length > 1) fx.guide(pts, this.guideColor(), 0.7, 0);
    const y = this.groundY(g[0], g[1]) + 0.6;
    if (this.screen({ x: g[0], y, z: g[1] }).on) return;
    const v = this.tmp.set(g[0], y, g[1]).applyMatrix4(this.s.ctx.camera.matrixWorldInverse), ang = Math.atan2(v.z * 0.8, v.x);
    const W = this.ui.root.clientWidth || innerWidth, H = this.ui.root.clientHeight || innerHeight;
    this.ui.point(true, W / 2 + Math.cos(ang) * W * 0.36, H * 0.55 + Math.sin(ang) * H * 0.25, ang, length(d));
  }
  guideColor() { return this.s.color; }
  startAt: XZ = [0, 0];

  private dispose() {
    this.release();
    this.trigger?.end();
    this.leave();
    this.music(null);
    if (this.fading) void this.s.hud.fade(0, 0.2);
    this.ui?.remove();
    this.crew.giveBack();
    this.props.hush(); this.rest();
  }

   
  leave() {}
  groundY(x: number, z: number) { return groundAt(this.s.ctx, x, z); }
  world(x: number, y: number, z: number): V3 { const [wx, wz] = toWorld(this.frame, x, z); return { x: wx, y: this.base + y, z: wz }; }
  local(p: V3 | XZ) { return toLocal(this.frame, Array.isArray(p) ? (p as XZ) : [(p as V3).x, (p as V3).z]); }
  floor = (x: number, z: number) => { const [wx, wz] = toWorld(this.frame, x, z); return this.groundY(wx, wz) - this.base; };
  spot(x: number, z: number): [number, number] { return freeSpot(this.s.sites, this.frame, this.bounds.at, x, z); }
  solid(x: number, z: number, w: number, h: number, d: number) {
    if (!this.fresh) return;
    const c = this.s.ctx.physics.addBox(this.world(x, h / 2, z), { x: w, y: h, z: d }, frameYaw(this.frame), { kind: 'prop', id: 'pastimes' });
    const ph = this.s.ctx.physics; this.gear.offs.push(() => ph.remove(c));
  }
  lamp(x: number, y: number, z: number, range = 24, power = 8) {
    if (!this.fresh) return;
    const off = this.s.ctx.services.env?.addLamp(this.world(x, y, z), '#fff1dc', power, range);
    if (off) this.gear.offs.push(off);
  }

  sound(name: string, at?: V3, volume = 1, pitch = 1) {
    this.hiss = (this.hiss * 16807) % 2147483647;
    const vary = TUNED.test(name) ? 0 : (this.hiss / 2147483647 - 0.5) * 0.1;
    this.s.ctx.services.audio?.play(name, { at, volume: volume * (1 + vary), pitch: pitch + vary });
  }
  private hiss = 9173;
  rumble(k: number, ms = 120) { this.s.ctx.input.rumble(k, ms); }
  punch(k: number) {
    if (this.P.dead) return;
    this.P.cameraAccent?.({ push: this.wide ? 0.8 : 0.5, fov: this.wide ? -3.5 : -2, nod: 0.015, seconds: 0.45, strength: clamp(k, 0, 1) * 1.3 });
  }
  private refused = -9;
  refuse(why: string) {
    if (this.s.ctx.time - this.refused < 0.8) return;
    this.refused = this.s.ctx.time;
    this.sound('back', undefined, 0.5); this.rumble(0.1, 70); this.ui.deny();
    if (!this.ui.shouting) this.ui.shout('', why, '#fff', 1.1);
  }
  react(good: boolean, big = false) {
    for (const m of this.mates) if (good ? big || this.rng() < 0.6 : big && this.rng() < 0.5) { if (good) m.gesture(big ? 'cheer_jump' : 'clap', 'cheer', 1.5); else m.gesture('gasp', 'idle', 1); }
    if (good) this.sound(big ? 'cheer' : 'applause', undefined, big ? 0.55 : 0.3);
  }

  get locked() { return this.held; }
  hold(yaw: number) {
    if (this.P.vehicle || this.P.dead) return false;
    if (!this.held) {
      if (this.P.mode !== 'foot') return false;
      const was = dropHome();
      this.P.setLocked(true); this.held = true; this.poseYaw = was?.yaw ?? this.P.yaw; this.hop = 0; this.offset.set(0, 0);
      this.real = canSteer(this.P);
      this.body = this.real ? steer(this.P, this.accel) : null;
    }
    this.turnTo(yaw);
    return true;
  }
  wantYaw = 0;
  real = false;
  body: Steer | null = null;
  accel = 45;
  turnTo(yaw: number) { this.wantYaw = yaw; this.body?.face(yaw); }
  raise(h: number) { this.hop = h; this.body?.lift(h); }
  get feet(): Readonly<V3> { return this.body?.drawn ?? this.P.position; }
  pose(a: Anim, speed?: number) {
    if (!this.held || this.P.dead) return;
    if (this.real) this.body?.pose(a === 'idle' || a === 'run' || a === 'sprint' ? null : a, speed);
    else this.P.character.play(a, speed);
  }
  release() {
    if (!this.held) return;
    const P = this.P;
    if (this.camOn) {
      P.focusCamera?.(null);
      if (P.cameraShotActive) P.cameraShot?.(null, { blend: this.wide ? 0.9 : 0.55 });
    }
    this.held = false; this.camOn = false;
    P.character.oneShot?.(null);
    P.setLocked(false);
    if (!this.real) comeHome(this.s.ctx, this.offset.x, this.hop, this.offset.y, this.poseYaw);
    this.body = null; this.real = false;
    this.hop = 0; this.offset.set(0, 0);
  }
  act(a: Anim, fallback: Anim | null, secs: number, upper?: boolean) {
    if (this.P.dead) return;
    if (!this.P.character.oneShot?.(a, { seconds: secs, upper }) && fallback) this.pose(fallback);
  }
  private music(v: number | null) { this.s.ctx.services.audio?.setIntensity?.(v, v === null ? undefined : 'drive'); }
  intensity() { return 0.4 + 0.4 * clamp(this.score / this.ladder.gold, 0, 1); }
  private beat = 0;
  async relocate(at: XZ, yaw: number) {
    if (dist(at, this.s.here) > 12) {
      this.fading = true;
      await this.s.hud.fade(1, 0.2);
      if (this.s.live) await this.s.teleport(at, yaw);
      this.fading = false;
      void this.s.hud.fade(0, 0.3);
    } else await this.s.teleport(at, yaw);
  }

  actions: readonly Action[] = ['interact', 'jump'];
  trigger?: Trigger;
  private tap() { return this.held && (this.actions.some((a) => this.s.ctx.input.pressed(a)) || !!this.trigger?.pressed()); }
  pressed() { return this.tap(); }
  tapped() { return this.buffer.take(); }
  down() { return this.actions.some((a) => this.s.ctx.input.held(a)) || !!this.trigger?.held(); }

  aimView(from: V3, to: V3) {
    if (!this.held) return;
    this.camPos.set(from.x, from.y, from.z); this.camLook.set(to.x, to.y, to.z);
    this.placeEye();
    if (this.camOn) return;
    this.camOn = true; this.focusT = 0;
    const P = this.P;
    P.focusCamera?.(() => this.camLook, { seconds: 20 });
    P.cameraShot?.(this.follow, { blend: this.wide ? 0.9 : 0.5 });
  }
  wide = false;
  private placeEye() {
    const p = this.P.position, head = this.tmp.set(p.x, p.y + 1.5, p.z), d = this.ray.copy(this.camPos).sub(head), len = d.length();
    d.divideScalar(len || 1);
    const hit = len > 0.5 && !this.wide ? this.s.ctx.physics.raycast(head, d, len, GROUP.static | GROUP.ground) : null;
    this.eye.copy(head).addScaledVector(d, hit ? Math.max(0.8, hit.dist - 0.3) : len);
  }
  private frameView(dt: number) {
    const P = this.P, cam = this.s.ctx.camera, o = P.character?.object;
    if (this.real) {
      if (!this.body?.active && !P.dead) { const b = steer(P, this.accel); if (b) { this.body = b; b.face(this.wantYaw); } }
    } else if (this.held && o && !P.dead) {
      this.poseYaw = wrapAngle(this.poseYaw + wrapAngle(this.wantYaw - this.poseYaw) * Math.min(1, dt * 14));
      o.rotation.set(0, this.poseYaw, 0);
      o.position.set(P.position.x + this.offset.x, P.position.y + this.hop, P.position.z + this.offset.y);
    }
    if (this.camOn && this.held && (this.focusT += dt) > 15) { this.focusT = 0; P.focusCamera?.(() => this.camLook, { seconds: 20 }); }
    if (P.cameraShot) return;
    this.camW = clamp(this.camW + (this.camOn ? dt * (this.wide ? 1.2 : 2.4) : -dt * (this.wide ? 1.3 : 2)), 0, 1);
    if (P.dead || this.camW <= 0) return;
    this.q.setFromRotationMatrix(this.m4.lookAt(this.eye, this.camLook, THREE.Object3D.DEFAULT_UP));
    const e = this.camW * this.camW * (3 - 2 * this.camW);
    cam.position.lerp(this.eye, e); cam.quaternion.slerp(this.q, e);
    cam.updateMatrixWorld();
  }
  behind(target: V3, back: number, up: number, side: number, lift: number) {
    const p = this.P.position, dx = target.x - p.x, dz = target.z - p.z, l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l;
    this.aimView({ x: p.x - ux * back - uz * side, y: p.y + up, z: p.z - uz * back + ux * side }, { x: target.x, y: target.y + lift, z: target.z });
  }
  face(t: V3) { return yawFromDir(t.x - this.P.position.x, t.z - this.P.position.z); }
  screen(v: V3) { const q = this.tmp.set(v.x, v.y, v.z).project(this.s.ctx.camera); return { x: (q.x + 1) / 2, y: (1 - q.y) / 2, on: q.z < 1 && Math.abs(q.x) < 0.95 && Math.abs(q.y) < 0.95 }; }
}

watchPastimes(Stage.prototype);
