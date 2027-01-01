import * as THREE from 'three/webgpu';
import { watchFair } from '../../companions/games.ts';
import type { XZ } from '../../../../core/data.ts';
import { wrapAngle, yawFromDir } from '../../../../core/geo.ts';
import type { Action } from '../../../../core/input.ts';
import { GROUP, type V3 } from '../../../../core/physics.ts';
import type { ScoreMood, SoundHandle } from '../../../audio/api.ts';
import { roleGender, type Anim, type Appearance, type Character } from '../../../characters/api.ts';
import { bodyGender, genderLook, keepLook } from '../../play-uniforms/gender.ts';
import type { Stamped } from '../../persona.ts';
import type { FxKind, FxOpts } from '../../../fx/api.ts';
import type { PlayerService } from '../../../player/api.ts';
import type { Markers } from '../../fx.ts';
import { dist } from '../../graph.ts';
import { LeaveHint } from '../../nplay/leave.ts';
import type { Session } from '../../packs.ts';
import { hostOf } from '../../play-remix/fair/people.ts';
import { borrow, leadNow } from '../../play-world/quad/venue.ts';
import { Board } from './board.ts';
import { Kit } from './mesh.ts';
import { held, noteCast, regroup } from '../../play-real/sweep/quadlife.ts';
import { BAD, clamp, damp, ease, flicker, fmt, MEDAL_NAMES, MEDAL_TINTS, rankOf, standing, type Ladder } from './score.ts';
import { Synth } from './synth.ts';
import { frameYaw, toLocal, toWorld, type Frame, type Venue } from './venues.ts';

export const bestKey = (id: string) => `quadlife.best.${id}`;
const FALLBACK: Partial<Record<Anim, Anim>> = { cheer_pump: 'cheer', cheer_jump: 'cheer', clap: 'cheer', dance: 'cheer', nod: 'talk', handoff: 'interact', receive: 'interact', high_five: 'wave' };
const CORE = new Set<string>('idle walk run sprint jump fall sit sit_ground ride down wave talk phone cheer interact'.split(' '));
export const toward = (dx: number, dz: number) => yawFromDir(dx, dz);

