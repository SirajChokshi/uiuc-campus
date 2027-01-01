import * as THREE from 'three/webgpu';
import type { Road } from '../../core/data.ts';
import type { Interaction } from '../../core/interactions.ts';
import { GROUP, groups, RAPIER } from '../../core/physics.ts';
import { defineModule, type Ctx } from '../../core/types.ts';
import type {} from '../activities/api.ts';
import { claimTurn, waits } from '../activities/nhome/turns.ts';
import { BoardSound } from '../audio/gamefx/board.ts';
import type { Anim } from '../characters/api.ts';
import type { FxEmitter } from '../fx/api.ts';
import type { DrivenBody, PlayerDriver } from '../player/api.ts';
import type { SkateService, SkateSession } from './api.ts';
import { Board } from './board.ts';
import { Meetings } from './bugactors/crowd.ts';
import { readBoard } from './controls/stick.ts';
import { BoardKeys } from './keys-skate/board-keys.ts';
import { teachRiding } from './keys-skate/hints.ts';
import { inTransit } from '../../core/seamless/lock.ts';
import type { Probe } from './ledges.ts';
import { fallFor, fetches, LONGEST } from './ntrap/fetch.ts';
import { nudge } from './ntrap/toe.ts';
import { Poser, type Stance } from './pose.ts';
import { Readout, type Hint, type View } from './readout.ts';
import { Rehearsal } from './rehearse.ts';
import { clamp, damp, mix, smooth, wrap } from './ride.ts';
import { Skater, type SkateEvent } from './skater.ts';
import type { SkateSound } from './sound.ts';
import { squaredUp } from '../hud/move-action/fight.ts';
import { Teaching } from './teach.ts';
import { classify, WINDOW } from './tricks.ts';
import { actFor, LooseBoard, type Act, type Fall } from './tumble.ts';

const SOLID = groups(GROUP.player, GROUP.ground | GROUP.static | GROUP.prop);
const NO_GRIND = /tree|hedge|shrub|bush|plant|\bbin\b|trash|dumpster|hydrant|bollard|lamp|pole|signal|sign|statue|sculpture|art|kiosk|phone|mailbox|cabinet|charger|drinking|rack|picnic|table|interior|home|glass|vehicle|car\b/i;
const STAIRS = /stair|step|ramp|building|landmark|hero|entrance|stoop|porch/i;
const METAL = /rail|fence|guard|barrier|pipe|steel|metal/i;
const DOWN = { x: 0, y: -1, z: 0 };
const isSteps = (r: Road) => r.kind === 'steps';
const fx = (yaw: number) => -Math.sin(yaw), fz = (yaw: number) => -Math.cos(yaw);
const KEYS: Hint[] = [
  [['W'], ['LS ↑'], 'Push'], [['Shift'], ['B'], 'Push harder'],
  [['Space'], ['A'], 'Ollie, hold for height'], [['S'], ['LS ↓'], 'Brake'],
  [['E'], ['X'], 'Flip in the air'], [['E'], ['X'], 'Hold to manual'],
  [['E'], ['X'], 'Grind a curb or ledge'], [['A', 'D'], ['LS'], 'Spin in the air'],
  [['Shift'], ['B'], 'Grab in the air'], [['B'], ['RB'], 'Get off'],
];
const FIRST: Hint[] = [[['B'], ['RB'], 'Hop on your skateboard', 'Get around campus faster']];
const AGAIN: Hint[] = [[['B'], ['RB'], 'Hop on your skateboard']];
const ROUGH = /grass|turf|lawn|mulch|sand|soil|lea|moss|snow|field|meadow|dirt|gravel|ballast|earth|mud/;
const STANCE: Stance = { deck: 0.1, tilt: 0, lift: 0, across: 0, bank: 0, twist: 0, turned: 0, stepping: true, roll: 0, speed: 0, push: -1, pushW: 0, brake: 0, crouch: 0, air: 0, tuck: 0, balance: 0, wobble: 0, lean: 0, cheer: 0, flick: 0, grab: 0, grabSide: 1, fakie: false };

const OUT = 0.3, DROP = 0.15, STEP_ON = 0.3;
const swing = (off: number, dt: number, rate: number, most: number) => off - clamp(off * damp(rate, dt), -most * dt, most * dt);