export class Cast {
  c: Character; x: number; z: number; y: number; turn: number; lift = 0;
  rest: Anim = 'idle'; cheer = true;
  look?: Stamped;   who?: string;
  v = 0;
  post: [number, number, number] | null = null;
  private hx = 0; private hz = 0;
  private now: Anim | '' = ''; private mood = 0;
  private arena: Arena;
  constructor(arena: Arena, c: Character, x: number, z: number, turn: number) {
    this.arena = arena; this.c = c; this.x = x; this.z = z; this.turn = turn; this.y = arena.floor(x, z);
  }
  private anim(a: Anim): Anim { return this.arena.has(a) ? a : FALLBACK[a] ?? 'idle'; }
  set(a: Anim, speed?: number) { if (held(this)) return; a = this.anim(a); if (a !== this.now || speed !== undefined) { this.now = a; this.c.play(a, speed); } }
  get moving() { return this.now === 'walk' || this.now === 'run'; }
  halt() { this.v = 0; this.set(this.rest); }
  hold(a: Anim, secs: number) { this.mood = secs; this.set(a); }
  gesture(a: Anim, secs: number, upper?: boolean) {
    if (held(this)) return;
    if (this.c.oneShot?.(a, { seconds: secs, ...(upper === undefined ? {} : { upper }) })) return;
    const f = this.anim(a);
    if (!this.moving && f !== 'idle') this.hold(f, secs);
  }
  face(x: number, z: number, dt = 10) { if (Math.abs(x - this.x) + Math.abs(z - this.z) > 0.01) this.faceTo(toward(x - this.x, z - this.z), dt); }
  faceTo(a: number, dt: number, rate = 7) { this.turn = wrapAngle(this.turn + wrapAngle(a - this.turn) * damp(rate, dt)); }
  go(x: number, z: number, speed: number, dt: number, o: { through?: boolean; keep?: boolean } = {}) {
    if (held(this)) return false;
    const dx = x - this.x, dz = z - this.z, d = Math.hypot(dx, dz);
    if (d < 0.04) { this.x = x; this.z = z; if (!o.through) this.halt(); return true; }
    const acc = Math.max(4, speed * 3), want = o.through ? speed : Math.min(speed, Math.sqrt(2 * acc * d) + 0.3);
    this.v = this.v < want ? Math.min(want, this.v + acc * dt) : Math.max(want, this.v - acc * 1.5 * dt);
    const ux = dx / d, uz = dz / d;
    if (this.v <= acc * dt + 1e-6) { this.hx = ux; this.hz = uz; }
    const k = d < 1 ? 1 : damp(8, dt);
    this.hx += (ux - this.hx) * k; this.hz += (uz - this.hz) * k;
    const l = Math.hypot(this.hx, this.hz) || 1; this.hx /= l; this.hz /= l;
    if (this.hx * ux + this.hz * uz < 0) { this.hx = ux; this.hz = uz; }
    const step = Math.min(d, this.v * dt);
    this.x += this.hx * step; this.z += this.hz * step; this.y = this.arena.floor(this.x, this.z);
    if (!o.keep) this.faceTo(toward(this.hx, this.hz), dt, 9);
    if (step > 0) this.set(speed > 2.6 ? 'run' : 'walk', Math.max(0.5, step / Math.max(dt, 1e-4)));
    return false;
  }
  steer(ux: number, uz: number, speed: number, dt: number, half: number, len: number) {
    const m = Math.min(1, Math.hypot(ux, uz)), l = Math.hypot(ux, uz) || 1, want = m > 0.1 ? speed * m : 0;
    if (want) {
      const k = this.v < 0.5 || this.hx * ux + this.hz * uz < -0.7 * l ? 1 : damp(14, dt);
      this.hx += (ux / l - this.hx) * k; this.hz += (uz / l - this.hz) * k;
      const n = Math.hypot(this.hx, this.hz);
      if (n < 0.2) { this.hx = ux / l; this.hz = uz / l; this.v *= 0.4; } else { this.hx /= n; this.hz /= n; }
      this.faceTo(toward(ux, uz), dt, 14);
    }
    this.v += clamp(want - this.v, -28 * dt, 24 * dt);
    const nx = clamp(this.x + this.hx * this.v * dt, -half, half), nz = clamp(this.z + this.hz * this.v * dt, -len, len);
    const real = dt > 0 ? Math.hypot(nx - this.x, nz - this.z) / dt : this.v;
    this.x = nx; this.z = nz; this.y = this.arena.floor(nx, nz);
    if (real > 0.4) this.set(real > 2.4 ? 'run' : 'walk', Math.max(0.5, real));
    else if (this.moving) this.set(this.rest);
  }
  place() { this.c.object.position.set(this.x, this.y + this.lift, this.z); this.c.object.rotation.set(0, this.turn, 0); }
  calm(dt: number) {
    if (this.mood > 0 && (this.mood -= dt) <= 0 && !this.moving) this.set(this.rest);
  }
}

export abstract class Arena {
  s: Session; P: PlayerService; venue: Venue; frame: Frame; kit: Kit; ui: Board; field: THREE.Group; synth: Synth;
  base: number; rng: () => number; ladder: Ladder;
  cast: Cast[] = [];
  spares: Cast[] = [];
  lamps: (() => void)[] = [];
  kept = false;
  dressing = '';
  phase: 'walk' | 'ready' | 'play' | 'over' = 'walk';
  points = 0; t = 0;
  readyFor = 1.2;
  stance = true;
  status = '';
  private awarded = 0; private won = false; private why = ''; private away = 0; private clock: number; private warnedAway = false;
  body: Cast | null = null;
  private goalAt: [number, number] | null = null; private via: [number, number] | null = null; private goalTurn = 0;
  private bared = false;
  private camW = 0; private camOn = false; private focus = 0; private kickA = 0; private kickT = 0;
  eye = new THREE.Vector3(); look = new THREE.Vector3();
  private m4 = new THREE.Matrix4(); private q4 = new THREE.Quaternion(); private v3 = new THREE.Vector3(); private d3 = new THREE.Vector3();
  private floors = new Float32Array(65 * 65).fill(NaN);
  private loops: SoundHandle[] = [];
  private beaten = false; private fading = false; private leaving = false; private gone = false;
  dt = 1 / 60;

  constructor(s: Session, venue: Venue, ladder: Ladder, rng: () => number) {
    this.s = s; this.P = s.ctx.services.player; this.venue = venue; this.frame = venue.frame; this.ladder = ladder; this.rng = rng;
    this.clock = s.ctx.time;
    this.base = this.groundY(this.frame.at[0], this.frame.at[1]);
    this.kit = new Kit(s.ctx.config.quality);
    this.synth = new Synth(s.ctx.services.audio);
    this.ui = new Board(s.ctx.ui, s.ctx.input, s.color, ladder, s.eco.num(bestKey(s.activity.id)));
    s.cleanup(() => this.dispose());
    s.ctx.scene.add(this.kit.root);
    this.field = this.kit.group(this.kit.root, this.frame.at[0], this.base, this.frame.at[1], frameYaw(this.frame));
  }

  abstract arrive(): void;
  abstract begin(): void;
  abstract play(dt: number): void;
  abstract view(dt: number): void;
  overlay(_dt: number) {}
  roamers(): Cast[] { return []; }
  follows(_c: Cast) { return false; }
  lead(_c: Cast): string | undefined { return undefined; }
  graft(_old: Arena) {}
  rest() {}
  reseat(_c: Cast) {}
  shelve() { this.ui.remove(); this.synth.close(); this.rest(); }
  summary() { return `${fmt(this.points)} points`; }
  abstract closing: string;

  start() {
    this.phase = 'ready'; this.t = this.readyFor; this.ui.shown = true;
    this.s.ctx.state.stamina = 100;
    this.arrive();
  }
  get settled() { return !this.goalAt; }
  idle(_dt: number) {}
  private exit?: LeaveHint;
  tick(dt: number) {
    this.dt = dt;
    if ((this.exit ??= new LeaveHint(this.s, this.ui.root)).tick(dt, this.phase !== 'over')) return false;
    if (this.body && this.goalAt) {
      const b = this.body;
      if (this.via) { if (b.go(this.via[0], this.via[1], 2.4, dt, { through: true }) || Math.hypot(b.x - this.via[0], b.z - this.via[1]) < 0.25) this.via = null; }
      else if (b.go(this.goalAt[0], this.goalAt[1], 2.2, dt)) { this.goalAt = null; b.halt(); }
    } else if (this.body && this.phase !== 'play' && this.stance) this.body.faceTo(this.goalTurn, dt);
    for (const c of this.cast) c.calm(dt);
    if (this.phase === 'over') {
      this.t -= dt; this.play(dt);
      if (this.t < 0.7) this.ui.shown = false;
      if (this.t > 0.25) return false;
      if (!this.leaving) {
        this.leaving = true;
        void this.handBack().finally(() => { this.gone = true; });
      }
      if ((!this.gone || (this.body && this.camOn && this.camW > 0)) && this.t > -1.5) return false;
      if (this.won) return true;
      this.s.fail(this.why);
      return false;
    }
    const out = !!this.P.vehicle || this.s.indoors || (!this.body && dist(this.s.here, this.frame.at) > 25);
    if (out && !this.warnedAway) { this.ui.shout('Come back!', 'Head back or the round ends', BAD, 2); this.sfx('error', 0.5); }
    this.warnedAway = out;
    this.away = out ? this.away + dt : 0;
    if (this.away > 5) { this.s.fail('You wandered off'); return false; }
    if (this.phase === 'ready') {
      this.t -= dt; this.idle(dt);
      if (this.t <= 0 && this.settled) { this.phase = 'play'; this.t = 0; if (this.body) this.goalTurn = this.body.turn; this.begin(); }
    } else { this.t += dt; this.play(dt); }
    this.s.step.progress = this.status || undefined;
    return false;
  }

  award(total: number, quiet = false) {
    const before = Math.round(this.points), now = Math.round(total), best = this.ui.best;
    if (now === before) return '';
    this.points = now; this.ui.setScore(now, quiet);
    this.s.score = standing(now, this.ladder);
    const r = rankOf(now, this.ladder);
    let line = '';
    if (r > this.awarded) { this.awarded = r; this.sfx('unlock_reward', 0.3 + r * 0.07); this.rumble(0.25, 120); line = `${MEDAL_NAMES[r]}!`; }
    if (best >= this.ladder.bronze && before <= best && now > best && !this.beaten) { this.beaten = true; line = 'New best!'; this.sfx('level_up', 0.45); }
    return line;
  }