class Skate implements SkateService, PlayerDriver {
  quiet = false;
  held = false;
  private bans: { why: string }[] = [];
  readonly combo = { points: 0, count: 0 };
  private ctx: Ctx;
  private s: Skater;
  private b: DrivenBody | null = null;
  private board: Board | null = null;
  private rehearsal: Rehearsal | null = null;
  private soon: number;
  private poser: Poser | null = null;
  private sound: SkateSound;
  private ui: Readout;
  private keys: BoardKeys | null;
  private teaching: Teaching | null;
  private teachIn = 0;
  private wait = 0;
  private offs: (() => void)[] = [];
  private ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { ...DOWN });
  private level = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 });
  private hit: RAPIER.Collider | null = null;
  private hitNy = 1;
  private exit: Interaction = { action: 'vehicle', at: null, priority: -5, label: 'Get off skateboard', enabled: () => !!this.b && !this.held && !this.session && this.s.phase === 'roll' && (this.onFor < 4 || this.s.ride.speed < 0.8), run: () => this.dismount() };
  private claimed = false;
  private keep: Interaction[] = [
    { label: '', at: null, priority: 0.5, run: () => {}, enabled: () => this.s.phase === 'roll' && this.s.ride.speed > 2.5 },
    { label: '', at: null, priority: 3, run: () => {}, enabled: () => !!this.b && this.s.phase !== 'bail' && (this.s.busy || this.s.combo.count > 0) },
  ];
  private result: (View & { until: number }) | null = null;
  private view: View = { tone: 'live', head: '', score: 0, mult: 1, lines: [], bar: 1, foot: '' };
  private sparks: FxEmitter | null = null;
  private sparkAt = { x: 0, y: 0, z: 0 };
  private leaving = false;
  private slog = 0;
  private crowd = { avoid: 0, hit: 0 };
  private meetings = new Meetings((ped, speed, dx, dz, glance) => this.ctx.events.emit('skate:collide', { ped, speed, dx, dz, glance }));
  private metal = false;

  private st: Stance = { ...STANCE };
  private easeY = 0;
  private easeYaw = 0;
  private lastY = 0;
  private lastGround = true;
  private turns = 0;
  private away = -1;
  private back = 1;
  private gap = { x: 0, y: 0, z: 0, yaw: 0, roll: 0, turn: new THREE.Quaternion() };
  private owe = { x: 0, y: 0, z: 0, t: 0 };
  private easeX = 0;
  private easeZ = 0;
  private chest = 0;
  private mountYaw = 0;
  private turnedUp = false;
  private fading = 0;
  private no = 0;
  private nod = 0;
  private pump = -1;
  private latch = false;
  private yaw = 0;
  private spin = 0;
  private onFor = 0;
  private loose = new LooseBoard();
  private act: Act = { clips: [], face: 0, seconds: 0 };
  private face = 0;
  private stood = 0;
  private acted = 0;
  private soaked = false;
  private lot = {
    ground: (x: number, top: number, z: number, d: number) => this.ground(x, top, z, d),
    blocked: (x: number, y: number, z: number, dx: number, dz: number, d: number) => !!this.ctx.physics.raycast({ x, y, z }, { x: dx, y: 0, z: dz }, d, GROUP.ground | GROUP.static | GROUP.prop | GROUP.vehicle),
  };
  private steps?: boolean;
  private grabbed = false;
  private rng: () => number;
  private base = new THREE.Vector3();
  private get P() { return this.ctx.services.player; }

  constructor(ctx: Ctx) {
    this.ctx = ctx;
    this.rng = ctx.rng('skate');
    const ph = ctx.physics;
    const probe: Probe = {
      height: (x, z, top, depth) => {
        const o = this.ray.origin; o.x = x; o.y = top; o.z = z;
        const h = ph.world.castRayAndGetNormal(this.ray, depth, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, SOLID, this.b?.collider);
        if (!h) { this.hit = null; return NaN; }
        this.hit = h.collider; this.hitNy = Math.abs(h.normal.y);
        return top - h.timeOfImpact;
      },
      grindable: () => {
        const c = this.hit;
        if (!c || c === ph.ground || c.parent() || this.hitNy < 0.93) return false;
        const kind = ph.tagOf(c)?.kind ?? '';
        if (NO_GRIND.test(kind)) return false;
        this.metal = METAL.test(kind);
        return true;
      },
      face: (x, y, z, dx, dz, max) => {
        const R = this.level, o = R.origin, d = R.dir;
        o.x = x; o.y = y; o.z = z; d.x = dx; d.z = dz;
        const h = ph.world.castRayAndGetNormal(R, max, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, SOLID, this.b?.collider);
        if (!h || h.collider === ph.ground) return null;
        const n = Math.hypot(h.normal.x, h.normal.z);
        if (n < 0.7) return null;
        const s = (h.normal.x * dx + h.normal.z * dz > 0 ? -1 : 1) / n;
        return { d: h.timeOfImpact, nx: h.normal.x * s, nz: h.normal.z * s };
      },
    };
    this.s = new Skater({
      probe,
      ramps: () => !!this.hit && this.hit !== ph.ground && this.hitNy < 0.98 && STAIRS.test(ph.tagOf(this.hit)?.kind ?? ''),
      steps: (x, z) => (this.steps ??= (ctx.data.roads ?? []).some(isSteps)) && !(this.b && this.b.feet.y < ctx.geo.height(x, z) - 1.5) && ctx.geo.roadsNear(x, z, 1.5, isSteps).length > 0,
      people: (x, y, z, dx, dz, speed) => this.people(x, y, z, dx, dz, speed),
    }, (e) => this.on(e));
    this.teaching = ctx.state.flags['skate.rides'] || ctx.config.params.has('nohints') ? null : new Teaching(Number(ctx.state.flags['controls.skateboard'] ?? 0));
    this.soon = ctx.state.flags['skate.rides'] && !ctx.config.capture ? 5 : -1;
    this.sound = new BoardSound(ctx.services.audio, ctx.rng('skate.sound'));
    this.ui = new Readout(ctx.ui);
    teachRiding(this, KEYS, FIRST, AGAIN);
    this.keys = ctx.input.controls ? new BoardKeys(ctx.input, ctx.interactions, this.keep, ctx.canvas) : null;
  }
  get riding() { return !!this.b; }
  get phase() { return this.s.phase; }
  get speed() { return this.b ? this.s.ride.speed : 0; }

  private listen() {
    const ev = this.ctx.events, off = () => this.leave(true), o = this.offs;
    o.push(ev.on('player:mode', ({ mode }) => { if (mode !== 'foot') off(); }), ev.on('player:teleport', off), ev.on('player:died', off),
      ev.on('player:damaged', ({ amount }) => { if (amount >= 5 && this.b) this.s.bail(this.b, 'hit', amount > 12); }),
      ev.on('interior:enter', off), ev.on('home:enter', off), ev.on('police:busted', off), ev.on('player:knocked', off),
      this.ctx.interactions.add(this.exit));
    for (const k of this.keep) o.push(this.ctx.interactions.add(k));
  }

  private get canRide() {
    const S = this.ctx.services, P = S.player;
    return !!P && P.mode === 'foot' && !P.dead && !P.vehicle && !S.interiors?.inside && !S.homes?.current && !S.homes?.busy;
  }

  mount() {
    if (this.b) return true;
    const P = this.P;
    if (!this.canRide || this.bans.length) return false;
    const sp = Math.hypot(P.velocity.x, P.velocity.z), was = P.yaw, I = this.ctx.input;
    const b = P.lendBody?.(this);
    if (!b) return false;
    this.b = b;
    const yaw = sp > 1.5 ? Math.atan2(-P.velocity.x, -P.velocity.z) : P.cameraYaw;
    I.latches?.ride(false);
    Object.assign(this.s.input, { push: 0, brake: 0, steer: 0, hard: false, ollie: false, manual: I.held('interact') || I.held('walk'), grab: false });
    this.s.start(b, yaw, sp > 1.5 ? Math.max(sp, 3) : 0);
    if (this.s.surface.kind === 'water') { this.s.stop(); this.b = null; P.lendBody!(null); return false; }
    b.yaw = yaw;
    this.yaw = yaw; this.spin = 0; this.turns = this.s.turns;
    this.easeY = this.easeX = this.easeZ = this.chest = this.owe.x = this.owe.y = this.owe.z = this.owe.t = 0; this.turnedUp = false; this.back = 1; this.mountYaw = was; this.easeYaw = wrap(was - yaw); this.lastY = b.feet.y; this.lastGround = true;
    this.onFor = 0; this.wait = 0; this.leaving = false; this.claimed = I.held('interact'); this.result = null;
    this.keys?.mount();
    this.latch = this.grabbed = false; this.no = this.nod = 0; this.pump = -1; this.away = -1;
    Object.assign(this.st, STANCE, { crouch: 0.5 });
    this.s.soak = 0.45;

    this.soon = -1; this.rehearsal?.end();
    const B = this.makeBoard();
    B.root.scale.setScalar(1);
    this.ctx.scene.add(B.root, B.shadow);
    if (this.poser?.character !== P.character) { this.poser?.unhook(); this.poser = new Poser(P.character); }
    const C = P.character;
    C.oneShot?.(null);
    C.lookAt?.(null);
    C.steer?.(null);
    if (this.poser.ok) b.play('idle');
    else { C.fitRide?.({ hand: [0.19, 1.0, -0.17] }); b.play('ride_stand'); }
    this.sound.mount();
    this.ctx.input.rumble(0.15, 60);
    this.draw(0);

    this.ui.hideKeys();
    if (!this.session) {
      const f = this.ctx.state.flags, n = Number(f['skate.rides'] ?? 0);
      f['skate.rides'] = n + 1;
      if (n < 3 || this.ctx.config.params.has('skatekeys')) this.ui.hint(KEYS, n ? 9 : 16, I.usingPad);
    }
    this.teaching = null;
    this.listen();
    this.ctx.events.emit('skate:mount', {});
    return true;
  }

  private makeBoard() {
    const c = this.ctx.config;
    return (this.board ??= new Board(c.quality !== 'low', this.ctx.assets, c.params.get('skate') !== 'procedural'));
  }

  private rehearse() {
    const B = this.makeBoard();
    if (!this.ctx.config.capture) this.rehearsal ??= new Rehearsal(this.ctx.scene, this.ctx.camera, [B.root, B.shadow]);
  }

  private refuse(why: string) {
    this.sound.refuse();
    this.ctx.input.rumble(0.12, 70);
    if (this.b) this.no = 1;
    if (why) this.ctx.services.hud?.toast(why, 1.8);
  }

  private refused() {
    const S = this.ctx.services, P = S.player;
    if (!P || P.dead || P.mode !== 'foot' || P.vehicle) return;
    if (this.forbidden) this.refuse(this.forbidden);
    else if (S.interiors?.inside || S.homes?.current) this.refuse('No skating indoors');
    else if (/water/.test(S.world?.surfaceAt(P.position.x, P.position.z, P.position.y) ?? '')) this.refuse("Can't skate in water");
    else this.refuse("Can't skate right now");
  }

  dismount(opts?: { stop?: boolean }) {
    if (this.b && opts?.stop) { this.b.vel.x = this.b.vel.z = 0; }
    this.leave(false);
  }
  forbid(why: string) {
    const ban = { why: why || "Can't skate right now" };
    this.bans.push(ban);
    this.leave(false);
    return () => { this.bans = this.bans.filter((q) => q !== ban); };
  }
  get forbidden() { return this.bans[this.bans.length - 1]?.why ?? null; }
  get session() { return this.s.combo.session; }
  set session(r: SkateSession | null) { this.s.combo.session = r; }
  bank() {
    return this.b && this.s.phase !== 'bail' ? this.s.cashIn(this.b) : 0;
  }
  private leave(cut: boolean) {
    if (!this.b) return;
    this.P.lendBody?.(null);
    this.finish(cut);
  }

  lost() { this.finish(true); }

  private finish(cut: boolean) {
    if (!this.b) return;
    const bailed = this.s.phase === 'bail';
    this.b = null; this.turnedUp = false; if (this.poser) this.poser.touch = null;
    for (const off of this.offs) off();
    this.offs.length = 0;
    this.held = false;
    this.s.stop();
    this.sync();
    this.clearSparks();
    const B = this.board!;
    const o = this.P.character.object;
    if (cut) this.stow();
    else {
      const g = this.gap;
      this.away = 0;
      g.x = B.root.position.x - o.position.x; g.y = B.root.position.y - o.position.y; g.z = B.root.position.z - o.position.z;
      g.turn.copy(B.root.quaternion);
      if (bailed) this.st.turned = wrap(this.stood - o.rotation.y);
      Object.assign(this.st, { cheer: 0, flick: 0, pushW: 0, stepping: !bailed });
    }
    B.shadow.removeFromParent();
    this.sound.off(cut);
    this.fading = cut ? 0 : 2;
    this.ui.hideKeys();
    const C = this.P.character;
    C.oneShot?.(null);
    if (this.poser && !this.poser.ok) C.fitRide?.(null);
    if (cut && this.poser) { this.poser.weight = 0; this.poser.unhook(); }
    this.ctx.events.emit('skate:dismount', {});
  }

  private stow() { this.away = -1; this.board?.root.removeFromParent(); this.board?.shadow.removeFromParent(); }

  step(dt: number, b: DrivenBody) {
    const s = this.s, o = this.owe, settles = s.settles;
    this.easeX = clamp(this.easeX - o.x, -0.5, 0.5); this.easeY = clamp(this.easeY - o.y, -0.5, 0.5); this.easeZ = clamp(this.easeZ - o.z, -0.5, 0.5); o.x = o.y = o.z = 0;
    s.step(dt, b);
    if (s.settles !== settles) { Object.assign(o, s.settled); o.t = 0.1; }
  }

  private people(x: number, y: number, z: number, dx: number, dz: number, speed: number) {
    const peds = this.ctx.services.pedestrians;
    if (!peds || speed < 1) { this.crowd.avoid = this.crowd.hit = 0; return this.crowd; }
    return this.meetings.look(peds.near(x, z, 1.5 + speed * 0.7), x, y, z, dx, dz, speed, !!this.session?.dodge, this.s.phase === 'air');
  }

  private length = (name: Anim) => this.ctx.services.characters?.clipInfo?.(name)?.duration ?? 0;

  private on(e: SkateEvent) {
    const s = this.s, b = this.b, P = this.P, ev = this.ctx.events, FX = this.ctx.services.fx, g = s.surface.kind, I = this.ctx.input;
    const at = b?.feet ?? P.position, v = s.ride.speed;
    const puff = (n: number, k = 0.4, up = 0.05) => FX?.burst('dust', { x: at.x, y: at.y + up, z: at.z }, { count: n, scale: k * 0.45, velocity: { x: fx(s.ride.yaw) * v * 0.3, y: 0, z: fz(s.ride.yaw) * v * 0.3 } });
    const soft = g === 'loose' || g === 'soft';
    switch (e.t) {
      case 'push':
        this.sound.push(g);
        if (g === 'loose') puff(2, 0.25);
        break;
      case 'pop':
        this.sound.pop(e.full);
        I.rumble(0.12, 50);
        if (soft) puff(3, 0.3);
        break;
      case 'flip': this.sound.flip(!!e.flip.grab); this.ui.bump(); break;
      case 'catch': this.sound.catch(); this.nod = 0.5; I.rumble(0.1, 40); break;
      case 'lip': this.sound.lip(); I.rumble(0.2, 70); b?.dip(0.4); break;
      case 'bump': this.sound.bump(e.force); I.rumble(clamp(e.force / 8, 0.15, 0.45), 90); if (e.force > 3) P.shake(0.08); break;
      case 'manual': this.sound.manual(); this.ui.bump(); break;
      case 'warn': this.sound.warn(); I.rumble(0.2, 120); break;
      case 'refuse': this.refuse(e.why); break;
      case 'land': {
        const k = clamp((e.impact - 4) / 12);
        this.sound.land(g, e.impact, v);
        I.rumble(0.12 + k * 0.45, 70 + k * 80);
        if (e.impact > 8) b?.dip(0.6 + k * 2);
        if (e.sketchy) { this.sound.sketchy(); I.rumble(0.35, 160); b?.dip(0.7); }
        if (e.impact > 7.5 || soft) puff(Math.round((soft ? 5 : 3) + k * 6), 0.3 + k * 0.25);
        break;
      }
      case 'grind':
        this.clearSparks();
        if (e.on) {
          this.sound.lock(this.metal);
          I.rumble(0.3, 120);
          this.nod = 0.6;
          Object.assign(this.sparkAt, at);
          const across = !!s.grind?.across, back = { x: -fx(s.ride.yaw), y: 0.6, z: -fz(s.ride.yaw) };
          if (!across) FX?.burst('sparks', at, { count: 8, scale: 0.45, dir: back });
          this.sparks = FX?.emit(across ? 'dust' : 'sparks', () => this.sparkAt, { rate: across ? 6 : 45, scale: across ? 0.16 : 0.45, dir: back }) ?? null;
        } else this.sound.end();
        break;
      case 'trick':
        this.ui.bump();
        this.result = null;
        this.sync();
        ev.emit('skate:trick', { name: e.done.name, points: e.done.points, x: at.x, z: at.z, ...classify(e.done.name) });
        break;
      case 'bank': {
        const f = this.ctx.state.flags, best = Number(f['skate.best'] ?? 0), judged = !!this.session, top = !judged && e.points > best, peds = this.ctx.services.pedestrians;
        if (top) f['skate.best'] = e.points;
        if (!judged) f['skate.total'] = Number(f['skate.total'] ?? 0) + e.points;
        this.result = { tone: 'banked', head: e.count > 1 ? `${e.count} trick combo` : 'Landed', score: e.points, mult: 1, lines: [], bar: 0, foot: top && best > 0 ? 'New best' : '', until: this.ctx.time + (e.count > 1 ? 2.2 : 1.3) };
        this.ui.bump();
        this.sound.bank(e.count, e.count >= 4 && (peds?.near(at.x, at.z, 25).length ?? 0) > 0);
        if (e.count > 1) I.rumble(Math.min(0.4, 0.1 + e.count * 0.05), 100);
        if (e.count >= 3) { this.pump = 0; P.cameraAccent?.({ fov: 2 + Math.min(3, e.count * 0.5), seconds: 0.8 }); }
        this.sync();
        ev.emit('skate:combo', { points: e.points, count: e.count });
        break;
      }
      case 'bail': {
        const lost = this.combo.points;
        this.clearSparks();
        this.result = { tone: 'lost', head: e.reason === 'person' ? 'Sorry!' : e.reason === 'water' ? 'Splash' : 'Wipeout', score: 0, mult: 1, lines: [], bar: 0, foot: lost > 0 ? `${lost.toLocaleString('en-US')} lost` : '', until: this.ctx.time + 1.6 };
        this.ui.bump();
        this.sync();
        this.sound.bail(e.hard, e.reason === 'water');
        I.rumble(e.hard ? 0.6 : 0.3, e.hard ? 260 : 120);
        if (e.reason === 'water') FX?.burst('splash', at, { count: 14, scale: 0.8 });
        else puff(e.hard ? 4 : 2, e.hard ? 0.4 : 0.3);
        P.shake(e.hard ? 0.22 : 0.08);
        b?.dip(e.hard ? 2 : 0.8);
        this.pump = -1;
        this.tumble(e.reason);
        ev.emit('skate:bail', { x: at.x, z: at.z, reason: e.reason });
        break;
      }
      case 'recover': {
        P.character.oneShot?.(null);
        const ok = !!this.poser?.ok;
        b?.play(ok ? 'idle' : 'ride_stand');
        const B = this.board!, G = this.gap, p = B.root.position;
        G.x = p.x - at.x; G.y = p.y - at.y; G.z = p.z - at.z; G.yaw = wrap(B.root.rotation.y - s.ride.yaw); G.roll = wrap(this.loose.roll); if (this.poser) this.poser.touch = null;
        this.back = Math.hypot(G.x, G.y, G.z, G.yaw, G.roll) > 0.03 ? 0 : 1;
        this.easeX = this.easeY = this.easeZ = this.owe.x = this.owe.y = this.owe.z = this.s.swung = 0;
        this.yaw = s.ride.yaw; this.spin = 0; this.turns = s.turns; this.lastY = at.y; this.lastGround = true;
        Object.assign(this.st, STANCE, { crouch: 0.6, fakie: s.fakie });
        if (ok) { this.easeYaw = 0; this.chest = wrap(this.face - (s.ride.yaw - Math.PI / 2)); this.turnedUp = true; }
        else this.easeYaw = wrap(this.face - s.ride.yaw);
        this.s.soak = 0.6;
        this.sound.manual();
        if (g === 'water') this.leaving = true;
        break;
      }
      case 'stairs': this.leaving = true; break;
      default: { const never: never = e; return never; }
    }
  }

  private tumble(reason: string) {
    if (!this.b) return;
    const s = this.s, C = this.P.character, B = this.board!, posed = !!this.poser?.ok;
    this.stood = wrap(this.yaw + this.spin + this.easeYaw);
    const chest = posed ? wrap(this.stood + (s.bailFakie ? Math.PI / 2 : -Math.PI / 2)) : C.object.rotation.y;
    const f: Fall = { reason, hard: s.hardBail, back: s.thrownBack, speed: s.bailSpeed, seconds: s.bailFor, yaw: s.ride.yaw, chest };
    const toes = wrap(chest - s.ride.yaw) >= 0 ? 1 : -1;
    const side = posed ? toes : this.rng() < 0.5 ? -1 : 1;
    if (fetches(f)) {
      this.act = fallFor(f, this.length, posed);
      s.fetch.begin(this.base, B.root.rotation.y, f, side, this.act, this.lot);
      s.bailFor = LONGEST; this.loose.roll = 0;
      if (this.poser) this.poser.touch = (rig, lag, size) => nudge(rig as never, s.fetch.on ? s.fetch.flick : 0, Math.hypot(s.fetch.x - this.base.x, s.fetch.z - this.base.z), lag, size);
    } else {
      this.loose.launch(this.base, B.root.rotation.y, f, side);
      this.act = actFor(f, this.length, posed);
      s.bailFor = this.act.seconds;
    }
    this.face = chest; this.acted = 0; this.soaked = reason === 'water'; this.turnedUp = false;
    Object.assign(this.st, { stepping: false, flick: 0, hop: 0 });
    this.b.play('idle');
    const from = s.thrownBack ? 1 : -1;
    C.impact?.({ x: this.base.x + fx(s.ride.yaw) * from, y: this.base.y + 1, z: this.base.z + fz(s.ride.yaw) * from }, 0.3);
    this.perform(0);
  }

  private perform(t: number) {
    const C = this.P.character, c = this.act.clips;
    while (this.acted < c.length && c[this.acted].at <= t) {
      const k = c[this.acted++];
      if (c.length > 1) this.b?.play(this.acted < c.length ? k.name : 'idle');
      if (!C.oneShot?.(k.name, { seconds: k.seconds, upper: false })) this.b?.play(k.name);
    }
  }

  private clearSparks() { this.sparks?.stop(); this.sparks = null; }

  private sync() {
    const c = this.s.combo;
    this.combo.count = c.count;
    this.combo.points = c.total;
  }

  update(dt: number) {
    const { input: I, interactions } = this.ctx;
    const was = this.b;
    if (!was) {
      if (I.pressed('skateboard')) { if (this.P.mode === 'foot' && !this.mount()) { if (this.P.grounded === false && this.canRide && !this.bans.length) this.wait = 0.7; else this.refused(); } }
      else if (inTransit(this.ctx)) this.wait = 0;
      else if (this.wait > 0 && ((this.wait -= dt) <= 0 || this.P.grounded !== false)) { this.wait = 0; if (!this.mount()) this.refused(); }
      if (this.teaching && (this.teachIn += dt) >= 0.25) { this.teach(this.teachIn); this.teachIn = 0; }
      if (!this.b) {
        if (this.soon >= 0 && (this.soon -= dt) < 0) { if (this.canRide) this.rehearse(); else this.soon = 2; }
        if (this.rehearsal && !this.rehearsal.done) { if (this.canRide) this.rehearsal.update(dt, this.board!.loaded); else this.rehearsal.end(); }
        if (this.fading > 0) { this.fading -= dt; if (this.fading > 0) this.sound.fade(dt); else { this.fading = 0; this.sound.stop(); } }
        if (this.result || this.ui.busy) this.showScore(dt);
        return;
      }
    }
    if (!this.canRide || this.leaving) { this.leave(!this.canRide); return; }
    const s = this.s, b = this.b!, i = s.input;
    this.onFor += dt;
    if (was && I.pressed('skateboard')) {
      if (!this.held) { this.leave(false); return; }
      this.refuse('');
    }
    if (!this.held && I.pressed('vehicle') && !interactions.active.some((p) => p.action === 'vehicle')) { this.leave(false); return; }
    if (this.held || inTransit(this.ctx)) {
      Object.assign(i, { push: 0, brake: 0, steer: 0, hard: false, ollie: false, manual: false, grab: false });
      if (s.phase === 'roll') s.ride.speed = 0;
    } else {
      readBoard(I, i);
    }
    i.analog = I.usingPad;
    I.latches?.ride(s.phase === 'air');
    if (!I.usingPad || (i.push < 0.1 && i.brake < 0.1 && Math.abs(i.steer) < 0.1 && s.phase !== 'air')) this.latch = false;
    else if (I.pressed('sprint') && s.phase !== 'air') this.latch = true;
    i.hard = I.held('sprint') || this.latch;
    const grabs = !!this.keys?.grabs(dt, s, this.held) || I.pressed('sprint');
    if (s.phase !== 'air') this.grabbed = false; else if (grabs) this.grabbed = true;
    i.grab = this.grabbed;
    i.ollie = I.held('jump');
    if (I.pressed('jump') && !this.held) s.pressOllie();
    if (this.grabbed && grabs && !s.flip) s.pressTrick(b);
    const pressedE = I.pressed('interact');
    if (pressedE) this.claimed = interactions.active.some((p) => p.action === 'interact' && !this.keep.includes(p.item));
    i.manual = (I.held('interact') && !this.claimed) || I.held('walk');
    if (this.held) i.manual = false;
    else if (pressedE && !this.claimed) s.pressTrick(b);
    this.keys?.tricks(s, b, this.held || (pressedE && !this.claimed));

    const g = s.phase === 'roll' || s.phase === 'manual';
    if (g && i.push > 0.3 && s.surface.kind === 'soft' && (this.slog += dt) > 2.5) {
      this.slog = -1e9;
      const f = this.ctx.state.flags;
      if (!f['skate.grass'] && !this.quiet) { f['skate.grass'] = true; this.ctx.services.hud?.toast('Grass slows the board. Pavement rolls faster.', 3.5); }
    }
    this.sound.update(dt, s.surface.kind, s.surfaceKey, s.ride.speed, g, s.phase === 'grind', g ? Math.max(s.ride.braking * 0.7, s.slide * 1.6, smooth(7, 11, s.ride.speed) * smooth(0.6, 1, Math.abs(s.lean)) * 0.3) : 0, this.metal);
    if (this.sparks) this.sparks.strength = clamp(s.ride.speed / 7, 0.3, 1.4);
    this.showScore(dt);
  }

  private teach(dt: number) {
    const T = this.teaching!, S = this.ctx.services, I = this.ctx.input, P = S.player;
    if (squaredUp(S)) { T.update(dt, false); if (this.ui.hinting) this.ui.hideKeys(); return; }
    if (!P || I.blocked || !this.canRide || this.bans.length || P.cameraShotActive || S.activities?.active || S.activities?.objective || (S.police?.level ?? 0) > 0) { T.update(dt, false); if (this.ui.hinting) this.ui.hideKeys(); return; }
    let ideal = true;
    if (!T.showing && T.due(dt) && waits(this.ctx, 'skate')) return;
    if (T.due(dt)) {
      const g = S.world?.surfaceAt(P.position.x, P.position.z, P.position.y) ?? '';
      if (P.performing || /water/.test(g) || (!T.first && (P.cameraFocused || this.ui.crowded))) { T.update(dt, false); if (this.ui.hinting) this.ui.hideKeys(); return; }
      ideal = !ROUGH.test(g) && Math.hypot(P.velocity.x, P.velocity.z) > 1;
    }
    const was = T.shown;
    if (!T.update(dt, true, ideal)) return;
    if (T.showing) { claimTurn(this.ctx, 'skate'); this.rehearse(); this.ui.hint(T.first ? FIRST : AGAIN, 10, I.usingPad); return; }
    this.ui.hideKeys();
    if (T.shown !== was) this.ctx.state.flags['controls.skateboard'] = T.shown;
  }

  private showScore(dt: number) {
    const s = this.s, c = s.combo, pad = this.ctx.input.usingPad;
    if (this.result && (this.ctx.time > this.result.until || this.quiet)) this.result = null;
    const hold = s.holding;
    const held = s.phase === 'grind' ? s.grind?.name ?? '' : s.phase === 'manual' ? s.manualName : '';
    const air = s.phase === 'air' && (c.count > 0 || !!s.flip || hold > 60) ? hold : 0;
    if (!this.quiet && this.b && (c.count || held || air)) {
      const live = held || (s.phase === 'air' ? s.airName : ''), n = c.count + (live ? 1 : 0), v = this.view;
      v.score = c.base + (held ? hold : air);
      v.mult = Math.min(c.cap, Math.max(1, n));
      v.head = live || c.names[c.names.length - 1] || '';
      v.lines = (live ? c.names : c.names.slice(0, -1)).slice(-3);
      v.bar = s.busy ? 1 : c.left / WINDOW;
      v.warn = s.tiring;
      v.foot = s.tiring ? 'Losing balance' : c.count && c.share < 0.8 ? 'Seen it. Mix it up' : '';
      this.ui.show(v, dt, pad);
      return;
    }
    this.ui.show(!this.quiet && (this.b || this.result?.tone === 'banked') ? this.result : null, dt, pad);
  }

  late(dt: number) {
    if (!this.b && this.away < 0 && !this.poser?.active) return;
    if (this.b && (this.P.dead || this.P.mode !== 'foot')) { this.leave(true); return; }
    if (this.b) { this.draw(dt); return; }
    if (this.away >= 0) this.putAway(dt);
    if (this.poser?.active && (this.poser.weight = Math.max(0, this.poser.weight - dt * 3.5)) <= 0) this.poser.unhook();
    else if (this.poser?.active) {
      const st = this.st, c = damp(10, dt);
      st.roll -= st.roll * c; st.lift -= st.lift * c; st.across -= st.across * c; st.tilt -= st.tilt * c; st.bank -= st.bank * c; st.twist -= st.twist * c; st.grab -= st.grab * c; st.turned -= st.turned * c;
    }
  }

  private putAway(dt: number) {
    const B = this.board!, P = this.P, o = P.character.object;
    if (P.mode !== 'foot' || P.dead || (this.away += dt) >= OUT) { this.stow(); return; }
    const u = smooth(0, OUT, this.away), yaw = o.rotation.y, rx = Math.cos(yaw), rz = -Math.sin(yaw), g = this.gap, c = 1 - damp(25, dt);
    B.root.position.set(o.position.x + mix(g.x, rx * 0.36, u), o.position.y + mix(g.y, 0.62, u) + Math.sin(u * Math.PI) * 0.08, o.position.z + mix(g.z, rz * 0.36, u));
    B.root.rotation.set(1.45, yaw, 1.5, 'YXZ');
    B.root.quaternion.slerp(g.turn, 1 - u);
    B.tilt.rotation.set(B.tilt.rotation.x * c, B.tilt.rotation.y * c, B.tilt.rotation.z * c); B.tilt.position.y *= c;
    B.pivot.rotation.set(B.pivot.rotation.x * c, B.pivot.rotation.y * c, B.pivot.rotation.z * c);
    B.root.scale.setScalar(Math.max(0.01, Math.min(B.root.scale.x, 1 - smooth(0.65, 1, this.away / OUT))));
    B.root.visible = o.visible;
  }

  private draw(dt: number) {
    this.board!.wait(dt);
    const s = this.s, b = this.b!, B = this.board!, C = this.P.character, o = C.object, st = this.st, poser = this.poser!, r = s.ride;
    const k = (rate: number) => damp(rate, dt), alpha = clamp(this.ctx.physics.alpha), t = Math.max(0, s.t - (1 - alpha) / 60);
    B.root.visible = o.visible;
    const p = this.onFor > 0 ? b.drawn(alpha) : b.feet;
    this.base.set(p.x, p.y, p.z);
    const at = this.base, grounded = s.phase === 'roll' || s.phase === 'manual';

    if (s.phase === 'bail') { this.drawBail(dt, at); return; }

    const dy = at.y - this.lastY;
    this.lastY = at.y;
    const owed = this.owe;
    if (grounded && this.lastGround && Math.abs(dy) < 0.8 && owed.t <= 0) {
      const slack = 0.012 + r.speed * dt * 0.25;
      if (Math.abs(dy) > slack) this.easeY = clamp(this.easeY - (dy - Math.sign(dy) * slack), -0.4, 0.4);
    }
    this.lastGround = grounded;
    owed.t -= dt;
    this.easeY -= this.easeY * k(grounded ? 14 : 16);
    this.easeX -= this.easeX * k(12); this.easeZ -= this.easeZ * k(12);
    this.easeYaw = swing(this.easeYaw, dt, 13, 11);
    at.x += this.easeX - owed.x * alpha; at.z += this.easeZ - owed.z * alpha;
    const y = at.y + this.easeY - owed.y * alpha;

    if (this.onFor > 0.04) poser.weight = Math.min(1, poser.weight + dt / (this.turnedUp ? 0.3 : STEP_ON));

    if (s.turns !== this.turns) {
      this.turns = s.turns;
      this.easeYaw = wrap(this.easeYaw + this.spin - s.turned * Math.PI);
      this.spin = 0;
    } else if (s.phase === 'air') this.spin = mix(s.prevSpin, s.spin, alpha);
    else if (this.spin) { this.easeYaw = wrap(this.easeYaw + this.spin); this.spin = 0; }
    if (s.swung) { this.easeYaw = wrap(this.easeYaw - s.swung); s.swung = 0; }
    this.yaw = wrap(s.prevYaw + wrap(r.yaw - s.prevYaw) * alpha);
    const face = this.yaw + this.spin + this.easeYaw;

    const air = s.phase === 'air', cue = s.jumping, deck = B.deck;
    let tilt = Math.atan(clamp(s.ahead.stairs ? 0 : s.ahead.grade, -0.3, 0.3)), lift = Math.sin(Math.abs(tilt)) * B.axle, across = 0, crouch = 0.1, tuck = 0, balance = 0;
    if (cue) { tilt = 0.42; lift += 0.06; tuck = 0.15; }
    else if (air) {
      const vy = b.vel.y;
      tilt = vy > 0 && s.popped ? 0.48 * (1 - smooth(0.06, 0.28, t)) : -0.1 * smooth(0, 5, -vy) * (1 - smooth(8, 12, -vy));
      lift = 0.1 * smooth(0.04, 0.2, t) * (1 - smooth(3, 6.5, -vy));
      tuck = smooth(0.03, 0.22, t) * (1 - smooth(2, 6.5, -vy)) * 0.75;
    } else if (s.phase === 'manual') {
      tilt = (s.noseManual ? -0.3 : 0.34) + s.wobble * 0.06; lift = Math.sin(Math.abs(tilt)) * B.axle; balance = s.tiring ? 1 : 0.75;
    } else if (s.phase === 'grind' && s.grind) {
      tilt = s.grind.tilt; across = s.grind.across; lift = across ? -deck * 0.45 : -deck * 0.3 + Math.sin(Math.abs(tilt)) * B.axle * 0.5;
      if (s.edge?.curb) lift *= 0.5;
      balance = 1; crouch = 0.35;
    } else if (grounded) {
      lift += 0.004;
      across = s.slide * 1.1 * (r.steer >= 0 ? 1 : -1);
      crouch = 0.1 + Math.abs(s.lean) * 0.25;
      const pivot = Math.abs(r.steer) * (1 - smooth(0.5, 1.5, r.speed));
      if (pivot > 0.05) { tilt += pivot * 0.2; lift += Math.sin(pivot * 0.2) * B.axle; }
    }
    this.no = Math.max(0, this.no - dt * 3);
    this.nod = Math.max(0, this.nod - dt * 4);
    if (this.no > 0) { const rock = Math.sin(this.no * Math.PI * 3) * this.no * 0.12; tilt += rock; lift += Math.abs(rock) * B.axle; balance = Math.max(balance, this.no * 0.5); }
    crouch = Math.max(crouch, s.soak * 0.9, this.nod * 0.6);

    const fl = s.flip, u = fl ? clamp(mix(s.prevFlipT, s.flipT, alpha) / fl.seconds) : 0;
    st.grab += ((fl?.grab && u < 0.85 ? 1 : 0) - st.grab) * k(fl?.grab ? 16 : 14);
    if (fl?.grab) st.grabSide = fl.grab === 'front' ? 1 : -1;
    else if (fl) { tilt *= 0.3; lift += 0.05; }
    if (s.shaky > 0) {
      const sway = Math.sin(s.t * 13) * s.shaky;
      tilt += sway * 0.08; lift += Math.abs(sway) * 0.08 * B.axle; across += sway * 0.3;
      balance = Math.max(balance, s.shaky);
    }
    lift += st.grab * 0.22;
    st.deck = deck;
    st.tilt += (tilt - st.tilt) * k(cue || (air && t < 0.08) ? 45 : air ? 20 : 13);
    st.lift += (lift - st.lift) * k(16);
    st.across += (across - st.across) * k(14);
    st.crouch += (crouch - st.crouch) * k(s.soak > 0.3 ? 22 : 14);
    st.tuck += (tuck - st.tuck) * k(14);
    st.air += ((air || cue ? 1 : 0) - st.air) * k(12);
    st.balance += (balance - st.balance) * k(8);
    st.wobble += ((this.no > 0 ? Math.sin(this.no * 9) : s.shaky > 0 ? Math.sin(s.t * 13) : s.wobble) - st.wobble) * k(20);
    const lean = grounded ? clamp(s.lean + s.input.steer * 0.2 * clamp(r.speed / 6), -1.1, 1.1) : s.lean;
    st.lean += (lean - st.lean) * k(28);
    st.roll = st.lean * 0.22;
    st.bank += ((air ? 0 : st.lean * 0.12 * (1 - st.pushW * 0.6)) - st.bank) * k(16);
    st.speed = r.speed;
    st.fakie = s.fakie;
    const clear = fl && !fl.grab ? Math.sin(u * Math.PI) ** 0.8 : 0;
    st.flick = Math.max(clear, st.flick - dt * 8);
    const starting = r.pushAt < 0 && s.phase === 'roll' && s.input.push > 0.2 && r.speed < 2 && !(s.ahead.stairs > 0), pushing = r.pushAt >= 0 || starting;
    if (starting) st.push = 0.06;
    else if (r.pushAt >= 0) st.push = s.prevPush >= 0 && s.prevPush <= r.pushAt ? mix(s.prevPush, r.pushAt, alpha) : r.pushAt;
    st.pushW += ((pushing ? 1 : 0) - st.pushW) * k(pushing ? 16 : air ? 30 : 12);
    if (st.pushW < 0.02 && !pushing) { st.push = -1; st.pushW = 0; }
    if (st.pushW > 0.98 && pushing) st.pushW = 1;
    st.brake += ((s.phase === 'roll' ? clamp((r.speed > 0.1 ? s.input.brake : 0) * 1.5) * (1 - s.slide) : 0) - st.brake) * k(air ? 30 : 12);
    if (st.brake < 0.02 && !(s.input.brake > 0)) st.brake = 0;
    if (this.pump >= 0 && (this.pump += dt) > 0.9) this.pump = -1;
    st.cheer = this.pump < 0 ? 0 : smooth(0, 0.2, this.pump) * (1 - smooth(0.6, 0.9, this.pump));
    const side = s.fakie ? -1 : 1;
    st.twist = st.grab > 0.01 ? -side * st.grab * 0.22 : 0;

    const d = clamp(this.onFor / DROP), enter = 1 - d * d, rx = Math.cos(this.mountYaw), rz = -Math.sin(this.mountYaw);
    B.root.position.set(at.x + rx * 0.3 * enter, y + 0.5 * enter, at.z + rz * 0.3 * enter);
    B.root.rotation.set(-0.9 * enter, face, st.roll + 1.3 * enter, 'YXZ');
    B.root.scale.setScalar(mix(0.5, 1, smooth(0, 0.07, this.onFor)));
    B.tilt.position.set(0, st.lift, 0);
    B.tilt.rotation.set(st.tilt, st.across, st.bank);
    let boardYaw = face;
    if (this.back < 1) {
      this.back = Math.min(1, this.back + dt * 5);
      const g = this.gap, w = 1 - smooth(0, 1, this.back), p = B.root.position;
      p.set(p.x + g.x * w, p.y + g.y * w, p.z + g.z * w);
      B.root.rotation.y = boardYaw = face + g.yaw * w;
      B.pivot.rotation.set(0, 0, g.roll * w + st.twist);
    } else B.pivot.rotation.set(0, 0, st.twist);
    const e = u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) * (1 - u);
    if (fl && !fl.grab) { B.pivot.rotation.set(fl.pitch * e, fl.spin * e * side, fl.roll * e * side); B.tilt.position.y -= clear * (fl.pitch ? 0.12 : 0.03); }
    B.roll(s.phase === 'grind' ? 0 : r.speed * dt * (air ? 0.5 : 1));
    this.sparkAt.x = at.x; this.sparkAt.y = at.y + 0.03; this.sparkAt.z = at.z;

    const gy = air ? this.ground(at.x, at.y + 0.2, at.z, 4) : y;
    B.shadow.visible = o.visible && !Number.isNaN(gy);
    if (B.shadow.visible) { B.shadow.position.set(at.x, gy + 0.025, at.z); B.shadow.rotation.set(air ? 0 : Math.atan(clamp(s.ahead.grade, -0.3, 0.3)), boardYaw + st.across, 0, 'YXZ'); (B.shadow.material as THREE.Material).opacity = clamp(1 - (at.y - gy) / 3) * (1 - enter) * (s.phase === 'grind' ? 0.3 : 1); }

    if (this.turnedUp) {
      this.chest = swing(this.chest, dt, 8, 7);
      st.turned = poser.weight < 1 ? wrap(Math.PI / 2 - this.chest) : 0;
      if (poser.weight >= 1) this.turnedUp = false;
    } else st.turned = 0;
    poser.update(dt, st);
    C.lean?.(0, 0);
    if (poser.ok) {
      o.position.set(at.x, y, at.z);
      o.rotation.set(0, face - st.turned, 0);
    } else {
      o.position.set(at.x, y + deck + st.lift, at.z);
      o.rotation.set(0, face - 0.6, 0);
    }
  }

  private drawBail(dt: number, at: THREE.Vector3) {
    const s = this.s, B = this.board!, o = this.P.character.object, poser = this.poser!, F = s.fetch, L = F.on ? F : this.loose;
    if (F.up) { if (this.acted < 99) { this.acted = 99; this.P.character.oneShot?.(null); } this.act.face = F.face; }
    else this.perform(s.t);
    const end = s.bailFor * 0.8;
    if (!F.on) this.loose.step(dt, s.t, end, this.lot, at, s.ride.yaw);
    if (L.struck > 0) { this.sound.clatter(L.struck); F.struck = 0; }
    B.root.scale.setScalar(1);
    B.root.position.set(L.x, L.y, L.z);
    const c = 1 - damp(20, dt);
    B.root.rotation.set(wrap(B.root.rotation.x) * c, L.yaw, B.root.rotation.z * c, 'YXZ');
    B.tilt.rotation.set(B.tilt.rotation.x * c, B.tilt.rotation.y * c, B.tilt.rotation.z * c);
    B.tilt.position.set(0, L.lift, 0);
    B.pivot.rotation.set(0, 0, L.roll);
    B.shadow.visible = o.visible;
    B.shadow.position.set(L.x, L.gy + 0.025, L.z); B.shadow.rotation.set(0, L.yaw, 0, 'YXZ');
    (B.shadow.material as THREE.Material).opacity = clamp(1 - (L.y - L.gy) / 3);
    this.face = wrap(this.act.face - swing(wrap(this.act.face - this.face), dt, 12, 11));
    o.position.set(at.x, at.y, at.z); o.rotation.set(0, this.face, 0);
    if (F.on && F.onto > 0 && poser.ok) {
      if (!this.st.stepping) { Object.assign(this.st, STANCE, { deck: B.deck, crouch: 0.6 }); this.stood = F.heading; }
      poser.weight = Math.max(poser.weight, F.onto * 0.9);
    } else if (!F.on && s.t > end && poser.ok && !this.soaked) {
      if (!this.st.stepping && poser.weight <= 0) { Object.assign(this.st, STANCE, { deck: B.deck, crouch: 0.6 }); this.stood = s.ride.yaw; this.act.face = wrap(s.ride.yaw - Math.PI / 2); }
      if (this.st.stepping) poser.weight = Math.min(1, poser.weight + dt / 0.3);
    } else poser.weight = Math.max(0, poser.weight - dt * 7);
    this.st.turned = wrap(this.stood - this.face);
    poser.update(0, this.st);
    this.lastY = at.y;
  }

  private ground(x: number, top: number, z: number, depth: number) {
    return this.ctx.physics.raycast({ x, y: top, z }, DOWN, depth, GROUP.ground | GROUP.static | GROUP.prop | GROUP.vehicle)?.point.y ?? NaN;
  }
}

let skate: Skate;
export default defineModule({
  name: 'skate',
  order: 72,
  init(ctx) { skate = new Skate(ctx); ctx.services.skate = skate; },
  update(dt) { skate.update(dt); },
  lateUpdate(dt) { skate.late(dt); },
});