  finish(lost = '', title = 'Time!') {
    if (this.phase !== 'play') return;
    const r = rankOf(this.points, this.ladder), best = this.ui.best;
    this.phase = 'over'; this.t = 2.3; this.won = !lost && r > 0;
    const beat = this.won && this.points > best;
    if (beat) this.s.eco.set(bestKey(this.s.activity.id), this.points);
    this.ui.keys();
    if (this.body) this.goalTurn = this.body.turn;
    if (this.won) {
      this.s.score = standing(this.points, this.ladder);
      this.s.bonus += Math.round(this.s.plan.reward * [0, 0, 0.35, 0.75][r]) + (beat && best ? 10 : 0);
      this.s.note = `${this.summary()}${beat && best ? ' · New best' : ''}`;
      this.ui.shout(beat && best ? 'New best!' : this.closing, `${fmt(this.points)} points`, MEDAL_TINTS[r], 2.2);
      this.sfx('cheer', 0.45 + r * 0.2);
      this.rumble(0.3 + r * 0.15, 300);
      for (const c of this.cast) if (c.cheer) { c.v = 0; c.rest = 'cheer'; c.set('cheer'); }
      this.emote(r === 3 ? 'cheer_jump' : 'cheer_pump', 2.2, false);
    } else {
      this.why = lost || `${this.summary()}, ${fmt(this.ladder.bronze)} needed`;
      this.ui.shout(title, this.why, BAD, 2.2);
      this.emote('shrug', 1.4, false);
      this.rumble(0.3, 200);
    }
  }

  private async handBack() {
    const b = this.body;
    if (!b || !this.s.live || this.P.dead) return;
    const at = this.at(b.x, b.z);
    if (dist(at, this.s.here) > 0.5) await this.s.teleport(at, frameYaw(this.frame) + b.turn);
  }

  draw(fx: Markers) {
    const dt = clamp(this.s.ctx.time - this.clock, 0, 0.1);
    this.clock = this.s.ctx.time;
    if (this.phase === 'walk') for (const c of this.cast) c.calm(dt);
    for (const c of this.cast) if (c.post && !held(c) && c.go(c.post[0], c.post[1], 2.2, dt)) { c.turn = c.post[2]; c.post = null; }
    this.view(dt); regroup(this, dt);
    for (const c of this.cast) if (c.c.object.visible && !held(c)) { c.place(); c.c.update(dt); }
    for (const c of this.spares) { c.calm(dt); c.place(); c.c.update(dt); }
    this.frameShot(dt);
    this.overlay(dt);
    this.ui.tick(dt);
    const a = this.venue.start;
    if (this.phase === 'walk' && dist(a, this.s.here) > 5) fx.beacon(a[0], a[1], 1.4, this.s.color, this.s.icon, false);
  }

  private dispose() {
    const kept = this.kept, b = this.body;
    const left = b && !this.leaving && !this.P.dead && dist(this.at(b.x, b.z), this.s.here) > 1 ? { at: this.at(b.x, b.z), yaw: frameYaw(this.frame) + b.turn } : null;
    this.release();
    if (left) void this.P.teleport(left.at[0], left.at[1], left.yaw);
    if (!this.P.dead) this.P.character?.oneShot?.(null);
    for (const l of this.loops) l.stop();
    this.synth.close();
    this.ui.remove();
    if (!kept) for (const c of this.cast) { c.c.object.removeFromParent(); c.c.dispose(); }
    if (!kept) { this.cast = []; this.kit.dispose(); for (const off of this.lamps.splice(0)) off(); }
    if (this.fading) void this.s.hud.fade(0, 0.35);
  }

  groundY(x: number, z: number) {
    const g = this.s.ctx.geo.height(x, z), y = this.s.ctx.services.world?.groundY(x, z, g + 0.5) ?? NaN;
    return Number.isFinite(y) ? y : g;
  }
  private exact(x: number, z: number) { const [a, b] = toWorld(this.frame, x, z); return this.groundY(a, b) - this.base; }
  floor(x: number, z: number) {
    const F = 32;
    if (Math.abs(x) >= F || Math.abs(z) >= F) return this.exact(x, z);
    const gx = x + F, gz = z + F, i = Math.floor(gx), j = Math.floor(gz), u = gx - i, w = gz - j;
    return (this.cell(i, j) * (1 - u) + this.cell(i + 1, j) * u) * (1 - w) + (this.cell(i, j + 1) * (1 - u) + this.cell(i + 1, j + 1) * u) * w;
  }
  private cell(a: number, b: number) { const k = a * 65 + b; let y = this.floors[k]; if (y !== y) y = this.floors[k] = this.exact(a - 32, b - 32); return y; }
  at(x: number, z: number): XZ { return toWorld(this.frame, x, z); }
  world(x: number, y: number, z: number, out: V3 = { x: 0, y: 0, z: 0 }): V3 { const [a, b] = this.at(x, z); out.x = a; out.y = this.base + y; out.z = b; return out; }
  get me(): [number, number] { return this.body ? [this.body.x, this.body.z] : toLocal(this.frame, [this.P.position.x, this.P.position.z]); }
  here3(up = 0): V3 { const [x, z] = this.me; return this.body ? this.world(x, this.body.y + up, z) : { x: this.P.position.x, y: this.P.position.y + up, z: this.P.position.z }; }
  lamp(x: number, y: number, z: number, power = 8, range = 22, color = '#ffe9cc') {
    const off = this.s.ctx.services.env?.addLamp(this.world(x, y, z), color, power, range);
    if (off) this.lamps.push(off);
  }
  free(x: number, z: number, m = 0.6) { const p = this.at(x, z); return !this.s.sites.blocked(p, m) && !this.s.sites.onRoadway(p) && !this.s.sites.fenced(p, this.frame.at); }

   
  private cosm = flicker();
  vary(a: number) { return 1 + (this.cosm() * 2 - 1) * a; }
  sfx(name: string, volume = 1, pitch = 1, at?: V3) { this.s.ctx.services.audio?.play(name, { volume, pitch, at }); }
  rumble(k: number, ms = 120) { this.s.ctx.input.rumble(k, ms); }
  loop(name: string, volume: number, at?: V3) { const h = this.s.ctx.services.audio?.loop(name, { volume, at }); if (h) this.loops.push(h); return h; }
  music(v: number | null, mood?: ScoreMood) { this.s.ctx.services.audio?.setIntensity?.(v, mood); }
  burst(k: FxKind, at: V3, o?: FxOpts) { this.s.ctx.services.fx?.burst(k, at, o); }
  hit(a: Action) { return this.s.ctx.input.pressed(a); }
  accent(k: number) { this.kickA = Math.max(this.kickA, k); }

  has(a: Anim) { return CORE.has(a) || !!this.s.ctx.services.characters?.clipInfo?.(a); }
  person(x: number, z: number, look: Appearance, turn = 0, who?: string) {
    const ch = this.s.ctx.services.characters;
    if (!ch) return null;
    const named = this as Arena & { hostName?: string; club?: { name: string; short: string; color: string }; round?: { rival?: { name: string } | null } };
    if (!who && named.hostName && named.club) {
      const lead = leadNow(), club = named.club;
      if (lead === 'rival') who = named.round?.rival?.name;
      else if (!lead && look.shirt === club.color && look.role === hostOf(club, club.color).look.role) who = named.hostName;
    }
    const asked = keepLook({ backpack: false, ...look }, 'quad visitor', ch, who);
    const had = borrow(x, z, { look: asked, who, gender: who ? asked.gender : roleGender(asked.role) ?? undefined });
    const c = had ? new Cast(this, had.c, had.x, had.z, had.turn) : new Cast(this, ch.create(asked), x, z, turn);
    let kept = asked;
    if (had) {
      const was = had.c.appearance ?? had.cast.look ?? asked, gender = bodyGender(had.c, ch, was) ?? asked.gender;
      const role = was.role && !roleGender(was.role) && !roleGender(asked.role) ? was.role : asked.role;
      kept = genderLook({ ...was, role }, { role, name: who, gender }, ch);
      if (kept.gender !== gender || (who && had.cast.who !== who && asked.identity)) { kept = asked; had.c.setAppearance?.(asked); }
      had.c.lookAt?.(null); had.c.fitRide?.(null); c.post = [x, z, turn];
    }
    c.look = kept; c.who = who;
    this.field.add(c.c.object);
    c.place(); c.set('idle');
    this.cast.push(c); noteCast(c, kept, who);
    return c;
  }

   
  hold(x: number, z: number, turn: number, via?: (bx: number, bz: number) => [number, number] | null) {
    if (this.P.vehicle || this.P.dead || this.body) return false;
    const o = this.P.character.object, [bx, bz] = toLocal(this.frame, [o.position.x, o.position.z]);
    this.P.setLocked(true);
    this.body = new Cast(this, this.P.character, bx, bz, wrapAngle(this.P.yaw - frameYaw(this.frame)));
    this.goalAt = [x, z]; this.goalTurn = turn; this.via = via?.(bx, bz) ?? null;
    return true;
  }
  release() {
    if (!this.body) return;
    const c = this.body.c;
    this.body = null; this.camOn = false; this.goalAt = null;
    if (this.bared) { this.bared = false; if ((this.P as { hidden?: boolean }).hidden ?? this.P.firstPerson) c.object.visible = false; }
    this.P.focusCamera?.(null);
    c.oneShot?.(null); c.lookAt?.(null);
    if (!this.P.dead) c.play('idle');
    this.P.setLocked(false);
  }
  emote(a: Anim, secs: number, upper?: boolean) {
    if (this.P.dead) return;
    if (this.body) this.body.gesture(a, secs, upper);
    else this.P.character.oneShot?.(a, { seconds: secs, upper: upper ?? true });
  }
  async bring(to: XZ, yaw: number) {
    this.fading = true;
    await this.s.hud.fade(1, 0.25);
    if (this.s.live) await this.s.teleport(to, yaw);
    if (!this.leaving) { this.fading = false; void this.s.hud.fade(0, 0.35); }
  }

  shot(ex: number, ey: number, ez: number, lx: number, ly: number, lz: number, rate = 4, dt = 1) {
    if (!this.body) return;
    let k = damp(rate, dt);
    if (!this.camOn) { this.focus = 99; k = 1; this.camOn = true; }
    const e = this.world(ex, ey, ez, this.v3);
    this.eye.x += (e.x - this.eye.x) * k; this.eye.y += (e.y - this.eye.y) * k; this.eye.z += (e.z - this.eye.z) * k;
    const l = this.world(lx, ly, lz, this.v3);
    this.look.x += (l.x - this.look.x) * k; this.look.y += (l.y - this.look.y) * k; this.look.z += (l.z - this.look.z) * k;
  }
  private frameShot(dt: number) {
    const P = this.P, cam = this.s.ctx.camera, b = this.body;
    if (!b || P.dead) return;
    const o = b.c.object, w = this.world(b.x, b.y + b.lift, b.z, this.v3);
    o.position.set(w.x, w.y, w.z);
    o.rotation.set(0, frameYaw(this.frame) + b.turn, 0);
    if (!this.camOn) return;
    if ((this.focus += dt) > 15) { this.focus = 0; P.focusCamera?.({ x: this.look.x, y: this.look.y + 1, z: this.look.z }, { seconds: 20, distance: 3 }); }
    this.camW = clamp(this.camW + (this.leaving ? -dt * 1.4 : dt * 1.6), 0, 1);
    const head = this.v3.set(o.position.x, this.base + b.y + 1.5, o.position.z), d = this.d3.copy(this.eye).sub(head), len = d.length();
    d.divideScalar(len || 1);
    const wall = len > 1 ? this.s.ctx.physics.raycast(head, d, len, GROUP.static | GROUP.ground) : null;
    head.addScaledVector(d, wall && wall.dist > 0.6 ? wall.dist - 0.3 : len);
    this.q4.setFromRotationMatrix(this.m4.lookAt(head, this.look, cam.up));
    const e = ease(this.camW);
    if (e > 0.5 && !o.visible) { o.visible = true; this.bared = true; }
    cam.position.lerp(head, e); cam.quaternion.slerp(this.q4, e);
    if (this.kickA > 0.002) {
      this.kickT += dt; this.kickA *= Math.exp(-7 * dt);
      cam.rotateX(Math.sin(this.kickT * 38) * 0.006 * this.kickA); cam.rotateZ(Math.sin(this.kickT * 29 + 1) * 0.004 * this.kickA);
    }
    cam.updateMatrixWorld();
  }
  screen(v: V3) { const q = this.v3.set(v.x, v.y, v.z).project(this.s.ctx.camera); return { x: (q.x + 1) / 2, y: (1 - q.y) / 2, front: q.z < 1, on: q.z < 1 && Math.abs(q.x) < 1.05 && Math.abs(q.y) < 1.05 }; }
}

watchFair(Arena.prototype);
